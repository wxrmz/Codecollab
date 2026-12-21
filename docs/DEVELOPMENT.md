# CodeCollab: developer guide

Setup, every feature in detail, project layout and the full API. The overview with screenshots is in the [README](../README.md).

## Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS, Motion, sonner |
| Editor | Monaco Editor, live co-editing over Yjs (`yjs`, `y-websocket`) |
| Backend | FastAPI (Python 3.13), SQLAlchemy 2, Alembic migrations |
| Real-time | Yjs websocket at `/yjs` (document sync), Socket.IO (presence, follow, comments, chats, typing, notifications, activity, shared terminal) |
| Database | PostgreSQL 16; Redis 7 for rate-limit counters |
| Code execution | Separate `runner` container with no network |
| Auth | JWT in an httpOnly cookie + bcrypt, rate-limited login and registration, nonce-based script CSP |
| Infra | Docker Compose, GitHub Actions CI |

---

## Running locally

1. Create `.env` from the example and fill in the secrets:

   ```bash
   cp .env.example .env
   python3 -c "import secrets; print(secrets.token_urlsafe(48))"   # run twice: SECRET_KEY and RUNNER_TOKEN
   ```

   `SECRET_KEY` and `RUNNER_TOKEN` are required: `docker compose` refuses to start without them, and the backend refuses a `SECRET_KEY` shorter than 32 characters. Also change `POSTGRES_PASSWORD`.

2. Start everything:

   ```bash
   docker compose up --build
   ```

   - Frontend: http://localhost:3000
   - Backend API: http://localhost:8000, docs at http://localhost:8000/docs

   Ports are bound to `127.0.0.1` only. The schema is created by `alembic upgrade head` when the backend starts.

3. **Behind a reverse proxy** (nginx, Caddy, a load balancer) set `FORWARDED_ALLOW_IPS` to the proxy's address, so the API trusts its `X-Forwarded-For` and rate limits count real client IPs instead of the proxy's. Never `*` while the API port is reachable directly.

**Upgrading from the old version:** the schema changed (members, roles, reviews, snapshots, comment threads). Start with an empty database:

```bash
docker compose down -v
```

### Demo data

`backend/app/seed_demo.py` fills a running instance through its own API: users alice (owner), bob (editor), carol (reviewer) and dan (viewer), the project `habit-tracker` with comments, chat, change proposals and a share link, two projects shared with alice, and the organization "Platform team" (bob admin, carol moderator, dan member) with an avatar and a conversation with replies and reactions. Running it again replaces the demo projects and organization.

```bash
export DEMO_PASSWORD="$(python3 -c 'import secrets; print(secrets.token_urlsafe(12))')"
docker compose exec -e DEMO_PASSWORD backend python -m app.seed_demo
```

### Development without Docker

```bash
# backend
cd backend && python -m venv .venv && .venv/bin/pip install -r requirements.txt -r requirements-dev.txt
.venv/bin/python -m pytest -q

# frontend
cd frontend && npm ci && npx tsc --noEmit && npm run build
```

CI (`.github/workflows/ci.yml`) runs the backend tests, builds the runner image, and type-checks, builds and audits the frontend.

---

## Features

### Projects and access
- A project has members with roles: **viewer** (reads code and comments) < **reviewer** (+ comments, reviews, analysis) < **editor** (+ edits files, runs code) < **owner** (+ manages members, deletes the project).
- The owner adds people by username, changes roles and removes members; anyone else can leave.
- Someone outside a project gets `404` for everything in it; an insufficient role gets `403`.
- The dashboard splits "Your projects" and "Shared with you", and shows your role and each reviewer's latest verdict.
- New projects start empty or from a runnable multi-file template: Python, Node.js, TypeScript, Java, C++, Go.
- The owner can turn on a **read-only link** (`/s/<token>`): anyone with it reads the files without an account, never comments, chat or members. The link can be replaced or turned off.

