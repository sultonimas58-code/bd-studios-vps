"use client";

import { Ban } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EditRecipe } from "@/lib/types";
import {
  MAX_WATERMARK_LENGTH,
  WATERMARK_FONTS,
  WATERMARK_LIMITS,
  WATERMARK_MODELS,
  WATERMARK_POSITIONS,
  resolveWatermark,
  type WatermarkPosition,
} from "@/lib/watermark";
import { useLanguage } from "./LanguageProvider";

interface Props {
  recipe: EditRecipe;
  onChange: (patch: Partial<EditRecipe>) => void;
}

const POSITION_LABELS: Record<WatermarkPosition, { id: string; en: string }> = {
  "top-left": { id: "Kiri atas", en: "Top left" },
  "top-right": { id: "Kanan atas", en: "Top right" },
  "bottom-left": { id: "Kiri bawah", en: "Bottom left" },
  "bottom-right": { id: "Kanan bawah", en: "Bottom right" },
  center: { id: "Tengah", en: "Center" },
};

/** 3×3 grid slots so the position picker mirrors the frame. */
const POSITION_SLOTS: (WatermarkPosition | null)[] = [
  "top-left",
  "center",
  "top-right",
  null,
  null,
  null,
  "bottom-left",
  null,
  "bottom-right",
];

