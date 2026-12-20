"""
PERINGATAN: ini RINGKASAN (bukan skrip asli utuh) dari notebook Qwen3-VL 8B zero-shot di Kaggle.
Sel dataset/parser/metrik sama persis dengan model/training/gemma4_qlora_dior_kaggle.ipynb
(bagian 2 dan 6). Ganti berkas ini dengan notebook aslinya bila tersedia.
"""
!pip install -q -U "transformers>=4.57" accelerate

SMOKE          = False             # True = uji 5 sampel dulu
MODEL_ID       = "Qwen/Qwen3-VL-8B-Instruct"
SEED           = 42
N_EVAL         = 5 if SMOKE else 1000
MAX_NEW_TOKENS = 128
DTYPE          = torch.float16     # T4 tidak punya bf16 asli (lambat); bf16 sempat 34 detik/sampel

test_data = load_split("test")
random.seed(SEED)
eval_samples = random.sample(test_data, min(1000, len(test_data)))[:N_EVAL]

from transformers import AutoProcessor, AutoModelForImageTextToText
processor = AutoProcessor.from_pretrained(MODEL_ID)
model = AutoModelForImageTextToText.from_pretrained(
    MODEL_ID, dtype=DTYPE, device_map="auto",
    max_memory={0: "9GiB", 1: "14GiB"}).eval()

PROMPT = ("Locate the object described by this referring expression in the remote sensing image: "
          "\"{text}\".\n"
          "Return exactly one bounding box as JSON: "
          "[{{\"bbox_2d\": [x1, y1, x2, y2], \"label\": \"<object>\"}}] "
          "with coordinates normalized to 0-1000.")

def run_one(item):
    img = Image.open(item["image"]).convert("RGB")
    messages = [{"role": "user", "content": [
        {"type": "image", "image": img},
        {"type": "text", "text": PROMPT.format(text=item["text"])}]}]
    inputs = processor.apply_chat_template(messages, add_generation_prompt=True, tokenize=True,
                                           return_dict=True, return_tensors="pt").to(model.device)
    with torch.inference_mode():
        out = model.generate(**inputs, max_new_tokens=MAX_NEW_TOKENS, do_sample=False)
    raw = processor.decode(out[0][inputs["input_ids"].shape[1]:], skip_special_tokens=True)
    return raw, img.size

# Evaluasi: sama dengan A.6, kecuali urutan koordinat Qwen [x1, y1, x2, y2]
#   x1, x2 = sorted((b[0] / 1000 * w, b[2] / 1000 * w))
#   y1, y2 = sorted((b[1] / 1000 * h, b[3] / 1000 * h))
