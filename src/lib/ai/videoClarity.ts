import { disposeRealEsrgan, enhanceImageData } from "./realEsrgan";

export interface VideoClarityProgress {
  completedFrames: number;
  totalFrames: number;
}

export interface VideoClarityResult {
  blob: Blob;
  width: number;
  height: number;
  duration: number;
  frameRate: number;
  mimeType: string;
}

/**
 * The AI pass gave up because this device cannot finish it in a reasonable
 * time. The caller exports the already-rendered video instead of leaving the
 * dialog frozen at the same percentage forever.
 */
export class AIClarityTooSlowError extends Error {
  name = "AIClarityTooSlowError";
  constructor(message: string) {
    super(message);
  }
}

/** Default ceiling for the whole AI pass. */
export const DEFAULT_AI_BUDGET_MS = 8 * 60_000;
/** A frame that takes longer than this means the device is not keeping up. */
const FRAME_TIMEOUT_MS = 60_000;
/** How long the browser may take to expose the rendered video's metadata. */
const METADATA_TIMEOUT_MS = 20_000;
/** How long MediaRecorder may take to flush the last frames. */
const RECORDER_STOP_TIMEOUT_MS = 15_000;

function withTimeout<T>(work: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/** Smaller tiles on low-memory phones: the model's WASM heap is the limit. */
function resolveTileSize(): number {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return typeof memory === "number" && memory > 0 && memory <= 4 ? 96 : 192;
}

function abortError(): DOMException {
  return new DOMException("Export cancelled", "AbortError");
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

function waitForMetadata(video: HTMLVideoElement, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener("loadedmetadata", onReady);
      video.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };
    const onReady = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("Browser could not decode the rendered video for AI clarity."));
    };
    const onAbort = () => {
      cleanup();
      reject(abortError());
    };

    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
      resolve();
      return;
    }
    video.addEventListener("loadedmetadata", onReady, { once: true });
    video.addEventListener("error", onError, { once: true });
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function seekTo(video: HTMLVideoElement, time: number, signal?: AbortSignal): Promise<void> {
  assertNotAborted(signal);
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && Math.abs(video.currentTime - time) < 0.0005) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => finish(new Error("Timed out decoding a video frame.")), 20_000);
    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };
    const finish = (error?: Error) => {
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    const onSeeked = () => finish();
    const onError = () => finish(new Error("Browser could not decode a video frame."));
    const onAbort = () => finish(abortError());

    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    signal?.addEventListener("abort", onAbort, { once: true });
    video.currentTime = time;
  });
}

function recorderType(): string {
  if (typeof MediaRecorder === "undefined") {
    throw new Error("This browser does not support local video recording required for AI clarity.");
  }
  for (const type of ["video/webm;codecs=vp8", "video/webm", "video/mp4"]) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  throw new Error("This browser cannot encode a temporary video for AI clarity.");
}

function stopRecorder(recorder: MediaRecorder): Promise<void> {
  if (recorder.state === "inactive") return Promise.resolve();
  return withTimeout(
    new Promise<void>((resolve) => {
      recorder.addEventListener("stop", () => resolve(), { once: true });
      try {
        recorder.requestData();
      } catch {
        // requestData can throw on a recorder that is already stopping.
      }
      recorder.stop();
    }),
    RECORDER_STOP_TIMEOUT_MS,
    "The browser did not finish the temporary AI recording."
  );
}

