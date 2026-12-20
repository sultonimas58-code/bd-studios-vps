"use client";

import { useState, useCallback, useEffect, useRef, useMemo, useReducer } from "react";
import {
  EditRecipe,
  ExportResult,
  ExportStatus,
  MAX_FILE_SIZE,
  OverlayPosition,
  TimelineTrack,
  MultiTrackEditorState,
  isValidRecipe,
  normalizeBackgroundColor,
  OUTPUT_FORMATS,
  isAudioFormat,
} from "@/lib/types";
import { createHistory, deepEqual, historyReducer, type EditState } from "@/lib/editHistory";
import {
  DEFAULT_IMAGE_OVERLAY,
  clearProjectRecord,
  createProjectDocument,
  fitEditToDuration,
  loadProjectRecord,
  matchesSource,
  parseProject,
  projectFileName,
  saveProjectRecord,
  serializeProject,
  sourceInfoFromFile,
  toEditState,
  type ProjectDocument,
  type SourceInfo,
} from "@/lib/project";
import { DEFAULT_RECIPE, SPEED_STEPS } from "@/lib/constants";
import { getPresetById, isWithin1080p } from "@/lib/presets";
import {
  loadFFmpeg,
  exportVideo,
  terminateFFmpeg,
  getEngineMode,
  FFmpegLoadError,
  ExportStalledError,
} from "@/lib/ffmpeg";
import {
  addTelemetryRedaction,
  durationBucket,
  failureCategory,
  HANDLED_ERROR_PREFIX,
  resolutionBucket,
  sizeBucket,
  trackVital,
} from "@/lib/telemetry";
import { ExportAttempt, type ExportFailureCategory } from "@/lib/exportTelemetry";
import { NO_SOUND_MESSAGE, resolveOutputSize } from "@/lib/ffmpegArgs";
import { applyProfile, type ProfileSettings } from "@/lib/exportProfiles";
import { suggestPreset } from "@/lib/presetSuggestion";
import { validateDimensions, getDownscaledDimensions } from "@/utils/video-validation";
import {
  createMultiTrackState,
  addTrackToTimeline,
  removeTrackFromTimeline,
  updateTrackInTimeline,
  createTimelineTrack,
  validateMultiTrackState,
} from "@/lib/timeline";
import {
  getStoredSoundPreference,
  loadOverlayState,
  loadPersistedRecipe,
  migrateRecipe as migratePersistedRecipe,
  persistOverlayState,
  persistRecipe,
  persistSoundPreference,
  RECIPE_STORAGE_KEY,
  LEGACY_SETTINGS_KEY,
  EDITOR_STATE_KEY,
} from "@/lib/editorPersistence";
import { saveSessionFile, loadSessionFile, clearSessionFile } from "@/lib/sessionDB";
import { clearHistoryRecord, loadHistoryRecord, saveHistoryRecord } from "@/lib/historyRecord";
import { resolveDuration } from "@/lib/mediaDuration";
import { clearFrameCache } from "@/lib/frameCache";
import { trackExportTools, trackFeature } from "@/lib/featureTelemetry";
import { useLanguage } from "@/components/LanguageProvider";
import { clampCrop, isFullFrame, isValidCrop } from "@/lib/crop";

const DEFAULT_TITLE = "BD Cut 3 — Editor Video BD Studios Blitar";
const PROJECT_SAVE_DELAY_MS = 500;
// Both editions remember the last project (settings, source copy and the
// undo/redo stack) so reopening the editor continues exactly where the user
// stopped. Everything stays on the device: nothing is uploaded.
function projectPersistenceEnabled(): boolean {
  return typeof window !== "undefined";
}
/**
 * A cancel after this long without the progress percentage changing is
 * reported as stuck (export_cancelled.stuck): the user gave up on a hang.
 */
const STUCK_CANCEL_MS = 60_000;
/** A render that reports no new progress for this long is restarted. */
const STALL_RESTART_MS = 75_000;
/** Automatic restarts before the export reports an error. */
const MAX_AUTO_RETRIES = 2;

/** A saved project whose source video has to be chosen again. */
export interface PendingRecovery {
  source: SourceInfo;
  /** "imported" when it came from a project file rather than this browser. */
  origin: "session" | "imported";
}

export interface ProjectStorageStatus {
  /** When the edit settings were last written to this browser. */
  savedAt: number | null;
  /** Whether the copy of the source video in IndexedDB is usable after a refresh. */
  sourceCopy: "none" | "saving" | "saved" | "failed";
  error: string | null;
}

export type ProjectImportResult = { ok: true; message: string } | { ok: false; error: string };

const EMPTY_STORAGE_STATUS: ProjectStorageStatus = {
  savedAt: null,
  sourceCopy: "none",
  error: null,
};

function withNewSource(edit: EditState, width: number, height: number): EditState {
  const suggested = suggestPreset(width, height);
  return {
    ...edit,
    recipe: {
      ...edit.recipe,
      trimStart: 0,
      trimEnd: null,
      crop: null,
      ...(edit.recipe.preset === DEFAULT_RECIPE.preset ? { preset: suggested } : {}),
    },
  };
}

function clearSavedEditorData() {
  try {
    clearProjectRecord(localStorage);
    localStorage.removeItem(RECIPE_STORAGE_KEY);
    localStorage.removeItem(LEGACY_SETTINGS_KEY);
    localStorage.removeItem(EDITOR_STATE_KEY);
  } catch {
    // ignore
  }
  clearSessionFile().catch(console.error);
  void clearFrameCache();
}

/** User-facing message for a failed export; never echoes raw FFmpeg output. */
export function describeExportError(err: unknown): string {
  // Both already say what happened and what to do next.
  if (err instanceof ExportStalledError || err instanceof FFmpegLoadError) return err.message;
  if (err instanceof Error && err.message === NO_SOUND_MESSAGE) return err.message;
  switch (failureCategory(err)) {
    case "network":
      return "Network error while loading the video engine. Check your connection and try again.";
    case "codec":
      return "This video format is not supported. Try converting it to MP4 (H.264) first.";
    case "memory":
      return "The browser ran out of memory. Try a shorter clip, a smaller output size, or close other tabs.";
    case "crash":
      return "The video engine crashed while encoding. Your settings are kept — try again, or choose a different format.";
    default:
      return "Export failed. Your settings are kept — try again, or try a different format.";
  }
}

