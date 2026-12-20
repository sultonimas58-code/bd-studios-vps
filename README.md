# BD Cut 3 — Web Video Editor

BD Cut 3 adalah editor video berbasis browser dari **BD Studios Blitar**. Proyek ini mengadaptasi fondasi editor BD Cut 2 dengan antarmuka BD Cut 3. Media diproses pada perangkat pengguna; web tidak memerlukan akun dan tidak mengunggah atau menyimpan media maupun histori editing di server.

> **Status:** versi pengembangan. Sebagian alat BD Cut 3 masih dikerjakan; lihat `TODO.md`. Build statis yang berhasil berarti situs dapat dibangun, bukan berarti seluruh fitur editor sudah lengkap.
> **Batas output:** maksimum Full HD 1080p (1920 × 1080 landscape atau 1080 × 1920 portrait); preset 2K/4K tidak disediakan.

## Kreator dan kontak

Kreator: **Bang D'Jack (Muhammad Zakaria Sultoni)**

Studio: **BD Studios Blitar**

Instagram: [@bangdjack.real](https://www.instagram.com/bangdjack.real/)

© 2026 BD Studios Blitar. All rights reserved.

## Menjalankan aplikasi web

Prasyarat: Node.js 20.9 atau lebih baru dan npm 10.9.9.

```bash
npm ci
npm run dev
```

Jalankan seluruh test sekali (cocok untuk CI):

```bash
npm test
```

Mode watch untuk pengembangan lokal:

```bash
npm run test:watch
```

Build static untuk Vercel:

```bash
npm run build
```

`vercel.json` menetapkan perintah install `npm ci`, build `npm run build`, dan header keamanan/cache. `next.config.ts` mengaktifkan Next.js static export (`output: "export"`) dan menghasilkan situs di `out/`. Saat menghubungkan repo di Vercel, gunakan framework preset Next.js dan biarkan platform mendeteksi hasil build; jangan set Output Directory kustom ke `out`, karena itu dapat membuat Vercel mencari `routes-manifest.json` yang memang tidak menjadi bagian dari static export. Pemrosesan media lokal tidak memerlukan server, database, login, atau secret environment variable.
Skrip build juga menyalin asset ONNX Runtime Web yang dipin ke `public/` dan menyiapkan manifest service worker di output statis.

## Aplikasi Android (APK)

APK BD Studios dibangun dari kode web yang sama dengan pola BD Cut 2: static export Next.js dibungkus **Capacitor 8** (`com.bdstudios.app`) dan dikompilasi dengan Gradle. Tiga layar mengikuti alur aplikasi ponsel:

- **Halaman utama** — header berisi nama aplikasi dan versi di kiri serta tombol pengaturan di kanan, dengan satu tombol **Mulai** di tengah.
- **Ruang Editor** — tombol kembali di kiri atas, label "Ruang Editor" di sampingnya, lalu ruang kerja editor seperti versi web.
- **Pengaturan** — tombol kembali di kiri atas, pengaturan bahasa/tema, keterangan aplikasi, kontak kreator, dan copyright. Tidak ada footer di layar mana pun; copyright hanya muncul di Pengaturan.

Untuk membangun APK debug:

```bash
npm ci
npm run android:apk
```

Hasilnya ada di `android/app/build/outputs/apk/debug/app-debug.apk`. APK siap pasang tersedia di [releases/BD-Studios-v3.9.9-debug.apk](releases/BD-Studios-v3.9.9-debug.apk) (sekitar 50 MB, package `com.bdstudios.app`, ditandatangani sertifikat debug).

SHA-256 APK:

```text
c75fe375a443430542097af3720735143f9d20d0def69b1bf19615bbd12efd98
```

Prasyarat JDK dan Android SDK, langkah build, plugin penyimpanan `MediaSaver`, serta pemecahan masalah dijelaskan di [docs/ANDROID_APK.md](docs/ANDROID_APK.md).

## Aset runtime lokal

Core FFmpeg.wasm single-thread dan multi-thread versi 0.12.10, worker, serta berkas WASM tersedia di `public/ffmpeg/`. Ekspor tidak mengunduh core FFmpeg dari CDN. Seluruh isi `public/ffmpeg/` berukuran sekitar 62,2 MiB (65,2 MB desimal); hosting perlu menyediakan ruang dan bandwidth yang memadai. AI model ONNX, runtime WASM, font, dan logo juga disajikan dari aset repo.

Core FFmpeg menggunakan lisensi GPL-2.0-or-later. Teks lisensi lengkap ada di `public/ffmpeg/LICENSE-GPL-2.0-or-later.txt`, dan catatan atribusi serta dependency tersedia di `docs/THIRD_PARTY_NOTICES.md`.

## Fitur fondasi BD Cut 2

Editor mencakup pemrosesan FFmpeg.wasm lokal, trim, gabung klip, crop/framing, ukuran dan format output, rotasi, penyesuaian gambar, teks dan overlay, musik/audio, kecepatan, preset ekspor, batch export, undo/redo, serta jalur Real-ESRGAN ONNX yang dipilih saat ekspor. Ketersediaan format dan performa bergantung pada dukungan codec, memori, dan kemampuan perangkat.
Jalur ekspor AI saat ini masih eksperimental dan belum mempunyai kontrol denoise tersendiri atau validasi kualitas visual A/B; detailnya ada di `docs/AI_ENGINE.md`.

Hasil render disediakan untuk diunduh langsung. Media dan project tidak pernah disimpan oleh server. Editor menyimpan proyek terakhir di perangkat saja — pengaturan, salinan video, dan histori undo — sehingga bisa dilanjutkan saat halaman dibuka kembali; tombol hapus data menghapus semuanya. Ekspor/import file project tetap tersedia sebagai tindakan manual.

## Lisensi dan atribusi

Lisensi proyek tercantum pada `LICENSE`; lisensi komponen pihak ketiga ada di `docs/THIRD_PARTY_NOTICES.md`. Model ONNX mempunyai lisensi tersendiri; lihat `docs/AI_ENGINE.md` sebelum mendistribusikan ulang model atau mengubah penggunaan komersialnya.

## Referensi teknis

Braincut oleh Braian PLAKU ([repositori sumber](https://github.com/swimmingbrain/braincut), lisensi MIT) ditinjau sebagai referensi untuk perilaku reverse, transform/mirror, animasi, dan komposisi latar. BD Cut 3 tetap memakai jalur editor dan ekspor FFmpeg.wasm miliknya sendiri; tidak ada aplikasi, aset, atau kode substantif Braincut yang disalin.

## Deployment ke VPS Ubuntu

Repository ini menyediakan mode deployment khusus VPS pada `npm run build:vps`. Mode tersebut tetap menghasilkan static export ke `out/`, tetapi mematikan telemetry, source map produksi, dan pemeriksaan TypeScript di dalam proses Next build untuk menurunkan kebutuhan memori. Jalankan lint dan type-check di CI atau komputer development sebelum deploy.

Untuk VPS Ubuntu dengan akses root:

```bash
cd /var/www/bd-studios-vps
bash deploy/install-vps.sh
```

Installer memasang Nginx, menyiapkan swap hingga 4 GiB bila diperlukan, menjalankan `npm ci`, membangun situs, dan mengaktifkan konfigurasi Nginx. Website kemudian dapat diakses melalui `http://IP-VPS`. VPS hanya menyajikan file statis; video, FFmpeg.wasm, dan Real-ESRGAN tetap diproses lokal di browser pengguna seperti versi asli.

Jika repository sudah diperbarui:

```bash
cd /var/www/bd-studios-vps
git pull
npm ci
npm run build:vps
systemctl reload nginx
```

### Eksperimen background video processing (VPS)

Repo ini juga menyediakan prototipe terpisah untuk upload dan pemrosesan video di VPS. Frontend/editor tetap static seperti sebelumnya; `build:vps` tidak menjalankan atau membutuhkan server ini. API built-in Node.js berjalan di `127.0.0.1:8787`, menyimpan state job dan file sementara di `/var/lib/bd-studios-vps/jobs`, dan worker hanya mengambil **satu job pada satu waktu**. Job berikutnya tetap berstatus `queued`.

Instalasi eksperimental (Ubuntu, root, setelah `npm run build:vps`):

```bash
sudo bash deploy/install-worker-vps.sh
sudo systemctl status bd-studios-jobs-api bd-studios-worker
curl http://127.0.0.1/api/health
```

Endpoint yang tersedia:

- `POST /api/auth/login` — menerima JSON `{ "username": "...", "password": "..." }`; kredensial dibaca hanya dari environment `AUTH_USERNAME` dan `AUTH_PASSWORD`, lalu mengeluarkan session cookie HttpOnly.
- `POST /api/auth/logout` — menghapus session cookie.
- `GET /api/auth/me` — memeriksa session saat ini tanpa mengembalikan data job.
- `POST /api/jobs` — upload raw body dengan header `x-file-name` dan opsional `x-job-mode: ffmpeg` (multipart belum diperlukan; raw upload sengaja didukung agar dependency tetap minimal). Wajib login.
- `GET /api/jobs/:id` — polling JSON status (`queued`, `running`, `done`, `error`) dan progress 0–100 jika durasi dapat dibaca. Wajib login.
- `GET /api/jobs/:id/download` — download MP4 ketika status `done`. Wajib login.
- `GET /api/health` — pemeriksaan health sederhana tanpa membuka data job.

Batas konservatif default adalah 512 MiB per upload, maksimum 100 file state, dan cleanup job selesai/gagal setelah 7 hari (`BD_MAX_UPLOAD_BYTES`, `BD_MAX_JOB_FILES`, dan `BD_CLEANUP_DAYS` dapat diubah di environment). Worker menjalankan `ffmpeg` native jika tersedia, mengonversi ke H.264/AAC MP4 dan menurunkan ukuran hingga maksimum 1920×1080. API background worker kini private-use dan mewajibkan session login untuk upload, polling, serta download; session token acak hanya disimpan in-memory dan akan berakhir saat service restart atau TTL habis. Installer meminta username (default `@bangdjack.real`) dan password tersembunyi sekali, menyimpan keduanya di `/etc/bd-studios-vps/auth.env` dengan mode 600, dan tidak pernah menaruh kredensial di repo/frontend. Untuk HTTPS cookie memakai `Secure`/`SameSite=None`; untuk akses HTTP via IP memakai `SameSite=Lax`. Belum ada kuota per akun, database, retry durable, atau rate-limit publik.

Mode `ai` sekarang memakai Real-ESRGAN native nyata: worker menjalankan `ffmpeg` sebagai decoder RGB stream, memproses satu frame per satu dengan `onnxruntime-node` dan model `public/models/realesr-general-x4v3.onnx`, lalu mengalirkan kembali frame ke `ffmpeg` encoder. Output dipertahankan pada ukuran input setelah batas maksimum 1920×1080; tile default 128 piksel dengan padding 16 (ubah ke 64 dengan `BD_AI_TILE_SIZE=64`). Hanya satu job diproses worker pada satu waktu.

Dependency server AI adalah `onnxruntime-node` dan `sharp`; installer memasang `build-essential`, menyalin model ke APP_DIR, dan menjalankan `npm ci --omit=dev`. Uji langsung tanpa frontend:

```bash
# Login dulu; simpan cookie hanya di client lokal, jangan di repo/log.
curl -c /tmp/bd-worker.cookies -H 'Content-Type: application/json' -d '{"username":"@bangdjack.real","password":"PASSWORD_YANG_DIISI_SAAT_INSTALL"}' http://127.0.0.1/api/auth/login
curl -b /tmp/bd-worker.cookies -X POST --data-binary @sample.mp4 -H 'x-file-name: sample.mp4' -H 'x-job-mode: ai' http://127.0.0.1/api/jobs
curl -b /tmp/bd-worker.cookies http://127.0.0.1/api/jobs/JOB_ID
curl -b /tmp/bd-worker.cookies -o enhanced.mp4 http://127.0.0.1/api/jobs/JOB_ID/download
```

Jika runtime native atau model tidak dapat dimuat, job masuk `error` dengan pesan instalasi/compatibility yang jelas; worker tidak mengklaim AI berhasil. Mode `ffmpeg` (alias `standard`) tetap memakai jalur native FFmpeg biasa.
