import type { ColorInput } from '../core/types.js';
import { assertRecord, invalid, readColor, readEnum, readNumber, readOptionalString } from '../core/readers.js';
import { MAX_PROCEDURAL_TEXTURE_SIZE, TEXTURE_WRAPS } from './constants.js';
import type {
  SurfaceLayerType,
  SurfaceOptions,
  SurfaceType,
} from './surfaceTypes.js';
import type { TextureWrap } from './types.js';

const SURFACE_TYPES: readonly SurfaceType[] = [
  'wood',
  'concrete',
  'stone',
  'metal',
  'rust',
  'dirt',
  'fabric',
  'plastic',
  'glass',
  'organic',
  'water',
];

const LAYER_TYPES: readonly SurfaceLayerType[] = [
  'wear',
  'rust',
  'dirt',
  'scratches',
  'wet',
  'paint-chips',
  'moss',
];

interface SurfaceDefaults {
  readonly colorA: string;
  readonly colorB: string;
  readonly roughness: number;
  readonly metalness: number;
}

const DEFAULTS: Record<SurfaceType, SurfaceDefaults> = {
  wood: { colorA: '#8a5a32', colorB: '#3d2414', roughness: 0.62, metalness: 0 },
  concrete: { colorA: '#8d8c86', colorB: '#555550', roughness: 0.88, metalness: 0 },
  stone: { colorA: '#918d83', colorB: '#4a4842', roughness: 0.82, metalness: 0 },
  metal: { colorA: '#c8ced6', colorB: '#707985', roughness: 0.28, metalness: 1 },
  rust: { colorA: '#a4582a', colorB: '#3c2115', roughness: 0.86, metalness: 0.3 },
  dirt: { colorA: '#5a4632', colorB: '#221911', roughness: 0.93, metalness: 0 },
  fabric: { colorA: '#3d5a66', colorB: '#1d2b33', roughness: 0.88, metalness: 0 },
  plastic: { colorA: '#d9dde3', colorB: '#9aa3ad', roughness: 0.34, metalness: 0 },
  glass: { colorA: '#d8ecf4', colorB: '#a8c2ce', roughness: 0.06, metalness: 0 },
  organic: { colorA: '#b77d69', colorB: '#6e3c33', roughness: 0.56, metalness: 0 },
  water: { colorA: '#4d8ea3', colorB: '#1a3e55', roughness: 0.12, metalness: 0 },
};

interface LayerDefaults {
  readonly color: string;
  readonly roughness: number;
  readonly metalness: number;
  readonly threshold: number;
}

const LAYER_DEFAULTS: Record<SurfaceLayerType, LayerDefaults> = {
  wear: { color: '#a9a39a', roughness: 0.72, metalness: 0.35, threshold: 0.52 },
  rust: { color: '#9a4d22', roughness: 0.9, metalness: 0.18, threshold: 0.5 },
  dirt: { color: '#38291c', roughness: 0.95, metalness: 0, threshold: 0.46 },
  scratches: { color: '#d4d2cb', roughness: 0.45, metalness: 0.6, threshold: 0.58 },
  wet: { color: '#1c252a', roughness: 0.12, metalness: 0.05, threshold: 0.42 },
  'paint-chips': { color: '#5e5148', roughness: 0.8, metalness: 0.45, threshold: 0.55 },
  moss: { color: '#3f5a27', roughness: 0.94, metalness: 0, threshold: 0.5 },
};

/** Fully validated surface options. */
export interface ResolvedSurfaceOptions {
  type: SurfaceType;
  name?: string;
  width: number;
  height: number;
  seed: number;
  colorA: ColorInput;
  colorB: ColorInput;
  repeat: readonly [number, number];
  offset: readonly [number, number];
  wrap: TextureWrap;
  detail: number;
  layers: readonly ResolvedSurfaceLayerOptions[];
}

/** Fully validated surface layer options. */
export interface ResolvedSurfaceLayerOptions {
  type: SurfaceLayerType;
  color: ColorInput;
  roughness: number;
  metalness: number;
  opacity: number;
  threshold: number;
  scale: number;
}

function readVec2(
  value: unknown,
  path: string,
  fallback: readonly [number, number],
  min: number,
  max: number,
): readonly [number, number] {
  if (value === undefined) return [fallback[0], fallback[1]];
  if (!Array.isArray(value) || value.length !== 2) {
    throw invalid(path, `${path} must be an array of two numbers.`, 'Pass [u, v].');
  }
  const u = readNumber(value[0], `${path}.u`, { min, max });
  const v = readNumber(value[1], `${path}.v`, { min, max });
  return [u, v];
}

