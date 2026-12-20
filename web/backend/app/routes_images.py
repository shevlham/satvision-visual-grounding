from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import geo, storage
from app.auth import Ctx, get_ctx
from app.config import settings
from app.db import get_db
from app.imaging import ImageError, inspect_image
from app.models import Image, Prediction
from app.schemas import Bounds, ImageList, ImageOut, ImagePatch, clean_text

router = APIRouter(prefix="/api", tags=["gambar"], dependencies=[Depends(get_ctx)])


def to_out(img: Image, count: int, ctx: Ctx | None = None) -> ImageOut:
    b = geo.bounds_of(img)
    return ImageOut(
        id=img.id,
        title=img.title,
        description=img.description,
        url=img.url,
        width=img.width,
        height=img.height,
        size_bytes=img.size_bytes,
        format=img.format,
        bounds=Bounds(west=b[0], south=b[1], east=b[2], north=b[3]) if b else None,
        prediction_count=count,
        read_only=bool(ctx and not ctx.can_write(img)),
        created_at=img.created_at,
        updated_at=img.updated_at,
    )


READ_ONLY_MSG = "Gambar contoh bersifat baca-saja. Unggah gambarmu sendiri atau pilih lokasi di Peta."


def get_image_or_404(db: Session, image_id: int, ctx: Ctx | None = None, write: bool = False) -> Image:
    """Ambil gambar. Gambar milik orang lain dianggap tidak ada (404); data contoh tidak boleh diubah (403)."""
    img = db.get(Image, image_id)
    if img is None or (ctx is not None and not ctx.can_read(img)):
        raise HTTPException(404, "Gambar tidak ditemukan.")
    if write and ctx is not None and not ctx.can_write(img):
        raise HTTPException(403, READ_ONLY_MSG)
    return img


def _count(db: Session, image_id: int) -> int:
    return db.scalar(select(func.count(Prediction.id)).where(Prediction.image_id == image_id)) or 0


def _bounds_from_form(west, south, east, north) -> Bounds | None:
    vals = (west, south, east, north)
    if all(v is None for v in vals):
        return None
    if any(v is None for v in vals):
        raise HTTPException(422, "Isi keempat batas koordinat (west, south, east, north) atau kosongkan semuanya.")
    try:
        return Bounds(west=west, south=south, east=east, north=north)
    except ValidationError as e:
        raise HTTPException(422, "; ".join(err["msg"] for err in e.errors())) from None


def store_image(
    db: Session,
    data: bytes,
    *,
    filename: str | None,
    title: str,
    description: str | None,
    bounds: Bounds | None,
    owner_id: int | None,
) -> Image:
    """Validasi gambar, simpan berkasnya, lalu catat metadatanya."""
    limit = settings.max_upload_mb * 1024 * 1024
    if len(data) > limit:
        raise HTTPException(413, f"Ukuran berkas maksimal {settings.max_upload_mb} MB.")
    try:
        meta = inspect_image(data)
    except ImageError as e:
        raise HTTPException(415, str(e)) from None

    name = clean_text(title) or Path(filename or "").stem.strip() or "Tanpa judul"
    if len(name) > 200:
        raise HTTPException(422, "Judul maksimal 200 karakter.")

    try:
        stored = storage.save(data, meta.ext)
    except storage.StorageError as e:
        raise HTTPException(502, str(e)) from None

    img = Image(
        title=name,
        description=(description or "").strip() or None,
        storage=stored.storage,
        public_id=stored.public_id,
        url=stored.url,
        width=meta.width,
        height=meta.height,
        size_bytes=len(data),
        format=meta.format,
        owner_id=owner_id,
        west=bounds.west if bounds else None,
        south=bounds.south if bounds else None,
        east=bounds.east if bounds else None,
        north=bounds.north if bounds else None,
    )
    try:
        db.add(img)
        db.commit()
        db.refresh(img)
    except Exception:
        db.rollback()
        storage.delete(img)  # jangan tinggalkan berkas yatim
        raise
    return img


