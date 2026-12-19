import { describe, expect, it } from 'vitest';
import {
  QA_COMPARE_THRESHOLDS,
  averageRegion,
  compareImages,
  imageStatistics,
} from '../../src/cli/qa-compare.js';
import type { QaRgbaImage } from '../../src/cli/qa-compare.js';

function solid(
  width: number,
  height: number,
  rgba: readonly [number, number, number, number],
): { width: number; height: number; data: Uint8ClampedArray } {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < data.length; index += 4) {
    data[index] = rgba[0];
    data[index + 1] = rgba[1];
    data[index + 2] = rgba[2];
    data[index + 3] = rgba[3];
  }
  return { width, height, data };
}

describe('QA visual comparison', () => {
  it('uses documented default thresholds', () => {
    expect(QA_COMPARE_THRESHOLDS).toEqual({
      pixelDifference: 12,
      maxChangedRatio: 0.03,
      maxMeanDifference: 3,
    });
  });

  it('passes identical images with zero metrics', () => {
    const image = solid(8, 8, [40, 80, 120, 255]);
    const comparison = compareImages(image, image);
    expect(comparison.passed).toBe(true);
    expect(comparison.failures).toEqual([]);
    expect(comparison.metrics).toEqual({
      changedPixels: 0,
      totalPixels: 64,
      changedRatio: 0,
      meanDifference: 0,
      maxChannelDifference: 0,
    });
  });

  it('passes a small local change within the thresholds', () => {
    const reference = solid(10, 10, [100, 100, 100, 255]);
    const actual = solid(10, 10, [100, 100, 100, 255]);
    actual.data[0] = 130;
    const comparison = compareImages(reference, actual);
    expect(comparison.passed).toBe(true);
    expect(comparison.failures).toEqual([]);
    expect(comparison.metrics.changedPixels).toBe(1);
    expect(comparison.metrics.changedRatio).toBeCloseTo(0.01, 6);
    expect(comparison.metrics.maxChannelDifference).toBe(30);
  });

  it('fails when too many pixels change', () => {
    const reference = solid(10, 10, [100, 100, 100, 255]);
    const actual = solid(10, 10, [100, 100, 100, 255]);
    for (let pixel = 0; pixel < 5; pixel += 1) {
      const offset = pixel * 4;
      actual.data[offset] = 200;
      actual.data[offset + 1] = 200;
      actual.data[offset + 2] = 200;
    }
    const comparison = compareImages(reference, actual);
    expect(comparison.passed).toBe(false);
    expect(comparison.metrics.changedPixels).toBe(5);
    expect(comparison.metrics.changedRatio).toBeCloseTo(0.05, 6);
    expect(comparison.metrics.meanDifference).toBeCloseTo(5, 6);
    expect(comparison.metrics.maxChannelDifference).toBe(100);
    expect(comparison.failures).toHaveLength(2);
    expect(comparison.failures[0]).toContain('changed pixel ratio 5.00% exceeds 3.00%');
    expect(comparison.failures[1]).toContain('mean channel difference 5.000 exceeds 3.000');
  });

  it('fails when the mean difference changes with no pixel over the pixel threshold', () => {
    const reference = solid(10, 10, [100, 100, 100, 255]);
    const actual = solid(10, 10, [105, 105, 105, 255]);
    const comparison = compareImages(reference, actual);
    expect(comparison.passed).toBe(false);
    expect(comparison.metrics.changedPixels).toBe(0);
    expect(comparison.metrics.changedRatio).toBe(0);
    expect(comparison.metrics.meanDifference).toBeCloseTo(5, 6);
    expect(comparison.failures).toHaveLength(1);
    expect(comparison.failures[0]).toContain('mean channel difference');
  });

  it('honors custom thresholds', () => {
    const reference = solid(10, 10, [100, 100, 100, 255]);
    const actual = solid(10, 10, [105, 105, 105, 255]);
    expect(compareImages(reference, actual, { pixelDifference: 6, maxChangedRatio: 0.5, maxMeanDifference: 10 }).passed).toBe(true);
    expect(compareImages(reference, actual, { pixelDifference: 12, maxChangedRatio: 0.03, maxMeanDifference: 4 }).passed).toBe(false);
    expect(compareImages(reference, actual, { pixelDifference: 4, maxChangedRatio: 0.03, maxMeanDifference: 10 }).passed).toBe(false);
  });

  it('rejects mismatched sizes and invalid image buffers', () => {
    const small = solid(4, 4, [0, 0, 0, 255]);
    const large = solid(4, 5, [0, 0, 0, 255]);
    expect(() => compareImages(small, large)).toThrow(/different sizes/);
    expect(() => compareImages(solid(0, 0, [0, 0, 0, 255]), solid(0, 0, [0, 0, 0, 255]))).toThrow(/zero pixels/);
    const short = { width: 2, height: 2, data: new Uint8ClampedArray(4) };
    expect(() => compareImages(short, short)).toThrow(/shorter than/);
  });
});

describe('QA image statistics', () => {
  it('computes mean channels, luminance, and variance', () => {
    const image: QaRgbaImage = {
      width: 2,
      height: 2,
      data: new Uint8ClampedArray([
        255, 0, 0, 255,
        0, 255, 0, 255,
        0, 0, 255, 255,
        255, 255, 255, 255,
      ]),
    };
    const stats = imageStatistics(image);
    expect(stats.meanR).toBeCloseTo(127.5, 6);
    expect(stats.meanG).toBeCloseTo(127.5, 6);
    expect(stats.meanB).toBeCloseTo(127.5, 6);
    const lumas = [
      0.2126 * 255,
      0.7152 * 255,
      0.0722 * 255,
      255,
    ];
    const meanLuma = lumas.reduce((sum, value) => sum + value, 0) / 4;
    const variance = lumas.reduce((sum, value) => sum + value * value, 0) / 4 - meanLuma * meanLuma;
    expect(stats.meanLuma).toBeCloseTo(meanLuma, 6);
    expect(stats.variance).toBeCloseTo(variance, 6);
  });

  it('returns zero statistics for an empty image', () => {
    expect(imageStatistics({ width: 0, height: 0, data: new Uint8ClampedArray(0) })).toEqual({
      meanR: 0,
      meanG: 0,
      meanB: 0,
      meanLuma: 0,
      variance: 0,
    });
  });

  it('averages a clamped region around a pixel', () => {
    const image: QaRgbaImage = {
      width: 2,
      height: 2,
      data: new Uint8ClampedArray([
        255, 0, 0, 255,
        0, 255, 0, 255,
        0, 0, 255, 255,
        255, 255, 255, 255,
      ]),
    };
    const corner = averageRegion(image, 0, 0, 0);
    expect(corner).toEqual({ r: 255, g: 0, b: 0, a: 255 });
    const all = averageRegion(image, 0, 0, 10);
    expect(all.r).toBeCloseTo(127.5, 6);
    expect(all.g).toBeCloseTo(127.5, 6);
    expect(all.b).toBeCloseTo(127.5, 6);
    expect(all.a).toBe(255);
    const single = averageRegion(image, 1, 1, 0);
    expect(single).toEqual({ r: 255, g: 255, b: 255, a: 255 });
  });
});
