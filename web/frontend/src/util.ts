import type { Bounds, Box } from "./types";

const PALETTE = [
  "#5b8cff", "#34d399", "#f6b445", "#f472b6", "#a78bfa", "#22d3ee",
  "#fb923c", "#a3e635", "#f87171", "#2dd4bf", "#e879f9", "#facc15",
];

/** Warna stabil per label (label yang sama selalu warna yang sama). */
export function colorFor(key: string | null | undefined): string {
  const s = (key ?? "objek").toLowerCase();
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

/** Thumbnail ringan untuk URL Cloudinary; URL lain dipakai apa adanya. */
export function thumb(url: string, w = 240): string {
  return url.includes("/upload/") ? url.replace("/upload/", `/upload/w_${w},c_fill,q_auto,f_auto/`) : url;
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function fmtDate(iso: string): string {
  // Server mengirim waktu UTC tanpa penanda zona.
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  return d.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

export function fmtIou(v: number | null): string {
  return v == null ? "–" : v.toFixed(2);
}

export function fmtPct(v: number | null): string {
  return v == null ? "–" : `${Math.round(v * 100)}%`;
}

/** [ymin,xmin,ymax,xmax] (0-1000) -> [x1,y1,x2,y2] piksel gambar asli. */
export function boxToPx(box: Box, width: number, height: number): [number, number, number, number] {
  const [ymin, xmin, ymax, xmax] = box;
  return [
    Math.round((xmin / 1000) * width),
    Math.round((ymin / 1000) * height),
    Math.round((xmax / 1000) * width),
    Math.round((ymax / 1000) * height),
  ];
}

/** Cincin poligon [lon, lat] tertutup (pemetaan linier; gambar menghadap utara tanpa rotasi). */
export function boxToRing(box: Box, b: Bounds): number[][] {
  const [ymin, xmin, ymax, xmax] = box;
  const lon = (x: number) => b.west + (x / 1000) * (b.east - b.west);
  const lat = (y: number) => b.north - (y / 1000) * (b.north - b.south);
  const ring = [
    [lon(xmin), lat(ymin)],
    [lon(xmax), lat(ymin)],
    [lon(xmax), lat(ymax)],
    [lon(xmin), lat(ymax)],
  ];
  return [...ring, ring[0]];
}
