import type { PerspectiveCamera } from 'three';
import type { NexusStats } from '../core/types.js';
import type { Scene } from '../scene/Scene.js';
import { WorldAttachment } from './WorldAttachment.js';
import type { TierSettings } from './tiers.js';
import type { WorldTier } from './types.js';

/** @internal Shared services passed from a world to its systems. */
export interface WorldContext {
  readonly scene: Scene;
  readonly tierName: WorldTier;
  readonly tier: TierSettings;
  readonly seed: number;
  readonly size: number;
  attach(
    name: string,
    object: import('three').Object3D,
    cleanup: () => void,
    onDisposed?: () => void,
  ): WorldAttachment;
  getCamera(): PerspectiveCamera | null;
  getStats(): NexusStats;
}
