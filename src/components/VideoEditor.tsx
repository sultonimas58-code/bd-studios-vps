"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useVideoEditor } from "@/hooks/useVideoEditor";
import { TextOverlay, isAudioFormat } from "@/lib/types";
import FileUpload from "./FileUpload";
import PrivacyBanner from "./PrivacyBanner";
import VideoPreview from "./VideoPreview";
import ResolutionControl from "./ResolutionControl";
import FramingControl from "./FramingControl";
import TrimControl from "./TrimControl";
import RotateControl from "./RotateControl";
import TextControls from "./TextControls";
import AudioSpeedControl from "./AudioSpeedControl";
import SoundtrackControl from "./SoundtrackControl";
import FormatSelector from "./FormatSelector";
import ExportSettings from "./ExportSettings";
import WatermarkControl from "./WatermarkControl";
import type { ExportSummary } from "./ExportOverlay";
import DownloadOnlyResult from "./DownloadOnlyResult";
import ImageOverlay from "./ImageOverlay";
import AdjustmentsControl, { hasAdjustments } from "./AdjustmentsControl";
import ExportProfiles from "./ExportProfiles";
import { useExportProfiles } from "@/hooks/useExportProfiles";
import { BUILT_IN_PROFILES, profileMatches } from "@/lib/exportProfiles";
import { resolveOutputSize } from "@/lib/ffmpegArgs";
import { trackFeature } from "@/lib/featureTelemetry";
import { installSelfTest } from "@/lib/selfTest";
import { deepEqual } from "@/lib/editHistory";
import { getPresetById } from "@/lib/presets";
import RatioControl from "./RatioControl";
import { useTimelineFrames } from "@/hooks/useTimelineFrames";
import { isNativeAndroid } from "@/lib/nativeDownloads";

import { cn, formatDuration } from "@/lib/utils";
import {
  Layers,
  Scissors,
  RotateCw,
  Volume2,
  Type,
  SlidersHorizontal,
  AlertTriangle,
  Copy,
  Check,
  Download,
  ChevronDown,
  Keyboard,
  Bookmark,
  Crop,
  Files,
  Combine,
  House,
  ArrowLeft,
  Image as ImageIcon,
  ShieldCheck,
  Stamp,
  Ratio,
  Undo2,
  Redo2,
  Play,
  Pause,
  Minimize2,
  Maximize2,
} from "lucide-react";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import HistoryControls from "./HistoryControls";
import { RecoveryNotice } from "./RecoveryNotice";
import CropControl, { aspectRatio } from "./CropControl";
import { cropPixels, isFullFrame, type CropAspectId } from "@/lib/crop";
import BatchExport from "./BatchExport";
import { useBatchExport } from "@/hooks/useBatchExport";
import JoinClips from "./JoinClips";
import { useJoinClips } from "@/hooks/useJoinClips";
import { useAppHeader } from "./AppHeader";
import SubtitleControl from "./SubtitleControl";
import EditorToolDock, { type EditorToolLabel, type PanelTarget } from "./EditorToolDock";
import EditorTimeline from "./EditorTimeline";
import { createDefaultTextOverlay } from "@/lib/text-overlay";
import { useLanguage } from "./LanguageProvider";

/**
 * Collapsible tool section. The panel animates open and closed through grid
 * rows (see `.disclosure` in globals.css), so nothing is measured in JS; once
 * closed, its content is visibility:hidden and leaves the tab order. The
 * optional summary shows the current value while collapsed, so the panel
 * doesn't have to be opened to check it.
 */
function AccordionSection({
  id,
  icon,
  title,
  summary,
  children,
  isOpen,
  onToggle,
  revealOnOpen = false,
}: {
  id: string;
  icon: React.ReactNode;
  title: string;
  summary?: React.ReactNode;
  children: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  /** Scroll the section to the top of its scroll area when opened (the output panel), so its content shows instead of opening below the fold. */
  revealOnOpen?: boolean;
}) {
  const sectionRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={sectionRef} data-editor-accordion data-open={isOpen ? "true" : "false"}>
      <h3>
        <button
          type="button"
          id={`${id}-header`}
          aria-expanded={isOpen}
          aria-controls={`${id}-panel`}
          onClick={() => {
            onToggle();
            if (!revealOnOpen || isOpen) return;
            // Once it has expanded, scroll only the panel's own scroll area
            // (never the page behind it) so the section starts at its top.
            const section = sectionRef.current;
            const area = section?.closest<HTMLElement>("[data-scroll-area]");
            if (!section || !area) return;
            const reveal = () => {
              if (area.scrollHeight <= area.clientHeight) return;
              const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
              area.scrollTo({
                top: area.scrollTop + section.getBoundingClientRect().top - area.getBoundingClientRect().top,
                behavior: reduce ? "auto" : "smooth",
              });
            };
            window.setTimeout(reveal, 320);
          }}
          className="group flex min-h-[50px] w-full items-center gap-3 px-1 py-2.5 text-left"
        >
          <span
            aria-hidden="true"
            className="text-[var(--muted)] transition-colors duration-fast group-hover:text-[var(--text)]"
          >
            {icon}
          </span>
          <span className="flex-1 text-sm font-medium text-[var(--text)]">{title}</span>
          {summary && (
            <span className="tabular truncate text-xs text-[var(--muted)]">{summary}</span>
          )}
          <ChevronDown
            size={15}
            aria-hidden="true"
            className={cn(
              "shrink-0 text-[var(--muted)] transition-transform duration-panel ease-standard group-hover:text-[var(--text)]",
              isOpen && "rotate-180"
            )}
          />
        </button>
      </h3>
      <div className="disclosure" data-open={isOpen}>
        <div
          id={`${id}-panel`}
          role="region"
          aria-labelledby={`${id}-header`}
          className="disclosure-inner"
        >
          <div className="px-1 pb-5 pt-1">{children}</div>
        </div>
      </div>
    </div>
  );
}

/** "(2)  Edit" — the reference's parenthetical marker beside a serif title. */
function SectionHead({
  id,
  marker: _marker,
  title,
  children,
  visuallyHidden,
}: {
  id: string;
  marker: string;
  title: string;
  children?: React.ReactNode;
  visuallyHidden?: boolean;
}) {
  return (
    <div className="mb-1 flex min-h-8 items-center justify-end gap-2">
      <h2 id={id} className="sr-only">
        {title}
      </h2>
      {children}
    </div>
  );
}

