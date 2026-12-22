import { NexusError } from '../core/errors.js';
import {
  assertRecord,
  invalid,
  readBoolean,
  readColor,
  readEnum,
  readNumber,
  readOptionalEnum,
  readOptionalString,
} from '../core/readers.js';
import type { ColorInput } from '../core/types.js';
import { isTextureHandle } from '../textures/TextureHandle.js';
import type { TextureHandle } from '../textures/TextureHandle.js';
import {
  MATERIAL_PRESETS,
  MATERIAL_SIDES,
  MATERIAL_TYPES,
} from './constants.js';
import type {
  MaterialOptions,
  MaterialPreset,
  MaterialSide,
  MaterialType,
  SubsurfaceOptions,
} from './types.js';

export {
  MATERIAL_PRESETS,
  MATERIAL_SIDES,
  MATERIAL_TYPES,
  SUPPORTED_CUSTOM_MATERIAL_TYPES,
} from './constants.js';

/** Fully validated built-in material options. */
export interface ResolvedSubsurfaceOptions {
  color: ColorInput;
  distortion: number;
  ambient: number;
  attenuation: number;
  power: number;
  scale: number;
}

export interface ResolvedMaterialOptions {
  preset?: MaterialPreset;
  type: MaterialType;
  name?: string;
  color: ColorInput;
  metalness: number;
  roughness: number;
  emissive: ColorInput;
  emissiveIntensity: number;
  opacity: number;
  transparent: boolean;
  alphaTest: number;
  depthWrite: boolean;
  side: MaterialSide;
  map?: TextureHandle;
  normalMap?: TextureHandle;
  normalScale: readonly [number, number];
  bumpMap?: TextureHandle;
  bumpScale: number;
  heightMap?: TextureHandle;
  parallaxScale: number;
  envMapIntensity: number;
  roughnessMap?: TextureHandle;
  metalnessMap?: TextureHandle;
  emissiveMap?: TextureHandle;
  displacementMap?: TextureHandle;
  displacementScale: number;
  displacementBias: number;
  aoMap?: TextureHandle;
  aoMapIntensity: number;
  alphaMap?: TextureHandle;
  transmissionMap?: TextureHandle;
  thicknessMap?: TextureHandle;
  clearcoatMap?: TextureHandle;
  clearcoatRoughnessMap?: TextureHandle;
  clearcoatNormalMap?: TextureHandle;
  clearcoatNormalScale: readonly [number, number];
  sheenColorMap?: TextureHandle;
  sheenRoughnessMap?: TextureHandle;
  specularIntensityMap?: TextureHandle;
  specularColorMap?: TextureHandle;
  iridescenceMap?: TextureHandle;
  iridescenceThicknessMap?: TextureHandle;
  anisotropyMap?: TextureHandle;
  anisotropyRotation: number;
  transmission: number;
  thickness: number;
  ior: number;
  attenuationColor: ColorInput;
  attenuationDistance: number;
  clearcoat: number;
  clearcoatRoughness: number;
  sheen: number;
  sheenColor: ColorInput;
  sheenRoughness: number;
  specularIntensity: number;
  specularColor: ColorInput;
  iridescence: number;
  anisotropy: number;
  dispersion: number;
  subsurface: ResolvedSubsurfaceOptions;
}

const BASE_SUBSURFACE: Readonly<ResolvedSubsurfaceOptions> = {
  color: '#ff5a36',
  distortion: 0.1,
  ambient: 0.05,
  attenuation: 0.5,
  power: 2,
  scale: 10,
};

const BASE_MATERIAL: Readonly<ResolvedMaterialOptions> = {
  type: 'standard',
  color: '#cccccc',
  metalness: 0,
  roughness: 0.5,
  emissive: '#000000',
  emissiveIntensity: 1,
  opacity: 1,
  transparent: false,
  alphaTest: 0,
  depthWrite: true,
  side: 'front',
  normalScale: [1, 1],
  bumpScale: 1,
  parallaxScale: 0.02,
  envMapIntensity: 1,
  displacementScale: 1,
  displacementBias: 0,
  aoMapIntensity: 1,
  transmission: 0,
  thickness: 0,
  clearcoatNormalScale: [1, 1],
  anisotropyRotation: 0,
  ior: 1.5,
  attenuationColor: '#ffffff',
  attenuationDistance: Number.POSITIVE_INFINITY,
  clearcoat: 0,
  clearcoatRoughness: 0,
  sheen: 0,
  sheenColor: '#ffffff',
  sheenRoughness: 1,
  specularIntensity: 1,
  specularColor: '#ffffff',
  iridescence: 0,
  anisotropy: 0,
  dispersion: 0,
  subsurface: BASE_SUBSURFACE,
};

