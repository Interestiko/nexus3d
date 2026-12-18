import {
  assertRecord,
  invalid,
  readBoolean,
  readColor,
  readEnum,
  readNumber,
  readOptionalString,
  readVec3,
} from '../core/validation.js';
import type { ColorInput, Vec3 } from '../core/types.js';
import { WORLD_TIER_SETTINGS, SUPPORTED_WORLD_TIERS } from './tiers.js';
import type { WeatherType, WorldGeometryKind, WorldTier } from './types.js';

export const WEATHER_TYPES: readonly WeatherType[] = [
  'clear',
  'cloudy',
  'rain',
  'storm',
  'snow',
  'fog',
];

export const GEOMETRY_KINDS: readonly WorldGeometryKind[] = ['box', 'sphere', 'cylinder', 'cone'];

export interface ResolvedSkyOptions {
  timeOfDay: number;
  azimuth: number;
  sunIntensity: number;
  environmentIntensity: number;
  cloudSpeed: number;
  radius: number;
}

export interface ResolvedWeatherOptions {
  type: WeatherType;
  intensity: number;
  transitionSeconds: number;
  wind?: number;
}

export interface ResolvedTerrainOptions {
  heightScale: number;
  hills: number;
  seed: number;
}

export interface ResolvedVegetationOptions {
  enabled: boolean;
  density: number;
}

export interface ResolvedWaterOptions {
  enabled: boolean;
  level: number;
  color: ColorInput;
  opacity: number;
  waveScale: number;
  waveSpeed: number;
}

export interface ResolvedStreamingOptions {
  enabled: boolean;
  radius: number;
}

export interface ResolvedCullingOptions {
  frustum: boolean;
  occlusion: boolean;
}

export interface ResolvedWorldOptions {
  name?: string;
  tier: WorldTier;
  seed: number;
  size: number;
  sky: ResolvedSkyOptions;
  weather: ResolvedWeatherOptions;
  terrain: ResolvedTerrainOptions;
  vegetation: ResolvedVegetationOptions;
  water: ResolvedWaterOptions;
  streaming: ResolvedStreamingOptions;
  culling: ResolvedCullingOptions;
}

export interface ResolvedInstanceTransform {
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  color?: ColorInput;
}

export interface ResolvedInstanceGroupOptions {
  name?: string;
  geometry: WorldGeometryKind;
  size: Vec3;
  color: ColorInput;
  roughness: number;
  metalness: number;
  transforms: ResolvedInstanceTransform[];
  castShadow: boolean;
  receiveShadow: boolean;
}

export interface ResolvedBatchPart {
  geometry: WorldGeometryKind;
  size: Vec3;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  color?: ColorInput;
}

export interface ResolvedBatchLodLevel {
  distance: number;
  parts: ResolvedBatchPart[];
}

export interface ResolvedBatchOptions {
  name?: string;
  parts: ResolvedBatchPart[];
  lod: ResolvedBatchLodLevel[];
  lodHysteresis: number;
  color: ColorInput;
  roughness: number;
  metalness: number;
  castShadow: boolean;
  receiveShadow: boolean;
}

export interface ResolvedOccluderOptions {
  name?: string;
  position: Vec3;
  size: Vec3;
  color: ColorInput;
  enabled: boolean;
}

function optionalRecord(value: unknown, path: string): Record<string, unknown> {
  if (value === undefined) return {};
  return assertRecord(value, path);
}

function readSeed(value: unknown, path: string, fallback: number): number {
  return readNumber(value, path, { fallback, min: 0, max: 4294967295, integer: true });
}

export function resolveSkyOptions(
  value: unknown,
  path = 'world.sky',
  base?: ResolvedSkyOptions,
): ResolvedSkyOptions {
  const record = optionalRecord(value, path);
  return {
    timeOfDay: readNumber(record.timeOfDay, `${path}.timeOfDay`, {
      fallback: base?.timeOfDay ?? 10.5,
      min: 0,
      max: 24,
    }),
    azimuth: readNumber(record.azimuth, `${path}.azimuth`, {
      fallback: base?.azimuth ?? -150,
      min: -360,
      max: 360,
    }),
    sunIntensity: readNumber(record.sunIntensity, `${path}.sunIntensity`, {
      fallback: base?.sunIntensity ?? 1,
      min: 0,
      max: 4,
    }),
    environmentIntensity: readNumber(record.environmentIntensity, `${path}.environmentIntensity`, {
      fallback: base?.environmentIntensity ?? 1,
      min: 0,
      max: 4,
    }),
    cloudSpeed: readNumber(record.cloudSpeed, `${path}.cloudSpeed`, {
      fallback: base?.cloudSpeed ?? 1,
      min: 0,
      max: 4,
    }),
    radius: readNumber(record.radius, `${path}.radius`, {
      fallback: base?.radius ?? 260,
      min: 40,
      max: 1000,
    }),
  };
}

