import io
import zipfile

import pytest

from app.routers import run as run_router
from .conftest import hdr


def test_requires_auth_everywhere(client, world):
    pid, fid = world["pid"], world["fid"]
    for method, url in [
        ("get", "/api/projects/"), ("get", f"/api/projects/{pid}"), ("get", f"/api/files/project/{pid}"),
        ("get", f"/api/files/{fid}"), ("put", f"/api/files/{fid}"), ("get", f"/api/comments/{fid}"),
        ("post", f"/api/comments/{fid}"), ("post", f"/api/analysis/{fid}"), ("get", f"/api/analysis/{fid}"),
        ("post", f"/api/projects/{pid}/terminal"), ("get", f"/api/files/{fid}/snapshots"), ("get", f"/api/projects/{pid}/search?q=hi"),
        ("get", f"/api/projects/{pid}/members"), ("get", f"/api/projects/{pid}/reviews"),
    ]:
        assert getattr(client, method)(url).status_code == 401, url
    bad = {"Authorization": "Bearer not-a-token"}
    assert client.get("/api/auth/me", headers=bad).status_code == 401


def test_outsider_sees_nothing(client, world):
    h, pid, fid = hdr(world["u"]["outsider"]), world["pid"], world["fid"]
    assert client.get("/api/projects/", headers=h).json() == []
    for method, url, body in [
        ("get", f"/api/projects/{pid}", None), ("get", f"/api/files/project/{pid}", None),
        ("get", f"/api/files/{fid}", None), ("put", f"/api/files/{fid}", {"content": "x"}),
        ("get", f"/api/comments/{fid}", None), ("post", f"/api/comments/{fid}", {"line_number": 1, "text": "x"}),
        ("post", f"/api/analysis/{fid}", None), ("post", f"/api/projects/{pid}/terminal", {"file_id": fid}),
        ("get", f"/api/files/{fid}/snapshots", None), ("get", f"/api/projects/{pid}/search?q=hi", None),
        ("delete", f"/api/files/{fid}", None), ("post", f"/api/files/create/{pid}", {"name": "x.py"}),
    ]:
        kw = {"json": body} if body is not None else {}
        assert client.request(method.upper(), url, headers=h, **kw).status_code == 404, url


def test_role_matrix(client, world):
    u, pid, fid = world["u"], world["pid"], world["fid"]
    assert client.get(f"/api/files/{fid}", headers=hdr(u["viewer"])).status_code == 200
    assert client.put(f"/api/files/{fid}", json={"content": "x"}, headers=hdr(u["viewer"])).status_code == 403
    assert client.post(f"/api/comments/{fid}", json={"line_number": 1, "text": "x"},
                       headers=hdr(u["viewer"])).status_code == 403
    assert client.post(f"/api/comments/{fid}", json={"line_number": 1, "text": "x"},
                       headers=hdr(u["reviewer"])).status_code == 200
    assert client.post(f"/api/analysis/{fid}", headers=hdr(u["reviewer"])).status_code == 200
    assert client.post(f"/api/projects/{pid}/reviews", json={"status": "approved"},
                       headers=hdr(u["reviewer"])).status_code == 200
    assert client.put(f"/api/files/{fid}", json={"content": "x"}, headers=hdr(u["reviewer"])).status_code == 403
    assert client.post(f"/api/projects/{pid}/terminal", json={"file_id": fid},
                       headers=hdr(u["reviewer"])).status_code == 403
    assert client.put(f"/api/files/{fid}", json={"content": "y"}, headers=hdr(u["editor"])).status_code == 200
    assert client.post(f"/api/projects/{pid}/members", json={"username": "outsider", "role": "viewer"},
                       headers=hdr(u["editor"])).status_code == 403
    assert client.delete(f"/api/projects/{pid}", headers=hdr(u["editor"])).status_code == 403
    p = client.get(f"/api/projects/{pid}", headers=hdr(u["viewer"])).json()
    assert p["role"] == "viewer" and p["review_summary"][0]["status"] == "approved"


