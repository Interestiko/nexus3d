import type { Scene as ThreeScene } from 'three';
import { NexusError } from '../core/errors.js';
import { LightHandle } from './LightHandle.js';
import type { LightManagerApi, LightOptions, NexusLight } from './types.js';
import { validateLightOptions } from './validation.js';

/** Owns the lights of one scene. */
export class LightManager implements LightManagerApi {
  private readonly items: LightHandle[] = [];
  private readonly scene: ThreeScene;
  private readonly isDisposed: () => boolean;
  private readonly onAdd: (light: LightHandle) => void;
  private readonly onRemove: (light: LightHandle) => void;

  constructor(
    scene: ThreeScene,
    isDisposed: () => boolean,
    onAdd: (light: LightHandle) => void,
    onRemove: (light: LightHandle) => void,
  ) {
    this.scene = scene;
    this.isDisposed = isDisposed;
    this.onAdd = onAdd;
    this.onRemove = onRemove;
  }

  add(options: LightOptions): NexusLight {
    this.assertAlive();
    const resolved = validateLightOptions(options);
    const handle = new LightHandle(resolved, (light) => this.removeHandle(light));
    this.scene.add(handle.light);
    if (handle.target !== null) {
      this.scene.add(handle.target);
    }
    this.items.push(handle);
    this.onAdd(handle);
    return handle;
  }

  list(): readonly NexusLight[] {
    return this.items.slice();
  }

  /** @internal Returns all internal light handles of this scene. */
  listHandles(): readonly LightHandle[] {
    return this.items.slice();
  }

  clear(): void {
    this.items.length = 0;
  }

  private removeHandle(handle: LightHandle): void {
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
