"""Tes API end-to-end dengan SQLite + penyimpanan dan model palsu. Dilewati kalau fastapi belum terpasang."""
import io
import os

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("sqlalchemy")
pytest.importorskip("httpx")

os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ.pop("API_TOKENS", None)

from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image as PILImage  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app import db as dbmod  # noqa: E402
from app import storage, vlm  # noqa: E402

# SQLite in-memory: semua koneksi harus berbagi satu database.
dbmod.engine.dispose()
dbmod.engine = dbmod.create_engine(
    "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
)
dbmod.SessionLocal.configure(bind=dbmod.engine)

from app.main import app  # noqa: E402


def img_bytes(fmt="PNG", size=(120, 80)):
    buf = io.BytesIO()
    PILImage.new("RGB", size, (30, 90, 160)).save(buf, format=fmt)
    return buf.getvalue()


@pytest.fixture()
def client(tmp_path, monkeypatch):
    old_dir = storage.settings.local_upload_dir
    object.__setattr__(storage.settings, "local_upload_dir", str(tmp_path))  # settings frozen
    dbmod.Base.metadata.drop_all(dbmod.engine)
    dbmod.init_db(retries=1)
    monkeypatch.setattr(
        vlm, "locate", lambda data, text: vlm.Located(box=[100.0, 200.0, 500.0, 600.0], label="ship", confidence=0.8, raw="raw")
    )
    try:
        with TestClient(app) as c:
            yield c
    finally:
        object.__setattr__(storage.settings, "local_upload_dir", old_dir)


def upload(client, **extra):
    data = {"title": "Pelabuhan", **extra}
    return client.post("/api/images", files={"file": ("a.png", img_bytes(), "image/png")}, data=data)


def test_config_dan_health(client):
    assert client.get("/api/health").json()["status"] == "ok"
    cfg = client.get("/api/config").json()
    assert cfg["storage"] == "local" and len(cfg["examples"]) == 20


def test_crud_gambar(client):
    r = upload(client, description="catatan")
    assert r.status_code == 201, r.text
    img = r.json()
    assert img["width"] == 120 and img["height"] == 80 and img["bounds"] is None and img["format"] == "png"
    assert client.get(img["url"]).status_code == 200  # berkas lokal bisa diambil

    r = client.get("/api/images", params={"q": "pelab"})
    assert r.json()["total"] == 1 and r.json()["items"][0]["prediction_count"] == 0
    assert client.get("/api/images", params={"q": "zzz"}).json()["total"] == 0

    r = client.patch(f"/api/images/{img['id']}", json={"title": "Baru", "bounds": {"west": 100, "south": -10, "east": 110, "north": 0}})
    assert r.status_code == 200 and r.json()["title"] == "Baru" and r.json()["bounds"]["east"] == 110
    r = client.patch(f"/api/images/{img['id']}", json={"bounds": None})
    assert r.json()["bounds"] is None and r.json()["title"] == "Baru"

    assert client.delete(f"/api/images/{img['id']}").status_code == 204
    assert client.get(f"/api/images/{img['id']}").status_code == 404


def test_upload_ditolak(client):
    r = client.post("/api/images", files={"file": ("a.txt", b"bukan gambar", "text/plain")})
    assert r.status_code == 415
    r = upload(client, west="100", south="-10")  # batas tidak lengkap
    assert r.status_code == 422
    r = upload(client, west="110", south="-10", east="100", north="0")
    assert r.status_code == 422


def test_prediksi_crud_dan_ekspor(client):
    img = upload(client, west="100", south="-10", east="110", north="0").json()
    iid = img["id"]

    r = client.post(f"/api/images/{iid}/predict", json={"text": "A ship"})
    assert r.status_code == 201, r.text
    p = r.json()
    assert p["box"] == [100.0, 200.0, 500.0, 600.0] and p["label"] == "ship" and p["source"] == "model"

    r = client.post(f"/api/images/{iid}/predictions", json={"query_text": "Gudang", "box": [10, 10, 100, 100]})
    assert r.status_code == 201 and r.json()["source"] == "manual"
    assert client.post(f"/api/images/{iid}/predictions", json={"query_text": "x", "box": [10, 10, 5, 100]}).status_code == 422

    assert len(client.get(f"/api/images/{iid}/predictions").json()) == 2
    assert client.get(f"/api/images/{iid}").json()["prediction_count"] == 2

    r = client.patch(f"/api/predictions/{p['id']}", json={"query_text": "Kapal putih", "note": "cek lagi"})
    assert r.json()["query_text"] == "Kapal putih" and r.json()["source"] == "model" and r.json()["confidence"] == 0.8
    r = client.patch(f"/api/predictions/{p['id']}", json={"box": [0, 0, 100, 100]})
    assert r.json()["source"] == "manual" and r.json()["confidence"] is None

    gj = client.get(f"/api/images/{iid}/export", params={"format": "geojson"})
    assert gj.status_code == 200 and len(gj.json()["features"]) == 2
    assert client.get(f"/api/images/{iid}/export", params={"format": "json"}).json()["predictions"][0]["box_px"]
    assert client.get(f"/api/images/{iid}/export", params={"format": "csv"}).text.startswith("id,text,label")

    assert client.delete(f"/api/predictions/{p['id']}").status_code == 204
    assert client.get(f"/api/images/{iid}").json()["prediction_count"] == 1
    # hapus gambar ikut menghapus prediksinya
    client.delete(f"/api/images/{iid}")
    assert client.get(f"/api/images/{iid}/predictions").status_code == 404


