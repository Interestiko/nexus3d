import { NexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import {
  assertRecord,
  invalid,
  readBoolean,
  readNumber,
  readOptionalString,
} from '../core/readers.js';
import type { ObjectManager } from './ObjectManager.js';
import type { SceneObject } from './SceneObject.js';
import type {
  LodManagerApi,
  LodOptions,
  LodState,
  NexusLod,
  NexusObject,
} from './types.js';

interface ResolvedLodLevel {
  distance: number;
  object: NexusObject;
}

/** @internal Serializable description of one LOD group. */
export interface LodGroupDescription {
  readonly id: string;
  readonly name: string;
  readonly levels: readonly { readonly distance: number; readonly object: NexusObject }[];
  readonly distanceScale: number;
  readonly hysteresis: number;
  readonly enabled: boolean;
}

interface ResolvedLodOptions {
  name?: string;
  levels: ResolvedLodLevel[];
  distanceScale: number;
  hysteresis: number;
  enabled: boolean;
}

function resolveLodOptions(
  value: unknown,
  objects: ObjectManager,
  owned: Set<NexusObject>,
): ResolvedLodOptions {
  const path = 'scene.lods';
  const record = assertRecord(value, path);
  const rawLevels = record.levels;
  if (!Array.isArray(rawLevels) || rawLevels.length === 0) {
    throw invalid(
      `${path}.levels`,
      `${path}.levels must be a non-empty array.`,
      'Pass at least one { distance, object } level.',
    );
  }
  if (rawLevels.length > 8) {
    throw invalid(
      `${path}.levels`,
      `${path}.levels must contain at most 8 entries.`,
      'Use at most 8 detail levels.',
    );
  }
  const levels: ResolvedLodLevel[] = [];
  const seen = new Set<NexusObject>();
  let previousDistance = 0;
  rawLevels.forEach((entry, index) => {
    const levelPath = `${path}.levels[${index}]`;
    const levelRecord = assertRecord(entry, levelPath);
    const distance = readNumber(levelRecord.distance, `${levelPath}.distance`, {
      min: 0.01,
      max: 1_000_000,
    });
    if (index > 0 && distance <= previousDistance) {
      throw invalid(
        `${levelPath}.distance`,
        `${levelPath}.distance must be greater than the previous level distance.`,
        'Order levels from nearest to farthest with increasing distances.',
      );
    }
    previousDistance = distance;
    const object = levelRecord.object;
    if (object === null || typeof object !== 'object') {
      throw invalid(
        `${levelPath}.object`,
        `${levelPath}.object must be a scene object handle.`,
        'Pass a handle returned by scene.objects.add().',
      );
    }
    const handle = object as NexusObject;
    if (objects.resolve(handle) === null) {
      throw invalid(
        `${levelPath}.object`,
        `${levelPath}.object does not belong to this scene.`,
        'Use objects added to the same scene with scene.objects.add().',
      );
    }
    if (seen.has(handle) || owned.has(handle)) {
      throw invalid(
        `${levelPath}.object`,
        `${levelPath}.object is already used by a LOD group.`,
        'Use each object in one LOD level only.',
      );
    }
    seen.add(handle);
    levels.push({ distance, object: handle });
  });
  const resolved: ResolvedLodOptions = {
    levels,
    distanceScale: readNumber(record.distanceScale, `${path}.distanceScale`, {
      fallback: 1,
      min: 0.01,
      max: 100,
    }),
    hysteresis: readNumber(record.hysteresis, `${path}.hysteresis`, {
      fallback: 0.1,
      min: 0,
      max: 0.5,
    }),
    enabled: readBoolean(record.enabled, `${path}.enabled`, true),
  };
  const name = readOptionalString(record.name, `${path}.name`);
  if (name !== undefined) resolved.name = name;
  return resolved;
}

class LodGroup implements NexusLod {
  readonly id: string;
  readonly name: string;
  readonly levelCount: number;
  private readonly levels: readonly NexusObject[];
  private readonly levelDistances: readonly number[];
  private readonly thresholds: readonly number[];
  private readonly objects: ObjectManager;
  private readonly onDispose: (group: LodGroup) => void;
  private distanceScale: number;
  private readonly hysteresis: number;
  private enabledFlag: boolean;
  private activeLevelIndex: number;
  private lastDistanceValue: number | null = null;
  private disposedFlag = false;

  constructor(
    options: ResolvedLodOptions,
    objects: ObjectManager,
    onDispose: (group: LodGroup) => void,
  ) {
    this.id = createId('lod');
    this.name = options.name ?? this.id;
    this.levelCount = options.levels.length;
    this.levels = options.levels.map((level) => level.object);
    this.levelDistances = options.levels.map((level) => level.distance);
    this.thresholds = options.levels.slice(0, -1).map((level) => level.distance);
    this.objects = objects;
    this.onDispose = onDispose;
    this.distanceScale = options.distanceScale;
    this.hysteresis = options.hysteresis;
    this.enabledFlag = options.enabled;
    this.activeLevelIndex = options.enabled ? 0 : -1;
    if (options.enabled) this.applyVisibility(0);
    else this.showAll();
  }

  get activeLevel(): number {
    return this.activeLevelIndex;
  }

  get enabled(): boolean {
    return this.enabledFlag;
  }

  setEnabled(enabled: boolean): this {
    this.assertAlive();
    if (typeof enabled !== 'boolean') {
      throw invalid('scene.lods.enabled', 'scene.lods.enabled must be true or false.', 'Pass a boolean value.');
    }
    if (enabled === this.enabledFlag) return this;
    this.enabledFlag = enabled;
    if (enabled) {
      this.activeLevelIndex = 0;
      this.applyVisibility(0);
    } else {
      this.activeLevelIndex = -1;
      this.showAll();
    }
    return this;
  }

  setDistanceScale(scale: number): this {
    this.assertAlive();
    this.distanceScale = readNumber(scale, 'scene.lods.distanceScale', {
      min: 0.01,
      max: 100,
    });
    return this;
  }

  snapshot(): LodState {
    return {
      id: this.id,
      name: this.name,
      levelCount: this.levelCount,
      activeLevel: this.activeLevelIndex,
      enabled: this.enabledFlag,
      distanceScale: this.distanceScale,
      hysteresis: this.hysteresis,
      lastDistance: this.lastDistanceValue,
    };
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    this.onDispose(this);
  }

  /** @internal Returns the serializable LOD group state. */
  describe(): LodGroupDescription {
    return {
      id: this.id,
      name: this.name,
      levels: this.levels.map((object, index) => ({
        distance: this.levelDistances[index] ?? 0,
        object,
      })),
      distanceScale: this.distanceScale,
      hysteresis: this.hysteresis,
      enabled: this.enabledFlag,
    };
  }

  /** @internal Updates the active level for a camera position. */
  update(cameraX: number, cameraY: number, cameraZ: number): void {
    if (this.disposedFlag || !this.enabledFlag) return;
    const anchor = this.resolveAnchor();
    if (anchor === null) return;
    const dx = cameraX - anchor.mesh.position.x;
    const dy = cameraY - anchor.mesh.position.y;
    const dz = cameraZ - anchor.mesh.position.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    this.lastDistanceValue = distance;
    const last = this.levels.length - 1;
    let next = this.activeLevelIndex < 0 ? 0 : this.activeLevelIndex;
    while (
      next < last &&
      distance > this.thresholds[next]! * this.distanceScale * (1 + this.hysteresis)
    ) {
      next += 1;
    }
    while (
      next > 0 &&
      distance < this.thresholds[next - 1]! * this.distanceScale * (1 - this.hysteresis)
    ) {
      next -= 1;
    }
    if (next !== this.activeLevelIndex) {
      this.activeLevelIndex = next;
      this.applyVisibility(next);
    }
  }

  private resolveAnchor(): SceneObject | null {
    for (const level of this.levels) {
      const resolved = this.objects.resolve(level);
      if (resolved !== null) return resolved;
    }
    return null;
  }

  private applyVisibility(active: number): void {
    this.levels.forEach((level, index) => {
      const resolved = this.objects.resolve(level);
      if (resolved !== null) resolved.setVisible(index === active);
    });
  }

  private showAll(): void {
    for (const level of this.levels) {
      const resolved = this.objects.resolve(level);
      if (resolved !== null) resolved.setVisible(true);
    }
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', `LOD group "${this.name}" is disposed.`, {
        hint: 'Add a new LOD group with scene.lods.add().',
      });
    }
  }
}

