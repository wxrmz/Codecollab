import os

os.environ.setdefault("SECRET_KEY", "test-secret-key-that-is-long-enough-123456")
os.environ.setdefault("RUNNER_TOKEN", "test-runner-token")

import pytest
from app.access import RateLimiter
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import collab, realtime
from app.database import Base, get_db
from app.main import app
from app.routers import auth as auth_router, run as run_router

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)


@event.listens_for(engine, "connect")
def _fk_on(dbapi_conn, _):
    dbapi_conn.execute("PRAGMA foreign_keys=ON")


TestSession = sessionmaker(bind=engine, autoflush=False)


def _get_db():
    db = TestSession()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = _get_db
collab.SessionLocal = realtime.SessionLocal = TestSession


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    for limiter in RateLimiter.instances:
        limiter.hits.clear()
    run_router.manager.terms.clear()
    yield


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def make_user(client):
    def make(name: str) -> dict:
        auth_router.register_limiter.hits.clear()
        r = client.post("/api/auth/register",
                        json={"username": name, "email": f"{name}@example.com", "password": "password123"})
        assert r.status_code == 200, r.text
        token = r.cookies["cc_session"]
        client.cookies.clear()
        return {"Authorization": f"Bearer {token}", "id": r.json()["user"]["id"]}
    return make


def hdr(u: dict) -> dict:
    return {"Authorization": u["Authorization"]}


@pytest.fixture
def world(client, make_user):
    users = {n: make_user(n) for n in ("owner", "editor", "reviewer", "viewer", "outsider")}
    pid = client.post("/api/projects/", json={"name": "P"}, headers=hdr(users["owner"])).json()["id"]
    for role in ("editor", "reviewer", "viewer"):
        r = client.post(f"/api/projects/{pid}/members", json={"username": role, "role": role},
                        headers=hdr(users["owner"]))
        assert r.status_code == 200, r.text
    fid = client.post(f"/api/files/create/{pid}", json={"name": "main.py"}, headers=hdr(users["owner"])).json()["id"]
    client.put(f"/api/files/{fid}", json={"content": "print('hi')\n"}, headers=hdr(users["owner"]))
    return {"u": users, "pid": pid, "fid": fid}
