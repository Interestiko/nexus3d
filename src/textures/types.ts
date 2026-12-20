import type { ColorInput } from '../core/types.js';

/** How a texture repeats outside the 0..1 range. */
export type TextureWrap = 'repeat' | 'clamp';

/** Built-in procedural texture patterns. */
export type ProceduralTextureType = 'checker' | 'gradient' | 'noise' | 'normal';

/** Options for a procedural texture. */
export interface ProceduralTextureOptions {
  /** Pattern to generate. */
  type: ProceduralTextureType;
  /** Optional display name. */
  name?: string;
  /** Texture width in pixels. Range 1 to 1024. Default: 64. */
  width?: number;
  /** Texture height in pixels. Range 1 to 1024. Defaults to width. */
  height?: number;
  /** Pattern cells across the texture. Range 1 to 64. Default: 8. */
  cells?: number;
  /** First color for checker and gradient patterns. */
  colorA?: ColorInput;
  /** Second color for checker and gradient patterns. */
  colorB?: ColorInput;
  /** Normal map slope strength. Range 0 to 10. Default: 1. */
  strength?: number;
  /** Texture repeat as [u, v]. Range 0.001 to 100. Default: [1, 1]. */
  repeat?: readonly [number, number];
  /** Texture offset as [u, v]. Range -100 to 100. Default: [0, 0]. */
  offset?: readonly [number, number];
  /** Wrap mode. Default: 'repeat'. */
  wrap?: TextureWrap;
}

/** Options for loading a texture from a URL. */
export interface TextureLoadOptions {
  /** Optional display name. */
  name?: string;
  /** Texture repeat as [u, v]. Range 0.001 to 100. Default: [1, 1]. */
  repeat?: readonly [number, number];
  /** Texture offset as [u, v]. Range -100 to 100. Default: [0, 0]. */
  offset?: readonly [number, number];
  /** Wrap mode. Default: 'repeat'. */
  wrap?: TextureWrap;
}

/** A public texture handle. Textures are owned by the engine texture library. */
export interface NexusTexture {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Texture width in pixels. */
  readonly width: number;
  /** Texture height in pixels. */
  readonly height: number;
  /** Texture source kind. */
  readonly source: 'procedural' | 'loaded';
  /** True after disposal. */
  readonly disposed: boolean;
  /** Releases the GPU textures owned by this handle. Safe to call more than once. */
  dispose(): void;
}

/** Counts of textures in the engine texture library. */
export interface TextureManagerSnapshot {
  /** Number of texture handles created during this engine session. */
  readonly count: number;
  /** Number of texture handles that are not disposed. */
  readonly live: number;
  /** Live procedural textures. */
  readonly procedural: number;
  /** Live loaded textures. */
  readonly loaded: number;
}

/** The public texture library surface at `nx.textures`. */
export interface TextureManagerApi {
  /** Generates a procedural texture. */
  create(options: ProceduralTextureOptions): NexusTexture;
  /** Generates a coherent PBR surface map set for a physical surface family. */
  createSurface(options: import('./surfaceTypes.js').SurfaceOptions): import('./surfaceTypes.js').NexusSurface;
  /** Loads an image texture from a URL. Rejects with `TEXTURE_LOAD_FAILED` on error. */
  load(url: string, options?: TextureLoadOptions): Promise<NexusTexture>;
  /** Returns a copy of all texture handles. */
  list(): readonly NexusTexture[];
  /** Returns texture library counts. */
  snapshot(): TextureManagerSnapshot;
}
