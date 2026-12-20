import { QUALITY_PRESET_NAMES, QUALITY_PRESETS } from '../pipeline/quality.js';
import type { QualityPreset } from '../pipeline/types.js';
import type { QualityProfile } from '../modeling/types.js';

/** Complete rendering, asset, and animation settings applied by one quality profile. */
export interface QualityProfileSpec {
  /** Pipeline quality preset name. */
  readonly profile: QualityPreset;
  /** Internal render resolution scale relative to the canvas. */
  readonly renderScale: number;
  /** Bloom buffer resolution scale relative to the render target. */
  readonly bloomResolutionScale: number;
  /** Square shadow map edge in pixels applied to shadow-casting lights. */
  readonly shadowMapSize: number;
  /** Scale applied to newly generated surface and layered material texture sizes. */
  readonly textureScale: number;
  /** Multiplier for LOD switch distances. Lower values keep high detail at greater distances. */
  readonly lodDistanceScale: number;
  /** Modeling quality profile recommended for assets built under this profile. */
  readonly geometryProfile: QualityProfile;
  /** Character animation update interval in seconds. 0 updates every frame. */
  readonly animationInterval: number;
}

/** Settings for every pipeline quality preset. */
export const QUALITY_PROFILES: Readonly<Record<QualityPreset, QualityProfileSpec>> = {
  low: {
    profile: 'low',
    ...QUALITY_PRESETS.low,
    shadowMapSize: 512,
    textureScale: 0.25,
    lodDistanceScale: 1.5,
    geometryProfile: 'standard',
    animationInterval: 0.05,
  },
  medium: {
    profile: 'medium',
    ...QUALITY_PRESETS.medium,
    shadowMapSize: 1024,
    textureScale: 0.5,
    lodDistanceScale: 1.25,
    geometryProfile: 'standard',
    animationInterval: 1 / 30,
  },
  high: {
    profile: 'high',
    ...QUALITY_PRESETS.high,
    shadowMapSize: 2048,
    textureScale: 1,
    lodDistanceScale: 1,
    geometryProfile: 'high',
    animationInterval: 0,
  },
  ultra: {
    profile: 'ultra',
    ...QUALITY_PRESETS.ultra,
    shadowMapSize: 4096,
    textureScale: 1,
    lodDistanceScale: 0.85,
    geometryProfile: 'ultra',
    animationInterval: 0,
  },
  cinematic: {
    profile: 'cinematic',
    ...QUALITY_PRESETS.cinematic,
    shadowMapSize: 4096,
    textureScale: 1,
    lodDistanceScale: 0.75,
    geometryProfile: 'cinematic',
    animationInterval: 0,
  },
};

/** Options for `nx.quality.applyProfile()`. */
export interface QualityProfileApplyOptions {
  /** Scene whose shadow-casting lights and LOD groups are updated. Defaults to the active scene. */
  scene?: import('../scene/types.js').NexusScene;
  /** Update shadow map sizes on shadow-casting lights. Default: true. */
  shadows?: boolean;
  /** Update distance scale on every LOD group. Default: true. */
  lods?: boolean;
}

/** Measured result of applying one quality profile. */
export interface QualityProfileApplyReport {
  /** Applied profile name. */
  readonly profile: QualityPreset;
  /** Pipeline quality after applying the profile. */
  readonly pipelineQuality: QualityPreset;
  /** Active render resolution scale. */
  readonly renderScale: number;
  /** Active bloom resolution scale. */
  readonly bloomResolutionScale: number;
  /** Shadow map edge applied to shadow-casting lights. */
  readonly shadowMapSize: number;
  /** Number of shadow-casting lights updated. */
  readonly lightsUpdated: number;
  /** LOD distance multiplier applied. */
  readonly lodDistanceScale: number;
  /** Number of LOD groups updated. */
  readonly lodsUpdated: number;
  /** Scale applied to newly generated surface and layered texture sizes. */
  readonly textureScale: number;
  /** Recommended modeling quality for assets built under this profile. */
  readonly geometryProfile: QualityProfile;
  /** Character animation update interval in seconds. 0 means every frame. */
  readonly animationInterval: number;
  /** Target scene id, or null when no active scene was available. */
  readonly sceneId: string | null;
}

/** @internal Ordered list of pipeline quality preset names. */
export const QUALITY_PROFILE_NAMES: readonly QualityPreset[] = QUALITY_PRESET_NAMES;