interface PresetDefinition {
  type: MaterialType;
  values: Partial<ResolvedMaterialOptions>;
}

const PRESETS: Record<MaterialPreset, PresetDefinition> = {
  standard: { type: 'standard', values: {} },
  matte: {
    type: 'standard',
    values: { roughness: 0.95, metalness: 0 },
  },
  metal: {
    type: 'standard',
    values: { color: '#d8dee9', metalness: 1, roughness: 0.25 },
  },
  plastic: {
    type: 'physical',
    values: {
      color: '#4f8cff',
      metalness: 0,
      roughness: 0.35,
      clearcoat: 0.6,
      clearcoatRoughness: 0.2,
    },
  },
  glass: {
    type: 'physical',
    values: {
      color: '#ffffff',
      metalness: 0,
      roughness: 0.05,
      transmission: 1,
      thickness: 0.5,
      ior: 1.5,
      attenuationColor: '#d6ecff',
      attenuationDistance: 2,
    },
  },
  emissive: {
    type: 'standard',
    values: {
      color: '#000000',
      emissive: '#ff9d4d',
      emissiveIntensity: 2.5,
      roughness: 0.4,
    },
  },
  subsurface: {
    type: 'subsurface',
    values: {
      color: '#e6a58a',
      metalness: 0,
      roughness: 0.55,
      subsurface: {
        color: '#ff6a3d',
        distortion: 0.15,
        ambient: 0.08,
        attenuation: 0.8,
        power: 2,
        scale: 12,
      },
    },
  },
  'rusty-metal': {
    type: 'standard',
    values: {
      color: '#8a4a2a',
      metalness: 0.45,
      roughness: 0.85,
    },
  },
  'wet-concrete': {
    type: 'physical',
    values: {
      color: '#6e7275',
      metalness: 0,
      roughness: 0.42,
      clearcoat: 0.35,
      clearcoatRoughness: 0.25,
    },
  },
  'weathered-wood': {
    type: 'standard',
    values: {
      color: '#7d6a55',
      metalness: 0,
      roughness: 0.88,
    },
  },
  'polished-glass': {
    type: 'physical',
    values: {
      color: '#ffffff',
      metalness: 0,
      roughness: 0.02,
      transmission: 1,
      thickness: 1.2,
      ior: 1.52,
      attenuationColor: '#e8f4ff',
      attenuationDistance: 3,
    },
  },
  'rough-stone': {
    type: 'standard',
    values: {
      color: '#7b7d78',
      metalness: 0,
      roughness: 0.94,
    },
  },
  'painted-plastic': {
    type: 'physical',
    values: {
      color: '#c9d0da',
      metalness: 0,
      roughness: 0.38,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
    },
  },
  'brushed-steel': {
    type: 'physical',
    values: {
      color: '#b8bdc4',
      metalness: 1,
      roughness: 0.32,
      anisotropy: 0.65,
    },
  },
};

const MATERIAL_TEXTURE_KEYS = [
  'map',
  'normalMap',
  'bumpMap',
  'heightMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'displacementMap',
  'aoMap',
  'alphaMap',
  'transmissionMap',
  'thicknessMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularIntensityMap',
  'specularColorMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'anisotropyMap',
] as const;

const PHYSICAL_ONLY_FIELDS = [
  'transmission',
  'thickness',
  'ior',
  'attenuationColor',
  'attenuationDistance',
  'clearcoat',
  'clearcoatRoughness',
  'sheen',
  'sheenColor',
  'sheenRoughness',
  'specularIntensity',
  'specularColor',
  'iridescence',
  'anisotropy',
  'anisotropyRotation',
  'dispersion',
  'clearcoatNormalScale',
  'transmissionMap',
  'thicknessMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularIntensityMap',
  'specularColorMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'anisotropyMap',
] as const;

