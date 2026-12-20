import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { api, ApiError } from "../api";
import type { AppConfig, Box, ImageItem, Prediction } from "../types";
import { colorFor, fmtPct } from "../util";

interface Props {
  config: AppConfig;
  onOpenImage: (img: ImageItem, predId: number | null) => void;
  onSaved: () => void;
  onUnauthorized: () => void;
}

interface Place {
  name: string;
  lat: number;
  lon: number;
}

interface Result {
  image: ImageItem;
  pred: Prediction;
  center: [number, number];
}

const START: [number, number] = [107.6295, -6.9733]; // Telkom University, Bandung
const MIN_GOOD_ZOOM = 15;

/** Sisi bingkai tangkapan (piksel CSS) untuk ukuran area peta tertentu. */
const frameSide = (w: number, h: number) => Math.max(180, Math.min(720, Math.round(Math.min(w, h) * 0.74)));
/** Lebar bingkai di dunia nyata (meter) pada garis lintang dan zoom tertentu. */
const metersAcross = (px: number, lat: number, zoom: number) => (px * 156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;

function fmtMeters(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(1).replace(".", ",")} km` : `${Math.round(m)} m`;
}

export default function MapDetectPage({ config, onOpenImage, onSaved, onUnauthorized }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const [side, setSide] = useState(300);
  const [view, setView] = useState({ zoom: 16, lat: START[1] });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [q, setQ] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [placeMsg, setPlaceMsg] = useState<string | null>(null);

  // ---- peta ----
  useEffect(() => {
    if (!mapEl.current) return;
    const map = new maplibregl.Map({
      container: mapEl.current,
      style: {
        version: 8,
        sources: {
          basemap: {
            type: "raster",
            tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
            tileSize: 256,
            maxzoom: 17,
            attribution: "Basemap © Esri, Maxar, Earthstar Geographics",
          },
        },
        layers: [{ id: "basemap", type: "raster", source: "basemap" }],
      },
      center: START,
      zoom: 16,
      minZoom: 8,
      maxZoom: 18,
      // Peta tidak boleh berputar/miring: kotak hasil harus sejajar dengan bingkai tangkapan.
      dragRotate: false,
      maxPitch: 0,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");

    const sync = () => setView({ zoom: map.getZoom(), lat: map.getCenter().lat });
    map.on("moveend", sync);
    map.on("load", () => {
      map.addSource("result", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "result-fill", type: "fill", source: "result", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.22 } });
      map.addLayer({ id: "result-line", type: "line", source: "result", paint: { "line-color": ["get", "color"], "line-width": 3 } });
      sync();
      setReady(true);
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // ukuran bingkai mengikuti ukuran area peta
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const apply = () => {
      setSide(frameSide(el.clientWidth, el.clientHeight));
      mapRef.current?.resize();
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const setOverlay = useCallback((features: unknown[]) => {
    const src = mapRef.current?.getSource("result") as { setData: (d: unknown) => void } | undefined;
    src?.setData({ type: "FeatureCollection", features });
  }, []);

  // ---- cari tempat ----
  async function searchPlace(e: FormEvent) {
    e.preventDefault();
    const term = q.trim();
    if (!term) return;
    setSearching(true);
    setPlaceMsg(null);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(term)}`, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error("bad");
      const rows = (await res.json()) as { display_name: string; lat: string; lon: string }[];
      const list = rows.map((r) => ({ name: r.display_name, lat: Number(r.lat), lon: Number(r.lon) }));
      setPlaces(list);
      if (list.length === 0) setPlaceMsg("Tempat tidak ditemukan.");
    } catch {
      setPlaces([]);
      setPlaceMsg("Pencarian tempat gagal. Coba lagi, atau geser peta secara manual.");
    } finally {
      setSearching(false);
    }
  }

  function flyTo(lon: number, lat: number) {
    setPlaces([]);
    mapRef.current?.flyTo({ center: [lon, lat], zoom: 16, essential: true });
  }

  function locateMe() {
    if (!navigator.geolocation) return setPlaceMsg("Browser ini tidak mendukung lokasi.");
    navigator.geolocation.getCurrentPosition(
      (p) => flyTo(p.coords.longitude, p.coords.latitude),
      () => setPlaceMsg("Izin lokasi ditolak atau lokasi tidak tersedia."),
      { timeout: 8000 },
    );
  }

  // ---- tangkap peta -> gambar ----
  async function capture(): Promise<{ blob: Blob; west: number; south: number; east: number; north: number; frame: { x: number; y: number; s: number } }> {
    const map = mapRef.current;
    const el = mapEl.current;
    if (!map || !el) throw new Error("Peta belum siap.");
    // tunggu semua ubin selesai dimuat supaya gambar tidak berlubang
    if (!map.loaded()) {
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("Ubin peta belum selesai dimuat. Coba lagi sebentar lagi.")), 10000);
        map.once("idle", () => {
          clearTimeout(t);
          resolve();
        });
      });
    }
    const s = frameSide(el.clientWidth, el.clientHeight);
    const x0 = Math.round((el.clientWidth - s) / 2);
    const y0 = Math.round((el.clientHeight - s) / 2);
    const canvas = map.getCanvas();
    const kx = canvas.width / el.clientWidth;
    const ky = canvas.height / el.clientHeight;
    const out = Math.min(1024, Math.round(s * kx));
    const cv = document.createElement("canvas");
    cv.width = out;
    cv.height = out;
    const ctx = cv.getContext("2d");
    if (!ctx) throw new Error("Browser tidak bisa membuat gambar dari peta.");
    // Salin di dalam event render: buffer WebGL masih berisi frame ini (tanpa preserveDrawingBuffer).
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("Gagal mengambil gambar peta.")), 5000);
      map.once("render", () => {
        try {
          ctx.drawImage(canvas, x0 * kx, y0 * ky, s * kx, s * ky, 0, 0, out, out);
          clearTimeout(t);
          resolve();
        } catch (e) {
          clearTimeout(t);
          reject(e instanceof Error ? e : new Error("Gagal menyalin peta."));
        }
      });
      map.triggerRepaint();
    });
    const blob = await new Promise<Blob | null>((resolve) => cv.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) throw new Error("Gagal membuat gambar dari peta.");
    const nw = map.unproject([x0, y0]);
    const se = map.unproject([x0 + s, y0 + s]);
    return { blob, west: nw.lng, north: nw.lat, east: se.lng, south: se.lat, frame: { x: x0, y: y0, s } };
  }

  async function detect(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setErr(null);
    setResult(null);
    setOverlay([]);
    try {
      const shot = await capture();
      const form = new FormData();
      form.append("file", shot.blob, "peta.jpg");
      form.append("text", t);
      form.append("west", String(shot.west));
      form.append("south", String(shot.south));
      form.append("east", String(shot.east));
      form.append("north", String(shot.north));
      const res = await api.mapDetect(form);
      // Peta dikunci selama proses, jadi pemetaan piksel -> koordinat masih sama dengan saat tangkapan.
      const map = mapRef.current;
      const [ymin, xmin, ymax, xmax] = res.prediction.box;
      const { x, y, s } = shot.frame;
      const at = (bx: number, by: number) => {
        const ll = map!.unproject([x + (bx / 1000) * s, y + (by / 1000) * s]);
        return [ll.lng, ll.lat];
      };
      const ring = [at(xmin, ymin), at(xmax, ymin), at(xmax, ymax), at(xmin, ymax)];
      ring.push(ring[0]);
      const color = colorFor(res.prediction.label);
      setOverlay([{ type: "Feature", properties: { color }, geometry: { type: "Polygon", coordinates: [ring] } }]);
      const c = map!.unproject([x + (((xmin + xmax) / 2) / 1000) * s, y + (((ymin + ymax) / 2) / 1000) * s]);
      setResult({ image: res.image, pred: res.prediction, center: [c.lat, c.lng] });
      onSaved();
    } catch (e2) {
      if (e2 instanceof ApiError && e2.status === 401) onUnauthorized();
      else setErr(e2 instanceof Error ? e2.message : "Terjadi kesalahan.");
    } finally {
      setBusy(false);
    }
  }

  function clearResult() {
    setResult(null);
    setOverlay([]);
  }

  const widthM = metersAcross(side, view.lat, view.zoom);
  const tooFar = view.zoom < MIN_GOOD_ZOOM;
  const box4 = result?.pred.box as Box | undefined;

  return (
    <div className="mapdetect">
      <div className="md-stage" ref={box}>
        <div ref={mapEl} className="md-map" />

        <div className="md-search">
          <form onSubmit={searchPlace} className="md-search-form">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari tempat (mis. Pelabuhan Tanjung Priok)" aria-label="Cari tempat" />
            <button type="submit" className="secondary small" disabled={searching || !q.trim()}>
              {searching ? "…" : "Cari"}
            </button>
            <button type="button" className="ghost" onClick={locateMe} title="Pakai lokasiku" aria-label="Pakai lokasiku">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3.2" />
                <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
              </svg>
            </button>
          </form>
          {(places.length > 0 || placeMsg) && (
            <ul className="md-places">
              {places.map((p) => (
                <li key={`${p.lat},${p.lon}`}>
                  <button type="button" onClick={() => flyTo(p.lon, p.lat)}>
                    {p.name}
                  </button>
                </li>
              ))}
              {placeMsg && <li className="md-place-msg">{placeMsg}</li>}
            </ul>
          )}
        </div>

        <div className="md-frame" aria-hidden="true">
          <div className={`md-frame-box${busy ? " scan" : ""}`} style={{ width: side, height: side }}>
            <span className="md-frame-tag">
              Area tangkapan · ±{fmtMeters(widthM)}
            </span>
          </div>
        </div>
        {busy && <div className="md-lock" />}
        {!ready && <div className="md-loading hint">Memuat peta…</div>}
      </div>

      <section className="md-dock">
        {tooFar && (
          <p className="md-warn">
            Zoom {view.zoom.toFixed(1).replace(".", ",")} terlalu jauh: objek akan terlalu kecil bagi model. Dekatkan peta sampai zoom {MIN_GOOD_ZOOM} atau lebih.
          </p>
        )}
        <form onSubmit={detect} className="md-form">
          <label className="field grow">
            <span>Apa yang dicari di dalam bingkai? (bahasa Inggris)</span>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Contoh: A white ship near the harbor" maxLength={500} />
          </label>
          <button type="submit" disabled={busy || !text.trim() || !ready}>
            {busy ? "Model sedang mencari…" : "Deteksi di area ini"}
          </button>
        </form>
        <div className="chips">
          {config.examples.map((ex) => (
            <button key={ex.id} type="button" className="chip" title={ex.text} onClick={() => setText(ex.text)}>
              <i style={{ background: colorFor(ex.id) }} />
              {ex.id}
            </button>
          ))}
        </div>
        {err && <p className="error">{err}</p>}
        {result && (
          <div className="md-result">
            <div>
              <strong>{result.pred.label ?? "Objek"}</strong>
              <span className="hint">
                {" "}
                · pusat {result.center[0].toFixed(5)}, {result.center[1].toFixed(5)} · confidence {fmtPct(result.pred.confidence)}
              </span>
              {box4 && <p className="hint">Kotak dan hasilnya sudah tersimpan di riwayat akunmu. Periksa dulu: model selalu menjawab walau objeknya tidak ada.</p>}
            </div>
            <div className="actions">
              <button type="button" className="secondary small" onClick={() => onOpenImage(result.image, result.pred.id)}>
                Buka di ruang kerja
              </button>
              <button type="button" className="ghost" onClick={clearResult}>
                Bersihkan
              </button>
            </div>
          </div>
        )}
        <p className="hint md-note">
          Yang dikirim ke model hanya isi bingkai putih, sebagai gambar persegi. Geser dan zoom peta untuk memilih area. Citra: Esri World Imagery (periksa
          ketentuan penggunaannya untuk pemakaian di luar tugas kuliah).
        </p>
      </section>
    </div>
  );
}
