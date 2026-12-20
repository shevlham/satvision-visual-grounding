"""Pemanggilan model grounding hasil fine-tuning (DIOR-RSVG) lewat vLLM.

PROMPT harus SAMA PERSIS dengan yang dipakai saat training (lihat notebook gemma-train),
tanpa system prompt. Model dilatih menjawab SATU kotak per pertanyaan:

    ```json
    [{"box_2d": [ymin, xmin, ymax, xmax], "label": "<kategori>"}]
    ```
dengan koordinat 0-1000 relatif terhadap gambar yang dikirim.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass

from app.config import settings
from app.imaging import to_model_png_b64

PROMPT = (
    "Locate the object described by this referring expression in the remote sensing image: "
    '"{text}".\n'
    "Return exactly one bounding box as JSON: "
    '[{{"box_2d": [ymin, xmin, ymax, xmax], "label": "<object>"}}] '
    "with coordinates normalized to 0-1000."
)

_NUM = r"-?\d+(?:\.\d+)?"
_FOUR = r"\[\s*(" + _NUM + r")\s*,\s*(" + _NUM + r")\s*,\s*(" + _NUM + r")\s*,\s*(" + _NUM + r")"
_LABEL = re.compile(r'"label"\s*:\s*"([^"]*)"')


class VlmError(Exception):
    """Model menjawab, tetapi jawabannya tidak bisa dipakai."""

    status_code = 502


class VlmUnavailable(VlmError):
    """Server model tidak bisa dihubungi."""

    status_code = 503


@dataclass(frozen=True)
class Located:
    box: list[float]  # [ymin, xmin, ymax, xmax], 0-1000
    label: str | None
    confidence: float
    raw: str


def build_prompt(text: str) -> str:
    return PROMPT.format(text=text)


def parse_grounding(raw: str) -> tuple[list[float], str | None] | None:
    """(box_2d, label) dari jawaban model, atau None kalau tidak ada kotak."""
    m = re.search(_FOUR, raw)
    if not m:
        return None
    lm = _LABEL.search(raw)
    return [float(v) for v in m.groups()], (lm.group(1) if lm else None)


def normalize_box(box: list[float]) -> list[float] | None:
    """Batasi ke 0-1000 dan urutkan min/max (seperti evaluasi di notebook). None kalau kotaknya kosong."""
    ymin, xmin, ymax, xmax = (min(1000.0, max(0.0, c)) for c in box)
    ymin, ymax = sorted((ymin, ymax))
    xmin, xmax = sorted((xmin, xmax))
    if ymax - ymin < 1 or xmax - xmin < 1:
        return None
    return [ymin, xmin, ymax, xmax]


def box_confidence(logprobs) -> float:
    """Perkiraan keyakinan: rata-rata geometrik probabilitas token angka (koordinat kotak).

    Ini heuristik, bukan probabilitas terkalibrasi. Model dilatih tanpa skor keyakinan.
    Kalau vLLM tidak mengirim logprobs, kembalikan 0.5 (netral).
    """
    content = getattr(logprobs, "content", None) if logprobs is not None else None
    vals = [t.logprob for t in (content or []) if t.token.strip().isdigit()]
    if not vals:
        return 0.5
    return float(min(1.0, max(0.0, math.exp(sum(vals) / len(vals)))))


_client = None


def _get_client():
    global _client
    if _client is None:
        from openai import OpenAI

        _client = OpenAI(base_url=settings.vllm_base_url, api_key=settings.vllm_api_key, timeout=settings.vllm_timeout)
    return _client


def locate(image_bytes: bytes, text: str) -> Located:
    """Minta model menunjuk objek yang dideskripsikan `text` pada gambar."""
    from openai import APIConnectionError, APIStatusError, APITimeoutError

    b64 = to_model_png_b64(image_bytes)
    try:
        resp = _get_client().chat.completions.create(
            model=settings.request_model,
            temperature=settings.vllm_temperature,
            max_tokens=settings.vllm_max_tokens,
            logprobs=True,
            # Gemma 4 punya mode "berpikir"; evaluasi dijalankan tanpa itu (lihat eval_local.py), jadi dimatikan di sini juga.
            extra_body={"chat_template_kwargs": {"enable_thinking": False}},
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64}"}},
                        {"type": "text", "text": build_prompt(text)},
                    ],
                }
            ],
        )
    except (APIConnectionError, APITimeoutError) as e:
        raise VlmUnavailable("Server model tidak bisa dihubungi. Pastikan server model (llama-server/vLLM) sudah berjalan.") from e
    except APIStatusError as e:
        raise VlmError(f"Server model menolak permintaan (HTTP {e.status_code}).") from e

    choice = resp.choices[0]
    raw = choice.message.content or ""
    if not raw.strip():  # beberapa server menaruh jawaban di reasoning_content bila mode berpikir menyala
        raw = getattr(choice.message, "reasoning_content", None) or (getattr(choice.message, "model_extra", None) or {}).get("reasoning_content") or ""
    parsed = parse_grounding(raw)
    if parsed is None:
        raise VlmError(f"Model tidak mengembalikan kotak. Jawaban: {raw[:200]!r}")
    box = normalize_box(parsed[0])
    if box is None:
        raise VlmError(f"Kotak dari model tidak valid: {parsed[0]}")
    return Located(box=box, label=parsed[1], confidence=box_confidence(choice.logprobs), raw=raw)
