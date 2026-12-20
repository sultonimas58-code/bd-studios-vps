# Membuat APK Android BD Studios

APK BD Studios memakai pola yang sama dengan BD Cut 2: aplikasi web Next.js di-*export* statis, lalu dibungkus **Capacitor 8** dan dibangun dengan Gradle. Tidak ada server khusus; seluruh aplikasi berjalan di WebView perangkat.

## Identitas aplikasi

| Item | Nilai |
| --- | --- |
| Nama aplikasi | BD Studios |
| Application ID | `com.bdstudios.app` |
| Versi | `3.9.9` (versionCode 50) |
| minSdk | 24 (Android 7.0) |
| compileSdk / targetSdk | 36 |
| Web directory | `out/` |

## Prasyarat

- Node.js 20.9 atau lebih baru dan npm 10.9.9
- JDK 17 atau 21 (Gradle 8.14.3)
- Android SDK dengan `platforms;android-36`, `build-tools;36.0.0`, dan `platform-tools`
- Variabel `ANDROID_HOME` (atau berkas `android/local.properties` berisi `sdk.dir=...`)

Di Ubuntu, Android SDK dapat dipasang dengan command-line tools resmi:

```bash
export ANDROID_HOME=$HOME/android-sdk
mkdir -p "$ANDROID_HOME/cmdline-tools"
curl -sSLo /tmp/cmdtools.zip https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
unzip -q /tmp/cmdtools.zip -d /tmp/cmdtools
mv /tmp/cmdtools/cmdline-tools "$ANDROID_HOME/cmdline-tools/latest"
yes | "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --licenses
"$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" "platform-tools" "platforms;android-36" "build-tools;36.0.0"
```

## Build sekali jalan

```bash
npm ci
npm run android:apk
```

Perintah tersebut menjalankan tiga tahap:

1. `npm run build` — menyalin aset ONNX Runtime, `next build --webpack` dengan static export (`trailingSlash: true` agar setiap rute punya `index.html`), lalu membuat manifest service worker.
2. `npx cap sync android` — menyalin `out/` ke `android/app/src/main/assets/public` dan mendaftarkan plugin.
3. `cd android && ./gradlew assembleDebug` — menghasilkan APK debug.

Hasil build:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

Langkah manual yang setara:

```bash
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

Untuk membuka proyek di Android Studio: `npm run android:open`.

## Penyesuaian khusus Android

- **Routing statis**: `next.config.ts` memakai `trailingSlash: true` supaya `/editor/` dan `/setting/` tersedia sebagai `index.html` di WebView.
- **Penanda native**: `src/app/layout.tsx` menulis `data-native-android="true"` pada `<html>` ketika berjalan di Capacitor Android. CSS `globals.css` memakai penanda ini untuk menyesuaikan header, panel, tombol, dan area unggah.
- **Simpan hasil ekspor**: WebView tidak mengunduh `blob:` seperti browser biasa, sehingga plugin native `MediaSaver` (`android/app/src/main/java/com/bdstudios/app/MediaSaverPlugin.java`) menulis hasil ekspor per potongan 768 KB ke `Downloads/BD Studios/`. Sisi web ada di `src/lib/nativeDownloads.ts` dan dipakai oleh `DownloadOnlyResult`, `DownloadResult`, `BatchExport`, serta `VideoPreview`.
- **Ikon dan splash**: `python3 scripts/generate-android-assets.py` membuat ulang seluruh `mipmap-*` dan `drawable*/splash.png` dari `public/brand/bd-studios-official.png`.
- **FFmpeg**: WebView tidak menyediakan header COOP/COEP, jadi `crossOriginIsolated` bernilai `false` dan FFmpeg otomatis memakai core single-thread. Ekspor tetap berjalan, hanya lebih lambat daripada web.
- **Internet**: aplikasi tetap meminta izin `INTERNET` untuk telemetry opsional dan pemuatan font, tetapi media tidak diunggah.

## Memasang APK

Salin `app-debug.apk` ke perangkat Android, buka berkasnya, lalu izinkan "Instal dari sumber ini" bila diminta. APK debug ditandatangani dengan sertifikat debug, jadi cukup untuk pemasangan langsung, bukan untuk Play Store.

Jika ingin versi rilis bertanda tangan sendiri, buat keystore lalu tambahkan `signingConfigs` pada `android/app/build.gradle`, dan jalankan:

```bash
cd android && ./gradlew assembleRelease
```

## Menaikkan versi

Ubah tiga tempat agar konsisten:

1. `src/lib/appInfo.ts` — `APP_VERSION`
2. `android/app/build.gradle` — `versionCode` dan `versionName`
3. `package.json` — `version`

Setelah itu jalankan `npm run android:apk` lagi dan ganti berkas APK di `releases/`.

## Pemecahan masalah

- **`SDK location not found`** — pastikan `ANDROID_HOME` di-set atau `android/local.properties` berisi `sdk.dir=`.
- **Gradle kehabisan memori** — naikkan `org.gradle.jvmargs` di `android/gradle.properties` (proyek ini memakai `-Xmx4096m`).
- **Halaman editor kosong setelah dibuka** — jalankan `npx cap sync android` setelah `npm run build`; jangan menyalin `out/` secara manual.
- **Tombol unduh tidak menyimpan berkas** — pastikan APK dibangun dari sumber ini sehingga `MediaSaverPlugin` terdaftar di `MainActivity`; periksa juga folder `Downloads/BD Studios/`.

## Rilis ke Google Play

APK di folder `releases/` adalah build **debug** (sertifikat debug), cukup untuk uji coba tapi **tidak bisa** diunggah ke Play Store. Langkah rilis:

1. Buat keystore rilis (simpan file dan kata sandinya dengan aman; kehilangannya berarti tidak bisa memperbarui aplikasi):
   `keytool -genkeypair -v -keystore bdstudios-release.jks -alias bdstudios -keyalg RSA -keysize 2048 -validity 10000`
2. Tambahkan ke `android/keystore.properties` (jangan commit):
   `storeFile=../bdstudios-release.jks`, `storePassword=…`, `keyAlias=bdstudios`, `keyPassword=…`
3. Tambahkan `signingConfigs.release` di `android/app/build.gradle` dan pakai pada `buildTypes.release`, lalu jalankan:
   `./gradlew bundleRelease` — hasilnya `android/app/build/outputs/bundle/release/app-release.aab`.
4. Unggah AAB tersebut ke Play Console, lengkapi kebijakan privasi, ikon, tangkapan layar, dan formulir keamanan data.

Catatan teknis: pemrosesan video berjalan di FFmpeg.wasm di dalam WebView, sehingga memori WebView (bukan ukuran berkas) yang menjadi batas praktis. Untuk klip yang sangat besar, penggabungan memakai jalur *stream copy* (tanpa enkode ulang) sehingga selesai dalam hitungan detik; bila klip berbeda codec/ukuran, aplikasi otomatis beralih ke enkode ulang yang lebih lambat.
