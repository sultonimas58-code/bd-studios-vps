import type { InferenceSession as OrtInferenceSession } from "onnxruntime-web/webgpu";
import { loadOnnxModel, type AiInferenceSession } from "./onnxRuntime";

const MODEL_PATH = "/models/realesr-general-x4v3.onnx?v=1940a93ee08283a0a7286183186357b1688fe9fa8ede74604b424586aaddf112";
const MODEL_INPUT_NAME = "input";
const MODEL_OUTPUT_NAME = "output";
const MODEL_SCALE = 4;
const DEFAULT_TILE_SIZE = 128;
const DEFAULT_TILE_PADDING = 16;

/**
 * One tile of Real-ESRGAN on a phone takes a few seconds at most, even on the
 * CPU runtime. A tile that runs this long is wedged, and waiting forever is
 * what left the export dialog frozen at the same percentage.
 */
const DEFAULT_TILE_TIMEOUT_MS = 45_000;

/** Lets the page paint and answer a cancel click between tiles. */
function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function abortError(): DOMException {
  return new DOMException("Export cancelled", "AbortError");
}

async function runWithTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`AI inference timed out after ${Math.round(timeoutMs / 1000)}s.`)),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

type OutputScale = 1 | 2 | 4;
type TensorInputFeeds = Parameters<OrtInferenceSession["run"]>[0];

export interface RealEsrganOptions {
  /** Output size relative to the source. Defaults to 1 to preserve video dimensions. */
  scale?: OutputScale;
  /** Core source pixels processed per tile. Smaller values use less memory. */
  tileSize?: number;
  /** Context pixels around each tile to reduce seams. */
  tilePadding?: number;
  /** Cancels between tiles. */
  signal?: AbortSignal;
  /** How long a single tile may take before the enhancement gives up. */
  tileTimeoutMs?: number;
  /** Epoch milliseconds after which this frame is not worth finishing. */
  deadline?: number;
}

interface FloatOutput {
  dims: readonly number[];
  data: ArrayLike<number>;
  dispose?: () => void;
}

let modelSession: Promise<AiInferenceSession> | null = null;

function getModelSession(): Promise<AiInferenceSession> {
  if (!modelSession) {
    modelSession = loadOnnxModel(MODEL_PATH).catch((error: unknown) => {
      modelSession = null;
      throw error;
    });
  }
  return modelSession;
}

type ResolvedOptions = {
  scale: OutputScale;
  tileSize: number;
  tilePadding: number;
  signal?: AbortSignal;
  tileTimeoutMs: number;
  deadline?: number;
};

function validateOptions(options: RealEsrganOptions): ResolvedOptions {
  const scale = options.scale ?? 1;
  if (scale !== 1 && scale !== 2 && scale !== 4) {
    throw new RangeError("Skala Real-ESRGAN harus 1, 2, atau 4.");
  }

  const tileSize = options.tileSize ?? DEFAULT_TILE_SIZE;
  if (!Number.isSafeInteger(tileSize) || tileSize < 1) {
    throw new RangeError("Ukuran tile harus bilangan bulat positif.");
  }

  const tilePadding = options.tilePadding ?? DEFAULT_TILE_PADDING;
  if (!Number.isSafeInteger(tilePadding) || tilePadding < 0) {
    throw new RangeError("Padding tile harus bilangan bulat non-negatif.");
  }

  const tileTimeoutMs = options.tileTimeoutMs ?? DEFAULT_TILE_TIMEOUT_MS;
  if (!Number.isFinite(tileTimeoutMs) || tileTimeoutMs <= 0) {
    throw new RangeError("Batas waktu tile harus lebih dari nol.");
  }

  return { scale, tileSize, tilePadding, signal: options.signal, tileTimeoutMs, deadline: options.deadline };
}

function createNchwInput(
  pixels: Uint8ClampedArray,
  imageWidth: number,
  left: number,
  top: number,
  width: number,
  height: number
): Float32Array {
  const planeSize = width * height;
  const input = new Float32Array(3 * planeSize);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sourceIndex = ((top + y) * imageWidth + left + x) * 4;
      const pixelIndex = y * width + x;
      input[pixelIndex] = pixels[sourceIndex]! / 255;
      input[planeSize + pixelIndex] = pixels[sourceIndex + 1]! / 255;
      input[2 * planeSize + pixelIndex] = pixels[sourceIndex + 2]! / 255;
    }
  }

  return input;
}

function validateOutput(output: FloatOutput, inputWidth: number, inputHeight: number): void {
  const expectedWidth = inputWidth * MODEL_SCALE;
  const expectedHeight = inputHeight * MODEL_SCALE;
  if (
    output.dims.length !== 4 ||
    output.dims[0] !== 1 ||
    output.dims[1] !== 3 ||
    output.dims[2] !== expectedHeight ||
    output.dims[3] !== expectedWidth
  ) {
    throw new Error("Ukuran output Real-ESRGAN tidak sesuai dengan model x4.");
  }
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value * 255)));
}

