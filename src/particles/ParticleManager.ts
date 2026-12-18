import type { Scene as ThreeScene } from 'three';
import { NexusError } from '../core/errors.js';
import { ParticleSystem } from './ParticleSystem.js';
import type { NexusParticles, ParticleManagerApi, ParticleOptions } from './types.js';
import { validateParticleOptions } from './validation.js';

/** Owns the particle systems of one scene. */
export class ParticleManager implements ParticleManagerApi {
  private readonly items: ParticleSystem[] = [];
  private readonly scene: ThreeScene;
  private readonly isDisposed: () => boolean;
  private readonly onAdd: (particles: ParticleSystem) => void;
  private readonly onRemove: (particles: ParticleSystem) => void;

  constructor(
    scene: ThreeScene,
    isDisposed: () => boolean,
    onAdd: (particles: ParticleSystem) => void,
    onRemove: (particles: ParticleSystem) => void,
  ) {
    this.scene = scene;
    this.isDisposed = isDisposed;
    this.onAdd = onAdd;
    this.onRemove = onRemove;
  }

  add(options: ParticleOptions = {}): NexusParticles {
    if (this.isDisposed()) {
      throw new NexusError('SCENE_DISPOSED', 'This scene is disposed.', {
        hint: 'Create a new scene with nexus.scenes.create().',
      });
    }
    const resolved = validateParticleOptions(options);
    const handle = new ParticleSystem(resolved, (particles) => this.removeHandle(particles));
    this.scene.add(handle.nativeRoot);
    this.items.push(handle);
    this.onAdd(handle);
    return handle;
  }

  list(): readonly NexusParticles[] {
    return this.items.slice();
  }

  /** @internal Returns all internal particle systems of this scene. */
  listSystems(): readonly ParticleSystem[] {
    return this.items.slice();
  }

  clear(): void {
    this.items.length = 0;
  }

  private removeHandle(handle: ParticleSystem): void {
    const index = this.items.indexOf(handle);
    if (index >= 0) this.items.splice(index, 1);
    this.onRemove(handle);
  }
}
