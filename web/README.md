# SatVision GIS

Aplikasi web untuk pengguna GIS: unggah citra satelit (JPG/JPEG/PNG), tulis deskripsi objek dalam bahasa Inggris,
model *visual grounding* (Gemma 4 12B + LoRA DIOR-RSVG) menandai lokasinya dengan bounding box. Gambar, teks,
dan bounding box disimpan, bisa diubah/dihapus (CRUD), dan diekspor ke GeoJSON/JSON/CSV.

- Backend: FastAPI + SQLAlchemy, **MySQL 8** (data, query, box), **Cloudinary** (berkas gambar)
- Frontend: React + Vite + TypeScript, MapLibre GL (peta opsional)
- Model: vLLM (OpenAI-compatible) dengan adapter LoRA, atau mock tanpa GPU

## Menjalankan

```
copy .env.example .env        # Linux/Mac: cp .env.example .env
# isi CLOUDINARY_URL (atau kosongkan untuk simpan di disk server saat uji coba)

# Tanpa GPU (hasil prediksi acak, hanya menguji UI/CRUD):
docker compose --profile mock up -d --build

# Dengan GPU NVIDIA + adapter di ./adapters/adapter_gemma4_dior:
docker compose --profile gpu up -d --build
```

Buka http://localhost:8080. Dokumentasi API: http://localhost:8080/api/docs.
Jika muncul 502 setelah rebuild: `docker compose restart frontend`.

## Data contoh (seeder) dan peringkat
Seeder mengisi 36 contoh dari hasil evaluasi model pada 1000 sampel uji DIOR-RSVG: 8 terbaik, 8 terendah, dan 20 acak
(seed tetap), lengkap dengan kotak prediksi, ground truth, dan IoU (`backend/seed/samples.json`).
Ini data **uji**, bukan data latih, sehingga angkanya mencerminkan kemampuan model pada gambar yang belum pernah dilihat.
Gambar DIOR-RSVG tidak dibundel; seeder mengunduh hanya 36 berkas itu dari Hugging Face (tanpa mengunduh seluruh dataset):

```
docker compose up -d --build
docker compose exec api python -m app.seed --download     # tambah --reset untuk mengulang dari awal
```
Tanpa internet di container: taruh 24 berkas `.jpg` (nama sesuai `samples.json`) di folder `seed-images/`, lalu jalankan
tanpa `--download`. Seeder aman diulang (yang sudah ada dilewati). Gambar diunggah lewat penyimpanan yang aktif, jadi
dengan Cloudinary 36 gambar itu ikut masuk ke akun Cloudinary-mu.

Gambar seed otomatis diberi koordinat **contoh (fiktif)** berupa grid kotak ~440 m di sekitar Bandung, supaya tab Peta
dan ekspor GeoJSON bisa dicoba. DIOR-RSVG tidak punya georeferensi, jadi lokasinya tidak sesuai dengan citra aslinya
(overlay akan tampak tidak cocok dengan peta dasar; itu wajar). Pakai `--no-bounds` untuk menonaktifkannya. Untuk gambar
yang kamu unggah sendiri, tombol "Isi koordinat contoh (Bandung)" di form unggah mengisi
west 107.612, south -6.964, east 107.616, north -6.960.

Gambar baru yang kamu unggah dan deteksi ikut masuk ke menu **Peringkat** (mode Confidence) secara otomatis, tanpa langkah
tambahan. Mode IoU hanya untuk data yang punya ground truth.

Menu **Peringkat** menampilkan 6 hasil terbaik dan 6 terendah. Mode **IoU** memakai data yang punya ground truth
(seed; kotak putus-putus = ground truth). Mode **Confidence** memakai prediksi model biasa. Klik kartu untuk membuka
gambarnya di ruang kerja.

Jika sebelumnya sudah menjalankan seeder versi 24 contoh, jalankan sekali dengan `--reset` agar komposisinya jadi 8 + 8 + 20:
`docker compose exec api python -m app.seed --download --reset`.

## Halaman
Tampilan ala aplikasi AI: sidebar kiri berisi menu dan riwayat gambar, area utama di kanan.
- **Deteksi baru** (beranda): kotak prompt di tengah. Lampirkan gambar (tombol + atau seret ke kotak), tulis deskripsi, tekan Enter.
  Di bawahnya ada "Contoh hasil nyata": animasi yang memutar sampel evaluasi sungguhan (gambar, kalimat, kotak prediksi,
  ground truth, IoU) dari data seeder. Tanpa seeder bagian ini tidak muncul.
- **Ruang kerja** (klik gambar di riwayat): viewer gambar/peta, daftar prediksi (CRUD), ekspor.
- **Deteksi dari peta**: peta satelit interaktif (Esri World Imagery). Geser/zoom, cari tempat, tulis deskripsi, lalu tombol *Deteksi*:
  isi bingkai putih ditangkap menjadi gambar (lengkap dengan koordinatnya), dikirim ke model, dan kotaknya digambar di peta. Hasilnya masuk riwayat.