def test_ekspor_geojson_tanpa_batas(client):
    iid = upload(client).json()["id"]
    assert client.get(f"/api/images/{iid}/export", params={"format": "geojson"}).status_code == 409


def test_error_model(client, monkeypatch):
    iid = upload(client).json()["id"]

    def boom(data, text):
        raise vlm.VlmUnavailable("mati")

    monkeypatch.setattr(vlm, "locate", boom)
    r = client.post(f"/api/images/{iid}/predict", json={"text": "A ship"})
    assert r.status_code == 503 and "mati" in r.json()["detail"]


def test_highlights_iou_dan_confidence(client):
    from app.db import SessionLocal
    from app.models import Prediction

    ids = []
    for k in range(3):
        r = upload(client, title=f"G{k}")
        assert r.status_code == 201
        ids.append(r.json()["id"])
    with SessionLocal() as db:
        for i, (img_id, iou) in enumerate(zip(ids, [0.9, 0.1, 0.5])):
            db.add(Prediction(image_id=img_id, query_text=f"q{i}", label="ship", ymin=100, xmin=100, ymax=300, xmax=300,
                              gt_ymin=100, gt_xmin=100, gt_ymax=300, gt_xmax=300, iou=iou, source="model"))
        db.commit()
    client.post(f"/api/images/{ids[0]}/predict", json={"text": "a ship"})  # confidence 0.8, tanpa IoU

    h = client.get("/api/highlights?metric=iou&limit=2").json()
    assert h["total"] == 3
    assert [p["iou"] for p in h["best"]] == [0.9, 0.5]
    assert [p["iou"] for p in h["worst"]] == [0.1, 0.5]
    assert h["best"][0]["image"]["title"] == "G0" and h["best"][0]["gt_box"] == [100, 100, 300, 300]

    c = client.get("/api/highlights?metric=confidence").json()
    assert c["total"] == 1 and c["best"][0]["confidence"] == 0.8 and c["worst"][0]["id"] == c["best"][0]["id"]

    assert client.get("/api/highlights?metric=salah").status_code == 422


def test_ubah_kotak_menghitung_ulang_iou(client):
    from app.db import SessionLocal
    from app.models import Prediction

    img_id = upload(client).json()["id"]
    with SessionLocal() as db:
        p = Prediction(image_id=img_id, query_text="q", ymin=0, xmin=0, ymax=100, xmax=100,
                       gt_ymin=0, gt_xmin=0, gt_ymax=100, gt_xmax=100, iou=1.0, source="model")
        db.add(p)
        db.commit()
        pid = p.id
    r = client.patch(f"/api/predictions/{pid}", json={"box": [0, 50, 100, 150]}).json()
    assert r["source"] == "manual" and abs(r["iou"] - 1 / 3) < 1e-6


def test_dataset_dan_stats(client):
    from app.db import SessionLocal
    from app.models import Prediction

    ids = [upload(client, title=f"D{k}").json()["id"] for k in range(5)]
    with SessionLocal() as db:
        for i, (img_id, iou) in enumerate(zip(ids, [0.9, 0.0, 0.5, 0.7, 0.2])):
            db.add(Prediction(image_id=img_id, query_text=f"q{i}", ymin=1, xmin=1, ymax=9, xmax=9,
                              gt_ymin=1, gt_xmin=1, gt_ymax=9, gt_xmax=9, iou=iou, source="model"))
        db.commit()
    d = client.get("/api/dataset?best=1&worst=1&rand=10").json()
    assert d["total"] == 5
    assert [p["iou"] for p in d["best"]] == [0.9]
    assert [p["iou"] for p in d["worst"]] == [0.0]
    assert sorted(p["iou"] for p in d["random"]) == [0.2, 0.5, 0.7]
    s = client.get("/api/stats").json()
    assert s["images"] == 5 and s["predictions"] == 5 and s["manual_predictions"] == 0


# ---------------- Login Google & riwayat per akun ----------------
from app import auth as authmod  # noqa: E402
from app.models import Image as ImageRow  # noqa: E402


