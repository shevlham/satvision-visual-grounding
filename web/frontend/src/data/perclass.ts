/** Hasil per kelas pada 1000 sampel uji. Persen. */
export interface ClassResult {
  name: string;
  n: number;
  miou: number;
  acc50: number;
}

/** Gemma 4 12B fine-tuned (Kaggle, finetuned_per_category.csv). */
export const PER_CLASS_FT: ClassResult[] = [
  { name: "harbor", n: 23, miou: 31.3, acc50: 26.1 },
  { name: "bridge", n: 68, miou: 34.9, acc50: 39.7 },
  { name: "overpass", n: 64, miou: 38.1, acc50: 42.2 },
  { name: "windmill", n: 72, miou: 41.5, acc50: 34.7 },
  { name: "vehicle", n: 205, miou: 43.3, acc50: 53.7 },
  { name: "Expressway-toll-station", n: 36, miou: 44.7, acc50: 50.0 },
  { name: "tenniscourt", n: 49, miou: 49.3, acc50: 53.1 },
  { name: "basketballcourt", n: 35, miou: 54.7, acc50: 54.3 },
  { name: "storagetank", n: 25, miou: 57.3, acc50: 64.0 },
  { name: "Expressway-Service-area", n: 29, miou: 58.6, acc50: 69.0 },
  { name: "trainstation", n: 25, miou: 59.2, acc50: 56.0 },
  { name: "groundtrackfield", n: 55, miou: 61.4, acc50: 70.9 },
  { name: "dam", n: 20, miou: 62.3, acc50: 70.0 },
  { name: "airport", n: 29, miou: 66.5, acc50: 75.9 },
  { name: "chimney", n: 24, miou: 67.0, acc50: 75.0 },
  { name: "baseballfield", n: 92, miou: 67.1, acc50: 72.8 },
  { name: "ship", n: 46, miou: 68.0, acc50: 78.3 },
  { name: "stadium", n: 28, miou: 70.9, acc50: 82.1 },
  { name: "golffield", n: 36, miou: 75.2, acc50: 80.6 },
  { name: "airplane", n: 39, miou: 80.1, acc50: 89.7 }
];

/** Gemma 4 12B fine-tuned Q4 (llama.cpp lokal, dihitung dari adapter_1000.json). */
export const PER_CLASS_Q4: ClassResult[] = [
  { name: "bridge", n: 68, miou: 33.4, acc50: 38.2 },
  { name: "overpass", n: 64, miou: 38.1, acc50: 40.6 },
  { name: "windmill", n: 72, miou: 39.2, acc50: 30.6 },
  { name: "harbor", n: 23, miou: 40.1, acc50: 34.8 },
  { name: "vehicle", n: 205, miou: 42.6, acc50: 54.6 },
  { name: "Expressway-toll-station", n: 36, miou: 42.7, acc50: 47.2 },
  { name: "trainstation", n: 25, miou: 50.3, acc50: 48.0 },
  { name: "tenniscourt", n: 49, miou: 52.4, acc50: 55.1 },
  { name: "basketballcourt", n: 35, miou: 54.3, acc50: 51.4 },
  { name: "Expressway-Service-area", n: 29, miou: 54.5, acc50: 62.1 },
  { name: "dam", n: 20, miou: 58.5, acc50: 60.0 },
  { name: "ship", n: 46, miou: 61.3, acc50: 69.6 },
  { name: "storagetank", n: 25, miou: 61.5, acc50: 68.0 },
  { name: "groundtrackfield", n: 55, miou: 63.3, acc50: 74.5 },
  { name: "baseballfield", n: 92, miou: 65.5, acc50: 69.6 },
  { name: "airport", n: 29, miou: 68.5, acc50: 82.8 },
  { name: "chimney", n: 24, miou: 68.6, acc50: 75.0 },
  { name: "airplane", n: 39, miou: 75.6, acc50: 84.6 },
  { name: "stadium", n: 28, miou: 75.6, acc50: 89.3 },
  { name: "golffield", n: 36, miou: 77.3, acc50: 83.3 },
];

/** Qwen3-VL 8B zero-shot (Kaggle, qwen3vl_zeroshot_per_category.csv). */
export const PER_CLASS_QWEN: ClassResult[] = [
  { name: "windmill", n: 72, miou: 24.9, acc50: 2.8 },
  { name: "overpass", n: 64, miou: 31.0, acc50: 31.2 },
  { name: "bridge", n: 68, miou: 32.7, acc50: 29.4 },
  { name: "harbor", n: 23, miou: 36.9, acc50: 39.1 },
  { name: "Expressway-toll-station", n: 36, miou: 37.8, acc50: 44.4 },
  { name: "vehicle", n: 205, miou: 45.9, acc50: 58.5 },
  { name: "baseballfield", n: 92, miou: 48.5, acc50: 45.7 },
  { name: "trainstation", n: 25, miou: 50.8, acc50: 44.0 },
  { name: "Expressway-Service-area", n: 29, miou: 54.9, acc50: 44.8 },
  { name: "basketballcourt", n: 35, miou: 55.5, acc50: 57.1 },
  { name: "chimney", n: 24, miou: 56.1, acc50: 62.5 },
  { name: "tenniscourt", n: 49, miou: 56.4, acc50: 55.1 },
  { name: "dam", n: 20, miou: 57.1, acc50: 55.0 },
  { name: "ship", n: 46, miou: 63.5, acc50: 73.9 },
  { name: "golffield", n: 36, miou: 63.8, acc50: 63.9 },
  { name: "stadium", n: 28, miou: 70.8, acc50: 82.1 },
  { name: "groundtrackfield", n: 55, miou: 71.7, acc50: 80.0 },
  { name: "storagetank", n: 25, miou: 72.4, acc50: 88.0 },
  { name: "airport", n: 29, miou: 75.3, acc50: 89.7 },
  { name: "airplane", n: 39, miou: 79.1, acc50: 92.3 }
];
