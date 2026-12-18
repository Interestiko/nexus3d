import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Frustum,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Vector3,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import { invalid, readVec3 } from '../core/validation.js';
import type { Vec3 } from '../core/types.js';
import type { WorldContext } from './context.js';
import { geometryBytes, composeWorldMatrix, setGeometryColor } from './geometry.js';
import { createRandom, hash2 } from './noise.js';
import {
  TerrainSystem,
  VegetationSettings,
  WaterSystem,
  terrainGrid,
} from './TerrainWater.js';
import { WorldAttachment } from './WorldAttachment.js';
import type {
  CullingOptions,
  CullingState,
  NexusOccluder,
  OccluderOptions,
  OccluderState,
  SectorCullReason,
  SectorInfo,
  SectorSnapshot,
  SectorsApi,
  StreamingOptions,
  StreamingState,
} from './types.js';
import {
  resolveCullingOptions,
  resolveOccluderOptions,
  resolveStreamingOptions,
  type ResolvedCullingOptions,
  type ResolvedOccluderOptions,
  type ResolvedStreamingOptions,
} from './validation.js';

interface SectorDef {
  readonly id: string;
  readonly ix: number;
  readonly iz: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly centerX: number;
  readonly centerZ: number;
}

interface SectorRuntime {
  readonly def: SectorDef;
  loaded: boolean;
  visible: boolean;
  culledBy: SectorCullReason;
  distance: number;
  attachment: WorldAttachment | null;
  root: Group | null;
  residentBytes: number;
  triangles: number;
  grass: number;
  trees: number;
  props: number;
  drawCalls: number;
}

interface ScreenRect {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minDepth: number;
  maxDepth: number;
}

