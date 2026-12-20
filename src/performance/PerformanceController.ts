import type { QualityPreset } from '../pipeline/types.js';
import type { PerformanceAction, PerformanceFrameStats } from './types.js';
import type {
  ResolvedAdaptiveQuality,
  ResolvedDynamicResolution,
  ResolvedPerformanceOptions,
} from './validation.js';

const QUALITY_ORDER: readonly QualityPreset[] = ['low', 'medium', 'high', 'ultra', 'cinematic'];
const SAMPLE_WINDOW = 120;
const EMA_ALPHA = 0.2;
const STRONG_HEADROOM_FACTOR = 0.8;
const RECOVERY_FRAMES = 600;
const MAX_RECOVERY_MULTIPLIER = 8;

/** Result of a controller configuration change. */
export interface ControllerChange {
  readonly quality: QualityPreset;
  readonly previousQuality: QualityPreset;
  readonly renderScale: number;
  readonly previousRenderScale: number;
}

/** Result of one controller sample. */
export interface ControllerAction {
  readonly action: PerformanceAction;
  readonly quality: QualityPreset;
  readonly previousQuality: QualityPreset;
  readonly renderScale: number;
  readonly previousRenderScale: number;
}

function qualityIndex(quality: QualityPreset): number {
  const index = QUALITY_ORDER.indexOf(quality);
  return index < 0 ? QUALITY_ORDER.length - 1 : index;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * Pure adaptive quality and dynamic resolution logic. It uses an exponential
 * moving average, a hysteresis band, consecutive-frame counters, and a cooldown
 * after every change so frame-time noise cannot cause oscillation.
 */
export class PerformanceController {
  private config: ResolvedPerformanceOptions;
  private quality: QualityPreset;
  private renderScale = 1;
  private emaMs = 0;
  private hasSample = false;
  private dynamicSlow = 0;
  private dynamicFast = 0;
  private adaptiveSlow = 0;
  private adaptiveFast = 0;
  private cooldown = 0;
  private samples = 0;
  private totalSamples = 0;
  private readonly downshiftCounts = new Map<string, number>();
  private readonly lastDownshiftSamples = new Map<string, number>();
  private sumMs = 0;
  private minMs = Number.POSITIVE_INFINITY;
  private maxMs = 0;
  private readonly window: number[] = [];
  private qualityChanges = 0;
  private resolutionChanges = 0;
  private lastAction: PerformanceAction = 'none';
  private lastFrameMs = 0;

  constructor(config: ResolvedPerformanceOptions, initialQuality: QualityPreset = 'high') {
    this.config = config;
    this.quality = initialQuality;
  }

  getConfig(): ResolvedPerformanceOptions {
    return this.config;
  }

  getQuality(): QualityPreset {
    return this.quality;
  }

  getRenderScale(): number {
    return this.renderScale;
  }

  getLastAction(): PerformanceAction {
    return this.lastAction;
  }

  getLastFrameMs(): number {
    return this.lastFrameMs;
  }

  getQualityChanges(): number {
    return this.qualityChanges;
  }

  getResolutionChanges(): number {
    return this.resolutionChanges;
  }

  /** Keeps the controller in sync when the pipeline quality changes outside adaptive mode. */
  syncQuality(quality: QualityPreset): void {
    this.quality = quality;
  }

  /** Applies new settings and returns any immediate quality or scale change. */
  configure(config: ResolvedPerformanceOptions, currentQuality: QualityPreset): ControllerChange {
    const previousQuality = currentQuality;
    const previousRenderScale = this.renderScale;
    this.config = config;
    this.quality = currentQuality;
    if (config.adaptive.enabled) {
      const minIndex = qualityIndex(config.adaptive.minQuality);
      const maxIndex = qualityIndex(config.adaptive.maxQuality);
      const currentIndex = qualityIndex(this.quality);
      if (currentIndex < minIndex) this.quality = QUALITY_ORDER[minIndex] ?? this.quality;
      else if (currentIndex > maxIndex) this.quality = QUALITY_ORDER[maxIndex] ?? this.quality;
    }
    if (!config.dynamicResolution.enabled) {
      this.renderScale = 1;
    } else {
      this.renderScale = Math.min(
        config.dynamicResolution.maxScale,
        Math.max(config.dynamicResolution.minScale, this.renderScale),
      );
    }
    this.dynamicSlow = 0;
    this.dynamicFast = 0;
    this.adaptiveSlow = 0;
    this.adaptiveFast = 0;
    this.cooldown = 0;
    this.downshiftCounts.clear();
    this.lastDownshiftSamples.clear();
    return {
      quality: this.quality,
      previousQuality,
      renderScale: this.renderScale,
      previousRenderScale,
    };
  }

  /** Records one frame time and returns an action when a setting changes. */
  sample(frameMs: number): ControllerAction | null {
    const sample = Number.isFinite(frameMs) ? Math.max(0, frameMs) : 0;
    this.lastFrameMs = sample;
    this.samples += 1;
    this.totalSamples += 1;
    this.sumMs += sample;
    if (sample < this.minMs) this.minMs = sample;
    if (sample > this.maxMs) this.maxMs = sample;
    this.window.push(sample);
    if (this.window.length > SAMPLE_WINDOW) this.window.shift();
    if (!this.hasSample) {
      this.emaMs = sample;
      this.hasSample = true;
    } else {
      this.emaMs += EMA_ALPHA * (sample - this.emaMs);
    }

    if (this.cooldown > 0) {
      this.cooldown -= 1;
      this.resetStreaks();
      return null;
    }

    const dynamic = this.config.dynamicResolution;
    const adaptive = this.config.adaptive;
    const dynamicSlow = dynamic.enabled && this.isSlow(this.emaMs, dynamic);
    const dynamicFast = dynamic.enabled && this.isFast(this.emaMs, dynamic);
    const adaptiveSlow = adaptive.enabled && this.isSlow(this.emaMs, adaptive);
    const adaptiveFast = adaptive.enabled && this.isFast(this.emaMs, adaptive);

    this.dynamicSlow = dynamicSlow ? this.dynamicSlow + 1 : 0;
    this.dynamicFast = dynamicFast ? this.dynamicFast + 1 : 0;
    this.adaptiveSlow = adaptiveSlow ? this.adaptiveSlow + 1 : 0;
    this.adaptiveFast = adaptiveFast ? this.adaptiveFast + 1 : 0;

    if (dynamic.enabled) {
      if (this.dynamicSlow >= dynamic.downshiftFrames && this.renderScale > dynamic.minScale) {
        const previousRenderScale = this.renderScale;
        this.recordDownshift(this.scaleKey(this.renderScale));
        this.renderScale = Math.max(dynamic.minScale, this.renderScale - dynamic.step);
        this.renderScale = round(this.renderScale, 4);
        this.resolutionChanges += 1;
        this.lastAction = 'resolution-down';
        this.cooldown = dynamic.cooldownFrames;
        this.resetStreaks();
        return {
          action: 'resolution-down',
          quality: this.quality,
          previousQuality: this.quality,
          renderScale: this.renderScale,
          previousRenderScale,
        };
      }
      if (this.dynamicFast >= dynamic.upshiftFrames && this.renderScale < dynamic.maxScale) {
        const previousRenderScale = this.renderScale;
        const targetScale = round(Math.min(dynamic.maxScale, this.renderScale + dynamic.step), 4);
        if (!this.canUpshift(this.scaleKey(targetScale), dynamic)) return null;
        this.renderScale = targetScale;
        this.resolutionChanges += 1;
        this.lastAction = 'resolution-up';
        this.cooldown = dynamic.cooldownFrames;
        this.resetStreaks();
        return {
          action: 'resolution-up',
          quality: this.quality,
          previousQuality: this.quality,
          renderScale: this.renderScale,
          previousRenderScale,
        };
      }
    }

    if (adaptive.enabled) {
      const currentIndex = qualityIndex(this.quality);
      const minIndex = qualityIndex(adaptive.minQuality);
      const maxIndex = qualityIndex(adaptive.maxQuality);
      if (this.adaptiveSlow >= adaptive.downshiftFrames) {
        // Dynamic resolution handles slow frames first while it can still go lower.
        if (dynamic.enabled && this.renderScale > dynamic.minScale) return null;
        if (currentIndex > minIndex) {
          const previousQuality = this.quality;
          this.recordDownshift(this.qualityKey(currentIndex));
          this.quality = QUALITY_ORDER[currentIndex - 1] ?? this.quality;
          this.qualityChanges += 1;
          this.lastAction = 'quality-down';
          this.cooldown = adaptive.cooldownFrames;
          this.resetStreaks();
          return {
            action: 'quality-down',
            quality: this.quality,
            previousQuality,
            renderScale: this.renderScale,
            previousRenderScale: this.renderScale,
          };
        }
      }
      if (this.adaptiveFast >= adaptive.upshiftFrames) {
        // Dynamic resolution recovers first before quality steps back up.
        if (dynamic.enabled && this.renderScale < dynamic.maxScale) return null;
        if (currentIndex < maxIndex) {
          const previousQuality = this.quality;
          const targetIndex = currentIndex + 1;
          if (!this.canUpshift(this.qualityKey(targetIndex), adaptive)) return null;
          this.quality = QUALITY_ORDER[targetIndex] ?? this.quality;
          this.qualityChanges += 1;
          this.lastAction = 'quality-up';
          this.cooldown = adaptive.cooldownFrames;
          this.resetStreaks();
          return {
            action: 'quality-up',
            quality: this.quality,
            previousQuality,
            renderScale: this.renderScale,
            previousRenderScale: this.renderScale,
          };
        }
      }
    }

    return null;
  }

  frameStats(): PerformanceFrameStats {
    const average = this.samples > 0 ? this.sumMs / this.samples : 0;
    let p95 = 0;
    if (this.window.length > 0) {
      const sorted = [...this.window].sort((a, b) => a - b);
      const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * 0.95) - 1));
      p95 = sorted[index] ?? 0;
    }
    return {
      samples: this.samples,
      averageMs: round(average, 2),
      minMs: this.samples > 0 ? round(this.minMs, 2) : 0,
      maxMs: round(this.maxMs, 2),
      p95Ms: round(p95, 2),
      emaMs: round(this.emaMs, 2),
      fps: average > 0 ? round(1000 / average, 1) : 0,
    };
  }

  resetStats(): void {
    this.emaMs = 0;
    this.hasSample = false;
    this.samples = 0;
    this.sumMs = 0;
    this.minMs = Number.POSITIVE_INFINITY;
    this.maxMs = 0;
    this.window.length = 0;
    this.qualityChanges = 0;
    this.resolutionChanges = 0;
    this.lastAction = 'none';
    this.lastFrameMs = 0;
    this.resetStreaks();
    this.cooldown = 0;
  }

  private isSlow(
    emaMs: number,
    settings: ResolvedAdaptiveQuality | ResolvedDynamicResolution,
  ): boolean {
    return emaMs > settings.targetFrameMs * (1 + settings.hysteresis);
  }

  private isFast(
    emaMs: number,
    settings: ResolvedAdaptiveQuality | ResolvedDynamicResolution,
  ): boolean {
    return emaMs < settings.targetFrameMs * (1 - settings.hysteresis);
  }

  private resetStreaks(): void {
    this.dynamicSlow = 0;
    this.dynamicFast = 0;
    this.adaptiveSlow = 0;
    this.adaptiveFast = 0;
  }

  private qualityKey(index: number): string {
    return `quality:${index}`;
  }

  private scaleKey(scale: number): string {
    return `scale:${scale.toFixed(4)}`;
  }

  private recordDownshift(key: string): void {
    const failures = (this.downshiftCounts.get(key) ?? 0) + 1;
    this.downshiftCounts.set(key, failures);
    this.lastDownshiftSamples.set(key, this.totalSamples);
  }

  /**
   * Blocks a quick return to a level that caused a downshift. A single failure
   * can be retried early when frame time is well below the fast threshold; a
   * second failure requires the full recovery period. Repeated failures double
   * the recovery period up to the cap.
   */
  private canUpshift(
    key: string,
    settings: ResolvedAdaptiveQuality | ResolvedDynamicResolution,
  ): boolean {
    const failures = this.downshiftCounts.get(key) ?? 0;
    if (failures === 0) return true;
    const elapsed = this.totalSamples - (this.lastDownshiftSamples.get(key) ?? 0);
    const recovery = RECOVERY_FRAMES * Math.min(MAX_RECOVERY_MULTIPLIER, 2 ** (failures - 1));
    if (elapsed >= recovery) return true;
    if (failures >= 2) return false;
    const strongHeadroom =
      this.emaMs < settings.targetFrameMs * (1 - settings.hysteresis) * STRONG_HEADROOM_FACTOR;
    return strongHeadroom;
  }
}
