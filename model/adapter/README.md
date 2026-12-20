# Adapter LoRA: Gemma 4 12B untuk DIOR-RSVG

Adapter LoRA hasil fine-tuning `google/gemma-4-12B-it` untuk *visual grounding* citra penginderaan jauh:
diberi citra dan kalimat deskripsi objek (bahasa Inggris), model mengeluarkan satu bounding box.

| Item | Nilai |
|---|---|
| Model dasar | `google/gemma-4-12B-it` (dimuat 4-bit NF4, double quantization, compute bf16) |
| Metode | QLoRA (PEFT 0.22.0) |
| LoRA | r = 16, alpha = 32, dropout 0,05; modul q, k, v, o, gate, up, down |
| Parameter terlatih | 65.568.768 (0,545% dari 12,03 miliar) |
| Data latih | 1.512 sampel DIOR-RSVG (189 langkah, batch efektif 8, LR 1e-4); rencana 4.000 sampel terpotong batas 6 jam Kaggle |
| Perangkat latih | Kaggle, GPU 2x T4 |
| Evaluasi | 1.000 sampel acak dari 7.500 data uji (`random.seed(42)`), decoding greedy |

## Hasil (1.000 sampel uji)

| Konfigurasi | Acc@0.5 | mIoU | cumIoU |
|---|---|---|---|
| Fine-tuned, NF4 + adapter (Kaggle) | 59,1 | 53,21 | 66,02 |
| Fine-tuned, GGUF Q4_K_M + adapter (laptop, dipakai web) | 58,2 | 52,54 | 66,64 |

## Berkas
- `adapter_config.json`: konfigurasi LoRA (ada di folder ini).
- `adapter_model.safetensors`: bobot (sekitar 262 MB), diunduh dari **GitHub Releases** repo ini dan ditaruh di folder ini.
  Berkas ini sengaja tidak masuk repo (`.gitignore`).

## Memuat adapter

```python
from transformers import AutoProcessor, AutoModelForImageTextToText, BitsAndBytesConfig
from peft import PeftModel
import torch

bnb = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4",
                         bnb_4bit_use_double_quant=True, bnb_4bit_compute_dtype=torch.bfloat16)
base = AutoModelForImageTextToText.from_pretrained(
    "google/gemma-4-12B-it", quantization_config=bnb, device_map="auto", dtype=torch.bfloat16)
model = PeftModel.from_pretrained(base, "model/adapter").eval()
processor = AutoProcessor.from_pretrained("google/gemma-4-12B-it")
```

Prompt dan format jawaban yang dipakai saat pelatihan ada di `model/training/gemma4_qlora_dior_kaggle.ipynb` (bagian 4).

## Batasan
Dilatih dengan data sedikit (1.512 sampel) dan dievaluasi pada 1.000 dari 7.500 sampel uji, sehingga galat sampling sekitar ±3 poin.
Objek kecil dan deskripsi posisi yang longgar (mis. "on the upper right") sering menghasilkan kotak yang salah.
Adapter hanya diuji pada DIOR-RSVG (800x800 piksel, 20 kelas).
