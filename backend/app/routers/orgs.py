from datetime import timedelta
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload
from .. import realtime
from ..realtime import emit
from ..auth import get_current_user
from ..database import get_db
from ..models import Organization, OrgBan, OrgEvent, OrgMember, Project, ProjectMember, User, utcnow
from ..schemas import (
    OrgBanResponse, OrgCreate, OrgDetail, OrgEventResponse, OrgMemberAdd, OrgMemberResponse, OrgMemberUpdate,
    OrgMute, OrgResponse, OrgTransfer, UserRef,
)

router = APIRouter(prefix="/api/orgs", tags=["orgs"])

ORG_RANK = {"member": 0, "moderator": 1, "admin": 2, "owner": 3}
MUTE_SECONDS = {"10m": 600, "1h": 3600, "24h": 86400}
ORG_PROJECT_ROLE = "editor"
MAX_ORGS_PER_USER = 50


def org_role(db: Session, org_id: int, user_id: int) -> str | None:
    m = db.query(OrgMember).filter_by(org_id=org_id, user_id=user_id).first()
    return m.role if m else None


def require_org(db: Session, org_id: int, user_id: int, min_role: str = "member") -> str:
    role = org_role(db, org_id, user_id)
    if role is None:
        raise HTTPException(status_code=404, detail="Organization not found")
    if ORG_RANK[role] < ORG_RANK[min_role]:
        raise HTTPException(status_code=403, detail="You don't have permission for this action")
    return role


def can_act(actor_role: str, target_role: str) -> bool:
    return ORG_RANK[actor_role] > ORG_RANK[target_role]


def _forbid_unless(ok: bool) -> None:
    if not ok:
        raise HTTPException(status_code=403, detail="You don't have permission for this action")


def log_event(db: Session, org_id: int, actor_id: int, kind: str, target_id: int | None = None,
              detail: str = "") -> None:
    db.add(OrgEvent(org_id=org_id, actor_id=actor_id, target_id=target_id, kind=kind, detail=detail[:200]))


def grant(db: Session, project_id: int, user_ids: list[int]) -> None:
    have = {uid for (uid,) in db.query(ProjectMember.user_id).filter(ProjectMember.project_id == project_id)}
    for uid in user_ids:
        if uid not in have:
            db.add(ProjectMember(project_id=project_id, user_id=uid, role=ORG_PROJECT_ROLE, via_org=True))


def revoke(db: Session, project_ids: list[int], user_ids: list[int] | None = None) -> None:
    if not project_ids:
        return
    q = db.query(ProjectMember).filter(ProjectMember.project_id.in_(project_ids), ProjectMember.via_org.is_(True))
    if user_ids is not None:
        q = q.filter(ProjectMember.user_id.in_(user_ids))
    q.delete(synchronize_session=False)


def org_project_ids(db: Session, org_id: int) -> list[int]:
    return [pid for (pid,) in db.query(Project.id).filter(Project.org_id == org_id)]


def _counts(db: Session, org_ids: list[int]) -> tuple[dict[int, int], dict[int, int]]:
    members = dict(db.query(OrgMember.org_id, func.count()).filter(OrgMember.org_id.in_(org_ids))
                   .group_by(OrgMember.org_id).all())
    projects = dict(db.query(Project.org_id, func.count()).filter(Project.org_id.in_(org_ids))
                    .group_by(Project.org_id).all())
    return members, projects


def _members_out(db: Session, org_id: int) -> list[OrgMemberResponse]:
    rows = db.query(OrgMember).filter_by(org_id=org_id).all()
    rows.sort(key=lambda m: (-ORG_RANK[m.role], m.user.username.lower()))
    now = utcnow()
    return [OrgMemberResponse(user=UserRef.model_validate(m.user), role=m.role, joined_at=m.joined_at,
                              muted_until=m.muted_until if m.muted_until and m.muted_until > now else None)
            for m in rows]


def _detail(db: Session, org: Organization, role: str) -> OrgDetail:
    members = _members_out(db, org.id)
    return OrgDetail(id=org.id, name=org.name, description=org.description, created_at=org.created_at, role=role,
                     avatar_v=org.avatar_version, member_count=len(members), project_count=len(org_project_ids(db, org.id)), members=members)


