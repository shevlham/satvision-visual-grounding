from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import auth
from app.config import settings
from app.db import get_db
from app.schemas import GoogleLoginIn, SessionOut, UserOut

router = APIRouter(prefix="/api/auth", tags=["akun"])


@router.post("/google", response_model=SessionOut)
def google_login(body: GoogleLoginIn, db: Session = Depends(get_db)):
    """Tukar ID token Google (dari tombol Masuk dengan Google) dengan sesi aplikasi."""
    if not settings.google_enabled:
        raise HTTPException(404, "Login Google tidak diaktifkan di server ini.")
    info = auth.verify_google_credential(body.credential)
    user = auth.upsert_user(db, info)
    return SessionOut(token=auth.make_session(user.id), user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def me(ctx: auth.Ctx = Depends(auth.get_ctx)):
    if ctx.user is None:
        raise HTTPException(404, "Tidak ada akun (mode tanpa login Google).")
    return ctx.user