export function resolveWeatherOptions(
  value: unknown,
  path = 'world.weather',
  base?: ResolvedWeatherOptions,
): ResolvedWeatherOptions {
  const record = optionalRecord(value, path);
  const windValue = record.wind;
  let wind: number | undefined;
  if (windValue === undefined) {
    wind = base?.wind;
  } else {
    wind = readNumber(windValue, `${path}.wind`, { min: 0, max: 4 });
  }
  const resolved: ResolvedWeatherOptions = {
    type: readEnum<WeatherType>(record.type, `${path}.type`, WEATHER_TYPES, base?.type ?? 'clear'),
    intensity: readNumber(record.intensity, `${path}.intensity`, {
      fallback: base?.intensity ?? 1,
      min: 0,
      max: 1,
    }),
    transitionSeconds: readNumber(record.transitionSeconds, `${path}.transitionSeconds`, {
      fallback: base?.transitionSeconds ?? 2,
      min: 0,
      max: 60,
    }),
  };
  if (wind !== undefined) resolved.wind = wind;
  return resolved;
}

export function resolveTerrainOptions(
  value: unknown,
  path = 'world.terrain',
  base?: ResolvedTerrainOptions,
  fallbackSeed = 1337,
): ResolvedTerrainOptions {
  const record = optionalRecord(value, path);
  return {
    heightScale: readNumber(record.heightScale, `${path}.heightScale`, {
      fallback: base?.heightScale ?? 1,
      min: 0.1,
      max: 5,
    }),
    hills: readNumber(record.hills, `${path}.hills`, {
      fallback: base?.hills ?? 1,
      min: 0,
      max: 2,
    }),
    seed: readSeed(record.seed, `${path}.seed`, base?.seed ?? fallbackSeed),
  };
}

export function resolveVegetationOptions(
  value: unknown,
  path = 'world.vegetation',
  base?: ResolvedVegetationOptions,
): ResolvedVegetationOptions {
  const record = optionalRecord(value, path);
  return {
    enabled: readBoolean(record.enabled, `${path}.enabled`, base?.enabled ?? true),
    density: readNumber(record.density, `${path}.density`, {
      fallback: base?.density ?? 1,
      min: 0,
      max: 2,
    }),
  };
}

export function resolveWaterOptions(
  value: unknown,
  path = 'world.water',
  base?: ResolvedWaterOptions,
): ResolvedWaterOptions {
  const record = optionalRecord(value, path);
  return {
    enabled: readBoolean(record.enabled, `${path}.enabled`, base?.enabled ?? true),
    level: readNumber(record.level, `${path}.level`, {
      fallback: base?.level ?? 0,
      min: -20,
      max: 20,
    }),
    color: readColor(record.color, `${path}.color`, base?.color ?? '#2f6f9a'),
    opacity: readNumber(record.opacity, `${path}.opacity`, {
      fallback: base?.opacity ?? 0.82,
      min: 0,
      max: 1,
    }),
    waveScale: readNumber(record.waveScale, `${path}.waveScale`, {
      fallback: base?.waveScale ?? 0.36,
      min: 0,
      max: 2,
    }),
    waveSpeed: readNumber(record.waveSpeed, `${path}.waveSpeed`, {
      fallback: base?.waveSpeed ?? 1,
      min: 0,
      max: 4,
    }),
  };
}

export function resolveStreamingOptions(
  value: unknown,
  path = 'world.streaming',
  base?: ResolvedStreamingOptions,
  defaultRadius = WORLD_TIER_SETTINGS.medium.streamRadius,
): ResolvedStreamingOptions {
  const record = optionalRecord(value, path);
  return {
    enabled: readBoolean(record.enabled, `${path}.enabled`, base?.enabled ?? true),
    radius: readNumber(record.radius, `${path}.radius`, {
      fallback: base?.radius ?? defaultRadius,
      min: 0,
      max: 400,
    }),
  };
}

export function resolveCullingOptions(
  value: unknown,
  path = 'world.culling',
  base?: ResolvedCullingOptions,
): ResolvedCullingOptions {
  const record = optionalRecord(value, path);
  return {
    frustum: readBoolean(record.frustum, `${path}.frustum`, base?.frustum ?? true),
    occlusion: readBoolean(record.occlusion, `${path}.occlusion`, base?.occlusion ?? true),
  };
}

