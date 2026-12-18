import {
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import type { Vec3 } from '../core/types.js';
import type { WorldContext } from './context.js';
import { composeWorldMatrix, createUnitGeometry, setGeometryColor } from './geometry.js';
import { WorldAttachment } from './WorldAttachment.js';
import type {
  BatchOptions,
  BatchState,
  BatchingApi,
  BatchingState,
  InstanceGroupOptions,
  InstanceGroupState,
  InstanceTransform,
  InstancingApi,
  InstancingState,
  NexusBatch,
  NexusInstanceGroup,
} from './types.js';
import {
  resolveBatchOptions,
  resolveInstanceGroupOptions,
  resolveInstanceTransform,
  type ResolvedBatchOptions,
  type ResolvedInstanceGroupOptions,
  type ResolvedInstanceTransform,
} from './validation.js';

function assertAlive(disposed: boolean, what: string): void {
  if (disposed) {
    throw new NexusError('DISPOSED', `${what} is disposed.`, {
      hint: 'Add a new object to the world.',
    });
  }
}

class InstanceGroup implements NexusInstanceGroup {
  readonly id: string;
  readonly name: string;
  readonly count: number;
  readonly geometry: BufferGeometry;
  readonly material: MeshStandardMaterial;
  readonly mesh: InstancedMesh;
  private readonly attachment: WorldAttachment;
  private readonly transforms: ResolvedInstanceTransform[];
  private readonly matrix = new Matrix4();
  private readonly color = new Color();
  private hasInstanceColors = false;

  constructor(
    ctx: WorldContext,
    options: ResolvedInstanceGroupOptions,
    id: string,
    onDisposed: (group: InstanceGroup) => void,
  ) {
    this.id = id;
    this.name = options.name ?? id;
    this.count = options.transforms.length;
    this.transforms = options.transforms.map((transform) => ({
      position: [...transform.position] as Vec3,
      rotation: [...transform.rotation] as Vec3,
      scale: [...transform.scale] as Vec3,
      ...(transform.color !== undefined ? { color: transform.color } : {}),
    }));
    this.geometry = createUnitGeometry(options.geometry);
    this.geometry.scale(options.size[0], options.size[1], options.size[2]);
    this.geometry.computeBoundingSphere();
    this.geometry.computeBoundingBox();
    this.material = new MeshStandardMaterial({
      color: new Color(options.color),
      roughness: options.roughness,
      metalness: options.metalness,
    });
    this.mesh = new InstancedMesh(this.geometry, this.material, this.count);
    this.mesh.name = this.name;
    this.mesh.castShadow = options.castShadow;
    this.mesh.receiveShadow = options.receiveShadow;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < this.count; i += 1) {
      this.applyTransform(i, this.transforms[i]!);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.hasInstanceColors && this.mesh.instanceColor !== null) {
      this.mesh.instanceColor.needsUpdate = true;
    }
    this.attachment = ctx.attach(
      `${this.name}:attachment`,
      this.mesh,
      () => {
        this.mesh.dispose();
        this.geometry.dispose();
        this.material.dispose();
      },
      () => {
        onDisposed(this);
      },
    );
  }

  get disposed(): boolean {
    return this.attachment.disposed;
  }

  get visible(): boolean {
    return this.mesh.visible;
  }

  get triangles(): number {
    const index = this.geometry.index;
    const perInstance = index !== null ? index.count / 3 : this.geometry.getAttribute('position').count / 3;
    return perInstance * this.count;
  }

  setVisible(visible: boolean): this {
    assertAlive(this.disposed, `Instance group "${this.name}"`);
    if (typeof visible !== 'boolean') {
      throw new NexusError('INVALID_OPTION', 'world.instancing.visible must be true or false.', {
        path: 'world.instancing.visible',
        hint: 'Pass a boolean value.',
      });
    }
    this.mesh.visible = visible;
    return this;
  }

  setTransform(index: number, transform: InstanceTransform): this {
    assertAlive(this.disposed, `Instance group "${this.name}"`);
    if (!Number.isInteger(index) || index < 0 || index >= this.count) {
      throw new NexusError(
        'INVALID_OPTION',
        `world.instancing.index is out of range (received ${index}).`,
        {
        path: 'world.instancing.index',
        hint: `Use an index from 0 to ${this.count - 1}.`,
      });
    }
    const resolved = resolveInstanceTransform(
      transform,
      `world.instancing.transforms[${index}]`,
    );
    this.transforms[index] = resolved;
    this.applyTransform(index, resolved);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.hasInstanceColors && this.mesh.instanceColor !== null) {
      this.mesh.instanceColor.needsUpdate = true;
    }
    return this;
  }

  snapshot(): InstanceGroupState {
    return {
      id: this.id,
      name: this.name,
      count: this.count,
      visible: this.visible,
      triangles: this.triangles,
      drawCalls: 1,
    };
  }

  dispose(): void {
    this.attachment.dispose();
  }

  private applyTransform(index: number, transform: ResolvedInstanceTransform): void {
    composeWorldMatrix(transform.position, transform.rotation, transform.scale, this.matrix);
    this.mesh.setMatrixAt(index, this.matrix);
    if (transform.color !== undefined) {
      this.hasInstanceColors = true;
      this.mesh.setColorAt(index, this.color.set(transform.color));
    }
  }
}

