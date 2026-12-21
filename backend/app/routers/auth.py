from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session
from .. import realtime
from ..access import RateLimiter
from ..database import get_db
from ..models import User
from ..schemas import AuthResponse, UserCreate, UserLogin, UserResponse
from ..auth import clear_session_cookie, get_current_user, hash_password, set_session_cookie, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

login_limiter = RateLimiter("login", limit=10)
register_limiter = RateLimiter("register", limit=5)
_DUMMY_HASH = hash_password("timing-equaliser")


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _session(response: Response, user: User) -> AuthResponse:
    set_session_cookie(response, user)
    return AuthResponse(user=UserResponse.model_validate(user))


@router.post("/register", response_model=AuthResponse)
def register(body: UserCreate, request: Request, response: Response, db: Session = Depends(get_db)):
    register_limiter.check(_client_ip(request))
    existing = db.query(User).filter((User.username == body.username) | (User.email == body.email)).first()
    if existing:
        raise HTTPException(status_code=400, detail="Username or email already taken")
    user = User(username=body.username, email=body.email, password_hash=hash_password(body.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    return _session(response, user)


@router.post("/login", response_model=AuthResponse)
def login(body: UserLogin, request: Request, response: Response, db: Session = Depends(get_db)):
    login_limiter.check(f"{_client_ip(request)}:{body.username.lower()}")
    user = db.query(User).filter(User.username == body.username).first()
    if not verify_password(body.password, user.password_hash if user else _DUMMY_HASH) or not user:
        raise HTTPException(status_code=401, detail="Invalid username or password")
    return _session(response, user)


@router.get("/me", response_model=UserResponse)
def me(current_user: User = Depends(get_current_user)):
    return current_user


@router.post("/logout", status_code=204)
def logout(response: Response, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    current_user.token_version = (current_user.token_version or 0) + 1
    db.commit()
    clear_session_cookie(response)
    realtime.emit(realtime.disconnect_user, current_user.id)
