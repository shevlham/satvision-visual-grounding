"""Uji lokal Gemma 4 (llama-server) pada sampel test DIOR-RSVG.
Sampel dipilih SAMA dengan notebook Kaggle (seed 42, 1000 sampel), lalu diambil N pertama.
Pemakaian: python eval_local.py --data C:\\llama\\dior --n 50
"""
import argparse, base64, glob, io, json, os, random, re, time, urllib.request, zipfile
import xml.etree.ElementTree as ET

ap = argparse.ArgumentParser()
ap.add_argument("--data", required=True, help="folder berisi Annotations.zip, JPEGImages.zip, test.txt")
ap.add_argument("--n", type=int, default=50)
ap.add_argument("--server", default="http://localhost:8080")
ap.add_argument("--out", default="hasil_lokal.json")
ap.add_argument("--max_tokens", type=int, default=512)
ap.add_argument("--resume", action="store_true", help="lanjutkan dari file --out yang sudah ada")
a = ap.parse_args()

PROMPT = ("Locate the object described by this referring expression in the remote sensing image: "
          "\"{text}\".\n"
          "Return exactly one bounding box as JSON: "
          "[{{\"box_2d\": [ymin, xmin, ymax, xmax], \"label\": \"<object>\"}}] "
          "with coordinates normalized to 0-1000.")

azip = zipfile.ZipFile(os.path.join(a.data, "Annotations.zip"))
izip = zipfile.ZipFile(os.path.join(a.data, "JPEGImages.zip"))
img_member = {os.path.basename(n): n for n in izip.namelist() if n.lower().endswith(".jpg")}
xml_names = sorted((n for n in azip.namelist() if n.lower().endswith(".xml")), key=os.path.basename)

items = []
for n in xml_names:
    root = ET.fromstring(azip.read(n))
    fname = root.findtext("filename")
    for obj in root.findall("object"):
        bb = obj.find("bndbox")
        desc = obj.findtext("description") or list(obj)[3].text
        items.append({"image": fname, "category": obj.findtext("name"), "text": desc.strip(),
                      "box": [float(bb.findtext(k)) for k in ("xmin", "ymin", "xmax", "ymax")]})
assert len(items) == 38320, f"jumlah objek {len(items)} != 38320"

idx = [int(i) for i in open(os.path.join(a.data, "test.txt")).read().split()]
test = [items[i] for i in idx]
random.seed(42)
samples = random.sample(test, min(1000, len(test)))[:a.n]

NUM = r"-?\d+(?:\.\d+)?"
FOUR = r"\[\s*(" + NUM + r")\s*,\s*(" + NUM + r")\s*,\s*(" + NUM + r")\s*,\s*(" + NUM + r")"

def ask(img_bytes, text):
    b64 = base64.b64encode(img_bytes).decode()
    body = {"messages": [{"role": "user", "content": [
                {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + b64}},
                {"type": "text", "text": PROMPT.format(text=text)}]}],
            "temperature": 0, "max_tokens": a.max_tokens,
            "chat_template_kwargs": {"enable_thinking": False}}
    req = urllib.request.Request(a.server + "/v1/chat/completions", json.dumps(body).encode(),
                                 {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=600) as r:
        ch = json.loads(r.read())["choices"][0]
    m = ch["message"]
    c = m.get("content") or ""
    rc = m.get("reasoning_content") or ""
    return c if c.strip() else (f"[finish={ch.get('finish_reason')}] " + rc)

def size_of(img_bytes):
    from PIL import Image
    return Image.open(io.BytesIO(img_bytes)).size

rows = json.load(open(a.out)) if a.resume and os.path.exists(a.out) else []
print(f"mulai dari sampel {len(rows)+1}")
for i, it in enumerate(samples):
    if i < len(rows): continue
    img = izip.read(img_member[it["image"]])
    w, h = size_of(img)
    t0 = time.time()
    try: raw = ask(img, it["text"])
    except Exception as e: raw = f"ERROR: {e}"
    m = re.search(FOUR, raw)
    g = it["box"]; inter, union = 0.0, (g[2]-g[0])*(g[3]-g[1])
    if m:
        b = [float(v) for v in m.groups()]
        x1, x2 = sorted((b[1]/1000*w, b[3]/1000*w)); y1, y2 = sorted((b[0]/1000*h, b[2]/1000*h))
        inter = max(0, min(x2, g[2]) - max(x1, g[0])) * max(0, min(y2, g[3]) - max(y1, g[1]))
        union = (x2-x1)*(y2-y1) + union - inter
    iou = inter/union if union > 0 else 0.0
    rows.append({"i": i, "image": it["image"], "category": it["category"], "text": it["text"],
                 "raw": raw, "parsed": bool(m), "inter": inter, "union": union, "iou": iou})
    print(f"[{i+1}/{len(samples)}] IoU={iou:.2f} parsed={bool(m)} {time.time()-t0:.1f}s | {it['text'][:50]}")
    json.dump(rows, open(a.out, "w"), ensure_ascii=False, indent=1)

n = len(rows)
print(f"\nN = {n} | parse gagal = {sum(not r['parsed'] for r in rows)/n*100:.1f}%")
for t in (0.5, 0.6, 0.7, 0.8, 0.9):
    print(f"Acc@{t}: {sum(r['iou']>=t for r in rows)/n*100:.1f}")
print(f"mIoU: {sum(r['iou'] for r in rows)/n*100:.1f}")
print(f"cumIoU: {sum(r['inter'] for r in rows)/sum(r['union'] for r in rows)*100:.1f}")