/** Enhances every rendered frame locally and records a temporary video-only stream. */
export async function enhanceRenderedVideo(
  source: Blob,
  options: {
    signal?: AbortSignal;
    frameRate?: number;
    onProgress?: (progress: VideoClarityProgress) => void;
    /** Ceiling for the whole pass; defaults to DEFAULT_AI_BUDGET_MS. */
    budgetMs?: number;
  } = {}
): Promise<VideoClarityResult> {
  if (typeof window === "undefined") throw new Error("AI clarity is available only in a browser.");
  const frameRate = options.frameRate ?? 30;
  if (!Number.isFinite(frameRate) || frameRate < 1 || frameRate > 60) {
    throw new RangeError("AI clarity frame rate must be between 1 and 60 fps.");
  }

  assertNotAborted(options.signal);
  const sourceUrl = URL.createObjectURL(source);
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;
  video.src = sourceUrl;

  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  const chunks: Blob[] = [];
  const budgetMs = options.budgetMs ?? DEFAULT_AI_BUDGET_MS;
  const startedAt = Date.now();

  try {
    await withTimeout(
      waitForMetadata(video, options.signal),
      METADATA_TIMEOUT_MS,
      "The browser could not open the rendered video for AI clarity."
    );
    const width = video.videoWidth;
    const height = video.videoHeight;
    const duration = video.duration;
    if (!width || !height || !Number.isFinite(duration) || duration <= 0) {
      throw new Error("The rendered video has invalid dimensions or duration.");
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("This browser could not create a canvas for AI clarity.");

    stream = canvas.captureStream(0);
    const videoTrack = stream.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined;
    if (!videoTrack?.requestFrame) {
      throw new Error("This browser does not support frame-by-frame canvas recording required for AI clarity.");
    }

    const mimeType = recorderType();
    recorder = new MediaRecorder(stream, { mimeType });
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    });
    recorder.start(1000);

    const totalFrames = Math.max(1, Math.ceil(duration * frameRate));
    // Tells the UI the AI pass started instead of leaving it at the render's
    // last percentage.
    options.onProgress?.({ completedFrames: 0, totalFrames });
    const tileSize = resolveTileSize();
    for (let index = 0; index < totalFrames; index++) {
      assertNotAborted(options.signal);
      if (Date.now() - startedAt > budgetMs) {
        throw new AIClarityTooSlowError(
          `AI clarity needs more than ${Math.round(budgetMs / 60_000)} minutes on this device.`
        );
      }
      const time = Math.min(index / frameRate, Math.max(0, duration - 0.001));
      await seekTo(video, time, options.signal);
      context.drawImage(video, 0, 0, width, height);
      const sourceFrame = context.getImageData(0, 0, width, height);
      // Each frame gets a fair share of what is left, with some slack: a device
      // that cannot keep up is told so during the first frame instead of after
      // minutes of silent work.
      const remainingFrames = totalFrames - index;
      const shareMs = Math.max(0, budgetMs - (Date.now() - startedAt)) / remainingFrames;
      const frameDeadline = Date.now() + Math.max(index === 0 ? 20_000 : 10_000, shareMs * 1.5);
      let enhancedFrame;
      try {
        enhancedFrame = await enhanceImageData(sourceFrame, {
          scale: 1,
          tileSize,
          signal: options.signal,
          tileTimeoutMs: FRAME_TIMEOUT_MS,
          deadline: frameDeadline,
        });
      } catch (error) {
        if (options.signal?.aborted) throw error;
        throw new AIClarityTooSlowError("This device is too slow for AI clarity.");
      }
      assertNotAborted(options.signal);
      context.putImageData(enhancedFrame, 0, 0);
      videoTrack.requestFrame();
      options.onProgress?.({ completedFrames: index + 1, totalFrames });

      // Project the finished frames onto the rest: giving up after a minute is
      // far better than showing "2 min left" for an hour.
      const elapsed = Date.now() - startedAt;
      const perFrame = elapsed / (index + 1);
      if (perFrame * totalFrames > budgetMs) {
        throw new AIClarityTooSlowError(
          `AI clarity would need about ${Math.round((perFrame * totalFrames) / 60_000)} minutes on this device.`
        );
      }
    }

    await stopRecorder(recorder);
    const blob = new Blob(chunks, { type: recorder.mimeType || mimeType });
    if (blob.size === 0) throw new Error("AI clarity did not produce a video stream.");
    return { blob, width, height, duration, frameRate, mimeType: blob.type || mimeType };
  } catch (error) {
    if (recorder && recorder.state !== "inactive") await stopRecorder(recorder);
    throw error;
  } finally {
    stream?.getTracks().forEach((track) => track.stop());
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(sourceUrl);
    await disposeRealEsrgan();
  }
}
