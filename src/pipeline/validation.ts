import { assertRecord, readBoolean, readColor, readEnum, readNumber } from '../core/readers.js';
import { QUALITY_PRESET_NAMES } from './quality.js';
import type {
  AntiAliasingMode,
  QualityPreset,
  ResolvedAmbientOcclusionOptions,
  ResolvedAntiAliasingOptions,
  ResolvedBloomOptions,
  ResolvedColorGradingOptions,
  ResolvedContactShadowsOptions,
  ResolvedDepthOfFieldOptions,
  ResolvedGlobalIlluminationOptions,
  ResolvedPipelineOptions,
  ResolvedScreenSpaceReflectionOptions,
  ResolvedVignetteOptions,
  ResolvedVolumetricFogOptions,
} from './types.js';

export const ANTI_ALIASING_MODES: readonly AntiAliasingMode[] = ['smaa', 'fxaa'];

export const DEFAULT_BLOOM_OPTIONS: Readonly<ResolvedBloomOptions> = {
  enabled: false,
  strength: 0.45,
  radius: 0.5,
  threshold: 0.85,
  fallback: false,
};

export const DEFAULT_VIGNETTE_OPTIONS: Readonly<ResolvedVignetteOptions> = {
  enabled: false,
  strength: 0.35,
  softness: 0.4,
};

export const DEFAULT_AO_OPTIONS: Readonly<ResolvedAmbientOcclusionOptions> = {
  enabled: false,
  radius: 0.5,
  thickness: 1,
  intensity: 1,
  samples: 12,
  resolutionScale: 0.5,
  fallback: false,
};

export const DEFAULT_SSR_OPTIONS: Readonly<ResolvedScreenSpaceReflectionOptions> = {
  enabled: false,
  intensity: 1,
  maxDistance: 8,
  thickness: 0.5,
  quality: 0.5,
  resolutionScale: 0.5,
  fallback: false,
};

export const DEFAULT_GI_OPTIONS: Readonly<ResolvedGlobalIlluminationOptions> = {
  enabled: false,
  intensity: 1,
  radius: 4,
  thickness: 1,
  slices: 2,
  steps: 8,
  resolutionScale: 0.5,
  fallback: false,
};

export const DEFAULT_CONTACT_SHADOWS_OPTIONS: Readonly<ResolvedContactShadowsOptions> = {
  enabled: false,
  intensity: 0.65,
  maxDistance: 0.5,
  thickness: 0.25,
  steps: 8,
  fallback: false,
};

export const DEFAULT_FOG_OPTIONS: Readonly<ResolvedVolumetricFogOptions> = {
  enabled: false,
  density: 0.08,
  color: '#9db7d9',
  scattering: 0.8,
  height: 1.5,
  falloff: 0.35,
  maxDistance: 35,
  fallback: false,
};

export const DEFAULT_DOF_OPTIONS: Readonly<ResolvedDepthOfFieldOptions> = {
  enabled: false,
  focusDistance: 4,
  focalLength: 1.5,
  bokehScale: 2,
  fallback: false,
};

export const DEFAULT_COLOR_GRADING_OPTIONS: Readonly<ResolvedColorGradingOptions> = {
  enabled: false,
  brightness: 1,
  contrast: 1.08,
  saturation: 1.12,
  temperature: 0.08,
  tint: 0,
  fallback: false,
};

export const DEFAULT_ANTI_ALIASING_OPTIONS: Readonly<ResolvedAntiAliasingOptions> = {
  enabled: false,
  mode: 'smaa',
  fallback: false,
};

export const DEFAULT_PIPELINE_OPTIONS: Readonly<ResolvedPipelineOptions> = {
  quality: 'high',
  bloom: DEFAULT_BLOOM_OPTIONS,
  vignette: DEFAULT_VIGNETTE_OPTIONS,
  ao: DEFAULT_AO_OPTIONS,
  ssr: DEFAULT_SSR_OPTIONS,
  gi: DEFAULT_GI_OPTIONS,
  contactShadows: DEFAULT_CONTACT_SHADOWS_OPTIONS,
  fog: DEFAULT_FOG_OPTIONS,
  dof: DEFAULT_DOF_OPTIONS,
  colorGrading: DEFAULT_COLOR_GRADING_OPTIONS,
  antiAliasing: DEFAULT_ANTI_ALIASING_OPTIONS,
};

