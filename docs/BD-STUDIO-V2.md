# BD Studio (v2)

- Preset output piksel nyata: 480p (854×480), 720p (1280×720), 1080p (1920×1080), 2K (2560×1440), dan 4K (3840×2160).
- Overlay hanya glyph teks; opsi bingkai/caption box dihapus dari UI. Outerline tersedia 0–12 px.
- Watermark permanen `BD Studio` di kiri atas, putih dengan opacity 65%.
- `Anime upscale clarity` memakai Lanczos + unsharp saat export.

Dokumentasi Real-ESRGAN anime video menjelaskan model `realesr-animevideov3` sebagai pipeline ekstraksi frame → inferensi GPU → penggabungan frame. Static Next.js + FFmpeg WASM yang menjadi dasar APK ini tidak dapat menjalankan binary Vulkan/PyTorch tanpa runtime native GPU. Karena itu v2 menanamkan jalur peningkatan visual offline yang bekerja di APK, tanpa mengklaim sebagai inferensi model Real-ESRGAN.

Referensi: https://github.com/xinntao/Real-ESRGAN/blob/master/docs/anime_video_model.md
