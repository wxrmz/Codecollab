import logging
import re
from collections import defaultdict

import anyio

from pycrdt import Doc, Text
from pycrdt.websocket import WebsocketServer, YRoom
from pycrdt.websocket.asgi_server import ASGIWebsocket

from .access import ROLE_RANK, get_role
from .auth import token_from_cookie_header, user_from_token
from starlette.concurrency import run_in_threadpool
from .database import SessionLocal
from .models import File
from .realtime import CORS_ORIGINS
from .schemas import MAX_CONTENT_BYTES

log = logging.getLogger("collab")
PATH_RE = re.compile(r"^/yjs/(file-(\d{1,12}))$")
TEXT_NAME = "content"

_WRITE_SYNC_TYPES = (1, 2)


class ReadOnlyWebsocket(ASGIWebsocket):
    async def recv(self) -> bytes:
        while True:
            msg = await super().recv()
            if not (len(msg) > 1 and msg[0] == 0 and msg[1] in _WRITE_SYNC_TYPES):
                return msg


def _file_id(room_name: str) -> int:
    return int(room_name.split("-", 1)[1])


class FileRooms(WebsocketServer):
    async def get_room(self, name: str) -> YRoom:
        content = await run_in_threadpool(_load, name) if name not in self.rooms else ""
        if name not in self.rooms:
            doc = Doc()
            text = doc.get(TEXT_NAME, type=Text)
            if content:
                text += content
            self.rooms[name] = YRoom(ready=True, ydoc=doc, log=self.log)
        return await super().get_room(name)

    async def delete_room(self, *, name: str | None = None, room: YRoom | None = None) -> None:
        name = name or self.get_room_name(room)
        r = self.rooms.get(name)
        if r is not None:
            with anyio.CancelScope(shield=True):
                await run_in_threadpool(_persist, name, str(r.ydoc.get(TEXT_NAME, type=Text)))
        await super().delete_room(name=name)


def _load(room_name: str) -> str:
    with SessionLocal() as db:
        f = db.get(File, _file_id(room_name))
        return f.content.replace("\r\n", "\n") if f else ""


def _persist(room_name: str, content: str) -> None:
    if len(content.encode()) > MAX_CONTENT_BYTES:
        log.warning("room %s over size limit, not saved", room_name)
        return
    with SessionLocal() as db:
        f = db.get(File, _file_id(room_name))
        if f and f.content != content:
            f.content = content
            db.commit()


_open: dict[int, set[anyio.CancelScope]] = defaultdict(set)
server = FileRooms(rooms_ready=True, auto_clean_rooms=True, log=log)


def _header(scope, name: bytes) -> str:
    for k, v in scope.get("headers", []):
        if k == name:
            return v.decode("latin-1")
    return ""


def _authorize(scope) -> tuple[str, bool, int] | None:
    m = PATH_RE.match(scope.get("path", ""))
    if not m or _header(scope, b"origin") not in CORS_ORIGINS:
        return None
    with SessionLocal() as db:
        user = user_from_token(db, token_from_cookie_header(_header(scope, b"cookie")))
        f = db.get(File, int(m.group(2))) if user else None
        role = get_role(db, f.project_id, user.id) if f else None
    if role is None:
        return None
    return m.group(1), ROLE_RANK[role] >= ROLE_RANK["editor"], user.id


async def collab_app(scope, receive, send) -> None:
    msg = await receive()
    if msg["type"] != "websocket.connect":
        return
    auth = await run_in_threadpool(_authorize, scope)
    if auth is None:
        await send({"type": "websocket.close", "code": 4401})
        return
    room_name, can_write, user_id = auth
    await send({"type": "websocket.accept"})
    cls = ASGIWebsocket if can_write else ReadOnlyWebsocket
    with anyio.CancelScope() as scope:
        _open[user_id].add(scope)
        try:
            await server.serve(cls(receive, send, room_name))
        finally:
            _open[user_id].discard(scope)
            if not _open[user_id]:
                del _open[user_id]
    if scope.cancel_called:
        await send({"type": "websocket.close", "code": 4401})


def close_user(user_id: int) -> None:
    for scope in list(_open.get(user_id, ())):
        scope.cancel()


def set_live_content(file_id: int, content: str) -> None:
    anyio.from_thread.run_sync(_set_live, file_id, content)


def _set_live(file_id: int, content: str) -> None:
    room = server.rooms.get(f"file-{file_id}")
    if room is None:
        return
    text = room.ydoc.get(TEXT_NAME, type=Text)
    with room.ydoc.transaction():
        del text[0:len(text)]
        if content:
            text.insert(0, content)
