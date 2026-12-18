import { NexusError, toNexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import type { NexusStats } from '../core/types.js';
import type { Scene } from '../scene/Scene.js';
import type { NexusScene } from '../scene/types.js';
import { SUPPORTED_WORLD_TIERS } from './tiers.js';
import type {
  NexusWorld,
  WorldManagerApi,
  WorldManagerSnapshot,
  WorldOptions,
  WorldTier,
} from './types.js';
import { resolveWorldOptions } from './validation.js';
import { World } from './World.js';

export interface WorldManagerOptions {
  resolveScene(scene: NexusScene): Scene;
  getStats(): NexusStats | null;
  isEngineDisposed(): boolean;
}

/** @internal Owns worlds created for this engine. */
export class WorldManager implements WorldManagerApi {
  readonly supportedTiers: readonly WorldTier[] = SUPPORTED_WORLD_TIERS;
  private readonly resolveScene: WorldManagerOptions['resolveScene'];
  private readonly getStats: WorldManagerOptions['getStats'];
  private readonly isEngineDisposed: WorldManagerOptions['isEngineDisposed'];
  private readonly items: World[] = [];

  constructor(options: WorldManagerOptions) {
    this.resolveScene = options.resolveScene;
    this.getStats = options.getStats;
    this.isEngineDisposed = options.isEngineDisposed;
  }

  create(scene: NexusScene, options?: WorldOptions): NexusWorld {
    if (this.isEngineDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
    const resolvedScene = this.resolveScene(scene);
    if (resolvedScene.disposed) {
      throw new NexusError('SCENE_DISPOSED', 'This scene is disposed.', {
        hint: 'Create a new scene with nexus.scenes.create().',
      });
    }
    const resolved = resolveWorldOptions(options);
    const world = new World(createId('world'), resolvedScene, resolved, {
      getStats: () => {
        const stats = this.getStats();
        if (stats === null) {
          throw new NexusError('DISPOSED', 'No active render statistics are available.', {
            hint: 'Render a frame with nexus.renderFrame() first.',
          });
        }
        return stats;
      },
      onDisposed: (disposed) => {
        const index = this.items.indexOf(disposed);
        if (index >= 0) this.items.splice(index, 1);
      },
    });
    this.items.push(world);
    return world;
  }

  list(): readonly NexusWorld[] {
    return this.items.slice();
  }

  snapshot(): WorldManagerSnapshot {
    return {
      worlds: this.items.length,
      tiers: SUPPORTED_WORLD_TIERS,
      stats: this.getStats(),
    };
  }

  /** @internal Advances every live world before rendering. */
  update(deltaSeconds: number): void {
    for (const world of this.items.slice()) {
      if (world.disposed || world.sceneDisposed) continue;
      world.update(deltaSeconds);
    }
  }

  disposeAll(): NexusError[] {
    const worlds = this.items.slice();
    const errors: NexusError[] = [];
    for (const world of worlds) {
      try {
        world.dispose();
      } catch (error) {
        errors.push(
          toNexusError(error, 'RESOURCE_DISPOSE_FAILED', 'A world could not be disposed.', {
            hint: 'Check the world resources for errors.',
          }),
        );
      }
    }
    this.items.length = 0;
    return errors;
  }
}
