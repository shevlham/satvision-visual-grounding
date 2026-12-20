from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.responses import FileResponse

from app import storage
from app.config import settings
from app.db import init_db
from app.routes_auth import router as auth_router
from app.routes_images import router as images_router
from app.routes_map import router as map_router
from app.routes_predictions import router as predictions_router
from app.schemas import ConfigOut, ExampleOut

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title="SatVision GIS", lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json")

# Endpoint tanpa login: dibutuhkan sebelum pengguna memasukkan token.
public = APIRouter(prefix="/api")


@public.get("/health")
def health():
    """API selalu 'ok' bila proses hidup; database dan model dilaporkan terpisah."""
    from app import health as h

    return h.status()


@public.get("/config", response_model=ConfigOut)
def config():
    return ConfigOut(
        model=settings.request_model,
        examples=[ExampleOut(id=k, text=v) for k, v in settings.examples.items()],
        storage="cloudinary" if settings.cloudinary_enabled else "local",
        auth_required=bool(settings.api_tokens) or settings.google_enabled,
        auth_mode="google" if settings.google_enabled else ("token" if settings.api_tokens else "none"),
        google_client_id=settings.google_client_id or None,
        max_upload_mb=settings.max_upload_mb,
    )


@public.get("/files/{name}", include_in_schema=False)
def local_file(name: str):
    """Berkas gambar mode lokal. Tag <img> tidak bisa mengirim token, jadi rute ini terbuka."""
    p = storage.local_path(name)
    if p is None:
        raise HTTPException(404)
    return FileResponse(p, media_type="image/png" if name.endswith(".png") else "image/jpeg",
                        headers={"Cache-Control": "public, max-age=86400"})


app.include_router(public)
app.include_router(auth_router)
app.include_router(map_router)
app.include_router(images_router)
app.include_router(predictions_router)
