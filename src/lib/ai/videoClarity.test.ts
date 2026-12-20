import { afterEach, describe, expect, it, vi } from "vitest";
import { disposeRealEsrgan, enhanceImageData } from "./realEsrgan";
import { enhanceRenderedVideo } from "./videoClarity";

vi.mock("./realEsrgan", () => ({
  disposeRealEsrgan: vi.fn(async () => undefined),
  enhanceImageData: vi.fn(async (image: ImageData) => image),
}));

class FakeRecorder extends EventTarget {
  static isTypeSupported(type: string) {
    return type.startsWith("video/webm");
  }
  state: RecordingState = "inactive";
  mimeType: string;

  constructor(_stream: MediaStream, options: MediaRecorderOptions) {
    super();
    this.mimeType = options.mimeType ?? "video/webm";
  }

  start() {
    this.state = "recording";
  }

  stop() {
    this.state = "inactive";
    const dataEvent = new Event("dataavailable");
    Object.defineProperty(dataEvent, "data", { value: new Blob(["frame-stream"], { type: this.mimeType }) });
    this.dispatchEvent(dataEvent);
    this.dispatchEvent(new Event("stop"));
  }
}

describe("enhanceRenderedVideo", () => {
  afterEach(() => vi.restoreAllMocks());

  it("enhances every sampled frame and reports completion before releasing the stream", async () => {
    const track = { requestFrame: vi.fn(), stop: vi.fn() };
    const stream = {
      getVideoTracks: () => [track],
      getTracks: () => [track],
    } as unknown as MediaStream;
    const sourceFrame = { data: new Uint8ClampedArray(16), width: 2, height: 2 } as ImageData;
    const context = {
      drawImage: vi.fn(),
      getImageData: vi.fn(() => sourceFrame),
      putImageData: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    const canvas = document.createElement("canvas");
    vi.spyOn(canvas, "getContext").mockReturnValue(context);
    Object.defineProperty(canvas, "captureStream", { value: () => stream });

    const video = new EventTarget() as HTMLVideoElement;
    let currentTime = 0;
    Object.defineProperties(video, {
      readyState: { value: HTMLMediaElement.HAVE_CURRENT_DATA },
      videoWidth: { value: 2 },
      videoHeight: { value: 2 },
      duration: { value: 0.1 },
      currentTime: {
        get: () => currentTime,
        set: (time: number) => {
          currentTime = time;
          video.dispatchEvent(new Event("seeked"));
        },
      },
    });
    Object.assign(video, {
      pause: vi.fn(),
      removeAttribute: vi.fn(),
      load: vi.fn(),
    });

    const createElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((name: string) => {
      if (name === "video") return video;
      if (name === "canvas") return canvas;
      return createElement(name);
    }) as typeof document.createElement);
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:source");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);

    const onProgress = vi.fn();
    const result = await enhanceRenderedVideo(new Blob(["source"]), { onProgress });

    expect(result.width).toBe(2);
    expect(result.height).toBe(2);
    expect(result.frameRate).toBe(30);
    expect(result.blob.size).toBeGreaterThan(0);
    expect(enhanceImageData).toHaveBeenCalledTimes(3);
    expect(track.requestFrame).toHaveBeenCalledTimes(3);
    expect(onProgress).toHaveBeenLastCalledWith({ completedFrames: 3, totalFrames: 3 });
    expect(track.stop).toHaveBeenCalledOnce();
    expect(disposeRealEsrgan).toHaveBeenCalledOnce();
  });

  it("rejects a pre-cancelled AI clarity job", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(enhanceRenderedVideo(new Blob(), { signal: controller.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
  });
});
