import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
  Vector2,
} from 'three/webgpu';
import type { ColorInput } from '../core/types.js';
import type { WorldContext } from './context.js';
import { clamp, fbm2D, smoothstep } from './noise.js';
import { WORLD_SECTOR_SIZE } from './tiers.js';
import type {
  TerrainApi,
  TerrainOptions,
  TerrainState,
  VegetationApi,
  VegetationOptions,
  VegetationState,
  WaterApi,
  WaterOptions,
  WaterState,
} from './types.js';
import {
  resolveTerrainOptions,
  resolveVegetationOptions,
  resolveWaterOptions,
  type ResolvedTerrainOptions,
  type ResolvedVegetationOptions,
  type ResolvedWaterOptions,
} from './validation.js';

export interface TerrainGrid {
  readonly width: number;
  readonly depth: number;
  readonly sectorSize: number;
  readonly size: number;
}

export function terrainGrid(size: number): TerrainGrid {
  const width = Math.ceil(size / WORLD_SECTOR_SIZE);
  const depth = Math.ceil(size / WORLD_SECTOR_SIZE);
  return { width, depth, sectorSize: WORLD_SECTOR_SIZE, size };
}

/** @internal Analytic heightfield terrain. Tiles are built by the sector system. */
export class TerrainSystem implements TerrainApi {
  private readonly ctx: WorldContext;
  private options: ResolvedTerrainOptions;
  private minHeight = 0;
  private maxHeight = 0;
  private readonly onChange: () => void;
  loadedTilesProvider: () => number = () => 0;

  constructor(ctx: WorldContext, options: ResolvedTerrainOptions, onChange: () => void) {
    this.ctx = ctx;
    this.options = options;
    this.onChange = onChange;
    this.computeBounds();
  }

  get grid(): TerrainGrid {
    return terrainGrid(this.ctx.size);
  }

  configure(options: TerrainOptions): this {
    this.options = resolveTerrainOptions(options, 'world.terrain', this.options, this.ctx.seed);
    this.computeBounds();
    this.onChange();
    return this;
  }

  heightAt(x: number, z: number): number {
    const size = this.ctx.size;
    const hills = this.options.hills;
    const seed = this.options.seed;
    const n1 = fbm2D(x * 0.032 + 11.3, z * 0.032 - 7.1, seed, 4);
    const n2 = fbm2D(x * 0.11 - 3.7, z * 0.11 + 9.2, seed + 577, 2);
    let height = 1.9 + (n1 - 0.5) * 7.5 * hills + (n2 - 0.5) * 1.8 * hills;
    const lakeX = size * 0.14;
    const lakeZ = -size * 0.1;
    const dx = x - lakeX;
    const dz = z - lakeZ;
    const lakeRadius = size * 0.21;
    const lake = smoothstep(lakeRadius, lakeRadius * 0.22, Math.sqrt(dx * dx + dz * dz));
    height -= lake * 6.0;
    return height * this.options.heightScale;
  }

  slopeAt(x: number, z: number): number {
    const sample = Math.max(0.5, this.ctx.size / 128);
    const dx = (this.heightAt(x + sample, z) - this.heightAt(x - sample, z)) / (2 * sample);
    const dz = (this.heightAt(x, z + sample) - this.heightAt(x, z - sample)) / (2 * sample);
    return Math.sqrt(dx * dx + dz * dz);
  }

  snapshot(): TerrainState {
    const grid = this.grid;
    const segments = this.ctx.tier.terrainSegmentsPerSector;
    return {
      size: this.ctx.size,
      seed: this.options.seed,
      heightScale: this.options.heightScale,
      hills: this.options.hills,
      sectorSize: grid.sectorSize,
      gridWidth: grid.width,
      gridDepth: grid.depth,
      segmentsPerSector: segments,
      minHeight: this.minHeight,
      maxHeight: this.maxHeight,
      totalTriangles: grid.width * grid.depth * segments * segments * 2,
      loadedTiles: this.loadedTilesProvider(),
    };
  }

