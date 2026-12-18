import { Vector3 } from 'three/webgpu';
import { NexusError } from '../core/errors.js';
import { readNumber } from '../core/validation.js';
import type { NexusStats } from '../core/types.js';
import type { Scene } from '../scene/Scene.js';
import type { WorldContext } from './context.js';
import { SectorSystem } from './SectorSystem.js';
import { SkySystem, WeatherSystem } from './SkyWeather.js';
import { TerrainSystem, VegetationSettings, WaterSystem } from './TerrainWater.js';
import { WORLD_TIER_SETTINGS } from './tiers.js';
import type {
  BatchingApi,
  InstancingApi,
  NexusWorld,
  SectorsApi,
  SkyApi,
  SkyOptions,
  StreamingApi,
  TerrainApi,
  VegetationApi,
  WaterApi,
  WeatherApi,
  WeatherOptions,
  WorldMeasurement,
  WorldSnapshot,
  WorldTier,
} from './types.js';
import type { ResolvedWorldOptions } from './validation.js';
import { WorldAttachment } from './WorldAttachment.js';
import { BatchingSystem, InstancingSystem } from './WorldObjects.js';

export interface WorldRuntimeOptions {
  getStats(): NexusStats;
  onDisposed(world: World): void;
}

/** @internal Concrete outdoor world implementation. */
export class World implements NexusWorld {
  readonly id: string;
  readonly name: string;
  readonly sceneId: string;
  readonly tier: WorldTier;
  readonly sky: SkyApi;
  readonly weather: WeatherApi;
  readonly terrain: TerrainApi;
  readonly vegetation: VegetationApi;
  readonly water: WaterApi;
  readonly sectors: SectorsApi;
  readonly streaming: StreamingApi;
  readonly instancing: InstancingApi;
  readonly batching: BatchingApi;

  private readonly scene: Scene;
  private readonly ctx: WorldContext;
  private readonly runtime: WorldRuntimeOptions;
  private readonly attachments = new Set<WorldAttachment>();
  private readonly skySystem: SkySystem;
  private readonly weatherSystem: WeatherSystem;
  private readonly terrainSystem: TerrainSystem;
  private readonly vegetationSettings: VegetationSettings;
  private readonly waterSystem: WaterSystem;
  private readonly sectorSystem: SectorSystem;
  private readonly instancingSystem: InstancingSystem;
  private readonly batchingSystem: BatchingSystem;
  private readonly removeSceneDisposeListener: () => void;
  private elapsed = 0;
  private disposedFlag = false;

