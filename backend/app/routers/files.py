import io
import posixpath
import zipfile
import httpx
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File as FormFile
from sqlalchemy.orm import Session
from ..access import RateLimiter, require_file, require_project, require_snapshot
from ..auth import get_current_user
from ..realtime import emit
from ..database import get_db
from ..events import log_activity
from ..models import File, FileSnapshot, ProjectFolder, User
from ..realtime import notify_files_changed
from ..schemas import (
    MAX_CONTENT_BYTES, FileCreate, FolderCreate, GithubImport, FileListItem, FileResponse, FileUpdate, SnapshotCreate,
    SnapshotDetail, SnapshotResponse, ZipUploadResponse, validate_filename,
)

router = APIRouter(tags=["files"])

MAX_ZIP_BYTES = 10 * 1024 * 1024
MAX_ZIP_FILES = 500
MAX_ZIP_UNPACKED = 20 * 1024 * 1024
github_limiter = RateLimiter("github-import", limit=5)
ZIP_JUNK = ("__MACOSX/", ".git/", "node_modules/", ".DS_Store")


def _read_limited(upload: UploadFile, limit: int) -> bytes:
    raw = upload.file.read(limit + 1)
    if len(raw) > limit:
        raise HTTPException(status_code=413, detail=f"File exceeds the {limit // 1024 // 1024} MB size limit")
    return raw


def _ensure_unique(db: Session, project_id: int, name: str, exclude_id: int | None = None) -> None:
    q = db.query(File).filter(File.project_id == project_id, File.name == name)
    if exclude_id is not None:
        q = q.filter(File.id != exclude_id)
    if q.first():
        raise HTTPException(status_code=409, detail=f"File '{name}' already exists")


@router.post("/api/files/upload/{project_id}", response_model=FileResponse)
def upload_file(project_id: int, file: UploadFile = FormFile(...), db: Session = Depends(get_db),
                      user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "editor")
    raw = _read_limited(file, MAX_CONTENT_BYTES)
    try:
        content = raw.decode("utf-8")
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="File must be UTF-8 encoded text") from None
    try:
        name = validate_filename(posixpath.basename(file.filename or "untitled.txt"))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from None
    _ensure_unique(db, project_id, name)
    f = File(project_id=project_id, name=name, content=content)
    db.add(f)
    db.commit()
    db.refresh(f)
    emit(notify_files_changed, project_id)
    log_activity(db, project_id, user, "file", f"uploaded {f.name}", file_id=f.id)
    return f


@router.post("/api/files/upload-zip/{project_id}", response_model=ZipUploadResponse)
def upload_zip(project_id: int, file: UploadFile = FormFile(...), db: Session = Depends(get_db),
                     user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "editor")
    return _import_zip(db, project_id, _read_limited(file, MAX_ZIP_BYTES), user,
                             source=file.filename or "a ZIP archive")


def _download_github(owner: str, repo: str, ref: str) -> bytes:
    url = f"https://codeload.github.com/{owner}/{repo}/zip/{ref}"
    try:
        with httpx.Client(timeout=30, follow_redirects=False) as client:
            with client.stream("GET", url) as r:
                if r.status_code != 200:
                    raise HTTPException(status_code=404, detail="Repository or branch not found (only public repositories)")
                data = bytearray()
                for chunk in r.iter_bytes():
                    data += chunk
                    if len(data) > MAX_ZIP_BYTES:
                        raise HTTPException(status_code=413, detail="Repository archive is larger than 10 MB")
                return bytes(data)
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail="Could not reach GitHub") from None


@router.post("/api/files/import-github/{project_id}", response_model=ZipUploadResponse)
def import_github(project_id: int, body: GithubImport, db: Session = Depends(get_db),
                        user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "editor")
    github_limiter.check(str(user.id))
    raw = _download_github(body.owner, body.repo, body.ref)
    return _import_zip(db, project_id, raw, user, source=f"github.com/{body.owner}/{body.repo}", strip_root=True)


def _import_zip(db: Session, project_id: int, raw: bytes, user: User, source: str,
                      strip_root: bool = False) -> dict:
    try:
        zf = zipfile.ZipFile(io.BytesIO(raw))
    except zipfile.BadZipFile:
        raise HTTPException(status_code=400, detail="Not a valid ZIP archive") from None

    entries = [i for i in zf.infolist() if not i.is_dir()]
    if len(entries) > MAX_ZIP_FILES:
        raise HTTPException(status_code=400, detail=f"Archive has more than {MAX_ZIP_FILES} files")

    existing = {n for (n,) in db.query(File.name).filter(File.project_id == project_id)}
    created: list[File] = []
    skipped: list[dict] = []
    unpacked = 0
    for info in entries:
        name = info.filename
        if strip_root:
            name = name.split("/", 1)[1] if "/" in name else ""
        if not name or any(j in name for j in ZIP_JUNK):
            continue
        try:
            name = validate_filename(name)
        except ValueError:
            skipped.append({"name": info.filename[:200], "reason": "invalid path"})
            continue
        if info.file_size > MAX_CONTENT_BYTES:
            skipped.append({"name": name, "reason": "larger than 2 MB"})
            continue
        if unpacked + info.file_size > MAX_ZIP_UNPACKED:
            skipped.append({"name": name, "reason": "archive unpacked size limit reached"})
            continue
        if name in existing:
            skipped.append({"name": name, "reason": "already exists"})
            continue
        with zf.open(info) as fh:
            data = fh.read(MAX_CONTENT_BYTES + 1)
        if len(data) > MAX_CONTENT_BYTES:
            skipped.append({"name": name, "reason": "larger than 2 MB"})
            continue
        unpacked += len(data)
        try:
            content = data.decode("utf-8")
        except UnicodeDecodeError:
            skipped.append({"name": name, "reason": "binary or not UTF-8"})
            continue
        if "\x00" in content:
            skipped.append({"name": name, "reason": "binary or not UTF-8"})
            continue
        f = File(project_id=project_id, name=name, content=content)
        db.add(f)
        created.append(f)
        existing.add(name)
    db.commit()
    for f in created:
        db.refresh(f)
    if created:
        emit(notify_files_changed, project_id)
        log_activity(db, project_id, user, "file", f"imported {len(created)} files from {source[:200]}")
    return {"created": created, "skipped": skipped}