/** @internal Instanced groups added through the public instancing API. */
export class InstancingSystem implements InstancingApi {
  private readonly ctx: WorldContext;
  private readonly items: InstanceGroup[] = [];

  constructor(ctx: WorldContext) {
    this.ctx = ctx;
  }

  add(options: InstanceGroupOptions): NexusInstanceGroup {
    const resolved = resolveInstanceGroupOptions(options);
    const group = new InstanceGroup(this.ctx, resolved, createId('instances'), (disposed) => {
      const index = this.items.indexOf(disposed);
      if (index >= 0) this.items.splice(index, 1);
    });
    this.items.push(group);
    return group;
  }

  list(): readonly NexusInstanceGroup[] {
    return this.items.slice();
  }

  snapshot(): InstancingState {
    let instances = 0;
    for (const item of this.items) instances += item.count;
    return {
      groups: this.items.length,
      instances,
      drawCalls: this.items.filter((item) => item.visible).length,
    };
  }
}

interface BatchLevel {
  readonly geometry: BufferGeometry;
  readonly material: MeshStandardMaterial;
  readonly mesh: Mesh;
  readonly triangles: number;
}

function buildBatchLevel(
  parts: readonly ResolvedBatchOptions['parts'][number][],
  options: ResolvedBatchOptions,
): BatchLevel {
  const perPartColors = parts.some((part) => part.color !== undefined);
  const baseColor = new Color(options.color);
  const partColor = new Color();
  const partGeometries: BufferGeometry[] = [];
  for (const part of parts) {
    const geometry = createUnitGeometry(part.geometry);
    const matrix = composeWorldMatrix(
      part.position,
      part.rotation,
      [part.size[0] * part.scale[0], part.size[1] * part.scale[1], part.size[2] * part.scale[2]],
    );
    geometry.applyMatrix4(matrix);
    if (perPartColors) {
      partColor.set(part.color ?? options.color);
      setGeometryColor(geometry, partColor);
    }
    partGeometries.push(geometry);
  }
  const merged = mergeGeometries(partGeometries, false) as BufferGeometry | null;
  for (const geometry of partGeometries) geometry.dispose();
  if (merged === null) {
    throw new NexusError('INVALID_OPTION', 'world.batching.parts could not be merged.', {
      path: 'world.batching.parts',
      hint: 'Use compatible primitive parts.',
    });
  }
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  const material = new MeshStandardMaterial({
    color: perPartColors ? new Color('#ffffff') : baseColor,
    vertexColors: perPartColors,
    roughness: options.roughness,
    metalness: options.metalness,
  });
  const mesh = new Mesh(merged, material);
  const index = merged.index;
  const position = merged.getAttribute('position');
  const triangles = Math.round(index !== null ? index.count / 3 : position.count / 3);
  return { geometry: merged, material, mesh, triangles };
}

class Batch implements NexusBatch {
  readonly id: string;
  readonly name: string;
  readonly partCount: number;
  readonly levelCount: number;
  readonly drawCalls = 1 as const;
  readonly group: Group;
  private readonly levels: BatchLevel[];
  private readonly thresholds: readonly number[];
  private readonly hysteresis: number;
  private readonly center = new Vector3();
  private readonly attachment: WorldAttachment;
  private activeLevelIndex = 0;

