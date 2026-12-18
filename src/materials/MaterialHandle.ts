import type { Material } from 'three';
import type { MaterialKind, MaterialPreset, NexusMaterial } from './types.js';
import type { ResolvedMaterialOptions } from './validation.js';

/** Owns one Three.js material and its public handle state. */
export class MaterialHandle implements NexusMaterial {
  readonly id: string;
  readonly type: MaterialKind;
  readonly preset: MaterialPreset | null;
  readonly custom: boolean;
  readonly nativeMaterial: Material;
  /** @internal Resolved built-in options, or null for custom materials. */
  readonly options: ResolvedMaterialOptions | null;
  private readonly nameValue: string;
  private disposedFlag = false;

  constructor(
    id: string,
    name: string,
    type: MaterialKind,
    preset: MaterialPreset | null,
    custom: boolean,
    nativeMaterial: Material,
    options: ResolvedMaterialOptions | null = null,
  ) {
    this.id = id;
    this.nameValue = name;
    this.type = type;
    this.preset = preset;
    this.custom = custom;
    this.nativeMaterial = nativeMaterial;
    this.options = options;
  }

  get name(): string {
    return this.nameValue;
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  /** @internal Marks the handle disposed during library cleanup. */
  markDisposed(): void {
    this.disposedFlag = true;
  }
}

/** @internal Checks whether a value is a material handle created by Nexus3D. */
export function isMaterialHandle(value: unknown): value is MaterialHandle {
  return value instanceof MaterialHandle;
}
