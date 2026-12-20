# SatVision: Visual Grounding pada Citra Satelit

Tugas besar Visi Komputer, Telkom University. Pengguna menulis deskripsi objek dalam bahasa Inggris (mis. *"The bridge on the upper right"*),
lalu model menandai objek itu pada citra satelit dengan *bounding box*. Repo ini memuat dua bagian:

| Folder | Isi |
|---|---|
| [`web/`](web/) | Aplikasi web **SatVision GIS**: FastAPI + MySQL + Cloudinary (backend), React + Vite + MapLibre (frontend), Docker Compose, Caddy, dan skrip deploy Azure |
| [`model/`](model/) | Notebook fine-tuning QLoRA Gemma 4 12B (Kaggle), skrip evaluasi, skrip menjalankan model di laptop, dan hasil eksperimen |

## Demo online

**https://satvision-sheva.southeastasia.cloudapp.azure.com/**

Login memakai akun Google. Deteksi hanya berjalan ketika laptop yang menjalankan model sedang menyala dan tersambung internet
(model dilayani dari laptop lewat Tailscale Funnel), jadi bila deteksi gagal, kemungkinan model sedang mati. Halaman lain
(riwayat, peringkat, performa) tetap bisa dibuka.

## Hasil singkat (1.000 sampel acak dari 7.500 data uji DIOR-RSVG, seed 42)

| Konfigurasi | Acc@0.5 | Acc@0.7 | Acc@0.9 | mIoU | cumIoU |
|---|---|---|---|---|---|
| Gemma 4 12B zero-shot | 42,7 | 29,5 | 8,8 | 40,57 | 49,57 |
| Qwen3-VL 8B zero-shot | 53,4 | 41,6 | 18,3 | 50,37 | 54,36 |
| Gemma 4 12B fine-tuned (QLoRA, NF4, Kaggle) | 59,1 | 46,1 | 20,4 | 53,21 | 66,02 |
| Gemma 4 12B fine-tuned (Q4_K_M, laptop, dipakai web) | 58,2 | 45,3 | 20,2 | 52,54 | 66,64 |

Selisih 0,9 poin antara NF4 dan Q4_K_M masih dalam galat sampling (sekitar ±3 poin). Fine-tuning hanya memakai 1.512 sampel
(rencana 4.000 terpotong batas 6 jam Kaggle), jadi hasilnya belum tentu optimal.

## Arsitektur singkat

```
Browser (React + MapLibre) -> Caddy (HTTPS) -> Nginx (static + proxy /api) -> FastAPI
FastAPI -> MySQL (data) + Cloudinary (gambar) -> Tailscale Funnel -> llama-server di laptop (Gemma 4 12B Q4_K_M + adapter LoRA)
```

## Menjalankan

- Web (tanpa GPU, mode mock): lihat [`web/README.md`](web/README.md).
- Model di laptop untuk web: lihat [`model/README.md`](model/README.md).

## Keamanan

Jangan commit berkas `.env`, API key, kunci Cloudinary, atau client secret Google. Hanya `web/.env.example` yang boleh masuk repo.
Bobot adapter (`*.safetensors`) dan berkas `*.gguf` tidak ikut karena besar; lihat `model/README.md`.
