from collections.abc import Iterable
from sqlalchemy.orm import Session
from .models import Activity, Notification, ProjectMember, User
from .realtime import emit, notify_project, notify_user
from .schemas import ActivityResponse, NotificationResponse


def notification_out(n: Notification) -> dict:
    return NotificationResponse(
        id=n.id, kind=n.kind, text=n.text, project_id=n.project_id, project_name=n.project.name if n.project else None,
        org_id=n.org_id, org_name=n.org.name if n.org else None,
        file_id=n.file_id, file_name=n.file.name if n.file else None, line=n.line, change_id=n.change_id,
        actor={"id": n.actor.id, "username": n.actor.username, "avatar_v": n.actor.avatar_version}, read=n.read, created_at=n.created_at,
    ).model_dump(mode="json")


def member_ids(db: Session, project_id: int) -> list[int]:
    return [uid for (uid,) in db.query(ProjectMember.user_id).filter(ProjectMember.project_id == project_id)]


def notify(db: Session, recipients: Iterable[int], *, actor: User, project_id: int, kind: str, text: str,
                 file_id: int | None = None, line: int | None = None, change_id: int | None = None) -> None:
    members = set(member_ids(db, project_id))
    rows = [Notification(user_id=uid, actor_id=actor.id, project_id=project_id, kind=kind, text=text[:300],
                         file_id=file_id, line=line, change_id=change_id)
            for uid in sorted(set(recipients)) if uid != actor.id and uid in members]
    if not rows:
        return
    db.add_all(rows)
    db.commit()
    for n in rows:
        emit(notify_user, n.user_id, "notification", notification_out(n))


def log_activity(db: Session, project_id: int, actor: User, kind: str, summary: str,
                       file_id: int | None = None, change_id: int | None = None) -> None:
    a = Activity(project_id=project_id, actor_id=actor.id, kind=kind, summary=summary[:500],
                 file_id=file_id, change_id=change_id)
    db.add(a)
    db.commit()
    db.refresh(a)
    emit(notify_project, project_id, "activity", ActivityResponse.model_validate(a).model_dump(mode="json"))
