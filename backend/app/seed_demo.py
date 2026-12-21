import argparse
import os
import struct
import sys
import textwrap
import zlib

import httpx

USERS = {"alice": "editor", "bob": "editor", "carol": "reviewer", "dan": "viewer"}
PROJECT = "habit-tracker"
SIDE_PROJECTS = [("bob", "ray-tracer", "cpp"), ("carol", "ws-chat", "go")]
ORG = "Platform team"
ORG_ROLES = {"bob": "admin", "carol": "moderator", "dan": "member"}
ORG_CHAT = [
    ("alice", "Morning! Plan for this week: ship the weekly view in habit-tracker and get ws-chat to beta.", None, [("bob", "👍"), ("carol", "👍")]),
    ("bob", "Weekly view is up for review: it's the open change in habit-tracker.", 0, [("alice", "👀")]),
    ("carol", "Left one note on it. `EOFError` in `main.py` still kills the program when stdin closes.", 1, []),
    ("bob", "Good catch, fixing it now.", 2, [("carol", "❤️")]),
    ("dan", "Is there a staging link for ws-chat yet? I'd like to try it before the demo.", None, []),
    ("carol", "@dan not yet: Thursday. I'll post it here.", 4, [("dan", "🎉")]),
    ("alice", "Reminder: merges go through change review, not straight into the files. It keeps history readable.", None, [("bob", "👍"), ("dan", "👍")]),
    ("bob", "Ray-tracer renders the test scene in 1.8 s now, down from 6. 🚀", None, [("alice", "🚀"), ("carol", "🎉"), ("dan", "🚀")]),
]


def gradient_png(size: int = 128) -> bytes:
    a, b = (64, 56, 230), (40, 220, 170)
    rows = b"".join(b"\0" + bytes(int(a[c] + (b[c] - a[c]) * (x + y) / (2 * size - 2)) for x in range(size) for c in range(3))
                    for y in range(size))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))  # noqa: E731
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)) \
        + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")


def code(s: str) -> str:
    return textwrap.dedent(s).lstrip("\n")


FILES = {
    "main.py": code('''
        from tracker.store import Store
        from tracker.stats import streak, summary


        def main() -> None:
            store = Store.sample()
            print("Habit tracker. Type a habit to log it for today, an empty line to quit.\\n")
            print(summary(store))
            while True:
                name = input("\\nlog> ").strip()
                if not name:
                    break
                store.log(name)
                print(f"+ {name}: {streak(store, name)}-day streak")


        if __name__ == "__main__":
            main()
    '''),
    "tracker/__init__.py": '"""Habit tracking: storage and statistics."""\n',
    "tracker/store.py": code('''
        from dataclasses import dataclass, field
        from datetime import date, timedelta


        @dataclass
        class Store:
            """Which days each habit was done on."""
            days: dict[str, set[date]] = field(default_factory=dict)

            def log(self, habit: str, day: date | None = None) -> None:
                self.days.setdefault(habit.lower(), set()).add(day or date.today())

            def done_on(self, habit: str, day: date) -> bool:
                return day in self.days.get(habit.lower(), set())

            @classmethod
            def sample(cls) -> "Store":
                s, today = cls(), date.today()
                for back in range(1, 6):
                    s.log("read", today - timedelta(days=back))
                for back in (1, 2, 4):
                    s.log("run", today - timedelta(days=back))
                s.log("stretch", today - timedelta(days=1))
                return s
    '''),
    "tracker/stats.py": code('''
        from datetime import date, timedelta

        from .store import Store


        def streak(store: Store, habit: str, today: date | None = None) -> int:
            """Days in a row the habit was done, ending today or yesterday."""
            day = today or date.today()
            if not store.done_on(habit, day):
                day -= timedelta(days=1)
            count = 0
            while store.done_on(habit, day):
                count += 1
                day -= timedelta(days=1)
            return count


        def summary(store: Store) -> str:
            rows = sorted(store.days, key=lambda h: -streak(store, h))
            width = max(map(len, rows), default=0)
            return "\\n".join(f"{h.ljust(width)}  {'#' * streak(store, h)} {streak(store, h)}" for h in rows)
    '''),
    "README.md": code('''
        # habit-tracker

        A tiny command-line habit tracker: log what you did today and see your streaks.

        Run `main.py`, type a habit name (`read`, `run`, `stretch`, or a new one) and press Enter.
        An empty line quits.

        - `tracker/store.py`: which days each habit was done on
        - `tracker/stats.py`: streaks and the summary table
    '''),
}