- **Dataset**: 20 contoh acak + 8 terbaik + 8 terburuk dari data evaluasi.
- **Performa model**: 4 model (Qwen3-VL 8B zero-shot, Gemma 4 12B zero-shot, fine-tuned, fine-tuned Q4 yang dipakai web), papan peringkat per metrik, dan performa per kelas. Angka model ada di
  `frontend/src/data/models.ts` (`null` = belum diisi); ubah lalu `docker compose up -d --build frontend`.
- **Peringkat**: terbaik dan terendah menurut IoU atau confidence.
- **Kelola riwayat**: cari/filter, buka, ubah judul dan catatan, hapus.

## Cloudinary
Daftar gratis di cloudinary.com, salin **API environment variable** dari Dashboard ke `CLOUDINARY_URL`.
Berkas masuk ke folder `CLOUDINARY_FOLDER`. Menghapus gambar di aplikasi ikut menghapusnya di Cloudinary.

## Alur pakai
1. **+ Gambar**: pilih JPG/JPEG/PNG; koordinat (west/south/east/north, derajat EPSG:4326) boleh dikosongkan.
2. Tab **Prediksi**: tulis deskripsi (contoh: `the airplane on the left`) → **Cari**. Satu kueri = satu box, disimpan otomatis.
3. Box bisa digeser teksnya/koordinatnya (Edit), dihapus, atau digambar manual.
4. Tab **Info & ekspor**: ubah judul/catatan/koordinat, unduh GeoJSON (butuh koordinat), JSON (piksel), CSV.
5. Tab **Peta**: gambar dan box ditampilkan di atas peta jika koordinat terisi.

## API ringkas
`/api/images` (POST, GET, GET/PATCH/DELETE `/{id}`, `/{id}/export?format=geojson|json|csv`),
`/api/images/{id}/predictions` (GET), `/api/images/{id}/predict` (POST), `/api/images/{id}/predictions` (POST manual),
`/api/predictions/{id}` (GET/PATCH/DELETE), `/api/highlights?metric=iou|confidence&limit=6`, `/api/dataset`, `/api/stats`. Jika `API_TOKENS` diisi, kirim `Authorization: Bearer <token>`.

## Catatan & batasan
- Box disimpan `[ymin,xmin,ymax,xmax]` skala 0–1000 (format latihan model).
- Model selalu mengembalikan satu box per kueri, termasuk jika objek tidak ada; periksa visual dan gunakan Edit/Hapus.
- Confidence adalah heuristik dari logprob token, bukan probabilitas terkalibrasi; box yang diedit manual tidak punya confidence.
- Konversi ke GeoJSON linear (gambar menghadap utara, tanpa rotasi/proyeksi); akurasi bergantung pada koordinat yang diisi.
- Dukungan LoRA Gemma 4 di vLLM belum diverifikasi; cadangan: gabungkan adapter ke model dasar lalu set `VLLM_MODEL`.
- Model dilatih 189 dari 500 langkah (mIoU 53,2; Acc@0.5 59,1 pada 1000 sampel uji); kelas harbor/bridge/overpass paling lemah.

## Login Google
Isi `GOOGLE_CLIENT_ID` (dan `SESSION_SECRET`) di `.env` untuk mewajibkan login Google; `API_TOKENS` lalu diabaikan. Tiap akun hanya melihat gambar
dan prediksinya sendiri; data contoh (seed) terlihat oleh semua akun tetapi baca-saja. `ALLOWED_EMAILS` (mis. `@student.telkomuniversity.ac.id`)
membatasi siapa yang boleh masuk. Kolom `images.owner_id` ditambahkan otomatis pada database lama. Panduan: `deploy/AZURE.md`.
Endpoint baru: `POST /api/auth/google`, `GET /api/auth/me`, `POST /api/map/detect`.

## Catatan upgrade
Versi ini menambah kolom `gt_*` dan `iou` pada tabel `predictions`. Tabel dibuat otomatis saat pertama jalan, tetapi
tidak diubah pada database yang sudah ada. Jika sebelumnya sudah menjalankan versi lama dan datanya tidak penting:
`docker compose down -v` lalu jalankan ulang.

## Indikator koneksi
Di bar atas ada lencana status yang memeriksa `GET /api/health` tiap 15 detik: hijau = API, database, dan model (vLLM + adapter `dior`) siap;
kuning = model/adapter belum siap (deteksi ditolak, CRUD tetap jalan); merah = server atau database tidak terjangkau. Arahkan kursor untuk rinciannya.

## Deploy di Azure
Lihat `deploy/AZURE.md` (VM Ubuntu + HTTPS otomatis lewat Caddy; model tetap di luar, mis. llama-server lewat Tailscale Funnel).
