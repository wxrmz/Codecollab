from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload
from ..access import require_project
from ..auth import get_current_user
from ..database import get_db
from ..events import log_activity, member_ids, notify
from ..templates import TEMPLATES
from ..models import File, OrgMember, Project, ProjectMember, Review, User
from ..schemas import (
    MemberAdd, MemberResponse, MemberUpdate, OrgRef, ProjectCreate, ProjectMove, ProjectOrder, ProjectPin,
    ProjectResponse, ReviewCreate, ReviewResponse, SearchHit, UserRef,
)
from .orgs import grant, require_org, revoke

router = APIRouter(prefix="/api/projects", tags=["projects"])

MAX_SEARCH_HITS = 200


def _latest_reviews(db: Session, project_ids: list[int]) -> dict[int, list[Review]]:
    if not project_ids:
        return {}
    last_ids = (db.query(func.max(Review.id)).filter(Review.project_id.in_(project_ids))
                .group_by(Review.project_id, Review.author_id))
    out: dict[int, list[Review]] = {pid: [] for pid in project_ids}
    for r in (db.query(Review).options(joinedload(Review.author))
              .filter(Review.id.in_(last_ids)).order_by(Review.id)):
        out[r.project_id].append(r)
    return out


def _project_out(p: Project, m: ProjectMember, reviews: list[Review]) -> ProjectResponse:
    return ProjectResponse(
        id=p.id, name=p.name, created_at=p.created_at, owner=UserRef.model_validate(p.owner), role=m.role,
        review_summary=[
            {"reviewer": UserRef.model_validate(r.author), "status": r.status, "created_at": r.created_at}
            for r in reviews
        ],
        org=OrgRef.model_validate(p.org) if p.org else None, pinned=m.pinned, position=m.position,
    )


def _one_project_out(db: Session, p: Project, user_id: int) -> ProjectResponse:
    m = db.query(ProjectMember).filter_by(project_id=p.id, user_id=user_id).one()
    return _project_out(p, m, _latest_reviews(db, [p.id])[p.id])


def _org_member_ids(db: Session, org_id: int) -> list[int]:
    return [uid for (uid,) in db.query(OrgMember.user_id).filter(OrgMember.org_id == org_id)]


