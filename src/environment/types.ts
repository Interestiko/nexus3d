import type { NexusTexture } from '../textures/types.js';

/** Built-in procedural lighting environments. */
export type EnvironmentPreset = 'studio' | 'neutral' | 'sunset' | 'night';

/** Options for scene environment lighting. */
export interface EnvironmentOptions {
  /** Built-in lighting environment. Default: 'studio'. Cannot be combined with `texture`. */
  preset?: EnvironmentPreset;
  /** Equirectangular texture handled by `nx.textures`. Cannot be combined with `preset`. */
  texture?: NexusTexture;
  /** Environment light intensity. Range 0 to 20. Default: 1. */
  intensity?: number;
  /** Environment rotation around the Y axis in degrees. Range -360 to 360. Default: 0. */
  rotation?: number;
}

/** Current scene environment settings returned by `scene.environment`. */
export interface EnvironmentState {
  /** Environment preset in use, or null for a texture. */
  readonly preset: EnvironmentPreset | null;
  /** Environment texture id, or null. */
  readonly textureId: string | null;
  /** Environment lighting intensity. */
  readonly intensity: number;
  /** Environment rotation around Y in degrees. */
  readonly rotation: number;
}
