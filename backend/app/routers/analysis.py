from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from ..access import RateLimiter, require_file
from ..analysis import analyze_code
from ..auth import get_current_user
from ..database import get_db
from ..models import AnalysisResult, User
from ..schemas import AnalysisResultResponse

router = APIRouter(prefix="/api/analysis", tags=["analysis"])
analysis_limiter = RateLimiter("analysis", limit=20)


@router.post("/{file_id}", response_model=list[AnalysisResultResponse])
def run_analysis(file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    f = require_file(db, file_id, user.id, "reviewer")
    analysis_limiter.check(str(user.id))
    db.query(AnalysisResult).filter(AnalysisResult.file_id == file_id).delete()
    rows = [AnalysisResult(file_id=file_id, **i) for i in analyze_code(f.name, f.content)]
    db.add_all(rows)
    db.commit()
    for r in rows:
        db.refresh(r)
    return rows


@router.get("/{file_id}", response_model=list[AnalysisResultResponse])
def get_analysis(file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_file(db, file_id, user.id)
    return (db.query(AnalysisResult).filter(AnalysisResult.file_id == file_id)
            .order_by(AnalysisResult.line_number, AnalysisResult.id).all())