WEEKLY = code('''
    def week(store: Store, today: date | None = None) -> str:
        """The last seven days per habit, oldest first: # done, . missed."""
        end = today or date.today()
        days = [end - timedelta(days=n) for n in range(6, -1, -1)]
        return "\\n".join(f"{h:<8} " + "".join("#" if store.done_on(h, d) else "." for d in days) for h in sorted(store.days))
''')

CHAT = [
    ("alice", "Morning! I set up **habit-tracker** from the Python template and split it into `tracker/`. Run `main.py` to try it."),
    ("bob", "Nice. The streak logic counts yesterday if today isn't logged yet, which is what I'd expect as a user."),
    ("carol", "Left a note on `stats.py:21`: `summary` calls `streak` twice per row. Fine for 3 habits, but let's not copy that pattern."),
    ("bob", "Good catch. I'm adding a weekly view as a change proposal so we can look at the diff first, @alice"),
    ("alice", "Sounds good. I'll merge once @carol is happy with it."),
]


class Client:
    def __init__(self, base: str, origin: str, username: str, password: str):
        self.name = username
        self.http = httpx.Client(base_url=base, headers={"Origin": origin}, timeout=30)
        r = self.http.post("/api/auth/login", json={"username": username, "password": password})
        if r.status_code != 200:
            r = self.http.post("/api/auth/register", json={"username": username, "email": f"{username}@example.com", "password": password})
        if r.status_code != 200:
            sys.exit(f"could not sign in as {username}: {r.status_code} {r.text[:200]}")

    def call(self, method: str, url: str, **kw):
        r = self.http.request(method, url, **kw)
        if r.status_code >= 400:
            sys.exit(f"{self.name}: {method} {url} -> {r.status_code} {r.text[:300]}")
        return r.json() if r.content else None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:8000")
    ap.add_argument("--origin", default="http://localhost:3000")
    args = ap.parse_args()
    password = os.environ.get("DEMO_PASSWORD", "")
    if len(password) < 8:
        sys.exit("Set DEMO_PASSWORD (8+ characters) for the demo accounts.")

    u = {name: Client(args.base, args.origin, name, password) for name in ["alice", *[n for n in USERS if n != "alice"]]}
    alice, bob, carol = u["alice"], u["bob"], u["carol"]

    for c in u.values():
        for p in c.call("GET", "/api/projects/"):
            if p["role"] == "owner" and p["name"] in {PROJECT, *(n for _, n, _ in SIDE_PROJECTS)}:
                c.call("DELETE", f"/api/projects/{p['id']}")

    p = alice.call("POST", "/api/projects/", json={"name": PROJECT, "template": "empty"})
    pid = p["id"]
    for name, role in USERS.items():
        if name != "alice":
            alice.call("POST", f"/api/projects/{pid}/members", json={"username": name, "role": role})

    alice.call("POST", f"/api/projects/{pid}/folders", json={"path": "tracker"})
    ids = {}
    for path, content in FILES.items():
        f = alice.call("POST", f"/api/files/create/{pid}", json={"name": path})
        alice.call("PUT", f"/api/files/{f['id']}", json={"content": content})
        ids[path] = f["id"]
    alice.call("POST", f"/api/files/{ids['main.py']}/snapshots", json={"message": "First working version"})

    t = carol.call("POST", f"/api/comments/{ids['tracker/stats.py']}", json={
        "line_number": 21, "text": "`streak` runs twice per habit here. Compute it once:",
        "suggestion": '    return "\\n".join(f"{h.ljust(width)}  {\'#\' * n} {n}" for h, n in ((h, streak(store, h)) for h in rows))'})
    bob.call("POST", f"/api/comments/{ids['tracker/stats.py']}", json={
        "line_number": 21, "parent_id": t["id"], "text": "Agreed. A tiny helper would read better than the nested `for`, though."})
    t2 = bob.call("POST", f"/api/comments/{ids['tracker/store.py']}", json={
        "line_number": 12, "text": "Lower-casing here means `Read` and `read` are the same habit. Intended, @alice?"})
    alice.call("POST", f"/api/comments/{ids['tracker/store.py']}", json={
        "line_number": 12, "parent_id": t2["id"], "text": "Yes, on purpose. Resolving."})
    alice.call("PATCH", f"/api/comments/{t2['id']}/resolve", json={"resolved": True})
    carol.call("POST", f"/api/comments/{ids['main.py']}", json={
        "line_number": 10, "text": "Nit: `input()` raises `EOFError` when stdin closes. Worth catching so the program exits cleanly."})

    carol.call("POST", f"/api/analysis/{ids['tracker/stats.py']}")

    for who, text in CHAT[:4]:
        u[who].call("POST", f"/api/projects/{pid}/chat", json={"text": text})

    readme = FILES["README.md"] + "\n## Ideas\n\n- export streaks to CSV\n- remind me at 9 pm\n"
    c1 = carol.call("POST", f"/api/projects/{pid}/changes", json={
        "title": "README: list next ideas", "description": "So we stop losing them in chat.",
        "files": [{"path": "README.md", "content": readme}]})
    alice.call("POST", f"/api/projects/{pid}/changes/{c1['id']}/merge", json={"note": "Thanks!"})
    stats = FILES["tracker/stats.py"] + "\n\n" + WEEKLY
    main_py = FILES["main.py"].replace("from tracker.stats import streak, summary", "from tracker.stats import streak, summary, week") \
                              .replace("    print(summary(store))\n", "    print(summary(store))\n    print()\n    print(week(store))\n")
    bob.call("POST", f"/api/projects/{pid}/changes", json={
        "title": "Weekly view of every habit",
        "description": "Adds `week()` and prints it under the summary:\n\n```\nread     #####..\nrun      ##.#...\n```",
        "files": [{"path": "tracker/stats.py", "content": stats}, {"path": "main.py", "content": main_py}]})

    u["alice"].call("POST", f"/api/projects/{pid}/chat", json={"text": CHAT[4][1]})
    carol.call("POST", f"/api/projects/{pid}/reviews", json={"status": "changes_requested", "body": "Handle `EOFError` in `main.py` and we're good."})
    bob.call("POST", f"/api/projects/{pid}/reviews", json={"status": "approved", "body": "Clean split into `tracker/`. Ship it."})
    alice.call("POST", f"/api/projects/{pid}/share-link")

    for owner, name, template in SIDE_PROJECTS:
        sp = u[owner].call("POST", "/api/projects/", json={"name": name, "template": template})
        u[owner].call("POST", f"/api/projects/{sp['id']}/members", json={"username": "alice", "role": "editor"})

    for o in alice.call("GET", "/api/orgs/"):
        if o["name"] == ORG and o["role"] == "owner":
            alice.call("DELETE", f"/api/orgs/{o['id']}")
    org = alice.call("POST", "/api/orgs/", json={"name": ORG, "description": "Runs the shared services"})
    oid = org["id"]
    for name, role in ORG_ROLES.items():
        alice.call("POST", f"/api/orgs/{oid}/members", json={"username": name, "role": role})
    alice.call("PUT", f"/api/orgs/{oid}/avatar", files={"file": ("team.png", gradient_png(), "image/png")})
    alice.call("PUT", f"/api/projects/{pid}/org", json={"org_id": oid})
    posted = []
    for who, text, reply, reactions in ORG_CHAT:
        m = u[who].call("POST", f"/api/orgs/{oid}/messages",
                        json={"text": text, "reply_to_id": posted[reply] if reply is not None else None})
        posted.append(m["id"])
        for by, emoji in reactions:
            u[by].call("POST", f"/api/orgs/{oid}/messages/{m['id']}/reactions", json={"emoji": emoji})

    print(f"Demo ready: project {pid} ({PROJECT}); sign in as alice, bob, carol or dan.")


if __name__ == "__main__":
    main()