@router.post("/", response_model=ProjectResponse)
def create_project(body: ProjectCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if body.org_id is not None:
        require_org(db, body.org_id, user.id)
    top = db.query(func.min(ProjectMember.position)).filter(ProjectMember.user_id == user.id).scalar() or 0
    p = Project(name=body.name, owner_id=user.id, org_id=body.org_id)
    p.members.append(ProjectMember(user_id=user.id, role="owner", position=top - 1))
    for name, content in TEMPLATES[body.template].items():
        p.files.append(File(name=name, content=content))
    db.add(p)
    db.flush()
    if body.org_id is not None:
        grant(db, p.id, _org_member_ids(db, body.org_id))
    db.commit()
    db.refresh(p)
    return _one_project_out(db, p, user.id)


@router.get("/", response_model=list[ProjectResponse])
def list_projects(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = (
        db.query(Project, ProjectMember)
        .options(joinedload(Project.owner), joinedload(Project.org))
        .join(ProjectMember, ProjectMember.project_id == Project.id)
        .filter(ProjectMember.user_id == user.id)
        .order_by(ProjectMember.pinned.desc(), ProjectMember.position, Project.created_at.desc())
        .all()
    )
    reviews = _latest_reviews(db, [p.id for p, _ in rows])
    return [_project_out(p, m, reviews[p.id]) for p, m in rows]


@router.put("/order")
def reorder_projects(body: ProjectOrder, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rank = {pid: i for i, pid in enumerate(dict.fromkeys(body.ids))}
    for m in db.query(ProjectMember).filter(ProjectMember.user_id == user.id,
                                            ProjectMember.project_id.in_(list(rank))):
        m.position = rank[m.project_id]
    db.commit()
    return {"ok": True}


@router.get("/{project_id}", response_model=ProjectResponse)
def get_project(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id)
    return _one_project_out(db, db.get(Project, project_id), user.id)


@router.put("/{project_id}/pin", response_model=ProjectResponse)
def pin_project(project_id: int, body: ProjectPin, db: Session = Depends(get_db),
                user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id)
    db.query(ProjectMember).filter_by(project_id=project_id, user_id=user.id).update({"pinned": body.pinned})
    db.commit()
    return _one_project_out(db, db.get(Project, project_id), user.id)


@router.put("/{project_id}/org", response_model=ProjectResponse)
def move_project(project_id: int, body: ProjectMove, db: Session = Depends(get_db),
                 user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "owner")
    if body.org_id is not None:
        require_org(db, body.org_id, user.id)
    p = db.get(Project, project_id)
    if p.org_id != body.org_id:
        revoke(db, [p.id])
        p.org_id = body.org_id
        if body.org_id is not None:
            db.flush()
            grant(db, p.id, _org_member_ids(db, body.org_id))
        db.commit()
    return _one_project_out(db, p, user.id)


@router.patch("/{project_id}", response_model=ProjectResponse)
def rename_project(project_id: int, body: ProjectCreate, db: Session = Depends(get_db),
                   user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "owner")
    p = db.get(Project, project_id)
    p.name = body.name
    db.commit()
    return _one_project_out(db, p, user.id)


@router.delete("/{project_id}")
def delete_project(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "owner")
    db.delete(db.get(Project, project_id))
    db.commit()
    return {"ok": True}


def _members(db: Session, project_id: int) -> list[MemberResponse]:
    rows = db.query(ProjectMember).filter_by(project_id=project_id).all()
    order = {"owner": 0, "editor": 1, "reviewer": 2, "viewer": 3}
    rows.sort(key=lambda m: (order[m.role], m.user.username.lower()))
    return [MemberResponse(user=UserRef.model_validate(m.user), role=m.role) for m in rows]


@router.get("/{project_id}/members", response_model=list[MemberResponse])
def list_members(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id)
    return _members(db, project_id)


@router.post("/{project_id}/members", response_model=list[MemberResponse])
def add_member(project_id: int, body: MemberAdd, db: Session = Depends(get_db),
               user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "owner")
    target = db.query(User).filter(User.username == body.username.strip()).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if db.query(ProjectMember).filter_by(project_id=project_id, user_id=target.id).first():
        raise HTTPException(status_code=409, detail="User is already a member")
    db.add(ProjectMember(project_id=project_id, user_id=target.id, role=body.role))
    db.commit()
    notify(db, [target.id], actor=user, project_id=project_id, kind="member_added",
                 text=f"added you as {body.role}")
    log_activity(db, project_id, user, "member", f"added {target.username} as {body.role}")
    return _members(db, project_id)


def _member_or_404(db: Session, project_id: int, user_id: int) -> ProjectMember:
    m = db.query(ProjectMember).filter_by(project_id=project_id, user_id=user_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Member not found")
    return m


@router.patch("/{project_id}/members/{user_id}", response_model=list[MemberResponse])
def update_member(project_id: int, user_id: int, body: MemberUpdate, db: Session = Depends(get_db),
                  user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "owner")
    m = _member_or_404(db, project_id, user_id)
    if m.role == "owner":
        raise HTTPException(status_code=400, detail="The owner's role cannot be changed")
    m.role = body.role
    m.via_org = False
    db.commit()
    log_activity(db, project_id, user, "member", f"made {m.user.username} {body.role}")
    return _members(db, project_id)


@router.delete("/{project_id}/members/{user_id}")
def remove_member(project_id: int, user_id: int, db: Session = Depends(get_db),
                  user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "viewer" if user_id == user.id else "owner")
    m = _member_or_404(db, project_id, user_id)
    if m.role == "owner":
        raise HTTPException(status_code=400, detail="The owner cannot leave; delete the project instead")
    name = m.user.username
    db.delete(m)
    db.commit()
    log_activity(db, project_id, user, "member", "left the project" if user_id == user.id else f"removed {name}")
    return {"ok": True}


@router.get("/{project_id}/reviews", response_model=list[ReviewResponse])
def list_reviews(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id)
    return db.query(Review).filter_by(project_id=project_id).order_by(Review.created_at.desc(), Review.id.desc()).all()


@router.post("/{project_id}/reviews", response_model=ReviewResponse)
def create_review(project_id: int, body: ReviewCreate, db: Session = Depends(get_db),
                  user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "reviewer")
    r = Review(project_id=project_id, author_id=user.id, status=body.status, body=body.body.strip())
    db.add(r)
    db.commit()
    db.refresh(r)
    out = ReviewResponse.model_validate(r)
    verdict = {"approved": "approved the project", "changes_requested": "requested changes",
               "commented": "left a review"}[body.status]
    notify(db, member_ids(db, project_id), actor=user, project_id=project_id, kind="review",
                 text=verdict + (f": {r.body[:150]}" if r.body else ""))
    log_activity(db, project_id, user, "review", verdict)
    return out


@router.get("/{project_id}/search", response_model=list[SearchHit])
def search(project_id: int, q: str = Query(min_length=2, max_length=200), db: Session = Depends(get_db),
           user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id)
    needle = q.lower()
    hits: list[SearchHit] = []
    for f in db.query(File).filter_by(project_id=project_id).order_by(File.name):
        for i, line in enumerate(f.content.split("\n"), start=1):
            if needle in line.lower():
                hits.append(SearchHit(file_id=f.id, name=f.name, line=i, text=line.strip()[:300]))
                if len(hits) >= MAX_SEARCH_HITS:
                    return hits
    return hits
