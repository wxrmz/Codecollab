from .conftest import hdr


def _setup(client, make_user):
    u = {n: make_user(n) for n in ("alice", "bobby", "carol", "eve")}
    oid = client.post("/api/orgs/", json={"name": "Team"}, headers=hdr(u["alice"])).json()["id"]
    client.post(f"/api/orgs/{oid}/members", json={"username": "bobby", "role": "moderator"}, headers=hdr(u["alice"]))
    client.post(f"/api/orgs/{oid}/members", json={"username": "carol"}, headers=hdr(u["alice"]))
    return u, oid


def _post(client, oid, user, text, reply_to_id=None):
    return client.post(f"/api/orgs/{oid}/messages", json={"text": text, "reply_to_id": reply_to_id}, headers=hdr(user))


def test_chat_post_list_paging(client, make_user):
    u, oid = _setup(client, make_user)
    ids = [_post(client, oid, u["alice"], f"m{i}").json()["id"] for i in range(5)]
    page = client.get(f"/api/orgs/{oid}/messages?limit=2", headers=hdr(u["carol"])).json()
    assert [m["text"] for m in page] == ["m3", "m4"]
    older = client.get(f"/api/orgs/{oid}/messages?limit=10&before_id={ids[3]}", headers=hdr(u["carol"])).json()
    assert [m["text"] for m in older] == ["m0", "m1", "m2"]
    assert _post(client, oid, u["alice"], "   ").status_code == 422


def test_non_member_404(client, make_user):
    u, oid = _setup(client, make_user)
    mid = _post(client, oid, u["alice"], "hi").json()["id"]
    assert client.get(f"/api/orgs/{oid}/messages", headers=hdr(u["eve"])).status_code == 404
    assert _post(client, oid, u["eve"], "hi").status_code == 404
    assert client.delete(f"/api/orgs/{oid}/messages/{mid}", headers=hdr(u["eve"])).status_code == 404


def test_chat_edit_delete_reply(client, make_user):
    u, oid = _setup(client, make_user)
    a, b, c = u["alice"], u["bobby"], u["carol"]
    first = _post(client, oid, c, "original").json()["id"]
    reply = _post(client, oid, a, "answer", first).json()
    assert reply["reply_to"]["id"] == first and reply["reply_to"]["text"] == "original"
    assert client.patch(f"/api/orgs/{oid}/messages/{first}", json={"text": "x"}, headers=hdr(a)).status_code == 403
    r = client.patch(f"/api/orgs/{oid}/messages/{first}", json={"text": "fixed"}, headers=hdr(c))
    assert r.status_code == 200 and r.json()["edited"] and r.json()["text"] == "fixed"
    assert client.delete(f"/api/orgs/{oid}/messages/{reply['id']}", headers=hdr(c)).status_code == 403
    assert client.delete(f"/api/orgs/{oid}/messages/{first}", headers=hdr(b)).status_code == 200
    msgs = {m["id"]: m for m in client.get(f"/api/orgs/{oid}/messages", headers=hdr(a)).json()}
    assert msgs[first]["deleted"] and msgs[first]["text"] == ""
    assert msgs[reply["id"]]["reply_to"]["deleted"] and msgs[reply["id"]]["reply_to"]["text"] == ""
    assert client.patch(f"/api/orgs/{oid}/messages/{first}", json={"text": "again"}, headers=hdr(c)).status_code == 400
    assert _post(client, oid, a, "late reply", first).status_code == 200
    other = client.post("/api/orgs/", json={"name": "Other"}, headers=hdr(a)).json()["id"]
    foreign = _post(client, other, a, "elsewhere").json()["id"]
    assert _post(client, oid, a, "x", foreign).status_code == 400


def test_reactions_toggle_and_validate(client, make_user):
    u, oid = _setup(client, make_user)
    mid = _post(client, oid, u["alice"], "hi").json()["id"]
    url = f"/api/orgs/{oid}/messages/{mid}/reactions"
    r = client.post(url, json={"emoji": "🎉"}, headers=hdr(u["carol"]))
    assert r.json()["reactions"] == [{"emoji": "🎉", "user_ids": [u["carol"]["id"]]}]
    client.post(url, json={"emoji": "🎉"}, headers=hdr(u["bobby"]))
    r = client.post(url, json={"emoji": "🎉"}, headers=hdr(u["carol"]))
    assert r.json()["reactions"] == [{"emoji": "🎉", "user_ids": [u["bobby"]["id"]]}]
    assert client.post(url, json={"emoji": "<b>"}, headers=hdr(u["carol"])).status_code == 422


def test_mute_blocks_posting(client, make_user):
    u, oid = _setup(client, make_user)
    client.put(f"/api/orgs/{oid}/members/{u['carol']['id']}/mute", json={"duration": "10m"}, headers=hdr(u["bobby"]))
    r = _post(client, oid, u["carol"], "hi")
    assert r.status_code == 403 and "muted" in r.json()["detail"].lower()
    client.put(f"/api/orgs/{oid}/members/{u['carol']['id']}/mute", json={"duration": "off"}, headers=hdr(u["bobby"]))
    assert _post(client, oid, u["carol"], "hi").status_code == 200


def test_mention_notifies_org_member(client, make_user):
    u, oid = _setup(client, make_user)
    _post(client, oid, u["alice"], "hey @carol and @eve")
    items = client.get("/api/notifications", headers=hdr(u["carol"])).json()["items"]
    assert items[0]["kind"] == "org_mention" and items[0]["org_id"] == oid and items[0]["org_name"] == "Team"
    assert items[0]["project_id"] is None
    assert client.get("/api/notifications", headers=hdr(u["eve"])).json()["items"] == []


def test_moderator_cannot_delete_higher_rank(client, make_user):
    u, oid = _setup(client, make_user)
    owner_msg = _post(client, oid, u["alice"], "from the owner").json()["id"]
    assert client.delete(f"/api/orgs/{oid}/messages/{owner_msg}", headers=hdr(u["bobby"])).status_code == 403
    member_msg = _post(client, oid, u["carol"], "from a member").json()["id"]
    assert client.delete(f"/api/orgs/{oid}/messages/{member_msg}", headers=hdr(u["bobby"])).status_code == 200
    assert client.delete(f"/api/orgs/{oid}/messages/{owner_msg}", headers=hdr(u["alice"])).status_code == 200


def test_muted_member_cannot_edit_or_react(client, make_user):
    u, oid = _setup(client, make_user)
    mid = _post(client, oid, u["carol"], "before").json()["id"]
    cid = u["carol"]["id"]
    assert client.put(f"/api/orgs/{oid}/members/{cid}/mute", json={"duration": "1h"}, headers=hdr(u["bobby"])).status_code == 200
    assert client.patch(f"/api/orgs/{oid}/messages/{mid}", json={"text": "spam"}, headers=hdr(u["carol"])).status_code == 403
    assert client.post(f"/api/orgs/{oid}/messages/{mid}/reactions", json={"emoji": "👍"}, headers=hdr(u["carol"])).status_code == 403


def test_chat_flood_is_limited(client, make_user):
    u, oid = _setup(client, make_user)
    codes = [_post(client, oid, u["carol"], f"m{i}").status_code for i in range(41)]
    assert codes[:40] == [200] * 40 and codes[40] == 429
    assert _post(client, oid, u["alice"], "others still talk").status_code == 200