export function extractMetadata(
  file: File
): Promise<{ width: number; height: number; duration: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const timeout = setTimeout(() => {
      URL.revokeObjectURL(url);
      reject(
        new Error(
          "Video metaData load timeout — the file may be too large or the device too slow. Please try again."
        )
      );
    }, 5000);

    video.preload = "metadata";
    video.onloadedmetadata = async () => {
      clearTimeout(timeout);
      // Screen recordings report an Infinity duration until read to the end.
      const duration = await resolveDuration(video);
      resolve({
        width: video.videoWidth,
        height: video.videoHeight,
        duration,
      });
      URL.revokeObjectURL(url);
    };
    video.onerror = () => {
      clearTimeout(timeout);
      URL.revokeObjectURL(url);
      reject(new Error("Failed to load video metadata"));
    };
    video.src = url;
  });
}

function verifyMagicBytes(file: File): Promise<boolean> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = (e) => {
      if (!e.target?.result) {
        resolve(false);
        return;
      }
      const arr = new Uint8Array(e.target.result as ArrayBuffer);
      const hex = Array.from(arr)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase();
      const ascii = String.fromCharCode(...arr);

      // WebM / MKV
      if (hex.startsWith("1A45DFA3")) resolve(true);
      // AVI
      else if (hex.startsWith("52494646") && hex.substring(16, 24) === "41564920") resolve(true);
      // MP4 / MOV (checks for 'ftyp' in first 12 bytes)
      else if (ascii.substring(0, 12).includes("ftyp")) resolve(true);
      else resolve(false);
    };
    reader.onerror = () => resolve(false);
    reader.readAsArrayBuffer(file.slice(0, 12));
  });
}

function validateRecipe(recipe: EditRecipe, duration: number): string | null {
  const validations: Array<[boolean, string]> = [
    [recipe.trimStart < 0, "Trim start time cannot be less than 0 seconds."],
    [
      recipe.trimEnd !== null && duration > 0 && recipe.trimEnd > duration,
      `Trim end time cannot exceed the video duration (${Math.floor(duration)}s).`,
    ],
    [
      recipe.trimEnd !== null
        ? recipe.trimStart >= recipe.trimEnd
        : duration > 0 && recipe.trimStart >= duration,
      "Trim start time must be earlier than the end time.",
    ],
    [recipe.preset === "custom" && !isWithin1080p(recipe.customWidth, recipe.customHeight), "Custom output must fit within Full HD (1920 × 1080 landscape / 1080 × 1920 portrait)."],
    [
      !(SPEED_STEPS as readonly number[]).includes(recipe.speed),
      "Please select a valid playback speed.",
    ],
    [recipe.quality < 18 || recipe.quality > 30, "Quality must be between 18 and 30."],
    [
      isAudioFormat(recipe.format) && !recipe.keepAudio,
      "The sound is off. Turn it on in Audio and speed to export audio only.",
    ],
    [recipe.brightness < -1 || recipe.brightness > 1, "Brightness must be between -1 and 1."],

    [recipe.contrast < 0 || recipe.contrast > 2, "Contrast must be between 0 and 2."],

    [recipe.saturation < 0 || recipe.saturation > 3, "Saturation must be between 0 and 3."],
    [recipe.sharpness < 0 || recipe.sharpness > 3, "Sharpness must be between 0 and 3."],
  ];

  return validations.find(([condition]) => condition)?.[1] ?? null;
}

function encodeRecipe(recipe: EditRecipe): string {
  return encodeURIComponent(JSON.stringify(recipe));
}

function decodeRecipe(encoded: string): Partial<EditRecipe> | null {
  try {
    let jsonString: string;
    try {
      jsonString = decodeURIComponent(encoded);
      if (!jsonString.trim().startsWith("{")) {
        throw new Error();
      }
    } catch {
      jsonString = atob(encoded);
    }
    const decoded = JSON.parse(jsonString);
    if (!decoded || typeof decoded !== "object") return null;
    // Validate the merged recipe before accepting any decoded values.
    // This prevents a tampered or malformed share URL from injecting
    // out-of-range numbers, invalid enum strings, or other unexpected
    // values into the editor state. If any field fails, the whole link
    // is rejected and the editor starts from safe defaults.
    const normalized = { ...decoded, backgroundColor: normalizeBackgroundColor(decoded.backgroundColor) };
    const merged = { ...DEFAULT_RECIPE, ...normalized };
    if (!isValidRecipe(merged)) return null;
    return normalized as Partial<EditRecipe>;
  } catch {
    return null;
  }
}

function isValidValue(key: keyof EditRecipe, val: any): boolean {
  switch (key) {
    case "preset":
      return typeof val === "string";
    case "customWidth":
      return typeof val === "number" && !isNaN(val) && val >= 16 && val <= 1920;
    case "customHeight":
      return typeof val === "number" && !isNaN(val) && val >= 16 && val <= 1920;
    case "framing":
      return val === "fit" || val === "fill";
    case "animation":
      return ["none", "fade-in", "fade-out", "zoom-in", "zoom-out", "swirl", "slide-right"].includes(val);
    case "reverse":
    case "mirror":
      return typeof val === "boolean";
    case "backgroundColor":
      return typeof val === "string" && /^#[\da-f]{6}$/i.test(val);
    case "trimStart":
      return typeof val === "number" && !isNaN(val) && val >= 0;
    case "trimEnd":
      return val === null || (typeof val === "number" && !isNaN(val) && val >= 0);
    case "rotate":
      return val === 0 || val === 90 || val === 180 || val === 270;
    case "speed":
      return (
        typeof val === "number" &&
        !isNaN(val) &&
        [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4].includes(val)
      );
    case "quality":
      return typeof val === "number" && !isNaN(val) && val >= 18 && val <= 30;
    case "format":
      return typeof val === "string" && (OUTPUT_FORMATS as readonly string[]).includes(val);
    case "brightness":
      return typeof val === "number" && !isNaN(val) && val >= -1 && val <= 1;
    case "contrast":
      return typeof val === "number" && !isNaN(val) && val >= 0 && val <= 2;
    case "saturation":
      return typeof val === "number" && !isNaN(val) && val >= 0 && val <= 3;
    case "crop":
      return isValidCrop(val);
    default:
      return true;
  }
}