function clonePipeline(options: ResolvedPipelineOptions): ResolvedPipelineOptions {
  return {
    quality: options.quality,
    bloom: { ...options.bloom },
    vignette: { ...options.vignette },
    ao: { ...options.ao },
    ssr: { ...options.ssr },
    gi: { ...options.gi },
    contactShadows: { ...options.contactShadows },
    fog: { ...options.fog },
    dof: { ...options.dof },
    colorGrading: { ...options.colorGrading },
    antiAliasing: { ...options.antiAliasing },
  };
}

type EffectBase = { enabled: boolean };

function readEffect<T extends EffectBase>(
  value: unknown,
  path: string,
  base: T,
  readFields: (record: Record<string, unknown>, path: string, base: T) => T,
): T {
  if (typeof value === 'boolean') {
    return { ...base, enabled: value };
  }
  const record = assertRecord(value, path);
  return readFields(record, path, base);
}

function readBloom(
  value: unknown,
  path: string,
  base: ResolvedBloomOptions,
): ResolvedBloomOptions {
  return readEffect(value, path, base, (record, fieldPath, current) => ({
    enabled: readBoolean(record.enabled, `${fieldPath}.enabled`, true),
    strength: readNumber(record.strength, `${fieldPath}.strength`, {
      fallback: current.strength,
      min: 0,
      max: 5,
    }),
    radius: readNumber(record.radius, `${fieldPath}.radius`, {
      fallback: current.radius,
      min: 0,
      max: 1,
    }),
    threshold: readNumber(record.threshold, `${fieldPath}.threshold`, {
      fallback: current.threshold,
      min: 0,
      max: 10,
    }),
    fallback: readBoolean(record.fallback, `${fieldPath}.fallback`, current.fallback),
  }));
}

function readVignette(
  value: unknown,
  path: string,
  base: ResolvedVignetteOptions,
): ResolvedVignetteOptions {
  return readEffect(value, path, base, (record, fieldPath, current) => ({
    enabled: readBoolean(record.enabled, `${fieldPath}.enabled`, true),
    strength: readNumber(record.strength, `${fieldPath}.strength`, {
      fallback: current.strength,
      min: 0,
      max: 1,
    }),
    softness: readNumber(record.softness, `${fieldPath}.softness`, {
      fallback: current.softness,
      min: 0,
      max: 1,
    }),
  }));
}

function readAo(
  value: unknown,
  path: string,
  base: ResolvedAmbientOcclusionOptions,
): ResolvedAmbientOcclusionOptions {
  return readEffect(value, path, base, (record, fieldPath, current) => ({
    enabled: readBoolean(record.enabled, `${fieldPath}.enabled`, true),
    radius: readNumber(record.radius, `${fieldPath}.radius`, {
      fallback: current.radius,
      min: 0.05,
      max: 10,
    }),
    thickness: readNumber(record.thickness, `${fieldPath}.thickness`, {
      fallback: current.thickness,
      min: 0.01,
      max: 10,
    }),
    intensity: readNumber(record.intensity, `${fieldPath}.intensity`, {
      fallback: current.intensity,
      min: 0,
      max: 5,
    }),
    samples: readNumber(record.samples, `${fieldPath}.samples`, {
      fallback: current.samples,
      min: 4,
      max: 32,
      integer: true,
    }),
    resolutionScale: readNumber(record.resolutionScale, `${fieldPath}.resolutionScale`, {
      fallback: current.resolutionScale,
      min: 0.25,
      max: 1,
    }),
    fallback: readBoolean(record.fallback, `${fieldPath}.fallback`, current.fallback),
  }));
}

function readSsr(
  value: unknown,
  path: string,
  base: ResolvedScreenSpaceReflectionOptions,
): ResolvedScreenSpaceReflectionOptions {
  return readEffect(value, path, base, (record, fieldPath, current) => ({
    enabled: readBoolean(record.enabled, `${fieldPath}.enabled`, true),
    intensity: readNumber(record.intensity, `${fieldPath}.intensity`, {
      fallback: current.intensity,
      min: 0,
      max: 5,
    }),
    maxDistance: readNumber(record.maxDistance, `${fieldPath}.maxDistance`, {
      fallback: current.maxDistance,
      min: 0.1,
      max: 100,
    }),
    thickness: readNumber(record.thickness, `${fieldPath}.thickness`, {
      fallback: current.thickness,
      min: 0.01,
      max: 10,
    }),
    quality: readNumber(record.quality, `${fieldPath}.quality`, {
      fallback: current.quality,
      min: 0.05,
      max: 1,
    }),
    resolutionScale: readNumber(record.resolutionScale, `${fieldPath}.resolutionScale`, {
      fallback: current.resolutionScale,
      min: 0.25,
      max: 1,
    }),
    fallback: readBoolean(record.fallback, `${fieldPath}.fallback`, current.fallback),
  }));
}