  /** @internal Builds one terrain tile geometry for a sector. */
  buildTile(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    waterLevel: number,
  ): { geometry: BufferGeometry; triangles: number } {
    const segments = this.ctx.tier.terrainSegmentsPerSector;
    const row = segments + 1;
    const positions = new Float32Array(row * row * 3);
    const colors = new Float32Array(row * row * 3);
    const indices: number[] = [];
    const grass = new Color('#487338');
    const grassLight = new Color('#618a43');
    const sand = new Color('#8a7c5f');
    const rock = new Color('#757b82');
    const highRock = new Color('#9a9da3');
    const color = new Color();
    for (let iz = 0; iz <= segments; iz += 1) {
      const vz = iz / segments;
      const z = minZ + (maxZ - minZ) * vz;
      for (let ix = 0; ix <= segments; ix += 1) {
        const vx = ix / segments;
        const x = minX + (maxX - minX) * vx;
        const height = this.heightAt(x, z);
        const index = iz * row + ix;
        positions[index * 3] = x;
        positions[index * 3 + 1] = height;
        positions[index * 3 + 2] = z;

        const variation = clamp(
          fbm2D(x * 0.08 + 4.2, z * 0.08 - 1.7, this.options.seed + 313, 2),
          0,
          1,
        );
        color.copy(grass).lerp(grassLight, variation * 0.75);
        if (height < waterLevel + 0.45) {
          const shore = clamp((height - (waterLevel - 0.6)) / 1.05, 0, 1);
          color.lerp(sand, 1 - shore * 0.45);
        }
        if (height > 3.4 * this.options.heightScale) {
          color.lerp(rock, clamp((height - 3.4 * this.options.heightScale) / 3.2, 0, 0.85));
        }
        if (height > 5.2 * this.options.heightScale) {
          color.lerp(highRock, clamp((height - 5.2 * this.options.heightScale) / 2.5, 0, 0.6));
        }
        colors[index * 3] = color.r;
        colors[index * 3 + 1] = color.g;
        colors[index * 3 + 2] = color.b;
      }
    }
    for (let iz = 0; iz < segments; iz += 1) {
      for (let ix = 0; ix < segments; ix += 1) {
        const a = iz * row + ix;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const result = new BufferGeometry();
    result.setAttribute('position', new BufferAttribute(positions, 3));
    result.setAttribute('color', new BufferAttribute(colors, 3));
    result.setIndex(indices);
    result.computeVertexNormals();
    result.computeBoundingSphere();
    result.computeBoundingBox();
    return { geometry: result, triangles: indices.length / 3 };
  }

  private computeBounds(): void {
    const half = this.ctx.size / 2;
    const step = this.ctx.size / 48;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (let z = -half; z <= half + 1e-6; z += step) {
      for (let x = -half; x <= half + 1e-6; x += step) {
        const height = this.heightAt(clamp(x, -half, half), clamp(z, -half, half));
        if (height < min) min = height;
        if (height > max) max = height;
      }
    }
    this.minHeight = Math.round(min * 1000) / 1000;
    this.maxHeight = Math.round(max * 1000) / 1000;
  }
}

function createWaterNormalTexture(seed: number): DataTexture {
  const width = 64;
  const height = 64;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const v = y / height;
    for (let x = 0; x < width; x += 1) {
      const u = x / width;
      const angleA = Math.PI * 2 * (u * 4 + v * 2);
      const angleB = Math.PI * 2 * (u * 3 - v * 4 + 0.25);
      const dx =
        Math.cos(angleA) * 0.24 + Math.cos(angleB + seed * 0.001) * 0.18 + Math.sin(Math.PI * 2 * v * 7) * 0.05;
      const dy =
        Math.cos(angleA) * 0.16 + Math.sin(angleB) * 0.22 + Math.cos(Math.PI * 2 * u * 5) * 0.04;
      const nx = -dx * 0.55;
      const ny = -dy * 0.55;
      const nz = 1;
      const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
      const index = (y * width + x) * 4;
      data[index] = Math.round((nx / length / 2 + 0.5) * 255);
      data[index + 1] = Math.round((ny / length / 2 + 0.5) * 255);
      data[index + 2] = Math.round((nz / length / 2 + 0.5) * 255);
      data[index + 3] = 255;
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType);
  texture.name = 'world-water-normal';
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** @internal Animated water plane with tileable procedural wave normals. */
export class WaterSystem implements WaterApi {
  private readonly ctx: WorldContext;
  private options: ResolvedWaterOptions;
  private readonly mesh: Mesh;
  private readonly geometry: PlaneGeometry;
  private readonly material: MeshStandardMaterial;
  private readonly normalTexture: DataTexture;
  private readonly normalScale = new Vector2(1, 1);
  private readonly onChange: () => void;

  constructor(ctx: WorldContext, options: ResolvedWaterOptions, onChange: () => void) {
    this.ctx = ctx;
    this.options = options;
    this.onChange = onChange;
    const planeSize = ctx.size * 2.5;
    this.geometry = new PlaneGeometry(planeSize, planeSize, 1, 1);
    this.normalTexture = createWaterNormalTexture(ctx.seed);
    this.normalTexture.repeat.set(12, 12);
    this.material = new MeshStandardMaterial({
      color: new Color(options.color),
      transparent: true,
      opacity: options.opacity,
      roughness: 0.22,
      metalness: 0.25,
      normalMap: this.normalTexture,
      normalScale: this.normalScale.set(options.waveScale, options.waveScale),
      depthWrite: false,
      side: DoubleSide,
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.name = 'world-water';
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = options.level;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    this.mesh.visible = options.enabled;
    ctx.attach(`${this.mesh.name}:attachment`, this.mesh, () => {
      this.geometry.dispose();
      this.material.dispose();
      this.normalTexture.dispose();
    });
  }

  get level(): number {
    return this.options.level;
  }

  get enabled(): boolean {
    return this.options.enabled;
  }

  configure(options: WaterOptions): this {
    const previous = this.options;
    this.options = resolveWaterOptions(options, 'world.water', previous);
    this.mesh.position.y = this.options.level;
    this.mesh.visible = this.options.enabled;
    this.material.color.set(toHex(this.options.color));
    this.material.opacity = this.options.opacity;
    this.normalScale.set(this.options.waveScale, this.options.waveScale);
    this.material.needsUpdate = true;
    if (this.options.level !== previous.level || this.options.enabled !== previous.enabled) {
      this.onChange();
    }
    return this;
  }

  update(elapsed: number, wind: number): void {
    const speed = this.options.waveSpeed * (0.5 + wind * 0.5);
    this.normalTexture.offset.set(elapsed * speed * 0.025, elapsed * speed * 0.018);
  }

  snapshot(): WaterState {
    return {
      enabled: this.options.enabled,
      level: this.options.level,
      color: toHex(this.options.color),
      opacity: this.options.opacity,
      waveScale: this.options.waveScale,
      waveSpeed: this.options.waveSpeed,
      size: this.ctx.size * 2.5,
    };
  }
}

function toHex(value: ColorInput): string {
  return `#${new Color(value).getHexString()}`;
}

/** @internal Tracks vegetation options; sector loading uses them to scatter instances. */
export class VegetationSettings implements VegetationApi {
  private readonly ctx: WorldContext;
  private options: ResolvedVegetationOptions;
  private readonly onChange: () => void;
  grassCountProvider: () => number = () => 0;
  treeCountProvider: () => number = () => 0;

  constructor(ctx: WorldContext, options: ResolvedVegetationOptions, onChange: () => void) {
    this.ctx = ctx;
    this.options = options;
    this.onChange = onChange;
  }

  get grassPerSector(): number {
    return this.options.enabled
      ? Math.max(0, Math.round(this.ctx.tier.grassPerSector * this.options.density))
      : 0;
  }

  get treesPerSector(): number {
    return this.options.enabled
      ? Math.max(0, Math.round(this.ctx.tier.treesPerSector * this.options.density))
      : 0;
  }

  configure(options: VegetationOptions): this {
    this.options = resolveVegetationOptions(options, 'world.vegetation', this.options);
    this.onChange();
    return this;
  }

  regenerate(): this {
    this.onChange();
    return this;
  }

  snapshot(): VegetationState {
    const grass = this.grassCountProvider();
    const trees = this.treeCountProvider();
    return {
      enabled: this.options.enabled,
      density: this.options.density,
      grassPerSector: this.grassPerSector,
      treesPerSector: this.treesPerSector,
      loadedGrass: grass,
      loadedTrees: trees,
      totalInstances: grass + trees,
      drawCallsPerSector: (this.grassPerSector > 0 ? 1 : 0) + (this.treesPerSector > 0 ? 1 : 0),
    };
  }
}
