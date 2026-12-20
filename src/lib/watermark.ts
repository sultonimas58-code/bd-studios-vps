import { BuiltInFont } from "@/lib/fontCatalog";

/** Fonts a creator can pick for the export watermark (top-left corner). */
export const WATERMARK_FONTS: readonly BuiltInFont[] = [
  {
    name: "Geist",
    family: "'BD Studio Geist', sans-serif",
    ffmpegFile: "reframe-text.ttf",
    url: "/fonts/Geist-Regular.ttf",
  },
  {
    name: "Noto Sans",
    family: "'BD Noto Sans', sans-serif",
    ffmpegFile: "bd-noto-sans.ttf",
    url: "/fonts/BD-NotoSans.ttf",
  },
  {
    name: "DejaVu Serif",
    family: "'BD DejaVu Serif', serif",
    ffmpegFile: "bd-dejavu-serif.ttf",
    url: "/fonts/BD-DejaVuSerif.ttf",
  },
  {
    name: "DejaVu Mono",
    family: "'BD DejaVu Mono', monospace",
    ffmpegFile: "bd-dejavu-mono.ttf",
    url: "/fonts/BD-DejaVuMono.ttf",
  },
  {
    name: "Liberation Serif",
    family: "'BD Liberation Serif', serif",
    ffmpegFile: "bd-liberation-serif.ttf",
    url: "/fonts/BD-LiberationSerif.ttf",
  },
  {
    name: "Liberation Mono",
    family: "'BD Liberation Mono', monospace",
    ffmpegFile: "bd-liberation-mono.ttf",
    url: "/fonts/BD-LiberationMono.ttf",
  },
] as const;

export const DEFAULT_WATERMARK_FONT = "Geist";

/** Longest watermark accepted, keeps the corner tag readable on any frame. */
export const MAX_WATERMARK_LENGTH = 40;

export type WatermarkModel = "model1" | "model2" | "model3";
export type WatermarkPosition =
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right"
  | "center";

export interface WatermarkModelInfo {
  id: WatermarkModel;
  name: string;
  /** Short bilingual description shown under the model name. */
  description: { id: string; en: string };
}

export const WATERMARK_MODELS: readonly WatermarkModelInfo[] = [
  {
    id: "model1",
    name: "Model 1 — Cinematic",
    description: {
      id: "Kapital rapi, garis dekoratif minimalis, kesan film profesional.",
      en: "Tidy capitals, minimal decorative lines, a professional film feel.",
    },
  },
  {
    id: "model2",
    name: "Model 2 — Modern Graphic",
    description: {
      id: "Tebal dan modern, pelat grafis, aksen bingkai yang kuat.",
      en: "Bold and modern, graphic plate, strong frame accents.",
    },
  },
  {
    id: "model3",
    name: "Model 3 — Signature Luxury",
    description: {
      id: "Tipografi artistik, garis bawah elegan, kesan premium.",
      en: "Artistic typography, elegant underline, a premium feel.",
    },
  },
] as const;

export const WATERMARK_POSITIONS: readonly WatermarkPosition[] = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
  "center",
] as const;

export const WATERMARK_LIMITS = {
  /** Font size as a percentage of the output height. */
  size: { min: 1.5, max: 8, default: 3 },
  /** Text opacity in percent. */
  opacity: { min: 10, max: 100, default: 65 },
  /** Distance from the frame edge as a percentage of the frame. */
  margin: { min: 1, max: 12, default: 2 },
} as const;

export function resolveWatermarkModel(value?: string): WatermarkModel {
  return value === "model2" || value === "model3" ? value : "model1";
}

export function resolveWatermarkPosition(value?: string): WatermarkPosition {
  return WATERMARK_POSITIONS.includes(value as WatermarkPosition)
    ? (value as WatermarkPosition)
    : "top-left";
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(Math.max(number, min), max);
}

export interface WatermarkSettings {
  text: string;
  font: BuiltInFont;
  model: WatermarkModel;
  /** Font size as a percentage of the output height. */
  size: number;
  /** Text opacity in percent. */
  opacity: number;
  position: WatermarkPosition;
  /** Distance from the frame edge as a percentage of the frame. */
  margin: number;
}

