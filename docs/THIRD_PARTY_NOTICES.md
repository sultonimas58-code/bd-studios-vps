# Third-party notices

BD Cut 3 bundles open-source browser media-processing components. The licenses below apply to those components and are separate from the project license in the repository-root `LICENSE` file.

## FFmpeg.wasm core assets

The files under `public/ffmpeg/core-0.12.10/` and `public/ffmpeg/core-mt-0.12.10/` are the UMD distribution files from `@ffmpeg/core` and `@ffmpeg/core-mt`, version 0.12.10. The packages declare **GPL-2.0-or-later**. These FFmpeg.wasm core packages are maintained by the FFmpeg.wasm contributors and use the FFmpeg project for media processing. The full GPL version 2 license text is included at `public/ffmpeg/LICENSE-GPL-2.0-or-later.txt`.

The repository keeps both single-threaded and multi-threaded core files, including JavaScript, WebAssembly, and the multi-thread worker, so the application can load them from its own origin. When redistributing the application or its build, retain this notice and comply with the applicable GPL terms for the bundled core binaries.

## JavaScript wrappers and ONNX Runtime

The application also uses these packages through the npm lockfile: `@ffmpeg/ffmpeg` 0.12.15 (MIT), `@ffmpeg/util` 0.12.2 (MIT), and `onnxruntime-web` 1.31.1 (MIT). Their package license and version metadata are recorded in `package-lock.json`.

ONNX model files are separate assets with their own source and license terms. Review `docs/AI_ENGINE.md` and each model's included metadata before redistributing model files.

## Technical reference

Braincut by Braian PLAKU ([source repository](https://github.com/swimmingbrain/braincut), MIT) was reviewed as a technical reference for reverse playback, transforms, animation, and background composition. BD Cut 3 uses its own FFmpeg.wasm export path; no Braincut application, assets, or substantial source code are bundled here.
