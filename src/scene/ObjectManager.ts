import type { Scene as ThreeScene } from 'three';
import { NexusError } from '../core/errors.js';
import { invalid } from '../core/readers.js';
import { isMaterialHandle } from '../materials/MaterialHandle.js';
import type { MaterialLibrary } from '../materials/MaterialLibrary.js';
import type { NexusMaterial } from '../materials/types.js';
import type { ResolvedMaterialOptions } from '../materials/validation.js';
import { createNativeMaterial } from '../materials/materialFactory.js';
import { SceneObject } from './SceneObject.js';
import type { SceneMaterialBinding } from './SceneObject.js';
import type { NexusObject, ObjectManagerApi, ObjectOptions } from './types.js';
import { validateObjectOptions } from './validation.js';

/** Owns the objects of one scene. */
export class ObjectManager implements ObjectManagerApi {
  private readonly items: SceneObject[] = [];
  private readonly scene: ThreeScene;
  private readonly isDisposed: () => boolean;
  private readonly onAdd: (object: SceneObject) => void;
  private readonly onRemove: (object: SceneObject) => void;
  private readonly materials: MaterialLibrary | null;

  constructor(
    scene: ThreeScene,
    isDisposed: () => boolean,
    onAdd: (object: SceneObject) => void,
    onRemove: (object: SceneObject) => void,
    materials: MaterialLibrary | null = null,
  ) {
    this.scene = scene;
    this.isDisposed = isDisposed;
    this.onAdd = onAdd;
    this.onRemove = onRemove;
    this.materials = materials;
  }

  add(options: ObjectOptions): NexusObject {
    this.assertAlive();
    const resolved = validateObjectOptions(options);
    const binding = this.resolveMaterial(resolved.material, 'object.material');
    const handle = new SceneObject(
      resolved,
      binding,
      (input, path) => this.resolveMaterial(input, path),
      (object) => this.removeHandle(object),
    );
    this.scene.add(handle.mesh);
    this.items.push(handle);
    this.onAdd(handle);
    return handle;
  }

  list(): readonly NexusObject[] {
    return this.items.slice();
  }

  remove(object: NexusObject): void {
    const found = this.items.find((item) => item === object);
    if (found === undefined) return;
    found.dispose();
  }

  clear(): void {
    this.items.length = 0;
  }

  /** @internal Returns the internal object for a handle of this scene, or null. */
  resolve(object: NexusObject): SceneObject | null {
    return this.items.find((item) => item === object) ?? null;
  }

  /** @internal Returns all internal objects of this scene. */
  listObjects(): readonly SceneObject[] {
    return this.items.slice();
  }

  private resolveMaterial(
    input: ResolvedMaterialOptions | NexusMaterial,
    path: string,
  ): SceneMaterialBinding {
    if (isMaterialHandle(input)) {
      if (this.materials !== null) {
        const handle = this.materials.requireHandle(input, path);
        return { material: handle.nativeMaterial, handle, owned: false, options: handle.options };
      }
      if (input.disposed) {
        throw new NexusError('DISPOSED', `Material "${input.name}" is disposed.`, {
          path,
          hint: 'Create a new material with nexus.materials.create().',
        });
      }
      return { material: input.nativeMaterial, handle: input, owned: false, options: input.options };
    }

    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      throw invalid(
        path,
        `${path} must be material options or a material handle.`,
        'Pass an object with material fields or a handle from nx.materials.create().',
      );
    }

    const resolved = input as ResolvedMaterialOptions;
    if (this.materials !== null) {
      const handle = this.materials.createFromResolved(resolved, path);
      return {
        material: handle.nativeMaterial,
        handle,
        owned: false,
        options: handle.options ?? resolved,
      };
    }
    return {
      material: createNativeMaterial(resolved),
      handle: null,
      owned: true,
      options: resolved,
    };
  }

  private removeHandle(handle: SceneObject): void {
    const index = this.items.indexOf(handle);
    if (index >= 0) this.items.splice(index, 1);
    this.onRemove(handle);
  }

  private assertAlive(): void {
    if (this.isDisposed()) {
      throw new NexusError('SCENE_DISPOSED', 'This scene is disposed.', {
        hint: 'Create a new scene with nexus.scenes.create().',
      });
    }
  }
}