### Organizations
- A team space: its projects are open to every member (the project's own roles still apply on top). Projects move in and out of an organization from the project card menu.
- Fixed roles **member** < **moderator** (mutes, deletes lower-ranked people's messages) < **admin** (adds, removes and bans people, changes roles, edits the organization and its avatar) < **owner** (deletes it, transfers ownership). You only act on people ranked below you and assign only roles below your own.
- Mute for a set time, ban (removes and blocks re-adding), unban; every such action lands in the **History** tab (audit log).
- **Organization chat**: replies, edit and delete (deleted messages leave a placeholder), reactions, `@mentions` with a notification, a typing indicator, older messages loaded on scroll. Muted members can read but not post, edit or react. Kicking or banning someone drops their live connection to the room at once.
- Dashboard: organization cards, a filter (All · Personal · each organization), pinning and drag-to-reorder.

### Profile
- Avatar (PNG, JPEG, WebP or GIF, checked by content, up to 2 MB), a short bio, counts of projects, merged changes, reviews, comments and messages, and a year of activity drawn in ASCII glyphs with current and longest streaks.

### Working together
- Avatars in the header show who is in the project; click one to **follow** that person: you see their file and scroll position until you press Esc or Stop.
- **Project chat** with Markdown and `@mentions`, live for everyone in the project.
- **Notification center** (the bell): mentions, replies, chat mentions, reviews, new members and change proposals; kept on the server, with unread counts and links straight to the line, change or chat.
- **Activity feed**: file uploads and imports, edits to the tree, snapshots, comments, reviews, members, merges, links, GitHub pushes.

### Editor
- Live co-editing: every open file is a Yjs document, with remote cursors and names. Viewers and reviewers get a read-only connection that the server enforces too.
- Tabs with their own undo history, `Ctrl+P` quick open, `Ctrl+Shift+F` project-wide search.
- Autosave 1.5 s after the last change, `Ctrl+S` to save now, `F5` to run.
- Upload single files or a `.zip` (paths checked, size and count limited), or import a public GitHub repository (`owner/repo` or its URL, optionally `/tree/<branch>`; up to 10 MB).
- Empty folders are stored on the server, so collaborators see them too.
- Snapshots: save a version with a note, compare it with the current file in a diff view, restore it.

### Review
- Line comments with replies, edit and delete, resolve and reopen. Comments are Markdown (no raw HTML, no images); `@username` notifies that project member live.
- A comment can carry a **suggested change**; an editor applies it in one click, which also resolves the thread.
- Static analysis: `ruff` for Python, ESLint (recommended rules, run inside the runner container) for JavaScript, own checks for Java (long functions, complexity, nesting). Results appear as squiggles in the editor and in the Issues tab, and run again after each save.
- Project review: Approve, Request changes or Comment, with a history of reviews.
- **Change proposals**: a reviewer or editor bundles edits to several files (add, modify, delete) with a title and description. The team reads the side-by-side diff per file; an editor merges it in one step (open editors update live) or anyone with the right closes it with a note. A file changed in the project after the proposal is flagged as a conflict and blocks the merge.

### Code execution
- Python, JavaScript, TypeScript (Node 22 type stripping), Java, C, C++ and Go. **The whole project** is sent, so imports between files work; the open file is the entry point.
- A **shared interactive terminal** per project (xterm.js over a pty): everyone sees the same output live, editors type into the running program (`input()`, `Scanner`, `Ctrl+C`) and stop it. Reopening the panel restores the last 64 KB.
- Runs in the `runner` container: no network, read-only filesystem, no capabilities, non-root, memory/CPU/process limits; 10 s CPU per run (60 s to compile), 5 min per session, 1 MB output, 8 MB of files written.
- Installing packages (`pip install`, `npm install`, `go get`) is not possible by design: the runner has no network. Projects use the standard library.
- The backend talks to the runner with a shared `RUNNER_TOKEN`; runs are rate-limited per user.

### Scaling and state
- Rate-limit counters live in Redis (`REDIS_URL`), so they are shared by every API process and survive restarts. Without Redis, or while it is down, each process counts in memory: limits stay on, they are just per process.
- Route handlers are plain `def`: FastAPI runs their (synchronous) database work in a thread pool, so queries never stall Socket.IO or the Yjs server on the event loop. A test fails if an `async def` route appears.
- Live Yjs documents, Socket.IO sessions and terminal state live in the backend process, so run the backend as **one worker**. Several workers would need sticky routing per file and a shared Yjs backend.

### Export
- Download the project as a `.zip` (with empty folders).
- **Push to GitHub**: one commit on top of a branch through the Git Data API, with a fine-grained token that is used for that request only and never stored or logged. Files are added or updated; files that exist only on GitHub stay.

---

## Project structure

```
CodeCollab/
├── backend/
│   ├── app/
│   │   ├── main.py        # FastAPI app; routes websockets to Yjs (/yjs) or Socket.IO
│   │   ├── access.py      # role checks (require_project / require_file), RateLimiter (Redis or in-process)
│   │   ├── collab.py      # Yjs rooms: auth, read-only peers, load/persist file content
│   │   ├── realtime.py    # Socket.IO: presence, follow viewports, terminal input, broadcasts
│   │   ├── models.py, schemas.py, auth.py, database.py
│   │   ├── routers/       # auth, users (profile, avatars), projects, files, comments, analysis, run (terminal),
│   │   │                  # chat, changes, sharing, notifications, orgs, org_chat
│   │   ├── analysis/      # ruff, ESLint via the runner, Java analyzer
│   │   └── seed_demo.py   # demo users, projects and an organization through the API
│   ├── alembic/           # migrations
│   └── tests/             # pytest: API, roles, organizations, chat, rate limits, Yjs
├── runner/                # sandboxed code execution service
├── frontend/src/
│   ├── app/               # landing/dashboard, login, register, profile, orgs/[id], projects/[id], s/[token] (public page)
│   ├── components/        # CodeEditor, FileList, SharedTerminal, CommentPanel, ChatPanel, ChangesPanel,
│   │                      # ActivityPanel, AnalysisPanel, ReviewPanel, SnapshotsPanel, ShareDialog,
│   │                      # ExportMenu, NotificationBell, QuickOpen, SearchPanel, OrgChat, OrgMembers,
│   │                      # ProjectBoard, ProjectCard, ActivityMap, AvatarUpload, ui/
│   ├── lib/               # api (axios), collab (Yjs ↔ Monaco binding), format, monacoTheme
│   ├── hooks/useSocket.ts
│   ├── context/AuthContext.tsx
│   └── proxy.ts           # per-request nonce and the Content-Security-Policy header
└── docker-compose.yml     # db, redis, backend, runner, frontend
```

---

## API

Register and login set an httpOnly session cookie (`cc_session`, SameSite=Lax, 7 days); the browser sends it with every request and WebSocket handshake, and scripts never see the token. API clients may send the same token as `Authorization: Bearer <token>`. Logout revokes every token issued to the user so far and closes their open Socket.IO and collab connections. State-changing requests from an Origin outside `CORS_ORIGINS` are refused. The frontend and the API must be on the same site (e.g. `localhost:3000` and `localhost:8000`, or `app.example.com` and `api.example.com`).

| Method | Path | Min. role |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | — |
| GET | `/api/auth/me`; POST `/api/auth/logout` | — |
| GET, POST | `/api/projects/` | — |
| GET | `/api/projects/{id}` | viewer |
| PATCH, DELETE | `/api/projects/{id}` | owner |
| GET | `/api/projects/{id}/members` | viewer |
| POST | `/api/projects/{id}/members` | owner |
| PATCH | `/api/projects/{id}/members/{user_id}` | owner |
| DELETE | `/api/projects/{id}/members/{user_id}` | owner, or yourself to leave |
| GET | `/api/projects/{id}/reviews` | viewer |
| POST | `/api/projects/{id}/reviews` | reviewer |
| GET | `/api/projects/{id}/search?q=` | viewer |
| GET | `/api/files/project/{project_id}`, `/api/files/{id}` | viewer |
| POST | `/api/files/create/{project_id}`, `/api/files/upload/{project_id}`, `/api/files/upload-zip/{project_id}`, `/api/files/import-github/{project_id}` | editor |
| GET | `/api/projects/{id}/folders` | viewer |
| POST, DELETE | `/api/projects/{id}/folders` (DELETE takes `?path=`) | editor |
| PUT, DELETE | `/api/files/{id}` | editor |
| PATCH | `/api/files/{id}/rename` | editor |
| GET | `/api/files/{id}/snapshots`, `/api/snapshots/{id}` | viewer |
| POST | `/api/files/{id}/snapshots` | editor |
| GET | `/api/comments/{file_id}` | viewer |
| POST | `/api/comments/{file_id}` | reviewer |
| PATCH | `/api/comments/{id}` | author |
| PATCH | `/api/comments/{id}/resolve` | reviewer |
| DELETE | `/api/comments/{id}` | author or owner |
| GET | `/api/analysis/{file_id}` | viewer |
| POST | `/api/analysis/{file_id}` | reviewer |
| GET | `/api/projects/{id}/terminal` (state and last output) | viewer |
| POST | `/api/projects/{id}/terminal` (`{file_id, cols, rows}`), `/api/projects/{id}/terminal/stop` | editor |
| GET | `/api/projects/{id}/chat?before_id=`, `/api/projects/{id}/activity?before_id=` | viewer |
| POST | `/api/projects/{id}/chat` | viewer |
| GET | `/api/projects/{id}/changes`, `/api/projects/{id}/changes/{cid}` | viewer |
| POST | `/api/projects/{id}/changes` | reviewer |
| POST | `/api/projects/{id}/changes/{cid}/merge` | editor |
| POST | `/api/projects/{id}/changes/{cid}/close` | author or editor |
| GET | `/api/projects/{id}/export` (zip) | viewer |
| GET, POST, DELETE | `/api/projects/{id}/share-link` | owner |
| GET | `/api/public/{token}`, `/api/public/{token}/files/{id}` | — (rate-limited by IP) |
| POST | `/api/projects/{id}/github-push` | editor |
| GET | `/api/notifications?limit=`; POST `/api/notifications/read` (`{ids}` or `{all: true}`) | — |
| WS | `/yjs/file-{id}` (session cookie + allowed Origin) | viewer (read-only below editor) |
| PATCH | `/api/users/me` (bio); GET `/api/users/me/profile` | — |
| PUT, DELETE | `/api/users/me/avatar`; GET `/api/users/{id}/avatar` | — |
| PUT | `/api/projects/order`, `/api/projects/{id}/pin` | — / member |
| PUT | `/api/projects/{id}/org` (`{org_id}` or `null`) | owner |
| GET, POST | `/api/orgs/` | — |
| GET | `/api/orgs/{id}`, `/api/orgs/{id}/events` | org member |
| PATCH | `/api/orgs/{id}`; PUT, DELETE `/api/orgs/{id}/avatar` | org admin |
| DELETE | `/api/orgs/{id}`; POST `/api/orgs/{id}/transfer` | org owner |
| POST, PATCH | `/api/orgs/{id}/members`, `/api/orgs/{id}/members/{user_id}` | org admin |
| PUT | `/api/orgs/{id}/members/{user_id}/mute` | org moderator |
| DELETE | `/api/orgs/{id}/members/{user_id}` | org admin, or yourself to leave |
| GET, POST, DELETE | `/api/orgs/{id}/bans`, `/api/orgs/{id}/bans/{user_id}` | org admin |
| GET, POST | `/api/orgs/{id}/messages?before_id=` | org member (posting: not muted) |
| PATCH | `/api/orgs/{id}/messages/{mid}` | author |
| DELETE | `/api/orgs/{id}/messages/{mid}` | author, or moderator over a lower rank |
| POST | `/api/orgs/{id}/messages/{mid}/reactions` | org member, not muted |
