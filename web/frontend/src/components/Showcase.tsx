import { useEffect, useState } from "react";
import { api } from "../api";
import type { Highlight } from "../types";
import { colorFor, fmtIou } from "../util";

const TYPE_MS = 30;
const T0 = 500;

function box(b: [number, number, number, number]) {
  const [ymin, xmin, ymax, xmax] = b;
  return { left: `${xmin / 10}%`, top: `${ymin / 10}%`, width: `${(xmax - xmin) / 10}%`, height: `${(ymax - ymin) / 10}%` };
}

function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Satu adegan: kalimat diketik -> model "menganalisis" (pemindaian) -> kotak prediksi -> ground truth + skor. */
function Scene({ h, t }: { h: Highlight; t: number }) {
  const text = h.query_text;
  const typed = Math.max(0, Math.min(text.length, Math.floor((t - T0) / TYPE_MS)));
  const typedEnd = T0 + text.length * TYPE_MS;
  const scanStart = typedEnd + 450;
  const scanEnd = scanStart + 1500;
  const showBox = t >= scanEnd;
  const showGt = t >= scanEnd + 900;
  const showResult = t >= scanEnd + 350;
  const thinking = t >= scanStart && t < scanEnd;
  const scanY = thinking ? ((t - scanStart) / (scanEnd - scanStart)) * 100 : 0;
  const color = colorFor(h.label);

  return (
    <>
      <div className="sc-field">
        <span className="sc-label">DESKRIPSI</span>
        <span className="sc-typed">
          {text.slice(0, typed)}
          {(typed < text.length || t < scanStart) && <span className="caret" />}
        </span>
      </div>

      <div className="sc-stage">
        <img src={h.image.url} alt={`Citra satelit ${h.image.title}`} />
        {thinking && <span className="sc-scan" style={{ top: `${scanY}%` }} />}
        {showGt && h.gt_box && (
          <div className="bbox gt sc-in" style={box(h.gt_box)}>
            <span className="bbox-tag gt-tag">ground truth</span>
          </div>
        )}
        {showBox && (
          <div className="bbox sc-in" style={{ ...box(h.box), borderColor: color, color }}>
            <span className="bbox-tag" style={{ background: color }}>
              {h.label ?? "objek"}
            </span>
          </div>
        )}
      </div>

      <div className="sc-result">
        {thinking && (
          <span className="sc-think">
            <span className="dots" aria-label="Model sedang menganalisis">
              <i />
              <i />
              <i />
            </span>
            Model menganalisis citra…
          </span>
        )}
        {showResult && (
          <div className="sc-found sc-in">
            <span className="dot" style={{ background: color }} />
            <strong>{h.label}</strong>
            <span className="muted-s">[{h.box.map((v) => Math.round(v)).join(", ")}]</span>
            {h.iou != null && (
              <span className="iou-pill" style={{ color: `hsl(${Math.round(h.iou * 120)} 65% 62%)` }} title="Kesesuaian dengan kotak ground truth">
                IoU {fmtIou(h.iou)}
              </span>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export default function Showcase({ onOpen }: { onOpen: (imageId: number, predId: number) => void }) {
  const [items, setItems] = useState<Highlight[]>([]);
  const [i, setI] = useState(0);
  const [t, setT] = useState(0);
  const [paused, setPaused] = useState(false);
  const still = reducedMotion();

  useEffect(() => {
    api
      .dataset()
      .then((d) => setItems(d.best.filter((h) => h.gt_box).slice(0, 5)))
      .catch(() => setItems([]));
  }, []);

  const cur = items[i] ?? null;
  const textLen = cur ? cur.query_text.length : 0;
  const total = T0 + textLen * TYPE_MS + 450 + 1500 + 900 + 4200;

  useEffect(() => {
    if (!cur || still) return;
    if (paused) return;
    const id = setInterval(() => setT((v) => v + 50), 50);
    return () => clearInterval(id);
  }, [cur, still, paused]);

  useEffect(() => {
    if (cur && t > total) {
      setT(0);
      setI((v) => (v + 1) % items.length);
    }
  }, [t, total, cur, items.length]);

  if (!cur) return null;
  const time = still ? 1e9 : t;

  return (
    <section className="showcase" aria-label="Contoh hasil nyata" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="sc-top">
        <span className="sc-badge">
          <i /> Data uji nyata · model fine-tuned
        </span>
      </div>
      <Scene key={cur.id} h={cur} t={time} />
      <div className="sc-foot">
        <span className="hint">
          {cur.image.title} · kelas {cur.label}
        </span>
        <div className="sc-dots" role="tablist" aria-label="Pilih contoh">
          {items.map((h, k) => (
            <button
              key={h.id}
              type="button"
              role="tab"
              aria-selected={k === i}
              aria-label={`Contoh ${k + 1}`}
              className={k === i ? "on" : ""}
              onClick={() => {
                setI(k);
                setT(0);
              }}
            />
          ))}
        </div>
        <button type="button" className="link" onClick={() => onOpen(cur.image.id, cur.id)}>
          Buka di ruang kerja
        </button>
      </div>
    </section>
  );
}
