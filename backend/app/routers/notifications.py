from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session, joinedload
from ..auth import get_current_user
from ..database import get_db
from ..events import notification_out
from ..models import Notification, User
from ..schemas import NotificationList, NotificationsRead

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


@router.get("", response_model=NotificationList)
def list_notifications(limit: int = Query(default=50, ge=1, le=200), db: Session = Depends(get_db),
                       user: User = Depends(get_current_user)):
    rows = (db.query(Notification).options(joinedload(Notification.actor), joinedload(Notification.project), joinedload(Notification.org),
                                           joinedload(Notification.file))
            .filter(Notification.user_id == user.id).order_by(Notification.id.desc()).limit(limit).all())
    unread = db.query(Notification).filter(Notification.user_id == user.id, Notification.read.is_(False)).count()
    return {"items": [notification_out(n) for n in rows], "unread": unread}


@router.post("/read", response_model=NotificationList)
def mark_read(body: NotificationsRead, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = db.query(Notification).filter(Notification.user_id == user.id, Notification.read.is_(False))
    if not body.all:
        q = q.filter(Notification.id.in_(body.ids or [-1]))
    q.update({Notification.read: True}, synchronize_session=False)
    db.commit()
    return list_notifications(50, db, user)
