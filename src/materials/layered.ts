import { invalid, readNumber } from '../core/readers.js';
import type { ColorInput } from '../core/types.js';
import type { SurfaceLayerOptions, SurfaceType } from '../textures/surfaceTypes.js';
import type { MaterialOptions } from './types.js';
import { materialOptionsFromResolved, validateMaterialOptions } from './validation.js';
import type { ResolvedMaterialOptions } from './validation.js';

/** Options for a layered PBR material generated from a procedural surface. */
export interface LayeredMaterialOptions {
  /** Optional display name. */
  name?: string;
  /** Physical surface family generated for the base maps. */
  surface: SurfaceType;
  /** Base PBR material options. Color, metalness, roughness, and maps are derived from the surface unless explicitly set. */
  base?: MaterialOptions;
  /** Optional overlay layers baked into the generated maps. */
  layers?: readonly SurfaceLayerOptions[];
  /** Deterministic seed. Integer from 0 to 2147483647. Default: 1. */
  seed?: number;
  /** Square map size in pixels. Integer from 16 to 1024. Default: 256. */
  size?: number;
  /** Texture repeat as [u, v]. Range 0.001 to 100. Default: [1, 1]. */
  repeat?: readonly [number, number];
  /** Normal map strength from 0 to 10. Default: 1. */
  normalStrength?: number;
  /** Height and normal detail strength from 0 to 4. Default: 1. */
  detail?: number;
  /** Parallax offset strength for the generated height map. Range 0 to 0.25. Default: 0.02. Use 0 to disable. */
  parallaxScale?: number;
  /** Surface variant name passed to the surface generator, such as `walnut`, `brushed`, `marble`, or `leather`. */
  variant?: string;
  /** Grain, brush, weave, and board direction in texture space. Default: 'vertical'. */
  direction?: 'vertical' | 'horizontal';
}

/** Internal resolved layered material description. */
export interface ResolvedLayeredMaterialOptions {
  readonly base: ResolvedMaterialOptions;
  readonly surface: SurfaceType;
  readonly layers: readonly SurfaceLayerOptions[];
  readonly seed: number;
  readonly size: number;
  readonly repeat: readonly [number, number];
  readonly normalStrength: number;
  readonly detail: number;
  readonly parallaxScale: number;
  readonly variant: string | undefined;
  readonly direction: 'vertical' | 'horizontal' | undefined;
  readonly explicitColor: ColorInput | undefined;
  readonly explicitRoughness: number | undefined;
  readonly explicitMetalness: number | undefined;
  readonly usesPresetShading: boolean;
}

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

/** Validates layered material options and resolves the base material. */
export function resolveLayeredMaterialOptions(
  options: LayeredMaterialOptions,
  path = 'material.layered',
): ResolvedLayeredMaterialOptions {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw invalid(path, `${path} must be an object.`, 'Pass surface, base, and layer options.');
  }
  const record = options as unknown as Record<string, unknown>;
  if (typeof record.surface !== 'string' || !SURFACE_TYPES.includes(record.surface as SurfaceType)) {
    throw invalid(
      `${path}.surface`,
      `${path}.surface must be one of: ${SURFACE_TYPES.join(', ')}.`,
      'Use a supported surface type.',
    );
  }
  const baseRaw = record.base === undefined ? {} : record.base;
  if (baseRaw === null || typeof baseRaw !== 'object' || Array.isArray(baseRaw)) {
    throw invalid(`${path}.base`, `${path}.base must be an object.`, 'Pass MaterialOptions.');
  }
  const baseRecord = baseRaw as Record<string, unknown>;
  const baseInput: MaterialOptions = {
    ...(baseRecord as MaterialOptions),
    ...(record.name !== undefined ? { name: record.name as string } : {}),
  };
  const base = validateMaterialOptions(baseInput, `${path}.base`);
  if (record.layers !== undefined && !Array.isArray(record.layers)) {
    throw invalid(`${path}.layers`, `${path}.layers must be an array.`, 'Pass surface layer options.');
  }
  const layers = (record.layers as SurfaceLayerOptions[] | undefined)?.slice() ?? [];
  const seed = readNumber(record.seed, `${path}.seed`, {
    fallback: 1,
    min: 0,
    max: 2147483647,
    integer: true,
  });
  const size = readNumber(record.size, `${path}.size`, {
    fallback: 256,
    min: 16,
    max: 1024,
    integer: true,
  });
  const repeatValue = record.repeat;
  let repeat: readonly [number, number] = [1, 1];
  if (repeatValue !== undefined) {
    if (!Array.isArray(repeatValue) || repeatValue.length !== 2) {
      throw invalid(`${path}.repeat`, `${path}.repeat must be [u, v].`, 'Pass [u, v].');
    }
    repeat = [
      readNumber(repeatValue[0], `${path}.repeat.u`, { min: 0.001, max: 100 }),
      readNumber(repeatValue[1], `${path}.repeat.v`, { min: 0.001, max: 100 }),
    ];
  }
  return {
    base,
    surface: record.surface as SurfaceType,
    layers,
    seed,
    size,
    repeat,
    normalStrength: readNumber(record.normalStrength, `${path}.normalStrength`, {
      fallback: 1,
      min: 0,
      max: 10,
    }),
    detail: readNumber(record.detail, `${path}.detail`, { fallback: 1, min: 0, max: 4 }),
    parallaxScale: readNumber(record.parallaxScale, `${path}.parallaxScale`, {
      fallback: 0.02,
      min: 0,
      max: 0.25,
    }),
    variant:
      record.variant === undefined
        ? undefined
        : typeof record.variant === 'string'
          ? record.variant
          : (() => {
              throw invalid(`${path}.variant`, `${path}.variant must be a string.`, 'Pass a supported surface variant name.');
            })(),
    direction:
      record.direction === undefined
        ? undefined
        : record.direction === 'vertical' || record.direction === 'horizontal'
          ? record.direction
          : (() => {
              throw invalid(`${path}.direction`, `${path}.direction must be 'vertical' or 'horizontal'.`, 'Pass a supported surface direction.');
            })(),
    explicitColor: baseRecord.color as ColorInput | undefined,
    explicitRoughness: baseRecord.roughness as number | undefined,
    explicitMetalness: baseRecord.metalness as number | undefined,
    usesPresetShading: base.preset !== undefined,
  };
}

/** Builds untextured base material options from resolved layered settings. */
export function layeredBaseOptions(resolved: ResolvedLayeredMaterialOptions): MaterialOptions {
  const options = materialOptionsFromResolved(resolved.base);
  const rough = resolved.explicitRoughness !== undefined || resolved.usesPresetShading;
  const metal = resolved.explicitMetalness !== undefined || resolved.usesPresetShading;
  return {
    ...options,
    color: resolved.explicitColor ?? '#ffffff',
    roughness: rough ? resolved.base.roughness : 1,
    metalness: metal ? resolved.base.metalness : 1,
    normalScale: [resolved.normalStrength, resolved.normalStrength],
  };
}
