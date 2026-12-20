import { useState } from "react";
import type { FormEvent } from "react";
import { api, ApiError } from "../api";
import type { ImageItem } from "../types";
import { fmtBytes, fmtDate, thumb } from "../util";

interface Props {
  items: ImageItem[];
  total: number;
  loading: boolean;
  error: string | null;
  q: string;
  onQ: (v: string) => void;
  onOpen: (img: ImageItem) => void;
  onChanged: () => void;
  onUnauthorized: () => void;
}

type Filter = "all" | "mine" | "seed";
const isSeed = (i: ImageItem) => (i.description ?? "").startsWith("[seed]");

function Row({ img, onOpen, onChanged, onFail }: { img: ImageItem; onOpen: () => void; onChanged: () => void; onFail: (e: unknown) => void }) {
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const [title, setTitle] = useState(img.title);
  const [desc, setDesc] = useState(img.description ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setErr("Judul tidak boleh kosong.");
    setBusy(true);
    setErr(null);
    try {
      await api.updateImage(img.id, { title: title.trim(), description: desc.trim() || null });
      setMode("view");
      onChanged();
    } catch (e2) {
      if (e2 instanceof ApiError && e2.status === 401) onFail(e2);
      else setErr(e2 instanceof Error ? e2.message : "Gagal menyimpan.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setErr(null);
    try {
      await api.deleteImage(img.id);
      onChanged();
    } catch (e2) {
      if (e2 instanceof ApiError && e2.status === 401) onFail(e2);
      else setErr(e2 instanceof Error ? e2.message : "Gagal menghapus.");
      setBusy(false);
    }
  }

  return (
    <li className="hrow">
      <img src={thumb(img.url, 160)} alt="" loading="lazy" />
      <div className="hrow-main">
        {mode === "edit" ? (
          <form className="stack" onSubmit={save}>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} aria-label="Judul" autoFocus />
            <textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Catatan" aria-label="Catatan" />
            <div className="actions">
              <button type="submit" disabled={busy}>
                {busy ? "Menyimpan…" : "Simpan"}
              </button>
              <button type="button" className="secondary" disabled={busy} onClick={() => setMode("view")}>
                Batal
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="hrow-title">
              <strong>{img.title}</strong>
              {isSeed(img) && <span className="badge model">contoh</span>}
              {img.bounds && <span className="badge manual">georef</span>}
            </div>
            <div className="row-meta">
              <span>{fmtDate(img.created_at)}</span>
              <span>
                {img.width}×{img.height} · {fmtBytes(img.size_bytes)}
              </span>
              <span>{img.prediction_count} prediksi</span>
            </div>
            {img.description && !isSeed(img) && <p className="row-note">{img.description}</p>}
          </>
        )}
        {err && <p className="error">{err}</p>}
      </div>
      {mode !== "edit" && (
        <div className="hrow-actions">
          {mode === "delete" ? (
            <>
              <span className="hint">Hapus gambar dan {img.prediction_count} prediksinya?</span>
              <button type="button" className="danger" disabled={busy} onClick={() => void remove()}>
                {busy ? "Menghapus…" : "Ya, hapus"}
              </button>
              <button type="button" className="secondary" disabled={busy} onClick={() => setMode("view")}>
                Batal
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={onOpen}>
                Buka
              </button>
              <button type="button" className="secondary" onClick={() => setMode("edit")}>
                Ubah
              </button>
              <button type="button" className="ghost danger" onClick={() => setMode("delete")}>
                Hapus
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

export default function HistoryPage({ items, total, loading, error, q, onQ, onOpen, onChanged, onUnauthorized }: Props) {
  const [filter, setFilter] = useState<Filter>("all");
  const rows = items.filter((i) => (filter === "all" ? true : filter === "seed" ? isSeed(i) : !isSeed(i)));

  return (
    <div className="ranking">
      <div className="ranking-head">
        <div>
          <h2>Riwayat gambar</h2>
          <p className="hint">Semua deteksi di akunmu, terbaru di atas. Buka, ubah judul dan catatan, atau hapus.</p>
        </div>
      </div>

      <div className="toolbar">
        <input type="search" value={q} onChange={(e) => onQ(e.target.value)} placeholder="Cari judul atau catatan…" aria-label="Cari" />
        <div className="seg">
          {(
            [
              ["all", "Semua"],
              ["mine", "Unggahan saya"],
              ["seed", "Contoh"],
            ] as [Filter, string][]
          ).map(([k, label]) => (
            <button key={k} type="button" className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      <p className="hint">{loading ? "Memuat…" : `${rows.length} ditampilkan dari ${total} gambar`}</p>

      <ul className="history">
        {rows.map((img) => (
          <Row key={img.id} img={img} onOpen={() => onOpen(img)} onChanged={onChanged} onFail={onUnauthorized} />
        ))}
      </ul>
      {!loading && rows.length === 0 && (
        <div className="card center">
          <p>{q || filter !== "all" ? "Tidak ada gambar yang cocok." : "Belum ada gambar."}</p>
        </div>
      )}
    </div>
  );
}
