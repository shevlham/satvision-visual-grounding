from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, Double, Float, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class User(Base):
    """Akun Google yang pernah masuk. Riwayat gambar dimiliki per akun."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    google_sub: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    email: Mapped[str] = mapped_column(String(255))
    name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    picture: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    last_login: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class Image(Base):
    """Metadata gambar. Berkasnya ada di Cloudinary (atau disk lokal), bukan di tabel ini."""

    __tablename__ = "images"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    storage: Mapped[str] = mapped_column(String(16))  # "cloudinary" | "local"
    public_id: Mapped[str] = mapped_column(String(255))
    url: Mapped[str] = mapped_column(String(1000))
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    size_bytes: Mapped[int] = mapped_column(Integer)
    format: Mapped[str] = mapped_column(String(10))  # "jpeg" | "png"

    # Batas koordinat (EPSG:4326), opsional. Kalau diisi, gambar dianggap menghadap utara tanpa rotasi.
    west: Mapped[float | None] = mapped_column(Double, nullable=True)
    south: Mapped[float | None] = mapped_column(Double, nullable=True)
    east: Mapped[float | None] = mapped_column(Double, nullable=True)
    north: Mapped[float | None] = mapped_column(Double, nullable=True)

    # Pemilik gambar. NULL = data contoh bersama (seed) yang hanya bisa dibaca.
    owner_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )

    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())

    predictions: Mapped[list["Prediction"]] = relationship(
        back_populates="image", cascade="all, delete-orphan", order_by="Prediction.id"
    )


class Prediction(Base):
    """Satu kotak hasil prediksi model (atau digambar manual) untuk satu kalimat deskripsi."""

    __tablename__ = "predictions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    image_id: Mapped[int] = mapped_column(ForeignKey("images.id", ondelete="CASCADE"), index=True)

    query_text: Mapped[str] = mapped_column(String(500))
    label: Mapped[str | None] = mapped_column(String(100), nullable=True)

    # Kotak dalam skala 0-1000 relatif terhadap gambar: [ymin, xmin, ymax, xmax] (format keluaran model).
    ymin: Mapped[float] = mapped_column(Float)
    xmin: Mapped[float] = mapped_column(Float)
    ymax: Mapped[float] = mapped_column(Float)
    xmax: Mapped[float] = mapped_column(Float)

    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)

    # Ground truth + IoU: hanya terisi untuk data seed hasil evaluasi (DIOR-RSVG), kosong untuk prediksi biasa.
    gt_ymin: Mapped[float | None] = mapped_column(Float, nullable=True)
    gt_xmin: Mapped[float | None] = mapped_column(Float, nullable=True)
    gt_ymax: Mapped[float | None] = mapped_column(Float, nullable=True)
    gt_xmax: Mapped[float | None] = mapped_column(Float, nullable=True)
    iou: Mapped[float | None] = mapped_column(Float, nullable=True, index=True)

    source: Mapped[str] = mapped_column(String(10), default="model")  # "model" | "manual"
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    raw_output: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())

    image: Mapped[Image] = relationship(back_populates="predictions")

    @property
    def box(self) -> list[float]:
        return [self.ymin, self.xmin, self.ymax, self.xmax]

    @property
    def gt_box(self) -> list[float] | None:
        vals = [self.gt_ymin, self.gt_xmin, self.gt_ymax, self.gt_xmax]
        return None if any(v is None for v in vals) else vals  # type: ignore[return-value]
