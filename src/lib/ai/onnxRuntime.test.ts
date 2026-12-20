import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runtimeMocks = vi.hoisted(() => {
  const session = {
    run: vi.fn(async () => ({})),
    release: vi.fn(async () => undefined),
  };
  const wasm = { wasmPaths: "", numThreads: 0 };
  const create = vi.fn(async () => session);

  return { session, wasm, create };
});

vi.mock("onnxruntime-web/webgpu", () => ({
  env: { wasm: runtimeMocks.wasm },
  InferenceSession: { create: runtimeMocks.create },
}));

import {
  checkBrowserCompatibility,
  disposeAiEngine,
  getAiEngineStatus,
  initializeAiEngine,
  loadOnnxModel,
} from "./onnxRuntime";

const minimalWasm = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]);

function makeFetchResponse(input: RequestInfo | URL): Response {
  const url = String(input);
  if (url.endsWith(".wasm")) return new Response(minimalWasm);
  if (url.endsWith(".mjs")) return new Response("// mocked loader");
  return new Response(new Uint8Array([1, 2, 3]));
}

describe("ONNX Runtime Web AI engine", () => {
  beforeEach(async () => {
    await disposeAiEngine();
    vi.clearAllMocks();
    runtimeMocks.wasm.wasmPaths = "";
    runtimeMocks.wasm.numThreads = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => makeFetchResponse(input)));
  });

  afterEach(async () => {
    await disposeAiEngine();
    vi.unstubAllGlobals();
  });

  it("detects browser support and initializes the WASM CPU runtime lazily", async () => {
    expect(checkBrowserCompatibility().supported).toBe(true);
    expect(runtimeMocks.create).not.toHaveBeenCalled();
    expect(getAiEngineStatus().state).toBe("idle");

    const status = await initializeAiEngine();

    expect(status).toEqual({ state: "ready", error: null });
    expect(runtimeMocks.wasm.wasmPaths).toBe("http://localhost:3000/onnxruntime/");
    expect(runtimeMocks.wasm.numThreads).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(runtimeMocks.create).not.toHaveBeenCalled();
  });

  it("loads a same-origin model, creates a WASM session, and releases it", async () => {
    const session = await loadOnnxModel("/models/sample.onnx");
    const outputs = await session.run({} as Parameters<typeof session.run>[0]);

    expect(runtimeMocks.create).toHaveBeenCalledWith(expect.any(Uint8Array), {
      executionProviders: ["wasm"],
    });
    expect(outputs).toEqual({});

    await session.dispose();
    expect(runtimeMocks.session.release).toHaveBeenCalledOnce();
    await expect(session.run({} as Parameters<typeof session.run>[0])).rejects.toThrow("sudah dilepas");
  });

  it("rejects model URLs from a different origin", async () => {
    await expect(loadOnnxModel("https://example.invalid/model.onnx")).rejects.toThrow("origin aplikasi");
    expect(runtimeMocks.create).not.toHaveBeenCalled();
  });

  it("reports a WASM asset loading failure through engine status", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("missing", { status: 404 })));

    const status = await initializeAiEngine();

    expect(status.state).toBe("error");
    expect(status.error).toContain("gagal dimuat (404)");
  });
});
