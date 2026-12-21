from .conftest import hdr


def _org(client, u, name="Team"):
    r = client.post("/api/orgs/", json={"name": name}, headers=hdr(u))
    assert r.status_code == 200, r.text
    return r.json()["id"]


def _ids(client, u):
    return [p["id"] for p in client.get("/api/projects/", headers=hdr(u)).json()]


def test_org_gives_access_to_its_projects_and_takes_it_back(client, make_user):
    alice, bob, eve = make_user("alice"), make_user("bobby"), make_user("eve")
    oid = _org(client, alice)
    pid = client.post("/api/projects/", json={"name": "P", "org_id": oid}, headers=hdr(alice)).json()["id"]
    assert client.get(f"/api/projects/{pid}", headers=hdr(bob)).status_code == 404

    assert client.post(f"/api/orgs/{oid}/members", json={"username": "bobby"}, headers=hdr(alice)).status_code == 200
    r = client.get(f"/api/projects/{pid}", headers=hdr(bob))
    assert r.status_code == 200 and r.json()["role"] == "editor" and r.json()["org"]["id"] == oid
    assert client.post(f"/api/orgs/{oid}/members", json={"username": "eve"}, headers=hdr(bob)).status_code == 403
    assert client.get(f"/api/orgs/{oid}", headers=hdr(eve)).status_code == 404
    assert client.post("/api/projects/", json={"name": "X", "org_id": oid}, headers=hdr(eve)).status_code == 404

    assert client.delete(f"/api/orgs/{oid}/members/{bob['id']}", headers=hdr(bob)).status_code == 200
    assert client.get(f"/api/projects/{pid}", headers=hdr(bob)).status_code == 404


def test_moving_projects_and_deleting_org_keep_explicit_members(client, make_user):
    alice, bob, carol = make_user("alice"), make_user("bobby"), make_user("carol")
    oid = _org(client, alice)
    client.post(f"/api/orgs/{oid}/members", json={"username": "bobby", "role": "admin"}, headers=hdr(alice))
    pid = client.post("/api/projects/", json={"name": "P"}, headers=hdr(alice)).json()["id"]
    client.post(f"/api/projects/{pid}/members", json={"username": "carol", "role": "viewer"}, headers=hdr(alice))

    assert client.put(f"/api/projects/{pid}/org", json={"org_id": oid}, headers=hdr(bob)).status_code == 404
    assert client.put(f"/api/projects/{pid}/org", json={"org_id": oid}, headers=hdr(alice)).status_code == 200
    assert pid in _ids(client, bob)
    assert client.get(f"/api/orgs/{oid}", headers=hdr(bob)).json()["project_count"] == 1

    assert client.delete(f"/api/orgs/{oid}", headers=hdr(bob)).status_code == 403
    assert client.delete(f"/api/orgs/{oid}", headers=hdr(alice)).status_code == 200
    assert pid not in _ids(client, bob)
    assert pid in _ids(client, alice) and pid in _ids(client, carol)
    assert client.get(f"/api/projects/{pid}", headers=hdr(alice)).json()["org"] is None


def test_member_leaving_takes_own_projects_out(client, make_user):
    alice, bob = make_user("alice"), make_user("bobby")
    oid = _org(client, alice)
    client.post(f"/api/orgs/{oid}/members", json={"username": "bobby"}, headers=hdr(alice))
    pid = client.post("/api/projects/", json={"name": "Bob's", "org_id": oid}, headers=hdr(bob)).json()["id"]
    assert pid in _ids(client, alice)
    client.delete(f"/api/orgs/{oid}/members/{bob['id']}", headers=hdr(bob))
    assert pid not in _ids(client, alice)
    assert client.get(f"/api/projects/{pid}", headers=hdr(bob)).json()["org"] is None
    assert client.delete(f"/api/orgs/{oid}/members/{alice['id']}", headers=hdr(alice)).status_code == 400


def test_pin_and_order_are_per_user(client, make_user):
    alice, bob = make_user("alice"), make_user("bobby")
    a, b, c = (client.post("/api/projects/", json={"name": n}, headers=hdr(alice)).json()["id"] for n in "abc")
    assert _ids(client, alice) == [c, b, a]
    assert client.put("/api/projects/order", json={"ids": [a, c, b, 99999]}, headers=hdr(alice)).status_code == 200
    assert _ids(client, alice) == [a, c, b]
    r = client.put(f"/api/projects/{b}/pin", json={"pinned": True}, headers=hdr(alice))
    assert r.status_code == 200 and r.json()["pinned"] is True
    assert _ids(client, alice) == [b, a, c]
    assert client.put(f"/api/projects/{b}/pin", json={"pinned": True}, headers=hdr(bob)).status_code == 404
