import { useEffect, useState } from "react";
import { api } from "../api";
import type { Health } from "../types";

type Level = "ok" | "warn" | "down" | "wait";

const POLL_MS = 15000;

function describe(h: Health | null, unreachable: boolean): { level: Level; label: string; rows: [string, string][] } {
  if (unreachable) return { level: "down", label: "Server terputus", rows: [["API", "tidak terhubung"]] };
  if (!h) return { level: "wait", label: "Memeriksa…", rows: [] };
  const m = h.model.state;
  const rows: [string, string][] = [
    ["API", "terhubung"],
    ["Database", h.database === "up" ? "terhubung" : "bermasalah"],
    ["Model", m === "up" ? `siap (${h.model.name})` : m === "no_adapter" ? `adapter "${h.model.name}" belum dimuat` : "vLLM tidak terhubung"],
  ];
  if (h.database !== "up") return { level: "down", label: "Database bermasalah", rows };
  if (m === "up") return { level: "ok", label: "Terhubung", rows };
  return { level: "warn", label: m === "no_adapter" ? "Adapter belum siap" : "Model offline", rows };
}

/** Indikator koneksi: hijau = API + database + model siap, kuning = model belum siap, merah = server tidak terjangkau. */
export default function StatusPill() {
  const [h, setH] = useState<Health | null>(null);
  const [unreachable, setUnreachable] = useState(false);

  useEffect(() => {
    let alive = true;
    const tick = () =>
      api
        .health()
        .then((v) => alive && (setH(v), setUnreachable(false)))
        .catch(() => alive && setUnreachable(true));
    tick();
    const id = setInterval(tick, POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const s = describe(h, unreachable);
  const title = s.rows.map(([k, v]) => `${k}: ${v}`).join("\n");
  return (
    <span className={`conn ${s.level}`} title={title} role="status" aria-live="polite">
      <i />
      <span>{s.label}</span>
    </span>
  );
}