function readLayer(value: unknown, path: string): ResolvedSurfaceLayerOptions {
  const record = assertRecord(value, path);
  const typeValue = record.type;
  if (typeof typeValue !== 'string' || !LAYER_TYPES.includes(typeValue as SurfaceLayerType)) {
    throw invalid(
      `${path}.type`,
      `${path}.type must be one of: ${LAYER_TYPES.join(', ')}.`,
      'Use one of the listed surface layer types.',
    );
  }
  const type = typeValue as SurfaceLayerType;
  const defaults = LAYER_DEFAULTS[type];
  return {
    type,
    color: readColor(record.color, `${path}.color`, defaults.color),
    roughness: readNumber(record.roughness, `${path}.roughness`, {
      fallback: defaults.roughness,
      min: 0,
      max: 1,
    }),
    metalness: readNumber(record.metalness, `${path}.metalness`, {
      fallback: defaults.metalness,
      min: 0,
      max: 1,
    }),
    opacity: readNumber(record.opacity, `${path}.opacity`, { fallback: 0.6, min: 0, max: 1 }),
    threshold: readNumber(record.threshold, `${path}.threshold`, {
      fallback: defaults.threshold,
      min: 0,
      max: 1,
    }),
    scale: readNumber(record.scale, `${path}.scale`, { fallback: 1, min: 0.25, max: 16 }),
  };
}

/** Validates surface options and fills the defaults for the selected surface family. */
export function validateSurfaceOptions(options: SurfaceOptions, path = 'texture.surface'): ResolvedSurfaceOptions {
  const record = assertRecord(options, path);
  const typeValue = record.type;
  if (typeof typeValue !== 'string' || !SURFACE_TYPES.includes(typeValue as SurfaceType)) {
    throw invalid(
      `${path}.type`,
      `${path}.type must be one of: ${SURFACE_TYPES.join(', ')}.`,
      'Use one of the listed surface types.',
    );
  }
  const type = typeValue as SurfaceType;
  const width = readNumber(record.width, `${path}.width`, {
    fallback: 256,
    min: 16,
    max: MAX_PROCEDURAL_TEXTURE_SIZE,
    integer: true,
  });
  const height = readNumber(record.height, `${path}.height`, {
    fallback: width,
    min: 16,
    max: MAX_PROCEDURAL_TEXTURE_SIZE,
    integer: true,
  });
  const defaults = DEFAULTS[type];
  let layers: ResolvedSurfaceLayerOptions[] = [];
  if (record.layers !== undefined) {
    if (!Array.isArray(record.layers)) {
      throw invalid(`${path}.layers`, `${path}.layers must be an array.`, 'Pass an array of surface layer options.');
    }
    if (record.layers.length > 8) {
      throw invalid(`${path}.layers`, `${path}.layers can contain at most 8 layers.`, 'Remove extra layers.');
    }
    layers = record.layers.map((entry, index) => readLayer(entry, `${path}.layers[${index}]`));
  }
  return {
    type,
    name: readOptionalString(record.name, `${path}.name`),
    width,
    height,
    seed: readNumber(record.seed, `${path}.seed`, {
      fallback: 1,
      min: 0,
      max: 2147483647,
      integer: true,
    }),
    colorA: readColor(record.colorA, `${path}.colorA`, defaults.colorA),
    colorB: readColor(record.colorB, `${path}.colorB`, defaults.colorB),
    repeat: readVec2(record.repeat, `${path}.repeat`, [1, 1], 0.001, 100),
    offset: readVec2(record.offset, `${path}.offset`, [0, 0], -100, 100),
    wrap: readEnum<TextureWrap>(record.wrap, `${path}.wrap`, TEXTURE_WRAPS, 'repeat'),
    detail: readNumber(record.detail, `${path}.detail`, { fallback: 1, min: 0, max: 4 }),
    layers,
  };
}

/** RGBA map bytes generated from a resolved surface. */
export interface SurfaceMapData {
  readonly width: number;
  readonly height: number;
  readonly color: Uint8Array;
  readonly normal: Uint8Array;
  readonly roughness: Uint8Array;
  readonly metalness: Uint8Array;
  readonly ao: Uint8Array;
}

