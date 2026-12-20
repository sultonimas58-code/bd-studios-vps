const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function waitForMediaEvent(video: HTMLVideoElement, eventName: "loadedmetadata" | "seeked"): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => finish(new Error("Timed out reading the video frame.")), 12_000);
    const onEvent = () => finish();
    const onError = () => finish(new Error("This video could not be decoded for automatic adjustment."));
    const finish = (error?: Error) => {
      window.clearTimeout(timeout);
      video.removeEventListener(eventName, onEvent);
      video.removeEventListener("error", onError);
      if (error) reject(error);
      else resolve();
    };
    video.addEventListener(eventName, onEvent, { once: true });
    video.addEventListener("error", onError, { once: true });
  });
}

/** Reads normalized Rec. 709 luminance samples from local frames; nothing is uploaded. */
export async function sampleVideoLuminance(
  file: File,
  trimStart = 0,
  trimEnd: number | null = null,
): Promise<number[]> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;

  try {
    if (video.readyState < HTMLMediaElement.HAVE_METADATA) {
      const loaded = waitForMediaEvent(video, "loadedmetadata");
      video.load();
      await loaded;
    }
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0 || video.videoWidth <= 0 || video.videoHeight <= 0) {
      throw new Error("The video does not contain readable frames.");
    }

    const start = clamp(Number.isFinite(trimStart) ? trimStart : 0, 0, duration);
    const requestedEnd = trimEnd !== null && Number.isFinite(trimEnd) ? trimEnd : duration;
    const end = clamp(requestedEnd, start, duration);
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(192, video.videoWidth);
    canvas.height = Math.max(1, Math.round((canvas.width * video.videoHeight) / video.videoWidth));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Could not create a local frame sampler.");

    const samples: number[] = [];
    for (let index = 0; index < 5; index += 1) {
      const time = start + (end - start) * ((index + 0.5) / 5);
      if (Math.abs(video.currentTime - time) > 0.03) {
        const seeked = waitForMediaEvent(video, "seeked");
        video.currentTime = time;
        await seeked;
      }
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let offset = 0; offset < pixels.length; offset += 16) {
        const red = pixels[offset] ?? 0;
        const green = pixels[offset + 1] ?? 0;
        const blue = pixels[offset + 2] ?? 0;
        samples.push((0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255);
      }
    }
    return samples;
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}
