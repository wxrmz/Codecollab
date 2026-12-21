import re
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..access import require_comment, require_file
from ..auth import get_current_user
from ..realtime import emit
from ..database import get_db
from ..models import Comment, ProjectMember, User
from ..events import log_activity, notify
from ..realtime import notify_file
from ..schemas import CommentCreate, CommentEdit, CommentResolve, CommentResponse

router = APIRouter(prefix="/api/comments", tags=["comments"])


MENTION_RE = re.compile(r"(?:^|[^\w.@-])@([\w.\-]{3,50})")


def mentioned_user_ids(db: Session, project_id: int, text: str, author_id: int) -> list[int]:
    found = MENTION_RE.findall(text)
    names = set(found) | {n.rstrip(".") for n in found}
    if not names:
        return []
    rows = (db.query(User.id).join(ProjectMember, ProjectMember.user_id == User.id)
            .filter(ProjectMember.project_id == project_id, User.username.in_(names), User.id != author_id))
    return [uid for (uid,) in rows]


def _out(c: Comment) -> dict:
    return CommentResponse.model_validate(c).model_dump(mode="json")


@router.get("/{file_id}", response_model=list[CommentResponse])
def get_comments(file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_file(db, file_id, user.id)
    return (db.query(Comment).filter(Comment.file_id == file_id)
            .order_by(Comment.line_number, Comment.created_at, Comment.id).all())


@router.post("/{file_id}", response_model=CommentResponse)
def create_comment(file_id: int, body: CommentCreate, db: Session = Depends(get_db),
                         user: User = Depends(get_current_user)):
    require_file(db, file_id, user.id, "reviewer")
    line = body.line_number
    if body.parent_id is not None:
        parent = db.get(Comment, body.parent_id)
        if not parent or parent.file_id != file_id:
            raise HTTPException(status_code=404, detail="Parent comment not found")
        if parent.parent_id is not None:
            raise HTTPException(status_code=400, detail="Replies can only be added to a top-level comment")
        line = parent.line_number
    c = Comment(file_id=file_id, author_id=user.id, parent_id=body.parent_id, line_number=line,
                text=body.text, suggestion=(body.suggestion if body.parent_id is None else None) or None)
    db.add(c)
    db.commit()
    db.refresh(c)
    out = _out(c)
    emit(notify_file, file_id, "comment_created", out)
    f = c.file
    where = {"actor": user, "project_id": f.project_id, "file_id": f.id, "line": c.line_number}
    mentioned = set(mentioned_user_ids(db, f.project_id, c.text, user.id))
    notify(db, mentioned, kind="mention", text=c.text[:200], **where)
    if c.parent_id is not None:
        root = db.get(Comment, c.parent_id)
        thread = {root.author_id} | {r.author_id for r in root.replies}
        notify(db, thread - mentioned, kind="reply", text=c.text[:200], **where)
    else:
        log_activity(db, f.project_id, user, "comment", f"commented on {f.name}:{c.line_number}", file_id=f.id)
    return out


@router.patch("/{comment_id}", response_model=CommentResponse)
def edit_comment(comment_id: int, body: CommentEdit, db: Session = Depends(get_db),
                       user: User = Depends(get_current_user)):
    c, _ = require_comment(db, comment_id, user.id, "reviewer")
    if c.author_id != user.id:
        raise HTTPException(status_code=403, detail="Only the author can edit a comment")
    c.text = body.text
    db.commit()
    db.refresh(c)
    emit(notify_file, c.file_id, "comment_updated", _out(c))
    return c


@router.patch("/{comment_id}/resolve", response_model=CommentResponse)
def resolve_comment(comment_id: int, body: CommentResolve, db: Session = Depends(get_db),
                          user: User = Depends(get_current_user)):
    c, _ = require_comment(db, comment_id, user.id, "reviewer")
    if c.parent_id is not None:
        raise HTTPException(status_code=400, detail="Only top-level comments can be resolved")
    c.resolved = body.resolved
    db.commit()
    db.refresh(c)
    emit(notify_file, c.file_id, "comment_updated", _out(c))
    return c


@router.delete("/{comment_id}")
def delete_comment(comment_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    c, role = require_comment(db, comment_id, user.id)
    if c.author_id != user.id and role != "owner":
        raise HTTPException(status_code=403, detail="Only the author or the project owner can delete a comment")
    file_id, ids = c.file_id, [c.id] + [r.id for r in c.replies]
    db.delete(c)
    db.commit()
    for i in ids:
        emit(notify_file, file_id, "comment_deleted", {"id": i})
    return {"ok": True}
