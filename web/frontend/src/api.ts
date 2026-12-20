import type {
  Health,
  AppConfig, Dataset, MapDetectResult, User, Highlights, ImageItem, Metric, ImagePatch, ManualPrediction, Prediction, PredictionPatch, Stats,
} from "./types";

const TOKEN_KEY = "satvision.token";

export function getToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setToken(t: string): void {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* penyimpanan browser tidak tersedia */
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    const d = body?.detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d)) return d.map((e: { msg?: string }) => e.msg ?? "").filter(Boolean).join("; ");
  } catch {
    /* bukan JSON */
  }
  return `Permintaan gagal (HTTP ${res.status}).`;
}

function authHeaders(base?: HeadersInit): Headers {
  const h = new Headers(base);
  const t = getToken();
  if (t) h.set("Authorization", `Bearer ${t}`);
  return h;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = authHeaders(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers });
  } catch {
    throw new ApiError(0, "Tidak bisa menghubungi server.");
  }
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const api = {
  health: () => request<Health>("/api/health"),
  googleLogin: (credential: string) =>
    request<{ token: string; user: User }>("/api/auth/google", json("POST", { credential })),
  me: () => request<User>("/api/auth/me"),
  mapDetect: (form: FormData) => request<MapDetectResult>("/api/map/detect", { method: "POST", body: form }),
  config: () => request<AppConfig>("/api/config"),

  images: (q = "") =>
    request<{ items: ImageItem[]; total: number }>(`/api/images?limit=200${q ? `&q=${encodeURIComponent(q)}` : ""}`),
  dataset: () => request<Dataset>("/api/dataset?best=8&worst=8&rand=20"),
  stats: () => request<Stats>("/api/stats"),
  image: (id: number) => request<ImageItem>(`/api/images/${id}`),
  highlights: (metric: Metric, limit = 6) => request<Highlights>(`/api/highlights?metric=${metric}&limit=${limit}`),
  createImage: (form: FormData) => request<ImageItem>("/api/images", { method: "POST", body: form }),
  updateImage: (id: number, patch: ImagePatch) => request<ImageItem>(`/api/images/${id}`, json("PATCH", patch)),
  deleteImage: (id: number) => request<void>(`/api/images/${id}`, { method: "DELETE" }),

  predictions: (imageId: number) => request<Prediction[]>(`/api/images/${imageId}/predictions`),
  predict: (imageId: number, text: string) =>
    request<Prediction>(`/api/images/${imageId}/predict`, json("POST", { text })),
  createPrediction: (imageId: number, body: ManualPrediction) =>
    request<Prediction>(`/api/images/${imageId}/predictions`, json("POST", body)),
  updatePrediction: (id: number, patch: PredictionPatch) =>
    request<Prediction>(`/api/predictions/${id}`, json("PATCH", patch)),
  deletePrediction: (id: number) => request<void>(`/api/predictions/${id}`, { method: "DELETE" }),
};

/** Unduh hasil ekspor (lewat fetch supaya header token ikut terkirim). */
export async function downloadExport(imageId: number, fmt: "geojson" | "json" | "csv"): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`/api/images/${imageId}/export?format=${fmt}`, { headers: authHeaders() });
  } catch {
    throw new ApiError(0, "Tidak bisa menghubungi server.");
  }
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  const blob = await res.blob();
  const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `gambar-${imageId}.${fmt}`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);
}
