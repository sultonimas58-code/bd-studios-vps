import { DEFAULT_RECIPE } from "@/lib/constants";
import { EditRecipe, normalizeBackgroundColor, OverlayPosition, isValidRecipe, TextOverlay } from "@/lib/types";
import { generateTextOverlayId } from "@/lib/text-overlay";
import { resolveWatermark } from "@/lib/watermark";

export const RECIPE_STORAGE_KEY = "reframe:recipe";
export const LEGACY_SETTINGS_KEY = "reframe-settings";
export const EDITOR_STATE_KEY = "editorState";
export const SOUND_PREF_KEY = "soundOnCompletion";

export interface OverlayEditorState {
  overlayPosition?: OverlayPosition;
  overlaySize?: number;
  overlayOpacity?: number;
  overlayX?: number;
  overlayY?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

const VALID_FONT_WEIGHTS = ["normal", "bold", "900"];

function sanitizeTextOverlay(overlay: any): TextOverlay {
  return {
    id: typeof overlay.id === "string" ? overlay.id : generateTextOverlayId(),
    text: typeof overlay.text === "string" ? overlay.text.slice(0, 500) : "",
    x: typeof overlay.x === "number" && isFinite(overlay.x) ? clamp(overlay.x, 0, 100) : 50,
    y: typeof overlay.y === "number" && isFinite(overlay.y) ? clamp(overlay.y, 0, 100) : 20,
    fontSize: typeof overlay.fontSize === "number" && isFinite(overlay.fontSize) ? clamp(overlay.fontSize, 12, 120) : 48,
    color: typeof overlay.color === "string" && /^#[0-9A-Fa-f]{6}$/.test(overlay.color) ? overlay.color : "#ffffff",
    fontWeight: VALID_FONT_WEIGHTS.includes(overlay.fontWeight) ? (overlay.fontWeight as "normal" | "bold" | "900") : "normal",
    fontFamily: typeof overlay.fontFamily === "string" ? overlay.fontFamily : "Arial",
    fontPath: typeof overlay.fontPath === "string" ? overlay.fontPath : undefined,
    opacity: typeof overlay.opacity === "number" && isFinite(overlay.opacity) ? clamp(overlay.opacity, 0, 100) : 100,
    outlineWidth: typeof overlay.outlineWidth === "number" && isFinite(overlay.outlineWidth) ? clamp(overlay.outlineWidth, 0, 12) : 0,
    start: typeof overlay.start === "number" && isFinite(overlay.start) && overlay.start >= 0 ? overlay.start : undefined,
    end: typeof overlay.end === "number" && isFinite(overlay.end) ? overlay.end : undefined,
    track: Number.isInteger(overlay.track) && overlay.track >= 0 && overlay.track <= 2 ? overlay.track : undefined,
  };
}

export function migrateRecipe(recipe: Partial<EditRecipe>): EditRecipe {
  const rotateValue = [0, 90, 180, 270].includes(recipe.rotate as any) ? (recipe.rotate as 0 | 90 | 180 | 270) : DEFAULT_RECIPE.rotate;

  return {
    ...DEFAULT_RECIPE,
    ...recipe,
    reverse: typeof recipe.reverse === "boolean" ? recipe.reverse : DEFAULT_RECIPE.reverse,
    mirror: typeof recipe.mirror === "boolean" ? recipe.mirror : DEFAULT_RECIPE.mirror,
    animation: ["none", "fade-in", "fade-out", "zoom-in", "zoom-out", "swirl", "slide-right"].includes(recipe.animation as string)
      ? recipe.animation!
      : DEFAULT_RECIPE.animation,
    backgroundColor: normalizeBackgroundColor(recipe.backgroundColor),
    quality: typeof recipe.quality === "number" ? clamp(recipe.quality, 18, 30) : DEFAULT_RECIPE.quality,
    speed: typeof recipe.speed === "number" ? clamp(recipe.speed, 0.25, 4) : DEFAULT_RECIPE.speed,
    brightness: typeof recipe.brightness === "number" ? clamp(recipe.brightness, -1, 1) : DEFAULT_RECIPE.brightness,
    contrast: typeof recipe.contrast === "number" ? clamp(recipe.contrast, 0, 2) : DEFAULT_RECIPE.contrast,
    saturation: typeof recipe.saturation === "number" ? clamp(recipe.saturation, 0, 3) : DEFAULT_RECIPE.saturation,
    upscaleEnhancement: typeof recipe.upscaleEnhancement === "boolean" ? recipe.upscaleEnhancement : DEFAULT_RECIPE.upscaleEnhancement,
    customWidth: typeof recipe.customWidth === "number" ? clamp(recipe.customWidth, 16, 7680) : DEFAULT_RECIPE.customWidth,
    customHeight: typeof recipe.customHeight === "number" ? clamp(recipe.customHeight, 16, 7680) : DEFAULT_RECIPE.customHeight,
    trimStart: typeof recipe.trimStart === "number" ? Math.max(0, recipe.trimStart) : DEFAULT_RECIPE.trimStart,
    rotate: rotateValue,
    textOverlays: Array.isArray(recipe.textOverlays) ? recipe.textOverlays.map(sanitizeTextOverlay) : [],
    ...(() => {
      const watermark = resolveWatermark(recipe);
      return {
        watermarkText: watermark.text,
        watermarkFont: watermark.font.name,
        watermarkModel: watermark.model,
        watermarkSize: watermark.size,
        watermarkOpacity: watermark.opacity,
        watermarkPosition: watermark.position,
        watermarkMargin: watermark.margin,
      };
    })(),
  };
}

export function getStoredSoundPreference(storage: Pick<Storage, "getItem">): boolean {
  return storage.getItem(SOUND_PREF_KEY) === "true";
}

export function loadPersistedRecipe(
  storage: Pick<Storage, "getItem">,
  fallback: EditRecipe
): EditRecipe {
  const raw = storage.getItem(RECIPE_STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (isValidRecipe(parsed)) {
        return migrateRecipe(parsed);
      }
    } catch {
      // fall through to legacy state
    }
  }

