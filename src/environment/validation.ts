import { NexusError } from '../core/errors.js';
import {
  assertRecord,
  invalid,
  readEnum,
  readNumber,
} from '../core/readers.js';
import { isTextureHandle } from '../textures/TextureHandle.js';
import type { TextureHandle } from '../textures/TextureHandle.js';
import type { EnvironmentPreset } from './types.js';

export const ENVIRONMENT_PRESET_NAMES: readonly EnvironmentPreset[] = [
  'studio',
  'neutral',
  'sunset',
  'night',
];

/** Fully validated environment settings. */
export interface ResolvedEnvironmentOptions {
  preset: EnvironmentPreset | null;
  texture: TextureHandle | null;
  intensity: number;
  rotation: number;
}

/** Validates environment options and merges partial updates with a base state. */
export function resolveEnvironmentOptions(
  value: unknown,
  path = 'scene.environment',
  base?: ResolvedEnvironmentOptions | null,
): ResolvedEnvironmentOptions {
  const record = assertRecord(value, path);
  const presetProvided = record.preset !== undefined;
  const textureProvided = record.texture !== undefined;
  if (presetProvided && textureProvided) {
    throw invalid(
      `${path}.preset`,
      `${path}.preset and ${path}.texture cannot both be set.`,
      'Set only one environment source.',
    );
  }

  let preset: EnvironmentPreset | null;
  let texture: TextureHandle | null;
  if (presetProvided) {
    preset = readEnum<EnvironmentPreset>(record.preset, `${path}.preset`, ENVIRONMENT_PRESET_NAMES, 'studio');
    texture = null;
  } else if (textureProvided) {
    if (!isTextureHandle(record.texture)) {
      throw invalid(
        `${path}.texture`,
        `${path}.texture must be a texture from nx.textures.`,
        'Pass an equirectangular texture handle returned by nx.textures.load() or nx.textures.create().',
      );
    }
    if (record.texture.disposed) {
      throw new NexusError('DISPOSED', `Texture "${record.texture.name}" is disposed.`, {
        path: `${path}.texture`,
        hint: 'Create or load a new texture with nx.textures.',
      });
    }
    preset = null;
    texture = record.texture;
  } else if (base !== undefined && base !== null) {
    preset = base.preset;
    texture = base.texture;
  } else {
    preset = 'studio';
    texture = null;
  }

  if (texture !== null && texture.disposed) {
    throw new NexusError('DISPOSED', `Texture "${texture.name}" is disposed.`, {
      path: `${path}.texture`,
      hint: 'Create or load a new texture with nx.textures.',
    });
  }

  return {
    preset,
    texture,
    intensity: readNumber(record.intensity, `${path}.intensity`, {
      fallback: base?.intensity ?? 1,
      min: 0,
      max: 20,
    }),
    rotation: readNumber(record.rotation, `${path}.rotation`, {
      fallback: base?.rotation ?? 0,
      min: -360,
      max: 360,
    }),
  };
}