@router.get("/", response_model=list[OrgResponse])
def list_orgs(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = (db.query(Organization, OrgMember.role).join(OrgMember, OrgMember.org_id == Organization.id)
            .filter(OrgMember.user_id == user.id).order_by(Organization.name).all())
    members, projects = _counts(db, [o.id for o, _ in rows])
    return [OrgResponse(id=o.id, name=o.name, description=o.description, created_at=o.created_at, role=role,
                        avatar_v=o.avatar_version, member_count=members.get(o.id, 0), project_count=projects.get(o.id, 0))
            for o, role in rows]


@router.post("/", response_model=OrgDetail)
def create_org(body: OrgCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if db.query(OrgMember).filter_by(user_id=user.id).count() >= MAX_ORGS_PER_USER:
        raise HTTPException(status_code=400, detail=f"You can be in at most {MAX_ORGS_PER_USER} organizations")
    org = Organization(name=body.name, description=body.description, owner_id=user.id)
    org.members.append(OrgMember(user_id=user.id, role="owner"))
    db.add(org)
    db.flush()
    log_event(db, org.id, user.id, "org_created")
    db.commit()
    return _detail(db, org, "owner")


@router.get("/{org_id}", response_model=OrgDetail)
def get_org(org_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    role = require_org(db, org_id, user.id)
    return _detail(db, db.get(Organization, org_id), role)


@router.patch("/{org_id}", response_model=OrgDetail)
def update_org(org_id: int, body: OrgCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    role = require_org(db, org_id, user.id, "admin")
    org = db.get(Organization, org_id)
    org.name, org.description = body.name, body.description
    log_event(db, org_id, user.id, "org_updated")
    db.commit()
    return _detail(db, org, role)


@router.delete("/{org_id}")
def delete_org(org_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_org(db, org_id, user.id, "owner")
    pids = org_project_ids(db, org_id)
    revoke(db, pids)
    db.query(Project).filter(Project.org_id == org_id).update({Project.org_id: None}, synchronize_session=False)
    db.delete(db.get(Organization, org_id))
    db.commit()
    return {"ok": True}


def _leave(db: Session, org_id: int, m: OrgMember) -> None:
    revoke(db, org_project_ids(db, org_id), [m.user_id])
    own = [pid for (pid,) in db.query(Project.id).filter(Project.org_id == org_id, Project.owner_id == m.user_id)]
    revoke(db, own)
    db.query(Project).filter(Project.id.in_(own)).update({Project.org_id: None}, synchronize_session=False)
    db.delete(m)


@router.post("/{org_id}/members", response_model=OrgDetail)
def add_org_member(org_id: int, body: OrgMemberAdd, db: Session = Depends(get_db),
                   user: User = Depends(get_current_user)):
    role = require_org(db, org_id, user.id, "admin")
    _forbid_unless(can_act(role, body.role))
    target = db.query(User).filter(User.username == body.username.strip()).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if org_role(db, org_id, target.id):
        raise HTTPException(status_code=409, detail="User is already a member")
    if db.query(OrgBan.id).filter_by(org_id=org_id, user_id=target.id).first():
        raise HTTPException(status_code=409, detail="User is banned; unban them first")
    db.add(OrgMember(org_id=org_id, user_id=target.id, role=body.role))
    for pid in org_project_ids(db, org_id):
        grant(db, pid, [target.id])
    log_event(db, org_id, user.id, "member_added", target.id, body.role)
    db.commit()
    return _detail(db, db.get(Organization, org_id), role)


def _org_member_or_404(db: Session, org_id: int, user_id: int) -> OrgMember:
    m = db.query(OrgMember).filter_by(org_id=org_id, user_id=user_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Member not found")
    return m


@router.patch("/{org_id}/members/{user_id}", response_model=OrgDetail)
def update_org_member(org_id: int, user_id: int, body: OrgMemberUpdate, db: Session = Depends(get_db),
                      user: User = Depends(get_current_user)):
    role = require_org(db, org_id, user.id, "admin")
    m = _org_member_or_404(db, org_id, user_id)
    _forbid_unless(can_act(role, m.role) and can_act(role, body.role))
    if m.role != body.role:
        log_event(db, org_id, user.id, "role_changed", user_id, f"{m.role} → {body.role}")
        m.role = body.role
    db.commit()
    return _detail(db, db.get(Organization, org_id), role)


@router.put("/{org_id}/members/{user_id}/mute", response_model=OrgDetail)
def mute_org_member(org_id: int, user_id: int, body: OrgMute, db: Session = Depends(get_db),
                    user: User = Depends(get_current_user)):
    role = require_org(db, org_id, user.id, "moderator")
    m = _org_member_or_404(db, org_id, user_id)
    _forbid_unless(can_act(role, m.role))
    if body.duration == "off":
        m.muted_until = None
        log_event(db, org_id, user.id, "unmuted", user_id)
    else:
        m.muted_until = utcnow() + timedelta(seconds=MUTE_SECONDS[body.duration])
        log_event(db, org_id, user.id, "muted", user_id, body.duration)
    db.commit()
    return _detail(db, db.get(Organization, org_id), role)


@router.post("/{org_id}/transfer", response_model=OrgDetail)
def transfer_org(org_id: int, body: OrgTransfer, db: Session = Depends(get_db),
                 user: User = Depends(get_current_user)):
    require_org(db, org_id, user.id, "owner")
    m = _org_member_or_404(db, org_id, body.user_id)
    if m.user_id == user.id:
        raise HTTPException(status_code=400, detail="You already own this organization")
    me = _org_member_or_404(db, org_id, user.id)
    me.role, m.role, m.muted_until = "admin", "owner", None
    org = db.get(Organization, org_id)
    org.owner_id = m.user_id
    log_event(db, org_id, user.id, "ownership_transferred", m.user_id)
    db.commit()
    return _detail(db, org, "admin")


@router.delete("/{org_id}/members/{user_id}")
def remove_org_member(org_id: int, user_id: int, db: Session = Depends(get_db),
                            user: User = Depends(get_current_user)):
    leaving = user_id == user.id
    role = require_org(db, org_id, user.id, "member" if leaving else "admin")
    m = _org_member_or_404(db, org_id, user_id)
    if m.role == "owner":
        raise HTTPException(status_code=400, detail="The owner cannot leave; transfer ownership or delete the organization")
    if not leaving:
        _forbid_unless(can_act(role, m.role))
    _leave(db, org_id, m)
    log_event(db, org_id, user.id, "member_left" if leaving else "member_removed", user_id)
    db.commit()
    emit(realtime.kick_from_org, org_id, user_id)
    return {"ok": True}


@router.get("/{org_id}/bans", response_model=list[OrgBanResponse])
def list_bans(org_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_org(db, org_id, user.id, "admin")
    return (db.query(OrgBan).options(joinedload(OrgBan.user), joinedload(OrgBan.by))
            .filter_by(org_id=org_id).order_by(OrgBan.id.desc()).all())


@router.post("/{org_id}/bans/{user_id}")
def ban_member(org_id: int, user_id: int, db: Session = Depends(get_db),
                     user: User = Depends(get_current_user)):
    role = require_org(db, org_id, user.id, "admin")
    m = _org_member_or_404(db, org_id, user_id)
    _forbid_unless(can_act(role, m.role))
    _leave(db, org_id, m)
    db.add(OrgBan(org_id=org_id, user_id=user_id, by_id=user.id))
    log_event(db, org_id, user.id, "banned", user_id)
    db.commit()
    emit(realtime.kick_from_org, org_id, user_id)
    return {"ok": True}


@router.delete("/{org_id}/bans/{user_id}")
def unban_member(org_id: int, user_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_org(db, org_id, user.id, "admin")
    ban = db.query(OrgBan).filter_by(org_id=org_id, user_id=user_id).first()
    if not ban:
        raise HTTPException(status_code=404, detail="Not banned")
    db.delete(ban)
    log_event(db, org_id, user.id, "unbanned", user_id)
    db.commit()
    return {"ok": True}


@router.get("/{org_id}/events", response_model=list[OrgEventResponse])
def list_events(org_id: int, before_id: int | None = Query(default=None, ge=1),
                limit: int = Query(default=50, ge=1, le=200), db: Session = Depends(get_db),
                user: User = Depends(get_current_user)):
    require_org(db, org_id, user.id)
    q = (db.query(OrgEvent).options(joinedload(OrgEvent.actor), joinedload(OrgEvent.target))
         .filter(OrgEvent.org_id == org_id))
    if before_id:
        q = q.filter(OrgEvent.id < before_id)
    return q.order_by(OrgEvent.id.desc()).limit(limit).all()
