import { FFmpeg } from "@ffmpeg/ffmpeg";
import { toBlobURL } from "@ffmpeg/util";
import { EditRecipe, BackgroundMusicOptions, ImageOverlayOptions, isAudioFormat, type OutputFormat } from "./types";
import { TEXT_FONT_FILE, TEXT_FONT_URL } from "./text-overlay";
import { getBundledFontForFamily } from "./fontCatalog";
import { resolveWatermarkFont, sanitizeWatermarkText } from "./watermark";
import {
  buildArguments,
  buildAudioArguments,
  buildGifArguments,
  buildFrameArguments,
  buildJoinArguments,
  NO_SOUND_MESSAGE,
  expectedOutputSeconds,
  resolveOutputSize,
  resolveThreadCount,
  type EngineMode,
} from "./ffmpegArgs";
import { frameRateFromLog } from "./joinClips";

import { CORE_BASE_URL, MT_CORE_BASE_URL } from "./engineUrls";

// Keys are same-origin file paths so hashes for the non-MT and MT packages
// never collide. Every bundled engine file is integrity-checked before use.
// Hashes are computed from the exact local files by `scripts/generate-sri.ts`.
// When bumping @ffmpeg/core*, recompute all of them.
export const SRI_HASHES: Record<string, string> = {
  [`${CORE_BASE_URL}/ffmpeg-core.js`]:          "sha384-0XZxiD5Jq8c1UCS4pj+sQC5h2yYGhVoI7fdcyBujEPaNChA8UH3CpRYiwWkeeuNx",
  [`${CORE_BASE_URL}/ffmpeg-core.wasm`]:        "sha384-U1VDhkPYrM3wTCT4/vjSpSsKqG/UjljYrYCI4hBSJ02svbCkxuCi6U6u/peg5vpW",
  [`${MT_CORE_BASE_URL}/ffmpeg-core.js`]:       "sha384-uZG+g/EGIUr4bVWA2hubpLmG2NqJqFs6Zgy1+xWdLY2+jjnTaFXABxAITQqCOUjE",
  [`${MT_CORE_BASE_URL}/ffmpeg-core.wasm`]:     "sha384-IXnr5PE2UFcQ5DvI5LyubPqmMF46EkyIMlbdn4CNQR1iQ8/2irEkyhDFnVDxv4f/",
  [`${MT_CORE_BASE_URL}/ffmpeg-core.worker.js`]: "sha384-h19AXK35916sCbdJrzAeYw2kl/zEt4B6PTy94TTPup7kgO7r/7mwb43Orcu+xTW1",
};

type SerializedFile = {
  name: string;
  type: string;
  /** The user's File, read here rather than on the page (see ffmpeg.ts). */
  blob?: Blob;
  data?: ArrayBuffer;
};

type ExportRequest = {
  type: "export";
  id: string;
  file: SerializedFile;
  recipe: EditRecipe;
  videoDuration: number;
  musicFile?: SerializedFile;
  musicOptions?: BackgroundMusicOptions;
  overlayFile?: SerializedFile;
  overlayOptions?: ImageOverlayOptions;
  backgroundImageFile?: SerializedFile;
};

type LoadRequest = {
  type: "load";
  /** Load the single-threaded core even when cross-origin isolated (after a stall). */
  singleThread?: boolean;
};

/** Clips joined end to end into one MP4, read from a read-only mount. */
type JoinRequest = {
  type: "join";
  id: string;
  clips: { file: File; duration: number }[];
  width: number;
  height: number;
};

type AIFinalizeRequest = {
  type: "ai-finalize";
  id: string;
  enhancedVideo: SerializedFile;
  renderedVideo: SerializedFile;
  format: Exclude<OutputFormat, "gif" | "mp3" | "wav">;
  width: number;
  height: number;
  duration: number;
  frameRate: number;
  quality: number;
};

type CancelRequest = { type: "cancel" };

type TerminateRequest = { type: "terminate" };

/** Timeline frames: one small JPEG per time, from the user's file mounted read-only. */
type FramesRequest = { type: "frames"; id: string; file: File; times: number[]; width: number };
type CancelFramesRequest = { type: "cancel-frames"; id: string };

type WorkerCommand =
  | LoadRequest
  | ExportRequest
  | AIFinalizeRequest
  | JoinRequest
  | CancelRequest
  | TerminateRequest
  | FramesRequest
  | CancelFramesRequest;

/**
 * `outputSeconds`: how much output has been encoded, so the client can tell an
 * export that is advancing from one that is stuck or running past its end.
 */
/** Encoded times at or above this (about 11.5 days) are FFmpeg's "no timestamp" marker, not real. */
const MAX_PLAUSIBLE_TIME_US = 1e12;

type ProgressPayload = { type: "progress"; percent: number; outputSeconds?: number };

