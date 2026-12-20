import { useRef, useState } from "react";
import type { PointerEvent as RPointerEvent } from "react";
import type { Box, ImageItem, Prediction } from "../types";
import { colorFor } from "../util";

interface Props {
  image: ImageItem;
  preds: Prediction[];
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  drawMode: boolean;
  draft: Box | null;
  onDraft: (box: Box) => void;
}

interface Drag {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const clamp = (v: number) => Math.min(1000, Math.max(0, v));

function style(box: Box) {
  const [ymin, xmin, ymax, xmax] = box;
  return {
    left: `${xmin / 10}%`,
    top: `${ymin / 10}%`,
    width: `${(xmax - xmin) / 10}%`,
    height: `${(ymax - ymin) / 10}%`,
  };
}

export default function Viewer({ image, preds, selectedId, onSelect, drawMode, draft, onDraft }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  const point = (e: RPointerEvent<HTMLDivElement>): [number, number] => {
    const r = frame.current!.getBoundingClientRect();
    return [clamp(((e.clientX - r.left) / r.width) * 1000), clamp(((e.clientY - r.top) / r.height) * 1000)];
  };

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (!drawMode) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = point(e);
    setDrag({ x0: x, y0: y, x1: x, y1: y });
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const [x, y] = point(e);
    setDrag({ ...drag, x1: x, y1: y });
  };
  const up = () => {
    if (!drag) return;
    const ymin = Math.min(drag.y0, drag.y1);
    const ymax = Math.max(drag.y0, drag.y1);
    const xmin = Math.min(drag.x0, drag.x1);
    const xmax = Math.max(drag.x0, drag.x1);
    setDrag(null);
    if (ymax - ymin >= 5 && xmax - xmin >= 5) {
      onDraft([Math.round(ymin), Math.round(xmin), Math.round(ymax), Math.round(xmax)]);
    }
  };

  const live: Box | null = drag
    ? [Math.min(drag.y0, drag.y1), Math.min(drag.x0, drag.x1), Math.max(drag.y0, drag.y1), Math.max(drag.x0, drag.x1)]
    : null;

  return (
    <div className="viewer-stage" onClick={() => onSelect(null)}>
      <div
        ref={frame}
        className={`viewer-frame${drawMode ? " drawing" : ""}`}
        style={{
          aspectRatio: `${image.width} / ${image.height}`,
          width: `min(100%, calc(var(--stage-h) * ${image.width / image.height}))`,
        }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onClick={(e) => e.stopPropagation()}
      >
        <img src={image.url} alt={image.title} draggable={false} />
        {preds.map((p) => {
          const color = colorFor(p.label);
          return (
            <div
              key={p.id}
              className={`bbox${p.id === selectedId ? " selected" : ""}`}
              style={{ ...style(p.box), borderColor: color, color }}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(p.id);
              }}
            >
              <span className="bbox-tag" style={{ background: color }}>
                {p.query_text}
              </span>
            </div>
          );
        })}
        {preds.map((p) =>
          p.id === selectedId && p.gt_box ? (
            <div key={`gt-${p.id}`} className="bbox gt" style={style(p.gt_box)}>
              <span className="bbox-tag gt-tag">ground truth</span>
            </div>
          ) : null
        )}
        {draft && <div className="bbox draft" style={style(draft)} />}
        {live && <div className="bbox draft" style={style(live)} />}
      </div>
      {drawMode && <div className="viewer-hint">Tarik di atas gambar untuk menggambar kotak</div>}
    </div>
  );
}
