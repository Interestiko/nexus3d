import {
  assertRecord,
  readBoolean,
  readColor,
  readEnum,
  readNumber,
  readOptionalString,
  readVec3,
} from '../core/readers.js';
import type { ParticleBlending, ParticleOptions, ResolvedParticleOptions } from './types.js';

export const PARTICLE_BLENDING_MODES: readonly ParticleBlending[] = ['additive', 'normal'];

/** Validates particle options and fills defaults. */
export function validateParticleOptions(
  value: ParticleOptions = {},
  path = 'particles',
): ResolvedParticleOptions {
  const record = assertRecord(value, path);
  return {
    name: readOptionalString(record.name, `${path}.name`),
    count: readNumber(record.count, `${path}.count`, {
      fallback: 300,
      min: 1,
      max: 50000,
      integer: true,
    }),
    position: readVec3(record.position, `${path}.position`, [0, 0, 0]),
    color: readColor(record.color, `${path}.color`, '#9fd4ff'),
    size: readNumber(record.size, `${path}.size`, {
      fallback: 0.12,
      min: 0.01,
      max: 10,
    }),
    speed: readNumber(record.speed, `${path}.speed`, {
      fallback: 0.6,
      min: 0.1,
      max: 10,
    }),
    spread: readNumber(record.spread, `${path}.spread`, {
      fallback: 1.5,
      min: 0,
      max: 50,
    }),
    height: readNumber(record.height, `${path}.height`, {
      fallback: 3,
      min: 0.1,
      max: 50,
    }),
    opacity: readNumber(record.opacity, `${path}.opacity`, {
      fallback: 0.85,
      min: 0,
      max: 1,
    }),
    blending: readEnum<ParticleBlending>(
      record.blending,
      `${path}.blending`,
      PARTICLE_BLENDING_MODES,
      'additive',
    ),
    fallback: readBoolean(record.fallback, `${path}.fallback`, false),
  };
}
