import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageRoot = resolve(projectRoot, "node_modules/onnxruntime-web");
const packageJson = JSON.parse(readFileSync(resolve(packageRoot, "package.json"), "utf8"));
const sourceDirectory = resolve(packageRoot, "dist");
const destinationDirectory = resolve(projectRoot, "public/onnxruntime");
// The WebGPU (JSEP) build loads the JSEP glue and, for async WebGPU calls,
// the asyncify variant. The CPU backend inside the same build uses JSEP too.
const runtimeFiles = [
  "ort-wasm-simd-threaded.jsep.mjs",
  "ort-wasm-simd-threaded.jsep.wasm",
  "ort-wasm-simd-threaded.asyncify.mjs",
  "ort-wasm-simd-threaded.asyncify.wasm",
];

rmSync(destinationDirectory, { recursive: true, force: true });
mkdirSync(destinationDirectory, { recursive: true });

for (const filename of runtimeFiles) {
  const source = resolve(sourceDirectory, filename);
  const destination = resolve(destinationDirectory, filename);
  copyFileSync(source, destination);
  console.log(`Copied ONNX Runtime Web ${packageJson.version}: ${filename} (${statSync(destination).size} bytes)`);
}
