export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface ImageItem {
  id: number;
  title: string;
  description: string | null;
  url: string;
  width: number;
  height: number;
  size_bytes: number;
  format: string;
  bounds: Bounds | null;
  prediction_count: number;
  /** Data contoh bersama: hanya bisa dilihat. */
  read_only: boolean;
  created_at: string;
  updated_at: string;
}

/** [ymin, xmin, ymax, xmax] dalam skala 0-1000 relatif terhadap gambar (format keluaran model). */
export type Box = [number, number, number, number];

export interface Prediction {
  id: number;
  image_id: number;
  query_text: string;
  label: string | null;
  box: Box;
  confidence: number | null;
  /** Ground truth + IoU: hanya ada pada data seed hasil evaluasi. */
  gt_box: Box | null;
  iou: number | null;
  source: "model" | "manual";
  note: string | null;
  raw_output: string | null;
  created_at: string;
  updated_at: string;
}

export interface AppConfig {
  model: string;
  examples: { id: string; text: string }[];
  storage: "cloudinary" | "local";
  auth_required: boolean;
  auth_mode: "google" | "token" | "none";
  google_client_id: string | null;
  max_upload_mb: number;
}

export interface User {
  id: number;
  email: string;
  name: string | null;
  picture: string | null;
}

export interface MapDetectResult {
  image: ImageItem;
  prediction: Prediction;
}

export interface ImagePatch {
  title?: string;
  description?: string | null;
  bounds?: Bounds | null;
}

export interface PredictionPatch {
  query_text?: string;
  label?: string | null;
  note?: string | null;
  box?: Box;
}

export interface ManualPrediction {
  query_text: string;
  label?: string | null;
  note?: string | null;
  box: Box;
}

export type Metric = "iou" | "confidence";

export interface Highlight extends Prediction {
  image: { id: number; title: string; url: string; width: number; height: number };
}

export interface Highlights {
  metric: Metric;
  total: number;
  best: Highlight[];
  worst: Highlight[];
}

export interface Dataset {
  total: number;
  random: Highlight[];
  best: Highlight[];
  worst: Highlight[];
}

export interface Stats {
  images: number;
  predictions: number;
  model_predictions: number;
  manual_predictions: number;
  seed_images: number;
}

export interface Health {
  status: string;
  database: "up" | "down";
  model: { state: "up" | "no_adapter" | "down"; name: string; available?: string[] };
}
