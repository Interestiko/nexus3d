import type { QualityPreset } from './types.js';

export interface QualityPresetConfig {
  readonly renderScale: number;
  readonly bloomResolutionScale: number;
}

/** Internal resolution settings for each quality preset. */
export const QUALITY_PRESETS = {
  low: { renderScale: 0.75, bloomResolutionScale: 0.25 },
  medium: { renderScale: 0.9, bloomResolutionScale: 0.35 },
  high: { renderScale: 1, bloomResolutionScale: 0.5 },
  ultra: { renderScale: 1, bloomResolutionScale: 0.65 },
  cinematic: { renderScale: 1, bloomResolutionScale: 0.8 },
} as const satisfies Record<QualityPreset, QualityPresetConfig>;

/** Quality preset names derived from the preset table. */
export const QUALITY_PRESET_NAMES = Object.keys(QUALITY_PRESETS) as readonly QualityPreset[];
