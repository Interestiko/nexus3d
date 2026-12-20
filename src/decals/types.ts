import type { Group, Object3D } from 'three';
import type { ColorInput, Vec3 } from '../core/types.js';
import type { NexusScene } from '../scene/types.js';
import type { NexusTexture } from '../textures/types.js';

/** Built-in procedural decal designs. */
export type DecalDesign =
  | 'stain'
  | 'scratch'
  | 'rust'
  | 'dirt'
  | 'fingerprint'
  | 'paint-chips'
  | 'label'
  | 'warning'
  | 'text';

/** Any placed object handle that exposes its native scene group. */
export interface DecalTarget {
  /** Native root group of the target object. */
  readonly object: Object3D;
}

/** Options for `nx.decals.add()`. */
export interface DecalOptions {
  /** Scene that owns the decal and contains the target. */
  scene: NexusScene;
  /** Object that receives the projected decal: a model instance, asset instance, character, environment, or any handle with a native `object` group. */
  target: DecalTarget;
  /** Built-in procedural design. Defaults to `'label'` when `text` is set, otherwise `'stain'`. Ignored when `texture` is set. */
  design?: DecalDesign;
  /** Text for the `label`, `warning`, and `text` designs. Up to 24 characters: uppercase letters, digits, space, dash, dot, slash, and colon. */
  text?: string;
  /** Loaded Nexus texture used as the decal image instead of a procedural design. Alpha controls transparency. */
  texture?: NexusTexture;
  /** Projection center in world space. */
  position: Vec3;
  /** Direction the decal faces in world space. Default: `[0, 0, 1]`. */
  normal?: Vec3;
  /** Up direction of the decal before `rotation` is applied. Default: `[0, 1, 0]`. */
  up?: Vec3;
  /** Rotation around the decal normal in degrees. Default: 0. */
  rotation?: number;
  /** Width and height of the decal in meters. Range 0.01 to 5 each. Default: `[0.24, 0.24]`. */
  size?: readonly [number, number];
  /** Projection depth along the normal in meters. Range 0.01 to 2. Default: 0.25. */
  depth?: number;
  /** Offset along the surface normal in meters that prevents z-fighting. Range 0 to 0.01. Default: 0.0015. */
  offset?: number;
  /** Color multiplied over the decal. Default: `'#ffffff'`. */
  color?: ColorInput;
  /** Opacity from 0 to 1. Default: 0.9. */
  opacity?: number;
  /** Roughness of the decal surface from 0 to 1. Default: 0.75. */
  roughness?: number;
  /** Metalness of the decal surface from 0 to 1. Default: 0. */
  metalness?: number;
  /** Deterministic seed for procedural designs. Integer 0 to 2147483647. Default: 1. */
  seed?: number;
  /** Edge length of the generated procedural texture in pixels. One of 128, 256, or 512. Default: 128. Higher values keep small labels and warning text legible. */
  resolution?: 128 | 256 | 512;
  /** Optional display name. */
  name?: string;
}

/** Public handle for one projected decal. */
export interface NexusDecal {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Procedural design used, or null for a texture decal. */
  readonly design: DecalDesign | null;
  /** True when the decal owns the texture generated for its design. */
  readonly ownsTexture: boolean;
  /** Native group attached to the target root. */
  readonly object: Group;
  /** Total decal triangles across all projected meshes. */
  readonly triangles: number;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Sets decal opacity from 0 to 1 and returns this handle. */
  setOpacity(opacity: number): this;
  /** Shows or hides the decal and returns this handle. */
  setVisible(visible: boolean): this;
  /** Removes the decal from its target and releases its geometry, material, and owned texture. */
  dispose(): void;
}

/** Counters returned by `nx.decals.snapshot()`. */
export interface DecalManagerSnapshot {
  /** Live decal handles. */
  readonly decals: number;
  /** Live decal meshes across all decals. */
  readonly meshes: number;
  /** Live procedural decal textures owned by the manager. */
  readonly textures: number;
}

/** The decal and surface microdetail surface at `nx.decals`. */
export interface DecalManagerApi {
  /** Projects a procedural or texture decal onto the target meshes. Throws `INVALID_OPTION` when the projection misses the target. */
  add(options: DecalOptions): NexusDecal;
  /** Returns a copy of all live decal handles. */
  list(): readonly NexusDecal[];
  /** Returns decal manager counters. */
  snapshot(): DecalManagerSnapshot;
}
