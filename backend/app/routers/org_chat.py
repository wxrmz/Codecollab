from collections import defaultdict
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload
from ..access import RateLimiter
from ..auth import get_current_user
from ..realtime import emit
from ..database import get_db
from ..models import Notification, OrgMember, OrgMessage, OrgReaction, User, utcnow
from ..realtime import notify_org, notify_user
from ..events import notification_out
from ..schemas import OrgMessageCreate, OrgMessageEdit, OrgMessageResponse, ReactionToggle, UserRef
from .comments import MENTION_RE
from .orgs import ORG_RANK, require_org

router = APIRouter(prefix="/api/orgs", tags=["org-chat"])

chat_limiter = RateLimiter("org-chat", limit=40, window_s=30)


def _speaker(db: Session, org_id: int, user: User) -> str:
    role = require_org(db, org_id, user.id)
    me = db.query(OrgMember).filter_by(org_id=org_id, user_id=user.id).first()
    if me.muted_until and me.muted_until > utcnow():
        raise HTTPException(status_code=403, detail=f"You are muted until {me.muted_until.isoformat(timespec='minutes')} UTC")
    chat_limiter.check(str(user.id))
    return role


def message_out(m: OrgMessage) -> dict:
    by_emoji: dict[str, list[int]] = defaultdict(list)
    for r in m.reactions:
        by_emoji[r.emoji].append(r.user_id)
    reply = None
    if m.reply_to is not None:
        q = m.reply_to
        reply = {"id": q.id, "author": UserRef.model_validate(q.author), "text": "" if q.deleted else q.text[:140],
                 "deleted": q.deleted}
    return OrgMessageResponse(
        id=m.id, org_id=m.org_id, author=UserRef.model_validate(m.author), text=m.text, reply_to=reply,
        edited=m.edited_at is not None, deleted=m.deleted,
        reactions=[{"emoji": e, "user_ids": ids} for e, ids in by_emoji.items()], created_at=m.created_at,
    ).model_dump(mode="json")


def _message(db: Session, org_id: int, message_id: int) -> OrgMessage:
    m = db.query(OrgMessage).filter_by(id=message_id, org_id=org_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Message not found")
    return m


def _push(db: Session, m: OrgMessage) -> dict:
    db.commit()
    db.refresh(m)
    out = message_out(m)
    emit(notify_org, m.org_id, "org_message", out)
    return out


@router.get("/{org_id}/messages", response_model=list[OrgMessageResponse])
def list_messages(org_id: int, before_id: int | None = Query(default=None, ge=1),
                  limit: int = Query(default=50, ge=1, le=200), db: Session = Depends(get_db),
                  user: User = Depends(get_current_user)):
    require_org(db, org_id, user.id)
    q = (db.query(OrgMessage)
         .options(joinedload(OrgMessage.author), joinedload(OrgMessage.reactions),
                  joinedload(OrgMessage.reply_to).joinedload(OrgMessage.author))
         .filter(OrgMessage.org_id == org_id))
    if before_id:
        q = q.filter(OrgMessage.id < before_id)
    rows = q.order_by(OrgMessage.id.desc()).limit(limit).all()
    return [message_out(m) for m in reversed(rows)]


@router.post("/{org_id}/messages", response_model=OrgMessageResponse)
def post_message(org_id: int, body: OrgMessageCreate, db: Session = Depends(get_db),
                       user: User = Depends(get_current_user)):
    _speaker(db, org_id, user)
    if body.reply_to_id is not None and not db.query(OrgMessage.id).filter_by(id=body.reply_to_id, org_id=org_id).first():
        raise HTTPException(status_code=400, detail="The message you reply to is not in this organization")
    m = OrgMessage(org_id=org_id, author_id=user.id, text=body.text, reply_to_id=body.reply_to_id)
    db.add(m)
    out = _push(db, m)
    _notify_mentions(db, org_id, user, body.text)
    return out


def _notify_mentions(db: Session, org_id: int, actor: User, text: str) -> None:
    found = MENTION_RE.findall(text)
    names = set(found) | {n.rstrip(".") for n in found}
    if not names:
        return
    ids = [uid for (uid,) in db.query(User.id).join(OrgMember, OrgMember.user_id == User.id)
           .filter(OrgMember.org_id == org_id, User.username.in_(names), User.id != actor.id)]
    rows = [Notification(user_id=uid, actor_id=actor.id, org_id=org_id, kind="org_mention", text=text[:300])
            for uid in ids]
    if not rows:
        return
    db.add_all(rows)
    db.commit()
    for n in rows:
        emit(notify_user, n.user_id, "notification", notification_out(n))


@router.patch("/{org_id}/messages/{message_id}", response_model=OrgMessageResponse)
def edit_message(org_id: int, message_id: int, body: OrgMessageEdit, db: Session = Depends(get_db),
                       user: User = Depends(get_current_user)):
    _speaker(db, org_id, user)
    m = _message(db, org_id, message_id)
    if m.author_id != user.id:
        raise HTTPException(status_code=403, detail="Only the author can edit a message")
    if m.deleted:
        raise HTTPException(status_code=400, detail="This message was deleted")
    if m.text != body.text:
        m.text, m.edited_at = body.text, utcnow()
    return _push(db, m)


@router.delete("/{org_id}/messages/{message_id}", response_model=OrgMessageResponse)
def delete_message(org_id: int, message_id: int, db: Session = Depends(get_db),
                         user: User = Depends(get_current_user)):
    role = require_org(db, org_id, user.id)
    m = _message(db, org_id, message_id)
    if m.author_id != user.id:
        author_role = db.query(OrgMember.role).filter_by(org_id=org_id, user_id=m.author_id).scalar()
        if ORG_RANK[role] < ORG_RANK["moderator"] or (author_role and ORG_RANK[author_role] >= ORG_RANK[role]):
            raise HTTPException(status_code=403, detail="You can't delete this message")
    m.deleted, m.text = True, ""
    m.reactions.clear()
    return _push(db, m)


@router.post("/{org_id}/messages/{message_id}/reactions", response_model=OrgMessageResponse)
def toggle_reaction(org_id: int, message_id: int, body: ReactionToggle, db: Session = Depends(get_db),
                          user: User = Depends(get_current_user)):
    _speaker(db, org_id, user)
    m = _message(db, org_id, message_id)
    if m.deleted:
        raise HTTPException(status_code=400, detail="This message was deleted")
    mine = next((r for r in m.reactions if r.user_id == user.id and r.emoji == body.emoji), None)
    if mine:
        m.reactions.remove(mine)
    else:
        m.reactions.append(OrgReaction(user_id=user.id, emoji=body.emoji))
    return _push(db, m)
