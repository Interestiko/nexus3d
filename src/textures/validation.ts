import {
  assertRecord,
  invalid,
  readColor,
  readEnum,
  readNumber,
  readOptionalString,
} from '../core/validation.js';
import { readBoolean } from '../core/readers.js';
import type { ColorInput } from '../core/types.js';
import {
  MAX_PROCEDURAL_TEXTURE_SIZE,
  PROCEDURAL_TEXTURE_TYPES,
  TEXTURE_WRAPS,
} from './constants.js';
import type { ProceduralTextureOptions, ProceduralTextureType, TextureWrap } from './types.js';

/** Validated internal UV transform and sampling settings. */
export interface TextureTransform {
  repeat: readonly [number, number];
  offset: readonly [number, number];
  wrap: TextureWrap;
  rotation: number;
  anisotropy: number;
  generateMipmaps: boolean;
}

/** Reads UV transform and sampling fields with shared defaults. */
export function readTextureSettings(record: Record<string, unknown>, path: string): TextureTransform {
  return {
    repeat: readVec2(record.repeat, `${path}.repeat`, [1, 1], 0.001, 100),
    offset: readVec2(record.offset, `${path}.offset`, [0, 0], -100, 100),
    wrap: readEnum<TextureWrap>(record.wrap, `${path}.wrap`, TEXTURE_WRAPS, 'repeat'),
    rotation: readNumber(record.rotation, `${path}.rotation`, { fallback: 0, min: -360, max: 360 }),
    anisotropy: readNumber(record.anisotropy, `${path}.anisotropy`, { fallback: 1, min: 1, max: 16 }),
    generateMipmaps: readBoolean(record.generateMipmaps, `${path}.generateMipmaps`, true),
  };
}
import type { ResolvedProceduralTextureOptions } from './procedural.js';

export {
  MAX_PROCEDURAL_TEXTURE_SIZE,
  PROCEDURAL_TEXTURE_TYPES,
  TEXTURE_WRAPS,
} from './constants.js';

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

export function validateProceduralTextureOptions(
  options: ProceduralTextureOptions,
  path = 'texture',
): ResolvedProceduralTextureOptions {
  const record = assertRecord(options, path);
  const typeValue = record.type;
  if (typeof typeValue !== 'string' || !PROCEDURAL_TEXTURE_TYPES.includes(typeValue as ProceduralTextureType)) {
    throw invalid(
      `${path}.type`,
      `${path}.type must be one of: ${PROCEDURAL_TEXTURE_TYPES.join(', ')}.`,
      'Use one of the listed procedural texture types.',
    );
  }
  const type = typeValue as ProceduralTextureType;

  const width = readNumber(record.width, `${path}.width`, {
    fallback: 64,
    min: 1,
    max: MAX_PROCEDURAL_TEXTURE_SIZE,
    integer: true,
  });
  const height = readNumber(record.height, `${path}.height`, {
    fallback: width,
    min: 1,
    max: MAX_PROCEDURAL_TEXTURE_SIZE,
    integer: true,
  });
  const cells = readNumber(record.cells, `${path}.cells`, {
    fallback: 8,
    min: 1,
    max: 64,
    integer: true,
  });

  const defaultA: ColorInput = type === 'checker' ? '#ffffff' : type === 'gradient' ? '#000000' : '#808080';
  const defaultB: ColorInput = type === 'checker' ? '#000000' : type === 'gradient' ? '#ffffff' : '#808080';

  const settings = readTextureSettings(record, path);
  return {
    type,
    name: readOptionalString(record.name, `${path}.name`),
    width,
    height,
    cells,
    colorA: type === 'checker' || type === 'gradient'
      ? readColor(record.colorA, `${path}.colorA`, defaultA)
      : defaultA,
    colorB: type === 'checker' || type === 'gradient'
      ? readColor(record.colorB, `${path}.colorB`, defaultB)
      : defaultB,
    strength: readNumber(record.strength, `${path}.strength`, {
      fallback: 1,
      min: 0,
      max: 10,
    }),
    ...settings,
  };
}

export interface ResolvedTextureLoadOptions extends TextureTransform {
  name?: string;
}

export function validateTextureLoadOptions(
  options: unknown,
  path = 'texture',
): ResolvedTextureLoadOptions {
  const record = options === undefined ? {} : assertRecord(options, path);
  return {
    name: readOptionalString(record.name, `${path}.name`),
    ...readTextureSettings(record, path),
  };
}
