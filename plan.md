# Rencana Implementasi BD Cut 3 Web

## Tujuan

Membangun BD Cut 3 web dengan **semua fitur produk BD Cut 2 sebagai baseline fungsional**, tetapi mengganti susunan menu, visual, dan alur kerja menjadi ruang editor BD Cut 3 seperti APK/referensi pengguna. Source BD Cut 2 menjadi fondasi teknis dan tidak dimodifikasi. Penambahan khas BD Cut 3 (timeline video/gambar, animasi, subtitle, rasio/latar dan interaksi sentuh) harus menjadi fungsi nyata di preview dan ekspor.

Milestone ini hanya web; APK tidak diubah sampai versi web selesai dan dibahas terpisah. Targetnya Vercel tanpa server aplikasi, akun, atau penyimpanan media server-side. Media diproses di browser/perangkat dan hasil render hanya diunduh. Resolusi output dibatasi ke **Full HD 1080p** (1920 × 1080 landscape / 1080 × 1920 portrait), tanpa pilihan 2K/4K. Stack tetap Next.js **16.5.1** (terbaru yang terdaftar pada npm saat diperiksa), React, static export, Node, serta package manager npm yang dipin sesuai versi build environment.

## Pengalaman, susunan halaman, dan fitur

- Workspace mobile-first, responsif, latar hitam/graphite dengan tema gelap sebagai default. Header memiliki tombol kembali ke beranda di kiri; di kanan tersedia bahasa Indonesia/English dan pilihan mode gelap/terang. Pada workspace tidak ada bottom navigation aplikasi; navigasi kembali menggunakan tombol kiri atas.
- Susunan halaman utama: **HEADER → menu/ruang Video Editor → Tentang Aplikasi → Contact Us → FOOTER**. Tidak ada panel informasi tambahan yang disisipkan sebelum Contact Us. Di editor, tampilkan preview yang langsung merespons, kontrol putar/jeda, timeline dan dock tools; layout desktop memberi ruang tambahan tanpa mengubah hierarki mobile.
- Urutan menu editor: **Trim, Musik, Filter, Animasi, Teks, Overlay, Kecepatan, Subtitle, Peningkat HD, Latar belakang**. Menu hanya berisi kontrol yang benar-benar berfungsi, bukan placeholder. Header editor menempatkan undo/redo serta setelan yang diperlukan.
- Input menerima video dan gambar. Pengguna dapat menyisipkan, memilih, mengurutkan dan menghapus media pada timeline; gambar dapat menjadi klip utama dengan durasi tertentu, bukan hanya overlay. Media/layer dapat digeser dan di-zoom dengan sentuhan. Preview memakai decoder browser dan menampilkan rasio output yang sedang dipilih tanpa penyiapan/transcoding panjang.
- Latar belakang mengatur ratio **Bebas, 1:1, 3:4, 4:5, 16:9, 9:16, 4:3, 2:3, 3:2, 2:1, 1:2, 21:9**, warna/latar gambar, volume, putar balik, mirror, dan crop. Bentuk frame preview berubah mengikuti ratio; isi media dapat diposisikan/di-zoom.
- Animasi **fade in, zoom in, zoom out, fade out, swirl, slide R** berlaku untuk klip video/gambar dan layer teks/overlay; tampil di preview serta diterapkan ke ekspor. Subtitle mengimpor SRT/WebVTT dengan waktu cue yang sinkron di preview dan hasil render.
- Pertahankan seluruh fitur produk BD Cut 2: validasi dan preview video lokal; trim; gabung dan susun ulang klip video; crop/framing fit/fill; ukuran preset/custom; rotasi; koreksi warna/brightness/contrast/saturation; sharpness, denoise dan stabilisasi bila tersedia pada jalur engine; teks dengan font/gaya/posisi/rentang waktu; overlay gambar dengan posisi/ukuran/opasitas; musik, mix/replace/loop, volume audio asli/musik, mute dan kecepatan; format MP4/WebM/MKV/GIF/MP3/WAV sesuai batas engine; profil/quality dan estimasi ukuran; progres, pembatalan, fallback engine, batch export, undo/redo, shortcut, onboarding, bahasa/tema, privacy, unduhan dan share link setelan tanpa media.
- Pertahankan **Real-ESRGAN ONNX** sebagai opsi kejernihan/upscale saat ekspor video. Model dimuat saat dipilih, memproses frame secara lokal, lalu hasilnya difinalisasi oleh FFmpeg. Batas format/perangkat harus dijelaskan.
- Sesudah render tampilkan download dan keterangan persis: **“Segera DOWNLOAD hasil video karena tidak tersimpan di SERVER, pastikan layar tetap menyala selama proses rendering berlangsung”**.
- Gunakan logo terbaru yang dikirim pengguna; buat ornamen latar dengan CSS (bukan gambar raster dekoratif). Footer menampilkan Instagram **@bangdjack.real** pada tautan `https://www.instagram.com/bangdjack.real/` serta **“© 2026 BD Studios Blitar. All rights reserved.”**. Jangan tampilkan link GitHub pada UI aplikasi.
- Web tidak menyimpan histori/media proyek di server dan tidak perlu login. Undo/redo tetap bekerja di sesi aktif; berkas media ada di memori sesi browser. Preferensi tema/bahasa boleh lokal, tetapi tidak ada restore otomatis histori/media setelah sesi berakhir.