function readTexture(value: unknown, path: string): TextureHandle | undefined {
  if (value === undefined) return undefined;
  if (!isTextureHandle(value)) {
    throw invalid(
      path,
      `${path} must be a texture from nx.textures.`,
      'Pass a texture handle returned by nx.textures.create() or nx.textures.load().',
    );
  }
  if (value.disposed) {
    throw new NexusError('DISPOSED', `Texture "${value.name}" is disposed.`, {
      path,
      hint: 'Create or load a new texture with nx.textures.',
    });
  }
  return value;
}

function readNormalScale(value: unknown, path: string): readonly [number, number] {
  if (value === undefined) return [1, 1];
  if (typeof value === 'number') {
    const scale = readNumber(value, path, { min: 0, max: 10 });
    return [scale, scale];
  }
  if (!Array.isArray(value) || value.length !== 2) {
    throw invalid(path, `${path} must be a number or an array of two numbers.`, 'Pass a number or [x, y].');
  }
  const x = readNumber(value[0], `${path}.x`, { min: 0, max: 10 });
  const y = readNumber(value[1], `${path}.y`, { min: 0, max: 10 });
  return [x, y];
}

function readSubsurface(
  value: SubsurfaceOptions | undefined,
  base: ResolvedSubsurfaceOptions,
  path: string,
): ResolvedSubsurfaceOptions {
  if (value === undefined) return { ...base };
  const record = assertRecord(value, path);
  return {
    color: readColor(record.color, `${path}.color`, base.color),
    distortion: readNumber(record.distortion, `${path}.distortion`, {
      fallback: base.distortion,
      min: 0,
      max: 1,
    }),
    ambient: readNumber(record.ambient, `${path}.ambient`, {
      fallback: base.ambient,
      min: 0,
      max: 5,
    }),
    attenuation: readNumber(record.attenuation, `${path}.attenuation`, {
      fallback: base.attenuation,
      min: 0,
      max: 5,
    }),
    power: readNumber(record.power, `${path}.power`, {
      fallback: base.power,
      min: 0.1,
      max: 20,
    }),
    scale: readNumber(record.scale, `${path}.scale`, {
      fallback: base.scale,
      min: 0,
      max: 100,
    }),
  };
}

