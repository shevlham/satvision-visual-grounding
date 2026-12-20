#!/usr/bin/env bash
# Jalankan di VM Ubuntu dari folder proyek:  bash deploy/azure-setup.sh
# Membuat .env (rahasia dibuat acak), memasang Docker bila belum ada, lalu menjalankan aplikasi dengan HTTPS.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v docker >/dev/null 2>&1; then
  echo ">> Memasang Docker..."
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
fi
DC="docker compose"
if ! docker info >/dev/null 2>&1; then DC="sudo docker compose"; fi

rand() { openssl rand -hex "$1"; }
ask() { # ask VAR "pertanyaan" [default]
  local v; read -rp "$2${3:+ [$3]}: " v; printf -v "$1" '%s' "${v:-${3:-}}"
}

if [ -f .env ]; then
  echo ">> .env sudah ada, dipakai apa adanya (hapus dulu bila ingin dibuat ulang)."
else
  echo ">> Membuat .env baru"
  ask DOMAIN "Nama domain VM (mis. satvision-nama.southeastasia.cloudapp.azure.com)"
  [ -n "$DOMAIN" ] || { echo "DOMAIN wajib diisi"; exit 1; }
  ask MODEL_URL "Alamat model (mis. https://desktop-xxx.tailxxxx.ts.net/v1)"
  read -rsp "API key model (tidak ditampilkan): " MODEL_KEY; echo
  ask LORA "Nama model/alias di llama-server" "dior"
  ask CLOUD "CLOUDINARY_URL (cloudinary://KEY:SECRET@CLOUD, kosongkan = simpan di disk VM)"
  ask GCLIENT "Google OAuth Client ID (xxx.apps.googleusercontent.com, kosongkan = pakai token login biasa)"
  ask ALLOWED "Batasi login ke email/domain tertentu? (mis. @student.telkomuniversity.ac.id, kosongkan = semua akun Google)"
  WEB_TOKEN=""
  if [ -z "$GCLIENT" ]; then WEB_TOKEN="$(rand 12)"; fi
  cat > .env <<ENV
DOMAIN=$DOMAIN
HTTP_BIND=127.0.0.1
HTTP_PORT=8080
MAX_UPLOAD_MB=15
CLOUDINARY_URL=$CLOUD
CLOUDINARY_FOLDER=satvision
MYSQL_ROOT_PASSWORD=$(rand 16)
MYSQL_DATABASE=satvision
MYSQL_USER=satvision
MYSQL_PASSWORD=$(rand 16)
API_TOKENS=$WEB_TOKEN
GOOGLE_CLIENT_ID=$GCLIENT
SESSION_SECRET=$(rand 32)
ALLOWED_EMAILS=$ALLOWED
VLLM_BASE_URL=$MODEL_URL
VLLM_API_KEY=$MODEL_KEY
VLLM_LORA_NAME=$LORA
VLLM_TIMEOUT=300
ENV
  chmod 600 .env
  if [ -n "$WEB_TOKEN" ]; then
    echo
    echo "================================================================"
    echo " Token login web (catat, hanya ditampilkan sekali): $WEB_TOKEN"
    echo "================================================================"
  else
    echo ">> Login memakai Google. Pastikan https://$DOMAIN terdaftar di 'Authorized JavaScript origins' pada OAuth client."
  fi
fi

$DC -f docker-compose.yml -f docker-compose.azure.yml up -d --build
echo
$DC -f docker-compose.yml -f docker-compose.azure.yml ps
DOMAIN_NOW="$(grep -E '^DOMAIN=' .env | cut -d= -f2-)"
echo
echo "Selesai. Buka: https://$DOMAIN_NOW  (sertifikat HTTPS bisa butuh ~1 menit pada percobaan pertama)"
echo "Isi data contoh:  $DC -f docker-compose.yml -f docker-compose.azure.yml exec api python -m app.seed --download"
