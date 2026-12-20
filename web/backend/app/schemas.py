from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator


def check_box(v: list[float]) -> list[float]:
    """Kotak [ymin, xmin, ymax, xmax] dalam skala 0-1000."""
    if len(v) != 4:
        raise ValueError("kotak harus berisi 4 angka: ymin, xmin, ymax, xmax")
    if not all(0 <= c <= 1000 for c in v):
        raise ValueError("koordinat kotak harus di antara 0 dan 1000")
    ymin, xmin, ymax, xmax = v
    if ymin >= ymax or xmin >= xmax:
        raise ValueError("kotak tidak valid: nilai min harus lebih kecil dari max")
    return [float(c) for c in v]


def clean_text(v: str) -> str:
    return " ".join(v.split())


# ---------------- Gambar ----------------
class Bounds(BaseModel):
    """Batas gambar dalam derajat (EPSG:4326)."""

    west: float = Field(ge=-180, le=180)
    south: float = Field(ge=-90, le=90)
    east: float = Field(ge=-180, le=180)
    north: float = Field(ge=-90, le=90)

    @model_validator(mode="after")
    def check_order(self) -> "Bounds":
        if self.west >= self.east:
            raise ValueError("west harus lebih kecil dari east")
        if self.south >= self.north:
            raise ValueError("south harus lebih kecil dari north")
        return self


class ImageOut(BaseModel):
    id: int
    title: str
    description: str | None
    url: str
    width: int
    height: int
    size_bytes: int
    format: str
    bounds: Bounds | None
    prediction_count: int
    # True untuk data contoh bersama: boleh dilihat, tidak boleh diubah.
    read_only: bool = False
    created_at: datetime
    updated_at: datetime


class ImageList(BaseModel):
    items: list[ImageOut]
    total: int


class ImagePatch(BaseModel):
    """Field yang tidak dikirim tidak diubah. bounds: null menghapus koordinat."""

    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    bounds: Bounds | None = None

    @field_validator("title")
    @classmethod
    def _title(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = clean_text(v)
        if not v:
            raise ValueError("judul tidak boleh kosong")
        return v


# ---------------- Prediksi ----------------
class PredictIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)

    @field_validator("text")
    @classmethod
    def _text(cls, v: str) -> str:
        v = clean_text(v)
        if not v:
            raise ValueError("deskripsi tidak boleh kosong")
        return v


class PredictionIn(BaseModel):
    """Kotak manual (digambar pengguna)."""

    query_text: str = Field(min_length=1, max_length=500)
    label: str | None = Field(default=None, max_length=100)
    box: list[float]
    note: str | None = Field(default=None, max_length=5000)

    @field_validator("query_text")
    @classmethod
    def _text(cls, v: str) -> str:
        v = clean_text(v)
        if not v:
            raise ValueError("deskripsi tidak boleh kosong")
        return v

    @field_validator("box")
    @classmethod
    def _box(cls, v: list[float]) -> list[float]:
        return check_box(v)


class PredictionPatch(BaseModel):
    """Field yang tidak dikirim tidak diubah. label / note: null atau "" menghapus isinya."""

    query_text: str | None = Field(default=None, min_length=1, max_length=500)
    label: str | None = Field(default=None, max_length=100)
    box: list[float] | None = None
    note: str | None = Field(default=None, max_length=5000)

    @field_validator("query_text")
    @classmethod
    def _text(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = clean_text(v)
        if not v:
            raise ValueError("deskripsi tidak boleh kosong")
        return v

    @field_validator("box")
    @classmethod
    def _box(cls, v: list[float] | None) -> list[float] | None:
        return None if v is None else check_box(v)


class PredictionOut(BaseModel):
    id: int
    image_id: int
    query_text: str
    label: str | None
    box: list[float]
    confidence: float | None
    gt_box: list[float] | None = None
    iou: float | None = None
    source: Literal["model", "manual"]
    note: str | None
    raw_output: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class HighlightImage(BaseModel):
    id: int
    title: str
    url: str
    width: int
    height: int


class HighlightOut(PredictionOut):
    image: HighlightImage


class DatasetOut(BaseModel):
    """Contoh data evaluasi (seed): 20 acak + yang terbaik dan terburuk menurut IoU."""

    total: int
    random: list[HighlightOut]
    best: list[HighlightOut]
    worst: list[HighlightOut]


class StatsOut(BaseModel):
    images: int
    predictions: int
    model_predictions: int
    manual_predictions: int
    seed_images: int


class HighlightsOut(BaseModel):
    metric: Literal["iou", "confidence"]
    total: int  # jumlah prediksi yang punya skor untuk metrik ini
    best: list[HighlightOut]
    worst: list[HighlightOut]


class ExampleOut(BaseModel):
    id: str
    text: str


class ConfigOut(BaseModel):
    model: str
    examples: list[ExampleOut]
    storage: Literal["cloudinary", "local"]
    auth_required: bool
    # "google" | "token" | "none". Dengan "google", frontend menampilkan tombol Masuk dengan Google.
    auth_mode: Literal["google", "token", "none"] = "none"
    google_client_id: str | None = None
    max_upload_mb: int


class UserOut(BaseModel):
    id: int
    email: str
    name: str | None
    picture: str | None

    model_config = {"from_attributes": True}


class GoogleLoginIn(BaseModel):
    credential: str = Field(min_length=20, max_length=8192)


class SessionOut(BaseModel):
    token: str
    user: UserOut


class MapDetectOut(BaseModel):
    image: ImageOut
    prediction: PredictionOut