function readGi(
  value: unknown,
  path: string,
  base: ResolvedGlobalIlluminationOptions,
): ResolvedGlobalIlluminationOptions {
  return readEffect(value, path, base, (record, fieldPath, current) => ({
    enabled: readBoolean(record.enabled, `${fieldPath}.enabled`, true),
    intensity: readNumber(record.intensity, `${fieldPath}.intensity`, {
      fallback: current.intensity,
      min: 0,
      max: 10,
    }),
    radius: readNumber(record.radius, `${fieldPath}.radius`, {
      fallback: current.radius,
      min: 0.1,
      max: 50,
    }),
    thickness: readNumber(record.thickness, `${fieldPath}.thickness`, {
      fallback: current.thickness,
      min: 0.01,
      max: 10,
    }),
    slices: readNumber(record.slices, `${fieldPath}.slices`, {
      fallback: current.slices,
      min: 1,
      max: 4,
      integer: true,
    }),
    steps: readNumber(record.steps, `${fieldPath}.steps`, {
      fallback: current.steps,
      min: 1,
      max: 32,
      integer: true,
    }),
    resolutionScale: readNumber(record.resolutionScale, `${fieldPath}.resolutionScale`, {
      fallback: current.resolutionScale,
      min: 0.25,
      max: 1,
    }),
    fallback: readBoolean(record.fallback, `${fieldPath}.fallback`, current.fallback),
  }));
}

function readContactShadows(
  value: unknown,
  path: string,
  base: ResolvedContactShadowsOptions,
): ResolvedContactShadowsOptions {
  return readEffect(value, path, base, (record, fieldPath, current) => ({
    enabled: readBoolean(record.enabled, `${fieldPath}.enabled`, true),
    intensity: readNumber(record.intensity, `${fieldPath}.intensity`, {
      fallback: current.intensity,
      min: 0,
      max: 2,
    }),
    maxDistance: readNumber(record.maxDistance, `${fieldPath}.maxDistance`, {
      fallback: current.maxDistance,
      min: 0.05,
      max: 10,
    }),
    thickness: readNumber(record.thickness, `${fieldPath}.thickness`, {
      fallback: current.thickness,
      min: 0.01,
      max: 2,
    }),
    steps: readNumber(record.steps, `${fieldPath}.steps`, {
      fallback: current.steps,
      min: 4,
      max: 24,
      integer: true,
    }),
    fallback: readBoolean(record.fallback, `${fieldPath}.fallback`, current.fallback),
  }));
}

function readFog(
  value: unknown,
  path: string,
  base: ResolvedVolumetricFogOptions,
): ResolvedVolumetricFogOptions {
  return readEffect(value, path, base, (record, fieldPath, current) => ({
    enabled: readBoolean(record.enabled, `${fieldPath}.enabled`, true),
    density: readNumber(record.density, `${fieldPath}.density`, {
      fallback: current.density,
      min: 0.001,
      max: 2,
    }),
    color: readColor(record.color, `${fieldPath}.color`, current.color),
    scattering: readNumber(record.scattering, `${fieldPath}.scattering`, {
      fallback: current.scattering,
      min: 0,
      max: 5,
    }),
    height: readNumber(record.height, `${fieldPath}.height`, {
      fallback: current.height,
      min: -100,
      max: 100,
    }),
    falloff: readNumber(record.falloff, `${fieldPath}.falloff`, {
      fallback: current.falloff,
      min: 0,
      max: 5,
    }),
    maxDistance: readNumber(record.maxDistance, `${fieldPath}.maxDistance`, {
      fallback: current.maxDistance,
      min: 0.5,
      max: 200,
    }),
    fallback: readBoolean(record.fallback, `${fieldPath}.fallback`, current.fallback),
  }));
}

function readDof(
  value: unknown,
  path: string,
  base: ResolvedDepthOfFieldOptions,
): ResolvedDepthOfFieldOptions {
  return readEffect(value, path, base, (record, fieldPath, current) => ({
    enabled: readBoolean(record.enabled, `${fieldPath}.enabled`, true),
    focusDistance: readNumber(record.focusDistance, `${fieldPath}.focusDistance`, {
      fallback: current.focusDistance,
      min: 0.1,
      max: 100,
    }),
    focalLength: readNumber(record.focalLength, `${fieldPath}.focalLength`, {
      fallback: current.focalLength,
      min: 0.05,
      max: 100,
    }),
    bokehScale: readNumber(record.bokehScale, `${fieldPath}.bokehScale`, {
      fallback: current.bokehScale,
      min: 0,
      max: 10,
    }),
    fallback: readBoolean(record.fallback, `${fieldPath}.fallback`, current.fallback),
  }));
}

