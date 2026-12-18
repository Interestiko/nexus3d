import type { ProceduralTextureType, TextureWrap } from './types.js';

/** Procedural texture pattern names. */
export const PROCEDURAL_TEXTURE_TYPES: readonly ProceduralTextureType[] = [
  'checker',
  'gradient',
  'noise',
  'normal',
];

/** Texture wrap mode names. */
export const TEXTURE_WRAPS: readonly TextureWrap[] = ['repeat', 'clamp'];

/** Maximum width or height of a procedural texture in pixels. */
export const MAX_PROCEDURAL_TEXTURE_SIZE = 1024;
