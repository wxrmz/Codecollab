import os
import time
import anyio
import socketio
from starlette.concurrency import run_in_threadpool
from .access import ROLE_RANK, get_role
from .auth import token_from_cookie_header, user_from_token
from .database import SessionLocal
from .models import File, OrgMember

CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()]

sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins=CORS_ORIGINS)

MAX_TERM_INPUT = 4096

sessions: dict[str, dict] = {}


def emit(fn, *args):
    return anyio.from_thread.run(fn, *args)


def _throttled(s: dict, key: str, min_gap: float) -> bool:
    now = time.monotonic()
    if now - s.get(key, 0.0) < min_gap:
        return True
    s[key] = now
    return False


def _int(v) -> int | None:
    return v if isinstance(v, int) and not isinstance(v, bool) and 0 <= v < 2**31 else None


def _presence(file_id: int) -> list[dict]:
    seen: dict[int, dict] = {}
    for s in sessions.values():
        if s.get("file_id") == file_id:
            seen[s["user_id"]] = {"user_id": s["user_id"], "username": s["username"]}
    return list(seen.values())


def _project_presence(project_id: int) -> list[dict]:
    seen: dict[int, dict] = {}
    for s in sessions.values():
        if s.get("project_id") == project_id:
            prev = seen.get(s["user_id"])
            if prev is None or s.get("file_id") is not None:
                seen[s["user_id"]] = {"user_id": s["user_id"], "username": s["username"], "file_id": s.get("file_id")}
    return list(seen.values())


async def _emit_presence(file_id: int) -> None:
    await sio.emit("presence", {"file_id": file_id, "users": _presence(file_id)}, room=f"file_{file_id}")


async def _emit_project_presence(project_id: int) -> None:
    await sio.emit("project_presence", {"project_id": project_id, "users": _project_presence(project_id)},
                   room=f"project_{project_id}")


async def _leave_file(sid: str) -> None:
    s = sessions.get(sid)
    file_id = s.pop("file_id", None) if s else None
    if file_id is not None:
        await sio.leave_room(sid, f"file_{file_id}")
        await _emit_presence(file_id)


async def _leave_project(sid: str) -> None:
    await _leave_file(sid)
    s = sessions.get(sid)
    project_id = s.pop("project_id", None) if s else None
    if project_id is not None:
        await sio.leave_room(sid, f"project_{project_id}")
        await _emit_project_presence(project_id)


def _role(project_id: int, user_id: int) -> str | None:
    with SessionLocal() as db:
        return get_role(db, project_id, user_id)


def _file_project(file_id: int, user_id: int) -> int | None:
    with SessionLocal() as db:
        f = db.get(File, file_id)
        return f.project_id if f and get_role(db, f.project_id, user_id) is not None else None


@sio.event
async def connect(sid, environ, auth):
    token = token_from_cookie_header(environ.get("HTTP_COOKIE", ""))

    def lookup():
        with SessionLocal() as db:
            u = user_from_token(db, token)
            return (u.id, u.username) if u else None
    found = await run_in_threadpool(lookup)
    if not found:
        raise socketio.exceptions.ConnectionRefusedError("unauthorized")
    sessions[sid] = {"user_id": found[0], "username": found[1]}
    await sio.enter_room(sid, f"user_{found[0]}")


@sio.event
async def disconnect(sid, *args):
    await _leave_project(sid)
    sessions.pop(sid, None)


@sio.event
async def join_project(sid, data):
    s = sessions.get(sid)
    project_id = _int(data.get("project_id")) if isinstance(data, dict) else None
    if not s or project_id is None:
        return {"ok": False}
    if await run_in_threadpool(_role, project_id, s["user_id"]) is None:
        return {"ok": False}
    if s.get("project_id") != project_id:
        await _leave_project(sid)
        s["project_id"] = project_id
        await sio.enter_room(sid, f"project_{project_id}")
    await _emit_project_presence(project_id)
    return {"ok": True}


