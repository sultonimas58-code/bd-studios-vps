import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const files = [
  ["/ffmpeg/core-0.12.10/ffmpeg-core.js", "public/ffmpeg/core-0.12.10/ffmpeg-core.js"],
  ["/ffmpeg/core-0.12.10/ffmpeg-core.wasm", "public/ffmpeg/core-0.12.10/ffmpeg-core.wasm"],
  ["/ffmpeg/core-mt-0.12.10/ffmpeg-core.js", "public/ffmpeg/core-mt-0.12.10/ffmpeg-core.js"],
  ["/ffmpeg/core-mt-0.12.10/ffmpeg-core.wasm", "public/ffmpeg/core-mt-0.12.10/ffmpeg-core.wasm"],
  ["/ffmpeg/core-mt-0.12.10/ffmpeg-core.worker.js", "public/ffmpeg/core-mt-0.12.10/ffmpeg-core.worker.js"],
] as const;

for (const [url, file] of files) {
  const hash = createHash("sha384").update(readFileSync(resolve(process.cwd(), file))).digest("base64");
  console.log(`"${url}": "sha384-${hash}"`);
}
