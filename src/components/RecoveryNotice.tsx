"use client";

import { formatBytes } from "@/lib/ffmpeg";
import type { PendingRecovery } from "@/hooks/useVideoEditor";
import { useLanguage } from "./LanguageProvider";

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

interface RecoveryProps {
  recovery: PendingRecovery;
  onDiscard: () => void;
}

/** Shown when a saved project's video has to be chosen again. */
export function RecoveryNotice({ recovery, onDiscard }: RecoveryProps) {
  const { text } = useLanguage();
  const { source } = recovery;
  return (
    <div
      role="status"
      className="panel space-y-2 p-5 text-sm leading-6 text-[var(--text)]"
    >
      <p className="serif text-xl">
        {recovery.origin === "session"
          ? text("Lanjutkan dari tempat Anda berhenti", "Pick up where you left off")
          : text("Pilih video proyek", "Choose the project's video")}
      </p>
      <p className="text-[var(--text-secondary)]">
        {recovery.origin === "session"
          ? text("Editan Anda sudah tersimpan, tetapi browser ini tidak lagi memiliki videonya. ", "Your edits were saved, but this browser no longer has the video. ")
          : text("File proyek tidak menyertakan video. ", "Project files don't include the video. ")}
        {text("Pilih", "Choose")} <strong>{source.name}</strong> ({formatBytes(source.size)}
        {source.duration > 0 ? `, ${formatDuration(source.duration)}` : ""}) {text("di bawah untuk melanjutkan dengan editan Anda. Video yang berbeda akan dimulai dengan titik potong baru.", "below to continue with your edits. A different video starts with fresh trim points.")}
      </p>
      <button
        type="button"
        onClick={onDiscard}
        className="btn btn-ghost btn-sm -ml-3"
      >
        {text("Buang editan tersimpan", "Discard saved edits")}
      </button>
    </div>
  );
}
