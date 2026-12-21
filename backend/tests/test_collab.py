import time
import pytest
from pycrdt import Doc, Text, create_sync_message, create_update_message, handle_sync_message
from starlette.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import socket_app
from .conftest import hdr  # noqa: F401

ORIGIN = {"origin": "http://localhost:3000"}


def _as(u, origin=ORIGIN["origin"]):
    return {"origin": origin, "cookie": f"cc_session={u['Authorization'].split()[1]}"}


def _sync(ws) -> Doc:
    doc = Doc()
    doc.get("content", type=Text)
    first = ws.receive_bytes()
    ws.send_bytes(handle_sync_message(first[1:], doc))
    ws.send_bytes(create_sync_message(doc))
    while True:
        msg = ws.receive_bytes()
        if msg[0] == 0 and msg[1] == 1:
            handle_sync_message(msg[1:], doc)
            return doc


def _edit(ws, doc: Doc, text: str):
    t = doc.get("content", type=Text)
    before = doc.get_state()
    t += text
    ws.send_bytes(create_update_message(doc.get_update(before)))


def test_collab_auth_sync_readonly_and_persist(world):  # noqa: F811
    u, fid = world["u"], world["fid"]
    path = f"/yjs/file-{fid}"
    with TestClient(socket_app) as c:
        bad = [_as(u["outsider"]), {**ORIGIN, "cookie": "cc_session=garbage"}, dict(ORIGIN),
               _as(u["owner"], origin="https://evil.example")]
        for headers in bad:
            with pytest.raises(WebSocketDisconnect):
                with c.websocket_connect(path, headers=headers) as ws:
                    ws.receive_bytes()

        with c.websocket_connect(path, headers=_as(u["editor"])) as ed, \
             c.websocket_connect(path, headers=_as(u["viewer"])) as vw:
            ed_doc, vw_doc = _sync(ed), _sync(vw)
            assert str(vw_doc.get("content", type=Text)) == "print('hi')\n"
            _edit(vw, vw_doc, "# viewer\n")
            _edit(ed, ed_doc, "# editor\n")
            while True:
                msg = vw.receive_bytes()
                if msg[0] == 0 and msg[1] == 2:
                    break
        for _ in range(50):
            content = c.get(f"/api/files/{fid}", headers={"Authorization": u["owner"]["Authorization"]}).json()["content"]
            if content != "print('hi')\n":
                break
            time.sleep(0.02)
        assert content == "print('hi')\n# editor\n"


def test_logout_closes_open_collab_sockets(world):  # noqa: F811
    u, fid = world["u"], world["fid"]
    with TestClient(socket_app) as c:
        with c.websocket_connect(f"/yjs/file-{fid}", headers=_as(u["editor"])) as ed:
            _sync(ed)
            assert c.post("/api/auth/logout", headers={"Authorization": u["editor"]["Authorization"]}).status_code == 204
            with pytest.raises(WebSocketDisconnect) as closed:
                while True:
                    ed.receive_bytes()
            assert closed.value.code == 4401