/** Validates built-in material options and fills preset and model defaults. */
export function validateMaterialOptions(
  options: MaterialOptions = {},
  path = 'material',
): ResolvedMaterialOptions {
  const record = assertRecord(options, path);
  const preset = readOptionalEnum<MaterialPreset>(record.preset, `${path}.preset`, MATERIAL_PRESETS);
  const presetDefinition = preset === undefined ? null : PRESETS[preset];
  const base: ResolvedMaterialOptions = {
    ...BASE_MATERIAL,
    ...(presetDefinition?.values ?? {}),
    subsurface: presetDefinition?.values.subsurface ?? BASE_SUBSURFACE,
  };

  const explicitType = readOptionalEnum<MaterialType>(record.type, `${path}.type`, MATERIAL_TYPES);
  const firstPhysicalField = PHYSICAL_ONLY_FIELDS.find((field) => record[field] !== undefined);
  const hasPhysicalFields = firstPhysicalField !== undefined;
  const hasSubsurface = record.subsurface !== undefined;

  let type: MaterialType;
  if (explicitType !== undefined) {
    type = explicitType;
    if (type === 'standard' && hasPhysicalFields) {
      throw invalid(
        `${path}.${firstPhysicalField}`,
        `${path}.${firstPhysicalField} needs a physical material.`,
        'Use type "physical" or a preset such as "glass".',
      );
    }
    if (type === 'standard' && hasSubsurface) {
      throw invalid(
        `${path}.subsurface`,
        `${path}.subsurface needs a subsurface material.`,
        'Use type "subsurface" or preset "subsurface".',
      );
    }
    if (type === 'physical' && hasSubsurface) {
      throw invalid(
        `${path}.subsurface`,
        `${path}.subsurface needs a subsurface material.`,
        'Use type "subsurface" or preset "subsurface".',
      );
    }
  } else {
    type = presetDefinition?.type ?? 'standard';
    if (hasPhysicalFields && type === 'standard') type = 'physical';
    if (hasSubsurface) type = 'subsurface';
  }

  const opacity = readNumber(record.opacity, `${path}.opacity`, {
    fallback: base.opacity,
    min: 0,
    max: 1,
  });

  const resolved: ResolvedMaterialOptions = {
    ...(preset !== undefined ? { preset } : {}),
    type,
    name: readOptionalString(record.name, `${path}.name`),
    color: readColor(record.color, `${path}.color`, base.color),
    metalness: readNumber(record.metalness, `${path}.metalness`, {
      fallback: base.metalness,
      min: 0,
      max: 1,
    }),
    roughness: readNumber(record.roughness, `${path}.roughness`, {
      fallback: base.roughness,
      min: 0,
      max: 1,
    }),
    emissive: readColor(record.emissive, `${path}.emissive`, base.emissive),
    emissiveIntensity: readNumber(record.emissiveIntensity, `${path}.emissiveIntensity`, {
      fallback: base.emissiveIntensity,
      min: 0,
      max: 10,
    }),
    opacity,
    transparent: readBoolean(record.transparent, `${path}.transparent`, base.transparent || opacity < 1),
    alphaTest: readNumber(record.alphaTest, `${path}.alphaTest`, {
      fallback: base.alphaTest,
      min: 0,
      max: 1,
    }),
    depthWrite: readBoolean(record.depthWrite, `${path}.depthWrite`, base.depthWrite),
    side: readEnum<MaterialSide>(record.side, `${path}.side`, MATERIAL_SIDES, base.side),
    map: readTexture(record.map, `${path}.map`),
    normalMap: readTexture(record.normalMap, `${path}.normalMap`),
    normalScale: readNormalScale(record.normalScale, `${path}.normalScale`),
    bumpMap: readTexture(record.bumpMap, `${path}.bumpMap`),
    bumpScale: readNumber(record.bumpScale, `${path}.bumpScale`, {
      fallback: base.bumpScale,
      min: 0,
      max: 10,
    }),
    heightMap: readTexture(record.heightMap, `${path}.heightMap`),
    parallaxScale: readNumber(record.parallaxScale, `${path}.parallaxScale`, {
      fallback: base.parallaxScale,
      min: 0,
      max: 0.25,
    }),
    envMapIntensity: readNumber(record.envMapIntensity, `${path}.envMapIntensity`, {
      fallback: base.envMapIntensity,
      min: 0,
      max: 20,
    }),
    roughnessMap: readTexture(record.roughnessMap, `${path}.roughnessMap`),
    metalnessMap: readTexture(record.metalnessMap, `${path}.metalnessMap`),
    emissiveMap: readTexture(record.emissiveMap, `${path}.emissiveMap`),
    displacementMap: readTexture(record.displacementMap, `${path}.displacementMap`),
    displacementScale: readNumber(record.displacementScale, `${path}.displacementScale`, {
      fallback: base.displacementScale,
      min: -100,
      max: 100,
    }),
    displacementBias: readNumber(record.displacementBias, `${path}.displacementBias`, {
      fallback: base.displacementBias,
      min: -100,
      max: 100,
    }),
    aoMap: readTexture(record.aoMap, `${path}.aoMap`),
    aoMapIntensity: readNumber(record.aoMapIntensity, `${path}.aoMapIntensity`, {
      fallback: base.aoMapIntensity,
      min: 0,
      max: 10,
    }),
    alphaMap: readTexture(record.alphaMap, `${path}.alphaMap`),
    transmissionMap: readTexture(record.transmissionMap, `${path}.transmissionMap`),
    thicknessMap: readTexture(record.thicknessMap, `${path}.thicknessMap`),
    clearcoatMap: readTexture(record.clearcoatMap, `${path}.clearcoatMap`),
    clearcoatRoughnessMap: readTexture(record.clearcoatRoughnessMap, `${path}.clearcoatRoughnessMap`),
    clearcoatNormalMap: readTexture(record.clearcoatNormalMap, `${path}.clearcoatNormalMap`),
    clearcoatNormalScale: readNormalScale(record.clearcoatNormalScale, `${path}.clearcoatNormalScale`),
    sheenColorMap: readTexture(record.sheenColorMap, `${path}.sheenColorMap`),
    sheenRoughnessMap: readTexture(record.sheenRoughnessMap, `${path}.sheenRoughnessMap`),
    specularIntensityMap: readTexture(record.specularIntensityMap, `${path}.specularIntensityMap`),
    specularColorMap: readTexture(record.specularColorMap, `${path}.specularColorMap`),
    iridescenceMap: readTexture(record.iridescenceMap, `${path}.iridescenceMap`),
    iridescenceThicknessMap: readTexture(record.iridescenceThicknessMap, `${path}.iridescenceThicknessMap`),
    anisotropyMap: readTexture(record.anisotropyMap, `${path}.anisotropyMap`),
    anisotropyRotation: readNumber(record.anisotropyRotation, `${path}.anisotropyRotation`, {
      fallback: base.anisotropyRotation,
      min: -360,
      max: 360,
    }),
    transmission: readNumber(record.transmission, `${path}.transmission`, {
      fallback: base.transmission,
      min: 0,
      max: 1,
    }),
    thickness: readNumber(record.thickness, `${path}.thickness`, {
      fallback: base.thickness,
      min: 0,
      max: 100,
    }),
    ior: readNumber(record.ior, `${path}.ior`, {
      fallback: base.ior,
      min: 1,
      max: 2.333,
    }),
    attenuationColor: readColor(record.attenuationColor, `${path}.attenuationColor`, base.attenuationColor),
    attenuationDistance:
      record.attenuationDistance === undefined
        ? base.attenuationDistance
        : readNumber(record.attenuationDistance, `${path}.attenuationDistance`, {
            min: 0.0001,
            max: 10000,
          }),
    clearcoat: readNumber(record.clearcoat, `${path}.clearcoat`, {
      fallback: base.clearcoat,
      min: 0,
      max: 1,
    }),
    clearcoatRoughness: readNumber(record.clearcoatRoughness, `${path}.clearcoatRoughness`, {
      fallback: base.clearcoatRoughness,
      min: 0,
      max: 1,
    }),
    sheen: readNumber(record.sheen, `${path}.sheen`, {
      fallback: base.sheen,
      min: 0,
      max: 1,
    }),
    sheenColor: readColor(record.sheenColor, `${path}.sheenColor`, base.sheenColor),
    sheenRoughness: readNumber(record.sheenRoughness, `${path}.sheenRoughness`, {
      fallback: base.sheenRoughness,
      min: 0,
      max: 1,
    }),
    specularIntensity: readNumber(record.specularIntensity, `${path}.specularIntensity`, {
      fallback: base.specularIntensity,
      min: 0,
      max: 1,
    }),
    specularColor: readColor(record.specularColor, `${path}.specularColor`, base.specularColor),
    iridescence: readNumber(record.iridescence, `${path}.iridescence`, {
      fallback: base.iridescence,
      min: 0,
      max: 1,
    }),
    anisotropy: readNumber(record.anisotropy, `${path}.anisotropy`, {
      fallback: base.anisotropy,
      min: 0,
      max: 1,
    }),
    dispersion: readNumber(record.dispersion, `${path}.dispersion`, {
      fallback: base.dispersion,
      min: 0,
      max: 10,
    }),
    subsurface: readSubsurface(record.subsurface as SubsurfaceOptions | undefined, base.subsurface, `${path}.subsurface`),
  };

  // Keep undefined texture fields out of the resolved object so cache keys stay small.
  for (const key of MATERIAL_TEXTURE_KEYS) {
    if (resolved[key] === undefined) delete resolved[key];
  }

  return resolved;
}

