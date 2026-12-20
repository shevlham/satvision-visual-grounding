from __future__ import annotations

import logging
import time
from collections.abc import Iterator

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import settings

log = logging.getLogger("satvision.db")

_connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
engine = create_engine(settings.database_url, pool_pre_ping=True, pool_recycle=1800, connect_args=_connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db(retries: int = 30, delay: float = 2.0) -> None:
    """Buat tabel. MySQL butuh beberapa detik sebelum siap, jadi coba beberapa kali."""
    from app import models  # noqa: F401  (daftarkan tabel ke Base.metadata)

    for attempt in range(1, retries + 1):
        try:
            Base.metadata.create_all(engine)
            _migrate()
            return
        except OperationalError as e:
            if attempt == retries:
                raise
            log.warning("database belum siap (%s/%s): %s", attempt, retries, e.__class__.__name__)
            time.sleep(delay)


def _migrate() -> None:
    """Tambahkan kolom baru pada database lama (create_all tidak mengubah tabel yang sudah ada)."""
    insp = inspect(engine)
    cols = {c["name"] for c in insp.get_columns("images")}
    if "owner_id" not in cols:
        log.info("migrasi: menambah kolom images.owner_id")
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE images ADD COLUMN owner_id INTEGER NULL"))
            conn.execute(text("CREATE INDEX ix_images_owner_id ON images (owner_id)"))
