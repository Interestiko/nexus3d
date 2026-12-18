import { NexusError, toNexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import { AnimationClip } from './AnimationClip.js';
import { AnimationPlayer } from './AnimationPlayer.js';
import type {
  AnimationClipOptions,
  AnimationManagerApi,
  AnimationManagerSnapshot,
  AnimationPlayerOptions,
  NexusAnimationClip,
  NexusAnimationPlayer,
} from './types.js';
import {
  validateAnimationClipOptions,
  validateAnimationPlayerOptions,
} from './validation.js';

export interface AnimationManagerOptions {
  readonly isEngineDisposed: () => boolean;
}

/** Owns procedural clips and animation players for one engine. */
export class AnimationManager implements AnimationManagerApi {
  private readonly isEngineDisposed: () => boolean;
  private readonly clips = new Set<AnimationClip>();
  private readonly players = new Set<AnimationPlayer>();
  private disposedFlag = false;

  constructor(options: AnimationManagerOptions) {
    this.isEngineDisposed = options.isEngineDisposed;
  }

  createClip(options: AnimationClipOptions): NexusAnimationClip {
    this.assertAlive();
    const resolved = validateAnimationClipOptions(options);
    const clip = new AnimationClip(
      resolved.name,
      resolved.duration,
      resolved.tracks,
      resolved.events,
      resolved.loop,
      (disposed) => {
        this.clips.delete(disposed);
        for (const player of [...this.players]) {
          if (!player.disposed) player.handleClipDisposed();
        }
      },
    );
    this.clips.add(clip);
    return clip;
  }

  createPlayer(options?: AnimationPlayerOptions): NexusAnimationPlayer {
    this.assertAlive();
    const resolved = validateAnimationPlayerOptions(options);
    const player = new AnimationPlayer(
      createId('player'),
      resolved.name,
      resolved.target ?? null,
      (selector) => this.resolveClip(selector),
      (disposed) => {
        this.players.delete(disposed);
      },
    );
    this.players.add(player);
    return player;
  }

  listClips(): readonly NexusAnimationClip[] {
    return [...this.clips];
  }

  listPlayers(): readonly NexusAnimationPlayer[] {
    return [...this.players];
  }

  snapshot(): AnimationManagerSnapshot {
    let activePlayers = 0;
    for (const player of this.players) {
      if (!player.disposed && player.currentClip !== null) activePlayers += 1;
    }
    return {
      clips: this.clips.size,
      players: this.players.size,
      activePlayers,
    };
  }

  /** @internal Resolves a procedural clip by name or index. */
  resolveClip(selector: string | number): AnimationClip | null {
    if (typeof selector === 'number') {
      const list = [...this.clips];
      return list[selector] ?? null;
    }
    let found: AnimationClip | null = null;
    for (const clip of this.clips) {
      if (clip.name === selector) found = clip;
    }
    return found;
  }

  /** @internal Advances every player. */
  update(deltaSeconds: number): void {
    if (this.disposedFlag) return;
    for (const player of [...this.players]) {
      if (player.disposed) {
        this.players.delete(player);
        continue;
      }
      if (player.targetDisposed) {
        try {
          player.dispose();
        } catch {
          // A disposed target must not stop the animation update.
        }
        continue;
      }
      player.update(deltaSeconds);
    }
  }

  /** @internal Disposes every player and clip. */
  disposeAll(): NexusError[] {
    if (this.disposedFlag) return [];
    this.disposedFlag = true;
    const errors: NexusError[] = [];
    for (const player of [...this.players]) {
      try {
        player.dispose();
      } catch (error) {
        errors.push(
          toNexusError(error, 'RESOURCE_DISPOSE_FAILED', 'An animation player could not be disposed.', {
            hint: 'Check the animation player state for errors.',
          }),
        );
      }
    }
    this.players.clear();
    for (const clip of [...this.clips]) {
      try {
        clip.dispose();
      } catch (error) {
        errors.push(
          toNexusError(error, 'RESOURCE_DISPOSE_FAILED', 'An animation clip could not be disposed.', {
            hint: 'Check the animation clip state for errors.',
          }),
        );
      }
    }
    this.clips.clear();
    return errors;
  }

  private assertAlive(): void {
    if (this.disposedFlag || this.isEngineDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
  }
}
