import { useState } from "react";
import type { CSSProperties } from "react";
import { METRICS, MODELS } from "../data/models";
import type { MetricName, ModelResult } from "../data/models";
import { PER_CLASS_FT, PER_CLASS_Q4, PER_CLASS_QWEN } from "../data/perclass";

// Slot 1-4 palet kategorikal (mode gelap); sudah lolos validator pada permukaan gelap.
const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05"];

const fmt = (v: number | null, d = 1) => (v == null ? "–" : v.toFixed(d).replace(".", ","));
const sign = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1).replace(".", ",")}`;

const BASE = MODELS.find((m) => m.id === "gemma-zs") as ModelResult;
const TUNED = MODELS.find((m) => m.deployed) as ModelResult;

function Headline({ metric }: { metric: MetricName }) {
  const a = BASE.values[metric];
  const b = TUNED.values[metric];
  if (a == null || b == null) return null;
  return (
    <div className="kpi">
      <span className="kpi-label">{metric}</span>
      <div className="kpi-main">
        <strong>{fmt(b)}</strong>
        <span className="kpi-delta">{sign(b - a)} poin</span>
      </div>
      <span className="kpi-sub">zero-shot {fmt(a)} → fine-tuned Q4 {fmt(b)}</span>
    </div>
  );
}

function Leaderboard({ metric }: { metric: MetricName }) {
  const rows = MODELS.map((m, idx) => ({ m, idx, v: m.values[metric] }));
  // Urut menurun; yang belum ada angkanya di bawah.
  rows.sort((p, q) => (q.v ?? -1) - (p.v ?? -1));
  return (
    <ol className="lb" aria-label={`Peringkat model berdasarkan ${metric}`}>
      {rows.map(({ m, idx, v }) => {
        const delta = v != null && m.id !== BASE.id && BASE.values[metric] != null ? v - (BASE.values[metric] as number) : null;
        return (
          <li key={m.id} className="lb-row">
            <div className="lb-name">
              <i style={{ background: SERIES[idx] }} />
              <div>
                <strong>{m.name}</strong>
                <span>
                  {m.origin === "uji sendiri" ? "uji sendiri" : "belum ada hasil"}
                  {m.deployed && <em className="live-badge">dipakai di web</em>}
                </span>
              </div>
            </div>
            <div className="lb-track" role="img" aria-label={`${m.name}: ${v == null ? "belum ada data" : fmt(v) + " persen"}`}>
              {v == null ? (
                <span className="lb-empty">belum ada data</span>
              ) : (
                <span
                  className="lb-bar"
                  style={{ width: `${v}%`, "--c": SERIES[idx] } as CSSProperties}
                />
              )}
            </div>
            <div className="lb-val">
              <strong>{v == null ? "–" : `${fmt(v)}%`}</strong>
              {delta != null && <span className={`chip-delta${delta >= 0 ? " up" : " down"}`}>{sign(delta)}</span>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function PerClass() {
  const [key, setKey] = useState<"miou" | "acc50">("miou");
  const [which, setWhich] = useState<"q4" | "ft" | "qwen">("q4");
  const rows = [...(which === "q4" ? PER_CLASS_Q4 : which === "qwen" ? PER_CLASS_QWEN : PER_CLASS_FT)].sort((a, b) => b[key] - a[key]);
  const avg = rows.reduce((s, r) => s + r[key] * r.n, 0) / rows.reduce((s, r) => s + r.n, 0);
  return (
    <section className="card panel-card">
      <div className="panel-card-head">
        <div>
          <h3>Performa per kelas</h3>
          <p className="hint">
            {which === "q4" ? "Gemma 4 12B fine-tuned Q4 (model web)" : which === "qwen" ? "Qwen3-VL 8B zero-shot" : "Gemma 4 12B fine-tuned"}, 1000 sampel uji. Garis putus-putus = rata-rata berbobot ({fmt(avg)}%).
          </p>
        </div>
        <div className="seg">
          <button type="button" className={which === "q4" ? "on" : ""} onClick={() => setWhich("q4")}>
            Q4
          </button>
          <button type="button" className={which === "ft" ? "on" : ""} onClick={() => setWhich("ft")}>
            Fine-tuned
          </button>
          <button type="button" className={which === "qwen" ? "on" : ""} onClick={() => setWhich("qwen")}>
            Qwen3-VL
          </button>
        </div>
        <div className="seg">
          <button type="button" className={key === "miou" ? "on" : ""} onClick={() => setKey("miou")}>
            mIoU
          </button>
          <button type="button" className={key === "acc50" ? "on" : ""} onClick={() => setKey("acc50")}>
            Acc@0.5
          </button>
        </div>
      </div>
      <ol className="pc">
        {rows.map((r) => (
          <li key={r.name}>
            <span className="pc-name">{r.name}</span>
            <div className="pc-track" role="img" aria-label={`${r.name}: ${fmt(r[key])} persen dari ${r.n} sampel`}>
              <span className="pc-bar" style={{ width: `${r[key]}%` }} />
              <span className="pc-avg" style={{ left: `${avg}%` }} />
            </div>
            <span className="pc-val">{fmt(r[key])}%</span>
            <span className="pc-n">n={r.n}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function ModelsPage() {
  const [metric, setMetric] = useState<MetricName>("Acc@0.5");
  const [table, setTable] = useState(false);

  return (
    <div className="page-col">
      <div className="page-head">
        <div>
          <h2>Performa model</h2>
          <p className="hint">Visual grounding pada DIOR-RSVG: seberapa tepat kotak prediksi menimpa kotak sebenarnya (dalam persen).</p>
        </div>
      </div>

      <div className="kpis">
        <Headline metric="Acc@0.5" />
        <Headline metric="mIoU" />
        <Headline metric="cumIoU" />
      </div>

      <section className="card panel-card">
        <div className="panel-card-head">
          <div>
            <h3>Perbandingan model</h3>
            <p className="hint">Chip = selisih terhadap Gemma 4 12B zero-shot. Semua angka dihitung pada 1000 sampel uji yang sama. Model tanpa hasil ditandai “belum ada data”, bukan nol.</p>
          </div>
          <div className="seg">
            <button type="button" className={!table ? "on" : ""} onClick={() => setTable(false)}>
              Grafik
            </button>
            <button type="button" className={table ? "on" : ""} onClick={() => setTable(true)}>
              Tabel
            </button>
          </div>
        </div>

        {!table ? (
          <>
            <div className="metric-tabs" role="tablist" aria-label="Pilih metrik">
              {METRICS.map((m) => (
                <button key={m} type="button" role="tab" aria-selected={metric === m} className={metric === m ? "on" : ""} onClick={() => setMetric(m)}>
                  {m}
                </button>
              ))}
            </div>
            <Leaderboard metric={metric} />
          </>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Model</th>
                  {METRICS.map((m) => (
                    <th key={m}>{m}</th>
                  ))}
                  <th>Asal</th>
                </tr>
              </thead>
              <tbody>
                {MODELS.map((m: ModelResult) => (
                  <tr key={m.id}>
                    <td>{m.name}{m.deployed ? " (dipakai di web)" : ""}</td>
                    {METRICS.map((k) => (
                      <td key={k}>{fmt(m.values[k])}</td>
                    ))}
                    <td>{m.origin}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <ul className="notes">
          {MODELS.map((m) => (
            <li key={m.id}>
              <strong>{m.name}.</strong> {m.note}
            </li>
          ))}
        </ul>
      </section>

      <PerClass />

      <p className="hint">
        Acc@t = persentase prediksi dengan IoU ≥ t. mIoU = rata-rata IoU. cumIoU = total irisan dibagi total gabungan. Ubah angka di{" "}
        <code>frontend/src/data/models.ts</code>.
      </p>
    </div>
  );
}
