import { useState } from "react";
import type { FormEvent } from "react";
import type { AppConfig, Box, ImageItem, ManualPrediction, Prediction, PredictionPatch } from "../types";
import { boxToPx, colorFor, fmtIou, fmtPct } from "../util";

interface Props {
  image: ImageItem;
  config: AppConfig;
  preds: Prediction[];
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  busy: boolean;
  onPredict: (text: string) => Promise<boolean>;
  onUpdate: (id: number, patch: PredictionPatch) => Promise<boolean>;
  onDelete: (id: number) => Promise<void>;
  drawMode: boolean;
  setDrawMode: (v: boolean) => void;
  draft: Box | null;
  onSaveDraft: (body: ManualPrediction) => Promise<boolean>;
  onCancelDraft: () => void;
  /** Data contoh bersama: hasil boleh dilihat, tidak boleh dicari/diubah. */
  readOnly?: boolean;
}

export default function PredictionPanel(p: Props) {
  const [text, setText] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t || p.busy) return;
    if (await p.onPredict(t)) setText("");
  }

  const ro = !!p.readOnly;
  return (
    <div className="panel-body">
      {ro && (
        <p className="hint card center">
          Ini data contoh bersama, jadi hanya bisa dilihat. Untuk mencari objek, unggah gambarmu sendiri atau pilih lokasi di menu Peta.
        </p>
      )}
      {!ro && (
      <form onSubmit={submit} className="stack">
        <label className="field">
          <span>Deskripsi objek yang dicari (bahasa Inggris)</span>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Contoh: A white ship near the harbor"
            maxLength={500}
          />
        </label>
        <div className="chips">
          {p.config.examples.map((ex) => (
            <button key={ex.id} type="button" className="chip" title={ex.text} onClick={() => setText(ex.text)}>
              <i style={{ background: colorFor(ex.id) }} />
              {ex.id}
            </button>
          ))}
        </div>
        <button type="submit" disabled={p.busy || !text.trim()}>
          {p.busy ? "Model sedang mencari…" : "Cari objek"}
        </button>
        <p className="hint">
          Model menunjuk satu kotak per deskripsi, dan selalu menjawab walau objeknya tidak ada. Periksa hasilnya
          dengan confidence dan mata Anda, lalu ubah atau hapus kalau perlu.
        </p>
      </form>
      )}

      {!ro && (
      <>
      <div className="section-head">
        <h3>Kotak manual</h3>
        <button
          type="button"
          className={`ghost${p.drawMode ? " on" : ""}`}
          onClick={() => {
            p.setDrawMode(!p.drawMode);
            if (p.drawMode) p.onCancelDraft();
          }}
        >
          {p.drawMode ? "Selesai menggambar" : "Gambar kotak"}
        </button>
      </div>
      {p.draft && <DraftForm image={p.image} box={p.draft} onSave={p.onSaveDraft} onCancel={p.onCancelDraft} />}
      </>
      )}

      <div className="section-head">
        <h3>Hasil tersimpan ({p.preds.length})</h3>
      </div>
      {p.preds.length === 0 ? (
        <p className="hint card center">Belum ada prediksi. Tulis deskripsi di atas lalu klik “Cari objek”.</p>
      ) : (
        <ul className="rows">
          {p.preds.map((pr) => (
            <Row
              key={pr.id}
              pred={pr}
              image={p.image}
              selected={pr.id === p.selectedId}
              onSelect={() => p.onSelect(pr.id === p.selectedId ? null : pr.id)}
              onUpdate={p.onUpdate}
              onDelete={p.onDelete}
              readOnly={ro}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function DraftForm({
  image,
  box,
  onSave,
  onCancel,
}: {
  image: ImageItem;
  box: Box;
  onSave: (b: ManualPrediction) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [text, setText] = useState("");
  const [label, setLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [x1, y1, x2, y2] = boxToPx(box, image.width, image.height);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setSaving(true);
    await onSave({ query_text: text.trim(), label: label.trim() || null, box });
    setSaving(false);
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <p className="hint">
        Kotak baru: ({x1}, {y1}) – ({x2}, {y2}) px
      </p>
      <label className="field">
        <span>Deskripsi</span>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Contoh: Gudang atap biru" autoFocus />
      </label>
      <label className="field">
        <span>Label (opsional)</span>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Contoh: warehouse" />
      </label>
      <div className="actions">
        <button type="submit" disabled={saving || !text.trim()}>
          Simpan kotak
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          Batal
        </button>
      </div>
    </form>
  );
}

function Row({
  pred,
  image,
  selected,
  onSelect,
  onUpdate,
  onDelete,
  readOnly,
}: {
  readOnly: boolean;
  pred: Prediction;
  image: ImageItem;
  selected: boolean;
  onSelect: () => void;
  onUpdate: (id: number, patch: PredictionPatch) => Promise<boolean>;
  onDelete: (id: number) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(pred.query_text);
  const [label, setLabel] = useState(pred.label ?? "");
  const [note, setNote] = useState(pred.note ?? "");
  const [box, setBox] = useState(pred.box.map(String));
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [x1, y1, x2, y2] = boxToPx(pred.box, image.width, image.height);
  const color = colorFor(pred.label);

  function open() {
    setText(pred.query_text);
    setLabel(pred.label ?? "");
    setNote(pred.note ?? "");
    setBox(pred.box.map(String));
    setErr(null);
    setEditing(true);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const nums = box.map((v) => Number(v));
    const [ymin, xmin, ymax, xmax] = nums;
    if (!text.trim()) return setErr("Deskripsi tidak boleh kosong.");
    if (nums.some((n) => !Number.isFinite(n) || n < 0 || n > 1000)) return setErr("Koordinat kotak harus 0–1000.");
    if (ymin >= ymax || xmin >= xmax) return setErr("Nilai min harus lebih kecil dari max.");
    setSaving(true);
    const ok = await onUpdate(pred.id, {
      query_text: text.trim(),
      label: label.trim() || null,
      note: note.trim() || null,
      box: [ymin, xmin, ymax, xmax],
    });
    setSaving(false);
    if (ok) setEditing(false);
    else setErr("Gagal menyimpan. Lihat pesan di atas.");
  }

  if (editing) {
    return (
      <li className="row editing">
        <form className="stack" onSubmit={save}>
          <label className="field">
            <span>Deskripsi</span>
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
          </label>
          <div className="grid2">
            <label className="field">
              <span>Label</span>
              <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={100} />
            </label>
            <label className="field">
              <span>Catatan</span>
              <input value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          </div>
          <div className="grid4">
            {["ymin", "xmin", "ymax", "xmax"].map((name, i) => (
              <label className="field" key={name}>
                <span>{name}</span>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  step="any"
                  value={box[i]}
                  onChange={(e) => setBox(box.map((v, j) => (j === i ? e.target.value : v)))}
                />
              </label>
            ))}
          </div>
          <p className="hint">Koordinat 0–1000 relatif terhadap gambar. Mengubah kotak menandainya sebagai koreksi manual.</p>
          {err && <p className="error">{err}</p>}
          <div className="actions">
            <button type="submit" disabled={saving}>
              Simpan
            </button>
            <button type="button" className="secondary" onClick={() => setEditing(false)}>
              Batal
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className={`row${selected ? " selected" : ""}`} onClick={onSelect}>
      <div className="row-top">
        <i className="dot" style={{ background: color }} />
        <strong className="row-title">{pred.query_text}</strong>
        <span className={`badge ${pred.source}`}>{pred.source === "model" ? "model" : "manual"}</span>
      </div>
      <div className="row-meta">
        {pred.label && <span>{pred.label}</span>}
        {pred.iou != null ? <span>IoU {fmtIou(pred.iou)}</span> : <span>conf {fmtPct(pred.confidence)}</span>}
        <span>
          ({x1}, {y1}) – ({x2}, {y2}) px
        </span>
      </div>
      {pred.note && <p className="row-note">{pred.note}</p>}
      {!readOnly && (
      <div className="row-actions" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="ghost" onClick={open}>
          Ubah
        </button>
        <button
          type="button"
          className="ghost danger"
          onClick={() => {
            if (window.confirm("Hapus prediksi ini?")) void onDelete(pred.id);
          }}
        >
          Hapus
        </button>
      </div>
      )}
    </li>
  );
}
