import type { QaCompareThresholds, QaVisualMetrics } from './qa-types.js';

/** Pixels of an RGBA image used by the visual comparison helpers. */
export interface QaRgbaImage {
  /** Image width in pixels. */
  readonly width: number;
  /** Image height in pixels. */
  readonly height: number;
  /** Row-major RGBA bytes, four values per pixel. */
  readonly data: Uint8ClampedArray | readonly number[];
}

/** Default visual regression comparison thresholds. */
export const QA_COMPARE_THRESHOLDS: QaCompareThresholds = {
  pixelDifference: 12,
  maxChangedRatio: 0.03,
  maxMeanDifference: 3,
};

/** Mean colors and luminance variance of an RGBA image. */
export interface QaImageStatistics {
  /** Mean red channel value, 0 to 255. */
  readonly meanR: number;
  /** Mean green channel value, 0 to 255. */
  readonly meanG: number;
  /** Mean blue channel value, 0 to 255. */
  readonly meanB: number;
  /** Mean luminance, 0 to 255. */
  readonly meanLuma: number;
  /** Luminance variance. */
  readonly variance: number;
}

/** Result of comparing an actual frame against a reference frame. */
export interface QaImageComparison {
  /** Difference metrics. */
  readonly metrics: QaVisualMetrics;
  /** True when every threshold is satisfied. */
  readonly passed: boolean;
  /** One-line descriptions of the failed thresholds; empty when passed. */
  readonly failures: readonly string[];
}

function formatPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(2)}%`;
}

/**
 * Compares an actual RGBA frame against a reference frame.
 * Throws when the image sizes differ.
 */
export function compareImages(
  reference: QaRgbaImage,
  actual: QaRgbaImage,
  thresholds: QaCompareThresholds = QA_COMPARE_THRESHOLDS,
): QaImageComparison {
  if (reference.width !== actual.width || reference.height !== actual.height) {
    throw new Error(
      `Cannot compare images with different sizes: reference ${String(reference.width)}x${String(reference.height)}, actual ${String(actual.width)}x${String(actual.height)}.`,
    );
  }
  const totalPixels = reference.width * reference.height;
  if (totalPixels === 0) {
    throw new Error('Cannot compare images with zero pixels.');
  }
  const expectedLength = totalPixels * 4;
  if (reference.data.length < expectedLength || actual.data.length < expectedLength) {
    throw new Error('Image data is shorter than width * height * 4.');
  }
  let changedPixels = 0;
  let sumDifference = 0;
  let maxChannelDifference = 0;
  for (let index = 0; index < expectedLength; index += 4) {
    const dr = Math.abs((reference.data[index] ?? 0) - (actual.data[index] ?? 0));
    const dg = Math.abs((reference.data[index + 1] ?? 0) - (actual.data[index + 1] ?? 0));
    const db = Math.abs((reference.data[index + 2] ?? 0) - (actual.data[index + 2] ?? 0));
    const maximum = Math.max(dr, dg, db);
    if (maximum > thresholds.pixelDifference) changedPixels += 1;
    sumDifference += dr + dg + db;
    if (maximum > maxChannelDifference) maxChannelDifference = maximum;
  }
  const metrics: QaVisualMetrics = {
    changedPixels,
    totalPixels,
    changedRatio: changedPixels / totalPixels,
    meanDifference: sumDifference / totalPixels / 3,
    maxChannelDifference,
  };
  const failures: string[] = [];
  if (metrics.changedRatio > thresholds.maxChangedRatio) {
    failures.push(
      `changed pixel ratio ${formatPercent(metrics.changedRatio)} exceeds ${formatPercent(thresholds.maxChangedRatio)}`,
    );
  }
  if (metrics.meanDifference > thresholds.maxMeanDifference) {
    failures.push(
      `mean channel difference ${metrics.meanDifference.toFixed(3)} exceeds ${thresholds.maxMeanDifference.toFixed(3)}`,
    );
  }
  return { metrics, passed: failures.length === 0, failures };
}

/** Returns mean colors and luminance statistics for an RGBA image. */
export function imageStatistics(image: QaRgbaImage): QaImageStatistics {
  const totalPixels = image.width * image.height;
  if (totalPixels === 0) {
    return { meanR: 0, meanG: 0, meanB: 0, meanLuma: 0, variance: 0 };
  }
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumLuma = 0;
  let sumSquares = 0;
  for (let index = 0; index < totalPixels * 4; index += 4) {
    const r = image.data[index] ?? 0;
    const g = image.data[index + 1] ?? 0;
    const b = image.data[index + 2] ?? 0;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sumR += r;
    sumG += g;
    sumB += b;
    sumLuma += luma;
    sumSquares += luma * luma;
  }
  const meanLuma = sumLuma / totalPixels;
  return {
    meanR: sumR / totalPixels,
    meanG: sumG / totalPixels,
    meanB: sumB / totalPixels,
    meanLuma,
    variance: Math.max(0, sumSquares / totalPixels - meanLuma * meanLuma),
  };
}

/**
 * Averages the RGBA values in a square region around a pixel.
 * The region is clamped to the image bounds.
 */
export function averageRegion(
  image: QaRgbaImage,
  centerX: number,
  centerY: number,
  halfSize = 3,
): { readonly r: number; readonly g: number; readonly b: number; readonly a: number } {
  const minX = Math.max(0, Math.floor(centerX) - halfSize);
  const maxX = Math.min(image.width - 1, Math.floor(centerX) + halfSize);
  const minY = Math.max(0, Math.floor(centerY) - halfSize);
  const maxY = Math.min(image.height - 1, Math.floor(centerY) + halfSize);
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumA = 0;
  let count = 0;
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const offset = (y * image.width + x) * 4;
      sumR += image.data[offset] ?? 0;
      sumG += image.data[offset + 1] ?? 0;
      sumB += image.data[offset + 2] ?? 0;
      sumA += image.data[offset + 3] ?? 0;
      count += 1;
    }
  }
  if (count === 0) return { r: 0, g: 0, b: 0, a: 0 };
  return { r: sumR / count, g: sumG / count, b: sumB / count, a: sumA / count };
}