export function resolveWorldOptions(value: unknown): ResolvedWorldOptions {
  const record = value === undefined ? {} : assertRecord(value, 'world');
  const tier = readEnum<WorldTier>(record.tier, 'world.tier', SUPPORTED_WORLD_TIERS, 'medium');
  const tierSettings = WORLD_TIER_SETTINGS[tier];
  const seed = readSeed(record.seed, 'world.seed', 1337);
  const size = readNumber(record.size, 'world.size', { fallback: 96, min: 32, max: 160 });
  const resolved: ResolvedWorldOptions = {
    tier,
    seed,
    size,
    sky: resolveSkyOptions(record.sky, 'world.sky'),
    weather: resolveWeatherOptions(record.weather, 'world.weather'),
    terrain: resolveTerrainOptions(record.terrain, 'world.terrain', undefined, seed),
    vegetation: resolveVegetationOptions(record.vegetation, 'world.vegetation'),
    water: resolveWaterOptions(record.water, 'world.water'),
    streaming: resolveStreamingOptions(
      record.streaming,
      'world.streaming',
      undefined,
      tierSettings.streamRadius,
    ),
    culling: resolveCullingOptions(record.culling, 'world.culling'),
  };
  const name = readOptionalString(record.name, 'world.name');
  if (name !== undefined) resolved.name = name;
  return resolved;
}

function readSize(value: unknown, path: string, fallback: Vec3 = [1, 1, 1]): Vec3 {
  if (value === undefined) return fallback;
  if (typeof value === 'number') {
    const size = readNumber(value, path, { min: 0.001, max: 500 });
    return [size, size, size];
  }
  const vec = readVec3(value, path);
  for (const axis of vec) {
    if (axis < 0.001 || axis > 500) {
      throw invalid(path, `${path} axes must be between 0.001 and 500.`, 'Use positive sizes in meters.');
    }
  }
  return vec;
}

export function resolveInstanceTransform(
  value: unknown,
  path: string,
): ResolvedInstanceTransform {
  const record = assertRecord(value, path);
  const resolved: ResolvedInstanceTransform = {
    position: readVec3(record.position, `${path}.position`, [0, 0, 0]),
    rotation: readVec3(record.rotation, `${path}.rotation`, [0, 0, 0]),
    scale: readSize(record.scale, `${path}.scale`),
  };
  if (record.color !== undefined) {
    resolved.color = readColor(record.color, `${path}.color`);
  }
  return resolved;
}

export function resolveInstanceGroupOptions(
  value: unknown,
  path = 'world.instancing.options',
): ResolvedInstanceGroupOptions {
  const record = assertRecord(value, path);
  if (!Array.isArray(record.transforms) || record.transforms.length === 0) {
    throw invalid(
      `${path}.transforms`,
      `${path}.transforms must be a non-empty array.`,
      'Pass at least one instance transform.',
    );
  }
  if (record.transforms.length > 10000) {
    throw invalid(
      `${path}.transforms`,
      `${path}.transforms must contain at most 10000 entries.`,
      'Split large sets into multiple groups.',
    );
  }
  const transforms = record.transforms.map((item, index) =>
    resolveInstanceTransform(item, `${path}.transforms[${index}]`),
  );
  const name = readOptionalString(record.name, `${path}.name`);
  const resolved: ResolvedInstanceGroupOptions = {
    geometry: readEnum<WorldGeometryKind>(
      record.geometry,
      `${path}.geometry`,
      GEOMETRY_KINDS,
      'box',
    ),
    size: readSize(record.size, `${path}.size`),
    color: readColor(record.color, `${path}.color`, '#9aa7bb'),
    roughness: readNumber(record.roughness, `${path}.roughness`, {
      fallback: 0.8,
      min: 0,
      max: 1,
    }),
    metalness: readNumber(record.metalness, `${path}.metalness`, {
      fallback: 0,
      min: 0,
      max: 1,
    }),
    transforms,
    castShadow: readBoolean(record.castShadow, `${path}.castShadow`, true),
    receiveShadow: readBoolean(record.receiveShadow, `${path}.receiveShadow`, true),
  };
  if (name !== undefined) resolved.name = name;
  return resolved;
}

export function resolveBatchPart(value: unknown, path: string): ResolvedBatchPart {
  const record = assertRecord(value, path);
  const part: ResolvedBatchPart = {
    geometry: readEnum<WorldGeometryKind>(
      record.geometry,
      `${path}.geometry`,
      GEOMETRY_KINDS,
      'box',
    ),
    size: readSize(record.size, `${path}.size`),
    position: readVec3(record.position, `${path}.position`, [0, 0, 0]),
    rotation: readVec3(record.rotation, `${path}.rotation`, [0, 0, 0]),
    scale: readSize(record.scale, `${path}.scale`),
  };
  if (record.color !== undefined) {
    part.color = readColor(record.color, `${path}.color`);
  }
  return part;
}

