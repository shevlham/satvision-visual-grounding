"""Tes logika murni (tanpa database, tanpa server)."""
import base64
import io
import math
import types

import pytest
from PIL import Image as PILImage
from pydantic import ValidationError

from app import geo, imaging, vlm
from app.config import DIOR_EXAMPLES
from app.schemas import Bounds, PredictionIn, PredictionPatch


def png_bytes(w=64, h=48, mode="RGB"):
    buf = io.BytesIO()
    PILImage.new(mode, (w, h), (10, 120, 200)[: len(mode)] if mode != "L" else 100).save(buf, format="PNG")
    return buf.getvalue()


def jpg_bytes(w=64, h=48):
    buf = io.BytesIO()
    PILImage.new("RGB", (w, h), (200, 30, 30)).save(buf, format="JPEG")
    return buf.getvalue()


# ---------- prompt & parsing ----------
def test_prompt_sama_dengan_training():
    expected = (
        'Locate the object described by this referring expression in the remote sensing image: "A ship".\n'
        'Return exactly one bounding box as JSON: [{"box_2d": [ymin, xmin, ymax, xmax], "label": "<object>"}] '
        "with coordinates normalized to 0-1000."
    )
    assert vlm.build_prompt("A ship") == expected


def test_parse_grounding():
    raw = '```json\n[{"box_2d": [222, 500, 578, 600], "label": "airplane"}]\n```'
    assert vlm.parse_grounding(raw) == ([222.0, 500.0, 578.0, 600.0], "airplane")
    assert vlm.parse_grounding('[{"box_2d": [1, 2, 3, 4]}]') == ([1.0, 2.0, 3.0, 4.0], None)
    assert vlm.parse_grounding("tidak ada kotak") is None


def test_normalize_box():
    assert vlm.normalize_box([600, 500, 100, 200]) == [100, 200, 600, 500]  # urutan dibenahi
    assert vlm.normalize_box([-5, 0, 1200, 1000]) == [0, 0, 1000, 1000]  # dibatasi 0-1000
    assert vlm.normalize_box([10, 10, 10, 500]) is None  # kotak kosong


def test_box_confidence():
    T = lambda t, lp: types.SimpleNamespace(token=t, logprob=lp)  # noqa: E731
    lp = types.SimpleNamespace(content=[T("```", 0.0), T("2", -0.1), T("2", -0.1), T("ship", -2.0), T("5", -0.3)])
    assert box_close(vlm.box_confidence(lp), math.exp((-0.1 - 0.1 - 0.3) / 3))
    assert vlm.box_confidence(None) == 0.5


def box_close(a, b):
    return abs(a - b) < 1e-9


# ---------- gambar ----------
def test_inspect_image_jpg_png():
    m = imaging.inspect_image(jpg_bytes(80, 60))
    assert (m.format, m.ext, m.width, m.height) == ("jpeg", ".jpg", 80, 60)
    m = imaging.inspect_image(png_bytes(32, 32, "RGBA"))
    assert (m.format, m.ext) == ("png", ".png")


def test_inspect_image_menolak_selain_jpg_png():
    buf = io.BytesIO()
    PILImage.new("RGB", (32, 32)).save(buf, format="GIF")
    for bad in (buf.getvalue(), b"bukan gambar", b""):
        with pytest.raises(imaging.ImageError):
            imaging.inspect_image(bad)
    with pytest.raises(imaging.ImageError):
        imaging.inspect_image(png_bytes(8, 8))  # terlalu kecil


def test_to_model_png_diperkecil():
    b64 = imaging.to_model_png_b64(png_bytes(2000, 1000, "RGBA"), max_side=500)
    im = PILImage.open(io.BytesIO(base64.b64decode(b64)))
    assert im.format == "PNG" and im.mode == "RGB" and max(im.size) == 500 and im.size == (500, 250)
    small = PILImage.open(io.BytesIO(base64.b64decode(imaging.to_model_png_b64(png_bytes(100, 80), max_side=500))))
    assert small.size == (100, 80)


