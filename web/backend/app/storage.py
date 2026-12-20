"""Penyimpanan berkas gambar: Cloudinary (utama) atau disk lokal (hanya untuk uji coba tanpa akun)."""
from __future__ import annotations

import base64
import logging
import re
import uuid
from dataclasses import dataclass
from pathlib import Path

from app.config import settings
from app.models import Image

log = logging.getLogger("satvision.storage")

LOCAL_NAME = re.compile(r"^[a-f0-9]{32}\.(jpg|png)$")


class StorageError(Exception):
    """Gagal menyimpan atau mengambil berkas."""


@dataclass(frozen=True)
class Stored:
    storage: str
    public_id: str
    url: str


def _local_dir() -> Path:
    d = Path(settings.local_upload_dir)
    d.mkdir(parents=True, exist_ok=True)
    return d


def local_path(name: str) -> Path | None:
    """Path berkas lokal untuk nama yang valid, atau None (mencegah path traversal)."""
    if not LOCAL_NAME.match(name):
        return None
    p = _local_dir() / name
    return p if p.is_file() else None


def save(data: bytes, ext: str) -> Stored:
    if settings.cloudinary_enabled:
        try:
            import cloudinary.uploader  # membaca CLOUDINARY_URL dari environment

            mime = "image/png" if ext == ".png" else "image/jpeg"
            res = cloudinary.uploader.upload(
                f"data:{mime};base64,{base64.b64encode(data).decode()}",
                folder=settings.cloudinary_folder,
                resource_type="image",
            )
        except Exception as e:
            log.exception("upload ke Cloudinary gagal")
            raise StorageError("Gagal mengunggah ke Cloudinary. Periksa CLOUDINARY_URL.") from e
        return Stored("cloudinary", res["public_id"], res["secure_url"])

    name = uuid.uuid4().hex + ext
    try:
        (_local_dir() / name).write_bytes(data)
    except OSError as e:
        raise StorageError("Gagal menyimpan berkas ke disk.") from e
    return Stored("local", name, f"/api/files/{name}")


def read(image: Image) -> bytes:
    if image.storage == "cloudinary":
        try:
            import httpx

            r = httpx.get(image.url, timeout=30, follow_redirects=True)
            r.raise_for_status()
            return r.content
        except Exception as e:
            raise StorageError("Gagal mengambil gambar dari Cloudinary.") from e
    p = local_path(image.public_id)
    if p is None:
        raise StorageError("Berkas gambar tidak ditemukan di disk.")
    return p.read_bytes()


def delete(image: Image) -> None:
    """Hapus berkasnya. Kegagalan hanya dicatat, supaya data di database tetap bisa dihapus."""
    try:
        if image.storage == "cloudinary":
            import cloudinary.uploader

            cloudinary.uploader.destroy(image.public_id, resource_type="image", invalidate=True)
        else:
            p = local_path(image.public_id)
            if p:
                p.unlink()
    except Exception:
        log.exception("gagal menghapus berkas %s", image.public_id)
