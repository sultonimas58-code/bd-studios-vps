"use client";

import { useRef, useState } from "react";
import { Captions, FileUp, Trash2 } from "lucide-react";
import type { EditRecipe } from "@/lib/types";
import { parseCaptions, captionOverlays, MAX_CAPTION_FILE_BYTES } from "@/lib/captions";
import { MAX_TEXT_OVERLAYS } from "@/lib/project";
import { useLanguage } from "./LanguageProvider";

interface Props {
  recipe: EditRecipe;
  onChange: (patch: Partial<EditRecipe>) => void;
  outputHeight: number;
}

export default function SubtitleControl({ recipe, onChange, outputHeight }: Props) {
  const { text } = useLanguage();
  const inputRef = useRef<HTMLInputElement>(null);
  const [importedIds, setImportedIds] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const importFile = async (file: File) => {
    setError("");
    setMessage("");
    if (file.size > MAX_CAPTION_FILE_BYTES) {
      setError(text("Ukuran subtitle maksimum 1 MB.", "Maximum subtitle size is 1 MB."));
      return;
    }
    if (!/\.(srt|vtt)$/i.test(file.name)) {
      setError(text("Pilih file subtitle .srt atau .vtt.", "Choose an .srt or .vtt subtitle file."));
      return;
    }
    try {
      const cues = parseCaptions(await file.text());
      if (cues.length === 0) {
        setError(text("Tidak ada cue subtitle yang valid di file ini.", "This file has no valid subtitle cues."));
        return;
      }
      const room = Math.max(0, MAX_TEXT_OVERLAYS - recipe.textOverlays.length);
      const layers = captionOverlays(cues, outputHeight, room);
      if (layers.length === 0) {
        setError(text("Batas layer teks sudah tercapai. Hapus beberapa layer sebelum mengimpor subtitle.", "The text layer limit has been reached. Remove some layers before importing subtitles."));
        return;
      }
      setImportedIds(layers.map((layer) => layer.id));
      onChange({ textOverlays: [...recipe.textOverlays, ...layers] });
      setMessage(text(`${layers.length} cue subtitle ditambahkan ke timeline teks.`, `${layers.length} subtitle cues added to the text timeline.`));
      if (layers.length < cues.length) setError(text(`${cues.length - layers.length} cue dilewati karena batas layer teks.`, `${cues.length - layers.length} cues skipped because of the text layer limit.`));
    } catch {
      setError(text("File subtitle tidak dapat dibaca di perangkat ini.", "This subtitle file can't be read on this device."));
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const clearImported = () => {
    const ids = new Set(importedIds);
    if (ids.size === 0) return;
    onChange({ textOverlays: recipe.textOverlays.filter((overlay) => !ids.has(overlay.id)) });
    setImportedIds([]);
    setMessage(text("Subtitle yang diimpor telah dihapus.", "The imported subtitles were removed."));
    setError("");
  };

  return (
    <div className="space-y-3">
      <p className="text-xs leading-5 text-[var(--muted)]">
        {text("Impor SRT atau WebVTT. Setiap cue menjadi layer teks bertiming dan ikut pada preview serta ekspor.", "Import SRT or WebVTT. Each cue becomes a timed text layer and is included in the preview and the export.")}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => inputRef.current?.click()}>
          <FileUp size={14} aria-hidden="true" /> {text("Impor subtitle", "Import subtitles")}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={clearImported} disabled={importedIds.length === 0}>
          <Trash2 size={14} aria-hidden="true" /> {text("Hapus hasil impor", "Remove imported")}
        </button>
        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)]"><Captions size={14} aria-hidden="true" /> {recipe.textOverlays.filter((layer) => layer.start !== undefined && layer.end !== undefined).length} {text("cue bertiming", "timed cues")}</span>
      </div>
      <input ref={inputRef} className="hidden" type="file" accept=".srt,.vtt,text/vtt,application/x-subrip" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importFile(file); }} />
      {message && <p role="status" className="text-xs text-[var(--success)]">{message}</p>}
      {error && <p role="alert" className="text-xs text-[var(--error)]">{error}</p>}
    </div>
  );
}