type ReadyPayload = { type: "ready"; mode: EngineMode };

type HeartbeatPayload = { type: "heartbeat" };

type ResultPayload = {
  type: "result";
  id: string;
  data: ArrayBuffer;
  mimeType: string;
  size: number;
  width: number;
  height: number;
  format: OutputFormat;
};

type ErrorPayload = { type: "error"; id?: string; message: string };

type CancelledPayload = { type: "cancelled"; id?: string };

/** Something the user should know about a finished export (a dropped filter). */
type NoticePayload = { type: "notice"; id: string; message: string };

type WorkerResponse =
  | ProgressPayload
  | ReadyPayload
  | HeartbeatPayload
  | ResultPayload
  | ErrorPayload
  | CancelledPayload
  | NoticePayload;

let ffmpeg: FFmpeg | null = null;
let ffmpegLoaded = false;
/** Which core actually loaded — decides the thread flags, not crossOriginIsolated alone. */
let engineMode: EngineMode = "single";
let activeExportAbortController: AbortController | null = null;
/** The timeline-frames job in progress; an export cancels it and waits for it. */
let activeFrames: { id: string; controller: AbortController; done: Promise<void> } | null = null;
let activeExportId: string | null = null;

/** Liveness signal for the client's stall watchdog (see ffmpeg.ts). */
const HEARTBEAT_INTERVAL_MS = 2000;

let lastHeartbeat = 0;
function heartbeat() {
  const now = Date.now();
  if (now - lastHeartbeat < HEARTBEAT_INTERVAL_MS) return;
  lastHeartbeat = now;
  postMessage({ type: "heartbeat" });
}

async function fetchWithIntegrity(url: string, mimeType: string): Promise<string> {
  // Look up by full URL so non-MT and MT hashes never collide when filenames match.
  const integrity = SRI_HASHES[url];

  // Never fetch an engine file unverified.
  if (!integrity) throw new Error(`No integrity hash for engine file: ${url}`);

  const response = await fetch(new URL(url, self.location.origin), { integrity, credentials: "omit" });
  if (!response.ok) throw new Error(`Failed to fetch engine file (HTTP ${response.status})`);
  const blob = new Blob([await response.arrayBuffer()], { type: mimeType });
  return URL.createObjectURL(blob);
}

