import type { InferenceSession as OrtInferenceSession } from "onnxruntime-web/webgpu";

const WASM_ASSET_DIRECTORY = "/onnxruntime/";
/**
 * The WebGPU build of the runtime uses the JSEP binary, which also contains
 * the CPU backend. The WASM-only build cannot create a WebGPU session at all,
 * which is why AI clarity used to run on the CPU everywhere.
 */
const WASM_BINARY = "ort-wasm-simd-threaded.jsep.wasm";
const WASM_LOADER = "ort-wasm-simd-threaded.jsep.mjs";

export type AiEngineState = "idle" | "initializing" | "ready" | "error";
export type AiInputFeeds = Parameters<OrtInferenceSession["run"]>[0];
export type AiInferenceOutputs = Awaited<ReturnType<OrtInferenceSession["run"]>>;
export type OnnxModelSource = string | ArrayBuffer | Uint8Array;

type OnnxRuntime = typeof import("onnxruntime-web/webgpu");

export interface AiEngineStatus {
  state: AiEngineState;
  error: string | null;
}

export interface BrowserCompatibility {
  supported: boolean;
  reasons: string[];
}

export class AiEngineError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "AiEngineError";
  }
}

let runtime: OnnxRuntime | null = null;
let initialization: Promise<void> | null = null;
let state: AiEngineState = "idle";
let lastError: string | null = null;
const activeSessions = new Set<AiInferenceSession>();

/**
 * Set once a WebGPU session failed to build (driver or model layout), so later
 * sessions go straight to the CPU runtime instead of failing again.
 */
let webGpuUnusable = false;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function checkBrowserCompatibility(): BrowserCompatibility {
  const reasons: string[] = [];

  if (typeof window === "undefined") {
    reasons.push("AI engine hanya dapat dijalankan di browser.");
  }
  if (typeof WebAssembly === "undefined" || typeof WebAssembly.compile !== "function") {
    reasons.push("Browser ini tidak mendukung WebAssembly.");
  }
  if (typeof fetch !== "function") {
    reasons.push("Browser ini tidak menyediakan Fetch API.");
  }

  return { supported: reasons.length === 0, reasons };
}

export function getAiEngineStatus(): AiEngineStatus {
  return { state, error: lastError };
}

/**
 * The fastest runtime this browser can give us. WebGPU is 10-50x faster than
 * the CPU runtime for Real-ESRGAN, which is the difference between minutes and
 * hours on a phone. The CPU runtime stays in the list as the fallback.
 */
function resolveExecutionProviders(): ("webgpu" | "wasm")[] {
  const hasWebGpu = typeof navigator !== "undefined" && "gpu" in navigator && Boolean((navigator as Navigator & { gpu?: unknown }).gpu);
  if (hasWebGpu && !webGpuUnusable) return ["webgpu", "wasm"];
  return ["wasm"];
}

/**
 * CPU inference is single-threaded unless the page is cross-origin isolated,
 * which it is when the COOP/COEP headers are served (the same condition the
 * multi-threaded FFmpeg core needs). More threads cut per-frame time a lot.
 */
function resolveWasmThreads(): number {
  const isolated = typeof crossOriginIsolated !== "undefined" && crossOriginIsolated;
  if (!isolated) return 1;
  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 1 : 1;
  return Math.max(1, Math.min(4, cores));
}

async function verifyRuntimeAssets(): Promise<void> {
  const baseUrl = new URL(WASM_ASSET_DIRECTORY, window.location.origin);
  const binaryUrl = new URL(WASM_BINARY, baseUrl);
  const loaderUrl = new URL(WASM_LOADER, baseUrl);
  const [binaryResponse, loaderResponse] = await Promise.all([
    fetch(binaryUrl, { cache: "force-cache" }),
    fetch(loaderUrl, { cache: "force-cache" }),
  ]);

  if (!binaryResponse.ok) {
    throw new AiEngineError(`Berkas ONNX Runtime WASM gagal dimuat (${binaryResponse.status}).`);
  }
  if (!loaderResponse.ok) {
    throw new AiEngineError(`Loader ONNX Runtime gagal dimuat (${loaderResponse.status}).`);
  }

  try {
    await WebAssembly.compile(await binaryResponse.arrayBuffer());
  } catch (error) {
    throw new AiEngineError("Browser tidak dapat memvalidasi binary ONNX Runtime WASM.", { cause: error });
  }
}

