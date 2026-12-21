from collections import Counter
from datetime import timedelta
from fastapi import APIRouter, Depends, File as Upload, HTTPException, Response, UploadFile
from sqlalchemy import func
from sqlalchemy.orm import Session, undefer
from ..auth import get_current_user
from ..database import get_db
from ..models import (
    Activity, ChangeSet, ChatMessage, Comment, File, Organization, OrgMessage, Project, ProjectMember, Review, User,
    utcnow,
)
from ..schemas import ProfileResponse, ProfileUpdate, UserResponse
from .files import _read_limited
from .orgs import log_event, require_org

router = APIRouter(tags=["users"])

MAX_AVATAR_BYTES = 256 * 1024
CACHE = "private, max-age=31536000, immutable"
LANGUAGES = {
    "py": "Python", "js": "JavaScript", "jsx": "JavaScript", "ts": "TypeScript", "tsx": "TypeScript",
    "java": "Java", "c": "C", "h": "C/C++ header", "cpp": "C++", "cc": "C++", "hpp": "C++", "cs": "C#",
    "go": "Go", "rs": "Rust", "rb": "Ruby", "php": "PHP", "kt": "Kotlin", "swift": "Swift", "sql": "SQL",
    "html": "HTML", "css": "CSS", "scss": "CSS", "md": "Markdown", "json": "JSON", "yml": "YAML", "yaml": "YAML",
    "sh": "Shell", "lua": "Lua",
}


def detect_image(data: bytes) -> str | None:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _read_image(file: UploadFile) -> tuple[bytes, str]:
    data = _read_limited(file, MAX_AVATAR_BYTES)
    kind = detect_image(data)
    if not kind:
        raise HTTPException(status_code=400, detail="Use a PNG, JPEG or WebP image")
    return data, kind


def _image(data: bytes | None, kind: str | None) -> Response:
    if not data or not kind:
        raise HTTPException(status_code=404, detail="No picture")
    return Response(content=data, media_type=kind,
                    headers={"Cache-Control": CACHE, "X-Content-Type-Options": "nosniff",
                             "Content-Security-Policy": "default-src 'none'"})


def _set_avatar(obj, data: bytes | None, kind: str | None) -> None:
    obj.avatar, obj.avatar_type = data, kind
    obj.avatar_version = (obj.avatar_version or 0) + 1 if data else 0


@router.put("/api/users/me/avatar", response_model=UserResponse)
def upload_my_avatar(file: UploadFile = Upload(...), db: Session = Depends(get_db),
                           user: User = Depends(get_current_user)):
    _set_avatar(user, *_read_image(file))
    db.commit()
    return user


@router.delete("/api/users/me/avatar", response_model=UserResponse)
def delete_my_avatar(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _set_avatar(user, None, None)
    db.commit()
    return user


@router.get("/api/users/{user_id}/avatar")
def user_avatar(user_id: int, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    u = db.query(User).options(undefer(User.avatar)).filter(User.id == user_id).first()
    return _image(u.avatar if u else None, u.avatar_type if u else None)


@router.patch("/api/users/me", response_model=UserResponse)
def update_me(body: ProfileUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    user.bio = body.bio
    db.commit()
    return user


@router.get("/api/users/me/profile", response_model=ProfileResponse)
def my_profile(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    since = utcnow() - timedelta(days=365)
    days: Counter[str] = Counter()
    for model, author in ((Activity, Activity.actor_id), (Comment, Comment.author_id),
                          (ChatMessage, ChatMessage.author_id), (OrgMessage, OrgMessage.author_id)):
        day = func.date(model.created_at)
        for d, n in (db.query(day, func.count()).filter(author == user.id, model.created_at >= since)
                     .group_by(day).all()):
            days[str(d)] += n

    project_ids = [pid for (pid,) in db.query(ProjectMember.project_id).filter(ProjectMember.user_id == user.id)]
    langs: Counter[str] = Counter()
    for (name,) in db.query(File.name).filter(File.project_id.in_(project_ids or [-1])):
        ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
        if ext in LANGUAGES:
            langs[LANGUAGES[ext]] += 1

    totals = {
        "projects": len(project_ids),
        "comments": db.query(Comment).filter(Comment.author_id == user.id).count(),
        "messages": db.query(ChatMessage).filter(ChatMessage.author_id == user.id).count()
        + db.query(OrgMessage).filter(OrgMessage.author_id == user.id, OrgMessage.deleted.is_(False)).count(),
        "changes_merged": db.query(ChangeSet).filter(ChangeSet.author_id == user.id, ChangeSet.status == "merged").count(),
        "reviews": db.query(Review).filter(Review.author_id == user.id).count(),
    }
    recent = (db.query(Activity, Project.name).join(Project, Project.id == Activity.project_id)
              .filter(Activity.actor_id == user.id, Activity.project_id.in_(project_ids or [-1]))
              .order_by(Activity.id.desc()).limit(15).all())
    return {
        "user": user, "days": dict(days), "totals": totals,
        "languages": [{"name": n, "files": c} for n, c in langs.most_common(6)],
        "recent": [{"kind": a.kind, "summary": a.summary, "project_id": a.project_id, "project_name": name,
                    "created_at": a.created_at} for a, name in recent],
    }


@router.get("/api/orgs/{org_id}/avatar")
def org_avatar(org_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_org(db, org_id, user.id)
    org = db.query(Organization).options(undefer(Organization.avatar)).filter(Organization.id == org_id).first()
    return _image(org.avatar, org.avatar_type)


@router.put("/api/orgs/{org_id}/avatar")
def upload_org_avatar(org_id: int, file: UploadFile = Upload(...), db: Session = Depends(get_db),
                            user: User = Depends(get_current_user)):
    require_org(db, org_id, user.id, "admin")
    org = db.get(Organization, org_id)
    _set_avatar(org, *_read_image(file))
    log_event(db, org_id, user.id, "avatar_changed")
    db.commit()
    return {"avatar_v": org.avatar_version}


@router.delete("/api/orgs/{org_id}/avatar")
def delete_org_avatar(org_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_org(db, org_id, user.id, "admin")
    org = db.get(Organization, org_id)
    _set_avatar(org, None, None)
    db.commit()
    return {"avatar_v": 0}
