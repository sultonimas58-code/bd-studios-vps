import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runtimeMocks = vi.hoisted(() => ({
  loadOnnxModel: vi.fn(),
  run: vi.fn(),
  dispose: vi.fn(),
}));

class MockTensor {
  readonly dispose = vi.fn();

  constructor(
    readonly type: string,
    readonly data: Float32Array,
    readonly dims: number[]
  ) {}
}

class TestImageData {
  constructor(
    readonly data: Uint8ClampedArray,
    readonly width: number,
    readonly height: number
  ) {}
}

vi.mock("onnxruntime-web/webgpu", () => ({ Tensor: MockTensor }));
vi.mock("./onnxRuntime", () => ({ loadOnnxModel: runtimeMocks.loadOnnxModel }));

import { disposeRealEsrgan, enhanceImageData } from "./realEsrgan";

type MockFeeds = Record<string, MockTensor>;

function buildUpscaledOutput(feeds: MockFeeds) {
  const input = feeds.input!;
  const [, , height, width] = input.dims;
  const scale = 4;
  const outputWidth = width! * scale;
  const outputHeight = height! * scale;
  const planeSize = outputWidth * outputHeight;
  const output = new Float32Array(planeSize * 3);
  const inputPlaneSize = width! * height!;

  for (let y = 0; y < outputHeight; y++) {
    for (let x = 0; x < outputWidth; x++) {
      const inputIndex = Math.floor(y / scale) * width! + Math.floor(x / scale);
      const outputIndex = y * outputWidth + x;
      for (let channel = 0; channel < 3; channel++) {
        output[channel * planeSize + outputIndex] = input.data[channel * inputPlaneSize + inputIndex]!;
      }
    }
  }

  return { output: new MockTensor("float32", output, [1, 3, outputHeight, outputWidth]) };
}

function createImage(width: number, height: number): ImageData {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < width * height; index++) {
    pixels[index * 4] = 40 + index;
    pixels[index * 4 + 1] = 80 + index;
    pixels[index * 4 + 2] = 120 + index;
    pixels[index * 4 + 3] = 160 + index;
  }
  return new TestImageData(pixels, width, height) as unknown as ImageData;
}

describe("Real-ESRGAN browser adapter", () => {
  const session = { run: runtimeMocks.run, dispose: runtimeMocks.dispose };

  beforeEach(() => {
    vi.clearAllMocks();
    runtimeMocks.run.mockImplementation(async (feeds: MockFeeds) => buildUpscaledOutput(feeds));
    runtimeMocks.loadOnnxModel.mockResolvedValue(session);
    vi.stubGlobal("window", {});
    vi.stubGlobal("ImageData", TestImageData);
  });

  afterEach(async () => {
    await disposeRealEsrgan();
    vi.unstubAllGlobals();
  });

  it("loads the same-origin model only when requested and reuses its session", async () => {
    expect(runtimeMocks.loadOnnxModel).not.toHaveBeenCalled();

    const first = await enhanceImageData(createImage(3, 2), { scale: 2, tileSize: 2, tilePadding: 1 });
    const second = await enhanceImageData(createImage(3, 2), { scale: 1, tileSize: 2, tilePadding: 1 });

    expect(runtimeMocks.loadOnnxModel).toHaveBeenCalledOnce();
    expect(runtimeMocks.loadOnnxModel).toHaveBeenCalledWith(
      "/models/realesr-general-x4v3.onnx?v=1940a93ee08283a0a7286183186357b1688fe9fa8ede74604b424586aaddf112"
    );
    expect(first).toMatchObject({ width: 6, height: 4 });
    expect(second).toMatchObject({ width: 3, height: 2 });
    expect(runtimeMocks.run).toHaveBeenCalledTimes(4);
    expect(first.data.slice(0, 4)).toEqual(new Uint8ClampedArray([40, 80, 120, 160]));
    expect(second.data.slice(0, 4)).toEqual(new Uint8ClampedArray([40, 80, 120, 160]));
  });

  it("uses RGB NCHW normalized inputs and releases tensors after each tile", async () => {
    await enhanceImageData(createImage(1, 1), { tilePadding: 0 });

    const feeds = runtimeMocks.run.mock.calls[0]![0] as MockFeeds;
    const input = feeds.input!;
    expect(input.dims).toEqual([1, 3, 1, 1]);
    expect(input.data[0]).toBeCloseTo(40 / 255);
    expect(input.data[1]).toBeCloseTo(80 / 255);
    expect(input.data[2]).toBeCloseTo(120 / 255);
    expect(input.dispose).toHaveBeenCalledOnce();
  });

  it("rejects unsupported output scales before loading the model", async () => {
    await expect(enhanceImageData(createImage(1, 1), { scale: 3 as 1 })).rejects.toThrow("Skala");
    expect(runtimeMocks.loadOnnxModel).not.toHaveBeenCalled();
  });
});
