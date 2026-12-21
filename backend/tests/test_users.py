import struct
import zlib

from .conftest import hdr


def _png(extra: int = 0) -> bytes:
    def chunk(t: bytes, d: bytes) -> bytes:
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    body = chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(b"\x00\xff\x00\x00"))
    if extra:
        body += chunk(b"tEXt", b"x" * extra)
    return b"\x89PNG\r\n\x1a\n" + body + chunk(b"IEND", b"")


def _put(client, url, user, data: bytes, name="a.png", ctype="image/png"):
    return client.put(url, files={"file": (name, data, ctype)}, headers=hdr(user))


def test_avatar_validation(client, make_user):
    alice, bob = make_user("alice"), make_user("bobby")
    url = "/api/users/me/avatar"
    assert _put(client, url, alice, b'<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>',
                "a.svg", "image/svg+xml").status_code == 400
    assert _put(client, url, alice, b"<html><script>alert(1)</script></html>").status_code == 400
    assert _put(client, url, alice, _png(300 * 1024)).status_code == 413
    png = _png()
    r = _put(client, url, alice, png)
    assert r.status_code == 200 and r.json()["avatar_v"] == 1
    got = client.get(f"/api/users/{alice['id']}/avatar", headers=hdr(bob))
    assert got.status_code == 200 and got.content == png
    assert got.headers["content-type"] == "image/png" and got.headers["x-content-type-options"] == "nosniff"
    assert client.get("/api/auth/me", headers=hdr(alice)).json()["avatar_v"] == 1
    assert client.delete(url, headers=hdr(alice)).status_code == 200
    assert client.get(f"/api/users/{alice['id']}/avatar", headers=hdr(bob)).status_code == 404
    assert client.get(f"/api/users/{alice['id']}/avatar").status_code == 401


def test_org_avatar_admin_only(client, make_user):
    alice, bob, eve = make_user("alice"), make_user("bobby"), make_user("eve")
    oid = client.post("/api/orgs/", json={"name": "Team"}, headers=hdr(alice)).json()["id"]
    client.post(f"/api/orgs/{oid}/members", json={"username": "bobby"}, headers=hdr(alice))
    url = f"/api/orgs/{oid}/avatar"
    assert _put(client, url, bob, _png()).status_code == 403
    assert _put(client, url, alice, _png()).status_code == 200
    assert client.get(f"/api/orgs/{oid}", headers=hdr(bob)).json()["avatar_v"] == 1
    assert client.get(url, headers=hdr(bob)).status_code == 200
    assert client.get(url, headers=hdr(eve)).status_code == 404


def test_profile_counts_and_bio(client, make_user, world):
    owner = world["u"]["owner"]
    client.post(f"/api/comments/{world['fid']}", json={"line_number": 1, "text": "look"}, headers=hdr(owner))
    client.post(f"/api/projects/{world['pid']}/chat", json={"text": "hi"}, headers=hdr(owner))
    r = client.patch("/api/users/me", json={"bio": "  Builds things.  "}, headers=hdr(owner))
    assert r.status_code == 200 and r.json()["bio"] == "Builds things."
    assert client.patch("/api/users/me", json={"bio": "x" * 301}, headers=hdr(owner)).status_code == 422
    p = client.get("/api/users/me/profile", headers=hdr(owner)).json()
    assert p["user"]["bio"] == "Builds things."
    assert p["totals"]["comments"] == 1 and p["totals"]["messages"] == 1 and p["totals"]["projects"] == 1
    assert sum(p["days"].values()) >= 2
    assert p["languages"][0]["name"] == "Python"
