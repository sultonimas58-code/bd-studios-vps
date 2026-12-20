/** Bounded brightness and contrast suggestions for automatic color adjustment. */
export interface AutoAdjustResult {
  /** Additive luminance offset, bounded to [-0.4, 0.4]. */
  brightness: number;
  /** Contrast multiplier, bounded to [0.8, 1.2]. */
  contrast: number;
}

const BRIGHTNESS_MIN = -0.4;
const BRIGHTNESS_MAX = 0.4;
const CONTRAST_MIN = 0.8;
const CONTRAST_MAX = 1.2;
const NEUTRAL: AutoAdjustResult = { brightness: 0, contrast: 1 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Return a linearly interpolated quantile from an already sorted array. */
function quantile(sorted: readonly number[], fraction: number): number {
  const position = (sorted.length - 1) * fraction;
  const lowerIndex = Math.floor(position);
  const upperIndex = Math.ceil(position);
  const portion = position - lowerIndex;
  const lower = sorted[lowerIndex] ?? 0;
  const upper = sorted[upperIndex] ?? lower;
  return lower * (1 - portion) + upper * portion;
}

/**
 * Suggest conservative brightness and contrast corrections from luminance data.
 *
 * Samples are normalized grayscale/luminance values in the range [0, 1]. Values
 * outside that range are clamped; non-finite values are ignored. The median
 * estimates overall exposure, while the interquartile range limits the effect
 * of isolated highlights, shadows, and other outliers. Empty (or wholly
 * non-finite) input returns neutral settings. The function is pure and does not
 * mutate the input array.
 *
 * Brightness is an additive offset in [-0.4, 0.4] and contrast is a multiplier
 * in [0.8, 1.2]. Saturation and sharpness are intentionally not estimated.
 *
 * @param luminanceSamples Normalized luminance or gray samples in [0, 1].
 * @returns Bounded brightness and contrast suggestions.
 */
export function autoAdjustColor(luminanceSamples: readonly number[]): AutoAdjustResult {
  const samples = luminanceSamples
    .filter(Number.isFinite)
    .map((sample) => clamp(sample, 0, 1))
    .sort((a, b) => a - b);

  if (samples.length === 0) return { ...NEUTRAL };

  const median = quantile(samples, 0.5);
  const interquartileRange = quantile(samples, 0.75) - quantile(samples, 0.25);

  // Avoid inventing contrast in a nearly uniform field, then smoothly increase
  // confidence across an IQR of 0.02–0.12 instead of jumping at a cutoff.
  const contrastTarget = clamp(1 + (0.5 - 2 * interquartileRange) * 0.25, CONTRAST_MIN, CONTRAST_MAX);
  const contrastConfidence = clamp((interquartileRange - 0.02) / 0.1, 0, 1);
  const contrast = clamp(1 + (contrastTarget - 1) * contrastConfidence, CONTRAST_MIN, CONTRAST_MAX);

  // Account for the contrast pivot at mid-gray, then make only a partial
  // exposure correction so an automatic pass remains deliberately subtle.
  const brightness = clamp((0.5 - median) * contrast * 0.45, BRIGHTNESS_MIN, BRIGHTNESS_MAX);

  return {
    brightness: Number(brightness.toFixed(4)),
    contrast: Number(contrast.toFixed(4)),
  };
}
