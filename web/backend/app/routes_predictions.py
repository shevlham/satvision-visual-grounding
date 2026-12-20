from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app import storage, vlm
from app.auth import Ctx, get_ctx
from app.db import get_db
from app.geo import box_iou
from app.models import Image, Prediction
from app.routes_images import get_image_or_404
from app.schemas import DatasetOut, HighlightOut, StatsOut, HighlightsOut, PredictIn, PredictionIn, PredictionOut, PredictionPatch

router = APIRouter(prefix="/api", tags=["prediksi"], dependencies=[Depends(get_ctx)])


def get_prediction_or_404(db: Session, pred_id: int, ctx: Ctx, write: bool = False) -> Prediction:
    p = db.get(Prediction, pred_id)
    if p is None:
        raise HTTPException(404, "Prediksi tidak ditemukan.")
    try:
        get_image_or_404(db, p.image_id, ctx, write=write)  # hak akses mengikuti gambarnya
    except HTTPException as e:
        if e.status_code == 404:
            raise HTTPException(404, "Prediksi tidak ditemukan.") from None
        raise
    return p


def _visible(stmt, ctx: Ctx):
    """Batasi query Prediction ke gambar yang boleh dilihat akun ini."""
    vis = ctx.image_filter()
    if vis is None:
        return stmt
    return stmt.join(Image, Image.id == Prediction.image_id).where(vis)


@router.get("/highlights", response_model=HighlightsOut)
def highlights(
    metric: Literal["iou", "confidence"] = "iou",
    limit: int = Query(6, ge=1, le=24),
    db: Session = Depends(get_db),
    ctx: Ctx = Depends(get_ctx),
):
    """Prediksi dengan skor tertinggi dan terendah.

    iou        : hanya prediksi yang punya ground truth (data seed evaluasi).
    confidence : prediksi dari model (kotak manual tidak punya confidence).
    """
    col = Prediction.iou if metric == "iou" else Prediction.confidence
    total = db.scalar(_visible(select(func.count(Prediction.id)).where(col.is_not(None)), ctx)) or 0

    def top(order) -> list[Prediction]:
        q = _visible(select(Prediction).where(col.is_not(None)), ctx)
        q = q.options(joinedload(Prediction.image)).order_by(order, Prediction.id).limit(limit)
        return list(db.scalars(q))

    return HighlightsOut(
        metric=metric,
        total=total,
        best=[_highlight(p) for p in top(col.desc())],
        worst=[_highlight(p) for p in top(col.asc())],
    )


@router.get("/dataset", response_model=DatasetOut)
def dataset(
    best: int = Query(8, ge=1, le=24),
    worst: int = Query(8, ge=1, le=24),
    rand: int = Query(20, ge=1, le=60),
    db: Session = Depends(get_db),
    ctx: Ctx = Depends(get_ctx),
):
    """Contoh data evaluasi (yang punya ground truth): terbaik, terburuk, dan sisanya sebagai contoh acak."""
    q = _visible(select(Prediction).where(Prediction.iou.is_not(None), Prediction.gt_ymin.is_not(None)), ctx)
    rows = list(db.scalars(q.options(joinedload(Prediction.image)).order_by(Prediction.id)))
    by_best = sorted(rows, key=lambda p: (-(p.iou or 0), p.id))[:best]
    taken = {p.id for p in by_best}
    by_worst = [p for p in sorted(rows, key=lambda p: ((p.iou or 0), p.id)) if p.id not in taken][:worst]
    taken |= {p.id for p in by_worst}
    rest = [p for p in rows if p.id not in taken][:rand]  # urutan sisip seed = urutan acak tetap
    return DatasetOut(
        total=len(rows),
        best=[_highlight(p) for p in by_best],
        worst=[_highlight(p) for p in by_worst],
        random=[_highlight(p) for p in rest],
    )


@router.get("/stats", response_model=StatsOut)
def stats(db: Session = Depends(get_db), ctx: Ctx = Depends(get_ctx)):
    vis = ctx.image_filter()
    img_q = select(func.count(Image.id))
    if vis is not None:
        img_q = img_q.where(vis)
    n_img = db.scalar(img_q) or 0
    n_pred = db.scalar(_visible(select(func.count(Prediction.id)), ctx)) or 0
    n_model = db.scalar(_visible(select(func.count(Prediction.id)).where(Prediction.source == "model"), ctx)) or 0
    n_seed = db.scalar(select(func.count(Image.id)).where(Image.description.like("[seed]%"))) or 0
    return StatsOut(images=n_img, predictions=n_pred, model_predictions=n_model,
                    manual_predictions=n_pred - n_model, seed_images=n_seed)