## Pendekatan teknis

Adaptasikan source BD Cut 2 ke project WebDev BD Cut 3. Kecualikan `.git`, APK/release binary, build, cache dan secret; jangan mengubah repository BD Cut 2. Pertahankan dependency yang dipakai, model/runtime ONNX, worker FFmpeg beserta integrity checks, aset/font/lisensi, dan tes relevan. Karena Bun tidak tersedia di environment build ini, pin npm pada versi terpasang dan hasilkan `package-lock.json` deterministik dari dependency source; hapus lockfile Bun agar Vercel memakai satu lockfile yang jelas. Next.js tetap 16.5.1. Metadata, nama package, README, halaman dan branding disesuaikan untuk BD Cut 3.

Audit menemukan BD Cut 2 memiliki editor video tunggal, gabung beberapa video sebagai proses terpisah, overlay gambar, parser subtitle, serta jalur Real-ESRGAN yang benar-benar terhubung ke ekspor. Fondasi timeline belum menjadi editor media campuran, sementara animasi belum menjadi kontrol ekspor. Karena itu, state/timeline dan graph FFmpeg perlu diperluas untuk video/gambar, durasi, urutan, animasi, subtitle, rasio/latar dan gesture; jangan menyamarkan fitur yang belum tersambung. Pertahankan semua fitur BD Cut 2 yang disebut di atas, kecuali persistensi histori/media yang dikecualikan khusus untuk web.

## Struktur utama

- `src/app/`: route utama/editor, layout/metadata, CSS global, About/Contact/Privacy.
- `src/components/`: header/beranda, preview/canvas, timeline, tool dock, panel kontrol, progres/hasil ekspor, About/Contact, bahasa/tema, serta alat editor.
- `src/hooks/`: state media/layer, pointer/touch, undo/redo, preview, dan koordinasi ekspor.
- `src/lib/`: tipe/state, parsing subtitle, ratio/crop/animasi, FFmpeg args/worker, ONNX/Real-ESRGAN, unduhan dan utilitas.
- `public/`: logo/ikon, manifest, model/runtime ONNX, font, dan aset UI.
- `scripts/`: skrip build untuk runtime assets/manifest static export.
- Root: `package.json`, `package-lock.json`, Next/Vercel config, README dan lisensi/atribusi.

## Arah desain

**Gerakan desain:** ruang kerja video-production dark studio yang mobile-native; mengadaptasi visual/pola kerja BD Cut 3, tanpa menyalin aset YouCut/CapCut.

**Prinsip inti:** preview jadi fokus; kontrol mudah disentuh; status ekspor jelas; sifat pemrosesan lokal diterangkan jujur.

**Filosofi warna:** hitam/graphite menjaga fokus ke media; putih/abu menjaga hierarki; cyan-biru neon logo untuk seleksi/playhead; merah logo hemat untuk ekspor/perhatian.

**Paradigma layout:** header tipis; preview; timeline; tool dock horizontal di bawah ruang kerja (bukan navbar); panel kontekstual; desktop menambah ruang samping.

**Elemen khas:** playhead cyan tipis, frame preview berkarakter monitor, dan aksen merah pada aksi/progres ekspor.

**Interaksi:** perubahan langsung terlihat; gesture drag/zoom mengikuti pointer dan sentuhan; kontrol utama mudah dijangkau; undo/redo dan progres tetap jelas.

**Animasi UI:** transisi singkat 140–220 ms, progres berdasarkan kerja nyata, dekorasi ringan, hormati `prefers-reduced-motion`; animasi klip mengikuti rentang waktunya.

**Tipografi:** Geist/Inter atau sans modern; angka waktu tabular; label ringkas dan terbaca pada ponsel.

**Esensi merek:** editor BD Studios Blitar untuk kreator yang menyusun, mengolah, memperjelas, lalu mengunduh media dari perangkat; **responsif, langsung, privat**.

**Suara merek:** ringkas, akrab, jujur; contoh “Pilih media, lalu mulai potong.” dan “Render selesai — unduh sekarang; hasil tidak disimpan di server.”

**Wordmark/logo:** gunakan logo baru dari pengguna pada beranda/header dan favicon tanpa menggambar ulang; ornamen lain dibuat dengan CSS.

**Warna merek:** cyan listrik dari cincin neon logo BD Cut; merah sebagai aksen sekunder CTA ekspor.

## Batas

FFmpeg/WebAssembly dan ONNX dapat memerlukan waktu/memori besar untuk video panjang dan perangkat mobile. UI menampilkan progres, pembatalan bila didukung, peringatan ukuran yang relevan, serta instruksi agar layar tetap aktif. Ekspor hanya disebut selesai ketika file siap diunduh. Vercel hanya menyajikan aplikasi; media tidak dikirim ke server. APK adalah tahap berikutnya.
