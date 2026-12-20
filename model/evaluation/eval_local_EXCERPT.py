"""
PERINGATAN: ini RINGKASAN (bukan skrip asli utuh) dari eval_local.py, evaluasi Gemma fine-tuned Q4_K_M
lewat llama-server di laptop. Ganti berkas ini dengan skrip aslinya bila tersedia.
Parameter server pada run 1.000 sampel tidak tercatat (uji awal: -ngl 20 -c 4096).
"""
# dataset dibaca langsung dari Annotations.zip dan JPEGImages.zip
assert len(items) == 38320
idx = [int(i) for i in open(os.path.join(a.data, "test.txt")).read().split()]
test = [items[i] for i in idx]
random.seed(42)
samples = random.sample(test, min(1000, len(test)))[:a.n]      # sampel sama dengan Kaggle

def ask(img_bytes, text):
    b64 = base64.b64encode(img_bytes).decode()
    body = {"messages": [{"role": "user", "content": [
                {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + b64}},
                {"type": "text", "text": PROMPT.format(text=text)}]}],
            "temperature": 0, "max_tokens": a.max_tokens,          # default 512
            "chat_template_kwargs": {"enable_thinking": False}}
    ...

# --resume: lanjut dari berkas --out yang sudah ada bila berhenti di tengah
rows = json.load(open(a.out)) if a.resume and os.path.exists(a.out) else []
