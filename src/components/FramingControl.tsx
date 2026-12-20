"use client";

import { EditRecipe } from "@/lib/types";
import { Maximize2, Crop } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "./LanguageProvider";

interface Props {
  recipe: EditRecipe;
  onChange: (patch: Partial<EditRecipe>) => void;
}

export default function FramingControl({ recipe, onChange }: Props) {
  const { text } = useLanguage();
  return (
    <div className="flex gap-2">
      {(["fit", "fill"] as const).map((mode) => {
        const Icon = mode === "fit" ? Maximize2 : Crop;
        const active = recipe.framing === mode;
        return (
          <button
            type="button"
            key={mode}
            title={mode === "fit"
              ? text("Fit: Menambahkan bilah hitam (letterbox) untuk mengisi ruang kosong", "Fit: Adds black bars (letterbox) to fill empty space")
              : text("Fill: Memotong video agar memenuhi seluruh frame", "Fill: Crops the video to fill the entire frame")}
            onClick={() => onChange({ framing: mode })}
            // Explicit: the two-line content gave the button no name in Chrome.
            aria-label={mode === "fit"
              ? text("Fit, letterbox atau pillarbox", "Fit, letterbox or pillarbox")
              : text("Fill, crop sesuai frame", "Fill, crop to frame")}
            aria-pressed={active}
            className="choice flex min-h-[44px] min-w-[44px] flex-1 items-center gap-3 px-3 py-2.5 text-left"
          >
            <Icon size={16} aria-hidden="true" className={cn("shrink-0", active ? "text-[var(--selected)]" : "text-[var(--muted)]")} />
            <div>
              <p className="text-sm font-medium text-[var(--text)]">
                {mode === "fit" ? text("Fit", "Fit") : text("Fill", "Fill")}
              </p>
              <p className="text-2xs text-[var(--muted)]">
                {mode === "fit" ? text("Letterbox / pillarbox", "Letterbox / pillarbox") : text("Crop sesuai frame", "Crop to frame")}
              </p>
            </div>
          </button>
        );
      })}
    </div>
  );
}