  constructor(
    ctx: WorldContext,
    options: ResolvedBatchOptions,
    id: string,
    onDisposed: (batch: Batch) => void,
  ) {
    this.id = id;
    this.name = options.name ?? id;
    this.partCount = options.parts.length;
    this.levelCount = 1 + options.lod.length;
    this.thresholds = options.lod.map((level) => level.distance);
    this.hysteresis = options.lodHysteresis;
    this.group = new Group();
    this.group.name = this.name;
    const definitions: ResolvedBatchOptions['parts'][] = [
      options.parts,
      ...options.lod.map((level) => level.parts),
    ];
    this.levels = definitions.map((parts, index) => {
      const level = buildBatchLevel(parts, options);
      level.mesh.name = `${this.name}:lod${index}`;
      level.mesh.castShadow = options.castShadow;
      level.mesh.receiveShadow = options.receiveShadow;
      level.mesh.visible = index === 0;
      this.group.add(level.mesh);
      return level;
    });
    const sphere = this.levels[0]?.geometry.boundingSphere ?? null;
    if (sphere !== null) this.center.copy(sphere.center);
    this.attachment = ctx.attach(
      `${this.name}:attachment`,
      this.group,
      () => {
        for (const level of this.levels) {
          level.geometry.dispose();
          level.material.dispose();
        }
      },
      () => {
        onDisposed(this);
      },
    );
  }

  get disposed(): boolean {
    return this.attachment.disposed;
  }

  get visible(): boolean {
    return this.group.visible;
  }

  get triangles(): number {
    return this.levels[this.activeLevelIndex]?.triangles ?? 0;
  }

  get activeLevel(): number {
    return this.activeLevelIndex;
  }

  setVisible(visible: boolean): this {
    assertAlive(this.disposed, `Batch "${this.name}"`);
    if (typeof visible !== 'boolean') {
      throw new NexusError('INVALID_OPTION', 'world.batching.visible must be true or false.', {
        path: 'world.batching.visible',
        hint: 'Pass a boolean value.',
      });
    }
    this.group.visible = visible;
    return this;
  }

  /** @internal Switches the active level for a camera position. */
  update(cameraPosition: Vector3 | null): void {
    if (this.disposed || cameraPosition === null || this.levelCount <= 1) return;
    const dx = cameraPosition.x - this.center.x;
    const dy = cameraPosition.y - this.center.y;
    const dz = cameraPosition.z - this.center.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const last = this.levelCount - 1;
    let next = this.activeLevelIndex;
    while (next < last && distance > this.thresholds[next]! * (1 + this.hysteresis)) next += 1;
    while (next > 0 && distance < this.thresholds[next - 1]! * (1 - this.hysteresis)) next -= 1;
    if (next === this.activeLevelIndex) return;
    const previous = this.levels[this.activeLevelIndex];
    if (previous !== undefined) previous.mesh.visible = false;
    const current = this.levels[next];
    if (current !== undefined) current.mesh.visible = true;
    this.activeLevelIndex = next;
  }

  snapshot(): BatchState {
    return {
      id: this.id,
      name: this.name,
      partCount: this.partCount,
      triangles: this.triangles,
      drawCalls: 1,
      visible: this.visible,
      levelCount: this.levelCount,
      activeLevel: this.activeLevelIndex,
    };
  }

  dispose(): void {
    this.attachment.dispose();
  }
}

/** @internal Static merged batches added through the public batching API. */
export class BatchingSystem implements BatchingApi {
  private readonly ctx: WorldContext;
  private readonly items: Batch[] = [];

  constructor(ctx: WorldContext) {
    this.ctx = ctx;
  }

  add(options: BatchOptions): NexusBatch {
    const resolved = resolveBatchOptions(options);
    const batch = new Batch(this.ctx, resolved, createId('batch'), (disposed) => {
      const index = this.items.indexOf(disposed);
      if (index >= 0) this.items.splice(index, 1);
    });
    this.items.push(batch);
    return batch;
  }

  list(): readonly NexusBatch[] {
    return this.items.slice();
  }

  /** @internal Updates LOD levels for a camera position. */
  update(cameraPosition: Vector3 | null): void {
    for (const item of this.items) item.update(cameraPosition);
  }

  snapshot(): BatchingState {
    let parts = 0;
    let triangles = 0;
    let lodBatches = 0;
    for (const item of this.items) {
      parts += item.partCount;
      if (item.levelCount > 1) lodBatches += 1;
      if (item.visible) triangles += item.triangles;
    }
    return {
      batches: this.items.length,
      parts,
      triangles,
      drawCalls: this.items.filter((item) => item.visible).length,
      lodBatches,
    };
  }
}
