"""Mengambil beberapa berkas dari arsip zip jarak jauh (Hugging Face) tanpa mengunduh seluruh arsip."""
from __future__ import annotations

import io
import urllib.error
import urllib.request
import logging
import os
import zipfile
from pathlib import Path
from urllib.parse import urljoin, urlparse

log = logging.getLogger("satvision.seed")

HF_ZIP = "https://huggingface.co/datasets/LittleCollections/DIOR-RSVG/resolve/main/JPEGImages.zip"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):  # type: ignore[override]
        return None


_opener = urllib.request.build_opener(_NoRedirect)


def _get(url: str, rng: str, token: str = "") -> tuple[int, dict[str, str], bytes, str]:
    """GET dengan header Range. Redirect diikuti manual; token hanya dikirim ke host awal (bukan ke CDN)."""
    host0 = urlparse(url).netloc
    for _ in range(6):
        req = urllib.request.Request(url, headers={"Range": rng})
        if token and urlparse(url).netloc == host0:
            req.add_header("Authorization", f"Bearer {token}")
        try:
            with _opener.open(req, timeout=60) as r:
                return r.status, {k.lower(): v for k, v in r.headers.items()}, r.read(), url
        except urllib.error.HTTPError as e:
            if e.code in (301, 302, 303, 307, 308) and e.headers.get("Location"):
                url = urljoin(url, e.headers["Location"])
                continue
            raise OSError(f"HTTP {e.code} dari {urlparse(url).netloc}") from None
    raise OSError("Terlalu banyak redirect.")


class RemoteFile(io.RawIOBase):
    """Berkas HTTP yang bisa di-seek lewat header Range, supaya zipfile hanya mengambil entri yang diminta."""

    def __init__(self, url: str, token: str = ""):
        status, headers, _, final = _get(url, "bytes=0-0", token)
        if status not in (200, 206) or "content-range" not in headers:
            raise OSError("Server tidak mendukung permintaan Range.")
        self.url = final  # URL akhir setelah redirect ke CDN (sudah bertanda tangan)
        self.size = int(headers["content-range"].rsplit("/", 1)[1])
        self._pos = 0

    def seekable(self) -> bool:
        return True

    def readable(self) -> bool:
        return True

    def tell(self) -> int:
        return self._pos

    def seek(self, offset: int, whence: int = 0) -> int:
        base = {0: 0, 1: self._pos, 2: self.size}[whence]
        self._pos = max(0, base + offset)
        return self._pos

    def read(self, n: int = -1) -> bytes:
        if self._pos >= self.size:
            return b""
        end = self.size - 1 if n is None or n < 0 else min(self.size - 1, self._pos + n - 1)
        status, _, body, _ = _get(self.url, f"bytes={self._pos}-{end}")
        if status != 206:
            raise OSError(f"Gagal membaca bagian berkas (HTTP {status}).")
        self._pos += len(body)
        return body

    def readinto(self, b) -> int:  # type: ignore[override]
        data = self.read(len(b))
        b[: len(data)] = data
        return len(data)


def download_images(names: list[str], dest: Path, url: str = HF_ZIP) -> None:
    """Ambil `names` dari JPEGImages.zip di Hugging Face ke `dest` (yang sudah ada dilewati)."""
    todo = [n for n in names if not (dest / n).exists()]
    if not todo:
        return
    dest.mkdir(parents=True, exist_ok=True)
    token = os.environ.get("HF_TOKEN", "")
    if token.endswith("xxx"):  # nilai contoh dari .env.example
        token = ""
    log.info("Mengunduh %d gambar dari Hugging Face (hanya entri yang dibutuhkan)…", len(todo))
    rf = RemoteFile(url, token)
    try:
        with zipfile.ZipFile(rf) as z:
            index = {Path(i.filename).name: i for i in z.infolist() if not i.is_dir()}
            for n in todo:
                info = index.get(n)
                if info is None:
                    log.warning("%s tidak ada di arsip", n)
                    continue
                (dest / n).write_bytes(z.read(info))
    finally:
        rf.close()