@router.get("/api/files/project/{project_id}", response_model=list[FileListItem])
def list_files(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id)
    return db.query(File).filter(File.project_id == project_id).order_by(File.name).all()


@router.get("/api/files/{file_id}", response_model=FileResponse)
def get_file(file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return require_file(db, file_id, user.id)


@router.put("/api/files/{file_id}", response_model=FileResponse)
def update_file(file_id: int, body: FileUpdate, db: Session = Depends(get_db),
                user: User = Depends(get_current_user)):
    f = require_file(db, file_id, user.id, "editor")
    f.content = body.content
    db.commit()
    db.refresh(f)
    return f


@router.post("/api/files/create/{project_id}", response_model=FileResponse)
def create_file(project_id: int, body: FileCreate, db: Session = Depends(get_db),
                      user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "editor")
    _ensure_unique(db, project_id, body.name)
    f = File(project_id=project_id, name=body.name, content="")
    db.add(f)
    db.commit()
    db.refresh(f)
    emit(notify_files_changed, project_id)
    log_activity(db, project_id, user, "file", f"created {f.name}", file_id=f.id)
    return f


@router.patch("/api/files/{file_id}/rename", response_model=FileResponse)
def rename_file(file_id: int, body: FileCreate, db: Session = Depends(get_db),
                      user: User = Depends(get_current_user)):
    f = require_file(db, file_id, user.id, "editor")
    _ensure_unique(db, f.project_id, body.name, exclude_id=f.id)
    old = f.name
    f.name = body.name
    db.commit()
    db.refresh(f)
    emit(notify_files_changed, f.project_id)
    if old != f.name:
        log_activity(db, f.project_id, user, "file", f"renamed {old} to {f.name}", file_id=f.id)
    return f


@router.delete("/api/files/{file_id}")
def delete_file(file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    f = require_file(db, file_id, user.id, "editor")
    project_id, name = f.project_id, f.name
    db.delete(f)
    db.commit()
    emit(notify_files_changed, project_id)
    log_activity(db, project_id, user, "file", f"deleted {name}")
    return {"ok": True}


@router.post("/api/files/{file_id}/snapshots", response_model=SnapshotResponse)
def create_snapshot(file_id: int, body: SnapshotCreate, db: Session = Depends(get_db),
                    user: User = Depends(get_current_user)):
    f = require_file(db, file_id, user.id, "editor")
    s = FileSnapshot(file_id=f.id, author_id=user.id, message=body.message.strip(), content=f.content)
    db.add(s)
    db.commit()
    db.refresh(s)
    out = SnapshotResponse.model_validate(s)
    log_activity(db, f.project_id, user, "snapshot",
                       f"saved a snapshot of {f.name}" + (f": {s.message[:100]}" if s.message else ""), file_id=f.id)
    return out


@router.get("/api/files/{file_id}/snapshots", response_model=list[SnapshotResponse])
def list_snapshots(file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_file(db, file_id, user.id)
    return (db.query(FileSnapshot).filter_by(file_id=file_id)
            .order_by(FileSnapshot.created_at.desc(), FileSnapshot.id.desc()).all())


@router.get("/api/snapshots/{snapshot_id}", response_model=SnapshotDetail)
def get_snapshot(snapshot_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return require_snapshot(db, snapshot_id, user.id)


MAX_FOLDERS = 1000


@router.get("/api/projects/{project_id}/folders", response_model=list[str])
def list_folders(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id)
    return [p for (p,) in db.query(ProjectFolder.path).filter_by(project_id=project_id).order_by(ProjectFolder.path)]


@router.post("/api/projects/{project_id}/folders", response_model=list[str])
def create_folder(project_id: int, body: FolderCreate, db: Session = Depends(get_db),
                        user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "editor")
    if not db.query(ProjectFolder).filter_by(project_id=project_id, path=body.path).first():
        if db.query(ProjectFolder).filter_by(project_id=project_id).count() >= MAX_FOLDERS:
            raise HTTPException(status_code=400, detail=f"A project can have at most {MAX_FOLDERS} empty folders")
        db.add(ProjectFolder(project_id=project_id, path=body.path))
        db.commit()
        emit(notify_files_changed, project_id)
        log_activity(db, project_id, user, "file", f"created folder {body.path}")
    return list_folders(project_id, db, user)


@router.delete("/api/projects/{project_id}/folders", response_model=list[str])
def delete_folder(project_id: int, path: str, db: Session = Depends(get_db),
                        user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "editor")
    path = path.strip("/")
    (db.query(ProjectFolder).filter(ProjectFolder.project_id == project_id)
     .filter((ProjectFolder.path == path) | ProjectFolder.path.startswith(path + "/", autoescape=True))
     .delete(synchronize_session=False))
    db.commit()
    emit(notify_files_changed, project_id)
    return list_folders(project_id, db, user)
