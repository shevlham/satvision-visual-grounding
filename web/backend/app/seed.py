"""Seeder: isi database dengan contoh hasil evaluasi model (DIOR-RSVG, 1000 sampel uji).

Isi seed/samples.json: 36 sampel (8 terbaik, 8 terburuk, 20 acak menurut IoU) lengkap dengan kotak prediksi
model, ground truth, dan IoU. Gambarnya TIDAK ikut dibundel (milik dataset DIOR-RSVG); ada dua cara:

  python -m app.seed --download          unduh hanya 36 gambar itu dari Hugging Face (tanpa unduh seluruh dataset)
  python -m app.seed                     pakai gambar yang sudah ada di folder seed/images/ (nama berkas = nama di sampel)

Opsi lain: --reset hapus dulu data seed lama, --images DIR ganti folder gambar,
--no-bounds tanpa koordinat contoh. Secara bawaan gambar seed diberi koordinat contoh (fiktif) agar tab Peta bisa dicoba. Aman dijalankan berulang kali.
"""
from __future__ import annotations

import argparse
import json
import logging
import sys
from pathlib import Path

from app import storage
from app.seedfetch import HF_ZIP, download_images  # noqa: F401
from app.db import SessionLocal, init_db
from app.geo import box_iou
from app.imaging import ImageError, inspect_image
from app.models import Image, Prediction

log = logging.getLogger("satvision.seed")

SAMPLES = Path(__file__).resolve().parent.parent / "seed" / "samples.json"
DEFAULT_IMAGES = Path(__file__).resolve().parent.parent / "seed" / "images"
MARK = "[seed]"
GROUP_ID = {"best": "terbaik", "random": "acak", "worst": "terendah"}


# Koordinat CONTOH (fiktif) untuk menguji tab Peta: kotak 0,004 derajat (~440 m) tersusun grid 6 kolom di sekitar
# Bandung. DIOR-RSVG tidak punya georeferensi, jadi lokasi ini tidak mencerminkan tempat sebenarnya.
DEMO_WEST, DEMO_NORTH, DEMO_SIZE, DEMO_STEP, DEMO_COLS = 107.612, -6.960, 0.004, 0.006, 6


def demo_bounds(index: int) -> tuple[float, float, float, float]:
    """(west, south, east, north) untuk gambar seed ke-`index`."""
    col, row = index % DEMO_COLS, index // DEMO_COLS
    west = DEMO_WEST + col * DEMO_STEP
    north = DEMO_NORTH - row * DEMO_STEP
    return round(west, 6), round(north - DEMO_SIZE, 6), round(west + DEMO_SIZE, 6), round(north, 6)


def normalize_gt(xyxy: list[float], w: int, h: int) -> list[float]:
    """[x1,y1,x2,y2] piksel -> [ymin,xmin,ymax,xmax] skala 0-1000."""
    x1, y1, x2, y2 = xyxy
    clip = lambda v: min(1000.0, max(0.0, v))  # noqa: E731
    return [clip(y1 / h * 1000), clip(x1 / w * 1000), clip(y2 / h * 1000), clip(x2 / w * 1000)]


def sorted_box(b: list[float]) -> list[float]:
    ymin, ymax = sorted((b[0], b[2]))
    xmin, xmax = sorted((b[1], b[3]))
    return [ymin, xmin, ymax, xmax]


def reset(db) -> int:
    rows = db.query(Image).filter(Image.description.like(f"{MARK}%")).all()
    for im in rows:
        storage.delete(im)
        db.delete(im)
    db.commit()
    return len(rows)


def run(images_dir: Path, download: bool, do_reset: bool, with_bounds: bool = True) -> int:
    samples = json.loads(SAMPLES.read_text(encoding="utf-8"))
    if download:
        download_images([s["image"] for s in samples], images_dir)

    init_db()
    added = skipped = missing = 0
    with SessionLocal() as db:
        if do_reset:
            log.info("Menghapus %d data seed lama", reset(db))
        for idx, s in enumerate(samples):
            name = s["image"]
            marker = f"{MARK} DIOR-RSVG {name}"
            west, south, east, north = demo_bounds(idx) if with_bounds else (None, None, None, None)
            note_geo = " Koordinat contoh (fiktif), hanya untuk uji peta." if with_bounds else ""
            existing = db.query(Image).filter(Image.description.like(f"{marker}%")).first()
            if existing:
                if with_bounds and existing.west is None:  # data seed lama: lengkapi koordinatnya
                    existing.west, existing.south, existing.east, existing.north = west, south, east, north
                    existing.description = marker + note_geo
                    db.commit()
                skipped += 1
                continue
            path = images_dir / name
            if not path.is_file():
                log.warning("Gambar %s tidak ada di %s, dilewati", name, images_dir)
                missing += 1
                continue
            data = path.read_bytes()
            try:
                meta = inspect_image(data)
            except ImageError as e:
                log.warning("%s tidak valid: %s", name, e)
                missing += 1
                continue

            pred_box = sorted_box([float(v) for v in s["pred_box"]])
            gt = sorted_box(normalize_gt(s["gt_xyxy"], meta.width, meta.height))
            if pred_box[0] >= pred_box[2] or pred_box[1] >= pred_box[3]:
                log.warning("%s: kotak prediksi tidak punya luas, dilewati", name)
                missing += 1
                continue

            stored = storage.save(data, meta.ext)
            img = Image(
                title=f"DIOR-RSVG {Path(name).stem}",
                description=marker + note_geo,
                west=west, south=south, east=east, north=north,
                storage=stored.storage, public_id=stored.public_id, url=stored.url,
                width=meta.width, height=meta.height, size_bytes=len(data), format=meta.format,
            )
            db.add(img)
            db.flush()
            db.add(
                Prediction(
                    image_id=img.id,
                    query_text=s["text"],
                    label=s["category"],
                    ymin=pred_box[0], xmin=pred_box[1], ymax=pred_box[2], xmax=pred_box[3],
                    gt_ymin=gt[0], gt_xmin=gt[1], gt_ymax=gt[2], gt_xmax=gt[3],
                    # IoU dihitung ulang dari kotak yang disimpan; selisih dari CSV hanya pembulatan.
                    iou=box_iou(pred_box, gt),
                    confidence=None,
                    source="model",
                    note=f"Seed evaluasi uji DIOR-RSVG (kelompok {GROUP_ID.get(s['group'], s['group'])}).",
                    raw_output=s.get("raw"),
                )
            )
            db.commit()
            added += 1
    log.info("Selesai: %d ditambahkan, %d sudah ada, %d dilewati (gambar tidak tersedia)", added, skipped, missing)
    return 0 if missing == 0 else 1


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--download", action="store_true", help="unduh gambar yang dibutuhkan dari Hugging Face")
    ap.add_argument("--reset", action="store_true", help="hapus data seed lama sebelum mengisi")
    ap.add_argument("--images", type=Path, default=DEFAULT_IMAGES, help="folder gambar (default seed/images)")
    ap.add_argument("--no-bounds", action="store_true", help="jangan beri koordinat contoh pada gambar seed")
    a = ap.parse_args(argv)
    return run(a.images, a.download, a.reset, not a.no_bounds)


if __name__ == "__main__":
    sys.exit(main())
