from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app import storage
from app.auth import Ctx, get_ctx
from app.config import settings
from app.db import get_db
from app.routes_images import store_image, to_out
from app.routes_predictions import run_prediction
from app.schemas import Bounds, MapDetectOut, PredictIn, PredictionOut, clean_text

router = APIRouter(prefix="/api/map", tags=["peta"], dependencies=[Depends(get_ctx)])


@router.post("/detect", response_model=MapDetectOut, status_code=201)
def detect_from_map(
    file: UploadFile = File(...),
    text: str = Form(...),
    west: float = Form(...),
    south: float = Form(...),
    east: float = Form(...),
    north: float = Form(...),
    title: str = Form(""),
    db: Session = Depends(get_db),
    ctx: Ctx = Depends(get_ctx),
):
    """Deteksi dari tangkapan peta: simpan potongan peta sebagai gambar (lengkap dengan batas koordinatnya),
    tanyakan ke model, lalu kembalikan gambar + kotak hasilnya. Hasilnya masuk ke riwayat akun."""
    try:
        q = PredictIn(text=text)
        bounds = Bounds(west=west, south=south, east=east, north=north)
    except ValidationError as e:
        raise HTTPException(422, "; ".join(err["msg"] for err in e.errors())) from None

    limit = settings.max_upload_mb * 1024 * 1024
    data = file.file.read(limit + 1)
    name = clean_text(title) or f"Peta {(north + south) / 2:.4f}, {(west + east) / 2:.4f}"
    img = store_image(
        db,
        data,
        filename=file.filename,
        title=name[:200],
        description="Tangkapan peta (Esri World Imagery)",
        bounds=bounds,
        owner_id=ctx.user.id if ctx.user else None,
    )
    try:
        pred = run_prediction(db, img, q.text)
    except HTTPException:
        # Model gagal: jangan menumpuk gambar tanpa hasil di riwayat.
        db.delete(img)
        db.commit()
        storage.delete(img)
        raise
    return MapDetectOut(image=to_out(img, 1, ctx), prediction=PredictionOut.model_validate(pred))
