import { resolve } from "node:path";

const MODEL_SCALE = 4;
const MODEL_INPUT_NAME = "input";
const MODEL_OUTPUT_NAME = "output";
const DEFAULT_TILE_SIZE = 128;
const DEFAULT_TILE_PADDING = 16;
const MODEL_PATH = resolve(process.env.BD_REALESRGAN_MODEL || new URL("../public/models/realesr-general-x4v3.onnx", import.meta.url).pathname);

let runtimePromise;
let sessionPromise;

function getErrorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

async function getSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      let ort;
      try {
        ort = await import("onnxruntime-node");
      } catch (error) {
        throw new Error(`Real-ESRGAN server membutuhkan dependency onnxruntime-node. Jalankan npm ci terlebih dahulu. Detail: ${getErrorMessage(error)}`);
      }
      try {
        const session = await ort.InferenceSession.create(MODEL_PATH, {
          executionProviders: ["cpu"],
          graphOptimizationLevel: "all",
        });
        return { ort, session };
      } catch (error) {
        throw new Error(`Real-ESRGAN gagal memuat model ${MODEL_PATH}. Pastikan file model ada dan runtime native Ubuntu kompatibel. Detail: ${getErrorMessage(error)}`);
      }
    })().catch((error) => {
      sessionPromise = null;
      throw error;
    });
  }
  return sessionPromise;
}

function createNchwInput(rgb, imageWidth, left, top, width, height) {
  const planeSize = width * height;
  const input = new Float32Array(3 * planeSize);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sourceIndex = ((top + y) * imageWidth + left + x) * 3;
      const pixelIndex = y * width + x;
      input[pixelIndex] = rgb[sourceIndex] / 255;
      input[planeSize + pixelIndex] = rgb[sourceIndex + 1] / 255;
      input[2 * planeSize + pixelIndex] = rgb[sourceIndex + 2] / 255;
    }
  }
  return input;
}

function validateFrame(rgb, width, height) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    throw new RangeError("Ukuran frame RGB tidak valid.");
  }
  if (!Buffer.isBuffer(rgb) || rgb.length !== width * height * 3) {
    throw new RangeError("Frame Real-ESRGAN harus berupa Buffer RGB packed.");
  }
}

function validateOutput(output, inputWidth, inputHeight) {
  const dims = output?.dims || [];
  if (dims.length !== 4 || Number(dims[0]) !== 1 || Number(dims[1]) !== 3 || Number(dims[2]) !== inputHeight * MODEL_SCALE || Number(dims[3]) !== inputWidth * MODEL_SCALE) {
    throw new Error(`Output Real-ESRGAN tidak sesuai model x4 (dims: ${JSON.stringify(dims)}).`);
  }
}

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value * 255)));
}

/**
 * Enhance exactly one RGB frame. The model always runs at x4 internally;
 * scale=1 averages each 4x4 output block back to the original dimensions.
 */
export async function enhanceRgbFrame(rgb, width, height, options = {}) {
  validateFrame(rgb, width, height);
  const tileSize = options.tileSize ?? DEFAULT_TILE_SIZE;
  const tilePadding = options.tilePadding ?? DEFAULT_TILE_PADDING;
  if (![64, 128].includes(tileSize)) throw new RangeError("BD_AI_TILE_SIZE hanya boleh 64 atau 128.");
  if (!Number.isSafeInteger(tilePadding) || tilePadding < 0 || tilePadding > tileSize) throw new RangeError("Padding tile Real-ESRGAN tidak valid.");

  const { ort, session } = await getSession();
  const output = Buffer.allocUnsafe(width * height * 3);
  for (let top = 0; top < height; top += tileSize) {
    const coreHeight = Math.min(tileSize, height - top);
    const inputTop = Math.max(0, top - tilePadding);
    const inputBottom = Math.min(height, top + coreHeight + tilePadding);
    for (let left = 0; left < width; left += tileSize) {
      const coreWidth = Math.min(tileSize, width - left);
      const inputLeft = Math.max(0, left - tilePadding);
      const inputRight = Math.min(width, left + coreWidth + tilePadding);
      const tileWidth = inputRight - inputLeft;
      const tileHeight = inputBottom - inputTop;
      const tensor = new ort.Tensor("float32", createNchwInput(rgb, width, inputLeft, inputTop, tileWidth, tileHeight), [1, 3, tileHeight, tileWidth]);
      const result = await session.run({ [MODEL_INPUT_NAME]: tensor });
      const frame = result[MODEL_OUTPUT_NAME];
      validateOutput(frame, tileWidth, tileHeight);
      const data = frame.data;
      const modelWidth = tileWidth * MODEL_SCALE;
      const modelLeft = (left - inputLeft) * MODEL_SCALE;
      const modelTop = (top - inputTop) * MODEL_SCALE;
      const planeSize = modelWidth * tileHeight * MODEL_SCALE;
      for (let y = 0; y < coreHeight; y += 1) {
        for (let x = 0; x < coreWidth; x += 1) {
          const modelIndex = (modelTop + y * MODEL_SCALE) * modelWidth + modelLeft + x * MODEL_SCALE;
          let red = 0, green = 0, blue = 0;
          for (let sy = 0; sy < MODEL_SCALE; sy += 1) {
            for (let sx = 0; sx < MODEL_SCALE; sx += 1) {
              const sample = modelIndex + sy * modelWidth + sx;
              red += data[sample];
              green += data[planeSize + sample];
              blue += data[2 * planeSize + sample];
            }
          }
          const target = ((top + y) * width + left + x) * 3;
          output[target] = clampByte(red / 16);
          output[target + 1] = clampByte(green / 16);
          output[target + 2] = clampByte(blue / 16);
        }
      }
    }
  }
  return output;
}

export async function disposeRealEsrgan() {
  const current = sessionPromise;
  sessionPromise = null;
  if (!current) return;
  const loaded = await current.catch(() => null);
  await loaded?.session.release?.();
}

export const REAL_ESRGAN_MODEL_PATH = MODEL_PATH;
