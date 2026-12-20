import type { EditRecipe } from "./types";

type ColorKey = "brightness" | "contrast" | "saturation" | "sharpness";

export interface FilterPreset {
  id: string;
  nameId: string;
  nameEn: string;
  /** Colour values written to the recipe when the preset is tapped. */
  values: Record<ColorKey, number>;
  /** Small preview swatch, built from the same look in CSS. */
  swatch: string;
}

/**
 * Ready-made looks, in the spirit of the filter rows in CapCut/YouCut:
 * tap one and the preview updates immediately (CSS filter), while export
 * bakes the same values into the video. Nothing is encoded until export.
 */
export const FILTER_PRESETS: FilterPreset[] = [
  { id: "original", nameId: "Normal", nameEn: "Original", values: { brightness: 0, contrast: 1, saturation: 1, sharpness: 0 }, swatch: "linear-gradient(135deg,#8a8f98,#d8dbe0)" },
  { id: "vivid", nameId: "Vivid", nameEn: "Vivid", values: { brightness: 0.05, contrast: 1.25, saturation: 1.45, sharpness: 1 }, swatch: "linear-gradient(135deg,#ff7a18,#ffd200,#3ad6a1)" },
  { id: "warm", nameId: "Hangat", nameEn: "Warm", values: { brightness: 0.08, contrast: 1.05, saturation: 1.2, sharpness: 0 }, swatch: "linear-gradient(135deg,#ffb36b,#ff6f61)" },
  { id: "cool", nameId: "Sejuk", nameEn: "Cool", values: { brightness: 0.02, contrast: 1.1, saturation: 0.95, sharpness: 0 }, swatch: "linear-gradient(135deg,#5ac8fa,#2f6fed)" },
  { id: "cinematic", nameId: "Sinematik", nameEn: "Cinematic", values: { brightness: -0.05, contrast: 1.3, saturation: 0.85, sharpness: 1 }, swatch: "linear-gradient(135deg,#1f4037,#99f2c8)" },
  { id: "vintage", nameId: "Vintage", nameEn: "Vintage", values: { brightness: 0.06, contrast: 0.9, saturation: 0.7, sharpness: 0 }, swatch: "linear-gradient(135deg,#d5a26a,#8d6e63)" },
  { id: "mono", nameId: "Hitam putih", nameEn: "Black & white", values: { brightness: 0, contrast: 1.15, saturation: 0, sharpness: 1 }, swatch: "linear-gradient(135deg,#111,#eee)" },
  { id: "fade", nameId: "Pudar", nameEn: "Faded", values: { brightness: 0.12, contrast: 0.85, saturation: 0.8, sharpness: 0 }, swatch: "linear-gradient(135deg,#e8e2d9,#b8c6c9)" },
  { id: "sunset", nameId: "Senja", nameEn: "Sunset", values: { brightness: 0.05, contrast: 1.1, saturation: 1.35, sharpness: 0 }, swatch: "linear-gradient(135deg,#ff9966,#ff5e62)" },
  { id: "forest", nameId: "Hutan", nameEn: "Forest", values: { brightness: 0, contrast: 1.1, saturation: 1.15, sharpness: 1 }, swatch: "linear-gradient(135deg,#134e5e,#71b280)" },
  { id: "dramatic", nameId: "Dramatis", nameEn: "Dramatic", values: { brightness: -0.12, contrast: 1.5, saturation: 1.1, sharpness: 1 }, swatch: "linear-gradient(135deg,#232526,#414345)" },
  { id: "soft", nameId: "Lembut", nameEn: "Soft", values: { brightness: 0.1, contrast: 0.95, saturation: 1.05, sharpness: 0 }, swatch: "linear-gradient(135deg,#fbc2eb,#a6c1ee)" },
  { id: "retro", nameId: "Retro", nameEn: "Retro", values: { brightness: 0.04, contrast: 1.2, saturation: 1.3, sharpness: 0 }, swatch: "linear-gradient(135deg,#f83600,#f9d423)" },
  { id: "night", nameId: "Malam", nameEn: "Night", values: { brightness: -0.18, contrast: 1.25, saturation: 0.9, sharpness: 0 }, swatch: "linear-gradient(135deg,#0f2027,#2c5364)" },
];

export function matchesPreset(recipe: Pick<EditRecipe, ColorKey>, preset: FilterPreset): boolean {
  return (Object.keys(preset.values) as ColorKey[]).every((key) => Math.abs(recipe[key] - preset.values[key]) < 0.001);
}
