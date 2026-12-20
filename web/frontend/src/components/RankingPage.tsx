import { useEffect, useState } from "react";
import { api, ApiError } from "../api";
import type { Highlights, Metric } from "../types";
import PredCard from "./PredCard";

interface Props {
  onOpen: (imageId: number, predId: number) => void;
  onUnauthorized: () => void;
}

const LIMIT = 6;

export default function RankingPage({ onOpen, onUnauthorized }: Props) {
  const [metric, setMetric] = useState<Metric>("iou");
  const [picked, setPicked] = useState(false);
  const [data, setData] = useState<Highlights | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setData(null);
    setError(null);
    api
      .highlights(metric, LIMIT)
      .then((d) => {
        if (!alive) return;
        // Belum ada data evaluasi: tampilkan skor confidence dari prediksi model, kecuali pengguna memilih sendiri.
        if (metric === "iou" && d.total === 0 && !picked) setMetric("confidence");
        else setData(d);
      })
      .catch((e) => {
        if (!alive) return;
        if (e instanceof ApiError && e.status === 401) onUnauthorized();
        else setError(e instanceof Error ? e.message : "Gagal memuat peringkat.");
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metric]);

  function choose(m: Metric) {
    setPicked(true);
    setMetric(m);
  }

  const empty = data !== null && data.total === 0;

  return (
    <div className="ranking">
      <div className="ranking-head">
        <div>
          <h2>Peringkat hasil deteksi</h2>
          <p className="hint">
            {metric === "iou"
              ? "Diurutkan dari IoU terhadap ground truth (data evaluasi). Kotak berwarna = prediksi model, putus-putus = ground truth."
              : "Diurutkan dari confidence model (heuristik dari logprob, bukan akurasi sebenarnya). Kotak manual tidak ikut."}
          </p>
        </div>
        <div className="seg">
          <button type="button" className={metric === "iou" ? "on" : ""} onClick={() => choose("iou")}>
            IoU
          </button>
          <button type="button" className={metric === "confidence" ? "on" : ""} onClick={() => choose("confidence")}>
            Confidence
          </button>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="hint">Memuat…</p>}

      {empty && (
        <div className="card center">
          <p>{metric === "iou" ? "Belum ada data dengan ground truth." : "Belum ada prediksi dari model."}</p>
          <p className="hint">
            {metric === "iou"
              ? "Isi contoh data evaluasi dengan: docker compose exec api python -m app.seed --download"
              : "Unggah gambar, lalu jalankan pencarian teks di ruang kerja."}
          </p>
        </div>
      )}

      {data && !empty && (
        <>
          <p className="hint">Dari {data.total} prediksi yang punya skor.</p>
          <section className="rank-section">
            <h3 className="good-title">Terbaik</h3>
            <div className="rank-grid">
              {data.best.map((h, i) => (
                <PredCard key={h.id} h={h} rank={i + 1} metric={metric} tone="good" onOpen={() => onOpen(h.image.id, h.id)} />
              ))}
            </div>
          </section>
          <section className="rank-section">
            <h3 className="bad-title">Terendah</h3>
            <div className="rank-grid">
              {data.worst.map((h, i) => (
                <PredCard key={h.id} h={h} rank={i + 1} metric={metric} tone="bad" onOpen={() => onOpen(h.image.id, h.id)} />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
