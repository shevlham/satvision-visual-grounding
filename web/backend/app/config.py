"""Pengaturan dari environment variable (diisi lewat .env di docker-compose)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default)


# Kalimat contoh untuk tombol cepat. Id = kategori DIOR-RSVG yang dipakai saat fine-tuning;
# model menjawab dengan nama kategori ini sebagai label.
DIOR_EXAMPLES: dict[str, str] = {
    "airplane": "An airplane",
    "airport": "An airport",
    "baseballfield": "A baseball field",
    "basketballcourt": "A basketball court",
    "bridge": "A bridge",
    "chimney": "A chimney",
    "dam": "A dam",
    "Expressway-Service-area": "An expressway service area",
    "Expressway-toll-station": "An expressway toll station",
    "golffield": "A golf field",
    "groundtrackfield": "A ground track field",
    "harbor": "A harbor",
    "overpass": "An overpass",
    "ship": "A ship",
    "stadium": "A stadium",
    "storagetank": "A storage tank",
    "tenniscourt": "A tennis court",
    "trainstation": "A train station",
    "vehicle": "A vehicle",
    "windmill": "A windmill",
}


@dataclass(frozen=True)
class Settings:
    # ---- Database ----
    database_url: str = _env("DATABASE_URL", "sqlite:///./satvision.db")

    # ---- Penyimpanan gambar ----
    # Format: cloudinary://API_KEY:API_SECRET@CLOUD_NAME. Kosong = simpan di disk lokal (hanya untuk uji coba).
    cloudinary_url: str = _env("CLOUDINARY_URL")
    cloudinary_folder: str = _env("CLOUDINARY_FOLDER", "satvision")
    local_upload_dir: str = _env("LOCAL_UPLOAD_DIR", "./uploads")
    max_upload_mb: int = int(_env("MAX_UPLOAD_MB", "15"))
    max_pixels: int = int(_env("MAX_PIXELS", "50000000"))

    # ---- Akses ----
    # Token (pisahkan dengan koma). Kosong = API terbuka tanpa login.
    api_tokens: tuple[str, ...] = tuple(t.strip() for t in _env("API_TOKENS").split(",") if t.strip())

    # Login Google (Google Identity Services). Kalau GOOGLE_CLIENT_ID diisi, API_TOKENS diabaikan:
    # semua data pengguna hanya terlihat oleh akunnya sendiri.
    google_client_id: str = _env("GOOGLE_CLIENT_ID").strip()
    # Kunci penanda tangan sesi. Kosong = acak tiap proses dimulai (semua orang harus login ulang setelah restart).
    session_secret: str = _env("SESSION_SECRET")
    # Batasi akun yang boleh masuk: alamat lengkap atau domain diawali @ (pisahkan dengan koma). Kosong = semua akun Google.
    allowed_emails: tuple[str, ...] = tuple(t.strip().lower() for t in _env("ALLOWED_EMAILS").split(",") if t.strip())
    session_days: int = int(_env("SESSION_DAYS", "7"))

    # ---- Model (vLLM, API kompatibel OpenAI) ----
    vllm_base_url: str = _env("VLLM_BASE_URL", "http://vllm:8000/v1")
    vllm_api_key: str = _env("VLLM_API_KEY", "internal")
    vllm_model: str = _env("VLLM_MODEL", "google/gemma-4-12B-it")
    # Nama modul LoRA di vLLM. Kosong = pakai model dasar apa adanya.
    vllm_lora_name: str = _env("VLLM_LORA_NAME", "dior")
    vllm_temperature: float = float(_env("VLLM_TEMPERATURE", "0.0"))
    vllm_max_tokens: int = int(_env("VLLM_MAX_TOKENS", "256"))
    vllm_timeout: float = float(_env("VLLM_TIMEOUT", "120"))
    # Sisi terpanjang gambar yang dikirim ke model (koordinat 0-1000 tidak terpengaruh).
    max_send_side: int = int(_env("MAX_SEND_SIDE", "1024"))

    examples: dict[str, str] = field(default_factory=lambda: dict(DIOR_EXAMPLES))

    @property
    def request_model(self) -> str:
        """Nama model yang dikirim ke vLLM: modul LoRA kalau ada, kalau tidak model dasar."""
        return self.vllm_lora_name or self.vllm_model

    @property
    def google_enabled(self) -> bool:
        return bool(self.google_client_id)

    @property
    def cloudinary_enabled(self) -> bool:
        return bool(self.cloudinary_url)


settings = Settings()