  const legacy = storage.getItem(LEGACY_SETTINGS_KEY);
  if (legacy) {
    try {
      const parsed = JSON.parse(legacy);
      return migrateRecipe({
        preset: parsed.preset ?? fallback.preset,
        quality: parsed.quality ?? fallback.quality,
        speed: parsed.speed ?? fallback.speed,
        customWidth: Number.isFinite(Number(parsed.customWidth)) ? Number(parsed.customWidth) : fallback.customWidth,
        customHeight: Number.isFinite(Number(parsed.customHeight)) ? Number(parsed.customHeight) : fallback.customHeight,
      });
    } catch {
      // ignore malformed legacy data
    }
  }

  return fallback;
}

export function loadOverlayState(
  storage: Pick<Storage, "getItem">,
  fallback: OverlayEditorState
): OverlayEditorState {
  const raw = storage.getItem(EDITOR_STATE_KEY);
  if (!raw) return fallback;

  try {
    const parsed = JSON.parse(raw) as OverlayEditorState & { recipe?: unknown };
    const positions: OverlayPosition[] = ["top-left", "top-right", "bottom-left", "bottom-right"];
    const overlayPosition = positions.includes(parsed.overlayPosition as OverlayPosition)
      ? parsed.overlayPosition as OverlayPosition
      : fallback.overlayPosition ?? "bottom-right";
    const legacyX = overlayPosition.endsWith("left") ? 12 : 88;
    const legacyY = overlayPosition.startsWith("top") ? 12 : 88;
    return {
      overlayPosition,
      overlaySize: typeof parsed.overlaySize === "number" ? parsed.overlaySize : fallback.overlaySize,
      overlayOpacity: typeof parsed.overlayOpacity === "number" ? parsed.overlayOpacity : fallback.overlayOpacity,
      overlayX: typeof parsed.overlayX === "number" && isFinite(parsed.overlayX) ? clamp(parsed.overlayX, 0, 100) : fallback.overlayX ?? legacyX,
      overlayY: typeof parsed.overlayY === "number" && isFinite(parsed.overlayY) ? clamp(parsed.overlayY, 0, 100) : fallback.overlayY ?? legacyY,
    };
  } catch {
    return fallback;
  }
}

export function persistRecipe(storage: Pick<Storage, "setItem" | "removeItem">, recipe: EditRecipe) {
  storage.setItem(RECIPE_STORAGE_KEY, JSON.stringify(recipe));
  storage.removeItem(LEGACY_SETTINGS_KEY);
}

export function persistSoundPreference(storage: Pick<Storage, "setItem">, soundOnCompletion: boolean) {
  storage.setItem(SOUND_PREF_KEY, String(soundOnCompletion));
}

export function persistOverlayState(storage: Pick<Storage, "setItem">, overlay: OverlayEditorState) {
  storage.setItem(
    EDITOR_STATE_KEY,
    JSON.stringify({
      overlayPosition: overlay.overlayPosition,
      overlaySize: overlay.overlaySize,
      overlayOpacity: overlay.overlayOpacity,
      overlayX: overlay.overlayX,
      overlayY: overlay.overlayY,
    })
  );
}
