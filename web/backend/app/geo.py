"""Konversi kotak (0-1000) ke piksel dan ke koordinat bumi, serta format ekspor."""
from __future__ import annotations

import csv
import io
from collections.abc import Iterable
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from app.models import Image, Prediction


def box_to_pixels(box: list[float], width: int, height: int) -> list[float]:
    """[ymin, xmin, ymax, xmax] (0-1000) -> [x1, y1, x2, y2] dalam piksel."""
    ymin, xmin, ymax, xmax = box
    return [xmin / 1000 * width, ymin / 1000 * height, xmax / 1000 * width, ymax / 1000 * height]


def box_iou(a: list[float], b: list[float]) -> float:
    """IoU dua kotak [ymin, xmin, ymax, xmax]. Tidak berubah oleh skala sumbu, jadi aman di ruang 0-1000."""
    iy = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    ix = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = iy * ix
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def bounds_of(image: Image) -> tuple[float, float, float, float] | None:
    vals = (image.west, image.south, image.east, image.north)
    return None if any(v is None for v in vals) else vals  # type: ignore[return-value]


def box_to_ring(box: list[float], bounds: tuple[float, float, float, float]) -> list[list[float]]:
    """Cincin poligon [lon, lat] (tertutup). Pemetaan linier: gambar menghadap utara, tanpa rotasi."""
    west, south, east, north = bounds
    ymin, xmin, ymax, xmax = box

    def lon(x: float) -> float:
        return west + x / 1000 * (east - west)

    def lat(y: float) -> float:
        return north - y / 1000 * (north - south)

    ring = [
        [lon(xmin), lat(ymin)],
        [lon(xmax), lat(ymin)],
        [lon(xmax), lat(ymax)],
        [lon(xmin), lat(ymax)],
    ]
    return ring + [ring[0]]


def _props(p: Prediction) -> dict[str, Any]:
    return {
        "id": p.id,
        "text": p.query_text,
        "label": p.label,
        "confidence": p.confidence,
        "iou": p.iou,
        "source": p.source,
        "note": p.note,
    }


def to_geojson(image: Image, preds: Iterable[Prediction]) -> dict[str, Any]:
    bounds = bounds_of(image)
    if bounds is None:
        raise ValueError("gambar belum punya batas koordinat")
    return {
        "type": "FeatureCollection",
        "name": image.title,
        "features": [
            {
                "type": "Feature",
                "properties": _props(p),
                "geometry": {"type": "Polygon", "coordinates": [box_to_ring(p.box, bounds)]},
            }
            for p in preds
        ],
    }


def to_pixel_json(image: Image, preds: Iterable[Prediction]) -> dict[str, Any]:
    return {
        "image": {"id": image.id, "title": image.title, "width": image.width, "height": image.height, "url": image.url},
        "predictions": [
            {
                **_props(p),
                "box_2d": p.box,  # [ymin, xmin, ymax, xmax], 0-1000
                "box_px": box_to_pixels(p.box, image.width, image.height),  # [x1, y1, x2, y2]
            }
            for p in preds
        ],
    }


def to_csv(image: Image, preds: Iterable[Prediction]) -> str:
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["id", "text", "label", "confidence", "source", "x1_px", "y1_px", "x2_px", "y2_px", "ymin", "xmin", "ymax", "xmax", "note"])
    for p in preds:
        x1, y1, x2, y2 = box_to_pixels(p.box, image.width, image.height)
        w.writerow([p.id, p.query_text, p.label or "", "" if p.confidence is None else round(p.confidence, 4), p.source,
                    round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1), *[round(c, 2) for c in p.box], p.note or ""])
    return out.getvalue()