const SHORTCUTS: { keys: string[]; label: string; english: string }[] = [
  { keys: ["Space"], label: "Putar / jeda pratinjau", english: "Play / pause preview" },
  { keys: ["⌘/Ctrl", "Enter"], label: "Ekspor video", english: "Export video" },
  { keys: ["⌘/Ctrl", "Shift", "E"], label: "Ekspor video", english: "Export video" },
  { keys: ["Esc"], label: "Batalkan ekspor", english: "Cancel export" },
  { keys: ["⌘/Ctrl", "Z"], label: "Batalkan", english: "Undo" },
  { keys: ["⌘/Ctrl", "Shift", "Z"], label: "Ulangi (atau Ctrl Y)", english: "Redo (or Ctrl Y)" },
  { keys: ["I"], label: "Tandai awal potong di posisi playhead", english: "Set trim start at playhead" },
  { keys: ["O"], label: "Tandai akhir potong di posisi playhead", english: "Set trim end at playhead" },
  { keys: ["M"], label: "Bisukan / nyalakan audio", english: "Mute / unmute audio" },
  { keys: ["1", "–", "9"], label: "Pilih preset berdasarkan urutan", english: "Choose preset by position" },
  { keys: ["R"], label: "Atur ulang semua pengaturan", english: "Reset all settings" },
  { keys: ["⌘/Ctrl", "O"], label: "Buka video", english: "Open a video" },
  { keys: ["?"], label: "Tampilkan atau sembunyikan daftar ini", english: "Show or hide this list" },
];

