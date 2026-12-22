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
  'cracks',
  'fingerprints',
  'oxidation',
];

interface SurfaceDefaults {
  readonly colorA: string;
  readonly colorB: string;
  readonly roughness: number;
  readonly metalness: number;
}

const DEFAULTS: Record<SurfaceType, SurfaceDefaults> = {
  wood: { colorA: '#96683e', colorB: '#4f3119', roughness: 0.56, metalness: 0 },
  concrete: { colorA: '#8d8c86', colorB: '#555550', roughness: 0.82, metalness: 0 },
  stone: { colorA: '#d9d4c8', colorB: '#9a958a', roughness: 0.64, metalness: 0 },
  metal: { colorA: '#c8ced6', colorB: '#707985', roughness: 0.28, metalness: 1 },
  rust: { colorA: '#b26232', colorB: '#6b3a1f', roughness: 0.86, metalness: 0.3 },
  dirt: { colorA: '#5a4632', colorB: '#221911', roughness: 0.93, metalness: 0 },
  fabric: { colorA: '#3d5a66', colorB: '#1d2b33', roughness: 0.88, metalness: 0 },
  plastic: { colorA: '#d9dde3', colorB: '#9aa3ad', roughness: 0.34, metalness: 0 },
  glass: { colorA: '#d8ecf4', colorB: '#a8c2ce', roughness: 0.06, metalness: 0 },
  organic: { colorA: '#c09077', colorB: '#8c5d4c', roughness: 0.56, metalness: 0 },
  water: { colorA: '#4d8ea3', colorB: '#1a3e55', roughness: 0.12, metalness: 0 },
};

/** Supported named variants per surface family. */
const SURFACE_VARIANTS: Record<SurfaceType, readonly string[]> = {
  wood: ['oak', 'walnut', 'pine', 'maple', 'end-grain'],
  concrete: ['cast', 'board-formed', 'polished', 'weathered'],
  stone: ['marble', 'granite', 'slate', 'limestone'],
  metal: ['brushed', 'polished', 'painted', 'anodized', 'galvanized'],
  rust: ['light', 'heavy'],
  dirt: ['soil', 'mud', 'sand'],
  fabric: ['canvas', 'linen', 'twill', 'denim', 'leather'],
  plastic: ['gloss', 'matte', 'textured'],
  glass: ['clear', 'frosted'],
  organic: ['skin', 'hide', 'scales'],
  water: ['calm', 'rippled'],
};

