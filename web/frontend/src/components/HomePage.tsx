import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { api, ApiError } from "../api";
import type { AppConfig, ImageItem, Stats } from "../types";
import { colorFor, fmtBytes } from "../util";
import Showcase from "./Showcase";

export type View = "home" | "map" | "workspace" | "history" | "ranking" | "dataset" | "models";

interface Props {
  config: AppConfig;
  onOpenImage: (img: ImageItem, predId: number | null) => void;
  onNavigate: (v: View) => void;
  onListChanged: () => void;
  onUnauthorized: () => void;
}

export default function HomePage({ config, onOpenImage, onNavigate, onListChanged, onUnauthorized }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"" | "upload" | "predict">("");
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<ImageItem | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function pick(f: File | null | undefined) {
    setErr(null);
    setSaved(null);
    if (!f) return;
    if (!/^image\/(jpeg|png)$/.test(f.type) && !/\.(jpe?g|png)$/i.test(f.name)) return setErr("Format harus JPG, JPEG, atau PNG.");
    if (f.size > config.max_upload_mb * 1024 * 1024) return setErr(`Ukuran maksimal ${config.max_upload_mb} MB (berkas ini ${fmtBytes(f.size)}).`);
    setFile(f);
  }

  function fail(e: unknown, fallback: string) {
    if (e instanceof ApiError && e.status === 401) onUnauthorized();
    else setErr(e instanceof Error ? e.message : fallback);
  }

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (busy) return;
    if (!file) return setErr("Lampirkan gambar dulu (tombol + atau seret ke sini).");
    if (!text.trim()) return setErr("Tulis deskripsi objek yang dicari.");
    setErr(null);
    setSaved(null);

    setBusy("upload");
    let img: ImageItem;
    try {
      const form = new FormData();
      form.append("file", file);
      img = await api.createImage(form);
      onListChanged();
    } catch (e2) {
      setBusy("");
      return fail(e2, "Gagal mengunggah.");
    }

    setBusy("predict");
    try {
      const p = await api.predict(img.id, text.trim());
      onOpenImage(img, p.id);
    } catch (e2) {
      setSaved(img); // gambar sudah tersimpan; deteksi bisa diulang dari ruang kerja
      fail(e2, "Deteksi gagal.");
    } finally {
      setBusy("");
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submit();
    }
  }

  const [stats, setStats] = useState<Stats | null>(null);
  const tryRef = useRef<HTMLElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    api.stats().then(setStats).catch(() => setStats(null));
  }, []);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = tryRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return setSeen(true);
    // aktif saat bagian ini sudah masuk cukup jauh dari tepi bawah layar; mati lagi saat keluar, jadi animasi bisa berulang
    const io = new IntersectionObserver(([e]) => setSeen(!!e && e.isIntersecting), { threshold: 0.2, rootMargin: "0px 0px -12% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  function startDetect() {
    tryRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => area.current?.focus({ preventScroll: true }), 400);
  }

  const ready = !!file && !!text.trim() && busy === "";

  return (
    <div className="home">
      <section className="hero">
        <div className="hero-left">
          <span className="eyebrow">VISUAL GROUNDING · CITRA SATELIT · GIS</span>
          <h1>Temukan objek di citra satelit hanya dengan menulis kalimat.</h1>
          <p className="hero-p">
            SatVision GIS menandai lokasi objek (kapal, bandara, lapangan, jembatan, dan 16 kelas DIOR-RSVG lainnya) dari deskripsi bahasa alami.
            Hasilnya berupa bounding box yang tersimpan, bisa dikoreksi, ditampilkan di peta, dan diekspor sebagai GeoJSON.
          </p>
          <div className="hero-cta">
            <button type="button" className="primary" onClick={startDetect}>
              Mulai deteksi
            </button>
            <button type="button" className="ghost" onClick={() => onNavigate("map")}>
              Deteksi dari peta
            </button>
            <button type="button" className="ghost" onClick={() => onNavigate("models")}>
              Lihat performa model
            </button>
          </div>
          {stats && (
            <dl className="hero-stats">
              <div>
                <dt>Gambar</dt>
                <dd>{stats.images}</dd>
              </div>
              <div>
                <dt>Prediksi</dt>
                <dd>{stats.predictions}</dd>
              </div>
              <div>
                <dt>Oleh model</dt>
                <dd>{stats.model_predictions}</dd>
              </div>
              <div>
                <dt>Koreksi manual</dt>
                <dd>{stats.manual_predictions}</dd>
              </div>
            </dl>
          )}
        </div>
        <div className="hero-right">
          <Showcase onOpen={(imageId, predId) => void openPred(imageId, predId)} />
        </div>
        <button type="button" className="scroll-cue" onClick={startDetect}>
          <span>Gulir untuk mencoba</span>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </section>

      <section className={`try reveal${seen ? " in" : ""}`} ref={tryRef}>
        <div className="try-head">
          <h2>Coba dengan gambarmu</h2>
          <p>Lampirkan citra satelit (JPG, JPEG, PNG), jelaskan objeknya dalam bahasa Inggris, lalu tekan Enter.</p>
        </div>

      <form
        className={`composer${drag ? " drag" : ""}`}
        onSubmit={(e) => void submit(e)}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          pick(e.dataTransfer?.files?.[0]);
        }}
      >
        {file && preview && (
          <div className="attach">
            <img src={preview} alt="" />
            <div className="attach-text">
              <strong>{file.name}</strong>
              <span>{fmtBytes(file.size)}</span>
            </div>
            <button type="button" className="ghost" onClick={() => setFile(null)} aria-label="Hapus lampiran">
              ✕
            </button>
          </div>
        )}
        <textarea
          ref={area}
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          placeholder="mis. the ship in the middle (bahasa Inggris)"
          maxLength={500}
          aria-label="Deskripsi objek"
        />
        <div className="composer-bar">
          <button type="button" className="icon-btn" onClick={() => input.current?.click()} aria-label="Lampirkan gambar" title="Lampirkan gambar JPG, JPEG, atau PNG">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
          <input ref={input} type="file" hidden accept=".jpg,.jpeg,.png,image/jpeg,image/png" onChange={(e) => pick(e.target.files?.[0])} />
          <span className="composer-hint">JPG · JPEG · PNG · maks {config.max_upload_mb} MB</span>
          <button type="submit" className="send" disabled={!ready} aria-label="Unggah dan deteksi" title="Unggah & deteksi">
            {busy ? (
              <span className="spin" />
            ) : (
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
            )}
          </button>
        </div>
      </form>

      {busy && <p className="hint ">{busy === "upload" ? "Mengunggah gambar…" : "Model sedang mencari objek…"}</p>}
      {err && <p className="error ">{err}</p>}
      {saved && (
        <p className="hint ">
          Gambar sudah tersimpan.{" "}
          <button type="button" className="ghost" onClick={() => onOpenImage(saved, null)}>
            Buka di ruang kerja
          </button>
        </p>
      )}

      <div className="chips">
        {config.examples.slice(0, 6).map((ex) => (
          <button key={ex.id} type="button" className="chip" onClick={() => setText(ex.text)} title={ex.text}>
            <i style={{ background: colorFor(ex.id) }} />
            {ex.text}
          </button>
        ))}
      </div>
      </section>

      <div className="foot-links">
        <button type="button" className="link" onClick={() => onNavigate("models")}>
          Performa model
        </button>
        <button type="button" className="link" onClick={() => onNavigate("dataset")}>
          Dataset contoh
        </button>
        <button type="button" className="link" onClick={() => onNavigate("ranking")}>
          Peringkat deteksi
        </button>
      </div>
    </div>
  );

  async function openPred(imageId: number, predId: number) {
    try {
      onOpenImage(await api.image(imageId), predId);
    } catch (e) {
      fail(e, "Gagal membuka gambar.");
    }
  }
}
