"""Tes pengunduh zip jarak jauh (server Range + redirect lokal) dan pemilihan data seed."""
import io
import json
import pytest
import re
import threading
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from app.geo import box_iou
from app.seedfetch import download_images

ROOT = Path(__file__).resolve().parent.parent


def make_zip() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as z:
        for i in range(50):
            z.writestr(f"JPEGImages/{i:05d}.jpg", bytes([i]) * 5000)
    return buf.getvalue()


def serve(data: bytes):
    seen = {"auth": []}

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            seen["auth"].append((self.path, self.headers.get("Authorization")))
            if self.path == "/resolve":  # meniru redirect ke CDN
                self.send_response(302)
                self.send_header("Location", f"http://localhost:{self.server.server_port}/cdn/file.zip")
                self.end_headers()
                return
            m = re.match(r"bytes=(\d+)-(\d+)", self.headers.get("Range", ""))
            a, b = int(m.group(1)), min(int(m.group(2)), len(data) - 1)
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {a}-{b}/{len(data)}")
            self.send_header("Content-Length", str(b - a + 1))
            self.end_headers()
            self.wfile.write(data[a : b + 1])

    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, seen


def test_download_hanya_entri_yang_diminta(tmp_path, monkeypatch):
    monkeypatch.setenv("HF_TOKEN", "hf_rahasia")
    srv, seen = serve(make_zip())
    try:
        url = f"http://127.0.0.1:{srv.server_port}/resolve"
        download_images(["00003.jpg", "00041.jpg", "99999.jpg"], tmp_path, url)
    finally:
        srv.shutdown()
    assert (tmp_path / "00003.jpg").read_bytes() == bytes([3]) * 5000
    assert (tmp_path / "00041.jpg").read_bytes() == bytes([41]) * 5000
    assert not (tmp_path / "99999.jpg").exists()
    # token dikirim ke host awal, tidak ke URL setelah redirect
    assert all(a is None for p, a in seen["auth"] if p.startswith("/cdn"))
    assert any(a == "Bearer hf_rahasia" for p, a in seen["auth"] if p == "/resolve")


def test_berkas_yang_sudah_ada_tidak_diunduh_ulang(tmp_path):
    (tmp_path / "00001.jpg").write_bytes(b"x")
    download_images(["00001.jpg"], tmp_path, "http://127.0.0.1:1/tidak-dipanggil")  # tidak boleh error
    assert (tmp_path / "00001.jpg").read_bytes() == b"x"


def test_samples_json_konsisten():
    items = json.loads((ROOT / "seed" / "samples.json").read_text(encoding="utf-8"))
    assert len(items) == 36 and len({i["image"] for i in items}) == 36
    assert {i["group"] for i in items} == {"best", "random", "worst"}
    for i in items:
        b = i["pred_box"]
        assert len(b) == 4 and all(0 <= v <= 1000 for v in b)
        # IoU dari CSV (piksel) harus cocok dengan IoU kotak ternormalisasi pada gambar 800x800
        gt = [i["gt_xyxy"][1] / .8, i["gt_xyxy"][0] / .8, i["gt_xyxy"][3] / .8, i["gt_xyxy"][2] / .8]
        pb = [min(b[0], b[2]), min(b[1], b[3]), max(b[0], b[2]), max(b[1], b[3])]
        assert abs(box_iou(pb, gt) - i["iou"]) < 0.01, i["image"]
    best = [i["iou"] for i in items if i["group"] == "best"]
    worst = [i["iou"] for i in items if i["group"] == "worst"]
    assert min(best) > 0.98 and max(worst) == 0.0


def test_koordinat_contoh_valid_dan_tidak_bertumpuk():
    pytest.importorskip("sqlalchemy")
    from app.seed import demo_bounds

    boxes = [demo_bounds(i) for i in range(36)]
    for w, s, e, n in boxes:
        assert -180 <= w < e <= 180 and -90 <= s < n <= 90
    for i, a in enumerate(boxes):
        for b in boxes[i + 1 :]:
            assert a[2] <= b[0] or b[2] <= a[0] or a[3] <= b[1] or b[3] <= a[1]