/** Default color pairs per named variant; omitted variants use the family defaults. */
const VARIANT_COLORS: Partial<Record<SurfaceType, Readonly<Record<string, readonly [string, string]>>>> = {
  wood: {
    oak: ['#9d7d58', '#6c5238'],
    walnut: ['#6d523c', '#3a2a1e'],
    pine: ['#c7a777', '#957650'],
    maple: ['#cbb593', '#968367'],
    'end-grain': ['#a88762', '#6b5238'],
  },
  concrete: {
    cast: ['#8d8c86', '#555550'],
    'board-formed': ['#8a867c', '#5a564d'],
    polished: ['#8b8d8f', '#5f6266'],
    weathered: ['#85827a', '#4c4a43'],
  },
  stone: {
    marble: ['#d9d4c8', '#9a958a'],
    granite: ['#8a8580', '#48433f'],
    slate: ['#5e6670', '#2c3238'],
    limestone: ['#c2b398', '#7d6f5a'],
  },
  metal: {
    brushed: ['#c8ced6', '#707985'],
    polished: ['#d4d9df', '#7f8892'],
    painted: ['#7d8a97', '#4b5763'],
    anodized: ['#8895a8', '#4a5464'],
    galvanized: ['#b9c0c6', '#6f7880'],
  },
  rust: {
    light: ['#b26232', '#6b3a1f'],
    heavy: ['#8f4a24', '#2f1a10'],
  },
  dirt: {
    soil: ['#5a4632', '#221911'],
    mud: ['#4c3d2c', '#1c1610'],
    sand: ['#b8a37b', '#756546'],
  },
  fabric: {
    canvas: ['#3d5a66', '#1d2b33'],
    linen: ['#b5a98e', '#7b715d'],
    twill: ['#4b5566', '#262e3a'],
    denim: ['#374f6d', '#17263a'],
    leather: ['#5a3a26', '#2a1a10'],
  },
  plastic: {
    gloss: ['#d9dde3', '#9aa3ad'],
    matte: ['#aab0b6', '#6f767d'],
    textured: ['#b8bec5', '#7b838c'],
  },
  glass: {
    clear: ['#d8ecf4', '#a8c2ce'],
    frosted: ['#cdd9de', '#9aaab0'],
  },
  organic: {
    skin: ['#c09077', '#8c5d4c'],
    hide: ['#96754f', '#573c28'],
    scales: ['#62725a', '#2d3a2c'],
  },
  water: {
    calm: ['#4d8ea3', '#1a3e55'],
    rippled: ['#4a8ba1', '#16384d'],
  },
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
  cracks: { color: '#24211d', roughness: 0.92, metalness: 0, threshold: 0.5 },
  fingerprints: { color: '#e4d9c2', roughness: 0.3, metalness: 0.8, threshold: 0.55 },
  oxidation: { color: '#55716b', roughness: 0.78, metalness: 0.22, threshold: 0.5 },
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
  variant: string;
  direction: 'vertical' | 'horizontal';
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
  const familyDefaults = DEFAULTS[type];
  const variants = SURFACE_VARIANTS[type];
  const variantRaw = record.variant;
  if (variantRaw !== undefined && (typeof variantRaw !== 'string' || !variants.includes(variantRaw))) {
    throw invalid(
      `${path}.variant`,
      `${path}.variant for ${type} must be one of: ${variants.join(', ')}.`,
      'Use a listed variant name or omit variant for the default.',
    );
  }
  const variant = typeof variantRaw === 'string' ? variantRaw : (variants[0] ?? 'default');
  const directionValue = record.direction;
  if (directionValue !== undefined && directionValue !== 'vertical' && directionValue !== 'horizontal') {
    throw invalid(
      `${path}.direction`,
      `${path}.direction must be 'vertical' or 'horizontal'.`,
      'Pass vertical or horizontal for the grain or weave direction.',
    );
  }
  const direction: 'vertical' | 'horizontal' = directionValue === 'horizontal' ? 'horizontal' : 'vertical';
  const variantColors = VARIANT_COLORS[type]?.[variant];
  const defaults = variantColors === undefined
    ? familyDefaults
    : { ...familyDefaults, colorA: variantColors[0], colorB: variantColors[1] };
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
    variant,
    direction,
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
  readonly heightData: Uint8Array;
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

function wrap01(value: number): number {
  return value - Math.floor(value);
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
  let frequencyX = Math.max(1, Math.round(baseX));
  let frequencyY = Math.max(1, Math.round(baseY));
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

/** Periodic cellular distance field used for pores, pebbles, and flakes. */
function periodicWorley(x: number, y: number, periodX: number, periodY: number, seed: number): number {
  const cellX = Math.floor(x);
  const cellY = Math.floor(y);
  let nearest = 9;
  for (let oy = -1; oy <= 1; oy += 1) {
    for (let ox = -1; ox <= 1; ox += 1) {
      const gx = cellX + ox;
      const gy = cellY + oy;
      const wx = ((gx % periodX) + periodX) % periodX;
      const wy = ((gy % periodY) + periodY) % periodY;
      const fx = gx + 0.12 + 0.76 * hash(wx, wy, seed);
      const fy = gy + 0.12 + 0.76 * hash(wx, wy, seed + 101);
      const dx = x - fx;
      const dy = y - fy;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance < nearest) nearest = distance;
    }
  }
  return Math.min(1, nearest);
}

interface Sample {
  color: Rgb;
  height: number;
  roughness: number;
  metalness: number;
  ao: number;
}

function baseSample(
  type: SurfaceType,
  uIn: number,
  vIn: number,
  seed: number,
  a: Rgb,
  b: Rgb,
  variant: string,
  direction: 'vertical' | 'horizontal',
): Sample {
  const grainSeed = seed + 17;
  const u = direction === 'horizontal' ? vIn : uIn;
  const v = direction === 'horizontal' ? uIn : vIn;
  switch (type) {
    case 'wood': {
      if (variant === 'end-grain') {
        // End grain: concentric growth rings around the pith with radial rays and open pores.
        const warp = fbm(u, v, 3, 3, 3, grainSeed + 4);
        const dx = u - 0.5 + (fbm(u, v, 2, 2, 2, grainSeed + 6) - 0.5) * 0.1;
        const dy = v - 0.5 + (fbm(u, v, 2, 2, 2, grainSeed + 8) - 0.5) * 0.1;
        const radius = Math.hypot(dx, dy);
        const ringsRaw = 0.5 + 0.5 * Math.sin((radius * 20 + warp * 1.4) * Math.PI * 2);
        const rings = Math.pow(ringsRaw, 2.2);
        const rays = fbm(u, v, 44, 44, 2, grainSeed + 15);
        const poreCell = periodicWorley(u * 70, v * 70, 70, 70, grainSeed + 23);
        const pore = poreCell < 0.13 ? (0.13 - poreCell) / 0.13 : 0;
        const t = clamp01(rings * 0.38 + (1 - clamp01(radius * 1.1)) * 0.12 + rays * 0.3 + 0.1);
        const shade = 0.86 + rays * 0.16;
        const color: Rgb = [
          Math.max(0, mix(a[0], b[0], t) * shade * (1.02 - pore * 0.14)),
          Math.max(0, mix(a[1], b[1], t) * shade * (1 - pore * 0.09)),
          Math.max(0, mix(a[2], b[2], t) * shade * (1 - pore * 0.05)),
        ];
        return {
          color,
          height: clamp01(0.5 + (rings - 0.5) * 0.14 + (rays - 0.5) * 0.14 - pore * 0.3),
          roughness: clamp01(0.64 + pore * 0.2 + (1 - rings) * 0.06),
          metalness: 0,
          ao: clamp01(0.88 - pore * 0.26 + rings * 0.05),
        };
      }
      // Flat-sawn growth rings with gentle cathedral figure, long fibers, and open pores.
      const warp = fbm(u, v, 2, 1, 4, grainSeed, 0.5);
      const drift = fbm(u, v, 4, 2, 3, grainSeed + 4);
      const ringsRaw = 0.5 + 0.5 * Math.sin((u * 10 + v * 0.45 + warp * 1.5 + drift * 0.4) * Math.PI * 2);
      const rings = Math.pow(ringsRaw, 2.8);
      const fibers = fbm(u, v, 120, 8, 3, grainSeed + 2, 0.55);
      const rays = periodicNoise(u * 16, v * 100, 16, 100, grainSeed + 15);
      const poreCell = periodicWorley(u * 64, v * 16, 64, 16, grainSeed + 23);
      const pore = poreCell < 0.13 ? (0.13 - poreCell) / 0.13 : 0;
      const t = clamp01(rings * 0.34 + fibers * 0.36 + rays * 0.12 + 0.12);
      const shade = 0.86 + fibers * 0.2 + (1 - rings) * 0.03;
      const color: Rgb = [
        Math.max(0, mix(a[0], b[0], t) * shade * (1.02 - pore * 0.14)),
        Math.max(0, mix(a[1], b[1], t) * shade * (1 - pore * 0.09)),
        Math.max(0, mix(a[2], b[2], t) * shade * (1 - pore * 0.05)),
      ];
      return {
        color,
        height: clamp01(0.5 + (rings - 0.5) * 0.1 + (fibers - 0.5) * 0.26 + (rays - 0.5) * 0.08 - pore * 0.26),
        roughness: clamp01(0.54 + (1 - rings) * 0.05 + pore * 0.2 + fibers * 0.05),
        metalness: 0,
        ao: clamp01(0.9 - pore * 0.28 + rings * 0.05),
      };
    }
    case 'concrete': {
      const broad = fbm(u, v, 3, 3, 5, grainSeed);
      const stain = fbm(u, v, 2, 2, 3, grainSeed + 41);
      const grit = fbm(u, v, 48, 48, 3, grainSeed + 5, 0.62);
      const aggregateCell = periodicWorley(u * 34, v * 34, 34, 34, grainSeed + 11);
      const aggregate = aggregateCell < 0.22 ? (0.22 - aggregateCell) / 0.22 : 0;
      const poreCell = periodicWorley(u * 22, v * 22, 22, 22, grainSeed + 29);
      const pore = poreCell < 0.09 ? (0.09 - poreCell) / 0.09 : 0;
      const crackNoise = Math.abs(fbm(u, v, 4, 4, 4, grainSeed + 23) - 0.5);
      const crack = crackNoise < 0.0045 ? (0.0045 - crackNoise) / 0.0045 : 0;
      const polished = variant === 'polished';
      const weathered = variant === 'weathered';
      const boardFormed = variant === 'board-formed';
      const gritAmount = polished ? 0.45 : 1;
      const t = clamp01(broad * 0.72 + grit * 0.22 * gritAmount + stain * 0.06);
      let shade =
        (1 + (stain - 0.5) * (weathered ? 0.34 : 0.2)) *
        (1 - crack * (weathered ? 0.42 : 0.34)) *
        (1 - pore * (polished ? 0.16 : 0.34)) *
        (1 + aggregate * (grit - 0.45) * 0.2 * gritAmount);
      let height =
        0.5 + (t - 0.5) * 0.34 + (grit - 0.5) * 0.22 * gritAmount + aggregate * 0.1 * gritAmount - pore * (polished ? 0.16 : 0.32) - crack * 0.22;
      let seam = 0;
      if (boardFormed) {
        const boards = 4;
        const bv = v * boards;
        const boardIndex = Math.floor(bv);
        const frac = bv - boardIndex;
        const edge = Math.min(frac, 1 - frac);
        seam = edge < 0.03 ? 1 - edge / 0.03 : 0;
        const boardTone = hash(boardIndex, 11, seed);
        const imprint = fbm(u, v, 70, 5, 2, grainSeed + 61);
        shade *= (1 + (boardTone - 0.5) * 0.1 + (imprint - 0.5) * 0.05) * (1 - seam * 0.28);
        height += (imprint - 0.5) * 0.08 - seam * 0.26;
      }
      const baseRough = polished ? 0.42 : weathered ? 0.76 : 0.8;
      const color: Rgb = [
        Math.max(0, mix(a[0], b[0], t) * shade * (1 + aggregate * 0.05)),
        Math.max(0, mix(a[1], b[1], t) * shade),
        Math.max(0, mix(a[2], b[2], t) * shade * (1 - aggregate * 0.03)),
      ];
      return {
        color,
        height: clamp01(height),
        roughness: clamp01(baseRough + broad * 0.12 + (1 - grit) * 0.07 * gritAmount + pore * (polished ? 0.03 : 0.06)),
        metalness: 0,
        ao: clamp01(0.86 + broad * 0.12) * (1 - crack * 0.24) * (1 - pore * 0.2) * (1 - seam * 0.28),
      };
    }
    case 'stone': {
      const broad = fbm(u, v, 3, 3, 5, grainSeed);
      const speck = fbm(u, v, 64, 64, 2, grainSeed + 31);
      const crystalCell = periodicWorley(u * 28, v * 28, 28, 28, grainSeed + 37);
      const crystal = crystalCell < 0.32 ? (0.32 - crystalCell) / 0.32 : 0;
      let t: number;
      let grain: number;
      let rough: number;
      let veinMask = 0;
      let veinStrength = 0;
      if (variant === 'granite') {
        const feldspar = fbm(u, v, 90, 90, 2, grainSeed + 41);
        t = clamp01(broad * 0.42 + speck * 0.3 + crystal * 0.22 + feldspar * 0.06);
        grain = (broad - 0.5) * 0.14 + (speck - 0.5) * 0.1;
        rough = 0.52 + broad * 0.2 + speck * 0.1 + (1 - crystal) * 0.06;
      } else if (variant === 'slate') {
        const bands = fbm(u, v, 3, 26, 3, grainSeed + 13);
        const cleavage = 0.5 + 0.5 * Math.sin((v * 12 + broad * 3.2) * Math.PI * 2);
        t = clamp01(bands * 0.58 + cleavage * 0.26 + speck * 0.16);
        grain = (bands - 0.5) * 0.3 + (cleavage - 0.5) * 0.1 + (speck - 0.5) * 0.1;
        rough = 0.68 + bands * 0.18 + cleavage * 0.08;
      } else {
        const limestone = variant === 'limestone';
        const warp = fbm(u, v, 4, 4, 4, grainSeed + 7);
        const veinA = Math.abs(fbm(u + warp * 0.14, v - warp * 0.1, 4, 4, 4, grainSeed + 13) - 0.5);
        const veinB = Math.abs(fbm(u - warp * 0.1, v + warp * 0.12, 7, 7, 3, grainSeed + 17) - 0.5);
        const vein = Math.min(veinA, veinB * 1.35);
        veinMask = vein < 0.022 ? (0.022 - vein) / 0.022 : 0;
        const poreCell = periodicWorley(u * 56, v * 56, 56, 56, grainSeed + 43);
        const stonePore = limestone && poreCell < 0.16 ? (0.16 - poreCell) / 0.16 : 0;
        veinStrength = veinMask * (limestone ? 0.22 : 0.62);
        grain = (broad - 0.5) * 0.12 - veinMask * (limestone ? 0.04 : 0.1) - stonePore * 0.26 + (speck - 0.5) * 0.06;
        t = clamp01(broad * 0.68 + speck * 0.2 + crystal * 0.12);
        rough = clamp01(0.64 + broad * 0.2 + veinMask * 0.1 + speck * 0.06 + stonePore * 0.1) - (limestone ? 0.1 : 0);
      }
      const color: Rgb = [
        mix(mix(a[0], b[0], t) * (1 + grain), 236, veinStrength),
        mix(mix(a[1], b[1], t) * (1 + grain), 232, veinStrength),
        mix(mix(a[2], b[2], t) * (1 + grain), 224, veinStrength),
      ];
      return {
        color,
        height: clamp01(0.5 + grain * 0.8 - veinMask * 0.16 + crystal * 0.05),
        roughness: clamp01(rough),
        metalness: 0,
        ao: clamp01(0.86 + broad * 0.12) * (1 - veinMask * 0.08),
      };
    }
    case 'metal': {
      if (variant === 'painted') {
        const orangePeel = fbm(u, v, 44, 44, 2, grainSeed + 7);
        const broad = fbm(u, v, 3, 3, 4, grainSeed + 3);
        const t = clamp01(broad * 0.72 + orangePeel * 0.28);
        const shade = 0.9 + broad * 0.18;
        const color: Rgb = [
          mix(a[0], b[0], t) * shade,
          mix(a[1], b[1], t) * shade,
          mix(a[2], b[2], t) * shade,
        ];
        return {
          color,
          height: clamp01(0.5 + (orangePeel - 0.5) * 0.16 + (broad - 0.5) * 0.07),
          roughness: clamp01(0.34 + broad * 0.14 + orangePeel * 0.06),
          metalness: 0.04,
          ao: clamp01(0.94 + broad * 0.06),
        };
      }
      if (variant === 'galvanized') {
        const spangle = periodicWorley(u * 14, v * 14, 14, 14, grainSeed + 31);
        const facet = spangle < 0.62 ? (0.62 - spangle) / 0.62 : 0;
        const facetTone = fbm(u, v, 10, 10, 2, grainSeed + 33);
        const smudge = fbm(u, v, 3, 3, 4, grainSeed + 7);
        const micro = fbm(u, v, 60, 60, 2, grainSeed + 9);
        const t = clamp01(smudge * 0.45 + facet * 0.35 + facetTone * 0.2);
        const shade = 0.84 + facet * 0.24 + t * 0.16;
        const color: Rgb = [
          mix(a[0], b[0], t) * shade,
          mix(a[1], b[1], t) * shade,
          mix(a[2], b[2], t) * shade,
        ];
        return {
          color,
          height: clamp01(0.5 + (facet - 0.5) * 0.26 + (micro - 0.5) * 0.08),
          roughness: clamp01(0.28 + facet * 0.16 + smudge * 0.14 + (1 - facetTone) * 0.08),
          metalness: 0.94,
          ao: clamp01(0.9 + smudge * 0.1),
        };
      }
      const polished = variant === 'polished';
      const anodized = variant === 'anodized';
      const brush = polished ? fbm(u, v, 6, 60, 2, grainSeed, 0.55) : fbm(u, v, 4, 160, 3, grainSeed, 0.6);
      const crossBrush = fbm(u, v, 140, 4, 2, grainSeed + 3);
      const smudge = fbm(u, v, 3, 3, 4, grainSeed + 7);
      const micro = fbm(u, v, 70, 70, 2, grainSeed + 9);
      const scratchA = fbm(wrap01(u + v), wrap01(v - u), 6, 2, 2, grainSeed + 19);
      const scratchB = fbm(wrap01(u - v), wrap01(u + v), 80, 4, 2, grainSeed + 23);
      const scratchLine = !polished && Math.max(scratchA, scratchB) > 0.78 ? 1 : 0;
      const brushWeight = polished ? 0.22 : anodized ? 0.34 : 0.4;
      const t = clamp01(brush * brushWeight + smudge * (polished ? 0.55 : 0.42) + crossBrush * (anodized ? 0.24 : 0.16));
      const shade = 0.88 + t * 0.22 - scratchLine * 0.1;
      const color: Rgb = [
        mix(a[0], b[0], t) * shade,
        mix(a[1], b[1], t) * shade,
        mix(a[2], b[2], t) * shade,
      ];
      return {
        color,
        height: clamp01(
          0.5 + (brush - 0.5) * (polished ? 0.06 : 0.24) + (crossBrush - 0.5) * 0.08 + (micro - 0.5) * 0.06 - scratchLine * 0.24,
        ),
        roughness: clamp01(
          (polished ? 0.06 : anodized ? 0.2 : 0.2) + smudge * (polished ? 0.1 : 0.2) + (1 - brush) * 0.06 - scratchLine * 0.1 + micro * 0.04,
        ),
        metalness: anodized ? 0.9 : 0.99,
        ao: clamp01(0.93 + smudge * 0.07),
      };
    }
    case 'rust': {
      const heavy = variant === 'heavy';
      const broad = fbm(u, v, 4, 4, 5, grainSeed);
      const flake = fbm(u, v, 26, 26, 3, grainSeed + 11, 0.62);
      const pitCell = periodicWorley(u * 30, v * 30, 30, 30, grainSeed + 19);
      const pit = pitCell < 0.18 ? (0.18 - pitCell) / 0.18 : 0;
      const t = clamp01(broad * 0.68 + flake * 0.32);
      const metal = clamp01((heavy ? 0.04 : 0.14) + (1 - t) * (heavy ? 0.3 : 0.5) - pit * 0.2);
      const core = smooth(clamp01((t - (heavy ? 0.36 : 0.44)) * 2.6));
      const color: Rgb = [
        Math.max(0, mix(a[0], b[0], t) * (1.12 - pit * 0.34) + core * 26),
        Math.max(0, mix(a[1], b[1], t) * (1 - pit * 0.3) + core * 6),
        Math.max(0, mix(a[2], b[2], t) * (1 - pit * 0.28)),
      ];
      return {
        color,
        height: clamp01(0.5 + (broad - 0.5) * 0.46 + (flake - 0.5) * 0.36 + core * 0.08 - pit * 0.3),
        roughness: clamp01((heavy ? 0.72 : 0.64) + flake * 0.24 + core * 0.1),
        metalness: metal,
        ao: clamp01(0.78 + broad * 0.2) * (1 - pit * 0.2),
      };
    }
    case 'dirt': {
      const broad = fbm(u, v, 4, 4, 5, grainSeed);
      if (variant === 'sand') {
        const grain = fbm(u, v, 110, 110, 2, grainSeed + 9);
        const ripple = fbm(u, v, 4, 18, 3, grainSeed + 13);
        const t = clamp01(broad * 0.45 + ripple * 0.3 + grain * 0.25);
        const shade = 0.86 + grain * 0.24;
        const color: Rgb = [
          mix(a[0], b[0], t) * shade,
          mix(a[1], b[1], t) * shade,
          mix(a[2], b[2], t) * shade,
        ];
        return {
          color,
          height: clamp01(0.44 + (ripple - 0.5) * 0.34 + (grain - 0.5) * 0.14),
          roughness: clamp01(0.84 + grain * 0.1),
          metalness: 0,
          ao: clamp01(0.84 + ripple * 0.12),
        };
      }
      if (variant === 'mud') {
        const clump = fbm(u, v, 18, 18, 3, grainSeed + 9, 0.58);
        const t = clamp01(broad * 0.55 + clump * 0.45);
        const shade = 0.78 + clump * 0.26;
        const color: Rgb = [
          mix(a[0], b[0], t) * shade,
          mix(a[1], b[1], t) * shade,
          mix(a[2], b[2], t) * shade,
        ];
        return {
          color,
          height: clamp01(0.5 + (broad - 0.5) * 0.3 + (clump - 0.5) * 0.26),
          roughness: clamp01(0.52 + clump * 0.3),
          metalness: 0,
          ao: clamp01(0.72 + clump * 0.2),
        };
      }
      const clump = fbm(u, v, 24, 24, 3, grainSeed + 9, 0.58);
      const pebbleCell = periodicWorley(u * 20, v * 20, 20, 20, grainSeed + 27);
      const pebble = pebbleCell < 0.2 ? (0.2 - pebbleCell) / 0.2 : 0;
      const t = clamp01(broad * 0.58 + clump * 0.36 + pebble * 0.06);
      const color: Rgb = [
        mix(a[0], b[0], t) * (1 + pebble * 0.22),
        mix(a[1], b[1], t) * (1 + pebble * 0.18),
        mix(a[2], b[2], t) * (1 + pebble * 0.12),
      ];
      return {
        color,
        height: clamp01(0.5 + (broad - 0.5) * 0.46 + (clump - 0.5) * 0.4 + pebble * 0.14),
        roughness: clamp01(0.84 + clump * 0.12),
        metalness: 0,
        ao: clamp01(0.76 + clump * 0.2) * (1 - pebble * 0.08),
      };
    }
    case 'fabric': {
      if (variant === 'leather') {
        const cells = periodicWorley(u * 26, v * 26, 26, 26, grainSeed + 7);
        const pebble = smooth(clamp01((0.6 - cells) / 0.5));
        const creaseField = Math.abs(fbm(u, v, 6, 6, 3, grainSeed + 13) - 0.5);
        const crease = creaseField < 0.045 ? 1 - creaseField / 0.045 : 0;
        const broad = fbm(u, v, 3, 3, 3, grainSeed + 19);
        const poreCell = periodicWorley(u * 64, v * 64, 64, 64, grainSeed + 23);
        const pore = poreCell < 0.1 ? (0.1 - poreCell) / 0.1 : 0;
        const t = clamp01(broad * 0.5 + pebble * 0.3 + crease * 0.2);
        const shade = 0.82 + pebble * 0.2 - crease * 0.22;
        const color: Rgb = [
          mix(a[0], b[0], t) * shade,
          mix(a[1], b[1], t) * shade,
          mix(a[2], b[2], t) * shade,
        ];
        return {
          color,
          height: clamp01(0.4 + pebble * 0.28 - crease * 0.25 - pore * 0.15 + (broad - 0.5) * 0.12),
          roughness: clamp01(0.42 + (1 - pebble) * 0.16 + broad * 0.16 + pore * 0.1),
          metalness: 0,
          ao: clamp01(0.72 + pebble * 0.24 - crease * 0.1),
        };
      }
      const threads = variant === 'linen' ? 34 : variant === 'twill' ? 40 : variant === 'denim' ? 52 : 44;
      const warp = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * threads + Math.sin(v * Math.PI * 2 * 4) * 0.5);
      const weft = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * threads + Math.sin(u * Math.PI * 2 * 4) * 0.5);
      const over = (Math.floor(u * threads) + Math.floor(v * threads)) % 2 === 0;
      const weave = over ? warp : weft;
      const twillFactor = variant === 'twill' || variant === 'denim' ? 13 : 7;
      const twill = 0.5 + 0.5 * Math.sin((u + v) * Math.PI * 2 * twillFactor + Math.sin(u * Math.PI * 2) * 0.8);
      const directional = fbm(u, v, 150, 10, 2, grainSeed + 3, 0.55);
      const slub = variant === 'linen' ? (fbm(u, v, 6, 90, 2, grainSeed + 5) - 0.5) * 0.24 : 0;
      const fuzz = fbm(u, v, 48, 48, 3, grainSeed);
      const broad = fbm(u, v, 3, 3, 3, grainSeed + 11);
      const twillWeight = variant === 'twill' || variant === 'denim' ? 0.26 : 0.14;
      const t = clamp01(weave * 0.46 + twill * twillWeight + fuzz * 0.2 + broad * 0.16 + slub + 0.05);
      const shade = 0.7 + weave * 0.32 + twill * (twillWeight * 0.8) + (directional - 0.5) * 0.12 + slub * 0.4;
      const color: Rgb = [
        mix(a[0], b[0], t) * shade,
        mix(a[1], b[1], t) * shade,
        mix(a[2], b[2], t) * shade,
      ];
      return {
        color,
        height: clamp01(0.24 + weave * 0.44 + twill * (twillWeight * 0.9) + fuzz * 0.18 + slub * 0.3),
        roughness: clamp01(0.8 + fuzz * 0.15 + (1 - weave) * 0.04),
        metalness: 0,
        ao: clamp01(0.62 + weave * 0.34 + twill * 0.06),
      };
    }
    case 'plastic': {
      const broad = fbm(u, v, 3, 3, 3, grainSeed);
      const peelFreq = variant === 'textured' ? 30 : 46;
      const orangePeel = fbm(u, v, peelFreq, peelFreq, 2, grainSeed + 7);
      const microScratch = fbm(u, v, 9, 60, 2, grainSeed + 13);
      const scratchLine = variant === 'gloss' && microScratch > 0.82 ? 1 : 0;
      const t = clamp01(broad * 0.68 + orangePeel * 0.32);
      const peelAmount = variant === 'gloss' ? 0.06 : variant === 'matte' ? 0.2 : 0.42;
      const baseRough = variant === 'gloss' ? 0.14 : variant === 'matte' ? 0.56 : 0.38;
      const color: Rgb = [
        mix(a[0], b[0], t) * (1 - scratchLine * 0.05),
        mix(a[1], b[1], t) * (1 - scratchLine * 0.05),
        mix(a[2], b[2], t) * (1 - scratchLine * 0.05),
      ];
      return {
        color,
        height: clamp01(0.5 + (orangePeel - 0.5) * peelAmount + (broad - 0.5) * 0.08 - scratchLine * 0.12),
        roughness: clamp01(baseRough + broad * 0.12 + orangePeel * 0.05 + scratchLine * 0.1),
        metalness: 0,
        ao: clamp01(0.94 + broad * 0.06),
      };
    }
    case 'glass': {
      if (variant === 'frosted') {
        const frost = fbm(u, v, 70, 70, 3, grainSeed + 5);
        const broad = fbm(u, v, 3, 3, 3, grainSeed);
        const t = clamp01(broad * 0.6 + frost * 0.4);
        const color: Rgb = [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
        return {
          color,
          height: clamp01(0.5 + (frost - 0.5) * 0.3),
          roughness: clamp01(0.3 + frost * 0.2),
          metalness: 0,
          ao: 0.97,
        };
      }
      const smudge = fbm(u, v, 3, 3, 4, grainSeed);
      const streak = fbm(u, v, 8, 36, 2, grainSeed + 9);
      const wipe = streak > 0.73 ? 0.35 : 0;
      const color: Rgb = [mix(a[0], b[0], smudge), mix(a[1], b[1], smudge), mix(a[2], b[2], smudge)];
      return {
        color,
        height: clamp01(0.5 + (smudge - 0.5) * 0.1 + wipe * 0.04),
        roughness: clamp01(0.03 + smudge * 0.1 + wipe * 0.16),
        metalness: 0,
        ao: 0.98,
      };
    }
    case 'organic': {
      const mottle = fbm(u, v, 3, 3, 4, grainSeed + 21);
      if (variant === 'hide') {
        const cell = periodicWorley(u * 22, v * 22, 22, 22, grainSeed + 5);
        const pebble = smooth(clamp01((0.6 - cell) / 0.5));
        const creaseField = Math.abs(fbm(u, v, 6, 6, 3, grainSeed + 11) - 0.5);
        const crease = creaseField < 0.04 ? 1 - creaseField / 0.04 : 0;
        const t = clamp01(mottle * 0.5 + pebble * 0.35 + crease * 0.15);
        const shade = 0.7 + pebble * 0.34 - crease * 0.16;
        const color: Rgb = [
          mix(a[0], b[0], t) * shade,
          mix(a[1], b[1], t) * shade,
          mix(a[2], b[2], t) * shade,
        ];
        return {
          color,
          height: clamp01(0.28 + pebble * 0.46 - crease * 0.22 + (mottle - 0.5) * 0.1),
          roughness: clamp01(0.46 + (1 - pebble) * 0.2 + mottle * 0.14),
          metalness: 0,
          ao: clamp01(0.66 + pebble * 0.3 - crease * 0.08),
        };
      }
      if (variant === 'scales') {
        const cell = periodicWorley(u * 22, v * 14, 22, 14, grainSeed + 5);
        const dome = smooth(clamp01((0.62 - cell) / 0.45));
        const t = clamp01(mottle * 0.55 + dome * 0.45);
        const shade = 0.62 + dome * 0.46;
        const color: Rgb = [
          mix(a[0], b[0], t) * shade,
          mix(a[1], b[1], t) * shade,
          mix(a[2], b[2], t) * shade,
        ];
        return {
          color,
          height: clamp01(0.2 + dome * 0.55 + (mottle - 0.5) * 0.12),
          roughness: clamp01(0.36 + (1 - dome) * 0.28 + mottle * 0.1),
          metalness: 0,
          ao: clamp01(0.58 + dome * 0.38),
        };
      }
      const poreCell = periodicWorley(u * 54, v * 54, 54, 54, grainSeed + 5);
      const pore = poreCell < 0.14 ? (0.14 - poreCell) / 0.14 : 0;
      const wrinkles = fbm(u, v, 16, 9, 4, grainSeed + 11, 0.55);
      const crossWrinkles = fbm(v, u, 9, 16, 4, grainSeed + 12, 0.55);
      const veinField = Math.abs(fbm(u + wrinkles * 0.1, v, 5, 5, 4, grainSeed + 17) - 0.5);
      const vein = veinField < 0.02 ? (0.02 - veinField) / 0.02 : 0;
      const t = clamp01(mottle * 0.5 + wrinkles * 0.3 + crossWrinkles * 0.2);
      const shade = 1 - pore * 0.3 + vein * 0.08;
      const color: Rgb = [
        mix(a[0], b[0], t) * shade,
        mix(a[1], b[1], t) * shade * (1 - vein * 0.06),
        mix(a[2], b[2], t) * shade * (1 - vein * 0.02),
      ];
      return {
        color,
        height: clamp01(0.5 + (wrinkles - 0.5) * 0.32 + (crossWrinkles - 0.5) * 0.14 + vein * 0.12 - pore * 0.28),
        roughness: clamp01(0.42 + wrinkles * 0.2 + mottle * 0.12 + pore * 0.16),
        metalness: 0,
        ao: clamp01(0.86 + wrinkles * 0.1) * (1 - pore * 0.18),
      };
    }
    case 'water': {
      const rippled = variant === 'rippled';
      const wave = fbm(u, v, 5, 5, 4, grainSeed);
      const rippleFreq = rippled ? 14 : 10;
      const ripple = fbm(u + wave * 0.25, v - wave * 0.2, rippleFreq, rippleFreq, 3, grainSeed + 13);
      const causticField = Math.abs(fbm(u + wave * 0.3, v + ripple * 0.2, 6, 6, 3, grainSeed + 31) - 0.5);
      const caustic = causticField < 0.026 ? (0.026 - causticField) / 0.026 : 0;
      const t = clamp01(wave * (rippled ? 0.52 : 0.72) + ripple * (rippled ? 0.48 : 0.28));
      const color: Rgb = [
        mix(a[0], b[0], t) + caustic * 22,
        mix(a[1], b[1], t) + caustic * 26,
        mix(a[2], b[2], t) + caustic * 28,
      ];
      return {
        color,
        height: clamp01(
          0.5 + (wave - 0.5) * (rippled ? 0.56 : 0.4) + (ripple - 0.5) * (rippled ? 0.46 : 0.26) + caustic * 0.04,
        ),
        roughness: clamp01((rippled ? 0.1 : 0.04) + (1 - wave) * 0.14 - caustic * 0.02),
        metalness: 0.06,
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
    const diagonal = fbm(wrap01(u + v), wrap01(v - u), 6 * layer.scale, 48 * layer.scale, 2, layerSeed);
    const cross = fbm(wrap01(u - v), wrap01(u + v), 48 * layer.scale, 6 * layer.scale, 2, layerSeed + 31);
    const fine = fbm(u, v, 4 * layer.scale, 120 * layer.scale, 2, layerSeed + 53);
    mask = Math.max(diagonal, cross, fine) > 0.74 ? 1 : 0;
  } else if (layer.type === 'wet') {
    const broad = fbm(u, v, 3, 3, 4, layerSeed);
    mask = smooth(clamp01((broad - (1 - layer.opacity * 0.3)) * 3));
  } else if (layer.type === 'cracks') {
    const field = Math.abs(fbm(u, v, 5 * layer.scale, 5 * layer.scale, 4, layerSeed) - 0.5);
    const gate = smooth(clamp01((fbm(u, v, 3, 3, 3, layerSeed + 17) - 0.38) * 4));
    const width = 0.008 + layer.opacity * 0.014;
    mask = field < width ? smooth(1 - field / width) * gate : 0;
  } else if (layer.type === 'fingerprints') {
    const gate = smooth(
      clamp01((fbm(u, v, 4 * layer.scale, 4 * layer.scale, 3, layerSeed) - (1 - layer.opacity * 0.5)) * 5),
    );
    const warp = fbm(u, v, 9, 9, 2, layerSeed + 5) * 5;
    const ridges =
      0.5 +
      0.5 * Math.sin((Math.hypot((u - 0.5) * 1.9, (v - 0.5) * 1.15) * 44 * layer.scale + warp) * Math.PI * 2);
    mask = gate * smooth(clamp01((ridges - 0.3) * 2.4));
  } else if (layer.type === 'oxidation') {
    const pattern = fbm(u, v, 6 * layer.scale, 6 * layer.scale, 5, layerSeed);
    const cells = Math.max(2, Math.round(20 * layer.scale));
    const pitCell = periodicWorley(u * cells, v * cells, cells, cells, layerSeed + 9);
    const pit = pitCell < 0.28 ? (0.28 - pitCell) / 0.28 : 0;
    mask = smooth(clamp01((pattern * 0.84 + pit * 0.16 - layer.threshold) * 7 + layer.opacity * 0.25));
  } else {
    const pattern = fbm(u, v, 8 * layer.scale, 8 * layer.scale, 5, layerSeed);
    const fine = fbm(u, v, 34 * layer.scale, 34 * layer.scale, 2, layerSeed + 3);
    const value = pattern * 0.76 + fine * 0.24;
    mask = smooth(clamp01((value - layer.threshold) * 7 + layer.opacity * 0.3));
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
          : layer.type === 'cracks'
            ? clamp01(sample.height - mask * 0.32)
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
  const heightData = new Uint8Array(pixels * 4);
  const heights = new Float32Array(pixels);
  const rgbA = colorRgb(options.colorA);
  const rgbB = colorRgb(options.colorB);

  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const index = y * width + x;
      const offset = index * 4;
      let sample = baseSample(type, u, v, seed, rgbA, rgbB, options.variant, options.direction);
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
      const heightByte = Math.round(clamp01(heights[y * width + x] ?? 0.5) * 255);
      heightData[offset] = heightByte;
      heightData[offset + 1] = heightByte;
      heightData[offset + 2] = heightByte;
      heightData[offset + 3] = 255;
    }
  }

  return { width, height, color, normal, roughness, metalness, ao, heightData };
}

/** Returns the default surface families accepted by `nx.textures.createSurface()`. */
export function surfaceTypes(): readonly SurfaceType[] {
  return SURFACE_TYPES;
}

/** Returns the overlay layer kinds accepted by surface options. */
export function surfaceLayerTypes(): readonly SurfaceLayerType[] {
  return LAYER_TYPES;
}

/** Returns the supported named variants for a surface family. */
export function surfaceVariants(type: SurfaceType): readonly string[] {
  return SURFACE_VARIANTS[type];
}
