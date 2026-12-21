from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session, joinedload
from ..access import RateLimiter, require_project
from ..auth import get_current_user
from ..realtime import emit
from ..database import get_db
from ..events import notify
from ..models import Activity, ChatMessage, User
from ..realtime import notify_project
from ..schemas import ActivityResponse, ChatCreate, ChatMessageResponse
from .comments import mentioned_user_ids

router = APIRouter(prefix="/api/projects", tags=["chat"])
chat_limiter = RateLimiter("project-chat", limit=40, window_s=30)


@router.get("/{project_id}/chat", response_model=list[ChatMessageResponse])
def list_chat(project_id: int, before_id: int | None = Query(default=None, ge=1),
              limit: int = Query(default=50, ge=1, le=200), db: Session = Depends(get_db),
              user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id)
    q = db.query(ChatMessage).options(joinedload(ChatMessage.author)).filter(ChatMessage.project_id == project_id)
    if before_id:
        q = q.filter(ChatMessage.id < before_id)
    return list(reversed(q.order_by(ChatMessage.id.desc()).limit(limit).all()))


@router.post("/{project_id}/chat", response_model=ChatMessageResponse)
def post_chat(project_id: int, body: ChatCreate, db: Session = Depends(get_db),
                    user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id)
    chat_limiter.check(str(user.id))
    m = ChatMessage(project_id=project_id, author_id=user.id, text=body.text)
    db.add(m)
    db.commit()
    db.refresh(m)
    out = ChatMessageResponse.model_validate(m).model_dump(mode="json")
    emit(notify_project, project_id, "chat_message", out)
    notify(db, mentioned_user_ids(db, project_id, body.text, user.id), actor=user, project_id=project_id,
                 kind="chat_mention", text=body.text[:200])
    return out


@router.get("/{project_id}/activity", response_model=list[ActivityResponse])
def list_activity(project_id: int, before_id: int | None = Query(default=None, ge=1),
                  limit: int = Query(default=100, ge=1, le=300), db: Session = Depends(get_db),
                  user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id)
    q = db.query(Activity).options(joinedload(Activity.actor)).filter(Activity.project_id == project_id)
    if before_id:
        q = q.filter(Activity.id < before_id)
    return q.order_by(Activity.id.desc()).limit(limit).all()