async function loadCoreFrom(mode: EngineMode): Promise<void> {
  ffmpeg = new FFmpeg();
  const baseURL = mode === "multi" ? MT_CORE_BASE_URL : CORE_BASE_URL;
  try {
    await ffmpeg.load({
      coreURL: await fetchWithIntegrity(`${baseURL}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await fetchWithIntegrity(`${baseURL}/ffmpeg-core.wasm`, "application/wasm"),
      ...(mode === "multi" && {
        workerURL: await fetchWithIntegrity(`${baseURL}/ffmpeg-core.worker.js`, "text/javascript"),
      }),
    });
  } catch (error) {
    ffmpeg.terminate();
    ffmpeg = null;
    throw error;
  }
  engineMode = mode;
  ffmpegLoaded = true;
}

async function loadCore(singleThread = false): Promise<void> {
  if (ffmpegLoaded) return;

  // The multi-threaded core needs SharedArrayBuffer, which only exists when
  // the page is cross-origin isolated (COOP + COEP headers).
  const canUseMulti = !singleThread && typeof self !== "undefined" && self.crossOriginIsolated;
  if (!canUseMulti) {
    await loadCoreFrom("single");
    return;
  }
  try {
    await loadCoreFrom("multi");
  } catch {
    // e.g. the MT files failed to download or instantiate. The single-threaded
    // core is slower but works everywhere, so fall back rather than fail.
    await loadCoreFrom("single");
  }
}

/** ffmpeg.exec rejects with a plain string when the wasm core traps. */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Bundled fonts are fetched once per worker and reused by preview-matched exports. */
const fontBytes = new Map<string, Promise<Uint8Array>>();
function loadFont(url: string): Promise<Uint8Array> {
  let bytes = fontBytes.get(url);
  if (bytes) return bytes;
  bytes = fetch(new URL(url, self.location.origin))
    .then((response) => {
      if (!response.ok) throw new Error(`Couldn't load the text font (HTTP ${response.status})`);
      return response.arrayBuffer();
    })
    .then((buffer) => new Uint8Array(buffer))
    .catch((error) => {
      fontBytes.delete(url); // try again next export
      throw error;
    });
  fontBytes.set(url, bytes);
  return bytes;
}
const loadTextFont = () => loadFont(TEXT_FONT_URL);

/** Read the source cadence before compositing a still image behind it. */
async function probeVideoFrameRate(inputName: string, signal?: AbortSignal): Promise<number> {
  if (!ffmpeg) return 30;
  let log = "";
  const collectLog = ({ message }: { message: string }) => {
    log += `${message}\n`;
  };
  ffmpeg.on("log", collectLog);
  try {
    // FFmpeg prints stream metadata before reporting that no output was given.
    await ffmpeg.exec(["-hide_banner", "-i", inputName], undefined, { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
  } finally {
    ffmpeg.off("log", collectLog);
  }
  return frameRateFromLog(log) ?? 30;
}

/**
 * The extension of a user's file name, reduced to letters and digits, for the
 * neutral names files get in FFmpeg's filesystem: the user's file name
 * (which could hold "/" or "..") is never used as a path.
 */
function safeExtension(name: string, fallback: string): string {
  return (name.split(".").pop() ?? "").replace(/[^a-z0-9]/gi, "").slice(0, 8) || fallback;
}

async function readFileBytes(file: SerializedFile): Promise<Uint8Array> {
  if (file.data) return new Uint8Array(file.data);
  if (file.blob) return new Uint8Array(await file.blob.arrayBuffer());
  return new Uint8Array(0);
}

function getOutputConfig(format: string, sessionId: string) {
  switch (format) {
    case "webm":
      return { filename: `output_${sessionId}.webm`, mimeType: "video/webm" };
    case "mkv":
      return { filename: `output_${sessionId}.mkv`, mimeType: "video/x-matroska" };
    case "gif":
      return { filename: `output_${sessionId}.gif`, mimeType: "image/gif" };
    case "mp3":
      return { filename: `output_${sessionId}.mp3`, mimeType: "audio/mpeg" };
    case "wav":
      return { filename: `output_${sessionId}.wav`, mimeType: "audio/wav" };
    default:
      return { filename: `output_${sessionId}.mp4`, mimeType: "video/mp4" };
  }
}

async function removeFile(path: string) {
  if (!ffmpeg) return;
  try {
    await ffmpeg.deleteFile(path);
  } catch {
    // ignore cleanup failures
  }
}

async function runExport(request: ExportRequest): Promise<ResultPayload> {
  if (!ffmpeg) throw new Error("FFmpeg engine is not loaded.");
  if (activeExportAbortController?.signal.aborted) {
    throw new Error("Export cancelled");
  }

  const sessionId = request.id;
  const recipe = request.recipe;
  const { width: targetW, height: targetH } = resolveOutputSize(recipe);

  const ext = safeExtension(request.file.name, "mp4");
  const inputName = `input_${sessionId}.${ext}`;

  const { filename: outputName, mimeType } = getOutputConfig(recipe.format, sessionId);
  const fallbackOutputName = `fallback_${sessionId}.webm`;
  const paletteName = `palette_${sessionId}.png`;
  const cleanupFiles = new Set<string>([inputName, outputName, fallbackOutputName, paletteName]);

  // drawtext needs a font file; FFmpeg.wasm has no system fonts. Every video
  // export may carry the creator's watermark in the top-left corner.
  if (!isAudioFormat(recipe.format)) {
    cleanupFiles.add(TEXT_FONT_FILE);
    await ffmpeg.writeFile(TEXT_FONT_FILE, (await loadTextFont()).slice(), { signal: activeExportAbortController?.signal });
    for (const overlay of recipe.textOverlays) {
      const font = getBundledFontForFamily(overlay.fontFamily);
      if (!font?.ffmpegFile || !font.url || cleanupFiles.has(font.ffmpegFile)) continue;
      cleanupFiles.add(font.ffmpegFile);
      await ffmpeg.writeFile(font.ffmpegFile, (await loadFont(font.url)).slice(), { signal: activeExportAbortController?.signal });
    }
    if (sanitizeWatermarkText(recipe.watermarkText)) {
      const font = resolveWatermarkFont(recipe.watermarkFont);
      if (font.ffmpegFile && font.url && !cleanupFiles.has(font.ffmpegFile)) {
        cleanupFiles.add(font.ffmpegFile);
        await ffmpeg.writeFile(font.ffmpegFile, (await loadFont(font.url)).slice(), { signal: activeExportAbortController?.signal });
      }
    }
  }

  const fileBytes = await readFileBytes(request.file);
  await ffmpeg.writeFile(inputName, fileBytes, { signal: activeExportAbortController?.signal });

  const hasMusicTrack = !!(request.musicFile && recipe.keepAudio);
  const musicInputName = `music_input_${sessionId}.mp3`;
  if (hasMusicTrack) {
    cleanupFiles.add(musicInputName);
    await ffmpeg.writeFile(musicInputName, await readFileBytes(request.musicFile!), {
      signal: activeExportAbortController?.signal,
    });
  }

  const hasOverlay = !!request.overlayFile;
  const overlayExt = safeExtension(request.overlayFile?.name ?? "", "png");
  const overlayInputName = `overlay_${sessionId}.${overlayExt}`;
  if (hasOverlay) {
    cleanupFiles.add(overlayInputName);
    await ffmpeg.writeFile(overlayInputName, await readFileBytes(request.overlayFile!), {
      signal: activeExportAbortController?.signal,
    });
  }

  const hasBackground = Boolean(request.backgroundImageFile && recipe.framing === "fit" && !isAudioFormat(recipe.format));
  const backgroundExt = safeExtension(request.backgroundImageFile?.name ?? "", "png");
  const backgroundInputName = `background_${sessionId}.${backgroundExt}`;
  if (hasBackground) {
    cleanupFiles.add(backgroundInputName);
    await ffmpeg.writeFile(backgroundInputName, await readFileBytes(request.backgroundImageFile!), {
      signal: activeExportAbortController?.signal,
    });
  }

  const videoDuration = request.videoDuration;
  const threads = resolveThreadCount(engineMode, self.navigator?.hardwareConcurrency);
  const signal = activeExportAbortController?.signal;
  const videoFrameRate = hasBackground ? await probeVideoFrameRate(inputName, signal) : undefined;

  // FFmpeg's own `progress` divides by the duration in the file header, which
  // live-recorded files (MediaRecorder) don't have. Prefer encoded time over
  // the length we expect, which also accounts for trim and speed.
  const expectedSeconds = expectedOutputSeconds(recipe, videoDuration);
  // FFmpeg emits progress per frame; post only when the whole percentage or
  // the encoded second changes so the main thread isn't flooded.
  let lastPercent = -1;
  let lastSecond = -1;
  const handleProgress = ({ progress, time }: { progress: number; time?: number }) => {
    if (activeExportId !== sessionId) return;
    heartbeat();
    // FFmpeg reports "no timestamp" (AV_NOPTS_VALUE, the largest 64-bit
    // integer) before an output frame has one, e.g. during the GIF palette
    // pass. Read as microseconds that is ~292,000 years, which tripped the
    // overrun watchdog, so anything implausible counts as unknown.
    const outputSeconds =
      typeof time === "number" && Number.isFinite(time) && time > 0 && time < MAX_PLAUSIBLE_TIME_US ? time / 1e6 : undefined;
    const fraction =
      expectedSeconds !== null && outputSeconds !== undefined
        ? outputSeconds / expectedSeconds
        : Number.isFinite(progress)
          ? progress
          : 0;
    const percent = Math.max(0, Math.min(99, Math.round(fraction * 100)));
    const second = outputSeconds === undefined ? -1 : Math.floor(outputSeconds);
    if (percent === lastPercent && second === lastSecond) return;
    lastPercent = percent;
    lastSecond = second;
    postMessage({ type: "progress", percent, outputSeconds });
  };

  // FFmpeg prints a stats line about twice a second while it works, so log
  // output doubles as a heartbeat even when progress can't be computed.
  let missingAudioDetected = false;
  const handleLog = ({ message }: { message: string }) => {
    heartbeat();
    const msg = message.toLowerCase();
    if (
      msg.includes("matches no streams") ||
      msg.includes("specifier '0:a'") ||
      msg.includes("input pad 0 on filter src")
    ) {
      missingAudioDetected = true;
    }
  };

  ffmpeg.on("progress", handleProgress);
  ffmpeg.on("log", handleLog);
  lastHeartbeat = 0;
  heartbeat();

  const read = async (name: string) => {
    const data = await ffmpeg!.readFile(name, undefined, { signal });
    return (data as Uint8Array).buffer as ArrayBuffer;
  };

  try {
    if (isAudioFormat(recipe.format)) {
      const format = recipe.format;
      const argsFor = (hasOriginalAudio: boolean) =>
        buildAudioArguments({
          recipe,
          format,
          inputName,
          outputName,
          videoDuration,
          hasOriginalAudio,
          music: hasMusicTrack ? { inputName: musicInputName, options: request.musicOptions! } : undefined,
          threads,
        });
      let code = await ffmpeg.exec(argsFor(recipe.keepAudio), undefined, { signal });
      if (code !== 0 && missingAudioDetected) {
        // The video has no sound: the soundtrack alone, if there is one.
        if (!hasMusicTrack) throw new Error(NO_SOUND_MESSAGE);
        code = await ffmpeg.exec(argsFor(false), undefined, { signal });
      }
      if (code !== 0) throw new Error("Audio export failed");
      const payload = await read(outputName);
      return { type: "result", id: sessionId, data: payload, mimeType, size: payload.byteLength, width: 0, height: 0, format };
    }

    if (recipe.format === "gif") {
      const gif = buildGifArguments({
        recipe,
        inputName,
        paletteName,
        outputName,
        targetW,
        targetH,
        videoDuration,
        videoFrameRate,
        overlay: hasOverlay ? { inputName: overlayInputName, options: request.overlayOptions! } : undefined,
        background: hasBackground ? { inputName: backgroundInputName } : undefined,
        threads,
      });
      const pass1Code = await ffmpeg.exec(gif.palette, undefined, { signal });
      if (pass1Code !== 0) throw new Error("GIF palette generation failed");
      const pass2Code = await ffmpeg.exec(gif.render, undefined, { signal });
      if (pass2Code !== 0) throw new Error("GIF export failed");

      const payload = await read(outputName);
      return {
        type: "result",
        id: sessionId,
        data: payload,
        mimeType: "image/gif",
        size: payload.byteLength,
        width: targetW,
        height: targetH,
        format: "gif",
      };
    }

    const argsFor = (
      format: "mp4" | "webm" | "mkv",
      output: string,
      hasOriginalAudio: boolean,
      effective: EditRecipe = recipe
    ) =>
      buildArguments({
        recipe: effective,
        format,
        inputName,
        outputName: output,
        targetW,
        targetH,
        videoDuration,
        videoFrameRate,
        hasOriginalAudio,
        music: hasMusicTrack ? { inputName: musicInputName, options: request.musicOptions! } : undefined,
        overlay: hasOverlay ? { inputName: overlayInputName, options: request.overlayOptions! } : undefined,
        background: hasBackground ? { inputName: backgroundInputName } : undefined,
        threads,
      });

    // Each step drops one thing the input might not support, in the order
    // that loses the least: the source's audio first (often absent), then the
    // optional filters, then both. An export that can finish should finish.
    const plain: EditRecipe = { ...recipe, stabilization: false, denoise: false };
    const hasOptionalFilters = recipe.stabilization || recipe.denoise;
    const attempts: { effective: EditRecipe; hasOriginalAudio: boolean; droppedFilters: boolean }[] = [
      { effective: recipe, hasOriginalAudio: true, droppedFilters: false },
    ];
    if (missingAudioDetected) {
      attempts.push({ effective: recipe, hasOriginalAudio: false, droppedFilters: false });
    }
    if (hasOptionalFilters) {
      attempts.push({ effective: plain, hasOriginalAudio: true, droppedFilters: true });
      if (!missingAudioDetected) {
        attempts.push({ effective: plain, hasOriginalAudio: false, droppedFilters: true });
      }
    }

    let exitCode = 1;
    for (const attempt of attempts) {
      if (signal?.aborted) throw new DOMException("Export cancelled", "AbortError");
      if (attempt.droppedFilters) {
        postMessage({
          type: "notice",
          id: sessionId,
          message: "Stabilization or noise reduction could not run on this video, so it was exported without them.",
        });
      }
      exitCode = await ffmpeg.exec(
        argsFor(recipe.format, outputName, attempt.hasOriginalAudio, attempt.effective),
        undefined,
        { signal }
      );
      if (exitCode === 0) break;
    }

    if (exitCode !== 0) {
      // Last resort: WebM (VP8), for inputs the H.264 path rejects.
      const fallbackCode = await ffmpeg.exec(
        argsFor("webm", fallbackOutputName, !missingAudioDetected),
        undefined,
        { signal }
      );
      if (fallbackCode !== 0) throw new Error("Export failed");

      const payload = await read(fallbackOutputName);
      return {
        type: "result",
        id: sessionId,
        data: payload,
        mimeType: "video/webm",
        size: payload.byteLength,
        width: targetW,
        height: targetH,
        format: "webm",
      };
    }

    const payload = await read(outputName);
    return {
      type: "result",
      id: sessionId,
      data: payload,
      mimeType: mimeType,
      size: payload.byteLength,
      width: targetW,
      height: targetH,
      format: recipe.format,
    };
  } finally {
    // Both listeners must come off: the worker outlives each export, and a
    // leaked log listener used to accumulate on every run.
    ffmpeg.off("progress", handleProgress);
    ffmpeg.off("log", handleLog);
    for (const path of cleanupFiles) {
      await removeFile(path);
    }
  }
}

const JOIN_MOUNT = "/join-src";

/** Re-times the AI-recorded CFR frames and restores audio from the edited render. */
async function runAIFinalize(request: AIFinalizeRequest): Promise<ResultPayload> {
  if (!ffmpeg) throw new Error("FFmpeg engine is not loaded.");
  const signal = activeExportAbortController?.signal;
  const videoName = `ai_video_${request.id}.${safeExtension(request.enhancedVideo.name, "webm")}`;
  const renderedName = `ai_audio_${request.id}.${safeExtension(request.renderedVideo.name, "mp4")}`;
  const { filename: outputName, mimeType } = getOutputConfig(request.format, request.id);
  const cleanupFiles = [videoName, renderedName, outputName];
  const fps = Math.max(1, Math.min(60, Math.round(request.frameRate)));
  const duration = Math.max(0.01, request.duration);
  const quality = Math.max(18, Math.min(30, Math.round(request.quality)));
  const threads = resolveThreadCount(engineMode, self.navigator?.hardwareConcurrency);

  const handleProgress = ({ progress, time }: { progress: number; time?: number }) => {
    if (activeExportId !== request.id) return;
    heartbeat();
    const outputSeconds =
      typeof time === "number" && Number.isFinite(time) && time > 0 && time < MAX_PLAUSIBLE_TIME_US
        ? time / 1e6
        : undefined;
    const fraction = outputSeconds === undefined ? progress : outputSeconds / duration;
    postMessage({
      type: "progress",
      percent: Math.max(0, Math.min(99, Math.round(fraction * 100))),
      outputSeconds,
    });
  };

  ffmpeg.on("progress", handleProgress);
  try {
    await ffmpeg.writeFile(videoName, await readFileBytes(request.enhancedVideo), { signal });
    await ffmpeg.writeFile(renderedName, await readFileBytes(request.renderedVideo), { signal });

    const args = [
      "-i", videoName,
      "-i", renderedName,
      "-map", "0:v:0",
      "-map", "1:a:0?",
      "-vf", `setpts=N/(${fps}*TB)`,
      "-r", String(fps),
      "-t", duration.toFixed(3),
      "-threads", String(threads),
    ];

    if (request.format === "webm") {
      args.push(
        "-c:v", "libvpx",
        "-crf", String(Math.min(63, quality)),
        "-b:v", "8M",
        "-deadline", "realtime",
        "-cpu-used", "8",
        "-c:a", "libvorbis",
        "-q:a", "4"
      );
    } else {
      args.push("-c:v", "libx264", "-crf", String(quality), "-preset", "ultrafast", "-pix_fmt", "yuv420p");
      if (request.format === "mp4") args.push("-movflags", "+faststart");
      args.push("-c:a", "aac", "-b:a", "128k");
    }
    args.push(outputName);

    const code = await ffmpeg.exec(args, undefined, { signal });
    if (code !== 0) throw new Error("AI-enhanced video finalization failed.");
    const data = (await ffmpeg.readFile(outputName, undefined, { signal })) as Uint8Array<ArrayBuffer>;
    return {
      type: "result",
      id: request.id,
      data: data.buffer as ArrayBuffer,
      mimeType,
      size: data.byteLength,
      width: request.width,
      height: request.height,
      format: request.format,
    };
  } finally {
    ffmpeg.off("progress", handleProgress);
    for (const path of cleanupFiles) await removeFile(path);
  }
}

/** Joined output frame rate when the first clip's can't be read, and the most it may be. */
const DEFAULT_JOIN_FPS = 30;
const MAX_JOIN_FPS = 60;

async function runJoin(request: JoinRequest): Promise<ResultPayload> {
  if (!ffmpeg) throw new Error("FFmpeg engine is not loaded.");
  const sessionId = request.id;
  const signal = activeExportAbortController?.signal;
  // New Files over the same bytes (no copy) with neutral names: the user's
  // file names never enter FFmpeg's filesystem.
  const sources = request.clips.map(({ file }, i) => {
    const ext = safeExtension(file.name, "mp4");
    return new File([file], `clip${i}.${ext}`, { type: file.type });
  });
  const outputName = `joined_${sessionId}.mp4`;
  const threads = resolveThreadCount(engineMode, self.navigator?.hardwareConcurrency);
  const expectedSeconds = request.clips.every((clip) => clip.duration > 0)
    ? request.clips.reduce((sum, clip) => sum + clip.duration, 0)
    : null;

  let log = "";
  let lastPercent = -1;
  let lastSecond = -1;
  const handleLog = ({ message }: { message: string }) => {
    heartbeat();
    log += `${message}\n`;
  };
  const handleProgress = ({ progress, time }: { progress: number; time?: number }) => {
    if (activeExportId !== sessionId) return;
    heartbeat();
    const outputSeconds =
      typeof time === "number" && Number.isFinite(time) && time > 0 && time < MAX_PLAUSIBLE_TIME_US ? time / 1e6 : undefined;
    const fraction =
      expectedSeconds !== null && outputSeconds !== undefined ? outputSeconds / expectedSeconds : Number.isFinite(progress) ? progress : 0;
    const percent = Math.max(0, Math.min(99, Math.round(fraction * 100)));
    const second = outputSeconds === undefined ? -1 : Math.floor(outputSeconds);
    if (percent === lastPercent && second === lastSecond) return;
    lastPercent = percent;
    lastSecond = second;
    postMessage({ type: "progress", percent, outputSeconds });
  };

  await ffmpeg.createDir(JOIN_MOUNT).catch(() => {});
  await ffmpeg.mount("WORKERFS" as never, { files: sources }, JOIN_MOUNT);
  ffmpeg.on("log", handleLog);
  lastHeartbeat = 0;
  heartbeat();
  try {
    // Joined clips are also rendered with drawtext, so install the bundled
    // font before running the concat/filter graph.
    await ffmpeg.writeFile(TEXT_FONT_FILE, (await loadTextFont()).slice(), { signal });

    // Fast path: clips from the same phone/camera usually share codecs and
    // resolution, so they can be stitched with stream copy — no re-encode,
    // seconds instead of minutes. Falls back to the filter graph below when
    // the demuxer refuses (mixed codecs, sizes or frame rates).
    const listPath = `join_list_${sessionId}.txt`;
    const list = sources.map((source) => `file '${JOIN_MOUNT}/${source.name}'`).join("\n");
    await ffmpeg.writeFile(listPath, new TextEncoder().encode(`${list}\n`), { signal });
    postMessage({ type: "progress", percent: 3 });
    const copyCode = await ffmpeg.exec([
      "-hide_banner",
      "-y",
      "-f", "concat",
      "-safe", "0",
      "-i", listPath,
      "-c", "copy",
      "-movflags", "+faststart",
      outputName,
    ]);
    if (copyCode === 0) {
      const copied = (await ffmpeg.readFile(outputName, undefined, { signal })) as Uint8Array;
      if (copied.byteLength > 0) {
        postMessage({ type: "progress", percent: 99 });
        return {
          type: "result",
          id: sessionId,
          data: copied.buffer as ArrayBuffer,
          mimeType: "video/mp4",
          size: copied.byteLength,
          width: Math.floor(request.width / 2) * 2,
          height: Math.floor(request.height / 2) * 2,
          format: "mp4",
        };
      }
    }
    await removeFile(outputName).catch(() => {});

    // Which clips have sound, and the first clip's frame rate: a quick read
    // of each clip's first audio packet, whose log describes its streams.
    const inputs = [];
    let fps: number | null = null;
    for (const [i, source] of sources.entries()) {
      if (signal?.aborted) throw new DOMException("Export cancelled", "AbortError");
      log = "";
      const path = `${JOIN_MOUNT}/${source.name}`;
      const code = await ffmpeg.exec(["-hide_banner", "-i", path, "-map", "0:a:0", "-frames:a", "1", "-f", "null", "-"]);
      if (i === 0) fps = frameRateFromLog(log);
      inputs.push({ path, hasAudio: code === 0, duration: request.clips[i]!.duration });
    }

    ffmpeg.on("progress", handleProgress);
    const args = buildJoinArguments({
      inputs,
      width: request.width,
      height: request.height,
      fps: Math.min(MAX_JOIN_FPS, fps ?? DEFAULT_JOIN_FPS),
      outputName,
      threads,
    });
    const code = await ffmpeg.exec(args, undefined, { signal });
    if (code !== 0) throw new Error("Join failed");
    const data = (await ffmpeg.readFile(outputName, undefined, { signal })) as Uint8Array;
    const payload = data.buffer as ArrayBuffer;
    return {
      type: "result",
      id: sessionId,
      data: payload,
      mimeType: "video/mp4",
      size: payload.byteLength,
      width: Math.floor(request.width / 2) * 2,
      height: Math.floor(request.height / 2) * 2,
      format: "mp4",
    };
  } finally {
    ffmpeg.off("progress", handleProgress);
    ffmpeg.off("log", handleLog);
    await removeFile(outputName);
    await removeFile(`join_list_${sessionId}.txt`).catch(() => {});
    await removeFile(TEXT_FONT_FILE);
    await ffmpeg.unmount(JOIN_MOUNT).catch(() => {});
    await ffmpeg.deleteDir(JOIN_MOUNT).catch(() => {});
  }
}

function handleWorkerMessage(event: MessageEvent<WorkerResponse>) {
  const data = event.data;
  if (data.type === "progress") {
    postMessage(data);
    return;
  }
  if (data.type === "ready") {
    postMessage(data);
    return;
  }
  if (data.type === "result") {
    postMessage(data);
    return;
  }
  if (data.type === "error") {
    postMessage(data);
    return;
  }
  if (data.type === "cancelled") {
    postMessage(data);
    return;
  }
}

const FRAMES_MOUNT = "/frames-src";

async function runFrames(request: FramesRequest, signal: AbortSignal): Promise<void> {
  if (!ffmpeg) throw new Error("FFmpeg engine is not loaded.");
  // A new File over the same bytes (no copy) with a neutral name: the user's
  // file name never enters FFmpeg's filesystem.
  const ext = safeExtension(request.file.name, "mp4");
  const source = new File([request.file], `source.${ext}`, { type: request.file.type });
  // One thread on the multi-threaded core: never FFmpeg's automatic count,
  // which deadlocks core-mt (see MT_THREAD_CAP).
  const threads = engineMode === "multi" ? 1 : 0;
  await ffmpeg.createDir(FRAMES_MOUNT).catch(() => {});
  await ffmpeg.mount("WORKERFS" as never, { files: [source] }, FRAMES_MOUNT);
  let skipped = 0;
  try {
    for (const [index, time] of request.times.entries()) {
      if (signal.aborted) throw new DOMException("Frames cancelled", "AbortError");
      const outputName = `frame_${request.id}_${index}.jpg`;
      try {
        // No abort signal here: aborting only rejects the promise while FFmpeg
        // keeps running the command, and its log and progress output would
        // then reach the export that pre-empted it. Each frame is quick, so a
        // cancel takes effect between frames and the export waits for it.
        const code = await ffmpeg.exec(
          buildFrameArguments({ inputPath: `${FRAMES_MOUNT}/${source.name}`, time, outputName, width: request.width, threads })
        );
        if (code !== 0) {
          skipped++;
          continue;
        }
        const data = (await ffmpeg.readFile(outputName)) as Uint8Array<ArrayBuffer>;
        postMessage({ type: "frame", id: request.id, index, time, blob: new Blob([data], { type: "image/jpeg" }) });
      } catch (error) {
        if (signal.aborted) throw error;
        skipped++;
      } finally {
        await removeFile(outputName);
      }
    }
  } finally {
    await ffmpeg.unmount(FRAMES_MOUNT).catch(() => {});
    await ffmpeg.deleteDir(FRAMES_MOUNT).catch(() => {});
  }
  postMessage({ type: "frames-done", id: request.id, skipped });
}

async function handleCommand(message: WorkerCommand) {
  switch (message.type) {
    case "load": {
      try {
        await loadCore(message.singleThread);
        postMessage({ type: "ready", mode: engineMode });
      } catch (error) {
        postMessage({ type: "error", message: errorMessage(error) });
      }
      return;
    }
    case "export":
    case "ai-finalize":
    case "join": {
      if (!ffmpeg) {
        postMessage({ type: "error", id: message.id, message: "FFmpeg engine is not loaded." });
        return;
      }
      if (activeExportAbortController?.signal.aborted) {
        postMessage({ type: "cancelled", id: message.id });
        return;
      }

      // One FFmpeg instance runs one command at a time: stop timeline frames first.
      if (activeFrames) {
        activeFrames.controller.abort();
        await activeFrames.done;
      }

      activeExportAbortController = new AbortController();
      activeExportId = message.id;

      try {
        const result = message.type === "join"
          ? await runJoin(message)
          : message.type === "ai-finalize"
            ? await runAIFinalize(message)
            : await runExport(message);
        if (activeExportAbortController?.signal.aborted) {
          postMessage({ type: "cancelled", id: message.id });
          return;
        }
        // Wrap the output in a Blob here, off the main thread: building it on
        // the main thread copied the whole file synchronously (over a second
        // for a large export). A Blob crosses to the page by reference.
        const { data, ...rest } = result;
        postMessage({ ...rest, blob: new Blob([data], { type: result.mimeType }) });
      } catch (error) {
        if (activeExportAbortController?.signal.aborted) {
          postMessage({ type: "cancelled", id: message.id });
        } else {
          postMessage({ type: "error", id: message.id, message: errorMessage(error) });
        }
      } finally {
        activeExportAbortController = null;
        activeExportId = null;
      }
      return;
    }
    case "frames": {
      if (!ffmpeg) {
        postMessage({ type: "frames-error", id: message.id, message: "FFmpeg engine is not loaded." });
        return;
      }
      if (activeExportId || activeFrames) {
        postMessage({ type: "frames-error", id: message.id, message: "busy" });
        return;
      }
      const controller = new AbortController();
      const done = runFrames(message, controller.signal)
        .catch((error) => {
          postMessage(
            controller.signal.aborted
              ? { type: "frames-cancelled", id: message.id }
              : { type: "frames-error", id: message.id, message: errorMessage(error) }
          );
        })
        .finally(() => {
          if (activeFrames?.id === message.id) activeFrames = null;
        });
      activeFrames = { id: message.id, controller, done };
      return;
    }
    case "cancel-frames": {
      if (activeFrames?.id === message.id) activeFrames.controller.abort();
      return;
    }
    case "cancel": {
      if (activeExportAbortController && !activeExportAbortController.signal.aborted) {
        activeExportAbortController.abort();
      }
      return;
    }
    case "terminate": {
      if (ffmpeg) ffmpeg.terminate();
      ffmpeg = null;
      ffmpegLoaded = false;
      self.close();
      return;
    }
  }
}

self.addEventListener("message", (event) => {
  handleCommand(event.data as WorkerCommand).catch((error) => {
    postMessage({ type: "error", message: errorMessage(error) });
  });
});
