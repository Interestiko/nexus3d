import type { ColorInput, Vec3 } from '../core/types.js';

/** Blend modes for particle sprites. */
export type ParticleBlending = 'additive' | 'normal';

/** Options for {@link ParticleManagerApi.add}. */
export interface ParticleOptions {
  /** Display name. */
  name?: string;
  /** Number of particles. Integer from 1 to 50000. Default: 300. */
  count?: number;
  /** Emitter position in world units. Default: `[0, 0, 0]`. */
  position?: Vec3;
  /** Particle color. Default: `#9fd4ff`. */
  color?: ColorInput;
  /** Particle world size in units. Range 0.01 to 10. Default: 0.12. */
  size?: number;
  /** Rise speed multiplier. Range 0.1 to 10. Default: 0.6. */
  speed?: number;
  /** Horizontal spawn radius in units. Range 0 to 50. Default: 1.5. */
  spread?: number;
  /** Rise height before a particle loops in units. Range 0.1 to 50. Default: 3. */
  height?: number;
  /** Overall opacity. Range 0 to 1. Default: 0.85. */
  opacity?: number;
  /** Blend mode. Default: `additive`. */
  blending?: ParticleBlending;
  /** Use the Points fallback instead of instanced sprites. Default: false. */
  fallback?: boolean;
}

/** Fully validated particle options. */
export interface ResolvedParticleOptions {
  name?: string;
  count: number;
  position: Vec3;
  color: ColorInput;
  size: number;
  speed: number;
  spread: number;
  height: number;
  opacity: number;
  blending: ParticleBlending;
  fallback: boolean;
}

/** A public handle for one particle system. */
export interface NexusParticles {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Number of particles. */
  readonly count: number;
  /** Emitter position. */
  readonly position: readonly [number, number, number];
  /** Whether the system is drawn. */
  readonly enabled: boolean;
  /** True when the Points fallback is in use. */
  readonly fallbackActive: boolean;
  /** Enables or disables drawing and returns this handle for chaining. */
  setEnabled(enabled: boolean): this;
  /** Switches between the instanced-sprite path and the Points fallback. */
  setFallback(fallback: boolean): this;
  /** Moves the emitter and returns this handle for chaining. */
  setPosition(x: number, y: number, z: number): this;
  /** Sets opacity from 0 to 1 and returns this handle for chaining. */
  setOpacity(opacity: number): this;
  /** Removes the particle system from its scene. */
  dispose(): void;
}

/** Scene particle systems. */
export interface ParticleManagerApi {
  /** Adds a particle system to the scene. */
  add(options?: ParticleOptions): NexusParticles;
  /** Returns a copy of all particle handles. */
  list(): readonly NexusParticles[];
}