  constructor(
    id: string,
    scene: Scene,
    options: ResolvedWorldOptions,
    runtime: WorldRuntimeOptions,
  ) {
    this.id = id;
    this.name = options.name ?? id;
    this.sceneId = scene.id;
    this.tier = options.tier;
    this.scene = scene;
    this.runtime = runtime;
    const tier = WORLD_TIER_SETTINGS[options.tier];
    const ctx: WorldContext = {
      scene,
      tierName: options.tier,
      tier,
      seed: options.seed,
      size: options.size,
      attach: (name, object, cleanup, onDisposed) => {
        let attachment: WorldAttachment;
        attachment = new WorldAttachment(scene, name, object, cleanup, () => {
          this.attachments.delete(attachment);
          onDisposed?.();
        });
        scene.attachWorldResource(attachment);
        this.attachments.add(attachment);
        return attachment;
      },
      getCamera: () => scene.getActiveNativeCamera(),
      getStats: () => runtime.getStats(),
    };
    this.ctx = ctx;

    this.skySystem = new SkySystem(ctx, options.sky);
    this.weatherSystem = new WeatherSystem(ctx, this.skySystem, options.weather);
    this.terrainSystem = new TerrainSystem(ctx, options.terrain, () => {
      this.sectorSystem?.rebuildLoaded();
    });
    this.terrainSystem.loadedTilesProvider = () => this.sectorSystem?.loadedTileCount() ?? 0;
    this.vegetationSettings = new VegetationSettings(ctx, options.vegetation, () => {
      this.sectorSystem?.rebuildLoaded();
    });
    this.waterSystem = new WaterSystem(ctx, options.water, () => {
      this.sectorSystem?.rebuildLoaded();
    });
    this.sectorSystem = new SectorSystem(
      ctx,
      this.terrainSystem,
      this.waterSystem,
      this.vegetationSettings,
      options.streaming,
      options.culling,
    );
    this.vegetationSettings.grassCountProvider = () => this.sectorSystem.loadedGrassCount();
    this.vegetationSettings.treeCountProvider = () => this.sectorSystem.loadedTreeCount();
    this.instancingSystem = new InstancingSystem(ctx);
    this.batchingSystem = new BatchingSystem(ctx);

    const world = this;
    this.sky = {
      configure(optionsValue: SkyOptions): SkyApi {
        world.assertAlive();
        world.skySystem.configure(optionsValue);
        return this;
      },
      snapshot() {
        world.assertAlive();
        return world.skySystem.snapshot();
      },
    };
    this.weather = {
      configure(optionsValue: WeatherOptions): WeatherApi {
        world.assertAlive();
        world.weatherSystem.configure(optionsValue);
        return this;
      },
      snapshot() {
        world.assertAlive();
        return world.weatherSystem.snapshot();
      },
    };
    this.terrain = {
      configure(optionsValue): TerrainApi {
        world.assertAlive();
        world.terrainSystem.configure(optionsValue);
        return this;
      },
      heightAt(x: number, z: number): number {
        world.assertAlive();
        const px = readNumber(x, 'world.terrain.heightAt.x');
        const pz = readNumber(z, 'world.terrain.heightAt.z');
        return world.terrainSystem.heightAt(px, pz);
      },
      snapshot() {
        world.assertAlive();
        return world.terrainSystem.snapshot();
      },
    };
    this.vegetation = {
      configure(optionsValue): VegetationApi {
        world.assertAlive();
        world.vegetationSettings.configure(optionsValue);
        return this;
      },
      regenerate(): VegetationApi {
        world.assertAlive();
        world.vegetationSettings.regenerate();
        return this;
      },
      snapshot() {
        world.assertAlive();
        return world.vegetationSettings.snapshot();
      },
    };
    this.water = {
      configure(optionsValue): WaterApi {
        world.assertAlive();
        world.waterSystem.configure(optionsValue);
        return this;
      },
      snapshot() {
        world.assertAlive();
        return world.waterSystem.snapshot();
      },
    };
    this.sectors = {
      list() {
        world.assertAlive();
        return world.sectorSystem.list();
      },
      snapshot() {
        world.assertAlive();
        return world.sectorSystem.snapshot();
      },
      refresh(): SectorsApi {
        world.assertAlive();
        world.sectorSystem.refresh();
        return this;
      },
      setCulling(optionsValue): SectorsApi {
        world.assertAlive();
        world.sectorSystem.configureCulling(optionsValue);
        return this;
      },
      addOccluder(optionsValue) {
        world.assertAlive();
        return world.sectorSystem.addOccluder(optionsValue);
      },
      listOccluders() {
        world.assertAlive();
        return world.sectorSystem.listOccluders();
      },
    };
    this.streaming = {
      configure(optionsValue): StreamingApi {
        world.assertAlive();
        world.sectorSystem.configureStreaming(optionsValue);
        return this;
      },
      update(cameraPosition): StreamingApi {
        world.assertAlive();
        world.sectorSystem.updateStreamingApi(cameraPosition);
        return this;
      },
      snapshot() {
        world.assertAlive();
        return world.sectorSystem.streamingSnapshot();
      },
    };
    this.instancing = {
      add(optionsValue) {
        world.assertAlive();
        return world.instancingSystem.add(optionsValue);
      },
      list() {
        world.assertAlive();
        return world.instancingSystem.list();
      },
      snapshot() {
        world.assertAlive();
        return world.instancingSystem.snapshot();
      },
    };
    this.batching = {
      add(optionsValue) {
        world.assertAlive();
        return world.batchingSystem.add(optionsValue);
      },
      list() {
        world.assertAlive();
        return world.batchingSystem.list();
      },
      snapshot() {
        world.assertAlive();
        return world.batchingSystem.snapshot();
      },
    };

    this.update(0);
    this.removeSceneDisposeListener = scene.addDisposeListener(() => {
      if (!this.disposedFlag) this.dispose();
    });
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  /** @internal True when the owning scene has been disposed independently. */
  get sceneDisposed(): boolean {
    return this.scene.disposed;
  }

  update(deltaSeconds = 0): this {
    this.assertAlive();
    const delta = readNumber(deltaSeconds, 'world.update.delta', {
      fallback: 0,
      min: 0,
    });
    this.elapsed += delta;
    const camera = this.ctx.getCamera();
    const cameraPosition =
      camera === null
        ? null
        : new Vector3(camera.position.x, camera.position.y, camera.position.z);
    this.weatherSystem.update(delta, cameraPosition);
    this.skySystem.update(delta, cameraPosition);
    this.waterSystem.update(this.elapsed, this.weatherSystem.wind);
    this.sectorSystem.updateStreaming(
      cameraPosition === null
        ? null
        : [cameraPosition.x, cameraPosition.y, cameraPosition.z],
    );
    this.sectorSystem.updateVisibility(camera);
    this.batchingSystem.update(cameraPosition);
    return this;
  }

  advance(seconds: number, step = 1 / 30): this {
    this.assertAlive();
    const total = readNumber(seconds, 'world.advance.seconds', { min: 0, max: 600 });
    const increment = readNumber(step, 'world.advance.step', {
      fallback: 1 / 30,
      min: 0.001,
      max: 1,
    });
    let remaining = total;
    if (remaining === 0) {
      return this;
    }
    while (remaining > 1e-9) {
      const delta = Math.min(increment, remaining);
      this.update(delta);
      remaining -= delta;
    }
    return this;
  }

  snapshot(): WorldSnapshot {
    this.assertAlive();
    const sectors = this.sectorSystem.snapshot();
    return {
      id: this.id,
      name: this.name,
      sceneId: this.sceneId,
      tier: this.tier,
      seed: this.ctx.seed,
      size: this.ctx.size,
      sectorSize: sectors.sectorSize,
      elapsed: this.elapsed,
      sky: this.skySystem.snapshot(),
      weather: this.weatherSystem.snapshot(),
      terrain: this.terrainSystem.snapshot(),
      vegetation: this.vegetationSettings.snapshot(),
      water: this.waterSystem.snapshot(),
      sectors,
      culling: sectors.culling,
      streaming: this.sectorSystem.streamingSnapshot(),
      instancing: this.instancingSystem.snapshot(),
      batching: this.batchingSystem.snapshot(),
    };
  }

  measure(): WorldMeasurement {
    this.assertAlive();
    const snapshot = this.snapshot();
    const stats = this.runtime.getStats();
    return {
      tier: this.tier,
      drawCalls: stats.drawCalls,
      triangles: stats.triangles,
      geometries: stats.memory.geometries,
      textures: stats.memory.textures,
      totalBytes: stats.memory.totalBytes,
      residentBytes: snapshot.sectors.residentBytes,
      loadedSectors: snapshot.sectors.loaded,
      visibleSectors: snapshot.sectors.visible,
      totalSectors: snapshot.sectors.total,
      frustumCulled: snapshot.culling.frustumCulled,
      occlusionCulled: snapshot.culling.occlusionCulled,
      streamingHidden: snapshot.culling.streamingHidden,
    };
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    this.removeSceneDisposeListener();
    const errors: unknown[] = [];
    const attempt = (action: () => void): void => {
      try {
        action();
      } catch (error) {
        errors.push(error);
      }
    };
    attempt(() => {
      this.sectorSystem.dispose();
    });
    for (const attachment of [...this.attachments]) {
      attempt(() => {
        attachment.dispose();
      });
    }
    this.attachments.clear();
    attempt(() => {
      this.skySystem.dispose();
    });
    this.runtime.onDisposed(this);
    if (errors.length > 0) throw errors[0];
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This world is disposed.', {
        hint: 'Create a new world with nexus.worlds.create().',
      });
    }
    if (this.scene.disposed) {
      throw new NexusError('SCENE_DISPOSED', 'The scene of this world is disposed.', {
        hint: 'Create a new scene and a new world.',
      });
    }
  }
}
