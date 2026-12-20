"""vLLM palsu untuk menguji alur tanpa GPU. Jawabannya ACAK dan tidak melihat gambar.

Meniru format model fine-tuning: satu kotak per pertanyaan, label kategori DIOR, dan logprobs
token angka. Dijalankan: uvicorn tools.mock_vllm:app --port 8000
"""
from __future__ import annotations

import asyncio
import json
import random
import re
import time
import uuid

from fastapi import FastAPI, Request

from app.config import settings

app = FastAPI(title="mock vLLM")


def _expression(body: dict) -> str:
    """Kalimat acuan di dalam prompt: ...in the remote sensing image: "<teks>".\\n"""
    for m in body.get("messages", []):
        parts = m.get("content")
        if isinstance(parts, list):
            for part in parts:
                if part.get("type") == "text":
                    found = re.search(r'image: "(.*?)"\.\n', part.get("text", ""), re.S)
                    if found:
                        return found.group(1)
    return ""


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/v1/models")
def models():
    return {"object": "list", "data": [{"id": settings.request_model, "object": "model"}]}


@app.post("/v1/chat/completions")
async def chat(req: Request):
    body = await req.json()
    expr = _expression(body)
    label = next((k for k, v in settings.examples.items() if v.lower() == expr.lower()), None)
    # Kalimat bebas: tebak kategori dari kata yang cocok, kalau tidak ada pilih acak.
    if label is None:
        flat = expr.lower().replace(" ", "").replace("-", "")
        label = next((k for k in settings.examples if k.lower().replace("-", "") in flat), random.choice(list(settings.examples)))

    await asyncio.sleep(random.uniform(0.3, 1.0))
    y, x = random.randint(50, 700), random.randint(50, 700)
    h, w = random.randint(60, 250), random.randint(60, 250)
    box = [y, x, min(1000, y + h), min(1000, x + w)]
    content = "```json\n" + json.dumps([{"box_2d": box, "label": label}]) + "\n```"
    digits = [d for n in box for d in str(n)]
    logprobs = {"content": [{"token": d, "logprob": -random.uniform(0.01, 0.8), "bytes": None, "top_logprobs": []} for d in digits]}
    return {
        "id": f"chatcmpl-{uuid.uuid4().hex}",
        "object": "chat.completion",
        "created": int(time.time()),
        "model": body.get("model", "mock"),
        "choices": [{"index": 0, "message": {"role": "assistant", "content": content}, "logprobs": logprobs, "finish_reason": "stop"}],
        "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
    }
