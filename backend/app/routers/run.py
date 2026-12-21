from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..access import RateLimiter, require_file, require_project
from ..auth import get_current_user
from ..realtime import emit
from ..database import get_db
from ..models import File, User
from ..schemas import TerminalStart, TerminalState
from ..terminal import manager

router = APIRouter(prefix="/api/projects", tags=["run"])

LANGUAGES = {"py": "python", "js": "javascript", "mjs": "javascript", "cjs": "javascript", "ts": "typescript",
             "mts": "typescript", "java": "java", "c": "c", "cpp": "cpp", "cc": "cpp", "cxx": "cpp", "go": "go"}
MAX_RUN_BYTES = 6 * 1024 * 1024

run_limiter = RateLimiter("run", limit=10)


@router.get("/{project_id}/terminal", response_model=TerminalState)
def terminal_state(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id)
    return manager.get(project_id).state()


@router.post("/{project_id}/terminal", response_model=TerminalState)
def terminal_start(project_id: int, body: TerminalStart, db: Session = Depends(get_db),
                         user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "editor")
    f = require_file(db, body.file_id, user.id, "editor")
    if f.project_id != project_id:
        raise HTTPException(status_code=404, detail="File not found")
    ext = f.name.rsplit(".", 1)[-1].lower() if "." in f.name else ""
    if ext not in LANGUAGES:
        raise HTTPException(status_code=400,
                            detail="Only Python, JavaScript, TypeScript, Java, C, C++ and Go files can be run")
    if manager.is_running(project_id):
        raise HTTPException(status_code=409, detail="A program is already running in this project's terminal")
    run_limiter.check(str(user.id))
    files = [{"path": n, "content": c} for n, c in db.query(File.name, File.content).filter(File.project_id == project_id)]
    if sum(len(x["content"]) for x in files) > MAX_RUN_BYTES:
        raise HTTPException(status_code=400, detail="The project is too large to run (6 MB of files at most)")
    return emit(manager.start, project_id, {"id": user.id, "username": user.username}, LANGUAGES[ext], f.name,
                               files, body.cols, body.rows)


@router.post("/{project_id}/terminal/stop", response_model=TerminalState)
def terminal_stop(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_project(db, project_id, user.id, "editor")
    emit(manager.stop, project_id)
    return manager.get(project_id).state()
