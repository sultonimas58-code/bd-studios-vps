import { describe, expect, it } from "vitest";
import { autoAdjustColor } from "../autoAdjust";

describe("autoAdjustColor", () => {
  it("leaves neutral gray footage near neutral", () => {
    expect(autoAdjustColor([0.48, 0.49, 0.5, 0.51, 0.52])).toEqual({ brightness: 0, contrast: 1 });
  });

  it("brightens dark input conservatively", () => {
    const result = autoAdjustColor([0.12, 0.16, 0.19, 0.2, 0.23, 0.26]);

    expect(result.brightness).toBeGreaterThan(0);
    expect(result.brightness).toBeLessThanOrEqual(0.4);
    expect(result.contrast).toBeGreaterThanOrEqual(0.8);
    expect(result.contrast).toBeLessThanOrEqual(1.2);
  });

  it("does not push bright or clipped input brighter", () => {
    const result = autoAdjustColor([0.88, 0.92, 0.96, 0.99, 1, 1]);

    expect(result.brightness).toBeLessThan(0);
    expect(result.brightness).toBeGreaterThanOrEqual(-0.4);
    expect(result.contrast).toBeGreaterThanOrEqual(0.8);
    expect(result.contrast).toBeLessThanOrEqual(1.2);
  });

  it("limits the influence of isolated extreme samples", () => {
    const typical = Array.from({ length: 20 }, (_, index) => 0.42 + (index % 10) * 0.015);
    const baseline = autoAdjustColor(typical);
    const withOutliers = autoAdjustColor([0, ...typical, 1]);

    expect(withOutliers.brightness).toBeCloseTo(baseline.brightness, 2);
    expect(withOutliers.contrast).toBeCloseTo(baseline.contrast, 2);
  });

  it("transitions contrast smoothly around low-variance footage", () => {
    const samplesWithIqr = (iqr: number) => [0.4, 0.4 + iqr / 2, 0.4 + iqr, 0.4 + iqr * 1.5, 0.4 + iqr * 2];
    const below = autoAdjustColor(samplesWithIqr(0.039)).contrast;
    const above = autoAdjustColor(samplesWithIqr(0.04)).contrast;

    expect(Math.abs(above - below)).toBeLessThan(0.005);
  });

  it("returns neutral settings for empty input", () => {
    expect(autoAdjustColor([])).toEqual({ brightness: 0, contrast: 1 });
  });

  it("ignores non-finite samples and returns neutral when none are usable", () => {
    expect(autoAdjustColor([0.1, Number.NaN, Number.POSITIVE_INFINITY, 0.2])).toEqual(
      autoAdjustColor([0.1, 0.2]),
    );
    expect(autoAdjustColor([Number.NaN, Number.NEGATIVE_INFINITY])).toEqual({ brightness: 0, contrast: 1 });
  });

  it("clamps samples and keeps both outputs within their documented bounds", () => {
    const result = autoAdjustColor([-2, 0, 0.2, 1, 4]);

    expect(result.brightness).toBeGreaterThanOrEqual(-0.4);
    expect(result.brightness).toBeLessThanOrEqual(0.4);
    expect(result.contrast).toBeGreaterThanOrEqual(0.8);
    expect(result.contrast).toBeLessThanOrEqual(1.2);
    expect(result).not.toHaveProperty("saturation");
    expect(result).not.toHaveProperty("sharpness");
  });
});
