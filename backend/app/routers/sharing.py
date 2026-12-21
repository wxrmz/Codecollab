import io
import re
import secrets
import zipfile
from datetime import datetime, timezone
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from sqlalchemy.orm import Session
from ..access import RateLimiter, require_project
from ..auth import get_current_user
from ..database import get_db
from ..events import log_activity
from ..models import File, Project, ProjectFolder, User
from ..schemas import GithubPush, GithubPushResult, PublicFileContent, PublicProject, ShareLink

router = APIRouter(tags=["sharing"])

public_limiter = RateLimiter("public-link", limit=120)
push_limiter = RateLimiter("github-push", limit=5)
GITHUB_API = "https://api.github.com"
MAX_PUSH_FILES = 1000


def _slug(name: str) -> str:
    return re.sub(r"[^\w.-]+", "-", name).strip("-.") or "project"


def build_zip(db: Session, project: Project) -> bytes:
    root = _slug(project.name)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in db.query(File).filter(File.project_id == project.id).order_by(File.name):
            zf.writestr(f"{root}/{f.name}", f.content)
        for (path,) in db.query(ProjectFolder.path).filter(ProjectFolder.project_id == project.id):
            zf.writestr(f"{root}/{path}/", "")
    return buf.getvalue()


@router.get("/api/projects/{project_id}/export")
def export_zip(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id)
    p = db.get(Project, project_id)
    return Response(build_zip(db, p), media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{_slug(p.name)}.zip"'})


@router.get("/api/projects/{project_id}/share-link", response_model=ShareLink)
def get_share_link(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "owner")
    return {"token": db.get(Project, project_id).share_token}


@router.post("/api/projects/{project_id}/share-link", response_model=ShareLink)
def create_share_link(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "owner")
    p = db.get(Project, project_id)
    p.share_token = secrets.token_urlsafe(24)
    db.commit()
    log_activity(db, project_id, user, "share", "created a read-only link")
    return {"token": p.share_token}


@router.delete("/api/projects/{project_id}/share-link", response_model=ShareLink)
def delete_share_link(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "owner")
    p = db.get(Project, project_id)
    if p.share_token:
        p.share_token = None
        db.commit()
        log_activity(db, project_id, user, "share", "turned off the read-only link")
    return {"token": None}


def _shared(db: Session, token: str, request: Request) -> Project:
    public_limiter.check(request.client.host if request.client else "unknown")
    p = db.query(Project).filter(Project.share_token == token).first() if 20 <= len(token) <= 64 else None
    if not p:
        raise HTTPException(status_code=404, detail="This link does not exist or was turned off")
    return p


@router.get("/api/public/{token}", response_model=PublicProject)
def public_project(token: str, request: Request, db: Session = Depends(get_db)):
    p = _shared(db, token, request)
    files = db.query(File.id, File.name).filter(File.project_id == p.id).order_by(File.name).all()
    folders = [f for (f,) in db.query(ProjectFolder.path).filter(ProjectFolder.project_id == p.id)]
    return {"name": p.name, "files": [{"id": i, "name": n} for i, n in files], "folders": folders}


@router.get("/api/public/{token}/files/{file_id}", response_model=PublicFileContent)
def public_file(token: str, file_id: int, request: Request, db: Session = Depends(get_db)):
    p = _shared(db, token, request)
    f = db.get(File, file_id)
    if not f or f.project_id != p.id:
        raise HTTPException(status_code=404, detail="File not found")
    return f


class _GithubError(Exception):
    pass


def _gh(client: httpx.Client, method: str, path: str, **kw) -> dict:
    r = client.request(method, GITHUB_API + path, **kw)
    if r.status_code in (200, 201):
        return r.json()
    if r.status_code == 401:
        raise _GithubError("GitHub rejected the token")
    if r.status_code == 403:
        raise _GithubError("The token has no write access to this repository (needs Contents: read and write)")
    if r.status_code == 404:
        raise _GithubError("Repository or branch not found, or the token cannot see it")
    if r.status_code == 409:
        raise _GithubError("The repository is empty: create a first commit on GitHub, then push again")
    if r.status_code == 422:
        raise _GithubError("GitHub refused the change (is the branch protected?)")
    raise _GithubError("GitHub request failed")


def push_to_github(files: list[tuple[str, str]], body: GithubPush) -> str:
    headers = {"Authorization": f"Bearer {body.token.get_secret_value()}", "Accept": "application/vnd.github+json",
               "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "CodeCollab"}
    repo = f"/repos/{body.owner}/{body.repo}"
    with httpx.Client(timeout=60, follow_redirects=False, headers=headers) as client:
        ref = _gh(client, "GET", f"{repo}/git/ref/heads/{body.branch}")
        parent = ref["object"]["sha"]
        base_tree = (_gh(client, "GET", f"{repo}/git/commits/{parent}"))["tree"]["sha"]
        tree = _gh(client, "POST", f"{repo}/git/trees", json={
            "base_tree": base_tree,
            "tree": [{"path": name, "mode": "100644", "type": "blob", "content": content} for name, content in files],
        })
        commit = _gh(client, "POST", f"{repo}/git/commits", json={
            "message": body.message, "tree": tree["sha"], "parents": [parent],
            "author": {"name": "CodeCollab", "email": "codecollab@users.noreply.github.com",
                       "date": datetime.now(timezone.utc).isoformat()},
        })
        _gh(client, "PATCH", f"{repo}/git/refs/heads/{body.branch}", json={"sha": commit["sha"]})
    return commit.get("html_url") or f"https://github.com/{body.owner}/{body.repo}/commit/{commit['sha']}"


@router.post("/api/projects/{project_id}/github-push", response_model=GithubPushResult)
def github_push(project_id: int, body: GithubPush, db: Session = Depends(get_db),
                      user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "editor")
    push_limiter.check(str(user.id))
    files = [(n, c) for n, c in db.query(File.name, File.content).filter(File.project_id == project_id).order_by(File.name)]
    if not files:
        raise HTTPException(status_code=400, detail="The project has no files to push")
    if len(files) > MAX_PUSH_FILES:
        raise HTTPException(status_code=400, detail=f"At most {MAX_PUSH_FILES} files can be pushed at once")
    try:
        url = push_to_github(files, body)
    except _GithubError as e:
        raise HTTPException(status_code=502, detail=str(e)) from None
    except (httpx.HTTPError, KeyError, ValueError):
        raise HTTPException(status_code=502, detail="Could not reach GitHub") from None
    log_activity(db, project_id, user, "github",
                       f"pushed {len(files)} files to github.com/{body.owner}/{body.repo} ({body.branch})")
    return {"commit_url": url, "files": len(files)}