@pytest.fixture()
def gclient(client, monkeypatch):
    object.__setattr__(authmod.settings, "google_client_id", "test-client")
    monkeypatch.setattr(
        authmod,
        "verify_google_credential",
        lambda cred: {"sub": cred, "email": f"{cred[:5]}@x.id", "name": cred[:5], "picture": None},
    )
    try:
        yield client
    finally:
        object.__setattr__(authmod.settings, "google_client_id", "")


def login(c, name):
    cred = (name * 5)[:5] + "-credential-padding-xx"
    r = c.post("/api/auth/google", json={"credential": cred})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def add_seed():
    from app.models import Prediction

    with dbmod.SessionLocal() as db:
        img = ImageRow(
            title="Contoh", description="[seed] dior", storage="local", public_id="x.png", url="/api/files/x.png",
            width=10, height=10, size_bytes=1, format="png",
        )
        db.add(img)
        db.flush()
        db.add(Prediction(image_id=img.id, query_text="A ship", ymin=1, xmin=1, ymax=9, xmax=9, iou=0.5,
                          gt_ymin=1, gt_xmin=1, gt_ymax=9, gt_xmax=9, source="model"))
        db.commit()
        return img.id


def test_google_wajib_login(gclient):
    cfg = gclient.get("/api/config").json()
    assert cfg["auth_mode"] == "google" and cfg["google_client_id"] == "test-client"
    assert gclient.get("/api/images").status_code == 401
    assert gclient.get("/api/images", headers={"Authorization": "Bearer palsu"}).status_code == 401


def test_riwayat_terpisah_per_akun(gclient):
    a, b = login(gclient, "alice"), login(gclient, "bobby")
    r = gclient.post("/api/images", files={"file": ("a.png", img_bytes(), "image/png")}, data={"title": "Milik A"}, headers=a)
    assert r.status_code == 201
    img_id = r.json()["id"]
    assert r.json()["read_only"] is False
    assert [i["title"] for i in gclient.get("/api/images", headers=a).json()["items"]] == ["Milik A"]
    assert gclient.get("/api/images", headers=b).json()["items"] == []
    assert gclient.get(f"/api/images/{img_id}", headers=b).status_code == 404
    assert gclient.delete(f"/api/images/{img_id}", headers=b).status_code == 404
    assert gclient.post(f"/api/images/{img_id}/predict", json={"text": "A ship"}, headers=b).status_code == 404
    assert gclient.post(f"/api/images/{img_id}/predict", json={"text": "A ship"}, headers=a).status_code == 201
    assert gclient.get("/api/stats", headers=b).json()["model_predictions"] == 0
    assert gclient.get("/api/stats", headers=a).json()["model_predictions"] == 1


def test_data_contoh_baca_saja(gclient):
    seed_id = add_seed()
    a = login(gclient, "alice")
    assert gclient.get("/api/images", headers=a).json()["items"] == []  # riwayat hanya milik sendiri
    seed = gclient.get(f"/api/images/{seed_id}", headers=a).json()
    assert seed["read_only"] is True
    assert gclient.patch(f"/api/images/{seed_id}", json={"title": "Ubah"}, headers=a).status_code == 403
    assert gclient.delete(f"/api/images/{seed_id}", headers=a).status_code == 403
    assert gclient.post(f"/api/images/{seed_id}/predict", json={"text": "A ship"}, headers=a).status_code == 403
    assert gclient.get("/api/dataset", headers=a).json()["total"] == 1


def test_deteksi_dari_peta(gclient):
    a, b = login(gclient, "alice"), login(gclient, "bobby")
    form = {"text": "A ship", "west": "107.60", "south": "-6.92", "east": "107.62", "north": "-6.90"}
    r = gclient.post("/api/map/detect", files={"file": ("peta.jpg", img_bytes("JPEG"), "image/jpeg")}, data=form, headers=a)
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["prediction"]["box"] == [100.0, 200.0, 500.0, 600.0]
    assert body["image"]["bounds"]["west"] == 107.60
    assert len(gclient.get("/api/images", headers=a).json()["items"]) == 1
    assert gclient.get("/api/images", headers=b).json()["items"] == []
    bad = dict(form, west="108.0")  # west >= east
    assert gclient.post("/api/map/detect", files={"file": ("p.jpg", img_bytes("JPEG"), "image/jpeg")}, data=bad, headers=a).status_code == 422


def test_sesi_bertanda_tangan():
    tok = authmod.make_session(7, now=1_000_000)
    assert authmod.read_session(tok, now=1_000_100) == 7
    assert authmod.read_session(tok, now=1_000_000 + 8 * 86400) is None  # kedaluwarsa
    assert authmod.read_session(tok[:-2] + "xx") is None
    assert authmod.read_session("sampah") is None