const CORNERS: readonly (readonly [number, number, number])[] = [
  [-1, -1, -1],
  [1, -1, -1],
  [-1, 1, -1],
  [1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [-1, 1, 1],
  [1, 1, 1],
];

function projectBox(
  camera: PerspectiveCamera,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
): ScreenRect | null {
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;
  const hx = (maxX - minX) / 2;
  const hy = (maxY - minY) / 2;
  const hz = (maxZ - minZ) / 2;
  let rect: ScreenRect = {
    minX: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
    minDepth: Number.POSITIVE_INFINITY,
    maxDepth: Number.NEGATIVE_INFINITY,
  };
  const world = new Vector3();
  const view = new Vector3();
  for (const corner of CORNERS) {
    world.set(cx + corner[0] * hx, cy + corner[1] * hy, cz + corner[2] * hz);
    view.copy(world).applyMatrix4(camera.matrixWorldInverse);
    if (view.z >= -0.05) return null;
    world.project(camera);
    if (world.x < rect.minX) rect.minX = world.x;
    if (world.x > rect.maxX) rect.maxX = world.x;
    if (world.y < rect.minY) rect.minY = world.y;
    if (world.y > rect.maxY) rect.maxY = world.y;
    if (-view.z < rect.minDepth) rect.minDepth = -view.z;
    if (-view.z > rect.maxDepth) rect.maxDepth = -view.z;
  }
  return rect;
}

class Occluder implements NexusOccluder {
  readonly id: string;
  readonly name: string;
  private readonly attachment: WorldAttachment;
  private readonly geometry: BoxGeometry;
  private readonly material: MeshStandardMaterial;
  private readonly mesh: Mesh;
  private readonly onChange: () => void;
  private enabledFlag: boolean;

  constructor(
    ctx: WorldContext,
    options: ResolvedOccluderOptions,
    id: string,
    onChange: () => void,
    onDisposed: (occluder: Occluder) => void,
  ) {
    this.id = id;
    this.name = options.name ?? id;
    this.onChange = onChange;
    this.enabledFlag = options.enabled;
    this.geometry = new BoxGeometry(1, 1, 1);
    this.material = new MeshStandardMaterial({
      color: new Color(options.color),
      roughness: 0.92,
      metalness: 0.04,
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.name = `occluder:${this.name}`;
    this.mesh.position.set(options.position[0], options.position[1], options.position[2]);
    this.mesh.scale.set(options.size[0], options.size[1], options.size[2]);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.visible = options.enabled;
    this.attachment = ctx.attach(
      `${this.mesh.name}:attachment`,
      this.mesh,
      () => {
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

  get enabled(): boolean {
    return this.enabledFlag;
  }

  get position(): Vec3 {
    return [this.mesh.position.x, this.mesh.position.y, this.mesh.position.z];
  }

  get size(): Vec3 {
    return [this.mesh.scale.x, this.mesh.scale.y, this.mesh.scale.z];
  }

  get meshObject(): Mesh {
    return this.mesh;
  }

  setEnabled(enabled: boolean): this {
    this.assertAlive();
    if (typeof enabled !== 'boolean') {
      throw invalid('world.sectors.occluder.enabled', 'world.sectors.occluder.enabled must be true or false.', 'Pass a boolean value.');
    }
    this.enabledFlag = enabled;
    this.mesh.visible = enabled;
    this.onChange();
    return this;
  }

  setPosition(x: number, y: number, z: number): this {
    this.assertAlive();
    const resolved = readVec3([x, y, z], 'world.sectors.occluder.position');
    this.mesh.position.set(resolved[0], resolved[1], resolved[2]);
    this.onChange();
    return this;
  }

  setSize(x: number, y: number, z: number): this {
    this.assertAlive();
    const resolved = readVec3([x, y, z], 'world.sectors.occluder.size');
    for (const axis of resolved) {
      if (axis <= 0 || axis > 400) {
        throw invalid(
          'world.sectors.occluder.size',
          'world.sectors.occluder.size axes must be greater than 0 and at most 400.',
          'Pass positive box dimensions in meters.',
        );
      }
    }
    this.mesh.scale.set(resolved[0], resolved[1], resolved[2]);
    this.onChange();
    return this;
  }

  snapshot(): OccluderState {
    return {
      id: this.id,
      name: this.name,
      position: this.position,
      size: this.size,
      enabled: this.enabledFlag,
    };
  }

  dispose(): void {
    this.attachment.dispose();
  }

  private assertAlive(): void {
    if (this.disposed) {
      throw new NexusError('DISPOSED', `Occluder "${this.name}" is disposed.`, {
        hint: 'Add a new occluder with world.sectors.addOccluder().',
      });
    }
  }
}

function buildGrassGeometry(): BufferGeometry {
  const geometry = new ConeGeometry(0.16, 0.78, 3, 1);
  geometry.translate(0, 0.39, 0);
  return geometry;
}

function buildTreeGeometry(): BufferGeometry {
  const trunk = new CylinderGeometry(0.1, 0.16, 1.15, 6, 1);
  trunk.translate(0, 0.575, 0);
  setGeometryColor(trunk, new Color('#5a4330'));
  const lower = new ConeGeometry(0.88, 1.55, 7, 1);
  lower.translate(0, 1.55, 0);
  setGeometryColor(lower, new Color('#2f5a2d'));
  const upper = new ConeGeometry(0.6, 1.3, 7, 1);
  upper.translate(0, 2.3, 0);
  setGeometryColor(upper, new Color('#3f7438'));
  const merged = mergeGeometries([trunk, lower, upper], false) as BufferGeometry | null;
  trunk.dispose();
  lower.dispose();
  upper.dispose();
  if (merged === null) throw new Error('Tree geometry could not be merged.');
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/** @internal Owns the sector grid, streaming, culling, terrain tiles, and vegetation. */
export class SectorSystem implements SectorsApi {
  private readonly ctx: WorldContext;
  private readonly terrain: TerrainSystem;
  private readonly water: WaterSystem;
  private readonly vegetation: VegetationSettings;
  private readonly runtimes: SectorRuntime[] = [];
  private readonly terrainMaterial: MeshStandardMaterial;
  private readonly grassGeometry: BufferGeometry;
  private readonly grassMaterial: MeshStandardMaterial;
  private readonly treeGeometry: BufferGeometry;
  private readonly treeMaterial: MeshStandardMaterial;
  private readonly propMaterial: MeshStandardMaterial;
  private readonly grassTriangles: number;
  private readonly treeTriangles: number;
  private streaming: ResolvedStreamingOptions;
  private culling: ResolvedCullingOptions;
  private readonly occluders: Occluder[] = [];
  private lastCameraPosition: Vec3 | null = null;
  private loads = 0;
  private unloads = 0;
  private disposedFlag = false;

  constructor(
    ctx: WorldContext,
    terrain: TerrainSystem,
    water: WaterSystem,
    vegetation: VegetationSettings,
    streaming: ResolvedStreamingOptions,
    culling: ResolvedCullingOptions,
  ) {
    this.ctx = ctx;
    this.terrain = terrain;
    this.water = water;
    this.vegetation = vegetation;
    this.streaming = streaming;
    this.culling = culling;
    const grid = terrainGrid(ctx.size);
    const half = ctx.size / 2;
    for (let iz = 0; iz < grid.depth; iz += 1) {
      for (let ix = 0; ix < grid.width; ix += 1) {
        const minX = -half + ix * grid.sectorSize;
        const maxX = Math.min(half, minX + grid.sectorSize);
        const minZ = -half + iz * grid.sectorSize;
        const maxZ = Math.min(half, minZ + grid.sectorSize);
        this.runtimes.push({
          def: {
            id: `sector-${ix}-${iz}`,
            ix,
            iz,
            minX,
            maxX,
            minZ,
            maxZ,
            centerX: (minX + maxX) / 2,
            centerZ: (minZ + maxZ) / 2,
          },
          loaded: false,
          visible: false,
          culledBy: 'streaming',
          distance: 0,
          attachment: null,
          root: null,
          residentBytes: 0,
          triangles: 0,
          grass: 0,
          trees: 0,
          props: 0,
          drawCalls: 0,
        });
      }
    }

    this.terrainMaterial = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0,
    });
    this.grassGeometry = buildGrassGeometry();
    this.grassMaterial = new MeshStandardMaterial({
      color: new Color('#6a9a45'),
      roughness: 0.96,
      metalness: 0,
    });
    this.treeGeometry = buildTreeGeometry();
    this.treeMaterial = new MeshStandardMaterial({
      vertexColors: true,
      color: new Color('#ffffff'),
      roughness: 0.9,
      metalness: 0,
    });
    this.propMaterial = new MeshStandardMaterial({
      color: new Color('#7d8492'),
      roughness: 0.82,
      metalness: 0.06,
    });
    this.grassTriangles = this.triangleCount(this.grassGeometry);
    this.treeTriangles = this.triangleCount(this.treeGeometry);
  }

  updateStreaming(cameraPosition: Vec3 | null): void {
    const position = cameraPosition === null ? null : ([...cameraPosition] as Vec3);
    this.lastCameraPosition = position;
    this.reconcile(position);
  }

  rebuildLoaded(): void {
    for (const runtime of this.runtimes) {
      if (runtime.loaded) this.unloadSector(runtime);
    }
    this.reconcile(this.lastCameraPosition);
    this.updateVisibility(this.ctx.getCamera());
  }

  updateVisibility(camera: PerspectiveCamera | null): void {
    if (camera === null) {
      for (const runtime of this.runtimes) {
        if (!runtime.loaded) {
          runtime.visible = false;
          runtime.culledBy = 'streaming';
          continue;
        }
        runtime.visible = true;
        runtime.culledBy = 'none';
        if (runtime.root !== null) runtime.root.visible = true;
      }
      return;
    }
    camera.updateMatrixWorld(true);
    const frustumCamera = camera as PerspectiveCamera & { matrixWorldInverse: Matrix4 };
    const projection = new Matrix4().multiplyMatrices(
      frustumCamera.projectionMatrix,
      frustumCamera.matrixWorldInverse,
    );
    const frustum = new Frustum().setFromProjectionMatrix(projection);
    const terrainState = this.terrain.snapshot();
    const yMin = terrainState.minHeight - 1;
    const yMax = terrainState.maxHeight + 7;
    const activeOccluders = this.occluders.filter((occluder) => occluder.enabled);
    const occluderRects: ScreenRect[] = [];
    if (this.culling.occlusion) {
      for (const occluder of activeOccluders) {
        const [x, y, z] = occluder.position;
        const [sx, sy, sz] = occluder.size;
        const rect = projectBox(
          camera,
          x - sx / 2,
          x + sx / 2,
          y - sy / 2,
          y + sy / 2,
          z - sz / 2,
          z + sz / 2,
        );
        if (rect !== null) occluderRects.push(rect);
      }
    }
    const box = new Box3();
    for (const runtime of this.runtimes) {
      const def = runtime.def;
      if (!runtime.loaded) {
        runtime.visible = false;
        runtime.culledBy = 'streaming';
        continue;
      }
      box.min.set(def.minX, yMin, def.minZ);
      box.max.set(def.maxX, yMax, def.maxZ);
      let culledBy: SectorCullReason = 'none';
      if (this.culling.frustum && !frustum.intersectsBox(box)) {
        culledBy = 'frustum';
      } else if (this.culling.occlusion && occluderRects.length > 0) {
        const sectorRect = projectBox(
          camera,
          def.minX,
          def.maxX,
          yMin,
          yMax,
          def.minZ,
          def.maxZ,
        );
        if (sectorRect !== null) {
          for (const occ of occluderRects) {
            if (
              sectorRect.minX >= occ.minX - 0.002 &&
              sectorRect.maxX <= occ.maxX + 0.002 &&
              sectorRect.minY >= occ.minY - 0.002 &&
              sectorRect.maxY <= occ.maxY + 0.002 &&
              sectorRect.minDepth > occ.maxDepth + 0.05
            ) {
              culledBy = 'occlusion';
              break;
            }
          }
        }
      }
      runtime.culledBy = culledBy;
      runtime.visible = culledBy === 'none';
      if (runtime.root !== null) runtime.root.visible = runtime.visible;
    }
  }

  refresh(): this {
    const camera = this.ctx.getCamera();
    const position: Vec3 | null =
      camera === null
        ? this.lastCameraPosition
        : [camera.position.x, camera.position.y, camera.position.z];
    this.lastCameraPosition = position === null ? null : ([...position] as Vec3);
    this.reconcile(position);
    this.updateVisibility(camera);
    return this;
  }

  configureStreaming(options: StreamingOptions): void {
    this.streaming = resolveStreamingOptions(
      options,
      'world.streaming',
      this.streaming,
      this.ctx.tier.streamRadius,
    );
    this.refresh();
  }

  configureCulling(options: CullingOptions): void {
    this.culling = resolveCullingOptions(options, 'world.culling', this.culling);
    const camera = this.ctx.getCamera();
    this.updateVisibility(camera);
  }

  setCulling(options: CullingOptions): this {
    this.configureCulling(options);
    return this;
  }

  updateStreamingApi(cameraPosition?: Vec3): void {
    const camera = this.ctx.getCamera();
    if (cameraPosition !== undefined) {
      const resolved = readVec3(cameraPosition, 'world.streaming.cameraPosition');
      this.lastCameraPosition = resolved;
    } else if (camera !== null) {
      this.lastCameraPosition = [camera.position.x, camera.position.y, camera.position.z];
    }
    this.reconcile(this.lastCameraPosition);
    this.updateVisibility(camera);
  }

  list(): readonly SectorInfo[] {
    return this.runtimes.map((runtime) => this.info(runtime));
  }

  snapshot(): SectorSnapshot {
    let loaded = 0;
    let visible = 0;
    let residentBytes = 0;
    let drawCalls = 0;
    for (const runtime of this.runtimes) {
      if (runtime.loaded) {
        loaded += 1;
        residentBytes += runtime.residentBytes;
        if (runtime.visible) {
          visible += 1;
          drawCalls += runtime.drawCalls;
        }
      }
    }
    const grid = terrainGrid(this.ctx.size);
    return {
      gridWidth: grid.width,
      gridDepth: grid.depth,
      sectorSize: grid.sectorSize,
      total: this.runtimes.length,
      loaded,
      visible,
      residentBytes,
      drawCalls,
      culling: this.cullingSnapshot(),
      occluderCount: this.occluders.length,
    };
  }

  streamingSnapshot(): StreamingState {
    let loadedSectors = 0;
    let residentBytes = 0;
    for (const runtime of this.runtimes) {
      if (runtime.loaded) {
        loadedSectors += 1;
        residentBytes += runtime.residentBytes;
      }
    }
    return {
      enabled: this.streaming.enabled,
      radius: this.streaming.radius,
      loadedSectors,
      totalSectors: this.runtimes.length,
      loads: this.loads,
      unloads: this.unloads,
      residentBytes,
      lastCameraPosition:
        this.lastCameraPosition === null ? null : ([...this.lastCameraPosition] as Vec3),
    };
  }

  addOccluder(options: OccluderOptions): NexusOccluder {
    const resolved = resolveOccluderOptions(options);
    const refresh = (): void => {
      if (!this.disposedFlag) this.updateVisibility(this.ctx.getCamera());
    };
    const occluder = new Occluder(
      this.ctx,
      resolved,
      createId('occluder'),
      refresh,
      (disposed) => {
        const index = this.occluders.indexOf(disposed);
        if (index >= 0) this.occluders.splice(index, 1);
        refresh();
      },
    );
    this.occluders.push(occluder);
    refresh();
    return occluder;
  }

  listOccluders(): readonly NexusOccluder[] {
    return this.occluders.slice();
  }

  occluderEnabledCount(): number {
    return this.occluders.filter((occluder) => occluder.enabled).length;
  }

  loadedTileCount(): number {
    let count = 0;
    for (const runtime of this.runtimes) if (runtime.loaded) count += 1;
    return count;
  }

  loadedGrassCount(): number {
    let count = 0;
    for (const runtime of this.runtimes) if (runtime.loaded) count += runtime.grass;
    return count;
  }

  loadedTreeCount(): number {
    let count = 0;
    for (const runtime of this.runtimes) if (runtime.loaded) count += runtime.trees;
    return count;
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    for (const runtime of this.runtimes) {
      if (runtime.loaded) this.unloadSector(runtime);
    }
    for (const occluder of this.occluders.slice()) {
      occluder.dispose();
    }
    this.terrainMaterial.dispose();
    this.grassGeometry.dispose();
    this.grassMaterial.dispose();
    this.treeGeometry.dispose();
    this.treeMaterial.dispose();
    this.propMaterial.dispose();
  }

  private reconcile(position: Vec3 | null): void {
    const probe = position ?? ([0, 0, 0] as Vec3);
    const enabled = this.streaming.enabled;
    const radius = this.streaming.radius;
    for (const runtime of this.runtimes) {
      const def = runtime.def;
      const dx = Math.max(def.minX - probe[0], 0, probe[0] - def.maxX);
      const dz = Math.max(def.minZ - probe[2], 0, probe[2] - def.maxZ);
      runtime.distance = Math.sqrt(dx * dx + dz * dz);
      if (!enabled) {
        if (!runtime.loaded) this.loadSector(runtime);
      } else if (runtime.loaded) {
        if (runtime.distance > radius) this.unloadSector(runtime);
      } else if (runtime.distance <= radius) {
        this.loadSector(runtime);
      }
    }
  }

  private loadSector(runtime: SectorRuntime): void {
    const content = this.buildSectorContent(runtime.def);
    runtime.root = content.root;
    runtime.residentBytes = content.residentBytes;
    runtime.triangles = content.triangles;
    runtime.grass = content.grass;
    runtime.trees = content.trees;
    runtime.props = content.props;
    runtime.drawCalls = content.root.children.length;
    runtime.loaded = true;
    runtime.visible = true;
    runtime.culledBy = 'none';
    runtime.attachment = this.ctx.attach(
      `${runtime.def.id}:attachment`,
      content.root,
      content.cleanup,
    );
    this.loads += 1;
  }

  private unloadSector(runtime: SectorRuntime): void {
    const attachment = runtime.attachment;
    runtime.attachment = null;
    runtime.root = null;
    runtime.loaded = false;
    runtime.visible = false;
    runtime.culledBy = 'streaming';
    runtime.residentBytes = 0;
    runtime.triangles = 0;
    runtime.grass = 0;
    runtime.trees = 0;
    runtime.props = 0;
    runtime.drawCalls = 0;
    attachment?.dispose();
    this.unloads += 1;
  }

  private buildSectorContent(def: SectorDef): {
    root: Group;
    cleanup: () => void;
    residentBytes: number;
    triangles: number;
    grass: number;
    trees: number;
    props: number;
  } {
    const root = new Group();
    root.name = `world:${def.id}`;
    const ownedGeometries: BufferGeometry[] = [];
    const instancedMeshes: InstancedMesh[] = [];
    const waterLevel = this.water.enabled ? this.water.level : -1000;
    let residentBytes = 0;
    let triangles = 0;
    let grassPlaced = 0;
    let treePlaced = 0;
    let propsPlaced = 0;

    // Terrain tile.
    const tile = this.terrain.buildTile(def.minX, def.maxX, def.minZ, def.maxZ, waterLevel);
    const terrainMesh = new Mesh(tile.geometry, this.terrainMaterial);
    terrainMesh.name = `${def.id}:terrain`;
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = false;
    terrainMesh.frustumCulled = false;
    root.add(terrainMesh);
    ownedGeometries.push(tile.geometry);
    residentBytes += geometryBytes(tile.geometry);
    triangles += tile.triangles;

    const random = createRandom(
      (hash2(def.ix, def.iz, this.ctx.seed) * 4294967296) >>> 0,
    );

    // Grass instances.
    const grassTarget = this.vegetation.grassPerSector;
    if (grassTarget > 0) {
      const grass = new InstancedMesh(this.grassGeometry, this.grassMaterial, grassTarget);
      grass.name = `${def.id}:grass`;
      grass.castShadow = false;
      grass.receiveShadow = true;
      grass.frustumCulled = false;
      const matrix = new Matrix4();
      const tint = new Color();
      let placed = 0;
      let attempts = 0;
      const margin = 0.5;
      while (placed < grassTarget && attempts < grassTarget * 8) {
        attempts += 1;
        const x = def.minX + margin + random() * Math.max(0.1, def.maxX - def.minX - margin * 2);
        const z = def.minZ + margin + random() * Math.max(0.1, def.maxZ - def.minZ - margin * 2);
        const height = this.terrain.heightAt(x, z);
        if (height < waterLevel + 0.25) continue;
        if (this.terrain.slopeAt(x, z) > 0.95) continue;
        const size = 0.65 + random() * 0.85;
        const position: Vec3 = [x, height, z];
        const rotation: Vec3 = [0, random() * Math.PI * 2, 0];
        const scale: Vec3 = [size, size * (0.8 + random() * 0.5), size];
        composeWorldMatrix(position, rotation, scale, matrix);
        grass.setMatrixAt(placed, matrix);
        tint.setRGB(0.78 + random() * 0.22, 0.9 + random() * 0.2, 0.72 + random() * 0.22);
        grass.setColorAt(placed, tint);
        placed += 1;
      }
      grass.count = placed;
      if (placed > 0) {
        grass.instanceMatrix.needsUpdate = true;
        if (grass.instanceColor !== null) grass.instanceColor.needsUpdate = true;
        grass.computeBoundingSphere();
        root.add(grass);
        instancedMeshes.push(grass);
        grassPlaced = placed;
        residentBytes += placed * 16 * 4 + placed * 3 * 4;
        triangles += placed * this.grassTriangles;
      } else {
        grass.dispose();
      }
    }

    // Tree instances.
    const treeTarget = this.vegetation.treesPerSector;
    if (treeTarget > 0) {
      const trees = new InstancedMesh(this.treeGeometry, this.treeMaterial, treeTarget);
      trees.name = `${def.id}:trees`;
      trees.castShadow = true;
      trees.receiveShadow = true;
      trees.frustumCulled = false;
      const matrix = new Matrix4();
      const tint = new Color();
      let placed = 0;
      let attempts = 0;
      const margin = 2.2;
      while (placed < treeTarget && attempts < treeTarget * 10) {
        attempts += 1;
        const x = def.minX + margin + random() * Math.max(0.1, def.maxX - def.minX - margin * 2);
        const z = def.minZ + margin + random() * Math.max(0.1, def.maxZ - def.minZ - margin * 2);
        const height = this.terrain.heightAt(x, z);
        if (height < waterLevel + 0.45) continue;
        if (this.terrain.slopeAt(x, z) > 0.72) continue;
        const size = 0.75 + random() * 0.7;
        const position: Vec3 = [x, height - 0.05, z];
        const rotation: Vec3 = [
          (random() - 0.5) * 0.08,
          random() * Math.PI * 2,
          (random() - 0.5) * 0.08,
        ];
        const scale: Vec3 = [size, size * (0.9 + random() * 0.3), size];
        composeWorldMatrix(position, rotation, scale, matrix);
        trees.setMatrixAt(placed, matrix);
        tint.setRGB(0.84 + random() * 0.22, 0.9 + random() * 0.16, 0.82 + random() * 0.2);
        trees.setColorAt(placed, tint);
        placed += 1;
      }
      trees.count = placed;
      if (placed > 0) {
        trees.instanceMatrix.needsUpdate = true;
        if (trees.instanceColor !== null) trees.instanceColor.needsUpdate = true;
        trees.computeBoundingSphere();
        root.add(trees);
        instancedMeshes.push(trees);
        treePlaced = placed;
        residentBytes += placed * 16 * 4 + placed * 3 * 4;
        triangles += placed * this.treeTriangles;
      } else {
        trees.dispose();
      }
    }

    // Static rock pillars merged into one batch per sector.
    const propTarget = this.ctx.tier.propsPerSector;
    if (propTarget > 0) {
      const propGeometries: BufferGeometry[] = [];
      const margin = 2;
      let attempts = 0;
      while (propGeometries.length < propTarget && attempts < propTarget * 12) {
        attempts += 1;
        const x = def.minX + margin + random() * Math.max(0.1, def.maxX - def.minX - margin * 2);
        const z = def.minZ + margin + random() * Math.max(0.1, def.maxZ - def.minZ - margin * 2);
        const height = this.terrain.heightAt(x, z);
        if (height < waterLevel + 0.4) continue;
        if (this.terrain.slopeAt(x, z) > 0.8) continue;
        const width = 0.8 + random() * 0.8;
        const tall = 1.5 + random() * 2.2;
        const depth = 0.65 + random() * 0.6;
        const yaw = random() * 180;
        const tiltX = (random() - 0.5) * 12;
        const tiltZ = (random() - 0.5) * 12;
        const main = new BoxGeometry(width, tall, depth, 1, 1, 1);
        main.applyMatrix4(
          composeWorldMatrix([x, height + tall / 2 - 0.25, z], [tiltX, yaw, tiltZ], [1, 1, 1]),
        );
        const capWidth = width * (0.55 + random() * 0.3);
        const capHeight = tall * (0.28 + random() * 0.18);
        const cap = new BoxGeometry(capWidth, capHeight, depth * 0.7, 1, 1, 1);
        cap.applyMatrix4(
          composeWorldMatrix(
            [
              x + (random() - 0.5) * 0.4,
              height + tall - 0.15 + capHeight * 0.25,
              z + (random() - 0.5) * 0.4,
            ],
            [tiltX * 1.5, yaw + 25 + random() * 40, tiltZ * 1.4],
            [1, 1, 1],
          ),
        );
        propGeometries.push(main, cap);
      }
      if (propGeometries.length > 0) {
        const merged = mergeGeometries(propGeometries, false) as BufferGeometry | null;
        for (const geometry of propGeometries) geometry.dispose();
        if (merged !== null) {
          merged.computeBoundingSphere();
          merged.computeBoundingBox();
          const propMesh = new Mesh(merged, this.propMaterial);
          propMesh.name = `${def.id}:props`;
          propMesh.castShadow = true;
          propMesh.receiveShadow = true;
          propMesh.frustumCulled = false;
          root.add(propMesh);
          ownedGeometries.push(merged);
          residentBytes += geometryBytes(merged);
          triangles += this.triangleCount(merged);
          propsPlaced = propGeometries.length / 2;
        }
      }
    }

    return {
      root,
      cleanup: () => {
        for (const geometry of ownedGeometries) geometry.dispose();
        for (const mesh of instancedMeshes) mesh.dispose();
      },
      residentBytes,
      triangles,
      grass: grassPlaced,
      trees: treePlaced,
      props: propsPlaced,
    };
  }

  private info(runtime: SectorRuntime): SectorInfo {
    const def = runtime.def;
    return {
      id: def.id,
      ix: def.ix,
      iz: def.iz,
      minX: def.minX,
      maxX: def.maxX,
      minZ: def.minZ,
      maxZ: def.maxZ,
      centerX: def.centerX,
      centerZ: def.centerZ,
      loaded: runtime.loaded,
      visible: runtime.visible,
      culledBy: runtime.culledBy,
      distance: runtime.distance,
      triangles: runtime.triangles,
      residentBytes: runtime.residentBytes,
      grass: runtime.grass,
      trees: runtime.trees,
      props: runtime.props,
      drawCalls: runtime.visible ? runtime.drawCalls : 0,
      occluders: this.occluderEnabledCount(),
    };
  }

  private cullingSnapshot(): CullingState {
    let loaded = 0;
    let visible = 0;
    let frustumCulled = 0;
    let occlusionCulled = 0;
    for (const runtime of this.runtimes) {
      if (!runtime.loaded) continue;
      loaded += 1;
      if (runtime.visible) visible += 1;
      if (runtime.culledBy === 'frustum') frustumCulled += 1;
      if (runtime.culledBy === 'occlusion') occlusionCulled += 1;
    }
    return {
      frustum: this.culling.frustum,
      occlusion: this.culling.occlusion,
      total: this.runtimes.length,
      loaded,
      visible,
      frustumCulled,
      occlusionCulled,
      streamingHidden: this.runtimes.length - loaded,
    };
  }

  private triangleCount(geometry: BufferGeometry): number {
    const index = geometry.index;
    if (index !== null) return index.count / 3;
    return geometry.getAttribute('position').count / 3;
  }
}