/** @internal Converts resolved material options back into clean public MaterialOptions. */
export function materialOptionsFromResolved(resolved: ResolvedMaterialOptions): MaterialOptions {
  const options: MaterialOptions = {
    type: resolved.type,
    ...(resolved.preset !== undefined ? { preset: resolved.preset } : {}),
    ...(resolved.name !== undefined ? { name: resolved.name } : {}),
    color: resolved.color,
    metalness: resolved.metalness,
    roughness: resolved.roughness,
    emissive: resolved.emissive,
    emissiveIntensity: resolved.emissiveIntensity,
    opacity: resolved.opacity,
    transparent: resolved.transparent,
    alphaTest: resolved.alphaTest,
    depthWrite: resolved.depthWrite,
    side: resolved.side,
    normalScale: [resolved.normalScale[0], resolved.normalScale[1]],
    bumpScale: resolved.bumpScale,
    parallaxScale: resolved.parallaxScale,
    envMapIntensity: resolved.envMapIntensity,
    displacementScale: resolved.displacementScale,
    displacementBias: resolved.displacementBias,
    aoMapIntensity: resolved.aoMapIntensity,
  };
  if (resolved.type !== 'standard') {
    options.transmission = resolved.transmission;
    options.thickness = resolved.thickness;
    options.ior = resolved.ior;
    options.attenuationColor = resolved.attenuationColor;
    if (Number.isFinite(resolved.attenuationDistance)) {
      options.attenuationDistance = resolved.attenuationDistance;
    }
    options.clearcoat = resolved.clearcoat;
    options.clearcoatRoughness = resolved.clearcoatRoughness;
    options.clearcoatNormalScale = [resolved.clearcoatNormalScale[0], resolved.clearcoatNormalScale[1]];
    options.anisotropyRotation = resolved.anisotropyRotation;
    options.sheen = resolved.sheen;
    options.sheenColor = resolved.sheenColor;
    options.sheenRoughness = resolved.sheenRoughness;
    options.specularIntensity = resolved.specularIntensity;
    options.specularColor = resolved.specularColor;
    options.iridescence = resolved.iridescence;
    options.anisotropy = resolved.anisotropy;
    options.dispersion = resolved.dispersion;
  }
  if (resolved.type === 'subsurface') {
    options.subsurface = { ...resolved.subsurface };
  }
  for (const key of MATERIAL_TEXTURE_KEYS) {
    const texture = resolved[key];
    if (texture !== undefined) options[key] = texture;
  }
  return options;
}