def test_members_manage_and_leave(client, world):
    u, pid = world["u"], world["pid"]
    o = hdr(u["owner"])
    assert client.post(f"/api/projects/{pid}/members", json={"username": "viewer", "role": "viewer"},
                       headers=o).status_code == 409
    assert client.post(f"/api/projects/{pid}/members", json={"username": "nobody", "role": "viewer"},
                       headers=o).status_code == 404
    assert client.post(f"/api/projects/{pid}/members", json={"username": "outsider", "role": "owner"},
                       headers=o).status_code == 422
    r = client.patch(f"/api/projects/{pid}/members/{u['viewer']['id']}", json={"role": "editor"}, headers=o)
    assert {m["user"]["username"]: m["role"] for m in r.json()}["viewer"] == "editor"
    assert client.patch(f"/api/projects/{pid}/members/{u['owner']['id']}", json={"role": "viewer"},
                        headers=o).status_code == 400
    assert client.delete(f"/api/projects/{pid}/members/{u['reviewer']['id']}",
                         headers=hdr(u["reviewer"])).status_code == 200
    assert client.get(f"/api/projects/{pid}", headers=hdr(u["reviewer"])).status_code == 404
    assert client.delete(f"/api/projects/{pid}/members/{u['owner']['id']}", headers=o).status_code == 400
    assert client.delete(f"/api/projects/{pid}/members/{u['viewer']['id']}",
                         headers=hdr(u["editor"])).status_code == 403


def test_comment_threads(client, world):
    u, fid = world["u"], world["fid"]
    r = client.post(f"/api/comments/{fid}", json={"line_number": 1, "text": "root", "suggestion": "print('x')"},
                    headers=hdr(u["reviewer"]))
    root = r.json()
    assert root["author"]["username"] == "reviewer" and root["suggestion"] == "print('x')"
    reply = client.post(f"/api/comments/{fid}", json={"line_number": 99, "text": "reply", "parent_id": root["id"]},
                        headers=hdr(u["editor"])).json()
    assert reply["line_number"] == 1 and reply["parent_id"] == root["id"]
    assert client.post(f"/api/comments/{fid}", json={"line_number": 1, "text": "x", "parent_id": reply["id"]},
                       headers=hdr(u["editor"])).status_code == 400
    assert client.patch(f"/api/comments/{root['id']}", json={"text": "hack"}, headers=hdr(u["editor"])).status_code == 403
    assert client.patch(f"/api/comments/{root['id']}", json={"text": "edited"},
                        headers=hdr(u["reviewer"])).json()["text"] == "edited"
    assert client.patch(f"/api/comments/{reply['id']}/resolve", json={"resolved": True},
                        headers=hdr(u["reviewer"])).status_code == 400
    assert client.patch(f"/api/comments/{root['id']}/resolve", json={"resolved": True},
                        headers=hdr(u["editor"])).json()["resolved"] is True
    assert client.delete(f"/api/comments/{root['id']}", headers=hdr(u["editor"])).status_code == 403
    assert client.delete(f"/api/comments/{root['id']}", headers=hdr(u["owner"])).status_code == 200
    assert client.get(f"/api/comments/{fid}", headers=hdr(u["owner"])).json() == []


@pytest.mark.parametrize("name", ["../etc/passwd", "a/../b.py", "a//./b.py", "bad\\name.py", "", "  "])
def test_filename_validation(client, world, name):
    h, pid, fid = hdr(world["u"]["owner"]), world["pid"], world["fid"]
    assert client.post(f"/api/files/create/{pid}", json={"name": name}, headers=h).status_code == 422
    assert client.patch(f"/api/files/{fid}/rename", json={"name": name}, headers=h).status_code == 422


def test_rename_conflict_and_size_limit(client, world):
    h, pid, fid = hdr(world["u"]["owner"]), world["pid"], world["fid"]
    client.post(f"/api/files/create/{pid}", json={"name": "other.py"}, headers=h)
    assert client.patch(f"/api/files/{fid}/rename", json={"name": "other.py"}, headers=h).status_code == 409
    assert client.patch(f"/api/files/{fid}/rename", json={"name": "src/main.py"}, headers=h).status_code == 200
    big = "a" * (2 * 1024 * 1024 + 1)
    assert client.put(f"/api/files/{fid}", json={"content": big}, headers=h).status_code == 422


