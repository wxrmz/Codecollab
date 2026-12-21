from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload
from ..access import ROLE_RANK, require_project
from ..auth import get_current_user
from ..realtime import emit
from ..collab import set_live_content
from ..database import get_db
from ..events import log_activity, member_ids, notify
from ..models import ChangeSet, ChangeSetFile, File, User, utcnow
from ..realtime import notify_files_changed, notify_project
from ..schemas import ChangeSetCreate, ChangeSetDecision, ChangeSetDetail, ChangeSetSummary

router = APIRouter(prefix="/api/projects", tags=["changes"])


def _summary(c: ChangeSet) -> dict:
    return {"id": c.id, "title": c.title, "status": c.status, "author": c.author, "decided_by": c.decided_by,
            "created_at": c.created_at, "decided_at": c.decided_at, "file_count": len(c.files)}


def _detail(db: Session, c: ChangeSet) -> dict:
    current = {f.name: f.content for f in db.query(File).filter(
        File.project_id == c.project_id, File.name.in_([cf.path for cf in c.files]))}
    files = []
    for cf in c.files:
        now = current.get(cf.path)
        if cf.action == "add":
            conflict = now is not None
        else:
            conflict = now is None or now != cf.base_content
        files.append({"path": cf.path, "action": cf.action, "base_content": cf.base_content,
                      "new_content": cf.new_content, "current_content": now,
                      "conflict": conflict and c.status == "open"})
    return {**_summary(c), "description": c.description, "files": files}


def _get(db: Session, project_id: int, change_id: int) -> ChangeSet:
    c = db.get(ChangeSet, change_id)
    if not c or c.project_id != project_id:
        raise HTTPException(status_code=404, detail="Change not found")
    return c


def _changed(project_id: int, c: ChangeSet) -> None:
    emit(notify_project, project_id, "changes_changed", {"id": c.id, "status": c.status})


@router.get("/{project_id}/changes", response_model=list[ChangeSetSummary])
def list_changes(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id)
    rows = (db.query(ChangeSet).options(joinedload(ChangeSet.author), joinedload(ChangeSet.decided_by),
                                        joinedload(ChangeSet.files))
            .filter(ChangeSet.project_id == project_id).order_by(ChangeSet.id.desc()).all())
    rows.sort(key=lambda c: c.status != "open")
    return [_summary(c) for c in rows]


@router.post("/{project_id}/changes", response_model=ChangeSetDetail)
def create_change(project_id: int, body: ChangeSetCreate, db: Session = Depends(get_db),
                        user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "reviewer")
    paths = [f.path for f in body.files]
    if len(set(paths)) != len(paths):
        raise HTTPException(status_code=400, detail="Each file can appear only once in a change")
    existing = {f.name: f.content for f in db.query(File).filter(File.project_id == project_id, File.name.in_(paths))}
    c = ChangeSet(project_id=project_id, author_id=user.id, title=body.title, description=body.description.strip())
    for f in body.files:
        base = existing.get(f.path)
        if f.delete:
            if base is None:
                raise HTTPException(status_code=400, detail=f"{f.path} does not exist, so it cannot be deleted")
            c.files.append(ChangeSetFile(path=f.path, action="delete", base_content=base, new_content=""))
        elif base is None:
            c.files.append(ChangeSetFile(path=f.path, action="add", base_content="", new_content=f.content))
        elif base != f.content:
            c.files.append(ChangeSetFile(path=f.path, action="modify", base_content=base, new_content=f.content))
    if not c.files:
        raise HTTPException(status_code=400, detail="Nothing changed: the files are the same as in the project")
    db.add(c)
    db.commit()
    db.refresh(c)
    notify(db, member_ids(db, project_id), actor=user, project_id=project_id, kind="change_opened",
                 text=f"proposed “{c.title}” ({len(c.files)} files)", change_id=c.id)
    log_activity(db, project_id, user, "change", f"proposed “{c.title}”", change_id=c.id)
    _changed(project_id, c)
    return _detail(db, c)


@router.get("/{project_id}/changes/{change_id}", response_model=ChangeSetDetail)
def get_change(project_id: int, change_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id)
    return _detail(db, _get(db, project_id, change_id))


@router.post("/{project_id}/changes/{change_id}/merge", response_model=ChangeSetDetail)
def merge_change(project_id: int, change_id: int, body: ChangeSetDecision, db: Session = Depends(get_db),
                       user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "editor")
    c = _get(db, project_id, change_id)
    if c.status != "open":
        raise HTTPException(status_code=400, detail=f"This change is already {c.status}")
    detail = _detail(db, c)
    conflicts = [f["path"] for f in detail["files"] if f["conflict"]]
    if conflicts:
        raise HTTPException(status_code=409, detail="These files changed since the proposal: " + ", ".join(conflicts)
                            + ". Close it and propose again from the current code.")
    by_name = {f.name: f for f in db.query(File).filter(File.project_id == project_id,
                                                        File.name.in_([cf.path for cf in c.files]))}
    live: list[tuple[int, str]] = []
    for cf in c.files:
        if cf.action == "add":
            db.add(File(project_id=project_id, name=cf.path, content=cf.new_content))
        elif cf.action == "modify":
            by_name[cf.path].content = cf.new_content
            live.append((by_name[cf.path].id, cf.new_content))
        else:
            db.delete(by_name[cf.path])
    c.status, c.decided_by_id, c.decided_at = "merged", user.id, utcnow()
    db.commit()
    db.refresh(c)
    for file_id, content in live:
        set_live_content(file_id, content)
    emit(notify_files_changed, project_id)
    notify(db, [c.author_id], actor=user, project_id=project_id, kind="change_merged",
                 text=f"merged “{c.title}”" + (f": {body.note[:150]}" if body.note.strip() else ""), change_id=c.id)
    log_activity(db, project_id, user, "change", f"merged “{c.title}” ({len(c.files)} files)", change_id=c.id)
    _changed(project_id, c)
    return _detail(db, c)


@router.post("/{project_id}/changes/{change_id}/close", response_model=ChangeSetDetail)
def close_change(project_id: int, change_id: int, body: ChangeSetDecision, db: Session = Depends(get_db),
                       user: User = Depends(get_current_user)):
    role = require_project(db, project_id, user.id)
    c = _get(db, project_id, change_id)
    if c.author_id != user.id and ROLE_RANK[role] < ROLE_RANK["editor"]:
        raise HTTPException(status_code=403, detail="Only the author or an editor can close a change")
    if c.status != "open":
        raise HTTPException(status_code=400, detail=f"This change is already {c.status}")
    c.status, c.decided_by_id, c.decided_at = "closed", user.id, utcnow()
    db.commit()
    db.refresh(c)
    notify(db, [c.author_id], actor=user, project_id=project_id, kind="change_closed",
                 text=f"closed “{c.title}”" + (f": {body.note[:150]}" if body.note.strip() else ""), change_id=c.id)
    log_activity(db, project_id, user, "change", f"closed “{c.title}”", change_id=c.id)
    _changed(project_id, c)
    return _detail(db, c)
