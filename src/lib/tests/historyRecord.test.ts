import { describe, it, expect } from "vitest";
import { createHistory, historyReducer, type EditState } from "@/lib/editHistory";
import { toEditState } from "@/lib/project";
import { DEFAULT_RECIPE } from "@/lib/constants";
import {
  HISTORY_RECORD_LIMIT,
  HISTORY_STORAGE_KEY,
  clearHistoryRecord,
  loadHistoryRecord,
  saveHistoryRecord,
} from "@/lib/historyRecord";

const source = { name: "clip.mp4", size: 2048 };
const base = toEditState(DEFAULT_RECIPE);

function withBrightness(edit: EditState, brightness: number): EditState {
  return { ...edit, recipe: { ...edit.recipe, brightness } };
}

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    dump: () => data,
  };
}

describe("history record", () => {
  it("restores the undo/redo stack for the same source and snapshot", () => {
    const storage = memoryStorage();
    const history = {
      past: [base, withBrightness(base, 0.2)],
      present: withBrightness(base, 0.4),
      future: [],
    };
    saveHistoryRecord(storage, history, source);

    const loaded = loadHistoryRecord(storage, source, history.present);
    expect(loaded).not.toBeNull();
    expect(loaded!.past).toHaveLength(2);
    expect(loaded!.present.recipe.brightness).toBe(0.4);
  });

  it("ignores a stack that belongs to another video", () => {
    const storage = memoryStorage();
    saveHistoryRecord(
      storage,
      { past: [base], present: withBrightness(base, 0.3), future: [] },
      source
    );
    expect(loadHistoryRecord(storage, { name: "other.mp4", size: 1 }, withBrightness(base, 0.3))).toBeNull();
  });

  it("ignores a stack whose present snapshot no longer matches the project", () => {
    const storage = memoryStorage();
    saveHistoryRecord(
      storage,
      { past: [base], present: withBrightness(base, 0.3), future: [] },
      source
    );
    expect(loadHistoryRecord(storage, source, withBrightness(base, 0.9))).toBeNull();
  });

  it("treats a missing field and a null field as the same snapshot", () => {
    const storage = memoryStorage();
    saveHistoryRecord(
      storage,
      { past: [base], present: { ...base, recipe: { ...base.recipe, crop: null } }, future: [] },
      source
    );
    const restored = { ...base, recipe: { ...base.recipe } } as EditState;
    delete (restored.recipe as Partial<EditState["recipe"]>).crop;
    expect(loadHistoryRecord(storage, source, restored)).not.toBeNull();
  });

  it("bounds how many steps are kept", () => {
    const storage = memoryStorage();
    const past = Array.from({ length: HISTORY_RECORD_LIMIT + 20 }, (_, i) => withBrightness(base, i / 100));
    saveHistoryRecord(storage, { past, present: withBrightness(base, 0.5), future: [] }, source);
    const loaded = loadHistoryRecord(storage, source, withBrightness(base, 0.5));
    expect(loaded!.past).toHaveLength(HISTORY_RECORD_LIMIT);
  });

  it("drops malformed records instead of crashing", () => {
    const storage = memoryStorage({ [HISTORY_STORAGE_KEY]: "{not json" });
    expect(loadHistoryRecord(storage, source, base)).toBeNull();
    expect(storage.getItem(HISTORY_STORAGE_KEY)).toBeNull();
  });

  it("clears the record on request", () => {
    const storage = memoryStorage();
    saveHistoryRecord(storage, { past: [], present: base, future: [] }, source);
    clearHistoryRecord(storage);
    expect(storage.getItem(HISTORY_STORAGE_KEY)).toBeNull();
  });
});

describe("history reducer hydrate", () => {
  it("replaces the stack with the saved one", () => {
    const restored = historyReducer(createHistory(base), {
      type: "hydrate",
      past: [withBrightness(base, 0.1)],
      present: withBrightness(base, 0.2),
      future: [withBrightness(base, 0.3)],
    });
    expect(restored.past).toHaveLength(1);
    expect(restored.present.recipe.brightness).toBe(0.2);
    expect(restored.future).toHaveLength(1);
    expect(restored.lastKey).toBeNull();
  });
});
