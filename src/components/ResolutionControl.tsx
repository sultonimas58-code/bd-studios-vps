"use client";

import { resolveOutputSize } from "@/lib/ffmpegArgs";
import type { EditRecipe } from "@/lib/types";
import { useLanguage } from "./LanguageProvider";

interface Props {
  recipe: EditRecipe;
  onChange: (patch: Partial<EditRecipe>) => void;
}

export const RESOLUTION_TIERS = [480, 720, 1080] as const;
export type ResolutionTier = (typeof RESOLUTION_TIERS)[number];

/** Rounds to the nearest even number (encoders reject odd dimensions). */
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/**
 * The output size for a quality tier, keeping the ratio chosen in the editor.
 * The tier sets the shorter side (480 / 720 / 1080), like "480p, 720p HD,
 * 1080p UHD" on phones; the longer side follows the ratio.
 */
export function sizeForTier(width: number, height: number, tier: ResolutionTier) {
  const w = Math.max(2, width);
  const h = Math.max(2, height);
  const short = Math.min(w, h);
  const scale = tier / short;
  return { width: even(w * scale), height: even(h * scale) };
}

/** Which tier the recipe's current output size is closest to. */
export function tierForSize(width: number, height: number): ResolutionTier {
  const short = Math.min(width, height);
  if (short <= 600) return 480;
  if (short <= 900) return 720;
  return 1080;
}

const TIER_LABELS: Record<ResolutionTier, string> = {
  480: "480p",
  720: "720p HD",
  1080: "1080p UHD",
};

/** Resolution-only picker for the export page; the ratio comes from the editor. */
export default function ResolutionControl({ recipe, onChange }: Props) {
  const { text } = useLanguage();
  const current = resolveOutputSize(recipe);
  const selected = tierForSize(current.width, current.height);

  const choose = (tier: ResolutionTier) => {
    const { width, height } = sizeForTier(current.width, current.height, tier);
    onChange({ preset: "custom", customWidth: width, customHeight: height });
  };

  return (
    <div className="space-y-2">
      <p className="label">{text("Resolusi", "Resolution")}</p>
      <div role="group" aria-label={text("Resolusi video", "Video resolution")} className="grid grid-cols-3 gap-2">
        {RESOLUTION_TIERS.map((tier) => {
          const { width, height } = sizeForTier(current.width, current.height, tier);
          const active = selected === tier;
          return (
            <button
              key={tier}
              type="button"
              aria-pressed={active}
              onClick={() => choose(tier)}
              className="choice flex min-h-[64px] flex-col items-center justify-center gap-0.5 px-2 py-2"
            >
              <span className="text-sm font-semibold">{TIER_LABELS[tier]}</span>
              <span className="tabular text-[11px] text-[var(--muted)]">
                {width} × {height}
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-[var(--muted)]">
        {text(
          "Rasio video mengikuti pilihan di halaman editor. Resolusi hanya menentukan ketajaman hasil.",
          "The video ratio follows the choice made in the editor. Resolution only sets how sharp the result is."
        )}
      </p>
    </div>
  );
}
