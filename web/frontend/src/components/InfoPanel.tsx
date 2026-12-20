import { useState } from "react";
import type { FormEvent } from "react";
import type { ImageItem, ImagePatch } from "../types";
import { fmtBytes, fmtDate } from "../util";

interface Props {
  image: ImageItem;
  onSave: (patch: ImagePatch) => Promise<boolean>;
  onDelete: () => Promise<void>;
  onExport: (fmt: "geojson" | "json" | "csv") => Promise<void>;
  readOnly?: boolean;
}

export default function InfoPanel({ image, onSave, onDelete, onExport, readOnly = false }: Props) {
  const b = image.bounds;
  const [title, setTitle] = useState(image.title);
  const [desc, setDesc] = useState(image.description ?? "");
  const [bounds, setBounds] = useState([b?.west, b?.south, b?.east, b?.north].map((v) => (v == null ? "" : String(v))));
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!title.trim()) return setErr("Judul tidak boleh kosong.");
    const filled = bounds.filter((v) => v.trim() !== "").length;
    let next: ImagePatch["bounds"];
    if (filled === 0) {
      next = null;
    } else if (filled < 4) {
      return setErr("Isi keempat batas koordinat atau kosongkan semuanya.");
    } else {
      const [west, south, east, north] = bounds.map(Number);
      if ([west, south, east, north].some((n) => !Number.isFinite(n))) return setErr("Batas koordinat harus berupa angka.");
      if (west < -180 || east > 180 || south < -90 || north > 90) return setErr("Rentang: lon −180..180, lat −90..90.");
      if (west >= east || south >= north) return setErr("West harus < east dan south harus < north.");
      next = { west, south, east, north };
    }
    setSaving(true);
    const ok = await onSave({ title: title.trim(), description: desc.trim() || null, bounds: next });
    setSaving(false);
    if (!ok) setErr("Gagal menyimpan. Lihat pesan di atas.");
  }

  const names = ["West (lon kiri)", "South (lat bawah)", "East (lon kanan)", "North (lat atas)"];

  return (
    <div className="panel-body">
      <form className="stack" onSubmit={save}>
       <fieldset disabled={readOnly} className="bare">
        <label className="field">
          <span>Judul</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
        </label>
        <label className="field">
          <span>Catatan</span>
          <textarea rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Lokasi, tanggal akuisisi, sumber…" />
        </label>

        <div className="section-head">
          <h3>Koordinat gambar (opsional)</h3>
        </div>
        <div className="grid2">
          {names.map((n, i) => (
            <label className="field" key={n}>
              <span>{n}</span>
              <input
                type="number"
                step="any"
                value={bounds[i]}
                onChange={(e) => setBounds(bounds.map((v, j) => (j === i ? e.target.value : v)))}
              />
            </label>
          ))}
        </div>
        <p className="hint">
          Derajat desimal (EPSG:4326). Dianggap menghadap utara tanpa rotasi. Kalau diisi, tab Peta aktif dan GeoJSON
          bisa diekspor; akurasi lokasinya hanya sebaik angka yang Anda isi.
        </p>
        {err && <p className="error">{err}</p>}
        {!readOnly && (
          <button type="submit" disabled={saving}>
            Simpan perubahan
          </button>
        )}
       </fieldset>
      </form>

      <div className="section-head">
        <h3>Ekspor</h3>
      </div>
      <div className="actions wrap">
        <button type="button" className="secondary" onClick={() => void onExport("json")}>
          JSON (piksel)
        </button>
        <button type="button" className="secondary" onClick={() => void onExport("csv")}>
          CSV
        </button>
        <button
          type="button"
          className="secondary"
          disabled={!image.bounds}
          title={image.bounds ? "" : "Isi koordinat gambar dulu"}
          onClick={() => void onExport("geojson")}
        >
          GeoJSON
        </button>
      </div>

      <div className="section-head">
        <h3>Detail berkas</h3>
      </div>
      <dl className="kv">
        <dt>Ukuran</dt>
        <dd>
          {image.width} × {image.height} px · {image.format.toUpperCase()} · {fmtBytes(image.size_bytes)}
        </dd>
        <dt>Dibuat</dt>
        <dd>{fmtDate(image.created_at)}</dd>
        <dt>Diubah</dt>
        <dd>{fmtDate(image.updated_at)}</dd>
      </dl>

      {!readOnly && (
      <div className="danger-zone">
        <button
          type="button"
          className="danger"
          onClick={() => {
            if (window.confirm(`Hapus gambar “${image.title}” beserta ${image.prediction_count} prediksinya? Tindakan ini tidak bisa dibatalkan.`))
              void onDelete();
          }}
        >
          Hapus gambar
        </button>
      </div>
      )}
    </div>
  );
}
