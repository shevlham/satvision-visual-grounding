"""Pemeriksaan status server untuk indikator koneksi di UI."""
from __future__ import annotations

import json
import time
import urllib.error
import urllib.request

from app.config import settings

_CACHE: dict = {"t": 0.0, "v": None}
TTL = 5.0  # detik; UI polling tiap ~15 dtk, jangan membebani vLLM


def check_model(base_url: str | None = None, api_key: str | None = None, want: str | None = None, timeout: float = 2.0) -> dict:
    """Tanya vLLM (GET /models). state: up | no_adapter | down."""
    base = (base_url or settings.vllm_base_url).rstrip("/")
    want = settings.request_model if want is None else want
    req = urllib.request.Request(base + "/models", headers={"Authorization": f"Bearer {api_key or settings.vllm_api_key}"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:  # noqa: S310 - URL dari konfigurasi server
            data = json.load(r)
    except (urllib.error.URLError, OSError, ValueError, TimeoutError):
        return {"state": "down", "name": want}
    ids = [m.get("id") for m in data.get("data", []) if isinstance(m, dict)]
    if want and ids and want not in ids:
        return {"state": "no_adapter", "name": want, "available": ids[:5]}
    return {"state": "up", "name": want}


def check_database() -> str:
    from sqlalchemy import text

    from app.db import engine

    try:
        with engine.connect() as c:
            c.execute(text("SELECT 1"))
        return "up"
    except Exception:  # noqa: BLE001
        return "down"


def status() -> dict:
    now = time.monotonic()
    if _CACHE["v"] is not None and now - _CACHE["t"] < TTL:
        return _CACHE["v"]
    v = {"status": "ok", "database": check_database(), "model": check_model()}
    _CACHE.update(t=now, v=v)
    return v
