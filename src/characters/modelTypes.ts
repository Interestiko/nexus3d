import { Vector3 } from 'three';
import type { Skeleton, SkinnedMesh } from 'three';
import type { Group } from 'three';
import type { BoneRig } from './SkinnedBuilder.js';

/** @internal Foot joint used for ground adaptation. */
export interface FootTarget {
  readonly joint: string;
  readonly restOffset: number;
}

/** @internal Procedural secondary-motion chain. */
export interface SecondaryChain {
  readonly joints: readonly string[];
  readonly amplitudeDeg: number;
  readonly speed: number;
  readonly phase: number;
  readonly axis: 'x' | 'y' | 'z';
}

/** @internal Result of procedural character or creature geometry construction. */
export interface BuiltCharacterModel {
  readonly object: Group;
  readonly skeleton: Skeleton;
  readonly meshes: readonly SkinnedMesh[];
  readonly rig: BoneRig;
  readonly footTargets: readonly FootTarget[];
  readonly secondaryChains: readonly SecondaryChain[];
  readonly height: number;
  readonly materials: readonly string[];
  readonly hasTexturedMaterial: boolean;
}

/** @internal Helper for bind-space child offsets. */
export function offset(base: Vector3, x: number, y: number, z: number): Vector3 {
  return base.clone().add(new Vector3(x, y, z));
}
