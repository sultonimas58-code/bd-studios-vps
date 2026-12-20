"use client";

import { useState, useEffect } from "react";
import { ExportResult, isAudioFormat } from "@/lib/types";
import { formatBytes } from "@/lib/utils";
import { Download, RotateCcw, Share2, AlertCircle, Volume2, VolumeX, Check, ArrowUp } from "lucide-react";
import { NativeShareButton } from "./NativeShareButton";
import { cn } from "@/lib/utils";
import { isNativeAndroid, saveBlobToAndroidDownloads } from "@/lib/nativeDownloads";
import { useLanguage } from "./LanguageProvider";

function formatExportDuration(ms: number, text: (id: string, english: string) => string): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  if (minutes === 0) return text(`${seconds} dtk`, `${seconds} sec`);
  if (seconds === 0) return text(`${minutes} mnt`, `${minutes} min`);
  return text(`${minutes} mnt ${seconds} dtk`, `${minutes} min ${seconds} sec`);
}

interface Props {
  result: ExportResult;
  onReset: () => void;
  soundOnCompletion: boolean;
  onToggleSound: () => void;
}

export default function DownloadResult({ result, onReset, soundOnCompletion, onToggleSound }: Props) {
  const { text } = useLanguage();
  const audioOnly = isAudioFormat(result.format);
  const defaultName = audioOnly ? "bd-cut-audio" : `bd-cut-${result.width}x${result.height}`;
  const [name, setName] = useState(defaultName);

  const invalidCharRegex = /[<>:"/\\|?*]/;
  const isValid = !invalidCharRegex.test(name) && name.trim().length > 0;
  const filename = `${name.trim() || "untitled"}.${result.format}`;

  const shareTweetText = text(
    "Saya baru saja mengedit video dengan BD Cut 3 dari BD Studios Blitar.",
    "I just edited my video with BD Cut 3 by BD Studios Blitar.",
  );
  const shareHref = `https://x.com/intent/tweet?text=${encodeURIComponent(shareTweetText)}`;

  const [soundError, setSoundError] = useState(false);
  const [nativeSaveStatus, setNativeSaveStatus] = useState<string | null>(null);

  useEffect(() => {
    if (soundOnCompletion) {
      const audio = new Audio("/sounds/export-complete.mp3");
      audio.play().catch((error) => {
        console.error("Failed to play completion sound:", error);
        setSoundError(true);
      });
    }
  }, [soundOnCompletion]);
  const handleReset = () => {
    if (window.confirm(text("Ini akan menghapus video saat ini dan semua pengaturan. Lanjutkan?", "This will clear the current video and all settings. Continue?"))) {
      onReset();
    }
  };

  // Back to the preview, with focus, so keyboard users land where they edit.
  const handleKeepEditing = () => {
    const target = document.getElementById("video-heading");
    if (!target) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduce ? "instant" : "smooth", block: "start" });
    const preview = document.querySelector<HTMLElement>('[aria-label^="Video preview"]');
    preview?.focus({ preventScroll: true });
  };

  return (
    <div className="panel enter space-y-5 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-4">
          <span
            aria-hidden="true"
            className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--success)] text-[var(--success)]"
          >
            <Check size={16} />
          </span>
          <div>
            <p className="serif text-3xl leading-tight text-[var(--text)]">{text("Ekspor selesai", "Export complete")}</p>
            <p className="tabular mt-1 text-xs text-[var(--muted)]">
              {result.format.toUpperCase()} · {audioOnly ? text("audio saja", "sound only") : `${result.width} × ${result.height}`} ·{" "}
              {formatBytes(result.size)}
              {typeof result.exportDurationMs === "number" &&
                text(` · diekspor dalam ${formatExportDuration(result.exportDurationMs, text)}`, ` · exported in ${formatExportDuration(result.exportDurationMs, text)}`)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleSound}
          aria-label={soundOnCompletion ? text("Bisukan suara selesai", "Mute completion sound") : text("Nyalakan suara selesai", "Unmute completion sound")}
          aria-pressed={soundOnCompletion}
          className="btn btn-ghost btn-icon btn-sm"
          title={soundOnCompletion ? text("Suara selesai aktif", "Completion sound on") : text("Suara selesai nonaktif", "Completion sound off")}
        >
          {soundOnCompletion ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}
        </button>
      </div>

      {soundError && (
        <p className="hint">{text("Suara selesai tidak dapat diputar di perangkat ini.", "The completion sound couldn't play on this device.")}</p>
      )}

      {audioOnly && (
        // eslint-disable-next-line jsx-a11y/media-has-caption -- the exported sound itself; there is nothing to caption
        <audio controls src={result.blobUrl} className="w-full" aria-label={text("Putar audio hasil ekspor", "Play the exported sound")} />
      )}

      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="filename-input" className="label">
            {text("Nama file", "File name")}
          </label>
          <span className={cn("tabular", name.length >= 100 ? "text-[var(--error)] font-medium" : "text-[var(--muted)]")}>
            {text(`${100 - name.length} karakter tersisa`, `${100 - name.length} characters left`)}
          </span>
        </div>
        <div className="flex items-stretch gap-2">
          <input
            id="filename-input"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            aria-invalid={!isValid && name.length > 0}
            aria-describedby={!isValid && name.length > 0 ? "filename-error" : undefined}
            className="field flex-1"
            placeholder={text("Masukkan nama file", "Enter a file name")}
          />
          <span className="flex items-center rounded-control border border-[var(--border)] bg-[var(--surface-2)] px-3 text-sm text-[var(--muted)]">
            .{result.format}
          </span>
        </div>
        {!isValid && name.length > 0 && (
          <p id="filename-error" className="flex items-center gap-1.5 text-xs text-[var(--error)]">
            <AlertCircle size={12} aria-hidden="true" />
            {text("Hapus karakter ini:", "Remove these characters:")} \ / : * ? &quot; &lt; &gt; |
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <a
          href={isValid ? result.blobUrl : undefined}
          download={isValid ? filename : undefined}
          aria-disabled={!isValid}
          className="btn btn-primary btn-lg min-w-[10rem] flex-1"
          onClick={async (e) => {
            if (!isValid) {
              e.preventDefault();
              return;
            }
            if (!isNativeAndroid()) return;
            e.preventDefault();
            setNativeSaveStatus(text("Menyimpan ke Downloads…", "Saving to Downloads…"));
            try {
              const location = await saveBlobToAndroidDownloads(result.blob, filename);
              setNativeSaveStatus(text(`Disimpan ke ${location}.`, `Saved to ${location}.`));
            } catch (error) {
              setNativeSaveStatus(error instanceof Error ? error.message : text("Gagal menyimpan hasil ekspor.", "Could not save the export."));
            }
          }}
        >
          <Download size={16} aria-hidden="true" />
          {text(`Unduh ${result.format.toUpperCase()}`, `Download ${result.format.toUpperCase()}`)}
        </a>
        <NativeShareButton
          file={result.blob}
          fileName={filename}
          className="btn btn-secondary btn-lg min-w-[8rem] flex-1"
        />
        <a
          href={result.blobUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-secondary btn-lg"
          title={audioOnly ? text("Buka audio hasil ekspor di tab baru", "Open the exported sound in a new tab") : text("Buka video hasil ekspor di tab baru", "Open the exported video in a new tab")}
        >
          {text("Pratinjau", "Preview")}
        </a>
      </div>

      {nativeSaveStatus && <p role="status" className="text-xs text-[var(--text-secondary)]">{nativeSaveStatus}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
        <button type="button" onClick={handleKeepEditing} className="btn btn-ghost btn-sm">
          <ArrowUp size={13} aria-hidden="true" />
          {text("Lanjut mengedit", "Keep editing")}
        </button>
        <button
          type="button"
          title={text("Hapus video ini dan pengaturannya", "Clear this video and its settings")}
          onClick={handleReset}
          className="btn btn-ghost btn-sm"
        >
          <RotateCcw size={13} aria-hidden="true" />
          {text("Mulai lagi dengan video baru", "Start over with a new video")}
        </button>
        <a
          href={shareHref}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-ghost btn-sm"
        >
          <Share2 size={13} aria-hidden="true" />
          {text("Bagikan BD Cut Studio di X", "Share BD Cut Studio on X")}
          <span className="sr-only">{text("(terbuka di tab baru)", "(opens in a new tab)")}</span>
        </a>
      </div>
    </div>
  );
}
