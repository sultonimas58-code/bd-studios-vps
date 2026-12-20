export interface Preset {
  id: string;
  label: string;
  platform: string; // short platform label shown under the ratio visual
  width: number;
  height: number;
}

export const PRESETS: Preset[] = [
  { id: "sd-480p",             label: "480p",      platform: "854 × 480 · SD",             width: 854,   height: 480  },
  { id: "hd-720p",             label: "720p",      platform: "1280 × 720 · HD",            width: 1280,  height: 720  },
  { id: "fullhd-1080p",        label: "1080p",     platform: "1920 × 1080 · Full HD",      width: 1920,  height: 1080 },
  { id: "vertical-9-16",       label: "9 : 16",    platform: "Reels · TikTok · Shorts",     width: 1080,  height: 1920 },
  { id: "instagram-4-5",      label: "4 : 5",     platform: "Instagram Feed",            width: 1080,  height: 1350 },
  { id: "square-1-1",         label: "1 : 1",     platform: "Square",                    width: 1080,  height: 1080 },
  { id: "landscape-16-9",     label: "16 : 9",    platform: "YouTube · Landscape",       width: 1920,  height: 1080 },
  { id: "twitter-hd",         label: "16 : 9",    platform: "Twitter / X",               width: 1280,  height: 720  },
  { id: "ultrawide-21-9",     label: "21 : 9",    platform: "Ultrawide · Full HD max",   width: 1920,  height: 824  },
  { id: "instagram-panoramic",label: "47 : 10",   platform: "IG Panoramic · Full HD max",width: 1920,  height: 408  },
  { id: "portrait-3-4",       label: "3 : 4",     platform: "Portrait",                  width: 1080,  height: 1440 },
  { id: "cinema-scope",       label: "2.39 : 1",  platform: "Anamorphic · Full HD max",  width: 1920,  height: 804  },
  { id: "dci-2k",             label: "17 : 9",   platform: "17 : 9 · Full HD max",      width: 1920,  height: 1016 },
  { id: "custom",             label: "Custom",    platform: "Set your own",              width: 1920,  height: 1080 },
];

export const MAX_1080P_LONG_EDGE = 1920;
export const MAX_1080P_SHORT_EDGE = 1080;

/** Full HD cap for landscape, portrait, square, and custom output sizes. */
export function isWithin1080p(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 16 || height < 16) return false;
  const evenWidth = Math.round(width / 2) * 2;
  const evenHeight = Math.round(height / 2) * 2;
  return Math.max(evenWidth, evenHeight) <= MAX_1080P_LONG_EDGE && Math.min(evenWidth, evenHeight) <= MAX_1080P_SHORT_EDGE;
}

/** Caps oversized dimensions to the Full HD envelope while preserving aspect ratio. */
export function capTo1080p(width: number, height: number): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 1920, height: 1080 };
  }
  const scale = Math.min(
    1,
    MAX_1080P_LONG_EDGE / Math.max(width, height),
    MAX_1080P_SHORT_EDGE / Math.min(width, height),
  );
  return {
    width: Math.max(16, Math.floor((width * scale) / 2) * 2),
    height: Math.max(16, Math.floor((height * scale) / 2) * 2),
  };
}

/** Returns the preset matching the given ID, or undefined if no match is found. */
export function getPresetById(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}