export async function initializeAiEngine(): Promise<AiEngineStatus> {
  if (state === "ready") return getAiEngineStatus();
  if (initialization) {
    await initialization;
    return getAiEngineStatus();
  }

  const compatibility = checkBrowserCompatibility();
  if (!compatibility.supported) {
    state = "error";
    lastError = compatibility.reasons.join(" ");
    return getAiEngineStatus();
  }

  state = "initializing";
  lastError = null;
  initialization = (async () => {
    try {
      const ort = await import("onnxruntime-web/webgpu");
      ort.env.wasm.wasmPaths = new URL(WASM_ASSET_DIRECTORY, window.location.origin).href;
      ort.env.wasm.numThreads = resolveWasmThreads();
      runtime = ort;
      await verifyRuntimeAssets();
      state = "ready";
    } catch (error) {
      runtime = null;
      state = "error";
      lastError = errorMessage(error);
      throw new AiEngineError(`Inisialisasi AI engine gagal: ${lastError}`, { cause: error });
    } finally {
      initialization = null;
    }
  })();

  try {
    await initialization;
  } catch {
    // The detailed failure is available through getAiEngineStatus().
  }
  return getAiEngineStatus();
}

async function readModelSource(source: OnnxModelSource): Promise<ArrayBuffer | Uint8Array> {
  if (typeof source !== "string") return source;

  const modelUrl = new URL(source, window.location.href);
  if (modelUrl.origin !== window.location.origin) {
    throw new AiEngineError("Model hanya boleh dimuat dari origin aplikasi ini.");
  }

  const response = await fetch(modelUrl, { credentials: "same-origin" });
  if (!response.ok) {
    throw new AiEngineError(`Model ONNX gagal dimuat (${response.status}).`);
  }
  return response.arrayBuffer();
}

export class AiInferenceSession {
  private disposed = false;

  constructor(private readonly session: OrtInferenceSession) {}

  async run(feeds: AiInputFeeds): Promise<AiInferenceOutputs> {
    if (this.disposed) throw new AiEngineError("Sesi inferensi sudah dilepas.");
    return this.session.run(feeds);
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    activeSessions.delete(this);
    await this.session.release();
  }
}

export async function loadOnnxModel(source: OnnxModelSource): Promise<AiInferenceSession> {
  const status = await initializeAiEngine();
  if (status.state !== "ready" || !runtime) {
    throw new AiEngineError(status.error ?? "AI engine belum siap.");
  }

  try {
    const model = await readModelSource(source);
    const session = await createSession(model);
    const managedSession = new AiInferenceSession(session);
    activeSessions.add(managedSession);
    return managedSession;
  } catch (error) {
    if (error instanceof AiEngineError) throw error;
    throw new AiEngineError(`Model ONNX gagal dibuka: ${errorMessage(error)}`, { cause: error });
  }
}

async function createSession(model: ArrayBuffer | Uint8Array): Promise<OrtInferenceSession> {
  const ort = runtime;
  if (!ort) throw new AiEngineError("AI engine belum siap.");

  const bytes = model instanceof Uint8Array ? model : new Uint8Array(model);

  const providers = resolveExecutionProviders();
  const attempts: ("webgpu" | "wasm")[][] = providers[0] === "webgpu" ? [providers, ["wasm"]] : [["wasm"]];

  let lastFailure: unknown = null;
  for (const executionProviders of attempts) {
    try {
      return await ort.InferenceSession.create(bytes, { executionProviders } as never);
    } catch (error) {
      lastFailure = error;
      if (executionProviders[0] === "webgpu") webGpuUnusable = true;
    }
  }
  throw lastFailure;
}

export async function disposeAiEngine(): Promise<void> {
  const sessions = [...activeSessions];
  const results = await Promise.allSettled(sessions.map((session) => session.dispose()));
  const failedRelease = results.find((result): result is PromiseRejectedResult => result.status === "rejected");

  runtime = null;
  initialization = null;
  lastError = failedRelease ? errorMessage(failedRelease.reason) : null;
  state = failedRelease ? "error" : "idle";

  if (failedRelease) {
    throw new AiEngineError(`Resource sesi ONNX gagal dilepas: ${lastError}`, { cause: failedRelease.reason });
  }
}