# ---------- geo ----------
class FakeImage:
    id, title, width, height, url = 1, "Tes", 800, 400, "x"
    west, south, east, north = 100.0, -10.0, 110.0, 0.0


class FakePred:
    id, query_text, label, confidence, iou, source, note = 7, "A ship", "ship", 0.9, None, "model", None
    box = [250.0, 500.0, 750.0, 1000.0]  # ymin, xmin, ymax, xmax


def test_box_to_pixels():
    assert geo.box_to_pixels(FakePred.box, 800, 400) == [400.0, 100.0, 800.0, 300.0]


def test_ring_sudut_gambar_dan_penutup():
    full = geo.box_to_ring([0, 0, 1000, 1000], (100, -10, 110, 0))
    assert full[0] == [100, 0] and full[1] == [110, 0] and full[2] == [110, -10] and full[3] == [100, -10]
    assert full[0] == full[-1]  # cincin tertutup


def test_geojson_dan_ekspor():
    gj = geo.to_geojson(FakeImage, [FakePred])
    ring = gj["features"][0]["geometry"]["coordinates"][0]
    assert ring[0] == [105.0, -2.5] and ring[2] == [110.0, -7.5]
    assert gj["features"][0]["properties"]["text"] == "A ship"
    px = geo.to_pixel_json(FakeImage, [FakePred])["predictions"][0]
    assert px["box_px"] == [400.0, 100.0, 800.0, 300.0] and px["box_2d"] == FakePred.box
    assert geo.to_csv(FakeImage, [FakePred]).splitlines()[1].startswith("7,A ship,ship,0.9,model,400.0,100.0,800.0,300.0")

    class NoBounds(FakeImage):
        west = None

    with pytest.raises(ValueError):
        geo.to_geojson(NoBounds, [FakePred])


# ---------- skema ----------
def test_bounds_validasi():
    Bounds(west=100, south=-10, east=110, north=0)
    for bad in (dict(west=110, south=-10, east=100, north=0), dict(west=100, south=5, east=110, north=0),
                dict(west=200, south=-10, east=210, north=0)):
        with pytest.raises(ValidationError):
            Bounds(**bad)


def test_prediction_box_validasi():
    ok = PredictionIn(query_text="  A   ship ", box=[10, 10, 500, 500])
    assert ok.query_text == "A ship"
    for bad in ([0, 0, 0, 10], [10, 10, 5, 20], [0, 0, 1001, 10], [1, 2, 3]):
        with pytest.raises(ValidationError):
            PredictionIn(query_text="x", box=bad)
    assert PredictionPatch(label=None).model_fields_set == {"label"}
    with pytest.raises(ValidationError):
        PredictionPatch(query_text="   ")


def test_contoh_dior_ada_20():
    assert len(DIOR_EXAMPLES) == 20


def test_box_iou():
    from app.geo import box_iou

    assert box_iou([0, 0, 100, 100], [0, 0, 100, 100]) == 1.0
    assert box_iou([0, 0, 100, 100], [200, 200, 300, 300]) == 0.0
    assert abs(box_iou([0, 0, 100, 100], [0, 50, 100, 150]) - 1 / 3) < 1e-9


def test_check_model_status():
    import json
    import threading
    from http.server import BaseHTTPRequestHandler, HTTPServer

    from app.health import check_model

    class H(BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802
            body = json.dumps({"data": [{"id": "google/gemma-4-12B-it"}, {"id": "dior"}]}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *a):
            pass

    srv = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_port}/v1"
    try:
        assert check_model(url, "k", "dior")["state"] == "up"
        assert check_model(url, "k", "tidak-ada")["state"] == "no_adapter"
    finally:
        srv.shutdown()
    assert check_model("http://127.0.0.1:9/v1", "k", "dior", timeout=0.5)["state"] == "down"