export function useVideoEditor() {
  // Export notices follow the app language, like the rest of the dialog.
  const { text } = useLanguage();
  const [file, setFile] = useState<File | null>(null);
  // The selected image stays local to this editing session; recipe settings
  // continue to use the normal undoable history.
  const [backgroundImageFile, setBackgroundImageFile] = useState<File | null>(null);
  const [duration, setDuration] = useState<number>(0);
  const [videoMetadata, setVideoMetadata] = useState<{
    width: number;
    height: number;
    duration: number;
  } | null>(null);
  // Every user-visible edit lives in one history of immutable snapshots, so
  // the preview, the export and undo/redo all read the same state.
  const [history, dispatchHistory] = useReducer(historyReducer, undefined, () =>
    createHistory(toEditState(DEFAULT_RECIPE))
  );
  const edit = history.present;
  const [soundOnCompletion, setSoundOnCompletion] = useState(DEFAULT_RECIPE.soundOnCompletion);
  const recipe = useMemo<EditRecipe>(
    () => ({ ...edit.recipe, soundOnCompletion }),
    [edit.recipe, soundOnCompletion]
  );
  const [recovery, setRecovery] = useState<PendingRecovery | null>(null);
  const recoveryRef = useRef<PendingRecovery | null>(null);
  const [storageStatus, setStorageStatus] = useState<ProjectStorageStatus>(EMPTY_STORAGE_STATUS);
  const pendingSaveRef = useRef<ProjectDocument | null>(null);
  const userPickedFileRef = useRef(false);
  const [status, setStatus] = useState<ExportStatus>("idle");
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileError, setFileError] = useState("");
  const [exportStartedAt, setExportStartedAt] = useState<number | null>(null);
  /** Shown during an export when something changed mid-way (engine fallback). */
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const exportAbortControllerRef = useRef<AbortController | null>(null);
  const exportCancelledRef = useRef(false);
  /** When the export progress percentage last changed (see STUCK_CANCEL_MS). */
  const lastProgressAtRef = useRef(0);
  const lastProgressRef = useRef(-1);
  const lastProgressPaintRef = useRef(0);
  const trackProgress = useCallback((percent: number) => {
    // Whole numbers only: the render page never shows decimals, and rounding
    // also cuts the number of React renders per second.
    const pct = Number.isFinite(percent) ? Math.max(0, Math.min(100, Math.round(percent))) : 0;
    if (pct === lastProgressRef.current) return;
    lastProgressRef.current = pct;
    lastProgressAtRef.current = Date.now();
    // FFmpeg reports many times per second; repainting at most ~5 times a
    // second keeps the main thread (and the Cancel button) responsive.
    const now = Date.now();
    if (pct !== 0 && pct !== 100 && now - lastProgressPaintRef.current < 200) return;
    lastProgressPaintRef.current = now;
    setProgress(pct);
  }, []);
  /** The export attempt in progress, which reports its single outcome. */
  const exportAttemptRef = useRef<ExportAttempt | null>(null);
  // Category of the last failed export for this source, so the next attempt
  // is reported as a retry; cleared by a success or a new source video.
  const lastFailureRef = useRef<ExportFailureCategory | null>(null);
  // Automatic retries in this export session (a failure or a stall restarts
  // the render on a fresh engine; the last attempt uses lighter settings).
  const autoRetryRef = useRef(0);
  const handleExportRef = useRef<(() => void) | null>(null);
  const retryScheduledRef = useRef(false);
  /** Bumped whenever a run is replaced, so a late rejection is ignored. */
  const attemptTokenRef = useRef(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  /** performance.now() when the current video was chosen (first_preview_frame). */
  const fileChosenAtRef = useRef<number | null>(null);

  const [musicFile, setMusicFile] = useState<File | null>(null);
  const [musicVolume, setMusicVolume] = useState(100);
  const [originalAudioVolume, setOriginalAudioVolume] = useState(40);
  const [loopMusic, setLoopMusic] = useState(false);
  // A soundtrack replaces the video's sound unless the user picks a mix.
  const [replaceAudio, setReplaceAudio] = useState(true);

  const [overlayFile, setOverlayFile] = useState<File | null>(null);
  const overlayPosition = edit.imageOverlay.position;
  const overlaySize = edit.imageOverlay.size;
  const overlayOpacity = edit.imageOverlay.opacity;
  const overlayX = edit.imageOverlay.x;
  const overlayY = edit.imageOverlay.y;

  // Phase 1 MVP: Multi-track timeline support
  const [multiTrackState, setMultiTrackState] =
    useState<MultiTrackEditorState>(createMultiTrackState);

  const addTrack = useCallback((track: TimelineTrack) => {
    setMultiTrackState((prev) => addTrackToTimeline(prev, track));
  }, []);

  const removeTrack = useCallback((trackId: string) => {
    setMultiTrackState((prev) => removeTrackFromTimeline(prev, trackId));
  }, []);

  const updateTrack = useCallback((trackId: string, updates: Partial<TimelineTrack>) => {
    setMultiTrackState((prev) => updateTrackInTimeline(prev, trackId, updates));
  }, []);

  const addVideoTrack = useCallback(
    (videoFile: File, startTime: number = 0) => {
      const track = createTimelineTrack("video", videoFile, startTime);
      addTrack(track);
      return track;
    },
    [addTrack]
  );

  const updateEdit = useCallback((update: (prev: EditState) => EditState) => {
    dispatchHistory({ type: "edit", update, now: Date.now() });
  }, []);

  const resetEdit = useCallback((update: (prev: EditState) => EditState) => {
    dispatchHistory({ type: "reset", update });
  }, []);

  const updateRecovery = useCallback((next: PendingRecovery | null) => {
    recoveryRef.current = next;
    setRecovery(next);
  }, []);

  const updateRecipe = useCallback(
    (patch: Partial<EditRecipe>) => {
      const { soundOnCompletion: sound, ...editPatch } = patch;
      // A preference, not an edit: kept out of undo history.
      if (typeof sound === "boolean") setSoundOnCompletion(sound);

      const validated: Partial<EditRecipe> = {};
      for (const [key, val] of Object.entries(editPatch)) {
        if (isValidValue(key as keyof EditRecipe, val)) {
          (validated as any)[key] = val;
        }
      }
      if (Object.keys(validated).length === 0) return;
      // A crop that keeps the whole frame is stored as no crop.
      if (validated.crop) validated.crop = isFullFrame(validated.crop) ? null : clampCrop(validated.crop);

      updateEdit((prev) => {
        const next = { ...prev.recipe, ...validated };
        // GIF has no audio — force keepAudio off
        if (next.format === "gif") {
          next.keepAudio = false;
        }
        if (next.format === "gif" || isAudioFormat(next.format)) {
          next.upscaleEnhancement = false;
        }
        // Choosing an audio-only format turns the sound back on.
        if (validated.format && isAudioFormat(validated.format) && !isAudioFormat(prev.recipe.format)) {
          next.keepAudio = true;
        }
        return { ...prev, recipe: next };
      });
    },
    [updateEdit]
  );

  /** Applies an export profile's output settings as one undoable step. */
  const applyExportProfile = useCallback(
    (settings: ProfileSettings) => updateEdit((prev) => applyProfile(prev, settings)),
    [updateEdit]
  );

  const setOverlayPosition = useCallback(
    (position: OverlayPosition) => {
      const centers: Record<OverlayPosition, { x: number; y: number }> = {
        "top-left": { x: 12, y: 12 },
        "top-right": { x: 88, y: 12 },
        "bottom-left": { x: 12, y: 88 },
        "bottom-right": { x: 88, y: 88 },
      };
      updateEdit((prev) => ({ ...prev, imageOverlay: { ...prev.imageOverlay, position, ...centers[position] } }));
    },
    [updateEdit]
  );
  const setOverlayLocation = useCallback(
    (x: number, y: number) => updateEdit((prev) => ({
      ...prev,
      imageOverlay: {
        ...prev.imageOverlay,
        x: Math.max(0, Math.min(100, x)),
        y: Math.max(0, Math.min(100, y)),
      },
    })),
    [updateEdit]
  );
  const setOverlaySize = useCallback(
    (size: number) =>
      updateEdit((prev) => ({ ...prev, imageOverlay: { ...prev.imageOverlay, size } })),
    [updateEdit]
  );
  const setOverlayOpacity = useCallback(
    (opacity: number) =>
      updateEdit((prev) => ({ ...prev, imageOverlay: { ...prev.imageOverlay, opacity } })),
    [updateEdit]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;

    let saved: ProjectDocument | null = null;
    let baseline: EditState | null = null;
    try {
      saved = projectPersistenceEnabled() ? loadProjectRecord(localStorage) : null;
      // Genuinely needs an effect: localStorage is a browser-only API.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSoundOnCompletion(getStoredSoundPreference(localStorage));

      const storedOverlay = projectPersistenceEnabled() ? loadOverlayState(localStorage, {}) : {};
      const imageOverlay = saved?.edit.imageOverlay ?? {
        position: storedOverlay.overlayPosition ?? DEFAULT_IMAGE_OVERLAY.position,
        size: storedOverlay.overlaySize ?? DEFAULT_IMAGE_OVERLAY.size,
        opacity: storedOverlay.overlayOpacity ?? DEFAULT_IMAGE_OVERLAY.opacity,
        x: storedOverlay.overlayX ?? DEFAULT_IMAGE_OVERLAY.x,
        y: storedOverlay.overlayY ?? DEFAULT_IMAGE_OVERLAY.y,
      };

      const params = new URLSearchParams(window.location.search);
      const encoded = params.get("settings");
      const shared = encoded ? decodeRecipe(encoded) : null;
      if (encoded && !shared) {
        const url = new URL(window.location.href);
        url.searchParams.delete("settings");
        window.history.replaceState(null, "", url.toString());
      }

      const recipeKeys = Object.keys(DEFAULT_RECIPE) as Array<keyof EditRecipe>;
      if (shared) {
        // An explicit share link wins over anything saved here.
        baseline = toEditState(migratePersistedRecipe(shared), imageOverlay);
      } else if (saved) {
        // The saved project is the most complete record of the last session;
        // the URL only mirrors the simple recipe fields. Export-menu choices
        // belong to one export, so they always start at their defaults.
        baseline = {
          ...saved.edit,
          recipe: {
            ...saved.edit.recipe,
            format: DEFAULT_RECIPE.format,
            quality: DEFAULT_RECIPE.quality,
            sharpness: DEFAULT_RECIPE.sharpness,
            upscaleEnhancement: DEFAULT_RECIPE.upscaleEnhancement,
            stabilization: DEFAULT_RECIPE.stabilization,
            denoise: DEFAULT_RECIPE.denoise,
          },
        };
      } else if (recipeKeys.some((key) => params.has(key))) {
        const updatedPatch: Partial<EditRecipe> = {};
        recipeKeys.forEach((key) => {
          const paramVal = params.get(key);
          const defaultType = typeof DEFAULT_RECIPE[key];
          if (paramVal === null || defaultType === "object") return;
          let parsedVal: any;

          if (defaultType === "number") {
            parsedVal = parseFloat(paramVal);
          } else if (defaultType === "boolean") {
            parsedVal = paramVal === "true";
          } else {
            parsedVal = paramVal === "null" ? null : paramVal;
          }

          if (isValidValue(key, parsedVal)) {
            (updatedPatch as any)[key] = parsedVal;
          }
        });
        baseline = toEditState({ ...DEFAULT_RECIPE, ...updatedPatch }, imageOverlay);
      } else {
        baseline = toEditState(
          projectPersistenceEnabled()
            ? loadPersistedRecipe(localStorage, migratePersistedRecipe({ ...DEFAULT_RECIPE }))
            : { ...DEFAULT_RECIPE },
          imageOverlay
        );
      }
    } catch {
      // Storage unavailable (private mode, blocked site data): start fresh.
    }
    if (baseline) {
      const restored = baseline;
      resetEdit(() => restored);
      // Same source video and same restored snapshot: bring back undo/redo.
      if (projectPersistenceEnabled() && saved?.source) {
        try {
          const storedHistory = loadHistoryRecord(localStorage, saved.source, restored);
          if (storedHistory) {
            dispatchHistory({ type: "hydrate", ...storedHistory });
          }
        } catch {
          // ignore unreadable history
        }
      }
    }

    // Auto-restore the saved copy of the source video, if there is one.
    const savedSource = saved?.source ?? null;
    const missingSource = () => {
      if (!cancelled && savedSource && !userPickedFileRef.current) {
        updateRecovery({ source: savedSource, origin: "session" });
      }
    };
    (projectPersistenceEnabled() ? loadSessionFile() : Promise.resolve(null))
      .then(async (savedFile) => {
        if (cancelled || userPickedFileRef.current) return;
        if (!savedFile) return missingSource();
        try {
          const meta = await extractMetadata(savedFile);
          if (cancelled || userPickedFileRef.current) return;
          setDuration(meta.duration);
          setVideoMetadata(meta);
          setFile(savedFile);
          setStorageStatus((prev) => ({ ...prev, sourceCopy: "saved" }));
          if (savedSource && !matchesSource(savedSource, savedFile)) {
            // The stored copy belongs to a different project than the edits.
            resetEdit((prev) => withNewSource(prev, meta.width, meta.height));
          }
        } catch (e) {
          console.error("Failed to restore video session:", e);
          clearSessionFile().catch(console.error);
          missingSource();
        }
      })
      .catch((e) => {
        console.error("Failed to read saved video session:", e);
        missingSource();
      });

    return () => {
      cancelled = true;
    };
  }, [resetEdit, updateRecovery]);

  // Time from choosing a video to its first frame in the preview: the
  // editor's "ready" moment. Input size bucket only.
  useEffect(() => {
    const video = videoRef.current;
    const startedAt = fileChosenAtRef.current;
    if (!file || !video || startedAt === null) return;
    const report = () => {
      if (fileChosenAtRef.current !== startedAt) return;
      fileChosenAtRef.current = null;
      trackVital("first_preview_frame", startedAt, { input_size: sizeBucket(file.size) });
    };
    if (video.readyState >= 2) {
      report();
      return;
    }
    video.addEventListener("loadeddata", report, { once: true });
    return () => video.removeEventListener("loadeddata", report);
  }, [file]);

  // The address bar is never rewritten automatically: edits live in the
  // saved project, and explicit share links are still read on load.

  // Persist recipe only in editions that explicitly enable browser history.
  useEffect(() => {
    if (typeof window === "undefined" || !projectPersistenceEnabled()) return;
    const timer = setTimeout(() => {
      try {
        // Defaults need no record, and writing one would undo deleteSavedData().
        if (deepEqual(edit.recipe, toEditState(DEFAULT_RECIPE).recipe)) {
          localStorage.removeItem(RECIPE_STORAGE_KEY);
        } else {
          persistRecipe(localStorage, recipe);
        }
      } catch {
        // ignore
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [recipe, edit.recipe]);

  const recommendedPreset = useMemo(() => {
    if (!videoMetadata) return null;
    return getPresetById(suggestPreset(videoMetadata.width, videoMetadata.height)) ?? null;
  }, [videoMetadata]);

  const handleFileSelect = useCallback((selectedFile: File | null) => {
    fileChosenAtRef.current = selectedFile ? performance.now() : null;
    setBackgroundImageFile(null);
    setResult(null);
    setStatus("idle");
    setError(null);
    setFile(null);
    setVideoMetadata(null);

    if (!selectedFile) {
      setFileError("");
      return;
    }
    userPickedFileRef.current = true;

    if (!selectedFile.type.startsWith("video/")) {
      setFileError("Please upload a video file only.");
      return;
    }

    setFileError("");

    // LAYER 0: Size check
    if (selectedFile.size > MAX_FILE_SIZE) {
      setError(`Validation Failed: File too large. Maximum size is ${Math.round(MAX_FILE_SIZE / (1024 ** 3))}GB.`);
      setStatus("error");
      return;
    }

    const validExtensions = [".mp4", ".mov", ".avi", ".webm", ".mkv"];
    const filename = selectedFile.name.toLowerCase();
    const hasValidExtension = validExtensions.some((ext) => filename.endsWith(ext));
    if (!hasValidExtension) {
      setError(
        `Layer 1 Validation Failed: Invalid file extension. Expected one of: ${validExtensions.join(", ")}`
      );
      setStatus("error");
      return;
    }

    if (!selectedFile.type.startsWith("video/")) {
      setError(
        `Layer 2 Validation Failed: Invalid MIME type. Expected video/*, got ${selectedFile.type || "unknown"}`
      );
      setStatus("error");
      return;
    }

    // Run validation and metadata extraction in background
    (async () => {
      try {
        const isVideo = await verifyMagicBytes(selectedFile);
        if (!isVideo) {
          setError(
            "Layer 3 Validation Failed: Invalid file content. The file's magic bytes do not match known video formats."
          );
          setStatus("error");
          return;
        }

        const { width, height, duration: dur } = await extractMetadata(selectedFile);

        // Layer 5: Resolution check
        const dimensionCheck = validateDimensions(width, height);
        if (dimensionCheck === "blocked") {
          const suggested = getDownscaledDimensions(width, height);
          setError(
            `Layer 5 Validation Failed: Resolution too high (${width}×${height}). ` +
              `Maximum supported is 8K. Suggested safe size: ${suggested.width}×${suggested.height}.`
          );
          setStatus("error");
          return;
        }

        setDuration(dur);
        setVideoMetadata({ width, height, duration: dur });
        setFile(selectedFile);
        lastFailureRef.current = null;
        if (projectPersistenceEnabled()) {
          setStorageStatus((prev) => ({ ...prev, sourceCopy: "saving" }));
          saveSessionFile(selectedFile)
            .then(() => setStorageStatus((prev) => ({ ...prev, sourceCopy: "saved" })))
            .catch((e) => {
              console.error("Failed to save video session:", e);
              setStorageStatus((prev) => ({ ...prev, sourceCopy: "failed" }));
            });
        }

        if (dimensionCheck === "warning") {
          console.warn(
            `[BD Cut Studio] High resolution video detected (${width}×${height}). Export may be slow.`
          );
        }
        // A new source starts a new history. Choosing the file a saved
        // project was made from picks that project back up, trims included.
        const pending = recoveryRef.current;
        if (pending && matchesSource(pending.source, selectedFile)) {
          resetEdit((prev) => fitEditToDuration(prev, dur));
        } else {
          resetEdit((prev) => withNewSource(prev, width, height));
        }
        updateRecovery(null);
      } catch (err) {
        setError(
          `Layer 4 Validation Failed: ${err instanceof Error ? err.message : "Unknown error"}`
        );
        setStatus("error");
      }
    })();
  }, [resetEdit, updateRecovery]);

  const handleExport = useCallback(async () => {
    if (!file) return;
    if (status === "loading-engine" || status === "exporting") {
      return;
    }

    const validationError = validateRecipe(recipe, duration);
    if (validationError) {
      setError(validationError);
      setStatus("error");
      return;
    }

    const abortController = new AbortController();
    const token = ++attemptTokenRef.current;
    retryScheduledRef.current = false;
    exportAbortControllerRef.current = abortController;
    exportCancelledRef.current = false;

    const output = resolveOutputSize(recipe);
    const clipSeconds = ((recipe.trimEnd ?? duration) - recipe.trimStart) / recipe.speed;
    // Low-cardinality only: never the file name, captions or exact values.
    const attempt = new ExportAttempt(
      {
        format: recipe.format,
        resolution: resolutionBucket(output.width, output.height),
        input_size: sizeBucket(file.size),
        clip_length: durationBucket(clipSeconds),
        has_text: (recipe.textOverlays?.length ?? 0) > 0,
        has_music: Boolean(musicFile),
        has_image_overlay: Boolean(overlayFile),
      },
      lastFailureRef.current
    );
    exportAttemptRef.current = attempt;
    // Anonymous counts of which tools exports use (never their values).
    trackExportTools(recipe, { music: Boolean(musicFile), imageOverlay: Boolean(overlayFile) });

    try {
      setStatus("loading-engine");
      trackProgress(0);
      setExportNotice(null);
      setError(null);
      setExportStartedAt(null);
      if (result?.blobUrl) URL.revokeObjectURL(result.blobUrl);
      setResult(null);

      await loadFFmpeg(abortController.signal, trackProgress);
      if (exportCancelledRef.current) return;

      const startedAt = Date.now();
      attempt.encoding(getEngineMode());
      // The engine reports 100% when it finishes loading; without this reset
      // the export dialog opened at "100%" until FFmpeg's first progress event.
      trackProgress(0);
      setExportStartedAt(startedAt);
      setStatus("exporting");
      if (recipe.upscaleEnhancement) {
        // AI clarity runs after the render, so the dialog explains the pause.
        setExportNotice(
          text(
            "Kejernihan AI berjalan setelah render. Di perangkat tanpa GPU bisa sangat lambat; ekspor tetap selesai tanpa AI bila perangkat tidak sanggup.",
            "AI clarity runs after the render. Without a GPU this can be very slow; the export still finishes without AI if the device cannot keep up."
          )
        );
      }
      lastProgressAtRef.current = Date.now();

      const exportResult = await exportVideo(
        file,
        recipe,
        trackProgress,
        abortController.signal,
        {
          file: musicFile,
          musicVolume,
          originalAudioVolume,
          loopMusic,
          replaceAudio,
        },
        {
          file: overlayFile,
          position: overlayPosition,
          size: overlaySize,
          opacity: overlayOpacity,
          x: overlayX,
          y: overlayY,
        },
        duration,
        (reason) => {
          // Same export, same edits, on the slower but sturdier engine.
          attempt.engineFallback(reason);
          setExportNotice("Switched to the single-threaded engine and started again. This takes longer.");
        },
        backgroundImageFile,
        (reason) => {
          // AI clarity is optional: the rendered video is delivered without it.
          setExportNotice(
            text(
              `Kejernihan AI dilewati di perangkat ini (${reason}). Video tetap diekspor tanpa AI.`,
              `AI clarity was skipped on this device (${reason}). The video is exported without AI.`
            )
          );
        },
        (message) => {
          // The worker dropped stabilization/noise reduction to finish the export.
          setExportNotice(
            text(
              "Stabilisasi atau pengurangan noise tidak bisa dijalankan pada video ini, jadi video diekspor tanpanya.",
              message
            )
          );
        }
      );
      if (exportCancelledRef.current) return;

      setResult({
        ...exportResult,
        exportDurationMs: Date.now() - startedAt,
      });
      setStatus("done");
      autoRetryRef.current = 0;
      retryScheduledRef.current = false;
      attempt.succeeded(sizeBucket(exportResult.size), clipSeconds);
      lastFailureRef.current = null;
    } catch (err) {
      // A cancellation was already reported by cancelExport; a settled
      // attempt ignores further outcomes, so a late rejection adds nothing.
      if (exportCancelledRef.current) return;
      // A watchdog or a newer attempt replaced this run: ignore its outcome.
      if (attemptTokenRef.current !== token) return;
      const category = attempt.failed(err);
      if (category) lastFailureRef.current = category;

      // Reported above as export_failed; the prefix keeps RUM's automatic
      // console-error collection from reporting it a second time.
      console.error(`${HANDLED_ERROR_PREFIX} export failed:`, err);
      // A failed FFmpeg run can leave the engine's virtual filesystem or heap
      // in a bad state (e.g. after running out of memory). Start the retry
      // from a fresh worker; the core files come back from the HTTP cache.
      terminateFFmpeg();
      setExportStartedAt(null);
      // Force the render through: restart automatically on a fresh engine
      // (twice at most), the second time with lighter settings.
      if (autoRetryRef.current < MAX_AUTO_RETRIES) {
        autoRetryRef.current += 1;
        retryScheduledRef.current = true;
        setError(null);
        setStatus("error");
        setExportNotice(
          autoRetryRef.current === 1
            ? "Ekspor terhenti. Mencoba ulang otomatis… / Export stopped. Retrying automatically…"
            : "Mencoba ulang dengan pengaturan lebih ringan… / Retrying with lighter settings…"
        );
        if (autoRetryRef.current >= 2) {
          updateRecipe({ upscaleEnhancement: false, quality: Math.max(recipe.quality, 26) });
        }
        window.setTimeout(() => {
          if (!exportCancelledRef.current) handleExportRef.current?.();
        }, 1200);
        return;
      }
      setError(describeExportError(err));
      setStatus("error");
    } finally {
      if (exportAbortControllerRef.current === abortController) {
        exportAbortControllerRef.current = null;
      }
      if (exportAttemptRef.current === attempt) {
        exportAttemptRef.current = null;
      }
    }
  }, [
    trackProgress,
    duration,
    file,
    loopMusic,
    replaceAudio,
    musicFile,
    musicVolume,
    originalAudioVolume,
    overlayFile,
    overlayOpacity,
    overlayPosition,
    overlaySize,
    overlayX,
    overlayY,
    backgroundImageFile,
    recipe,
    result,
    status,
    text,
    updateRecipe,
  ]);

  useEffect(() => {
    handleExportRef.current = handleExport;
  }, [handleExport]);

  /**
   * The render must not hang: when FFmpeg stops reporting progress for
   * STALL_RESTART_MS, stop the worker and start the export again on a fresh
   * engine (the last attempt also uses lighter settings).
   */
  useEffect(() => {
    if (status !== "exporting") return;
    const id = window.setInterval(() => {
      if (exportCancelledRef.current || retryScheduledRef.current) return;
      if (autoRetryRef.current >= MAX_AUTO_RETRIES) return;
      if (Date.now() - lastProgressAtRef.current < STALL_RESTART_MS) return;
      autoRetryRef.current += 1;
      retryScheduledRef.current = true;
      attemptTokenRef.current += 1;
      terminateFFmpeg();
      setError(null);
      setExportStartedAt(null);
      setStatus("error");
      setExportNotice(
        autoRetryRef.current === 1
          ? "Render berhenti merespons. Memulai ulang otomatis… / Render stopped responding. Restarting automatically…"
          : "Mencoba ulang dengan pengaturan lebih ringan… / Retrying with lighter settings…"
      );
      if (autoRetryRef.current >= 2) {
        updateRecipe({ upscaleEnhancement: false, quality: Math.max(recipe.quality, 26) });
      }
      window.setTimeout(() => {
        if (!exportCancelledRef.current) handleExportRef.current?.();
      }, 1200);
    }, 5000);
    return () => window.clearInterval(id);
  }, [status, updateRecipe, recipe.quality]);

  useEffect(() => {
    if (status === "exporting") {
      document.title = `Exporting ${progress}% | BD Cut Studio`;
    } else if (status === "loading-engine") {
      document.title = `Loading engine... | BD Cut Studio`;
    } else if (status === "done") {
      document.title = `Export complete | BD Cut Studio`;
    } else if (file) {
      document.title = `Editing: ${file.name} | BD Cut Studio`;
    } else {
      document.title = DEFAULT_TITLE;
    }
  }, [status, progress, file]);

  useEffect(() => {
    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, []);

  useEffect(() => {
    const shouldWarn = status === "exporting" || status === "loading-engine";

    if (!shouldWarn) return;

    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };

    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [status]);

  useEffect(() => {
    const handleKeydown = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key === "Enter" &&
        file &&
        status !== "loading-engine" &&
        status !== "exporting"
      ) {
        handleExport();
      }
    };

    document.addEventListener("keydown", handleKeydown);
    return () => {
      document.removeEventListener("keydown", handleKeydown);
    };
  }, [file, status, handleExport]);

  // M key: toggle audio mute — only when a file is loaded and focus isn't in a text field
  useEffect(() => {
    if (!file) return;

    const handleMuteShortcut = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "m" || e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) {
        return;
      }

      updateEdit((prev) => ({ ...prev, recipe: { ...prev.recipe, keepAudio: !prev.recipe.keepAudio } }));
    };

    document.addEventListener("keydown", handleMuteShortcut);
    return () => {
      document.removeEventListener("keydown", handleMuteShortcut);
    };
  }, [file, updateEdit]);

  useEffect(() => {
    return () => {
      if (result?.blobUrl) {
        URL.revokeObjectURL(result.blobUrl);
      }
    };
  }, [result?.blobUrl]);

  useEffect(() => {
    return () => {
      terminateFFmpeg();
    };
  }, []);

  // Resets the edit settings as one undoable step. Saved data is left alone;
  // deleteSavedData() is the explicit way to remove it.
  const resetSettings = useCallback(() => {
    updateEdit((prev) => toEditState(DEFAULT_RECIPE, prev.imageOverlay));
  }, [updateEdit]);

  // Keep user-specific strings (file names, captions) out of anything the
  // RUM SDK collects on its own, such as console errors.
  useEffect(() => {
    addTelemetryRedaction(
      file?.name,
      musicFile?.name,
      overlayFile?.name,
      recovery?.source.name,
      ...(recipe.textOverlays ?? []).map((overlay) => overlay.text)
    );
  }, [file, musicFile, overlayFile, recovery, recipe.textOverlays]);

  const cancelExport = useCallback(() => {
    const stuck = Date.now() - lastProgressAtRef.current >= STUCK_CANCEL_MS;
    exportAttemptRef.current?.cancelled(stuck);
    exportAttemptRef.current = null;
    exportCancelledRef.current = true;
    exportAbortControllerRef.current?.abort();
    exportAbortControllerRef.current = null;
    terminateFFmpeg();
    setStatus("idle");
    setProgress(0);
    setError(null);
    setExportStartedAt(null);
  }, []);

  const reset = useCallback(() => {
    lastFailureRef.current = null;
    if (result?.blobUrl) URL.revokeObjectURL(result.blobUrl);
    setFile(null);
    setBackgroundImageFile(null);
    setVideoMetadata(null);
    setDuration(0);
    resetEdit((prev) => toEditState(DEFAULT_RECIPE, prev.imageOverlay));
    setStatus("idle");
    setProgress(0);
    setResult(null);
    setError(null);
    setExportStartedAt(null);
    pendingSaveRef.current = null;
    updateRecovery(null);
    setStorageStatus(EMPTY_STORAGE_STATUS);
    try {
      clearProjectRecord(localStorage);
      localStorage.removeItem(RECIPE_STORAGE_KEY);
      localStorage.removeItem(LEGACY_SETTINGS_KEY);
      clearHistoryRecord(localStorage);
      clearSessionFile().catch(console.error);
    } catch {
      // ignore
    }
  }, [result, resetEdit, updateRecovery]);

  /** Removes everything this editor saved in the browser and starts over. */
  const deleteSavedData = useCallback(() => {
    lastFailureRef.current = null;
    if (result?.blobUrl) URL.revokeObjectURL(result.blobUrl);
    pendingSaveRef.current = null;
    clearSavedEditorData();
    setFile(null);
    setBackgroundImageFile(null);
    setVideoMetadata(null);
    setDuration(0);
    setResult(null);
    setStatus("idle");
    setProgress(0);
    setError(null);
    setExportStartedAt(null);
    setOverlayFile(null);
    resetEdit(() => toEditState(DEFAULT_RECIPE));
    updateRecovery(null);
    setStorageStatus(EMPTY_STORAGE_STATUS);
  }, [result, resetEdit, updateRecovery]);

  const isBusy = status === "loading-engine" || status === "exporting";
  const canUndo = history.past.length > 0 && !isBusy;
  const canRedo = history.future.length > 0 && !isBusy;
  // Undo is blocked mid-export: the running export has already captured its
  // settings, and the result has to match what the controls showed.
  const undoEdit = useCallback(() => {
    if (isBusy) return;
    dispatchHistory({ type: "undo" });
    trackFeature("history", "undo");
  }, [isBusy]);
  const redoEdit = useCallback(() => {
    if (isBusy) return;
    dispatchHistory({ type: "redo" });
    trackFeature("history", "redo");
  }, [isBusy]);

  const currentSource = useMemo(
    () => (file && videoMetadata ? sourceInfoFromFile(file, videoMetadata) : null),
    [file, videoMetadata]
  );

  // Persist the project only in editions that enable browser history.
  const flushProjectSave = useCallback(() => {
    if (!projectPersistenceEnabled()) return;
    const doc = pendingSaveRef.current;
    if (!doc) return;
    pendingSaveRef.current = null;
    let ok = false;
    try {
      ok = saveProjectRecord(localStorage, doc);
    } catch {
      ok = false;
    }
    setStorageStatus((prev) =>
      ok
        ? { ...prev, savedAt: Date.parse(doc.savedAt), error: null }
        : { ...prev, error: "Couldn't save your edits in this browser, so a refresh will lose them." }
    );
  }, []);

  // Save the undo/redo stack next to the project, debounced so slider drags
  // don't hit storage on every pixel. A closing page flushes it immediately.
  const latestHistoryRef = useRef(history);
  useEffect(() => {
    latestHistoryRef.current = history;
  }, [history]);

  useEffect(() => {
    if (typeof window === "undefined" || !projectPersistenceEnabled() || !currentSource) return;
    const flushHistory = () => {
      try {
        saveHistoryRecord(localStorage, latestHistoryRef.current, currentSource);
      } catch {
        // ignore quota or private-mode errors
      }
    };
    window.addEventListener("pagehide", flushHistory);
    return () => {
      window.removeEventListener("pagehide", flushHistory);
      flushHistory();
    };
  }, [currentSource]);

  useEffect(() => {
    if (typeof window === "undefined" || !projectPersistenceEnabled() || !currentSource) return;
    const timer = setTimeout(() => {
      try {
        saveHistoryRecord(localStorage, latestHistoryRef.current, currentSource);
      } catch {
        // ignore quota or private-mode errors
      }
    }, PROJECT_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [history, currentSource]);

  useEffect(() => {
    if (!projectPersistenceEnabled() || !currentSource) return;
    pendingSaveRef.current = createProjectDocument(edit, currentSource, new Date());
    const timer = setTimeout(flushProjectSave, PROJECT_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [edit, currentSource, flushProjectSave]);

  useEffect(() => {
    if (!projectPersistenceEnabled() || !currentSource) return;
    try {
      persistOverlayState(localStorage, {
        overlayPosition: edit.imageOverlay.position,
        overlaySize: edit.imageOverlay.size,
        overlayOpacity: edit.imageOverlay.opacity,
        overlayX: edit.imageOverlay.x,
        overlayY: edit.imageOverlay.y,
      });
    } catch {
      // ignore
    }
  }, [edit.imageOverlay, currentSource]);

  // A refresh or closed tab inside the debounce window must not lose the edit.
  useEffect(() => {
    window.addEventListener("pagehide", flushProjectSave);
    return () => {
      window.removeEventListener("pagehide", flushProjectSave);
      flushProjectSave();
    };
  }, [flushProjectSave]);

  /** The current project as a JSON file. Media is never included. */
  const buildProjectFile = useCallback(() => {
    const source = currentSource ?? recoveryRef.current?.source ?? null;
    const doc = createProjectDocument(edit, source, new Date());
    trackFeature("project_file", "save");
    return { fileName: projectFileName(source), contents: serializeProject(doc) };
  }, [currentSource, edit]);

  const importProjectFile = useCallback(
    (contents: string): ProjectImportResult => {
      if (isBusy) return { ok: false, error: "Wait for the export to finish before opening a project." };
      const parsed = parseProject(contents);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      const { project } = parsed;

      if (!currentSource) {
        // Nothing open yet: hold the edits until the matching video is chosen.
        resetEdit(() => project.edit);
        if (project.source) updateRecovery({ source: project.source, origin: "imported" });
        trackFeature("project_file", "open");
        return {
          ok: true,
          message: project.source
            ? `Project opened. Choose “${project.source.name}” to continue editing it.`
            : "Project opened. Choose a video to apply its edits to.",
        };
      }

      // Undoable, so opening the wrong file is one Cmd/Ctrl+Z away.
      updateEdit(() => fitEditToDuration(project.edit, currentSource.duration));
      updateRecovery(null);
      if (project.source && !matchesSource(project.source, currentSource)) {
        return {
          ok: true,
          message: `Edits applied. This project was made for “${project.source.name}”, so check the trim points.`,
        };
      }
      trackFeature("project_file", "open");
      return { ok: true, message: "Project opened and applied to this video." };
    },
    [currentSource, isBusy, resetEdit, updateEdit, updateRecovery]
  );

  /** Forgets a saved project whose video can't be found, keeping nothing. */
  const discardRecovery = useCallback(() => {
    try {
      clearProjectRecord(localStorage);
      clearHistoryRecord(localStorage);
    } catch {
      // ignore
    }
    resetEdit(() => toEditState(DEFAULT_RECIPE));
    updateRecovery(null);
  }, [resetEdit, updateRecovery]);

  useEffect(() => {
    try {
      persistSoundPreference(localStorage, soundOnCompletion);
    } catch {
      // ignore
    }
  }, [soundOnCompletion]);
  const seekTo = useCallback((time: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = time;
    }
  }, []);

  // Playback position is read from the <video> on demand instead of being
  // mirrored into React state: a `timeupdate` listener here (re-attached on
  // every render) re-rendered the whole editor 4–60 times a second during
  // playback. Components that need the playhead subscribe to the element.
  const getCurrentTime = useCallback(() => videoRef.current?.currentTime ?? 0, []);

  const toggleSound = useCallback(() => {
    setSoundOnCompletion((prev) => !prev);
  }, []);

  return {
    videoMetadata,
    file,
    backgroundImageFile,
    setBackgroundImageFile,
    duration,
    recipe,
    status,
    progress,
    exportStartedAt,
    exportNotice,
    result,
    error,
    videoRef,
    seekTo,
    updateRecipe,
    handleFileSelect,
    fileError,
    handleExport,
    cancelExport,
    reset,
    resetSettings,
    applyExportProfile,
    undo: undoEdit,
    redo: redoEdit,
    canUndo,
    canRedo,
    recovery,
    discardRecovery,
    storageStatus,
    buildProjectFile,
    importProjectFile,
    deleteSavedData,
    musicFile,
    setMusicFile,
    musicVolume,
    setMusicVolume,
    originalAudioVolume,
    setOriginalAudioVolume,
    loopMusic,
    setLoopMusic,
    replaceAudio,
    setReplaceAudio,
    overlayFile,
    setOverlayFile,
    overlayPosition,
    setOverlayPosition,
    overlaySize,
    setOverlaySize,
    overlayOpacity,
    setOverlayOpacity,
    overlayX,
    overlayY,
    setOverlayLocation,
    recommendedPreset,
    getCurrentTime,
    toggleSound,
    // Phase 1 MVP: Multi-track timeline support
    multiTrackState,
    addTrack,
    removeTrack,
    updateTrack,
    addVideoTrack,
  };
}
