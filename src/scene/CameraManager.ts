import type { PerspectiveCamera } from 'three';
import { NexusError } from '../core/errors.js';
import { CameraHandle } from './CameraHandle.js';
import type { CameraManagerApi, CameraOptions, NexusCamera } from './types.js';
import { validateCameraOptions } from './validation.js';

/** Owns the cameras of one scene. */
export class CameraManager implements CameraManagerApi {
  private readonly items: CameraHandle[] = [];
  private activeHandle: CameraHandle | null = null;
  private aspect: number;
  private readonly isDisposed: () => boolean;
  private readonly onAdd: (camera: CameraHandle) => void;
  private readonly onRemove: (camera: CameraHandle) => void;

  constructor(
    aspect: number,
    isDisposed: () => boolean,
    onAdd: (camera: CameraHandle) => void,
    onRemove: (camera: CameraHandle) => void,
  ) {
    this.aspect = aspect;
    this.isDisposed = isDisposed;
    this.onAdd = onAdd;
    this.onRemove = onRemove;
  }

  add(options: CameraOptions = {}): NexusCamera {
    this.assertAlive();
    const resolved = validateCameraOptions(options);
    const handle = new CameraHandle(resolved, this.aspect, (camera) => this.removeHandle(camera));
    this.items.push(handle);
    this.onAdd(handle);
    if (this.activeHandle === null) this.activeHandle = handle;
    return handle;
  }

  get active(): NexusCamera | null {
    return this.activeHandle;
  }

  setActive(camera: NexusCamera): void {
    this.assertAlive();
    const found = this.items.find((item) => item === camera);
    if (found === undefined) {
      throw new NexusError('UNKNOWN_CAMERA', 'The camera does not belong to this scene.', {
        hint: 'Use a camera returned by scene.cameras.add().',
      });
    }
    this.activeHandle = found;
  }

  list(): readonly NexusCamera[] {
    return this.items.slice();
  }

  /** @internal Returns all internal camera handles of this scene. */
  listHandles(): readonly CameraHandle[] {
    return this.items.slice();
  }

  updateAspect(aspect: number): void {
    this.aspect = aspect;
    for (const item of this.items) {
      item.setAspect(aspect);
    }
  }

  getActiveNativeCamera(): PerspectiveCamera | null {
    return this.activeHandle?.camera ?? null;
  }

  clear(): void {
    this.items.length = 0;
    this.activeHandle = null;
  }

  private removeHandle(handle: CameraHandle): void {
    const index = this.items.indexOf(handle);
    if (index >= 0) this.items.splice(index, 1);
    if (this.activeHandle === handle) {
      this.activeHandle = this.items[0] ?? null;
    }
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
