import { describe, it, expect } from "vitest";
import { capTo1080p, getPresetById, isWithin1080p, PRESETS } from "../presets";

describe('getPresetById', () => {
  it('returns correct preset for valid id', () => {
    const preset = getPresetById('vertical-9-16');
    // Using platform since label is '9 : 16'
    expect(preset?.platform).toBe('Reels · TikTok · Shorts');
  });

  it('returns undefined for invalid id', () => {
    expect(getPresetById('invalid-id')).toBeUndefined();
  });

  it('all presets have required fields', () => {
    PRESETS.forEach(p => {
      expect(p.id).toBeTruthy();
      expect(p.width).toBeGreaterThan(0);
      expect(p.height).toBeGreaterThan(0);
      expect(p.label).toBeTruthy();
      expect(p.platform).toBeTruthy();
    });
  });

  it('returns custom preset correctly', () => {
    const preset = getPresetById('custom');
    expect(preset?.id).toBe('custom');
    expect(preset?.label).toBe('Custom');
  });

  it('keeps every preset inside the 1080p landscape/portrait envelope', () => {
    expect(PRESETS.every((preset) => isWithin1080p(preset.width, preset.height))).toBe(true);
    expect(PRESETS.some((preset) => /2K|4K/i.test(preset.label))).toBe(false);
  });

  it('allows standard Full HD orientations and rejects larger custom shapes', () => {
    expect(isWithin1080p(1920, 1080)).toBe(true);
    expect(isWithin1080p(1080, 1920)).toBe(true);
    expect(isWithin1080p(1440, 1440)).toBe(false);
    expect(isWithin1080p(2560, 1440)).toBe(false);
  });

  it('caps oversized dimensions while preserving aspect ratio', () => {
    expect(capTo1080p(3840, 2160)).toEqual({ width: 1920, height: 1080 });
    expect(capTo1080p(1080, 1920)).toEqual({ width: 1080, height: 1920 });
  });
});
