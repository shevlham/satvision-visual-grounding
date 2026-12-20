import { useEffect, useState } from "react";
import { api, ApiError } from "../api";
import type { Dataset, Highlight } from "../types";
import PredCard from "./PredCard";

interface Props {
  onOpen: (imageId: number, predId: number) => void;
  onUnauthorized: () => void;
}

function Section({ title, tone, hint, items, onOpen }: { title: string; tone: string; hint: string; items: Highlight[]; onOpen: Props["onOpen"] }) {
  return (
    <section className="rank-section">
      <div>
        <h3 className={tone}>
          {title} <span className="count">{items.length}</span>
        </h3>
        <p className="hint">{hint}</p>
      </div>
      <div className="rank-grid">
        {items.map((h, i) => (
          <PredCard
            key={h.id}
            h={h}
            metric="iou"
            tone={tone === "good-title" ? "good" : tone === "bad-title" ? "bad" : "plain"}
            rank={tone === "plain-title" ? undefined : i + 1}
            onOpen={() => onOpen(h.image.id, h.id)}
          />
        ))}
      </div>
    </section>
  );
}

export default function DatasetPage({ onOpen, onUnauthorized }: Props) {
  const [data, setData] = useState<Dataset | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .dataset()
      .then(setData)
      .catch((e) => (e instanceof ApiError && e.status === 401 ? onUnauthorized() : setError(e instanceof Error ? e.message : "Gagal memuat dataset.")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="ranking">
      <div className="ranking-head">
        <div>
          <h2>Dataset contoh</h2>
          <p className="hint">
            Cuplikan dari 1000 sampel uji DIOR-RSVG yang dievaluasi pada model fine-tuned. Kotak berwarna = prediksi model,
            putus-putus = ground truth. Ini data uji, bukan data latih.
          </p>
        </div>
        {data && <span className="pill">{data.total} sampel</span>}
      </div>

      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="hint">Memuat…</p>}
      {data && data.total === 0 && (
        <div className="card center">
          <p>Dataset contoh belum diisi.</p>
          <p className="hint">Jalankan: docker compose exec api python -m app.seed --download</p>
        </div>
      )}
      {data && data.total > 0 && (
        <>
          <Section title="Acak" tone="plain-title" hint="Contoh yang dipilih acak (seed tetap), campuran hasil bagus dan buruk." items={data.random} onOpen={onOpen} />
          <Section title="Terbaik" tone="good-title" hint="IoU tertinggi di antara contoh." items={data.best} onOpen={onOpen} />
          <Section title="Terburuk" tone="bad-title" hint="IoU terendah; banyak yang 0 karena kotak meleset sama sekali." items={data.worst} onOpen={onOpen} />
        </>
      )}
    </div>
  );
}
