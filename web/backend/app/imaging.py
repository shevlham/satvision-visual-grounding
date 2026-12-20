"""Validasi gambar unggahan dan persiapan gambar untuk dikirim ke model."""
from __future__ import annotations

import base64
import io
from dataclasses import dataclass

from PIL import Image as PILImage

from app.config import settings

PILImage.MAX_IMAGE_PIXELS = settings.max_pixels

ALLOWED = {"JPEG": ("jpeg", ".jpg"), "PNG": ("png", ".png")}


class ImageError(ValueError):
    """Berkas bukan gambar JPG/PNG yang valid."""


@dataclass(frozen=True)
class ImageMeta:
    format: str  # "jpeg" | "png"
    ext: str  # ".jpg" | ".png"
    width: int
    height: int


def inspect_image(data: bytes) -> ImageMeta:
    """Pastikan isi berkas benar-benar JPG/PNG (bukan sekadar ekstensi) dan ukurannya wajar."""
    try:
        with PILImage.open(io.BytesIO(data)) as im:
            fmt = im.format or ""
            if fmt not in ALLOWED:
                raise ImageError("Format harus JPG, JPEG, atau PNG.")
            w, h = im.size
            im.verify()
    except ImageError:
        raise
    except PILImage.DecompressionBombError:
        raise ImageError("Resolusi gambar terlalu besar.") from None
    except Exception:
        raise ImageError("Berkas bukan gambar yang valid.") from None
    if w < 16 or h < 16:
        raise ImageError("Gambar terlalu kecil (minimal 16 x 16 piksel).")
    name, ext = ALLOWED[fmt]
    return ImageMeta(format=name, ext=ext, width=w, height=h)


def to_model_png_b64(data: bytes, max_side: int | None = None) -> str:
    """RGB, diperkecil bila perlu, lalu PNG base64. Koordinat 0-1000 tidak berubah oleh pengecilan."""
    max_side = max_side or settings.max_send_side
    with PILImage.open(io.BytesIO(data)) as im:
        im = im.convert("RGB")
        if max(im.size) > max_side:
            im.thumbnail((max_side, max_side), PILImage.Resampling.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode()
