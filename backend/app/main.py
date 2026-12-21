from contextlib import asynccontextmanager

import socketio
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from .collab import collab_app
from .collab import server as collab_server
from .realtime import CORS_ORIGINS, sio
from .routers import analysis, changes, chat, comments, files, notifications, org_chat, orgs, projects, run, sharing, users
from .routers import auth as auth_router

@asynccontextmanager
async def lifespan(_app):
    async with collab_server:
        yield


app = FastAPI(title="CodeCollab API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def check_origin(request: Request, call_next):
    origin = request.headers.get("origin")
    if request.method not in ("GET", "HEAD", "OPTIONS") and origin and origin not in CORS_ORIGINS:
        return JSONResponse({"detail": "Origin not allowed"}, status_code=403)
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    return response

for r in (auth_router, projects, files, comments, analysis, run, chat, notifications, changes, sharing, orgs, org_chat, users):
    app.include_router(r.router)


@app.get("/health")
def health():
    return {"status": "ok"}


_sio_app = socketio.ASGIApp(sio, app)


async def socket_app(scope, receive, send):
    if scope["type"] == "websocket" and scope["path"].startswith("/yjs/"):
        await collab_app(scope, receive, send)
    else:
        await _sio_app(scope, receive, send)
