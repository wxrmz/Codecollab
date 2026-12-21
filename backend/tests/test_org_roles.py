from app import realtime
from .conftest import hdr


def _setup(client, make_user):
    u = {n: make_user(n) for n in ("alice", "bobby", "carol", "dave", "eve")}
    oid = client.post("/api/orgs/", json={"name": "Team"}, headers=hdr(u["alice"])).json()["id"]
    for name, role in (("bobby", "admin"), ("carol", "moderator"), ("dave", "member")):
        r = client.post(f"/api/orgs/{oid}/members", json={"username": name, "role": role}, headers=hdr(u["alice"]))
        assert r.status_code == 200, r.text
    return u, oid


def _role(client, oid, viewer, uid):
    members = client.get(f"/api/orgs/{oid}", headers=hdr(viewer)).json()["members"]
    return next((m["role"] for m in members if m["user"]["id"] == uid), None)


def test_role_hierarchy(client, make_user):
    u, oid = _setup(client, make_user)
    a, b, c, d = u["alice"], u["bobby"], u["carol"], u["dave"]
    assert client.patch(f"/api/orgs/{oid}/members/{d['id']}", json={"role": "moderator"}, headers=hdr(b)).status_code == 200
    assert client.patch(f"/api/orgs/{oid}/members/{d['id']}", json={"role": "admin"}, headers=hdr(b)).status_code == 403
    assert client.patch(f"/api/orgs/{oid}/members/{a['id']}", json={"role": "member"}, headers=hdr(b)).status_code == 403
    assert client.patch(f"/api/orgs/{oid}/members/{d['id']}", json={"role": "member"}, headers=hdr(c)).status_code == 403
    assert client.post(f"/api/orgs/{oid}/members", json={"username": "eve"}, headers=hdr(c)).status_code == 403
    assert client.post(f"/api/orgs/{oid}/members", json={"username": "eve", "role": "admin"}, headers=hdr(b)).status_code == 403
    assert client.patch(f"/api/orgs/{oid}/members/{c['id']}", json={"role": "admin"}, headers=hdr(a)).status_code == 200
    assert client.patch(f"/api/orgs/{oid}/members/{b['id']}", json={"role": "member"}, headers=hdr(b)).status_code == 403
    assert client.delete(f"/api/orgs/{oid}/members/{d['id']}", headers=hdr(b)).status_code == 200
    assert client.delete(f"/api/orgs/{oid}/members/{c['id']}", headers=hdr(b)).status_code == 403
    kinds = [e["kind"] for e in client.get(f"/api/orgs/{oid}/events", headers=hdr(c)).json()]
    assert "role_changed" in kinds and "member_removed" in kinds and "member_added" in kinds


def test_transfer_ownership(client, make_user):
    u, oid = _setup(client, make_user)
    a, b, d = u["alice"], u["bobby"], u["dave"]
    assert client.post(f"/api/orgs/{oid}/transfer", json={"user_id": d["id"]}, headers=hdr(b)).status_code == 403
    assert client.post(f"/api/orgs/{oid}/transfer", json={"user_id": u["eve"]["id"]}, headers=hdr(a)).status_code == 404
    assert client.post(f"/api/orgs/{oid}/transfer", json={"user_id": d["id"]}, headers=hdr(a)).status_code == 200
    assert _role(client, oid, a, d["id"]) == "owner"
    assert _role(client, oid, a, a["id"]) == "admin"
    assert client.delete(f"/api/orgs/{oid}", headers=hdr(a)).status_code == 403
    assert client.get(f"/api/orgs/{oid}/events", headers=hdr(a)).json()[0]["kind"] == "ownership_transferred"


def test_mute_and_ban(client, make_user):
    u, oid = _setup(client, make_user)
    b, c, d = u["bobby"], u["carol"], u["dave"]
    assert client.put(f"/api/orgs/{oid}/members/{d['id']}/mute", json={"duration": "1h"}, headers=hdr(c)).status_code == 200
    assert client.put(f"/api/orgs/{oid}/members/{b['id']}/mute", json={"duration": "1h"}, headers=hdr(c)).status_code == 403
    members = client.get(f"/api/orgs/{oid}", headers=hdr(d)).json()["members"]
    assert next(m for m in members if m["user"]["id"] == d["id"])["muted_until"]
    assert client.put(f"/api/orgs/{oid}/members/{d['id']}/mute", json={"duration": "off"}, headers=hdr(c)).status_code == 200
    assert client.post(f"/api/orgs/{oid}/bans/{d['id']}", headers=hdr(c)).status_code == 403
    assert client.post(f"/api/orgs/{oid}/bans/{d['id']}", headers=hdr(b)).status_code == 200
    assert client.get(f"/api/orgs/{oid}", headers=hdr(d)).status_code == 404
    assert client.post(f"/api/orgs/{oid}/members", json={"username": "dave"}, headers=hdr(b)).status_code == 409
    assert [x["user"]["id"] for x in client.get(f"/api/orgs/{oid}/bans", headers=hdr(b)).json()] == [d["id"]]
    assert client.delete(f"/api/orgs/{oid}/bans/{d['id']}", headers=hdr(b)).status_code == 200
    assert client.post(f"/api/orgs/{oid}/members", json={"username": "dave"}, headers=hdr(b)).status_code == 200


def test_kick_drops_room(client, make_user, monkeypatch):
    calls = []

    async def fake(org_id, user_id):
        calls.append((org_id, user_id))
    monkeypatch.setattr(realtime, "kick_from_org", fake)
    u, oid = _setup(client, make_user)
    client.delete(f"/api/orgs/{oid}/members/{u['dave']['id']}", headers=hdr(u["bobby"]))
    client.post(f"/api/orgs/{oid}/bans/{u['carol']['id']}", headers=hdr(u["bobby"]))
    client.delete(f"/api/orgs/{oid}/members/{u['bobby']['id']}", headers=hdr(u["bobby"]))
    assert calls == [(oid, u["dave"]["id"]), (oid, u["carol"]["id"]), (oid, u["bobby"]["id"])]