def _zip(entries: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name, data in entries.items():
            z.writestr(name, data)
    return buf.getvalue()


def test_zip_upload(client, world):
    h, pid = hdr(world["u"]["owner"]), world["pid"]
    data = _zip({"src/app.py": b"x = 1\n", "../evil.py": b"boom", "img.bin": b"\x00\xff\xfe",
                 "__MACOSX/._app.py": b"junk", "main.py": b"dup"})
    r = client.post(f"/api/files/upload-zip/{pid}", files={"file": ("p.zip", data, "application/zip")}, headers=h)
    body = r.json()
    assert [f["name"] for f in body["created"]] == ["src/app.py"]
    reasons = {s["name"]: s["reason"] for s in body["skipped"]}
    assert reasons["../evil.py"] == "invalid path" and reasons["main.py"] == "already exists"
    assert reasons["img.bin"] == "binary or not UTF-8"
    assert not any("MACOSX" in n for n in reasons)
    assert client.post(f"/api/files/upload-zip/{pid}", files={"file": ("p.zip", b"nope", "application/zip")},
                       headers=h).status_code == 400


def test_snapshots_and_search(client, world):
    u, pid, fid = world["u"], world["pid"], world["fid"]
    s = client.post(f"/api/files/{fid}/snapshots", json={"message": "v1"}, headers=hdr(u["editor"])).json()
    client.put(f"/api/files/{fid}", json={"content": "print('bye')\n"}, headers=hdr(u["editor"]))
    assert client.get(f"/api/snapshots/{s['id']}", headers=hdr(u["viewer"])).json()["content"] == "print('hi')\n"
    assert client.get(f"/api/snapshots/{s['id']}", headers=hdr(u["outsider"])).status_code == 404
    assert client.post(f"/api/files/{fid}/snapshots", json={}, headers=hdr(u["reviewer"])).status_code == 403
    hits = client.get(f"/api/projects/{pid}/search?q=BYE", headers=hdr(u["viewer"])).json()
    assert hits == [{"file_id": fid, "name": "main.py", "line": 1, "text": "print('bye')"}]
    assert client.get(f"/api/projects/{pid}/search?q=b", headers=hdr(u["viewer"])).status_code == 422


def test_analysis_uses_ruff(client, world):
    h, fid = hdr(world["u"]["owner"]), world["fid"]
    client.put(f"/api/files/{fid}", json={"content": "import os\nprint(undefined_name)\n"}, headers=h)
    issues = client.post(f"/api/analysis/{fid}", headers=h).json()
    by_type = {i["issue_type"]: i for i in issues}
    assert by_type["F401"]["severity"] == "warning" and by_type["F401"]["line_number"] == 1
    assert by_type["F821"]["severity"] == "error" and by_type["F821"]["column"] == 7


def test_terminal_runs_whole_project_and_rate_limits(client, world, monkeypatch):
    calls = []

    async def fake_start(project_id, user, language, entry, files, cols, rows):
        calls.append((language, entry, sorted(f["path"] for f in files)))
        return {"running": True, "file_name": entry, "output": ""}

    monkeypatch.setattr(run_router.manager, "start", fake_start)
    h, pid, fid = hdr(world["u"]["editor"]), world["pid"], world["fid"]
    client.post(f"/api/files/create/{pid}", json={"name": "lib/util.py"}, headers=h)
    r = client.post(f"/api/projects/{pid}/terminal", json={"file_id": fid}, headers=h)
    assert r.status_code == 200 and calls == [("python", "main.py", ["lib/util.py", "main.py"])]
    for _ in range(9):
        client.post(f"/api/projects/{pid}/terminal", json={"file_id": fid}, headers=h)
    assert client.post(f"/api/projects/{pid}/terminal", json={"file_id": fid}, headers=h).status_code == 429
    v = hdr(world["u"]["viewer"])
    assert client.get(f"/api/projects/{pid}/terminal", headers=v).status_code == 200
    assert client.post(f"/api/projects/{pid}/terminal/stop", headers=v).status_code == 403


def test_login_rate_limit(client, make_user):
    make_user("alice")
    for _ in range(10):
        assert client.post("/api/auth/login", json={"username": "alice", "password": "wrong-pass"}).status_code == 401
    assert client.post("/api/auth/login", json={"username": "alice", "password": "password123"}).status_code == 429


def test_project_delete_cascades(client, world):
    h, pid, fid = hdr(world["u"]["owner"]), world["pid"], world["fid"]
    client.post(f"/api/comments/{fid}", json={"line_number": 1, "text": "x"}, headers=h)
    assert client.delete(f"/api/projects/{pid}", headers=h).status_code == 200
    assert client.get("/api/projects/", headers=h).json() == []


def test_new_comment_is_not_marked_edited(client, world):
    c = client.post(f"/api/comments/{world['fid']}", json={"line_number": 1, "text": "hi"},
                    headers=hdr(world["u"]["reviewer"])).json()
    assert c["updated_at"] == c["created_at"]
    e = client.patch(f"/api/comments/{c['id']}", json={"text": "hi!"}, headers=hdr(world["u"]["reviewer"])).json()
    assert e["updated_at"] != e["created_at"]


def test_folders_are_shared(client, world):
    pid, u = world["pid"], world["u"]
    url = f"/api/projects/{pid}/folders"
    assert client.post(url, json={"path": "src/lib"}, headers=hdr(u["owner"])).json() == ["src/lib"]
    client.post(url, json={"path": "src"}, headers=hdr(u["editor"]))
    assert client.get(url, headers=hdr(u["viewer"])).json() == ["src", "src/lib"]
    assert client.post(url, json={"path": "x"}, headers=hdr(u["reviewer"])).status_code == 403
    assert client.post(url, json={"path": "../up"}, headers=hdr(u["owner"])).status_code == 422
    assert client.get(url, headers=hdr(u["outsider"])).status_code == 404
    client.post(url, json={"path": "src_old"}, headers=hdr(u["owner"]))
    assert client.request("DELETE", url, params={"path": "src"}, headers=hdr(u["owner"])).json() == ["src_old"]


def test_github_import(client, world, monkeypatch):
    from app.routers import files as files_router
    seen = []

    def fake_download(owner, repo, ref):
        seen.append((owner, repo, ref))
        return _zip({"repo-main/app.js": b"console.log(1)\n", "repo-main/main.py": b"dup", "repo-main/.git/x": b"g"})

    monkeypatch.setattr(files_router, "_download_github", fake_download)
    h, pid = hdr(world["u"]["editor"]), world["pid"]
    r = client.post(f"/api/files/import-github/{pid}", json={"url": "https://github.com/acme/repo/tree/main"}, headers=h)
    assert r.status_code == 200, r.text
    assert [f["name"] for f in r.json()["created"]] == ["app.js"] and seen == [("acme", "repo", "main")]
    assert {s["name"] for s in r.json()["skipped"]} == {"main.py"}
    for bad in ("https://evil.example/acme/repo", "acme/../repo", "acme/repo/tree/../../x"):
        assert client.post(f"/api/files/import-github/{pid}", json={"url": bad}, headers=h).status_code == 422
    assert client.post(f"/api/files/import-github/{pid}", json={"url": "acme/repo"},
                       headers=hdr(world["u"]["reviewer"])).status_code == 403


def test_mentions_pick_members_only(client, world):
    from app.routers.comments import mentioned_user_ids
    from .conftest import TestSession
    u = world["u"]
    with TestSession() as db:
        ids = mentioned_user_ids(db, world["pid"], "cc @editor and @viewer. not @outsider, me @owner, a@reviewer.com",
                                 u["owner"]["id"])
    assert sorted(ids) == sorted([u["editor"]["id"], u["viewer"]["id"]])


def test_js_analysis_uses_eslint(client, world, monkeypatch):
    import app.analysis as analysis
    monkeypatch.setattr(analysis, "_eslint", lambda content: [
        {"line_number": 1, "column": 1, "issue_type": "no-undef", "severity": "error", "message": "'x' is not defined."}])
    h, pid = hdr(world["u"]["owner"]), world["pid"]
    fid = client.post(f"/api/files/create/{pid}", json={"name": "a.js"}, headers=h).json()["id"]
    issues = client.post(f"/api/analysis/{fid}", headers=h).json()
    assert [(i["issue_type"], i["severity"]) for i in issues] == [("no-undef", "error")]


def test_terminal_rejects_unrunnable_and_busy(client, world, monkeypatch):
    h, pid = hdr(world["u"]["editor"]), world["pid"]
    md = client.post(f"/api/files/create/{pid}", json={"name": "notes.md"}, headers=h).json()["id"]
    assert client.post(f"/api/projects/{pid}/terminal", json={"file_id": md}, headers=h).status_code == 400
    monkeypatch.setattr(run_router.manager, "is_running", lambda project_id: True)
    r = client.post(f"/api/projects/{pid}/terminal", json={"file_id": world["fid"]}, headers=h)
    assert r.status_code == 409


def test_cookie_session_and_logout_revokes(client):
    r = client.post("/api/auth/register",
                    json={"username": "carol", "email": "carol@example.com", "password": "password123"})
    assert "access_token" not in r.json()
    assert "httponly" in r.headers["set-cookie"].lower() and "samesite=lax" in r.headers["set-cookie"].lower()
    token = r.cookies["cc_session"]
    assert client.get("/api/auth/me").json()["username"] == "carol"
    assert client.post("/api/auth/logout").status_code == 204
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401
    client.cookies.clear()
    r = client.post("/api/auth/login", json={"username": "carol", "password": "password123"})
    assert client.get("/api/auth/me").status_code == 200


def test_foreign_origin_cannot_change_state(client, world):
    h = {**hdr(world["u"]["owner"]), "Origin": "https://evil.example"}
    assert client.post("/api/projects/", json={"name": "x"}, headers=h).status_code == 403
    assert client.get("/api/projects/", headers=h).status_code == 200
    ok = {**hdr(world["u"]["owner"]), "Origin": "http://localhost:3000"}
    assert client.post("/api/projects/", json={"name": "x"}, headers=ok).status_code == 200


def test_project_list_shows_last_review_per_reviewer(client, world):
    u, pid = world["u"], world["pid"]
    for status in ("changes_requested", "approved"):
        client.post(f"/api/projects/{pid}/reviews", json={"status": status}, headers=hdr(u["reviewer"]))
    summary = client.get("/api/projects/", headers=hdr(u["owner"])).json()[0]["review_summary"]
    assert [(s["reviewer"]["username"], s["status"]) for s in summary] == [("reviewer", "approved")]


def test_rate_limiter_sweeps_idle_keys():
    from app.access import RateLimiter
    rl = RateLimiter("t1", limit=1, window_s=0.0)
    rl.MAX_KEYS = 3
    for i in range(10):
        assert rl.allow(f"k{i}")
    assert len(rl.hits) <= 4
    busy = RateLimiter("t2", limit=1)
    assert busy.allow("a") and not busy.allow("a")


def test_no_route_runs_db_work_on_the_event_loop():
    import inspect
    from fastapi.routing import APIRoute
    from app.main import app as the_app
    offenders = [r.path for r in the_app.routes
                 if isinstance(r, APIRoute) and inspect.iscoroutinefunction(r.endpoint)]
    assert offenders == []


def test_logout_closes_that_users_sockets(client, monkeypatch):
    from app import realtime
    closed = []
    monkeypatch.setattr(realtime.sio, "disconnect", lambda sid: closed.append(sid) or _done())
    r = client.post("/api/auth/register", json={"username": "dave", "email": "dave@example.com", "password": "password123"})
    me = r.json()["user"]["id"]
    monkeypatch.setitem(realtime.sessions, "sid-mine", {"user_id": me, "username": "dave"})
    monkeypatch.setitem(realtime.sessions, "sid-other", {"user_id": me + 1, "username": "x"})
    assert client.post("/api/auth/logout").status_code == 204
    assert closed == ["sid-mine"]


async def _done():
    return None


def test_rate_limiter_falls_back_to_local_when_redis_is_down(monkeypatch):
    from app import access

    class Down:
        def pipeline(self):
            raise ConnectionError("redis down")
    monkeypatch.setattr(access, "_redis_client", lambda: Down())
    rl = access.RateLimiter("t3", limit=2)
    assert [rl.allow("k") for _ in range(3)] == [True, True, False]