@router.post("/images", response_model=ImageOut, status_code=201)
def create_image(
    file: UploadFile = File(...),
    title: str = Form(""),
    description: str | None = Form(None),
    west: float | None = Form(None),
    south: float | None = Form(None),
    east: float | None = Form(None),
    north: float | None = Form(None),
    db: Session = Depends(get_db),
    ctx: Ctx = Depends(get_ctx),
):
    limit = settings.max_upload_mb * 1024 * 1024
    data = file.file.read(limit + 1)
    img = store_image(
        db,
        data,
        filename=file.filename,
        title=title,
        description=description,
        bounds=_bounds_from_form(west, south, east, north),
        owner_id=ctx.user.id if ctx.user else None,
    )
    return to_out(img, 0, ctx)


@router.get("/images", response_model=ImageList)
def list_images(
    q: str = Query("", max_length=200),
    limit: int = Query(100, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    ctx: Ctx = Depends(get_ctx),
):
    conds = []
    if ctx.scoped:  # riwayat = gambar milik akun ini saja (data contoh ada di halaman Dataset)
        conds.append(Image.owner_id == ctx.user.id)
    if q.strip():
        conds.append(Image.title.ilike(f"%{q.strip()}%"))
    count_stmt = select(func.count(Image.id))
    list_stmt = select(Image, func.count(Prediction.id)).outerjoin(Prediction, Prediction.image_id == Image.id)
    for c in conds:
        count_stmt = count_stmt.where(c)
        list_stmt = list_stmt.where(c)
    total = db.scalar(count_stmt) or 0
    rows = db.execute(
        list_stmt.group_by(Image.id).order_by(Image.created_at.desc(), Image.id.desc()).limit(limit).offset(offset)
    ).all()
    return ImageList(items=[to_out(img, n, ctx) for img, n in rows], total=total)


@router.get("/images/{image_id}", response_model=ImageOut)
def read_image(image_id: int, db: Session = Depends(get_db), ctx: Ctx = Depends(get_ctx)):
    img = get_image_or_404(db, image_id, ctx)
    return to_out(img, _count(db, image_id), ctx)


@router.patch("/images/{image_id}", response_model=ImageOut)
def update_image(image_id: int, body: ImagePatch, db: Session = Depends(get_db), ctx: Ctx = Depends(get_ctx)):
    img = get_image_or_404(db, image_id, ctx, write=True)
    sent = body.model_fields_set
    if "title" in sent and body.title is not None:
        img.title = body.title
    if "description" in sent:
        img.description = (body.description or "").strip() or None
    if "bounds" in sent:
        b = body.bounds
        img.west, img.south, img.east, img.north = (b.west, b.south, b.east, b.north) if b else (None,) * 4
    db.commit()
    db.refresh(img)
    return to_out(img, _count(db, image_id), ctx)


@router.delete("/images/{image_id}", status_code=204)
def delete_image(image_id: int, db: Session = Depends(get_db), ctx: Ctx = Depends(get_ctx)):
    img = get_image_or_404(db, image_id, ctx, write=True)
    db.delete(img)  # prediksinya ikut terhapus (ON DELETE CASCADE)
    db.commit()
    storage.delete(img)
    return Response(status_code=204)


@router.get("/images/{image_id}/export")
def export_image(
    image_id: int,
    fmt: Literal["geojson", "json", "csv"] = Query("geojson", alias="format"),
    db: Session = Depends(get_db),
    ctx: Ctx = Depends(get_ctx),
):
    img = get_image_or_404(db, image_id, ctx)
    preds = list(img.predictions)
    slug = re.sub(r"[^A-Za-z0-9_-]+", "-", img.title).strip("-")[:60] or f"gambar-{img.id}"

    if fmt == "geojson":
        try:
            body, media, ext = json.dumps(geo.to_geojson(img, preds), ensure_ascii=False), "application/geo+json", "geojson"
        except ValueError:
            raise HTTPException(409, "Isi batas koordinat gambar dulu untuk mengekspor GeoJSON.") from None
    elif fmt == "json":
        body, media, ext = json.dumps(geo.to_pixel_json(img, preds), ensure_ascii=False), "application/json", "json"
    else:
        body, media, ext = geo.to_csv(img, preds), "text/csv", "csv"

    return Response(
        content=body.encode("utf-8"),
        media_type=media,
        headers={"Content-Disposition": f'attachment; filename="{slug}.{ext}"'},
    )
