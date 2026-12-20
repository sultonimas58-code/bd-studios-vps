# TODO BD Cut 3 Web

## Adaptasi fitur BD Cut 2 ke visual/menu BD Cut 3

- [ ] Pertahankan semua fitur produk BD Cut 2 pada BD Cut 3; yang berubah adalah visual, susunan menu dan cara mengakses alat, bukan kemampuan yang sudah tersedia.
- [ ] Pertahankan validasi input dan preview lokal; trim; gabung video berurutan dan urut ulang klip; crop/framing fit/fill; ukuran output preset/custom; rotasi; koreksi warna/brightness/contrast/saturation; sharpness/denoise/stabilisasi sejauh jalur engine mendukung.
- [ ] Pertahankan teks dengan font/gaya/posisi/waktu; overlay gambar dengan posisi/ukuran/opasitas; soundtrack dengan mix/replace/loop; volume musik/audio asli, mute dan kecepatan.
- [ ] Pertahankan format MP4/WebM/MKV/GIF/MP3/WAV sesuai batas engine, profil/kualitas/estimasi, progres, pembatalan yang didukung, fallback engine, batch export, unduh hasil dan share link setelan tanpa berkas media.
- [ ] Pertahankan undo/redo, keyboard shortcuts, onboarding, pilihan bahasa/tema, privacy UI dan opsi kejernihan **Real-ESRGAN ONNX** di ekspor video. AI hanya berjalan saat dipilih, memproses frame lokal, dilanjutkan finalisasi FFmpeg, dan memberi keterangan batas format/perangkat.

## Struktur halaman dan tampilan BD Cut 3

- [ ] Halaman mengikuti urutan **HEADER → menu/ruang Video Editor → Tentang Aplikasi → Contact Us → FOOTER**; tidak ada panel aplikasi/informasi tambahan sebelum Contact Us.
- [ ] Gunakan logo terbaru pengguna, latar hitam/graphite sebagai default, desain responsif untuk Android/mobile dan desktop, dan dekorasi latar berbasis CSS (bukan PNG).
- [ ] Header menyediakan bahasa Indonesia/English dan mode gelap/terang; editor menyediakan tombol kembali di kiri atas serta undo/redo; tidak ada bottom navigation aplikasi.
- [ ] Menu editor tersusun persis: **Trim, Musik, Filter, Animasi, Teks, Overlay, Kecepatan, Subtitle, Peningkat HD, Latar belakang**. Tombol menampilkan aksi nyata, bukan placeholder.
- [ ] Preview langsung dapat diputar/jeda, merespons perubahan, mengikuti rasio output dan tidak menunggu transcoding awal yang lama.

## Media campuran, timeline, animasi dan subtitle

- [ ] Pengguna dapat memilih video dan gambar, menyisipkan, memilih, menyusun ulang, dan menghapus media di timeline; input tidak hanya mengganti media sebelumnya.
- [ ] Gambar dapat menjadi klip utama dengan durasi; media dan overlay dapat digeser serta di-zoom menggunakan sentuhan pada preview.
- [ ] Timeline, preview dan hasil render mempunyai urutan, durasi dan transformasi yang konsisten.
- [ ] Animasi **fade in, zoom in, zoom out, fade out, swirl, slide R** dapat digunakan pada video/gambar dan layer teks/overlay serta terlihat di preview dan ekspor.
- [ ] Subtitle dapat mengimpor SRT/WebVTT dan cue waktunya tampil pada preview serta hasil render.

## Menu Latar belakang

- [ ] Ratio tersedia: **Bebas, 1:1, 3:4, 4:5, 16:9, 9:16, 4:3, 2:3, 3:2, 2:1, 1:2, 21:9**.
- [ ] Pengguna dapat memilih warna atau gambar latar, mengatur volume, putar balik, mirror, serta crop dengan ratio pilihan.
- [ ] Ratio mengubah bentuk preview; posisi/zoom media dan frame output tetap sinkron.

## Privasi, identitas dan distribusi web

- [ ] Tidak perlu akun. Media tidak diunggah/disimpan di server; histori/media proyek web tidak dipulihkan setelah sesi berakhir; undo/redo berjalan selama sesi dan preferensi bahasa/tema boleh disimpan lokal.
- [ ] Setelah render hanya ada hasil lokal yang dapat diunduh; pesan harus persis: **“Segera DOWNLOAD hasil video karena tidak tersimpan di SERVER, pastikan layar tetap menyala selama proses rendering berlangsung”**.
- [ ] Contact/footer menampilkan Instagram **@bangdjack.real** dengan URL `https://www.instagram.com/bangdjack.real/` dan teks **“© 2026 BD Studios Blitar. All rights reserved.”**; tidak ada link GitHub pada UI.
- [ ] README mencantumkan Bang D'Jack (Muhammad Zakaria Sultoni) sebagai kreator, BD Studios Blitar sebagai studio, dan kontak Instagram; pertahankan seluruh lisensi serta atribusi upstream.
- [ ] Source menggunakan Next.js versi terbaru yang diverifikasi (16.5.1), static export Vercel dan lockfile npm yang dipin/deterministik; resolusi output maksimum Full HD 1080p (1920 × 1080 landscape / 1080 × 1920 portrait), tanpa preset 2K/4K. APK tidak diubah pada milestone web ini.
