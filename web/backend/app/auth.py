"""Akses: login Google (sesi bertanda tangan) atau, bila tidak dikonfigurasi, token statis lama / terbuka."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import secrets
import time
from datetime import datetime
from dataclasses import dataclass

import httpx
from fastapi import Depends, Header, HTTPException
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.models import Image, User

log = logging.getLogger("satvision.auth")

GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}
TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"

# Kalau SESSION_SECRET tidak diisi, pakai kunci acak per proses (login hilang saat restart).
_secret = (settings.session_secret or "").encode() or secrets.token_bytes(32)
if settings.google_enabled and not settings.session_secret:
    log.warning("SESSION_SECRET kosong: sesi login akan hangus setiap server restart.")


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def make_session(user_id: int, now: float | None = None) -> str:
    exp = int((now if now is not None else time.time()) + settings.session_days * 86400)
    payload = _b64(json.dumps({"uid": user_id, "exp": exp}, separators=(",", ":")).encode())
    sig = _b64(hmac.new(_secret, payload.encode(), hashlib.sha256).digest())
    return f"{payload}.{sig}"


def read_session(token: str, now: float | None = None) -> int | None:
    try:
        payload, sig = token.split(".", 1)
        good = _b64(hmac.new(_secret, payload.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, good):
            return None
        data = json.loads(_unb64(payload))
        if int(data["exp"]) < (now if now is not None else time.time()):
            return None
        return int(data["uid"])
    except (ValueError, KeyError, TypeError):
        return None


def email_allowed(email: str) -> bool:
    if not settings.allowed_emails:
        return True
    e = email.lower()
    return any(e == a or (a.startswith("@") and e.endswith(a)) for a in settings.allowed_emails)


def verify_google_credential(credential: str) -> dict:
    """Periksa ID token Google lewat endpoint tokeninfo (Google yang memeriksa tanda tangan dan masa berlaku)."""
    try:
        r = httpx.get(TOKENINFO_URL, params={"id_token": credential}, timeout=8.0)
    except httpx.HTTPError:
        raise HTTPException(502, "Tidak bisa menghubungi Google untuk memeriksa login.") from None
    if r.status_code != 200:
        raise HTTPException(401, "Login Google tidak valid atau sudah kedaluwarsa.")
    info = r.json()
    if info.get("aud") != settings.google_client_id:
        raise HTTPException(401, "Login Google ini bukan untuk aplikasi ini.")
    if info.get("iss") not in GOOGLE_ISSUERS:
        raise HTTPException(401, "Penerbit token tidak dikenal.")
    if str(info.get("email_verified")).lower() != "true" or not info.get("email"):
        raise HTTPException(401, "Email Google belum terverifikasi.")
    try:
        if int(info.get("exp", 0)) < time.time():
            raise HTTPException(401, "Login Google sudah kedaluwarsa.")
    except ValueError:
        raise HTTPException(401, "Login Google tidak valid.") from None
    if not email_allowed(info["email"]):
        raise HTTPException(403, "Akun ini tidak diizinkan masuk.")
    return info


def upsert_user(db: Session, info: dict) -> User:
    user = db.query(User).filter(User.google_sub == info["sub"]).one_or_none()
    if user is None:
        user = User(google_sub=info["sub"], email=info["email"])
        db.add(user)
    user.email = info["email"]
    user.name = info.get("name") or None
    user.picture = info.get("picture") or None
    user.last_login = datetime.utcnow()
    db.commit()
    db.refresh(user)
    return user


@dataclass
class Ctx:
    """Siapa yang meminta. scoped=True berarti data dibatasi per akun (mode Google)."""

    user: User | None
    scoped: bool

    def can_read(self, img: Image) -> bool:
        if not self.scoped:
            return True
        if self.user is not None and img.owner_id == self.user.id:
            return True
        return img.owner_id is None and (img.description or "").startswith("[seed]")

    def can_write(self, img: Image) -> bool:
        if not self.scoped:
            return True
        return self.user is not None and img.owner_id == self.user.id

    def image_filter(self):
        """Kondisi SQL: gambar yang boleh dilihat. None = tanpa batasan."""
        if not self.scoped:
            return None
        seed = and_(Image.owner_id.is_(None), Image.description.like("[seed]%"))
        if self.user is None:
            return seed
        return or_(Image.owner_id == self.user.id, seed)


def get_ctx(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> Ctx:
    token = (authorization or "").removeprefix("Bearer ").strip()
    if settings.google_enabled:
        uid = read_session(token) if token else None
        user = db.get(User, uid) if uid else None
        if user is None:
            raise HTTPException(401, "Silakan masuk dengan Google.")
        return Ctx(user=user, scoped=True)
    if settings.api_tokens and not any(hmac.compare_digest(token, t) for t in settings.api_tokens):
        raise HTTPException(401, "Token tidak valid.")
    return Ctx(user=None, scoped=False)


# Tetap disediakan agar kode/tes lama yang mengimpor require_token tidak rusak.
def require_token(ctx: Ctx = Depends(get_ctx)) -> None:
    return None