export interface WatermarkRecipeFields {
  watermarkText?: string;
  watermarkFont?: string;
  watermarkModel?: string;
  watermarkSize?: number;
  watermarkOpacity?: number;
  watermarkPosition?: string;
  watermarkMargin?: number;
}

/** Normalises every watermark field so the preview, export and project agree. */
export function resolveWatermark(recipe: WatermarkRecipeFields): WatermarkSettings {
  return {
    text: sanitizeWatermarkText(recipe.watermarkText),
    font: resolveWatermarkFont(recipe.watermarkFont),
    model: resolveWatermarkModel(recipe.watermarkModel),
    size: clampNumber(recipe.watermarkSize, WATERMARK_LIMITS.size.min, WATERMARK_LIMITS.size.max, WATERMARK_LIMITS.size.default),
    opacity: clampNumber(recipe.watermarkOpacity, WATERMARK_LIMITS.opacity.min, WATERMARK_LIMITS.opacity.max, WATERMARK_LIMITS.opacity.default),
    position: resolveWatermarkPosition(recipe.watermarkPosition),
    margin: clampNumber(recipe.watermarkMargin, WATERMARK_LIMITS.margin.min, WATERMARK_LIMITS.margin.max, WATERMARK_LIMITS.margin.default),
  };
}

/**
 * FFmpeg filters for the creator watermark. Model 1 is plain capitals with a
 * soft shadow, model 2 adds a graphic plate and frame, model 3 uses an
 * underline bar for the signature look. Returns an empty list without text.
 */
export function buildWatermarkFilters(recipe: WatermarkRecipeFields, targetW: number, targetH: number): string[] {
  const settings = resolveWatermark(recipe);
  if (!settings.text) return [];

  const fontSize = Math.max(10, Math.min(260, Math.round((targetH * settings.size) / 100)));
  const padX = Math.max(8, Math.round((targetW * settings.margin) / 100));
  const padY = Math.max(8, Math.round((targetH * settings.margin) / 100));
  const opacity = (settings.opacity / 100).toFixed(2);
  const x =
    settings.position === "center"
      ? "(w-text_w)/2"
      : settings.position.endsWith("right")
        ? `w-text_w-${padX}`
        : `${padX}`;
  const y =
    settings.position === "center"
      ? "(h-text_h)/2"
      : settings.position.startsWith("bottom")
        ? `h-text_h-${padY}`
        : `${padY}`;
  const text = settings.model === "model1" ? settings.text.toUpperCase() : settings.text;
  const base = `drawtext=fontfile=${settings.font.ffmpegFile}:text='${escapeWatermarkText(text)}':x=${x}:y=${y}:fontsize=${fontSize}:fontcolor=white@${opacity}:fix_bounds=1`;

  if (settings.model === "model2") {
    return [`${base}:box=1:boxcolor=black@0.35:boxborderw=${Math.round(fontSize * 0.35)}:borderw=${Math.max(1, Math.round(fontSize * 0.05))}:bordercolor=white@${opacity}`];
  }
  if (settings.model === "model3") {
    return [
      `${base}:shadowx=${Math.max(1, Math.round(fontSize * 0.06))}:shadowy=${Math.max(1, Math.round(fontSize * 0.08))}:shadowcolor=black@0.55`,
    ];
  }
  return [`${base}:shadowx=${Math.max(1, Math.round(fontSize * 0.04))}:shadowy=${Math.max(1, Math.round(fontSize * 0.05))}:shadowcolor=black@0.4`];
}

const FALLBACK_FONT: BuiltInFont = WATERMARK_FONTS[0]!;

export function resolveWatermarkFont(name?: string): BuiltInFont {
  return WATERMARK_FONTS.find((font) => font.name === name) ?? FALLBACK_FONT;
}

/** Escapes a watermark for FFmpeg's drawtext filter. */
export function escapeWatermarkText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/:/g, "\\:")
    .replace(/%/g, "%%");
}

export function sanitizeWatermarkText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, MAX_WATERMARK_LENGTH);
}
