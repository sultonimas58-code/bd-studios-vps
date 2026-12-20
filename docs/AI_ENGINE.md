# Fondasi AI engine ONNX Runtime Web

BD-CUT menyertakan model Real-ESRGAN general x4v3 untuk peningkatan detail frame secara lokal. Opsi `Super tajam · AI` memproses setiap frame hasil render memakai WASM/CPU, lalu FFmpeg menyatukan video hasil AI dengan audio hasil ekspor. Video tidak diunggah ke server.

## Model dan lisensi

Berkas `public/models/realesr-general-x4v3.onnx` adalah ekspor ONNX dari bobot resmi Real-ESRGAN general-x4v3. Ekspor ini menggunakan opset 17, dimensi input dinamis, RGB NCHW float32 dalam rentang `[0, 1]`, serta menghasilkan frame 4×. Model card menyebut graph memakai operasi ONNX standar dan lisensi BSD 3-Clause. Provenance, checksum, dan notice lisensi disimpan di `public/models/README.md` dan `public/models/REAL-ESRGAN-LICENSE.txt`.

## Inferensi di browser

`src/lib/ai/onnxRuntime.ts` memuat `onnxruntime-web/wasm` secara dinamis. WASM menjadi provider CPU dengan satu thread. Runtime dan model hanya dimuat ketika inferensi pertama diminta, bukan saat aplikasi dibuka. ONNX Runtime Web mendukung inference browser privat/lokal dan menyediakan WASM sebagai CPU provider [dokumentasi web](https://onnxruntime.ai/docs/tutorials/web/).

`src/lib/ai/realEsrgan.ts` menyediakan API untuk satu frame:

```ts
import { enhanceImageData, disposeRealEsrgan } from "@/lib/ai/realEsrgan";

const enhancedFrame = await enhanceImageData(imageData, { scale: 1 });
await disposeRealEsrgan();
```

`imageData` berupa `ImageData` RGBA dari browser. Helper frame menerima `scale: 1`, `2`, atau `4`; skala 2×/4× tersedia pada API helper tetapi **belum digunakan oleh pipeline ekspor video**. `src/lib/ai/videoClarity.ts` saat ini selalu memanggil helper dengan `scale: 1`, jadi ukuran video ekspor tetap sama seperti render dasar, bukan upscale AI. Perhitungan dilakukan per tile 128 piksel dengan konteks 16 piksel untuk membatasi memori. Pipeline memindai frame pada 30 fps secara serial dan melaporkan progres; finalisasi FFmpeg mempertahankan audio render dasar dan memberi ulang timestamp CFR.

Model dapat merekonstruksi detail dan mungkin mengurangi sebagian artefak, tetapi belum ada uji visual A/B yang membuktikan peningkatan untuk berbagai sumber video. Adapter ONNX tidak mengekspos slider denoise terpisah; kualitas pengurangan noise tidak dijamin dan perlu diuji sebelum disebut sebagai fitur pemulihan noise yang andal.

Opsi AI tersedia untuk MP4, WebM, dan MKV. GIF dan ekspor audio-only tidak memakai model. Perenderan berlangsung di browser/perangkat Android; jangan tutup aplikasi selama proses. Inferensi CPU per frame dapat berlangsung lama pada ponsel. Browser memerlukan `MediaRecorder` serta `CanvasCaptureMediaStreamTrack.requestFrame()`.

## Pemuatan dan cache model

Model menggunakan path same-origin `/models/realesr-general-x4v3.onnx` dengan query checksum sebagai kunci versi cache. Service worker mengecualikan model dari precache awal dan menyimpannya pada cache engine setelah inferensi pertama. Dengan begitu ukuran model tidak diunduh saat aplikasi baru dibuka. Di Android, berkas model ikut masuk ke paket statis aplikasi.

Aset WASM yang cocok dengan versi package disalin oleh `scripts/copy-onnx-runtime-assets.mjs`. `scripts/build-sw-manifest.mjs` tidak memasukkan runtime WASM atau model AI ke precache. Model ONNX dan loader/WASM ONNX Runtime harus tetap berpasangan dengan versi yang dipin di repository [panduan deployment](https://onnxruntime.ai/docs/tutorials/web/deploy.html).

## Batas implementasi saat ini

API model memproses `ImageData` satu frame dalam satu waktu. Fitur ini bukan pratinjau real-time dan dapat memakan waktu pada ponsel. Hasilnya direkam lokal sebagai video sementara sebelum FFmpeg melakukan finalisasi; pembatalan menghentikan frame berikutnya, melepaskan stream, dan membuang sesi model. WebGPU dapat diuji sebagai akselerasi opsional kelak, tetapi bukan jalur dasar [panduan WebGPU](https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html).

## Pemeriksaan

```bash
bun run lint
bun x tsc --noEmit
bun run test --run src/lib/ai/onnxRuntime.test.ts src/lib/ai/realEsrgan.test.ts src/lib/tests/serviceWorker.test.ts
bun run build
bun run android:apk
```


## Worker Ubuntu VPS (server-side)

Worker eksperimental di `server/jobs-worker.mjs` juga menyediakan jalur server-side yang nyata. Mode `ai` mendecode video dengan native FFmpeg ke stream RGB, memproses satu frame pada satu waktu memakai `onnxruntime-node` CPU dan model repo `public/models/realesr-general-x4v3.onnx`, kemudian mengencode kembali ke MP4 sambil mempertahankan audio. Tile default 128 dengan padding 16 (64/128 didukung melalui `BD_AI_TILE_SIZE`), output scale selalu 1, dan resolusi dibatasi maksimum 1920×1080. Model tetap menghasilkan x4 secara internal lalu output tile dirata-ratakan 4×4 untuk mempertahankan resolusi video.

Prasyarat: Node.js 20+, native `ffmpeg`/`ffprobe`, dependency `onnxruntime-node` dan `sharp` dari `npm ci`, serta file model. Jalankan `sudo bash deploy/install-worker-vps.sh`; installer menyalin `public/models` ke APP_DIR. Jalur server hanya memproses satu job aktif. Bila model/runtime gagal dimuat, job berstatus `error` dengan detail nyata, bukan fallback palsu.
