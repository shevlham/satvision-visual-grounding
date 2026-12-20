import type { Highlight, Metric } from "../types";
import { colorFor, fmtIou, fmtPct, thumb } from "../util";

function box(b: [number, number, number, number]) {
  const [ymin, xmin, ymax, xmax] = b;
  return { left: `${xmin / 10}%`, top: `${ymin / 10}%`, width: `${(xmax - xmin) / 10}%`, height: `${(ymax - ymin) / 10}%` };
}

interface Props {
  h: Highlight;
  metric: Metric;
  tone?: "good" | "bad" | "plain";
  rank?: number;
  onOpen: () => void;
}

/** Kartu satu prediksi: gambar + kotak prediksi (berwarna) + ground truth (putus-putus, jika ada) + skor. */
export default function PredCard({ h, metric, tone = "plain", rank, onOpen }: Props) {
  const v = (metric === "iou" ? h.iou : h.confidence) ?? null;
  const color = colorFor(h.label);
  return (
    <button type="button" className={`rank-card ${tone}`} onClick={onOpen} title="Buka di ruang kerja">
      <div className="rank-thumb" style={{ aspectRatio: `${h.image.width} / ${h.image.height}` }}>
        <img src={thumb(h.image.url, 480)} alt="" loading="lazy" />
        {h.gt_box && <div className="bbox gt" style={box(h.gt_box)} />}
        <div className="bbox" style={{ ...box(h.box), borderColor: color, color }} />
        {rank != null && <span className="rank-no">#{rank}</span>}
        {v != null && (
          <span className="rank-score" style={{ background: `hsl(${Math.round(v * 120)} 65% 38%)` }}>
            {metric === "iou" ? `IoU ${fmtIou(v)}` : fmtPct(v)}
          </span>
        )}
      </div>
      <div className="rank-body">
        <p className="rank-text">{h.query_text}</p>
        <div className="row-meta">
          {h.label && (
            <span>
              <i className="dot" style={{ background: color }} /> {h.label}
            </span>
          )}
          <span>{h.image.title}</span>
        </div>
      </div>
    </button>
  );
}
