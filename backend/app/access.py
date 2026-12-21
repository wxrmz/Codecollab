import logging
import os
import secrets
import time
from collections import defaultdict, deque
from fastapi import HTTPException
from sqlalchemy.orm import Session
from .models import ProjectMember, File, Comment, FileSnapshot

log = logging.getLogger(__name__)

ROLE_RANK = {"viewer": 0, "reviewer": 1, "editor": 2, "owner": 3}
ASSIGNABLE_ROLES = ("viewer", "reviewer", "editor")


def get_role(db: Session, project_id: int, user_id: int) -> str | None:
    m = db.query(ProjectMember).filter_by(project_id=project_id, user_id=user_id).first()
    return m.role if m else None


def require_project(db: Session, project_id: int, user_id: int, min_role: str = "viewer") -> str:
    role = get_role(db, project_id, user_id)
    if role is None:
        raise HTTPException(status_code=404, detail="Project not found")
    if ROLE_RANK[role] < ROLE_RANK[min_role]:
        raise HTTPException(status_code=403, detail="You don't have permission for this action")
    return role


def require_file(db: Session, file_id: int, user_id: int, min_role: str = "viewer") -> File:
    f = db.get(File, file_id)
    if not f or get_role(db, f.project_id, user_id) is None:
        raise HTTPException(status_code=404, detail="File not found")
    require_project(db, f.project_id, user_id, min_role)
    return f


def require_comment(db: Session, comment_id: int, user_id: int, min_role: str = "viewer") -> tuple[Comment, str]:
    c = db.get(Comment, comment_id)
    if not c or get_role(db, c.file.project_id, user_id) is None:
        raise HTTPException(status_code=404, detail="Comment not found")
    return c, require_project(db, c.file.project_id, user_id, min_role)


def require_snapshot(db: Session, snapshot_id: int, user_id: int) -> FileSnapshot:
    s = db.get(FileSnapshot, snapshot_id)
    if not s or get_role(db, s.file.project_id, user_id) is None:
        raise HTTPException(status_code=404, detail="Snapshot not found")
    return s


REDIS_URL = os.getenv("REDIS_URL", "")
_redis = None


def _redis_client():
    global _redis
    if _redis is None and REDIS_URL:
        import redis
        _redis = redis.Redis.from_url(REDIS_URL, socket_timeout=0.5, socket_connect_timeout=0.5)
    return _redis


class RateLimiter:
    MAX_KEYS = 10_000
    instances: list["RateLimiter"] = []

    def __init__(self, name: str, limit: int, window_s: float = 60.0):
        self.name, self.limit, self.window = name, limit, window_s
        self.hits: dict[str, deque] = defaultdict(deque)
        RateLimiter.instances.append(self)

    def allow(self, key: str) -> bool:
        r = _redis_client()
        if r is not None:
            try:
                return self._allow_redis(r, key)
            except Exception as e:
                log.warning("rate limiter %s: Redis unavailable (%s), counting locally", self.name, type(e).__name__)
        return self._allow_local(key)

    def _allow_redis(self, r, key: str) -> bool:
        now = time.time()
        k, member = f"rl:{self.name}:{key}", f"{now}:{secrets.token_hex(4)}"
        p = r.pipeline()
        p.zremrangebyscore(k, 0, now - self.window)
        p.zadd(k, {member: now})
        p.zcard(k)
        p.expire(k, int(self.window) + 1)
        count = p.execute()[2]
        if count > self.limit:
            r.zrem(k, member)
            return False
        return True

    def _allow_local(self, key: str) -> bool:
        now = time.monotonic()
        if len(self.hits) > self.MAX_KEYS:
            for k in [k for k, q in self.hits.items() if not q or now - q[-1] > self.window]:
                del self.hits[k]
        q = self.hits[key]
        while q and now - q[0] > self.window:
            q.popleft()
        if len(q) >= self.limit:
            return False
        q.append(now)
        return True

    def check(self, key: str) -> None:
        if not self.allow(key):
            raise HTTPException(status_code=429, detail="Too many requests, try again in a minute")
