#!/usr/bin/env bash
# Aktifkan login Google pada server yang SUDAH berjalan (ubah .env lalu bangun ulang).
# Jalankan dari folder proyek di VM:  bash deploy/enable-google.sh
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { echo ".env tidak ditemukan. Jalankan deploy/azure-setup.sh dulu."; exit 1; }
DC="docker compose"
if ! docker info >/dev/null 2>&1; then DC="sudo docker compose"; fi

setenv() { # setenv KEY VALUE  (ganti kalau ada, tambah kalau belum)
  if grep -qE "^$1=" .env; then
    local tmp; tmp="$(mktemp)"
    awk -v k="$1" -v v="$2" 'BEGIN{FS=OFS="="} $1==k{print k"="v; next} {print}' .env > "$tmp" && cat "$tmp" > .env && rm -f "$tmp"
  else
    printf '%s=%s\n' "$1" "$2" >> .env
  fi
}

read -rp "Google OAuth Client ID (xxx.apps.googleusercontent.com): " GCLIENT
case "$GCLIENT" in *.apps.googleusercontent.com) ;; *) echo "Format Client ID tidak dikenali."; exit 1;; esac
read -rp "Batasi login ke email/domain tertentu? (mis. @student.telkomuniversity.ac.id, kosongkan = semua akun Google): " ALLOWED

setenv GOOGLE_CLIENT_ID "$GCLIENT"
setenv ALLOWED_EMAILS "$ALLOWED"
grep -qE '^SESSION_SECRET=.+' .env || setenv SESSION_SECRET "$(openssl rand -hex 32)"
setenv API_TOKENS ""        # login Google menggantikan token biasa
chmod 600 .env

COMPOSE="-f docker-compose.yml"
[ -f docker-compose.azure.yml ] && grep -qE '^DOMAIN=.+' .env && COMPOSE="$COMPOSE -f docker-compose.azure.yml"
$DC $COMPOSE up -d --build
echo
echo "Selesai. Buka situsmu dan masuk dengan Google."
echo "Data lama tanpa pemilik (selain data contoh) tidak akan muncul di riwayat siapa pun."