type Rgb = readonly [number, number, number];

function colorRgb(value: ColorInput): Rgb {
  if (typeof value === 'number') {
    return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
  }
  const hex = value.startsWith('#') ? value.slice(1) : value;
  const parsed = Number.parseInt(hex, 16);
  return [(parsed >> 16) & 0xff, (parsed >> 8) & 0xff, parsed & 0xff];
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function hash(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function periodicNoise(x: number, y: number, periodX: number, periodY: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const wrapX = (value: number): number => ((value % periodX) + periodX) % periodX;
  const wrapY = (value: number): number => ((value % periodY) + periodY) % periodY;
  const x0 = wrapX(ix);
  const x1 = wrapX(ix + 1);
  const y0 = wrapY(iy);
  const y1 = wrapY(iy + 1);
  const a = hash(x0, y0, seed);
  const b = hash(x1, y0, seed);
  const c = hash(x0, y1, seed);
  const d = hash(x1, y1, seed);
  return mix(mix(a, b, fx), mix(c, d, fx), fy);
}

function fbm(
  u: number,
  v: number,
  baseX: number,
  baseY: number,
  octaves: number,
  seed: number,
  gain = 0.5,
): number {
  let amplitude = 1;
  let frequencyX = baseX;
  let frequencyY = baseY;
  let total = 0;
  let norm = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    total += periodicNoise(u * frequencyX, v * frequencyY, frequencyX, frequencyY, seed + octave * 1013) * amplitude;
    norm += amplitude;
    amplitude *= gain;
    frequencyX *= 2;
    frequencyY *= 2;
  }
  return total / norm;
}

interface Sample {
  color: Rgb;
  height: number;
  roughness: number;
  metalness: number;
  ao: number;
}

function baseSample(type: SurfaceType, u: number, v: number, seed: number, a: Rgb, b: Rgb): Sample {
  const grainSeed = seed + 17;
  switch (type) {
    case 'wood': {
      // Long fibers along v with warped ring bands across u.
      const warp = fbm(u, v, 3, 2, 3, grainSeed) * 0.45;
      const fibers = fbm(u, v, 42, 5, 4, grainSeed + 2);
      const rings = 0.5 + 0.5 * Math.sin((u * 9 + warp * 3.5 + fibers * 1.4) * Math.PI * 2);
      const pores = fbm(u, v, 70, 18, 2, grainSeed + 9);
      const t = clamp01(rings * 0.58 + fibers * 0.34 + pores * 0.08);
      const shade = 0.78 + fibers * 0.3;
      return {
        color: [mix(a[0], b[0], t) * shade, mix(a[1], b[1], t) * shade, mix(a[2], b[2], t) * shade],
        height: clamp01(0.5 + (fibers - 0.5) * 0.32 + (rings - 0.5) * 0.2 - (pores > 0.78 ? 0.16 : 0)),
        roughness: clamp01(0.6 + (1 - rings) * 0.16 + pores * 0.14),
        metalness: 0,
        ao: clamp01(0.86 + rings * 0.1),
      };
    }
    case 'concrete': {
      const broad = fbm(u, v, 4, 4, 5, grainSeed);
      const grit = fbm(u, v, 44, 44, 3, grainSeed + 5, 0.62);
      const pores = periodicNoise(u * 26, v * 26, 26, 26, grainSeed + 11);
      const crack = fbm(u, v, 5, 5, 4, grainSeed + 23);
      const crackLine = Math.abs(crack - 0.5) < 0.018 && broad > 0.42 ? 0.32 : 1;
      const t = clamp01(broad * 0.72 + grit * 0.28);
      const pore = pores > 0.84 ? 0.62 : 1;
      return {
        color: [
          mix(a[0], b[0], t) * crackLine * pore,
          mix(a[1], b[1], t) * crackLine * pore,
          mix(a[2], b[2], t) * crackLine * pore,
        ],
        height: clamp01((t - 0.5) * 0.42 + grit * 0.3 + (pores > 0.84 ? -0.22 : 0.08)) * (crackLine < 1 ? 0.55 : 1),
        roughness: clamp01(0.82 + broad * 0.12 + (1 - grit) * 0.08),
        metalness: 0,
        ao: clamp01(0.8 + broad * 0.16) * (crackLine < 1 || pore < 1 ? 0.82 : 1),
      };
    }
    case 'stone': {
      const broad = fbm(u, v, 3, 3, 5, grainSeed);
      const veins = Math.abs(fbm(u, v, 6, 6, 4, grainSeed + 13) - 0.5);
      const speck = fbm(u, v, 52, 52, 2, grainSeed + 31);
      const veinMask = veins < 0.035 ? 0.68 : 1;
      const t = clamp01(broad * 0.65 + veins * 1.2 + speck * 0.2);
      return {
        color: [
          mix(a[0], b[0], t) * veinMask,
          mix(a[1], b[1], t) * veinMask,
          mix(a[2], b[2], t) * veinMask,
        ],
        height: clamp01(0.5 + (broad - 0.5) * 0.48 + (veins < 0.035 ? -0.2 : 0.06) + (speck - 0.5) * 0.16),
        roughness: clamp01(0.72 + broad * 0.18 + speck * 0.1),
        metalness: 0,
        ao: clamp01(0.84 + broad * 0.14) * (veinMask < 1 ? 0.86 : 1),
      };
    }
    case 'metal': {
      const brush = fbm(u, v, 5, 110, 3, grainSeed);
      const smudge = fbm(u, v, 4, 4, 4, grainSeed + 7);
      const scratch = fbm(u + v * 0.08, v, 8, 70, 2, grainSeed + 19);
      const scratchLine = scratch > 0.78 ? 0.2 : 0;
      const t = clamp01(brush * 0.5 + smudge * 0.5);
      return {
        color: [mix(a[0], b[0], t) * (1 - scratchLine * 0.3), mix(a[1], b[1], t) * (1 - scratchLine * 0.3), mix(a[2], b[2], t) * (1 - scratchLine * 0.3)],
        height: clamp01(0.5 + (brush - 0.5) * 0.36 + (smudge - 0.5) * 0.14 - scratchLine * 0.4),
        roughness: clamp01(0.22 + smudge * 0.18 + (1 - brush) * 0.1 - scratchLine * 0.5),
        metalness: 1,
        ao: clamp01(0.92 + smudge * 0.08),
      };
    }
    case 'rust': {
      const broad = fbm(u, v, 5, 5, 5, grainSeed);
      const flake = fbm(u, v, 26, 26, 3, grainSeed + 11, 0.62);
      const t = clamp01(broad * 0.7 + flake * 0.3);
      const metal = t > 0.58 ? 0.32 * (1 - (t - 0.58) * 1.6) : 0.32 + t * 0.7;
      return {
        color: [mix(a[0], b[0], t * 0.85 + flake * 0.15), mix(a[1], b[1], t), mix(a[2], b[2], t * 0.9)],
        height: clamp01(0.5 + (broad - 0.5) * 0.5 + (flake - 0.5) * 0.35),
        roughness: clamp01(0.7 + flake * 0.26),
        metalness: clamp01(metal),
        ao: clamp01(0.78 + broad * 0.2),
      };
    }
    case 'dirt': {
      const broad = fbm(u, v, 4, 4, 5, grainSeed);
      const clump = fbm(u, v, 24, 24, 3, grainSeed + 9, 0.58);
      const t = clamp01(broad * 0.6 + clump * 0.4);
      return {
        color: [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)],
        height: clamp01(0.5 + (broad - 0.5) * 0.5 + (clump - 0.5) * 0.42),
        roughness: clamp01(0.86 + clump * 0.11),
        metalness: 0,
        ao: clamp01(0.76 + clump * 0.2),
      };
    }
    case 'fabric': {
      const warp = Math.sin(u * Math.PI * 2 * 32 + Math.sin(v * Math.PI * 2 * 6) * 0.6) * 0.5 + 0.5;
      const weft = Math.sin(v * Math.PI * 2 * 32 + Math.sin(u * Math.PI * 2 * 6) * 0.6) * 0.5 + 0.5;
      const weave = ((Math.floor(u * 64) + Math.floor(v * 64)) % 2 === 0 ? warp : weft);
      const fuzz = fbm(u, v, 36, 36, 3, grainSeed);
      const broad = fbm(u, v, 3, 3, 3, grainSeed + 11);
      const t = clamp01(weave * 0.55 + fuzz * 0.25 + broad * 0.2);
      const shade = 0.78 + weave * 0.3;
      return {
        color: [mix(a[0], b[0], t) * shade, mix(a[1], b[1], t) * shade, mix(a[2], b[2], t) * shade],
        height: clamp01(0.32 + weave * 0.44 + fuzz * 0.2),
        roughness: clamp01(0.82 + fuzz * 0.16),
        metalness: 0,
        ao: clamp01(0.68 + weave * 0.32),
      };
    }
    case 'plastic': {
      const broad = fbm(u, v, 3, 3, 3, grainSeed);
      const orangePeel = fbm(u, v, 46, 46, 2, grainSeed + 7);
      const t = clamp01(broad * 0.65 + orangePeel * 0.35);
      return {
        color: [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)],
        height: clamp01(0.5 + (orangePeel - 0.5) * 0.16 + (broad - 0.5) * 0.1),
        roughness: clamp01(0.28 + broad * 0.16 + orangePeel * 0.05),
        metalness: 0,
        ao: 0.95 + broad * 0.05,
      };
    }
    case 'glass': {
      const smudge = fbm(u, v, 3, 3, 4, grainSeed);
      const streak = fbm(u + v * 0.3, v, 8, 36, 2, grainSeed + 9);
      const wipe = streak > 0.73 ? 0.35 : 0;
      return {
        color: [mix(a[0], b[0], smudge), mix(a[1], b[1], smudge), mix(a[2], b[2], smudge)],
        height: clamp01(0.5 + (smudge - 0.5) * 0.1 + wipe * 0.04),
        roughness: clamp01(0.03 + smudge * 0.1 + wipe * 0.16),
        metalness: 0,
        ao: 0.98,
      };
    }
    case 'organic': {
      const pores = periodicNoise(u * 38, v * 38, 38, 38, grainSeed + 5);
      const wrinkles = fbm(u, v, 14, 8, 4, grainSeed + 11);
      const mottle = fbm(u, v, 4, 4, 4, grainSeed + 21);
      const poreMask = pores > 0.8 ? 0.55 : 1;
      const t = clamp01(mottle * 0.55 + wrinkles * 0.45);
      return {
        color: [mix(a[0], b[0], t) * poreMask, mix(a[1], b[1], t) * poreMask, mix(a[2], b[2], t) * poreMask],
        height: clamp01(0.5 + (wrinkles - 0.5) * 0.42 + (pores > 0.8 ? -0.24 : 0.1)),
        roughness: clamp01(0.42 + wrinkles * 0.26 + mottle * 0.1),
        metalness: 0,
        ao: clamp01(0.86 + wrinkles * 0.12) * (pores > 0.8 ? 0.84 : 1),
      };
    }
    case 'water': {
      const wave = fbm(u, v, 5, 5, 4, grainSeed);
      const ripple = fbm(u + wave * 0.25, v - wave * 0.2, 12, 12, 3, grainSeed + 13);
      const t = clamp01(wave * 0.6 + ripple * 0.4);
      return {
        color: [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)],
        height: clamp01(0.5 + (wave - 0.5) * 0.46 + (ripple - 0.5) * 0.36),
        roughness: clamp01(0.05 + (1 - wave) * 0.16),
        metalness: 0.08,
        ao: clamp01(0.9 + t * 0.1),
      };
    }
  }
}