@sio.event
async def join_file(sid, data):
    s = sessions.get(sid)
    file_id = _int(data.get("file_id")) if isinstance(data, dict) else None
    if not s or file_id is None:
        return {"ok": False}
    project_id = await run_in_threadpool(_file_project, file_id, s["user_id"])
    if project_id is None:
        return {"ok": False}
    if s.get("project_id") != project_id:
        await join_project(sid, {"project_id": project_id})
    if s.get("file_id") != file_id:
        await _leave_file(sid)
        s["file_id"] = file_id
        await sio.enter_room(sid, f"file_{file_id}")
    await _emit_presence(file_id)
    await _emit_project_presence(project_id)
    return {"ok": True}


@sio.event
async def leave_file(sid, data=None):
    await _leave_file(sid)
    s = sessions.get(sid)
    if s and s.get("project_id") is not None:
        await _emit_project_presence(s["project_id"])


@sio.event
async def viewport(sid, data):
    s = sessions.get(sid)
    if not s or s.get("project_id") is None or not isinstance(data, dict) or _throttled(s, "_vp", 0.05):
        return
    file_id, top, cursor = (_int(data.get(k)) for k in ("file_id", "top", "cursor"))
    if file_id is None or file_id != s.get("file_id"):
        return
    await sio.emit("viewport", {"user_id": s["user_id"], "file_id": file_id, "top": top or 1, "cursor": cursor or 1},
                   room=f"project_{s['project_id']}", skip_sid=sid)


@sio.event
async def term_input(sid, data):
    s = sessions.get(sid)
    text = data.get("data") if isinstance(data, dict) else None
    if not s or s.get("project_id") is None or not isinstance(text, str) or not text or len(text) > MAX_TERM_INPUT:
        return
    role = await run_in_threadpool(_role, s["project_id"], s["user_id"])
    if role is None or ROLE_RANK[role] < ROLE_RANK["editor"]:
        return
    from .terminal import manager
    await manager.send_input(s["project_id"], text)


async def notify_file(file_id: int, event: str, payload: dict) -> None:
    await sio.emit(event, payload, room=f"file_{file_id}")


async def notify_project(project_id: int, event: str, payload: dict) -> None:
    await sio.emit(event, payload, room=f"project_{project_id}")


async def notify_files_changed(project_id: int) -> None:
    await notify_project(project_id, "files_changed", {"project_id": project_id})


async def notify_user(user_id: int, event: str, payload: dict) -> None:
    await sio.emit(event, payload, room=f"user_{user_id}")


def _is_org_member(org_id: int, user_id: int) -> bool:
    with SessionLocal() as db:
        return db.query(OrgMember.id).filter_by(org_id=org_id, user_id=user_id).first() is not None


@sio.event
async def join_org(sid, data):
    s = sessions.get(sid)
    org_id = _int(data.get("org_id")) if isinstance(data, dict) else None
    if not s or org_id is None or not await run_in_threadpool(_is_org_member, org_id, s["user_id"]):
        return {"ok": False}
    s.setdefault("orgs", set()).add(org_id)
    await sio.enter_room(sid, f"org_{org_id}")
    return {"ok": True}


@sio.event
async def leave_org(sid, data):
    s = sessions.get(sid)
    org_id = _int(data.get("org_id")) if isinstance(data, dict) else None
    if s and org_id is not None:
        s.get("orgs", set()).discard(org_id)
        await sio.leave_room(sid, f"org_{org_id}")


@sio.event
async def org_typing(sid, data):
    s = sessions.get(sid)
    org_id = _int(data.get("org_id")) if isinstance(data, dict) else None
    if not s or org_id is None or org_id not in s.get("orgs", ()) or _throttled(s, "_typing", 1.0):
        return
    await sio.emit("org_typing", {"org_id": org_id, "user_id": s["user_id"], "username": s["username"]},
                   room=f"org_{org_id}", skip_sid=sid)


async def notify_org(org_id: int, event: str, payload: dict) -> None:
    await sio.emit(event, payload, room=f"org_{org_id}")


async def kick_from_org(org_id: int, user_id: int) -> None:
    for sid, s in list(sessions.items()):
        if s["user_id"] == user_id and org_id in s.get("orgs", ()):
            s["orgs"].discard(org_id)
            await sio.leave_room(sid, f"org_{org_id}")
            await sio.emit("org_removed", {"org_id": org_id}, to=sid)


async def disconnect_user(user_id: int) -> None:
    from .collab import close_user
    close_user(user_id)
    for sid, s in list(sessions.items()):
        if s["user_id"] == user_id:
            await sio.disconnect(sid)
