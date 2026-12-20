"use client";

import { EditRecipe } from "@/lib/types";
import { useEffect, useRef, useState } from "react";
import { autoAdjustColor } from "@/lib/autoAdjust";
import { sampleVideoLuminance } from "@/lib/autoAdjustSampling";
import { useLanguage } from "./LanguageProvider";
import { FILTER_PRESETS, matchesPreset } from "@/lib/filterPresets";

interface Props {
  recipe: EditRecipe;
  onChange: (patch: Partial<EditRecipe>) => void;
  file?: File | null;
}

type AdjustmentKey = "brightness" | "contrast" | "saturation" | "sharpness";

const ADJUSTMENTS: {
  key: AdjustmentKey;
  min: number;
  max: number;
  step: number;
  neutral: number;
  format: (v: number) => string;
}[] = [
  { key: "brightness", min: -1, max: 1, step: 0.1, neutral: 0, format: (v) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1)) },
  { key: "contrast", min: 0, max: 2, step: 0.1, neutral: 1, format: (v) => `${v.toFixed(1)}×` },
  { key: "saturation", min: 0, max: 3, step: 0.1, neutral: 1, format: (v) => `${v.toFixed(1)}×` },
  { key: "sharpness", min: 0, max: 3, step: 1, neutral: 0, format: (v) => (v === 0 ? "Off" : String(v)) },
];

export function hasAdjustments(recipe: EditRecipe) {
  return ADJUSTMENTS.some(({ key, neutral }) => recipe[key] !== neutral);
}

/** Brightness / contrast / saturation / sharpness sliders with per-control reset. */
export default function AdjustmentsControl({ recipe, onChange, file = null }: Props) {
  const { text } = useLanguage();
  const requestId = useRef(0);
  const [autoResult, setAutoResult] = useState<{
    file: File | null;
    trimStart: number;
    trimEnd: number | null;
    state: "analyzing" | "done" | "error";
    message: string;
  } | null>(null);
  const matchesCurrentInput = autoResult?.file === file && autoResult.trimStart === recipe.trimStart && autoResult.trimEnd === recipe.trimEnd;
  const autoState = matchesCurrentInput ? autoResult.state : "idle";
  const autoMessage = matchesCurrentInput ? autoResult.message : "";

  useEffect(() => {
    // Invalidate the prior run and clear its state so switching back to the
    // same file/trim cannot resurrect an old "Analyzing…" indicator.
    requestId.current += 1;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAutoResult(null);
    return () => {
      requestId.current += 1;
    };
  }, [file, recipe.trimStart, recipe.trimEnd]);

  const handleAutoAdjust = async () => {
    if (!file || autoState === "analyzing") return;
    const thisRequest = ++requestId.current;
    const targetFile = file;
    const trimStart = recipe.trimStart;
    const trimEnd = recipe.trimEnd;
    const publish = (state: "analyzing" | "done" | "error", message: string) => {
      setAutoResult({ file: targetFile, trimStart, trimEnd, state, message });
    };
    publish("analyzing", text("Mengambil sampel frame video lokal…", "Sampling local video frames…"));
    try {
      const samples = await sampleVideoLuminance(targetFile, trimStart, trimEnd);
      if (thisRequest !== requestId.current) return;
      const values = autoAdjustColor(samples);
      onChange(values);
      publish("done", text("Otomatis diterapkan pada kecerahan dan kontras. Anda bisa menyetel ulang slider di bawah.", "Auto applied to brightness and contrast. You can fine-tune the sliders below."));
    } catch (error) {
      if (thisRequest !== requestId.current) return;
      publish("error", error instanceof Error ? error.message : text("Penyesuaian otomatis tidak dapat membaca video ini.", "Automatic adjustment could not read this video."));
    }
  };

  const labels: Record<AdjustmentKey, string> = {
    brightness: text("Kecerahan", "Brightness"),
    contrast: text("Kontras", "Contrast"),
    saturation: text("Saturasi", "Saturation"),
    sharpness: text("Ketajaman", "Sharpness"),
  };

  return (
    <div className="space-y-4">
      <section aria-labelledby="filter-presets-title">
        <h3 id="filter-presets-title" className="label">
          {text("Filter siap pakai", "Ready-made filters")}
        </h3>
        <div className="bd-filter-grid mt-2">
          {FILTER_PRESETS.map((preset) => {
            const active = matchesPreset(recipe, preset);
            return (
              <button
                key={preset.id}
                type="button"
                className={`bd-filter-chip${active ? " is-active" : ""}`}
                aria-pressed={active}
                onClick={() => onChange(preset.values)}
              >
                <span className="bd-filter-swatch" style={{ background: preset.swatch }} aria-hidden="true" />
                <span className="bd-filter-name">{text(preset.nameId, preset.nameEn)}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[var(--text)]">{text("Penyesuaian otomatis", "Auto adjustment")}</p>
            <p className="hint mt-0.5">{text("Menganalisis lima frame dari klip yang dipangkas di perangkat ini.", "Analyzes five frames from the trimmed clip on this device.")}</p>
          </div>
          <button type="button" onClick={handleAutoAdjust} disabled={!file || autoState === "analyzing"} className="btn btn-secondary btn-sm shrink-0">
            {autoState === "analyzing" ? text("Menganalisis…", "Analyzing…") : text("Otomatis", "Auto")}
          </button>
        </div>
        {autoMessage && <p className={`mt-2 text-xs ${autoState === "error" ? "text-[var(--error)]" : "text-[var(--muted)]"}`} role="status">{autoMessage}</p>}
      </div>
      {ADJUSTMENTS.map(({ key, min, max, step, neutral, format }) => {
        const value = recipe[key];
        const id = `${key}-slider`;
        const labelText = labels[key];
        const displayValue = key === "sharpness" && value === 0 ? text("Mati", "Off") : format(value);
        return (
          <div key={key}>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={id} className="label">
                {labelText}
              </label>
              <div className="flex items-center gap-1">
                <span className="tabular text-xs text-[var(--muted)]">{displayValue}</span>
                <button
                  type="button"
                  onClick={() => onChange({ [key]: neutral })}
                  disabled={value === neutral}
                  className="btn btn-ghost btn-sm h-6 min-h-0 px-1.5 text-2xs"
                  aria-label={`Reset ${labelText.toLowerCase()}`}
                >
                  {text("Reset", "Reset")}
                </button>
              </div>
            </div>
            <input
              id={id}
              type="range"
              min={min}
              max={max}
              step={step}
              value={value}
              onChange={(e) => onChange({ [key]: Number(e.target.value) })}
              aria-valuetext={displayValue}
              className="mt-1 w-full cursor-pointer"
            />
          </div>
        );
      })}
      <p className="hint">{text("Kecerahan, kontras, dan saturasi tampil langsung; ketajaman diterapkan saat ekspor.", "Brightness, contrast and saturation preview live; sharpness applies on export.")}</p>
    </div>
  );
}
