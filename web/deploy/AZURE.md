# Deploy di Azure (VM + HTTPS)

Web, API, dan database jalan di satu VM Ubuntu. Model tetap di laptopmu (llama-server + Tailscale Funnel).

## 1. Buat VM (Azure CLI atau Cloud Shell)
```bash
az group create -n satvision-rg -l southeastasia
# Langganan pelajar sering menolak Standard_B2s (SkuNotAvailable). Pakai ARM: Standard_B2ps_v2 + image arm64.
az vm create -g satvision-rg -n satvision-vm \
  --image Canonical:0001-com-ubuntu-server-jammy:22_04-lts-arm64:latest --size Standard_B2ps_v2 \
  --admin-username azureuser --generate-ssh-keys --public-ip-sku Standard
az vm open-port -g satvision-rg -n satvision-vm --port 80  --priority 1010
az vm open-port -g satvision-rg -n satvision-vm --port 443 --priority 1020
# nama domain gratis (ganti satvision-nama dengan nama unikmu)
az network public-ip update -g satvision-rg -n satvision-vmPublicIP --dns-name satvision-nama
```
Domainmu: `satvision-nama.southeastasia.cloudapp.azure.com`. Jangan buka port 3306 (MySQL) ke publik.
Harga VM berjalan selama menyala; hentikan (`az vm deallocate`) kalau tidak dipakai.

## 2. Salin proyek ke VM
Dari komputermu (folder berisi satvision-gis.zip):
```bash
scp satvision-gis.zip azureuser@satvision-nama.southeastasia.cloudapp.azure.com:~
ssh azureuser@satvision-nama.southeastasia.cloudapp.azure.com
sudo apt-get update && sudo apt-get install -y unzip
unzip satvision-gis.zip -d satvision-gis && cd satvision-gis
```

## 3. Jalankan
```bash
bash deploy/azure-setup.sh
```
Skrip menanyakan domain, alamat model (`https://<nama>.<tailnet>.ts.net/v1`), API key model, nama model (`dior`),
dan `CLOUDINARY_URL`. Rahasia database dan token login web dibuat acak. **Catat token login yang ditampilkan.**

## 4. Isi data contoh (sekali)
```bash
docker compose -f docker-compose.yml -f docker-compose.azure.yml exec api python -m app.seed --download
```
(awali `sudo` bila Docker belum bisa dipakai tanpa sudo; login ulang SSH akan memperbaikinya.)

## 5. Cek
- Buka `https://<domain>`, masukkan token login.
- Lencana di bar atas hijau = model terjangkau. Kuning = `llama-server`/Funnel di laptop belum hidup.

## Perintah berguna
```bash
DC="docker compose -f docker-compose.yml -f docker-compose.azure.yml"
$DC logs -f api        # log backend
$DC logs -f caddy      # log HTTPS
$DC up -d --build      # terapkan perubahan kode
$DC down               # berhenti (data tetap; tambah -v untuk menghapus database)
```


## Login Google (riwayat per akun)
1. console.cloud.google.com > **APIs & Services > Credentials > Create credentials > OAuth client ID** > *Web application*.
2. **Authorized JavaScript origins**: `https://DOMAIN-MU` (dan `http://localhost:8080` untuk uji lokal). Redirect URI tidak perlu.
3. **OAuth consent screen**: pilih *External*. Selama berstatus *Testing*, tambahkan email yang boleh masuk di **Test users**
   (atau klik *Publish app*). Akun kampus (Google Workspace) bisa menolak aplikasi pihak ketiga; kalau begitu pakai akun Gmail biasa.
4. Di VM: `bash deploy/enable-google.sh` (tempel Client ID, opsional batasi domain email). Skrip mengisi `GOOGLE_CLIENT_ID`,
   `SESSION_SECRET`, mengosongkan `API_TOKENS`, lalu membangun ulang. Instalasi baru: `deploy/azure-setup.sh` menanyakannya.
Client ID bukan rahasia. Server memeriksa tiap login lewat Google (`oauth2.googleapis.com/tokeninfo`), lalu memberi sesi 7 hari
yang ditandatangani `SESSION_SECRET`. Data contoh (seed) tetap terlihat oleh semua akun dan bersifat baca-saja.
