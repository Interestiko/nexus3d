import { PerspectiveCamera } from 'three';
import { NexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import { invalid, readNumber } from '../core/validation.js';
import type { NexusCamera } from './types.js';
import type { ResolvedCameraOptions } from './validation.js';

/** Owns one perspective camera. */
export class CameraHandle implements NexusCamera {
  readonly id: string;
  readonly name: string;
  readonly camera: PerspectiveCamera;
  private disposedFlag = false;
  private readonly onDispose: (camera: CameraHandle) => void;

  constructor(
    options: ResolvedCameraOptions,
    aspect: number,
    onDispose: (camera: CameraHandle) => void,
  ) {
    this.id = createId('camera');
    this.name = options.name ?? this.id;
    this.onDispose = onDispose;
    this.camera = new PerspectiveCamera(options.fov, aspect, options.near, options.far);
    this.camera.name = this.name;
    this.camera.userData.nexusId = this.id;
    this.camera.position.set(...options.position);
    this.camera.lookAt(...options.lookAt);
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  get fov(): number {
    return this.camera.fov;
  }

  get aspect(): number {
    return this.camera.aspect;
  }

  setPosition(x: number, y: number, z: number): this {
    this.assertAlive();
    this.camera.position.set(
      readNumber(x, 'camera.position.x'),
      readNumber(y, 'camera.position.y'),
      readNumber(z, 'camera.position.z'),
    );
    return this;
  }

  lookAt(x: number, y: number, z: number): this {
    this.assertAlive();
    this.camera.lookAt(
      readNumber(x, 'camera.lookAt.x'),
      readNumber(y, 'camera.lookAt.y'),
      readNumber(z, 'camera.lookAt.z'),
    );
    return this;
  }

  setFov(fov: number): this {
    this.assertAlive();
    this.camera.fov = readNumber(fov, 'camera.fov', { min: 1, max: 179 });
    this.camera.updateProjectionMatrix();
    return this;
  }

  setNear(near: number): this {
    this.assertAlive();
    const value = readNumber(near, 'camera.near', { min: 0.001 });
    if (value >= this.camera.far) {
      throw invalid('camera.near', 'camera.near must be less than camera.far.', 'Decrease near or increase far.');
    }
    this.camera.near = value;
    this.camera.updateProjectionMatrix();
    return this;
  }

  setFar(far: number): this {
    this.assertAlive();
    const value = readNumber(far, 'camera.far', { min: 0.002 });
    if (value <= this.camera.near) {
      throw invalid('camera.far', 'camera.far must be greater than camera.near.', 'Increase far or decrease near.');
    }
    this.camera.far = value;
    this.camera.updateProjectionMatrix();
    return this;
  }

  setAspect(aspect: number): void {
    this.assertAlive();
    this.camera.aspect = readNumber(aspect, 'camera.aspect', { min: 0.0001 });
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    this.onDispose(this);
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This camera is disposed.', {
        hint: 'Add a new camera with scene.cameras.add().',
      });
    }
  }
}