/** Runs Real-ESRGAN on one video/image frame in the browser using local WASM CPU inference. */
export async function enhanceImageData(
  image: ImageData,
  options: RealEsrganOptions = {}
): Promise<ImageData> {
  if (typeof window === "undefined") {
    throw new Error("Real-ESRGAN hanya dapat dijalankan di browser.");
  }

  const { scale, tileSize, tilePadding, signal, tileTimeoutMs, deadline } = validateOptions(options);
  const { width, height, data: pixels } = image;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    throw new RangeError("Ukuran frame tidak valid.");
  }
  if (pixels.length !== width * height * 4) {
    throw new RangeError("Data frame harus menggunakan format RGBA.");
  }

  const outputWidth = width * scale;
  const outputHeight = height * scale;
  const outputPixels = new Uint8ClampedArray(outputWidth * outputHeight * 4);
  const session = await getModelSession();
  const ort = await import("onnxruntime-web/webgpu");
  const reduction = MODEL_SCALE / scale;

  for (let top = 0; top < height; top += tileSize) {
    if (signal?.aborted) throw abortError();
    const coreHeight = Math.min(tileSize, height - top);
    const inputTop = Math.max(0, top - tilePadding);
    const inputBottom = Math.min(height, top + coreHeight + tilePadding);

    for (let left = 0; left < width; left += tileSize) {
      if (signal?.aborted) throw abortError();
      if (deadline !== undefined && Date.now() > deadline) {
        throw new Error("AI inference is too slow on this device.");
      }
      const coreWidth = Math.min(tileSize, width - left);
      const inputLeft = Math.max(0, left - tilePadding);
      const inputRight = Math.min(width, left + coreWidth + tilePadding);
      const tileWidth = inputRight - inputLeft;
      const tileHeight = inputBottom - inputTop;
      const tensor = new ort.Tensor(
        "float32",
        createNchwInput(pixels, width, inputLeft, inputTop, tileWidth, tileHeight),
        [1, 3, tileHeight, tileWidth]
      );

      let output: FloatOutput | undefined;
      try {
        const feeds = { [MODEL_INPUT_NAME]: tensor } as TensorInputFeeds;
        const result = await runWithTimeout(session.run(feeds), tileTimeoutMs);
        output = result[MODEL_OUTPUT_NAME] as unknown as FloatOutput;
        validateOutput(output, tileWidth, tileHeight);

        const modelWidth = tileWidth * MODEL_SCALE;
        const modelLeft = (left - inputLeft) * MODEL_SCALE;
        const modelTop = (top - inputTop) * MODEL_SCALE;
        const outputPlaneSize = modelWidth * tileHeight * MODEL_SCALE;
        const outWidth = coreWidth * scale;
        const outHeight = coreHeight * scale;

        for (let y = 0; y < outHeight; y++) {
          const sourceY = modelTop + y * reduction;
          const sourceVideoY = top + Math.floor(y / scale);
          for (let x = 0; x < outWidth; x++) {
            const sourceX = modelLeft + x * reduction;
            const targetX = left * scale + x;
            const targetY = top * scale + y;
            const targetIndex = (targetY * outputWidth + targetX) * 4;
            let red = 0;
            let green = 0;
            let blue = 0;

            for (let sampleY = 0; sampleY < reduction; sampleY++) {
              for (let sampleX = 0; sampleX < reduction; sampleX++) {
                const modelIndex = (sourceY + sampleY) * modelWidth + sourceX + sampleX;
                red += output.data[modelIndex]!;
                green += output.data[outputPlaneSize + modelIndex]!;
                blue += output.data[2 * outputPlaneSize + modelIndex]!;
              }
            }

            const sampleCount = reduction * reduction;
            const sourceVideoX = left + Math.floor(x / scale);
            const alpha = pixels[(sourceVideoY * width + sourceVideoX) * 4 + 3]!;
            outputPixels[targetIndex] = clampByte(red / sampleCount);
            outputPixels[targetIndex + 1] = clampByte(green / sampleCount);
            outputPixels[targetIndex + 2] = clampByte(blue / sampleCount);
            outputPixels[targetIndex + 3] = alpha;
          }
        }
      } finally {
        tensor.dispose();
        output?.dispose?.();
      }

      // Real-ESRGAN's WASM calls are synchronous: without this the whole page
      // (progress, cancel button, watchdog) is frozen for the whole frame.
      await yieldToUi();
    }
  }

  return new ImageData(outputPixels, outputWidth, outputHeight);
}

/** Releases the lazy model session and allows it to be loaded again on the next frame. */
export async function disposeRealEsrgan(): Promise<void> {
  const current = modelSession;
  modelSession = null;
  if (!current) return;

  const session = await current.catch(() => null);
  if (session) await session.dispose();
}