/** @internal Stable cache key for a validated material configuration. */
export function serializeMaterialOptions(options: ResolvedMaterialOptions): string {
  const textureId = (texture: TextureHandle | undefined): string | null => texture?.id ?? null;
  return JSON.stringify({
    preset: options.preset ?? null,
    type: options.type,
    name: options.name ?? null,
    color: options.color,
    metalness: options.metalness,
    roughness: options.roughness,
    emissive: options.emissive,
    emissiveIntensity: options.emissiveIntensity,
    opacity: options.opacity,
    transparent: options.transparent,
    alphaTest: options.alphaTest,
    depthWrite: options.depthWrite,
    side: options.side,
    map: textureId(options.map),
    normalMap: textureId(options.normalMap),
    normalScale: options.normalScale,
    bumpMap: textureId(options.bumpMap),
    bumpScale: options.bumpScale,
    heightMap: textureId(options.heightMap),
    parallaxScale: options.parallaxScale,
    envMapIntensity: options.envMapIntensity,
    roughnessMap: textureId(options.roughnessMap),
    metalnessMap: textureId(options.metalnessMap),
    emissiveMap: textureId(options.emissiveMap),
    displacementMap: textureId(options.displacementMap),
    displacementScale: options.displacementScale,
    displacementBias: options.displacementBias,
    aoMap: textureId(options.aoMap),
    aoMapIntensity: options.aoMapIntensity,
    alphaMap: textureId(options.alphaMap),
    transmissionMap: textureId(options.transmissionMap),
    thicknessMap: textureId(options.thicknessMap),
    clearcoatMap: textureId(options.clearcoatMap),
    clearcoatRoughnessMap: textureId(options.clearcoatRoughnessMap),
    clearcoatNormalMap: textureId(options.clearcoatNormalMap),
    clearcoatNormalScale: options.clearcoatNormalScale,
    sheenColorMap: textureId(options.sheenColorMap),
    sheenRoughnessMap: textureId(options.sheenRoughnessMap),
    specularIntensityMap: textureId(options.specularIntensityMap),
    specularColorMap: textureId(options.specularColorMap),
    iridescenceMap: textureId(options.iridescenceMap),
    iridescenceThicknessMap: textureId(options.iridescenceThicknessMap),
    anisotropyMap: textureId(options.anisotropyMap),
    anisotropyRotation: options.anisotropyRotation,
    transmission: options.transmission,
    thickness: options.thickness,
    ior: options.ior,
    attenuationColor: options.attenuationColor,
    attenuationDistance:
      options.attenuationDistance === Number.POSITIVE_INFINITY
        ? 'Infinity'
        : options.attenuationDistance,
    clearcoat: options.clearcoat,
    clearcoatRoughness: options.clearcoatRoughness,
    sheen: options.sheen,
    sheenColor: options.sheenColor,
    sheenRoughness: options.sheenRoughness,
    specularIntensity: options.specularIntensity,
    specularColor: options.specularColor,
    iridescence: options.iridescence,
    anisotropy: options.anisotropy,
    dispersion: options.dispersion,
    subsurface: options.subsurface,
  });
}
