import io
import zipfile
from app.routers import sharing as sharing_router
from .conftest import hdr


def test_mentions_replies_and_reviews_notify(client, world):
    u, fid, pid = world["u"], world["fid"], world["pid"]
    root = client.post(f"/api/comments/{fid}", json={"line_number": 1, "text": "ping @viewer"},
                       headers=hdr(u["editor"])).json()
    client.post(f"/api/comments/{fid}", json={"line_number": 1, "text": "on it", "parent_id": root["id"]},
                headers=hdr(u["reviewer"]))
    client.post(f"/api/projects/{pid}/reviews", json={"status": "approved", "body": "ship it"}, headers=hdr(u["reviewer"]))

    client.post("/api/notifications/read", json={"all": True}, headers=hdr(u["viewer"]))
    viewer = client.get("/api/notifications", headers=hdr(u["viewer"])).json()
    assert [n["kind"] for n in viewer["items"]] == ["review", "mention", "member_added"] and viewer["unread"] == 0
    client.post(f"/api/projects/{pid}/reviews", json={"status": "commented"}, headers=hdr(u["reviewer"]))
    viewer = client.get("/api/notifications", headers=hdr(u["viewer"])).json()
    assert viewer["unread"] == 1
    mention = next(n for n in viewer["items"] if n["kind"] == "mention")
    assert mention["file_id"] == fid and mention["line"] == 1
    editor = client.get("/api/notifications", headers=hdr(u["editor"])).json()
    assert [n["kind"] for n in editor["items"]][:3] == ["review", "review", "reply"]
    assert all(n["kind"] != "review" for n in client.get("/api/notifications", headers=hdr(u["reviewer"])).json()["items"])
    assert client.get("/api/notifications", headers=hdr(u["outsider"])).json()["items"] == []

    before = editor["unread"]
    client.post("/api/notifications/read", json={"ids": [n["id"] for n in editor["items"]]}, headers=hdr(u["viewer"]))
    assert client.get("/api/notifications", headers=hdr(u["editor"])).json()["unread"] == before > 0
    first = viewer["items"][0]["id"]
    assert client.post("/api/notifications/read", json={"ids": [first]}, headers=hdr(u["viewer"])).json()["unread"] == 0


def test_chat_and_activity(client, world):
    u, pid = world["u"], world["pid"]
    for i in range(3):
        assert client.post(f"/api/projects/{pid}/chat", json={"text": f"msg {i} @owner"},
                           headers=hdr(u["viewer"])).status_code == 200
    msgs = client.get(f"/api/projects/{pid}/chat", headers=hdr(u["editor"])).json()
    assert [m["text"] for m in msgs] == ["msg 0 @owner", "msg 1 @owner", "msg 2 @owner"]
    older = client.get(f"/api/projects/{pid}/chat?before_id={msgs[1]['id']}", headers=hdr(u["editor"])).json()
    assert [m["text"] for m in older] == ["msg 0 @owner"]
    assert client.post(f"/api/projects/{pid}/chat", json={"text": "   "}, headers=hdr(u["viewer"])).status_code == 422
    assert client.post(f"/api/projects/{pid}/chat", json={"text": "x"}, headers=hdr(u["outsider"])).status_code == 404
    kinds = [n["kind"] for n in client.get("/api/notifications", headers=hdr(u["owner"])).json()["items"]]
    assert kinds.count("chat_mention") == 3

    client.post(f"/api/files/create/{pid}", json={"name": "b.py"}, headers=hdr(u["editor"]))
    feed = client.get(f"/api/projects/{pid}/activity", headers=hdr(u["viewer"])).json()
    assert feed[0]["summary"] == "created b.py" and feed[0]["actor"]["username"] == "editor"
    assert any(a["summary"] == "added viewer as viewer" for a in feed)
    assert client.get(f"/api/projects/{pid}/activity", headers=hdr(u["outsider"])).status_code == 404


def test_templates_create_runnable_files(client, make_user):
    h = hdr(make_user("tpl"))
    for template, entry in [("python", "main.py"), ("cpp", "main.cpp"), ("go", "main.go"), ("typescript", "main.ts")]:
        pid = client.post("/api/projects/", json={"name": template, "template": template}, headers=h).json()["id"]
        names = [f["name"] for f in client.get(f"/api/files/project/{pid}", headers=h).json()]
        assert entry in names and "README.md" in names
    assert client.post("/api/projects/", json={"name": "x", "template": "cobol"}, headers=h).status_code == 422


def test_export_zip(client, world):
    u, pid = world["u"], world["pid"]
    client.post(f"/api/files/create/{pid}", json={"name": "pkg/mod.py"}, headers=hdr(u["editor"]))
    client.post(f"/api/projects/{pid}/folders", json={"path": "empty"}, headers=hdr(u["editor"]))
    r = client.get(f"/api/projects/{pid}/export", headers=hdr(u["viewer"]))
    assert r.status_code == 200 and r.headers["content-type"] == "application/zip"
    names = zipfile.ZipFile(io.BytesIO(r.content)).namelist()
    root = names[0].split("/")[0]
    assert {f"{root}/main.py", f"{root}/pkg/mod.py", f"{root}/empty/"} <= set(names)
    assert client.get(f"/api/projects/{pid}/export", headers=hdr(u["outsider"])).status_code == 404