function applyLayer(
  layer: ResolvedSurfaceLayerOptions,
  sample: Sample,
  u: number,
  v: number,
  seed: number,
  index: number,
): Sample {
  const layerSeed = seed + 7919 * (index + 1);
  let mask: number;
  if (layer.type === 'scratches') {
    const diagonal = fbm(u + v * 0.13, v * 1.9 + u * 0.11, 7 * layer.scale, 64 * layer.scale, 2, layerSeed);
    const cross = fbm(u - v * 0.09, v - u * 0.05, 54 * layer.scale, 6 * layer.scale, 2, layerSeed + 31);
    mask = Math.max(diagonal, cross) > 0.74 ? 1 : 0;
  } else if (layer.type === 'wet') {
    const broad = fbm(u, v, 3, 3, 4, layerSeed);
    mask = smooth(clamp01((broad - (1 - layer.opacity * 0.3)) * 3));
  } else {
    const pattern = fbm(u, v, 8 * layer.scale, 8 * layer.scale, 5, layerSeed);
    const fine = fbm(u, v, 34 * layer.scale, 34 * layer.scale, 2, layerSeed + 3);
    const value = pattern * 0.76 + fine * 0.24;
    mask = smooth(clamp01((value - layer.threshold) * 7 + layer.opacity * 0.3)) * layer.opacity;
  }
  mask = clamp01(mask * layer.opacity);
  if (mask <= 0) return sample;
  const layerColor = colorRgb(layer.color);
  const wetDarken = layer.type === 'wet' ? 0.68 : 1;
  return {
    color: [
      mix(sample.color[0], layerColor[0] * wetDarken, mask),
      mix(sample.color[1], layerColor[1] * wetDarken, mask),
      mix(sample.color[2], layerColor[2] * wetDarken, mask),
    ],
    height:
      layer.type === 'scratches'
        ? clamp01(sample.height - mask * 0.25)
        : layer.type === 'wet'
          ? clamp01(sample.height * (1 - mask * 0.25))
          : clamp01(sample.height + mask * ((layerColor[0] + layerColor[1] + layerColor[2]) / 765 - 0.35) * 0.26),
    roughness: mix(sample.roughness, layer.roughness, mask),
    metalness: mix(sample.metalness, layer.metalness, mask),
    ao: clamp01(sample.ao * (1 - mask * 0.08)),
  };
}

