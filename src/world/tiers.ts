import type { WorldTier } from './types.js';

export const SUPPORTED_WORLD_TIERS: readonly WorldTier[] = ['low', 'medium', 'high'];

/** Sector edge length in meters. */
export const WORLD_SECTOR_SIZE = 24;

export interface TierSettings {
  readonly terrainSegmentsPerSector: number;
  readonly grassPerSector: number;
  readonly treesPerSector: number;
  readonly propsPerSector: number;
  readonly cloudWidth: number;
  readonly cloudHeight: number;
  readonly precipitationCount: number;
  readonly streamRadius: number;
  readonly shadowMapSize: number;
  readonly shadowCameraSize: number;
}

export const WORLD_TIER_SETTINGS: Record<WorldTier, TierSettings> = {
  low: {
    terrainSegmentsPerSector: 5,
    grassPerSector: 22,
    treesPerSector: 2,
    propsPerSector: 3,
    cloudWidth: 96,
    cloudHeight: 48,
    precipitationCount: 240,
    streamRadius: 20,
    shadowMapSize: 512,
    shadowCameraSize: 28,
  },
  medium: {
    terrainSegmentsPerSector: 8,
    grassPerSector: 44,
    treesPerSector: 4,
    propsPerSector: 5,
    cloudWidth: 128,
    cloudHeight: 64,
    precipitationCount: 480,
    streamRadius: 28,
    shadowMapSize: 1024,
    shadowCameraSize: 36,
  },
  high: {
    terrainSegmentsPerSector: 12,
    grassPerSector: 78,
    treesPerSector: 7,
    propsPerSector: 8,
    cloudWidth: 192,
    cloudHeight: 96,
    precipitationCount: 840,
    streamRadius: 36,
    shadowMapSize: 2048,
    shadowCameraSize: 44,
  },
};