def test_share_link(client, world):
    u, pid, fid = world["u"], world["pid"], world["fid"]
    assert client.post(f"/api/projects/{pid}/share-link", headers=hdr(u["editor"])).status_code == 403
    token = client.post(f"/api/projects/{pid}/share-link", headers=hdr(u["owner"])).json()["token"]
    client.cookies.clear()
    pub = client.get(f"/api/public/{token}").json()
    assert pub["files"][0]["name"] == "main.py"
    assert client.get(f"/api/public/{token}/files/{fid}").json()["content"] == "print('hi')\n"
    other = client.post("/api/files/create/{}".format(
        client.post("/api/projects/", json={"name": "other"}, headers=hdr(u["outsider"])).json()["id"]),
        json={"name": "secret.py"}, headers=hdr(u["outsider"])).json()["id"]
    assert client.get(f"/api/public/{token}/files/{other}").status_code == 404
    assert client.get("/api/public/" + "x" * 32).status_code == 404
    new = client.post(f"/api/projects/{pid}/share-link", headers=hdr(u["owner"])).json()["token"]
    assert client.get(f"/api/public/{token}").status_code == 404 and client.get(f"/api/public/{new}").status_code == 200
    client.delete(f"/api/projects/{pid}/share-link", headers=hdr(u["owner"]))
    assert client.get(f"/api/public/{new}").status_code == 404


def test_github_push(client, world, monkeypatch):
    u, pid = world["u"], world["pid"]
    pushed = {}

    def fake_push(files, body):
        pushed["files"], pushed["repo"] = files, (body.owner, body.repo, body.branch)
        return "https://github.com/octo/demo/commit/abc"

    monkeypatch.setattr(sharing_router, "push_to_github", fake_push)
    body = {"owner": "octo", "repo": "demo", "branch": "main", "message": "sync", "token": "ghp_" + "a" * 36}
    assert client.post(f"/api/projects/{pid}/github-push", json=body, headers=hdr(u["reviewer"])).status_code == 403
    r = client.post(f"/api/projects/{pid}/github-push", json=body, headers=hdr(u["editor"]))
    assert r.status_code == 200 and r.json()["files"] == 1
    assert pushed == {"files": [("main.py", "print('hi')\n")], "repo": ("octo", "demo", "main")}
    feed = client.get(f"/api/projects/{pid}/activity", headers=hdr(u["viewer"])).json()
    assert "ghp_" not in str(feed) and feed[0]["kind"] == "github"
    for bad in [{"repo": "../x"}, {"branch": "a..b"}, {"token": "short"}, {"owner": "a/b"}]:
        assert client.post(f"/api/projects/{pid}/github-push", json={**body, **bad},
                           headers=hdr(u["editor"])).status_code == 422, bad


def test_change_set_merge_and_conflict(client, world):
    u, pid, fid = world["u"], world["pid"], world["fid"]
    rev, ed = hdr(u["reviewer"]), hdr(u["editor"])
    body = {"title": "Refactor", "description": "split it",
            "files": [{"path": "main.py", "content": "from util import hi\nhi()\n"},
                      {"path": "util.py", "content": "def hi():\n    print('hi')\n"}]}
    assert client.post(f"/api/projects/{pid}/changes", json=body, headers=hdr(u["viewer"])).status_code == 403
    c = client.post(f"/api/projects/{pid}/changes", json=body, headers=rev).json()
    assert [(f["path"], f["action"], f["conflict"]) for f in c["files"]] == [("main.py", "modify", False),
                                                                              ("util.py", "add", False)]
    assert any(n["kind"] == "change_opened" for n in client.get("/api/notifications", headers=ed).json()["items"])
    assert client.post(f"/api/projects/{pid}/changes/{c['id']}/merge", json={}, headers=rev).status_code == 403
    m = client.post(f"/api/projects/{pid}/changes/{c['id']}/merge", json={"note": "nice"}, headers=ed)
    assert m.status_code == 200 and m.json()["status"] == "merged"
    names = {f["name"]: f["id"] for f in client.get(f"/api/files/project/{pid}", headers=ed).json()}
    assert client.get(f"/api/files/{fid}", headers=ed).json()["content"] == "from util import hi\nhi()\n"
    assert "util.py" in names
    assert client.post(f"/api/projects/{pid}/changes/{c['id']}/merge", json={}, headers=ed).status_code == 400

    c2 = client.post(f"/api/projects/{pid}/changes", json={"title": "Delete util",
                     "files": [{"path": "util.py", "delete": True}]}, headers=rev).json()
    client.put(f"/api/files/{names['util.py']}", json={"content": "# changed\n"}, headers=ed)
    detail = client.get(f"/api/projects/{pid}/changes/{c2['id']}", headers=rev).json()
    assert detail["files"][0]["conflict"] is True
    assert client.post(f"/api/projects/{pid}/changes/{c2['id']}/merge", json={}, headers=ed).status_code == 409
    assert client.post(f"/api/projects/{pid}/changes/{c2['id']}/close", json={}, headers=hdr(u["viewer"])).status_code == 403
    assert client.post(f"/api/projects/{pid}/changes/{c2['id']}/close", json={}, headers=rev).json()["status"] == "closed"
    listed = client.get(f"/api/projects/{pid}/changes", headers=hdr(u["viewer"])).json()
    assert {x["status"] for x in listed} == {"merged", "closed"}

    unchanged = {"title": "noop", "files": [{"path": "main.py", "content": "from util import hi\nhi()\n"}]}
    assert client.post(f"/api/projects/{pid}/changes", json=unchanged, headers=rev).status_code == 400
    dup = {"title": "dup", "files": [{"path": "a.py", "content": "1"}, {"path": "a.py", "content": "2"}]}
    assert client.post(f"/api/projects/{pid}/changes", json=dup, headers=rev).status_code == 400
    evil = {"title": "evil", "files": [{"path": "../etc/passwd", "content": "x"}]}
    assert client.post(f"/api/projects/{pid}/changes", json=evil, headers=rev).status_code == 422
