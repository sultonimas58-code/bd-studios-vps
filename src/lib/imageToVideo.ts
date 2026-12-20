/**
 * Converts a still image into a short silent video so the editor pipeline
 * (trim, filters, export) can work on it exactly like on an uploaded clip.
 *
 * Implementation: draw the image on a canvas, capture the canvas with
 * MediaRecorder and record for a few seconds. MediaRecorder output (WebM)
 * reports an unknown duration until fully buffered, which the FFmpeg worker
 * already handles.
 */

export const IMAGE_CLIP_DURATION = 5; // seconds
const FPS = 30;
const MAX_W = 1920;
const MAX_H = 1080;

export function isImageFile(file: File): boolean {
  return file.type.startsWith("image/");
}

function pickMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = [
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      // fall through to <img>
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // The bitmap/img keeps its own copy; revoke once decoded.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export async function imageToVideoFile(
  file: File,
  durationSeconds: number = IMAGE_CLIP_DURATION
): Promise<File> {
  const mimeType = pickMimeType();
  if (!mimeType) {
    throw new Error("IMAGE_VIDEO_UNSUPPORTED");
  }

  const source = await loadBitmap(file);
  const sw = source.width;
  const sh = source.height;
  if (!sw || !sh) throw new Error("IMAGE_LOAD_FAILED");

  const scale = Math.min(MAX_W / sw, MAX_H / sh, 1);
  const width = Math.max(2, Math.round((sw * scale) / 2) * 2);
  const height = Math.max(2, Math.round((sh * scale) / 2) * 2);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("CANVAS_UNAVAILABLE");

  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source as CanvasImageSource, 0, 0, width, height);
  if ("close" in source && typeof source.close === "function") source.close();

  const stream = canvas.captureStream(FPS);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 6_000_000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };

  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error("IMAGE_RECORD_FAILED"));
  });

  recorder.start(200);
  const startedAt = performance.now();

  // Redraw every frame so browsers that only capture on canvas changes keep
  // producing frames for the whole clip.
  await new Promise<void>((resolve) => {
    const draw = () => {
      ctx.drawImage(canvas, 0, 0); // no-op paint, keeps the frame fresh
      if (performance.now() - startedAt < durationSeconds * 1000) {
        requestAnimationFrame(draw);
      } else {
        resolve();
      }
    };
    requestAnimationFrame(draw);
  });

  recorder.stop();
  stream.getTracks().forEach((track) => track.stop());
  await stopped;

  const blob = new Blob(chunks, { type: "video/webm" });
  if (blob.size === 0) throw new Error("IMAGE_RECORD_EMPTY");

  const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
  return new File([blob], `${baseName}.webm`, {
    type: "video/webm",
    lastModified: Date.now(),
  });
}
