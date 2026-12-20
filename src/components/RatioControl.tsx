"use client";

import { EditRecipe } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useLanguage } from "./LanguageProvider";

interface Props {
  recipe: EditRecipe;
  onChange: (patch: Partial<EditRecipe>) => void;
}

/** Ratio choices. Each maps to a preset with that exact frame ratio. */
const RATIOS: { id: string; width: number; height: number; label: string }[] = [
  { id: "vertical-9-16", width: 9, height: 16, label: "9 : 16" },
  { id: "landscape-16-9", width: 16, height: 9, label: "16 : 9" },
  { id: "square-1-1", width: 1, height: 1, label: "1 : 1" },
  { id: "instagram-4-5", width: 4, height: 5, label: "4 : 5" },
  { id: "portrait-3-4", width: 3, height: 4, label: "3 : 4" },
  { id: "ultrawide-21-9", width: 21, height: 9, label: "21 : 9" },
  { id: "cinema-scope", width: 239, height: 100, label: "2.39 : 1" },
  { id: "dci-2k", width: 17, height: 9, label: "17 : 9" },
];

/**
 * Aspect-ratio picker for the editor. It only changes the frame the preview
 * and the exported video use; the media keeps its own shape (contain/cover)
 * so nothing is stretched.
 */
export default function RatioControl({ recipe, onChange }: Props) {
  const { text } = useLanguage();

  return (
    <div className="space-y-3">
      <div role="group" aria-label={text("Rasio video", "Video ratio")} className="grid grid-cols-4 gap-2">
        {RATIOS.map((ratio) => {
          const active = recipe.preset === ratio.id;
          const box =
            ratio.width >= ratio.height
              ? [18, Math.max(4, Math.round((18 * ratio.height) / ratio.width))]
              : [Math.max(4, Math.round((18 * ratio.width) / ratio.height)), 18];
          return (
            <button
              key={ratio.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange({ preset: ratio.id })}
              className={cn(
                "flex min-h-[56px] flex-col items-center justify-center gap-1.5 rounded-lg border px-1 py-2 text-[11px] transition-colors",
                active
                  ? "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--accent-text)]"
                  : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-strong,var(--border))]"
              )}
            >
              <span aria-hidden="true" className="flex h-[20px] w-[20px] items-center justify-center">
                <span
                  className={cn("rounded-[2px] border-[1.5px]", active ? "border-current" : "border-current opacity-60")}
                  style={{ width: box[0], height: box[1] }}
                />
              </span>
              {ratio.label}
            </button>
          );
        })}
      </div>
      <p className="text-xs leading-5 text-[var(--muted)]">
        {text(
          "Rasio hanya mengubah frame preview dan hasil video. Media tidak diregangkan; sisa ruang diisi latar belakang.",
          "The ratio only changes the preview and output frame. Media is never stretched; spare space is filled by the background."
        )}
      </p>
    </div>
  );
}