/** Generates a coherent PBR map set from validated surface options. */
export function generateSurfaceData(options: ResolvedSurfaceOptions): SurfaceMapData {
  const { width, height, type, layers, seed } = options;
  const pixels = width * height;
  const color = new Uint8Array(pixels * 4);
  const normal = new Uint8Array(pixels * 4);
  const roughness = new Uint8Array(pixels * 4);
  const metalness = new Uint8Array(pixels * 4);
  const ao = new Uint8Array(pixels * 4);
  const heights = new Float32Array(pixels);
  const rgbA = colorRgb(options.colorA);
  const rgbB = colorRgb(options.colorB);

  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const index = y * width + x;
      const offset = index * 4;
      let sample = baseSample(type, u, v, seed, rgbA, rgbB);
      for (let layerIndex = 0; layerIndex < layers.length; layerIndex += 1) {
        const layer = layers[layerIndex];
        if (layer !== undefined) sample = applyLayer(layer, sample, u, v, seed, layerIndex);
      }
      const r = Math.round(clamp01(sample.color[0] / 255) * 255);
      const g = Math.round(clamp01(sample.color[1] / 255) * 255);
      const b = Math.round(clamp01(sample.color[2] / 255) * 255);
      color[offset] = r;
      color[offset + 1] = g;
      color[offset + 2] = b;
      color[offset + 3] = 255;
      heights[index] = sample.height;

      const roughByte = Math.round(clamp01(sample.roughness) * 255);
      const metalByte = Math.round(clamp01(sample.metalness) * 255);
      const aoByte = Math.round(clamp01(sample.ao) * 255);
      // Three.js reads roughness from G, metalness from B, and AO from R.
      roughness[offset] = 255;
      roughness[offset + 1] = roughByte;
      roughness[offset + 2] = 0;
      roughness[offset + 3] = 255;
      metalness[offset] = 0;
      metalness[offset + 1] = 0;
      metalness[offset + 2] = metalByte;
      metalness[offset + 3] = 255;
      ao[offset] = aoByte;
      ao[offset + 1] = 255;
      ao[offset + 2] = 255;
      ao[offset + 3] = 255;
    }
  }

  const at = (x: number, y: number): number => {
    const wrappedX = ((x % width) + width) % width;
    const wrappedY = ((y % height) + height) % height;
    return heights[wrappedY * width + wrappedX] ?? 0.5;
  };
  const strength = options.detail * 5.5;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const length = Math.hypot(nx, ny, nz) || 1;
      normal[offset] = Math.round((nx / length * 0.5 + 0.5) * 255);
      normal[offset + 1] = Math.round((ny / length * 0.5 + 0.5) * 255);
      normal[offset + 2] = Math.round((nz / length * 0.5 + 0.5) * 255);
      normal[offset + 3] = 255;
    }
  }

  return { width, height, color, normal, roughness, metalness, ao };
}

/** Returns the default surface families accepted by `nx.textures.createSurface()`. */
export function surfaceTypes(): readonly SurfaceType[] {
  return SURFACE_TYPES;
}

/** Returns the overlay layer kinds accepted by surface options. */
export function surfaceLayerTypes(): readonly SurfaceLayerType[] {
  return LAYER_TYPES;
}
