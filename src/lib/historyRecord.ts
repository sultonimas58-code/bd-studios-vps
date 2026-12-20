import { deepEqual, type EditState } from "@/lib/editHistory";
import type { SourceInfo } from "@/lib/project";

/**
 * The undo/redo stack of the last session, stored on the device next to the
 * project record so reopening the app restores the edits *and* the steps
 * that produced them. Only written in editions that keep browser history
 * (the Android build), never on the stateless web edition.
 */
export const HISTORY_STORAGE_KEY = "reframe:history";

/** Enough steps to undo a whole editing session without filling storage. */
export const HISTORY_RECORD_LIMIT = 40;

interface StoredHistoryRecord {
  source: Pick<SourceInfo, "name" | "size"> | null;
  past: EditState[];
  present: EditState;
  future: EditState[];
}

function stripTransient(edit: EditState): EditState {
  return {
    ...edit,
    recipe: {
      ...edit.recipe,
      textOverlays: edit.recipe.textOverlays.map(({ fontPath: _fontPath, ...rest }) => rest),
    },
  };
}

/**
 * Snapshots come from `EditState`, whose recipe intentionally drops
 * `soundOnCompletion`, so the full recipe validator can't be used here.
 * Anything unreadable is discarded rather than restored.
 */
/** `null` and `undefined` mean the same thing here, so drop both before comparing. */
function cleanValue(value: unknown): unknown {
  if (value === null) return undefined;
  if (Array.isArray(value)) return value.map(cleanValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      const cleaned = cleanValue(val);
      if (cleaned !== undefined) out[key] = cleaned;
    }
    return out;
  }
  return value;
}

function normalize(edit: EditState): EditState {
  return cleanValue(JSON.parse(JSON.stringify(stripTransient(edit)))) as EditState;
}

function isValidEdit(value: unknown): value is EditState {
  if (!value || typeof value !== "object") return false;
  const edit = value as Partial<EditState>;
  const recipe = edit.recipe as Partial<EditState["recipe"]> | undefined;
  const overlay = edit.imageOverlay as Partial<EditState["imageOverlay"]> | undefined;
  return (
    !!recipe &&
    typeof recipe === "object" &&
    Array.isArray(recipe.textOverlays) &&
    typeof recipe.version === "number" &&
    typeof recipe.speed === "number" &&
    !!overlay &&
    typeof overlay === "object" &&
    typeof overlay.size === "number" &&
    typeof overlay.opacity === "number"
  );
}

function sourceMatches(
  saved: StoredHistoryRecord["source"],
  source: Pick<SourceInfo, "name" | "size">
): boolean {
  return !!saved && saved.name === source.name && saved.size === source.size;
}

export function saveHistoryRecord(
  storage: Pick<Storage, "setItem">,
  history: { past: EditState[]; present: EditState; future: EditState[] },
  source: Pick<SourceInfo, "name" | "size">
): void {
  const record: StoredHistoryRecord = {
    source: { name: source.name, size: source.size },
    past: history.past.slice(-HISTORY_RECORD_LIMIT).map(stripTransient),
    present: stripTransient(history.present),
    future: history.future.slice(0, HISTORY_RECORD_LIMIT).map(stripTransient),
  };
  storage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(record));
}

/**
 * Returns the saved stack only when it belongs to the same source video and
 * its `present` snapshot is the edit that was restored from the project
 * record; otherwise the stack would undo into unrelated settings.
 */
export function loadHistoryRecord(
  storage: Pick<Storage, "getItem" | "removeItem">,
  source: Pick<SourceInfo, "name" | "size">,
  restored: EditState
): { past: EditState[]; present: EditState; future: EditState[] } | null {
  let raw: string | null;
  try {
    raw = storage.getItem(HISTORY_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<StoredHistoryRecord>;
    if (!sourceMatches(parsed.source ?? null, source)) return null;
    if (!Array.isArray(parsed.past) || !Array.isArray(parsed.future) || !isValidEdit(parsed.present)) {
      throw new Error("malformed history");
    }
    if (!deepEqual(normalize(parsed.present), normalize(restored))) return null;
    return {
      past: parsed.past.filter(isValidEdit).map(stripTransient).slice(-HISTORY_RECORD_LIMIT),
      present: stripTransient(parsed.present),
      future: parsed.future.filter(isValidEdit).map(stripTransient).slice(0, HISTORY_RECORD_LIMIT),
    };
  } catch {
    try {
      storage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // ignore
    }
    return null;
  }
}

export function clearHistoryRecord(storage: Pick<Storage, "removeItem">): void {
  try {
    storage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // ignore
  }
}