/** Owns distance-based LOD groups for one scene. */
export class LodManager implements LodManagerApi {
  private readonly objects: ObjectManager;
  private readonly isSceneDisposed: () => boolean;
  private readonly items: LodGroup[] = [];
  private readonly owned = new Set<NexusObject>();

  constructor(objects: ObjectManager, isSceneDisposed: () => boolean) {
    this.objects = objects;
    this.isSceneDisposed = isSceneDisposed;
  }

  add(options: LodOptions): NexusLod {
    this.assertAlive();
    const resolved = resolveLodOptions(options, this.objects, this.owned);
    const group = new LodGroup(resolved, this.objects, (disposed) => {
      const index = this.items.indexOf(disposed);
      if (index >= 0) this.items.splice(index, 1);
      for (const level of resolved.levels) this.owned.delete(level.object);
    });
    for (const level of resolved.levels) this.owned.add(level.object);
    this.items.push(group);
    return group;
  }

  list(): readonly NexusLod[] {
    return this.items.slice();
  }

  snapshot(): readonly LodState[] {
    return this.items.map((item) => item.snapshot());
  }

  /** @internal Returns serializable descriptions of all LOD groups. */
  describeAll(): readonly LodGroupDescription[] {
    return this.items.map((item) => item.describe());
  }

  /** @internal Reports whether an object is used by any LOD group. */
  usesObject(object: NexusObject): boolean {
    return this.owned.has(object);
  }

  /** @internal Updates every LOD group for a camera position. */
  update(cameraX: number, cameraY: number, cameraZ: number): void {
    for (const item of this.items.slice()) {
      item.update(cameraX, cameraY, cameraZ);
    }
  }

  /** @internal Disposes every LOD group without changing object visibility. */
  disposeAll(): void {
    for (const item of [...this.items]) {
      item.dispose();
    }
    this.items.length = 0;
    this.owned.clear();
  }

  private assertAlive(): void {
    if (this.isSceneDisposed()) {
      throw new NexusError('SCENE_DISPOSED', 'This scene is disposed.', {
        hint: 'Create a new scene with nexus.scenes.create().',
      });
    }
  }
}