export default function WatermarkControl({ recipe, onChange }: Props) {
  const { text } = useLanguage();
  const watermark = resolveWatermark(recipe);
  const modelInfo = WATERMARK_MODELS.find((model) => model.id === watermark.model) ?? WATERMARK_MODELS[0]!;

  const positionClass =
    watermark.position === "center"
      ? "is-center"
      : watermark.position === "top-right"
        ? "is-top-right"
        : watermark.position === "bottom-left"
          ? "is-bottom-left"
          : watermark.position === "bottom-right"
            ? "is-bottom-right"
            : "is-top-left";

  return (
    <div className="space-y-5">
      <div className="bd-wm-preview" aria-hidden="true">
        <span
          className={cn("bd-wm-preview-tag", `is-${watermark.model}`, positionClass)}
          style={{
            fontFamily: watermark.font.family,
            fontSize: `${Math.round(watermark.size * 4.2)}px`,
            opacity: watermark.opacity / 100,
            margin: `${watermark.margin * 2}%`,
            textTransform: watermark.model === "model1" ? "uppercase" : undefined,
            letterSpacing: watermark.model === "model1" ? ".18em" : watermark.model === "model2" ? ".04em" : undefined,
          }}
        >
          {watermark.text || text("Nama studio Anda", "Your studio name")}
        </span>
      </div>

      <div>
        <label htmlFor="watermark-text" className="label mb-1 block">
          {text("Teks watermark", "Watermark text")}
        </label>
        <input
          id="watermark-text"
          type="text"
          value={recipe.watermarkText ?? ""}
          maxLength={MAX_WATERMARK_LENGTH}
          placeholder={text("Kosongkan untuk tanpa watermark", "Leave empty for no watermark")}
          onChange={(event) => onChange({ watermarkText: event.target.value })}
          className="input w-full"
        />
        <div className="mt-1 flex items-center justify-between gap-2">
          <p className="hint">
            {text("Teks dibakar ke video saat ekspor.", "The text is burned into the video on export.")}
          </p>
          {watermark.text && (
            <button
              type="button"
              className="bd-wm-clear"
              onClick={() => onChange({ watermarkText: "" })}
            >
              <Ban size={12} aria-hidden="true" /> {text("Hapus", "Remove")}
            </button>
          )}
        </div>
      </div>

      <div>
        <span className="label mb-1 block">{text("Model watermark", "Watermark model")}</span>
        <div className="grid gap-2" role="radiogroup" aria-label={text("Model watermark", "Watermark model")}>
          {WATERMARK_MODELS.map((model) => {
            const active = watermark.model === model.id;
            return (
              <button
                key={model.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChange({ watermarkModel: model.id })}
                className={cn("bd-wm-model", active && "is-active")}
              >
                <span className={cn("bd-wm-model-sample", `is-${model.id}`)} aria-hidden="true">
                  {model.id === "model3" ? "Studio" : "STUDIO"}
                </span>
                <span className="bd-wm-model-copy">
                  <strong>{model.name}</strong>
                  <small>{text(model.description.id, model.description.en)}</small>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span className="label mb-1 block">{text("Font", "Font")}</span>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label={text("Font watermark", "Watermark font")}>
          {WATERMARK_FONTS.map((font) => {
            const active = watermark.font.name === font.name;
            return (
              <button
                key={font.name}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ watermarkFont: font.name })}
                className={cn(
                  "rounded-lg border px-2 py-2 text-xs transition-colors",
                  active
                    ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text)]"
                    : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
                )}
                style={{ fontFamily: font.family }}
              >
                {font.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4">
        <label className="block">
          <span className="label flex items-center justify-between">
            {text("Ukuran", "Size")}
            <span className="text-xs text-[var(--muted)]">{watermark.size.toFixed(1)}%</span>
          </span>
          <input
            type="range"
            min={WATERMARK_LIMITS.size.min}
            max={WATERMARK_LIMITS.size.max}
            step={0.5}
            value={watermark.size}
            onChange={(event) => onChange({ watermarkSize: Number(event.target.value) })}
            className="mt-1 w-full cursor-pointer"
            aria-label={text("Ukuran watermark", "Watermark size")}
          />
        </label>

        <label className="block">
          <span className="label flex items-center justify-between">
            {text("Transparansi", "Transparency")}
            <span className="text-xs text-[var(--muted)]">{Math.round(watermark.opacity)}%</span>
          </span>
          <input
            type="range"
            min={WATERMARK_LIMITS.opacity.min}
            max={WATERMARK_LIMITS.opacity.max}
            step={5}
            value={watermark.opacity}
            onChange={(event) => onChange({ watermarkOpacity: Number(event.target.value) })}
            className="mt-1 w-full cursor-pointer"
            aria-label={text("Transparansi watermark", "Watermark transparency")}
          />
        </label>

        <label className="block">
          <span className="label flex items-center justify-between">
            {text("Jarak dari tepi", "Distance from edge")}
            <span className="text-xs text-[var(--muted)]">{watermark.margin.toFixed(1)}%</span>
          </span>
          <input
            type="range"
            min={WATERMARK_LIMITS.margin.min}
            max={WATERMARK_LIMITS.margin.max}
            step={0.5}
            value={watermark.margin}
            onChange={(event) => onChange({ watermarkMargin: Number(event.target.value) })}
            className="mt-1 w-full cursor-pointer"
            aria-label={text("Jarak watermark dari tepi", "Watermark distance from edge")}
          />
        </label>
      </div>

      <div>
        <span className="label mb-1 block">{text("Posisi", "Position")}</span>
        <div className="bd-wm-position-grid" role="group" aria-label={text("Posisi watermark", "Watermark position")}>
          {POSITION_SLOTS.map((position, index) =>
            position ? (
              <button
                key={position}
                type="button"
                aria-pressed={watermark.position === position}
                aria-label={text(POSITION_LABELS[position].id, POSITION_LABELS[position].en)}
                title={text(POSITION_LABELS[position].id, POSITION_LABELS[position].en)}
                onClick={() => onChange({ watermarkPosition: position })}
                className={cn("bd-wm-position", watermark.position === position && "is-active")}
              />
            ) : (
              <span key={`empty-${index}`} aria-hidden="true" />
            )
          )}
        </div>
        <p className="hint mt-1">
          {text(
            `Model aktif: ${modelInfo.name}.`,
            `Active model: ${modelInfo.name}.`
          )}
        </p>
      </div>
    </div>
  );
}