function readColorGrading(
  value: unknown,
  path: string,
  base: ResolvedColorGradingOptions,
): ResolvedColorGradingOptions {
  return readEffect(value, path, base, (record, fieldPath, current) => ({
    enabled: readBoolean(record.enabled, `${fieldPath}.enabled`, true),
    brightness: readNumber(record.brightness, `${fieldPath}.brightness`, {
      fallback: current.brightness,
      min: 0.1,
      max: 3,
    }),
    contrast: readNumber(record.contrast, `${fieldPath}.contrast`, {
      fallback: current.contrast,
      min: 0,
      max: 3,
    }),
    saturation: readNumber(record.saturation, `${fieldPath}.saturation`, {
      fallback: current.saturation,
      min: 0,
      max: 3,
    }),
    temperature: readNumber(record.temperature, `${fieldPath}.temperature`, {
      fallback: current.temperature,
      min: -1,
      max: 1,
    }),
    tint: readNumber(record.tint, `${fieldPath}.tint`, {
      fallback: current.tint,
      min: -1,
      max: 1,
    }),
    fallback: readBoolean(record.fallback, `${fieldPath}.fallback`, current.fallback),
  }));
}

function readAntiAliasing(
  value: unknown,
  path: string,
  base: ResolvedAntiAliasingOptions,
): ResolvedAntiAliasingOptions {
  return readEffect(value, path, base, (record, fieldPath, current) => ({
    enabled: readBoolean(record.enabled, `${fieldPath}.enabled`, true),
    mode: readEnum<AntiAliasingMode>(
      record.mode,
      `${fieldPath}.mode`,
      ANTI_ALIASING_MODES,
      current.mode,
    ),
    fallback: readBoolean(record.fallback, `${fieldPath}.fallback`, current.fallback),
  }));
}

function applyPipelineOptions(
  current: ResolvedPipelineOptions,
  value: unknown,
  path: string,
): ResolvedPipelineOptions {
  const record = assertRecord(value, path);
  return {
    quality:
      record.quality === undefined
        ? current.quality
        : readEnum<QualityPreset>(
            record.quality,
            `${path}.quality`,
            QUALITY_PRESET_NAMES,
            current.quality,
          ),
    bloom:
      record.bloom === undefined
        ? { ...current.bloom }
        : readBloom(record.bloom, `${path}.bloom`, current.bloom),
    vignette:
      record.vignette === undefined
        ? { ...current.vignette }
        : readVignette(record.vignette, `${path}.vignette`, current.vignette),
    ao: record.ao === undefined ? { ...current.ao } : readAo(record.ao, `${path}.ao`, current.ao),
    ssr:
      record.ssr === undefined ? { ...current.ssr } : readSsr(record.ssr, `${path}.ssr`, current.ssr),
    gi: record.gi === undefined ? { ...current.gi } : readGi(record.gi, `${path}.gi`, current.gi),
    contactShadows:
      record.contactShadows === undefined
        ? { ...current.contactShadows }
        : readContactShadows(record.contactShadows, `${path}.contactShadows`, current.contactShadows),
    fog:
      record.fog === undefined ? { ...current.fog } : readFog(record.fog, `${path}.fog`, current.fog),
    dof:
      record.dof === undefined ? { ...current.dof } : readDof(record.dof, `${path}.dof`, current.dof),
    colorGrading:
      record.colorGrading === undefined
        ? { ...current.colorGrading }
        : readColorGrading(record.colorGrading, `${path}.colorGrading`, current.colorGrading),
    antiAliasing:
      record.antiAliasing === undefined
        ? { ...current.antiAliasing }
        : readAntiAliasing(record.antiAliasing, `${path}.antiAliasing`, current.antiAliasing),
  };
}

/** Validates optional pipeline options and fills defaults. */
export function resolvePipelineOptions(
  value?: unknown,
  path = 'options.pipeline',
): ResolvedPipelineOptions {
  if (value === undefined) return clonePipeline(DEFAULT_PIPELINE_OPTIONS);
  return applyPipelineOptions(DEFAULT_PIPELINE_OPTIONS, value, path);
}

/** Validates a partial pipeline update against the current settings. */
export function updatePipelineOptions(
  current: ResolvedPipelineOptions,
  value: unknown,
  path = 'pipeline',
): ResolvedPipelineOptions {
  return applyPipelineOptions(current, value, path);
}