/** Collapsible list of keyboard shortcuts (also toggled with "?"). */
function KeyboardShortcutsPanel({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { text } = useLanguage();
  return (
    <div className="bd-keyboard-panel border-b border-[var(--border)]">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="keyboard-shortcuts-list"
        onClick={onToggle}
        className="group flex min-h-[46px] w-full items-center gap-2 px-1 py-2 text-left text-sm text-[var(--text-secondary)] transition-colors duration-fast hover:text-[var(--text)]"
      >
        <Keyboard size={15} aria-hidden="true" className="text-[var(--muted)] group-hover:text-[var(--text)]" />
        <span className="flex-1">{text("Pintasan keyboard", "Keyboard shortcuts")}</span>
        <kbd className="kbd">?</kbd>
      </button>

      {open && (
        <ul id="keyboard-shortcuts-list" className="enter grid gap-x-8 gap-y-2 px-1 pb-4 pt-1 sm:grid-cols-2" style={{ "--enter-delay": "0ms" } as React.CSSProperties}>
          {SHORTCUTS.map(({ keys, label, english }) => (
            <li key={label + keys.join()} className="flex items-center justify-between gap-3">
              <span className="text-xs text-[var(--muted)]">{text(label, english)}</span>
              <span className="flex shrink-0 items-center gap-1">
                {keys.map((k) =>
                  k === "–" ? (
                    <span key={k} className="text-xs text-[var(--muted)]">
                      –
                    </span>
                  ) : (
                    <kbd key={k} className="kbd">
                      {k}
                    </kbd>
                  )
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function qualityLabel(crf: number, text: (id: string, english: string) => string) {
  return crf <= 21
    ? text("Tinggi", "High")
    : crf <= 25
      ? text("Seimbang", "Balanced")
      : text("Berkas kecil", "Small file");
}

export default function VideoEditor() {
  const { text } = useLanguage();
  const {
    file,
    backgroundImageFile,
    setBackgroundImageFile,
    duration,
    recipe,
    status,
    progress,
    result,
    error,
    exportStartedAt,
    updateRecipe,
    handleFileSelect,
    fileError,
    handleExport,
    cancelExport,
    resetSettings,
    applyExportProfile,
    videoRef,
    seekTo,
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
    exportNotice,
    canUndo,
    canRedo,
    undo,
    redo,
    recovery,
    discardRecovery,
    videoMetadata,
  } = useVideoEditor();

  const { setWorkspace } = useAppHeader();
  useEffect(() => {
    setWorkspace(Boolean(file), file ? () => handleFileSelect(null) : null);
    return () => setWorkspace(false, null);
  }, [file, handleFileSelect, setWorkspace]);

  const exportProfiles = useExportProfiles();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // window.__reframeSelfTest for the Datadog Synthetic check (src/lib/selfTest.ts).
  useEffect(() => installSelfTest(), []);
  const toggleShortcuts = useCallback(() => setShortcutsOpen((v) => !v), []);

  useKeyboardShortcuts({
    file,
    recipe,
    resetSettings,
    updateRecipe,
    handleExport,
    status,
    cancelExport,
    onToggleShortcutsModal: toggleShortcuts,
    getCurrentTime,
    duration,
    undo,
    redo,
  });

  const [shareCopied, setShareCopied] = useState(false);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [cropAspect, setCropAspect] = useState<CropAspectId>("free");
  const [openSections, setOpenSections] = useState({
    profile: false,
    resize: false,
    trim: false,
    crop: false,
    rotation: false,
    adjust: false,
    animation: false,
    text: false,
    audio: false,
    playback: false,
    overlay: false,
    mirror: false,
    background: false,
    subtitle: false,
    join: false,
    batch: false,
    export: false,
    watermark: false,
  });
  const [activeTool, setActiveTool] = useState<EditorToolLabel | null>(null);
  const [previewTime, setPreviewTime] = useState(0);
  // The editor, the export options and the render progress are three screens
  // of their own so the editing screen stays a single, scroll-free view.
  const [screen, setScreen] = useState<"edit" | "export" | "render">("edit");
  const [playing, setPlaying] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  // Keep the screen awake on the render page; Android suspends a dimmed WebView.
  const rendering = screen === "render" && (status === "exporting" || status === "loading-engine");
  useEffect(() => {
    if (!rendering) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const request = async () => {
      try {
        if (!("wakeLock" in navigator)) return;
        const lock = await navigator.wakeLock.request("screen");
        if (cancelled) {
          void lock.release();
          return;
        }
        sentinel = lock;
      } catch {
        // Not critical: the export still runs, the screen just may sleep.
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible" && !sentinel) void request();
    };
    void request();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      sentinel?.release().catch(() => {});
    };
  }, [rendering]);
  // The preview reports time on every frame; syncing that into React state
  // re-rendered the whole editor dozens of times a second. The playhead only
  // needs a few updates per second to look smooth.
  const lastTimeSyncRef = useRef(0);
  const handlePreviewTime = useCallback((time: number) => {
    const now = performance.now();
    if (now - lastTimeSyncRef.current >= 100) {
      lastTimeSyncRef.current = now;
      setPreviewTime(time);
    }
  }, []);
  // Overlay settings are part of the undoable edit and the saved project
  // (useVideoEditor), so they aren't persisted separately here.

  const toggleSection = (key: keyof typeof openSections) =>
    setOpenSections((prev) => {
      const nextOpen = !prev[key];
      return Object.fromEntries(Object.keys(prev).map((item) => [item, nextOpen && item === key])) as typeof prev;
    });
  const openToolPanel = (target: PanelTarget, label: EditorToolLabel) => {
    if (!file) return;
    const nextTool = activeTool === label ? null : label;
    const sectionForTool: Record<EditorToolLabel, keyof typeof openSections> = {
      Trim: "trim",
      Musik: "audio",
      Filter: "adjust",
      Animasi: "animation",
      Teks: "text",
      Watermark: "watermark",
      Overlay: "overlay",
      Kecepatan: "audio",
      Subtitle: "subtitle",
      Rasio: "resize",
      "Latar belakang": "background",
      Volume: "audio",
      Playback: "playback",
      Mirror: "mirror",
      Potong: "crop",
    };
    const section = sectionForTool[label] ?? target;
    setActiveTool(nextTool);
    setOpenSections((prev) => Object.fromEntries(
      Object.keys(prev).map((key) => [key, nextTool !== null && key === section])
    ) as typeof prev);
    if (nextTool === null) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(() => {
      document.getElementById(`${section}-header`)?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "center",
      });
    }, 40);
  };
  const downloadRef = useRef<HTMLDivElement>(null);
  const backgroundFileInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (backgroundFileInputRef.current) backgroundFileInputRef.current.value = "";
  }, [file]);

  /**
   * Updates a text overlay property and syncs with recipe.
   */
  const handleUpdateTextOverlay = (id: string, updates: Partial<TextOverlay>) => {
    const updatedOverlays = (recipe.textOverlays || []).map((overlay) =>
      overlay.id === id ? { ...overlay, ...updates } : overlay
    );
    updateRecipe({ textOverlays: updatedOverlays });
  };

  const handleCopyLink = () => {
    if (typeof window === "undefined") return;
    const encoded = encodeURIComponent(JSON.stringify(recipe));
    const url = new URL(window.location.href);
    url.searchParams.set("settings", encoded);
    history.replaceState(null, "", url.toString());
    navigator.clipboard.writeText(url.toString()).then(() => {
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    });
  };

  useEffect(() => {
    if (status === "done" && downloadRef.current) {
      const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      downloadRef.current.scrollIntoView({
        behavior: prefersReducedMotion ? "instant" : "smooth",
        block: "center",
      });
    }
  }, [status]);

  const isProcessing = status === "loading-engine" || status === "exporting";
  const [isMac, setIsMac] = useState(false);

  useEffect(() => {
    // Genuinely needs an effect: navigator is a browser-only API, unavailable
    // during SSR/render, so it can't be computed as derived state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsMac(typeof navigator !== "undefined" && /Mac/i.test(navigator.platform));
  }, []);

  const batch = useBatchExport();
  const join = useJoinClips(file, videoMetadata, handleFileSelect);
  const multiClip = join.clips.length > 1;
  const clipStarts = useMemo(() => {
    const starts: number[] = [];
    join.clips.reduce((acc, clip) => {
      starts.push(acc);
      return acc + (clip.duration || 0);
    }, 0);
    return starts;
  }, [join.clips]);
  const totalDuration = join.clips.length > 0
    ? clipStarts[join.clips.length - 1]! + (join.clips[join.clips.length - 1]!.duration || 0)
    : duration;
  const [seekRequest, setSeekRequest] = useState<{ index: number; time: number; nonce: number } | null>(null);
  const seekGlobal = useCallback(
    (time: number) => {
      if (join.clips.length > 1) {
        let index = 0;
        for (let i = 0; i < clipStarts.length; i += 1) if (time >= clipStarts[i]!) index = i;
        setSeekRequest({ index, time: Math.max(0, time - clipStarts[index]!), nonce: Date.now() });
      } else {
        const video = videoRef.current;
        if (video) video.currentTime = time;
      }
      setPreviewTime(time);
    },
    [clipStarts, join.clips.length, videoRef]
  );

  // Exporting with several clips: stitch them first (stream copy when the
  // clips match), then run the normal export once the joined file is ready.
  const pendingExportRef = useRef(false);
  const [preparingExport, setPreparingExport] = useState(false);
  useEffect(() => {
    if (!pendingExportRef.current) return;
    if (join.clips.length > 1 || !file || !(duration > 0)) return;
    pendingExportRef.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreparingExport(false);
    void handleExport();
  }, [duration, file, handleExport, join.clips.length]);
  const handleExportClick = useCallback(() => {
    if (join.clips.length > 1) {
      pendingExportRef.current = true;
      setPreparingExport(true);
      void join.start();
      return;
    }
    void handleExport();
  }, [handleExport, join]);
  // The APK skips the filmstrip until Trim is opened: loading FFmpeg and
  // extracting frames right after a video is picked made scrolling stutter
  // on phones. The web keeps the eager strip.
  const timelineFramesEnabled = !isNativeAndroid() || openSections.trim;
  const timelineFrames = useTimelineFrames(file, duration, isProcessing || batch.running || join.running, timelineFramesEnabled);

  const outputRatio = useMemo(() => {
    const { width, height } = resolveOutputSize({
      preset: recipe.preset,
      customWidth: recipe.customWidth,
      customHeight: recipe.customHeight,
    });
    return width / height;
  }, [recipe.preset, recipe.customWidth, recipe.customHeight]);

  const cropSummary = useMemo(() => {
    if (!recipe.crop || !videoMetadata) return text("Kustom", "Custom");
    const { width, height } = cropPixels(recipe.crop, videoMetadata.width, videoMetadata.height);
    return `${width} × ${height}`;
  }, [recipe.crop, videoMetadata, text]);

  const output = useMemo(() => {
    const preset = getPresetById(recipe.preset);
    // The size FFmpeg actually encodes (even-rounded), not the raw input.
    const { width, height } = resolveOutputSize({
      preset: recipe.preset,
      customWidth: recipe.customWidth,
      customHeight: recipe.customHeight,
    });
    const audioOnly = isAudioFormat(recipe.format);
    const summary: ExportSummary = {
      format: recipe.format.toUpperCase(),
      resolution: audioOnly ? text("Hanya suara", "Sound only") : `${width} × ${height}`,
      quality: audioOnly
        ? recipe.format === "mp3"
          ? "192 kb/s"
          : text("Tidak terkompresi", "Uncompressed")
        : `${qualityLabel(recipe.quality, text)} (CRF ${recipe.quality})`,
    };
    return {
      summary,
      presetLabel: recipe.preset === "custom" ? text("Kustom", "Custom") : (preset?.label ?? text("Kustom", "Custom")),
      framing: recipe.framing === "fit" ? text("Pas", "Fit") : text("Isi", "Fill"),
    };
  }, [
    recipe.preset,
    recipe.customWidth,
    recipe.customHeight,
    recipe.format,
    recipe.quality,
    recipe.framing,
    text,
  ]);


  const isTrimmed = recipe.trimStart > 0 || recipe.trimEnd !== null;
  const textCount = recipe.textOverlays?.length ?? 0;
  // A batch uses the same engine, so the editor's own export waits for it.
  const exportDisabled = !file || isProcessing || batch.running || join.running;
  const exportShortcut = isMac ? "⌘ Enter" : "Ctrl Enter";

  // ── Export screen: its own page, so the editor stays light ────────────────
  if (screen === "export") {
    return (
      <div className="bd-export-page mx-auto w-full max-w-2xl px-4 py-5 sm:px-6">
        <header className="mb-5 flex items-center gap-3">
          <button type="button" onClick={() => setScreen("edit")} className="btn btn-ghost btn-sm" aria-label={text("Kembali ke editor", "Back to the editor")}>
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <h1 className="text-lg font-semibold">{text("Ekspor", "Export")}</h1>
        </header>
        <div className="panel space-y-5 p-5 sm:p-6">
          <p className="text-sm leading-6 text-[var(--muted)]">
            {text("Rasio video sudah dipilih di editor. Di sini cukup pilih resolusi, lalu tekan Ekspor.", "The video ratio was chosen in the editor. Here you only pick the resolution, then press Export.")}
          </p>
          {!isAudioFormat(recipe.format) && <ResolutionControl recipe={recipe} onChange={updateRecipe} />}
          <FormatSelector recipe={recipe} onChange={updateRecipe} />
          <ExportSettings recipe={recipe} duration={duration} onChange={updateRecipe} />
          <dl className="grid grid-cols-3 divide-x divide-[var(--border)] border-y border-[var(--border)] py-3 text-xs">
            <div className="pr-3">
              <dt className="text-[var(--muted)]">{text("Format", "Format")}</dt>
              <dd className="mt-0.5 font-medium">{output.summary.format}</dd>
            </div>
            <div className="px-3">
              <dt className="text-[var(--muted)]">{text("Ukuran", "Size")}</dt>
              <dd className="tabular mt-0.5 font-medium">{output.summary.resolution}</dd>
            </div>
            <div className="pl-3">
              <dt className="text-[var(--muted)]">{text("Kualitas", "Quality")}</dt>
              <dd className="mt-0.5 font-medium">{isAudioFormat(recipe.format) ? output.summary.quality : qualityLabel(recipe.quality, text)}</dd>
            </div>
          </dl>
          <button
            type="button"
            onClick={() => {
              setScreen("render");
              handleExportClick();
            }}
            disabled={exportDisabled}
            className="btn btn-primary btn-lg w-full"
          >
            <Download size={17} aria-hidden="true" />
            {text("Ekspor video", "Export video")}
          </button>
        </div>
      </div>
    );
  }

  // ── Render screen: progress, then the finished file ──────────────────────
  if (screen === "render") {
    const processing = status === "loading-engine" || status === "exporting";
    return (
      <div className="bd-render-page mx-auto w-full max-w-2xl px-4 py-5 sm:px-6">
        <header className="mb-5 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setScreen(processing ? "render" : "edit")}
            disabled={processing}
            className="btn btn-ghost btn-sm"
            aria-label={text("Kembali ke editor", "Back to the editor")}
            title={processing ? text("Tunggu sampai render selesai", "Wait for the render to finish") : text("Kembali ke editor", "Back to the editor")}
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <h1 className="text-lg font-semibold">{text("Render", "Render")}</h1>
        </header>

        {processing && (
          <div className="panel space-y-5 p-6">
            <h2 className="serif text-3xl leading-tight">
              {status === "loading-engine" ? text("Memulai mesin video", "Starting the video engine") : text("Merender video", "Rendering video")}
            </h2>
            <p className="text-sm leading-6 text-[var(--muted)]">
              {text("Video diproses di perangkat ini. Layar dijaga tetap menyala; Anda boleh menunggu di halaman ini.", "Your video is processed on this device. The screen is kept awake; you can stay on this page.")}
            </p>
            {status === "exporting" ? (
              <>
                <p className="display text-6xl tabular" data-testid="render-percent">{Math.round(progress)}<span className="marker ml-1 text-3xl text-[var(--text-secondary)]">%</span></p>
                <div className="progress-track" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                  <div className="progress-fill" style={{ transform: `scaleX(${progress / 100})` }} />
                </div>
              </>
            ) : (
              <div className="progress-track progress-indeterminate" aria-hidden="true" />
            )}
            {exportNotice && (
              <p role="status" className="text-sm leading-6 text-[var(--muted)]" data-testid="export-notice">
                {exportNotice}
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                cancelExport();
                setScreen("edit");
              }}
              className="btn btn-secondary"
            >
              {text("Batalkan render", "Cancel export")}
            </button>
          </div>
        )}

        {!processing && status === "done" && result && (
          <DownloadOnlyResult
            result={result}
            soundOnCompletion={recipe.soundOnCompletion}
            onDownloaded={() => setScreen("edit")}
          />
        )}

        {!processing && status === "error" && !error && exportNotice && (
          <div className="panel space-y-4 p-6" role="status">
            <div className="progress-track progress-indeterminate" aria-hidden="true" />
            <p className="text-sm leading-6 text-[var(--muted)]">{exportNotice}</p>
          </div>
        )}

        {!processing && status === "error" && (error || !exportNotice) && (
          <div className="panel space-y-4 p-6">
            <div role="alert" className="callout callout-error">
              <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--error)]" />
              <p className="min-w-0 flex-1 text-sm">{error ?? text("Ekspor tidak selesai.", "Export didn't finish.")}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setScreen("export")} className="btn btn-secondary">
                {text("Kembali ke pengaturan", "Back to settings")}
              </button>
              <button type="button" onClick={handleExportClick} className="btn btn-primary">
                {text("Coba lagi", "Try again")}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bd-editor-screen relative flex flex-col">


      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {status === "exporting" && progress % 10 === 0 && text(`Mengekspor video: ${progress}%`, `Exporting video: ${progress}%`)}
        {status === "done" && text("Ekspor selesai. Video siap diunduh.", "Export complete. Video ready to download.")}
        {status === "error" && text(`Ekspor gagal: ${error}`, `Export failed: ${error}`)}
      </div>

      <div
        data-mobile-home={!file ? "true" : "false"}
        className={cn(
          "mx-auto w-full max-w-[1080px] flex-1 px-4 py-4 sm:px-6 lg:px-8 lg:py-6"
        )}
      >
        <header className="mb-4 flex items-center gap-2">
          <Link href="/" className="btn btn-ghost btn-sm" aria-label={text("Kembali ke Beranda", "Back to Home")} title={text("Kembali", "Back")}>
            <ArrowLeft size={18} aria-hidden="true" />
          </Link>
          <h1 className="text-base font-semibold sm:text-lg">{text("Ruang Editor", "Editor Workspace")}</h1>
          <button
            type="button"
            onClick={() => setScreen("export")}
            disabled={!file}
            className="btn btn-primary btn-sm ml-auto"
            title={!file ? text("Buka video untuk mengaktifkan ekspor", "Open a video to enable export") : text("Buka halaman ekspor", "Open the export page")}
          >
            <Download size={16} aria-hidden="true" />
            {text("Ekspor", "Export")}
          </button>
        </header>

        <div className="grid grid-cols-1 gap-5 lg:items-start lg:gap-5">
          {/* ── Workspace: preview first, then the tools that change it ── */}
          <div className="min-w-0 space-y-5">
            {!file && recovery && <RecoveryNotice recovery={recovery} onDiscard={discardRecovery} />}
            {!file && <PrivacyBanner />}

            {/* No entrance on this section: it holds the primary action (and
                the page's largest paint), so it is shown from the first frame. */}
            <section aria-labelledby="video-heading" className="space-y-4">
              <SectionHead id="video-heading" marker="1" title={text("Sumber", "Source")} visuallyHidden={!file} />
              <FileUpload
                onFileSelect={handleFileSelect}
                currentFile={file}
                fileError={fileError}
                duration={duration}
              />

              {file && (
                <>
                  <div className="bd-stage">
                    <VideoPreview
                      fillHeight
                      file={file}
                      recipe={recipe}
                      backgroundImageFile={backgroundImageFile}
                      videoRef={videoRef}
                      selectedTextId={selectedTextId}
                      onSelectText={setSelectedTextId}
                      onUpdateText={handleUpdateTextOverlay}
                      imageOverlay={overlayFile ? { file: overlayFile, position: overlayPosition, size: overlaySize, opacity: overlayOpacity, x: overlayX, y: overlayY } : null}
                      onImageOverlayPositionChange={setOverlayLocation}
                      onTimeUpdate={handlePreviewTime}
                      playlist={multiClip ? join.clips.map((clip) => clip.file) : null}
                      clipStarts={clipStarts}
                      seekRequest={seekRequest}
                      fullscreen={fullscreen}
                      onFullscreenChange={setFullscreen}
                      onPlayingChange={setPlaying}
                      onCropChange={(crop) => updateRecipe({ crop })}
                      cropEditor={
                        openSections.crop
                          ? { ratio: aspectRatio(cropAspect, outputRatio), onChange: (crop) => updateRecipe({ crop }) }
                          : null
                      }
                    />
                  </div>

                  <div className="bd-preview-controls lg:hidden">
                    <button type="button" className="bd-ctrl" onClick={undo} disabled={!canUndo} aria-label={text("Urungkan", "Undo")}>
                      <Undo2 size={20} aria-hidden="true" />
                    </button>
                    <button type="button" className="bd-ctrl" onClick={redo} disabled={!canRedo} aria-label={text("Ulangi", "Redo")}>
                      <Redo2 size={20} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="bd-ctrl bd-ctrl-play"
                      onClick={() => {
                        const video = videoRef.current;
                        if (!video) return;
                        if (video.paused) void video.play().catch(() => {});
                        else video.pause();
                      }}
                      aria-label={playing ? text("Jeda", "Pause") : text("Putar", "Play")}
                    >
                      {playing ? <Pause size={24} aria-hidden="true" /> : <Play size={24} aria-hidden="true" />}
                    </button>
                    <button
                      type="button"
                      className="bd-ctrl"
                      onClick={() => setFullscreen((open) => !open)}
                      aria-label={fullscreen ? text("Keluar layar penuh", "Exit fullscreen") : text("Layar penuh", "Fullscreen")}
                    >
                      {fullscreen ? <Minimize2 size={20} aria-hidden="true" /> : <Maximize2 size={20} aria-hidden="true" />}
                    </button>
                  </div>


                </>
              )}
            </section>

            {preparingExport && (
              <p role="status" className="callout text-xs">
                {text(
                  `Menyiapkan ${join.clips.length} klip untuk diekspor… ${join.running ? `${join.progress}%` : ""}`,
                  `Preparing ${join.clips.length} clips for export… ${join.running ? `${join.progress}%` : ""}`
                )}
              </p>
            )}

            {file && file.size > 100 * 1024 * 1024 && (
              <p role="status" className="callout callout-warning text-xs">
                <AlertTriangle size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--warning)]" />
                {text(
                  "Berkas besar: ekspor bisa memakan beberapa menit. Biarkan tab ini tetap di depan.",
                  "Large file: export can take several minutes. Keep this tab in the foreground."
                )}
              </p>
            )}

            {status === "error" && error && (
              <div role="alert" className="callout callout-error">
                <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--error)]" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {error.includes("Validation Failed") ? text("Berkas ini tidak dapat dibuka", "This file can't be opened") : text("Ekspor tidak selesai", "Export didn't finish")}
                  </p>
                  <p className="mt-0.5 text-[var(--text-secondary)]">{error}</p>
                  {!error.includes("Validation Failed") && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" onClick={handleExportClick} className="btn btn-primary btn-sm">
                        {text("Coba ekspor lagi", "Retry export")}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {status === "done" && result && (
              // Not a live region: the editor's polite region above already
              // announces completion, and a status role here would read the
              // whole panel (file name field included) a second time.
              <div className="animate-fade-in" ref={downloadRef}>
                <DownloadOnlyResult
                  result={result}
                  soundOnCompletion={recipe.soundOnCompletion}
                />
              </div>
            )}

            {file && <EditorToolDock enabled activeLabel={activeTool} onSelectAction={openToolPanel} />}
            {!file && <EditorToolDock enabled={false} activeLabel={null} onSelectAction={openToolPanel} />}

            {file && (
            <EditorTimeline
              file={file}
              duration={duration}
              currentTime={previewTime}
              trimStart={recipe.trimStart}
              trimEnd={recipe.trimEnd}
              enabled={timelineFramesEnabled}
              totalDuration={totalDuration}
              clipStarts={clipStarts}
              onSeek={seekGlobal}
              onTrimChange={(start, end) => updateRecipe({ trimStart: start, trimEnd: end })}
              texts={recipe.textOverlays ?? []}
              selectedTextId={selectedTextId}
              onSelectText={setSelectedTextId}
              onUpdateText={handleUpdateTextOverlay}
              onAddText={(requestedTrack) => {
                const start = Math.min(previewTime, Math.max(totalDuration - 0.2, 0));
                const existing = recipe.textOverlays ?? [];
                const busy = new Set(
                  existing
                    .filter((item) => (item.start ?? 0) <= start && (item.end ?? totalDuration) > start)
                    .map((item) => item.track ?? 0)
                );
                const freeTrack = [0, 1, 2].find((track) => !busy.has(track)) ?? 0;
                const track = typeof requestedTrack === "number" ? requestedTrack : freeTrack;
                const overlay = {
                  ...createDefaultTextOverlay(),
                  text: text("Teks baru", "New text"),
                  start,
                  end: Math.min(start + 3, totalDuration || start + 3),
                  track,
                };
                updateRecipe({ textOverlays: [...existing, overlay] });
                setSelectedTextId(overlay.id);
                openToolPanel("text", "Teks");
              }}
              hasImageOverlay={!!overlayFile}
              onOpenOverlay={() => openToolPanel("overlay", "Overlay")}
              hasMusic={!!musicFile}
              musicName={musicFile?.name}
              onOpenAudio={() => openToolPanel("audio", "Musik")}
              clips={join.clips.map((clip) => ({
                id: clip.id,
                name: clip.file.name,
                duration: clip.duration,
                status: clip.status,
              }))}
              onAddClips={join.add}
              onMoveClip={join.move}
              onRemoveClip={join.remove}
              keepAudio={recipe.keepAudio}
              onToggleAudio={() => updateRecipe({ keepAudio: !recipe.keepAudio })}
            />
            )}

            {file && (
              <section
                data-editor-single-panel
                data-open={activeTool !== null ? "true" : "false"}
                aria-labelledby="edit-heading"
                inert={isProcessing}
                className={cn(
                  "bd-tools-panel enter transition-opacity duration-base",
                  isProcessing && "opacity-60"
                )}
                style={{ "--enter-delay": "120ms" } as React.CSSProperties}
              >
                <div className="bd-sheet-handle lg:hidden">
                  <span aria-hidden="true" />
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveTool(null)}>
                    {text("Tutup", "Close")}
                  </button>
                </div>
                <SectionHead id="edit-heading" marker="2" title={text("Menu edit", "Edit menu")}>
                  <HistoryControls canUndo={canUndo} canRedo={canRedo} onUndo={undo} onRedo={redo} />
                </SectionHead>
                <div className="divide-y divide-[var(--border)] border-b border-[var(--border)]">
                <AccordionSection
                  id="resize"
                  icon={<Ratio size={15} />}
                  title={text("Rasio", "Ratio")}
                  summary={output.presetLabel}
                  isOpen={openSections.resize}
                  onToggle={() => toggleSection("resize")}
                >
                  <div className="space-y-3">
                    <RatioControl recipe={recipe} onChange={updateRecipe} />
                    <FramingControl recipe={recipe} onChange={updateRecipe} />
                  </div>
                </AccordionSection>
                <AccordionSection
                  id="join"
                  icon={<Combine size={15} />}
                  title={text("Gabung video", "Join videos")}
                  summary={
                    join.running ? text("Menggabungkan…", "Joining…") : join.clips.length > 1 ? `${join.clips.length} ${text("klip", "clips")}` : text("Satu klip", "One clip")
                  }
                  isOpen={openSections.join}
                  onToggle={() => toggleSection("join")}
                >
                  <JoinClips join={join} engineBusy={isProcessing || batch.running} />
                </AccordionSection>

                <AccordionSection
                  id="trim"
                  icon={<Scissors size={15} />}
                  title={text("Potong", "Trim")}
                  summary={
                    isTrimmed
                      ? `${formatDuration(recipe.trimStart)} – ${formatDuration(recipe.trimEnd ?? duration)}`
                      : text("Durasi penuh", "Full length")
                  }
                  isOpen={openSections.trim}
                  onToggle={() => toggleSection("trim")}
                >
                  <TrimControl
                    recipe={recipe}
                    onChange={updateRecipe}
                    duration={duration}
                    file={file}
                    frames={timelineFrames}
                    onSeek={seekTo}
                  />
                </AccordionSection>

                <AccordionSection
                  id="crop"
                  icon={<Crop size={15} />}
                  title={text("Crop / pangkas", "Crop")}
                  summary={isFullFrame(recipe.crop) ? text("Tidak ada", "None") : cropSummary}
                  isOpen={openSections.crop}
                  onToggle={() => toggleSection("crop")}
                >
                  <CropControl
                    crop={recipe.crop}
                    aspect={cropAspect}
                    outputRatio={outputRatio}
                    source={videoMetadata}
                    onAspectChange={setCropAspect}
                    onChange={(crop) => updateRecipe({ crop })}
                    onConfirm={() => {
                      setOpenSections((open) => Object.fromEntries(Object.keys(open).map((key) => [key, false])) as typeof open);
                      setActiveTool(null);
                    }}
                  />
                </AccordionSection>

                <AccordionSection
                  id="rotation"
                  icon={<RotateCw size={15} />}
                  title={text("Rotasi", "Rotate")}
                  summary={`${recipe.rotate}°`}
                  isOpen={openSections.rotation}
                  onToggle={() => toggleSection("rotation")}
                >
                  <RotateControl recipe={recipe} onChange={updateRecipe} />
                </AccordionSection>

                <AccordionSection
                  id="mirror"
                  icon={<RotateCw size={15} />}
                  title={text("Mirror", "Mirror")}
                  summary={recipe.mirror ? text("Aktif", "On") : text("Mati", "Off")}
                  isOpen={openSections.mirror}
                  onToggle={() => toggleSection("mirror")}
                >
                  <label className="flex cursor-pointer items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={recipe.mirror}
                      onChange={(event) => updateRecipe({ mirror: event.target.checked })}
                    />
                    <span>{text("Balik klip secara horizontal", "Flip the clip horizontally")}</span>
                  </label>
                  <p className="mt-2 text-xs text-[var(--muted)]">{text("Berlaku pada video utama di preview dan hasil ekspor.", "Applies to the main video in the preview and the export.")}</p>
                </AccordionSection>

                <AccordionSection
                  id="adjust"
                  icon={<SlidersHorizontal size={15} />}
                  title={text("Atur warna", "Adjust color")}
                  summary={hasAdjustments(recipe) ? text("Diubah", "Modified") : text("Tidak ada", "None")}
                  isOpen={openSections.adjust}
                  onToggle={() => toggleSection("adjust")}
                >
                  <AdjustmentsControl recipe={recipe} onChange={updateRecipe} file={file} />
                </AccordionSection>

                <AccordionSection
                  id="animation"
                  icon={<SlidersHorizontal size={15} />}
                  title={text("Animasi klip", "Clip animation")}
                  summary={recipe.animation === "none" ? text("Tidak ada", "None") : recipe.animation}
                  isOpen={openSections.animation}
                  onToggle={() => toggleSection("animation")}
                >
                  <label className="grid gap-2 text-sm">
                    <span>{text("Pilih animasi untuk video utama", "Choose an animation for the main video")}</span>
                    <select
                      className="select w-full"
                      value={recipe.animation}
                      onChange={(event) => updateRecipe({ animation: event.target.value as typeof recipe.animation })}
                    >
                      <option value="none">{text("Tidak ada", "None")}</option>
                      <option value="fade-in">{text("Fade in", "Fade in")}</option>
                      <option value="fade-out">{text("Fade out", "Fade out")}</option>
                      <option value="zoom-in">{text("Zoom in", "Zoom in")}</option>
                      <option value="zoom-out">{text("Zoom out", "Zoom out")}</option>
                      <option value="swirl">{text("Swirl", "Swirl")}</option>
                      <option value="slide-right">{text("Geser masuk", "Slide in")}</option>
                    </select>
                  </label>
                  <p className="mt-2 text-xs text-[var(--muted)]">{text("Semua animasi klip (fade, zoom, swirl, geser) ditampilkan di preview dan ikut diekspor. Animasi diterapkan ke klip video utama.", "Every clip animation (fade, zoom, swirl, slide) plays in the preview and is exported. Animations apply to the main video clip.")}</p>
                </AccordionSection>

                <AccordionSection
                  id="background"
                  icon={<ImageIcon size={15} />}
                  title={text("Latar belakang", "Background")}
                  summary={backgroundImageFile?.name ?? recipe.backgroundColor.toUpperCase()}
                  isOpen={openSections.background}
                  onToggle={() => toggleSection("background")}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-3 text-sm">
                      <span>{text("Warna latar", "Background color")}</span>
                      <input
                        type="color"
                        value={recipe.backgroundColor}
                        aria-label={text("Warna latar belakang", "Background color")}
                        onChange={(event) => updateRecipe({ backgroundColor: event.target.value })}
                        className="h-9 w-12 cursor-pointer rounded border border-[var(--border)] bg-transparent p-1"
                      />
                      <span className="font-mono text-xs text-[var(--muted)]">{recipe.backgroundColor.toUpperCase()}</span>
                    </label>
                    <input
                      ref={backgroundFileInputRef}
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      aria-label={text("Pilih gambar latar lokal", "Choose a local background image")}
                      onChange={(event) => setBackgroundImageFile(event.target.files?.[0] ?? null)}
                    />
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => backgroundFileInputRef.current?.click()}>
                      {text("Pilih gambar lokal", "Choose local image")}
                    </button>
                    {backgroundImageFile && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setBackgroundImageFile(null);
                          if (backgroundFileInputRef.current) backgroundFileInputRef.current.value = "";
                        }}
                      >
                        {text("Hapus gambar", "Remove image")}
                      </button>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-[var(--muted)]">{text("Gambar tetap di perangkat ini dan digunakan sebagai latar pada preview serta ekspor.", "The image stays on this device and is used as the background in the preview and the export.")}</p>
                </AccordionSection>

                <AccordionSection
                  id="text"
                  icon={<Type size={15} />}
                  title={text("Teks", "Text")}
                  summary={textCount > 0 ? `${textCount} ${textCount === 1 ? text("lapisan", "layer") : text("lapisan", "layers")}` : text("Tidak ada", "None")}
                  isOpen={openSections.text}
                  onToggle={() => toggleSection("text")}
                >
                  <TextControls
                    recipe={recipe}
                    onChange={updateRecipe}
                    selectedTextId={selectedTextId}
                    onSelectText={setSelectedTextId}
                    duration={duration}
                    videoRef={videoRef}
                    outputHeight={resolveOutputSize(recipe).height}
                  />
                </AccordionSection>

                <AccordionSection
                  id="watermark"
                  icon={<Stamp size={15} />}
                  title={text("Watermark", "Watermark")}
                  summary={
                    (recipe.watermarkText ?? "").trim()
                      ? text("Aktif", "On")
                      : text("Tanpa watermark", "No watermark")
                  }
                  isOpen={openSections.watermark}
                  onToggle={() => toggleSection("watermark")}
                >
                  <WatermarkControl recipe={recipe} onChange={updateRecipe} />
                </AccordionSection>

                <AccordionSection
                  id="audio"
                  icon={<Volume2 size={15} />}
                  title={text("Audio & kecepatan", "Audio & speed")}
                  summary={`${recipe.speed}× · ${recipe.keepAudio ? (musicFile ? (replaceAudio ? text("Soundtrack", "Soundtrack") : text("Audio + trek", "Audio + track")) : text("Audio aktif", "Audio on")) : text("Dibisukan", "Muted")}`}
                  isOpen={openSections.audio}
                  onToggle={() => toggleSection("audio")}
                >
                  <AudioSpeedControl recipe={recipe} onChange={updateRecipe} />
                  <div className="mt-4">
                    <SoundtrackControl
                      file={musicFile}
                      onFileChange={setMusicFile}
                      replace={replaceAudio}
                      onReplaceChange={setReplaceAudio}
                      trackVolume={musicVolume}
                      onTrackVolumeChange={setMusicVolume}
                      videoVolume={originalAudioVolume}
                      onVideoVolumeChange={setOriginalAudioVolume}
                      loop={loopMusic}
                      onLoopChange={setLoopMusic}
                      muted={!recipe.keepAudio}
                    />
                  </div>
                </AccordionSection>

                <AccordionSection
                  id="playback"
                  icon={<RotateCw size={15} />}
                  title={text("Playback", "Playback")}
                  summary={recipe.reverse ? text("Mundur", "Reverse") : text("Maju", "Forward")}
                  isOpen={openSections.playback}
                  onToggle={() => toggleSection("playback")}
                >
                  <label className="flex cursor-pointer items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={recipe.reverse}
                      onChange={(event) => updateRecipe({ reverse: event.target.checked })}
                    />
                    <span>{text("Putar klip secara terbalik", "Play the clip in reverse")}</span>
                  </label>
                  <p className="mt-2 text-xs text-[var(--muted)]">{text("Saat aktif, preview memakai tombol putar/jeda dan slider waktu khusus agar bisa dipause dan dicari mundur.", "When on, the preview uses dedicated play/pause buttons and a time slider so it can be paused and scrubbed backwards.")}</p>
                </AccordionSection>

                <AccordionSection
                  id="overlay"
                  icon={<Layers size={15} />}
                  title={text("Overlay gambar", "Image overlay")}
                  summary={overlayFile ? text("1 gambar", "1 image") : text("Tidak ada", "None")}
                  isOpen={openSections.overlay}
                  onToggle={() => toggleSection("overlay")}
                >
                  <ImageOverlay
                    overlayFile={overlayFile}
                    setOverlayFile={setOverlayFile}
                    setOverlayPosition={setOverlayPosition}
                    overlaySize={overlaySize}
                    setOverlaySize={setOverlaySize}
                    overlayOpacity={overlayOpacity}
                    setOverlayOpacity={setOverlayOpacity}
                    overlayX={overlayX}
                    overlayY={overlayY}
                  />
                </AccordionSection>

                <AccordionSection
                  id="subtitle"
                  icon={<Type size={15} />}
                  title={text("Subtitle", "Subtitles")}
                  summary={`${recipe.textOverlays.filter((layer) => layer.start !== undefined && layer.end !== undefined).length} ${text("cue", "cue")}`}
                  isOpen={openSections.subtitle}
                  onToggle={() => toggleSection("subtitle")}
                >
                  <SubtitleControl
                    recipe={recipe}
                    onChange={updateRecipe}
                    outputHeight={resolveOutputSize(recipe).height}
                  />
                </AccordionSection>

                <AccordionSection
                  id="batch"
                  icon={<Files size={15} />}
                  title={text("Ekspor massal", "Batch export")}
                  summary={
                    batch.running
                      ? text("Mengekspor…", "Exporting…")
                      : batch.items.length > 0
                        ? `${batch.items.length} ${batch.items.length === 1 ? text("video", "video") : text("video", "videos")}`
                        : text("Video lain", "Other videos")
                  }
                  isOpen={openSections.batch}
                  onToggle={() => toggleSection("batch")}
                >
                  <BatchExport
                    batch={batch}
                    editorBusy={isProcessing || join.running}
                    getSettings={() => ({
                      recipe,
                      music: { file: musicFile, musicVolume, originalAudioVolume, loopMusic, replaceAudio },
                      overlay: { file: overlayFile, position: overlayPosition, size: overlaySize, opacity: overlayOpacity, x: overlayX, y: overlayY },
                    })}
                  />
                </AccordionSection>
                </div>
              </section>
            )}

            <KeyboardShortcutsPanel open={shortcutsOpen} onToggle={toggleShortcuts} />
          </div>

          {/* ── Output: what gets produced, and the action that produces it ── */}
          {/* On desktop the panel is capped at the viewport height: settings
              scroll inside it and the summary + Export button stay pinned, so
              the primary action is always visible. */}

        </div>
      </div>

    </div>
  );
}
