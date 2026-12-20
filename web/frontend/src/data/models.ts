/**
 * Hasil perbandingan 4 model pada DIOR-RSVG (1000 sampel uji yang sama, seed 42). EDIT FILE INI untuk memperbarui grafik.
 * Satuan: persen. `null` = belum ada hasil (ditampilkan sebagai "–", bukan nol).
 */
export const METRICS = ["Acc@0.5", "Acc@0.7", "Acc@0.9", "mIoU", "cumIoU"] as const;
export type MetricName = (typeof METRICS)[number];

export interface ModelResult {
  id: string;
  name: string;
  short: string;
  /** "uji sendiri" = dihitung dari 1000 sampel uji; "belum ada hasil" = belum pernah selesai dijalankan. */
  origin: "uji sendiri" | "belum ada hasil";
  /** Model yang dipakai aplikasi web ini. */
  deployed?: boolean;
  note: string;
  values: Record<MetricName, number | null>;
}

export const MODELS: ModelResult[] = [
  {
    id: "qwen3vl",
    name: "Qwen3-VL 8B zero-shot",
    short: "Qwen3-VL 8B",
    origin: "uji sendiri",
    note: "Tanpa fine-tuning, fp16 di Kaggle (GPU T4 x2). 1 dari 1000 jawaban gagal dibaca (0,1%).",
    values: { "Acc@0.5": 53.4, "Acc@0.7": 41.6, "Acc@0.9": 18.3, mIoU: 50.37, cumIoU: 54.36 },
  },
  {
    id: "gemma-zs",
    name: "Gemma 4 12B zero-shot",
    short: "Gemma 4 12B",
    origin: "uji sendiri",
    note: "Tanpa fine-tuning. Menjadi pembanding (baseline) untuk selisih di grafik.",
    values: { "Acc@0.5": 42.7, "Acc@0.7": 29.5, "Acc@0.9": 8.8, mIoU: 40.57, cumIoU: 49.57 },
  },
  {
    id: "gemma-ft",
    name: "Gemma 4 12B fine-tuned",
    short: "Fine-tuned",
    origin: "uji sendiri",
    note: "QLoRA 189 langkah pada DIOR-RSVG; dievaluasi di Kaggle (GPU T4 x2).",
    values: { "Acc@0.5": 59.1, "Acc@0.7": 46.1, "Acc@0.9": 20.4, mIoU: 53.21, cumIoU: 66.02 },
  },
  {
    id: "gemma-ft-q4",
    name: "Gemma 4 12B fine-tuned Q4",
    short: "Fine-tuned Q4",
    origin: "uji sendiri",
    deployed: true,
    note: "GGUF Q4_K_M + adapter LoRA, dijalankan dengan llama.cpp. Inilah model yang dipakai web ini. 998 dari 1000 jawaban terbaca; 2 sisanya dihitung IoU 0.",
    values: { "Acc@0.5": 58.2, "Acc@0.7": 45.3, "Acc@0.9": 20.2, mIoU: 52.54, cumIoU: 66.64 },
  },
];
