# Model: Gemma 4 12B + LoRA untuk DIOR-RSVG

```
training/    gemma4_qlora_dior_kaggle.ipynb  notebook fine-tuning dan evaluasi (Kaggle, GPU 2x T4), lengkap dengan keluaran
evaluation/  qwen3vl_zeroshot_EXCERPT.py     ringkasan kode Qwen3-VL 8B zero-shot (bukan skrip utuh)
             eval_local_EXCERPT.py           ringkasan eval_local.py untuk model Q4_K_M di laptop (bukan skrip utuh)
serving/     start_model.bat                 menjalankan llama-server + Tailscale Funnel di Windows
results/     finetuned_test_1000.csv         hasil per sampel (1.000 sampel uji, model fine-tuned NF4)
             finetuned_per_category.csv      ringkasan per kelas
             train_loss.csv                  loss pelatihan (189 langkah)
adapter/     adapter_config.json, README.md  konfigurasi adapter LoRA (bobot tidak disertakan)
```

## Ringkasan pengaturan
- Basis: `google/gemma-4-12B-it`, 4-bit NF4 + double quant (compute bf16).
- LoRA r=16, alpha=32, dropout 0,05 pada q, k, v, o, gate, up, down; 65.568.768 parameter terlatih (0,545%).
- Data latih 1.512 sampel (189 langkah, batch efektif 8, LR 1e-4), dihentikan batas 6 jam Kaggle.
- Evaluasi: 1.000 sampel dari 7.500 data uji (`random.seed(42)`), decoding greedy.

## Menjalankan model untuk web
1. Konversi basis dan adapter ke GGUF, lalu taruh di `C:\llama\models`: `gemma-4-12b-it-Q4_K_M.gguf`, `mmproj-gemma-4-12b-it-bf16.gguf`, `adapter-gemma4-dior.gguf`.
2. Jalankan `serving/start_model.bat`. Skrip menanyakan API key (tidak disimpan di berkas) dan membuka Tailscale Funnel.
3. Isi `VLLM_BASE_URL`, `VLLM_API_KEY`, `VLLM_LORA_NAME` di `.env` server web (lihat `web/.env.example`).

## Unduh adapter (bobot LoRA)
Bobot adapter (`adapter_model.safetensors`, sekitar 262 MB) ada di **GitHub Releases**, bukan di folder repo.

1. Buka tab **Releases** repo ini, unduh `adapter_model.safetensors` dari rilis `v1.0`:
   `https://github.com/shevlham/satvision-visual-grounding/releases/tag/v1.0`
2. Taruh di `model/adapter/`, di samping `adapter_config.json`, sehingga strukturnya:

```
model/adapter/
  adapter_config.json
  adapter_model.safetensors
```

Berkas ini diabaikan oleh `.gitignore` (`*.safetensors`), jadi tidak akan ikut ter-commit.

## Yang belum ada di repo ini
- Notebook Gemma 4 12B zero-shot (belum tersedia saat repo disusun).
- `eval_local.py` dan notebook Qwen3-VL versi asli utuh (yangV ada hanya ringkasan, berkas bertanda `_EXCERPT`).
- Bobot adapter ada di GitHub Releases (lihat bagian di atas), tidak di folder repo.
- Perintah konversi ke GGUF.