export function resolveBatchOptions(value: unknown, path = 'world.batching.options'): ResolvedBatchOptions {
  const record = assertRecord(value, path);
  if (!Array.isArray(record.parts) || record.parts.length === 0) {
    throw invalid(
      `${path}.parts`,
      `${path}.parts must be a non-empty array.`,
      'Pass at least one batch part.',
    );
  }
  if (record.parts.length > 500) {
    throw invalid(
      `${path}.parts`,
      `${path}.parts must contain at most 500 parts.`,
      'Split large batches into multiple batches.',
    );
  }
  const parts = record.parts.map((item, index) => resolveBatchPart(item, `${path}.parts[${index}]`));
  const lod: ResolvedBatchLodLevel[] = [];
  if (record.lod !== undefined) {
    if (!Array.isArray(record.lod)) {
      throw invalid(
        `${path}.lod`,
        `${path}.lod must be an array of detail levels.`,
        'Pass entries with { distance, parts }.',
      );
    }
    if (record.lod.length > 4) {
      throw invalid(
        `${path}.lod`,
        `${path}.lod must contain at most 4 entries.`,
        'Use at most 4 additional detail levels.',
      );
    }
    let previousDistance = 0;
    record.lod.forEach((entry, index) => {
      const levelPath = `${path}.lod[${index}]`;
      const levelRecord = assertRecord(entry, levelPath);
      const distance = readNumber(levelRecord.distance, `${levelPath}.distance`, {
        min: 0.01,
        max: 1_000_000,
      });
      if (index > 0 && distance <= previousDistance) {
        throw invalid(
          `${levelPath}.distance`,
          `${levelPath}.distance must be greater than the previous level distance.`,
          'Order levels from nearest to farthest with increasing distances.',
        );
      }
      previousDistance = distance;
      const rawParts = levelRecord.parts;
      if (!Array.isArray(rawParts) || rawParts.length === 0) {
        throw invalid(
          `${levelPath}.parts`,
          `${levelPath}.parts must be a non-empty array.`,
          'Pass at least one batch part.',
        );
      }
      if (rawParts.length > 500) {
        throw invalid(
          `${levelPath}.parts`,
          `${levelPath}.parts must contain at most 500 parts.`,
          'Split large batches into multiple batches.',
        );
      }
      lod.push({
        distance,
        parts: rawParts.map((item, partIndex) =>
          resolveBatchPart(item, `${levelPath}.parts[${partIndex}]`),
        ),
      });
    });
  }
  const name = readOptionalString(record.name, `${path}.name`);
  const resolved: ResolvedBatchOptions = {
    parts,
    lod,
    lodHysteresis: readNumber(record.lodHysteresis, `${path}.lodHysteresis`, {
      fallback: 0.1,
      min: 0,
      max: 0.5,
    }),
    color: readColor(record.color, `${path}.color`, '#8d96a8'),
    roughness: readNumber(record.roughness, `${path}.roughness`, {
      fallback: 0.82,
      min: 0,
      max: 1,
    }),
    metalness: readNumber(record.metalness, `${path}.metalness`, {
      fallback: 0,
      min: 0,
      max: 1,
    }),
    castShadow: readBoolean(record.castShadow, `${path}.castShadow`, true),
    receiveShadow: readBoolean(record.receiveShadow, `${path}.receiveShadow`, true),
  };
  if (name !== undefined) resolved.name = name;
  return resolved;
}

export function resolveOccluderOptions(
  value: unknown,
  path = 'world.sectors.occluder',
): ResolvedOccluderOptions {
  const record = assertRecord(value, path);
  const size = readVec3(record.size, `${path}.size`);
  for (const axis of size) {
    if (axis <= 0 || axis > 400) {
      throw invalid(
        `${path}.size`,
        `${path}.size axes must be greater than 0 and at most 400.`,
        'Pass positive box dimensions in meters.',
      );
    }
  }
  const name = readOptionalString(record.name, `${path}.name`);
  const resolved: ResolvedOccluderOptions = {
    position: readVec3(record.position, `${path}.position`),
    size,
    color: readColor(record.color, `${path}.color`, '#59606d'),
    enabled: readBoolean(record.enabled, `${path}.enabled`, true),
  };
  if (name !== undefined) resolved.name = name;
  return resolved;
}