def _highlight(p: Prediction) -> HighlightOut:
    base = PredictionOut.model_validate(p).model_dump()
    im = p.image
    return HighlightOut(**base, image={"id": im.id, "title": im.title, "url": im.url, "width": im.width, "height": im.height})


@router.get("/images/{image_id}/predictions", response_model=list[PredictionOut])
def list_predictions(image_id: int, db: Session = Depends(get_db), ctx: Ctx = Depends(get_ctx)):
    img = get_image_or_404(db, image_id, ctx)
    return list(img.predictions)


def run_prediction(db: Session, img: Image, text: str) -> Prediction:
    """Minta model menemukan objek dari deskripsi teks, lalu simpan hasilnya."""
    try:
        data = storage.read(img)
    except storage.StorageError as e:
        raise HTTPException(502, str(e)) from None
    try:
        res = vlm.locate(data, text)
    except vlm.VlmError as e:
        raise HTTPException(e.status_code, str(e)) from None

    ymin, xmin, ymax, xmax = res.box
    pred = Prediction(
        image_id=img.id,
        query_text=text,
        label=(res.label or "")[:100] or None,
        ymin=ymin,
        xmin=xmin,
        ymax=ymax,
        xmax=xmax,
        confidence=res.confidence,
        source="model",
        raw_output=res.raw[:2000],
    )
    db.add(pred)
    db.commit()
    db.refresh(pred)
    return pred


@router.post("/images/{image_id}/predict", response_model=PredictionOut, status_code=201)
def predict(image_id: int, body: PredictIn, db: Session = Depends(get_db), ctx: Ctx = Depends(get_ctx)):
    img = get_image_or_404(db, image_id, ctx, write=True)
    return run_prediction(db, img, body.text)


@router.post("/images/{image_id}/predictions", response_model=PredictionOut, status_code=201)
def create_prediction(image_id: int, body: PredictionIn, db: Session = Depends(get_db), ctx: Ctx = Depends(get_ctx)):
    """Tambah kotak manual (digambar pengguna)."""
    img = get_image_or_404(db, image_id, ctx, write=True)
    ymin, xmin, ymax, xmax = body.box
    pred = Prediction(
        image_id=img.id,
        query_text=body.query_text,
        label=(body.label or "").strip() or None,
        ymin=ymin,
        xmin=xmin,
        ymax=ymax,
        xmax=xmax,
        confidence=None,
        source="manual",
        note=(body.note or "").strip() or None,
    )
    db.add(pred)
    db.commit()
    db.refresh(pred)
    return pred


@router.get("/predictions/{pred_id}", response_model=PredictionOut)
def read_prediction(pred_id: int, db: Session = Depends(get_db), ctx: Ctx = Depends(get_ctx)):
    return get_prediction_or_404(db, pred_id, ctx)


@router.patch("/predictions/{pred_id}", response_model=PredictionOut)
def update_prediction(pred_id: int, body: PredictionPatch, db: Session = Depends(get_db), ctx: Ctx = Depends(get_ctx)):
    """Ubah teks, label, catatan, atau kotak. Kotak yang diubah dianggap koreksi manual."""
    pred = get_prediction_or_404(db, pred_id, ctx, write=True)
    sent = body.model_fields_set
    if body.query_text is not None:
        pred.query_text = body.query_text
    if "label" in sent:
        pred.label = (body.label or "").strip() or None
    if "note" in sent:
        pred.note = (body.note or "").strip() or None
    if "box" in sent and body.box is not None and body.box != pred.box:
        pred.ymin, pred.xmin, pred.ymax, pred.xmax = body.box
        pred.source = "manual"
        pred.confidence = None
        if pred.gt_box is not None:  # data seed: IoU dihitung ulang terhadap ground truth
            pred.iou = box_iou(pred.box, pred.gt_box)
    db.commit()
    db.refresh(pred)
    return pred


@router.delete("/predictions/{pred_id}", status_code=204)
def delete_prediction(pred_id: int, db: Session = Depends(get_db), ctx: Ctx = Depends(get_ctx)):
    pred = get_prediction_or_404(db, pred_id, ctx, write=True)
    db.delete(pred)
    db.commit()
    return Response(status_code=204)
