import { FogExp2 } from 'three';
import { describe, expect, it } from 'vitest';
import { NexusError } from '../../src/core/errors.js';
import type { NexusStats } from '../../src/core/types.js';
import { Scene } from '../../src/scene/Scene.js';
import { World } from '../../src/world/World.js';
import { WorldManager } from '../../src/world/WorldManager.js';
import { SUPPORTED_WORLD_TIERS, WORLD_TIER_SETTINGS } from '../../src/world/tiers.js';
import type { WorldOptions } from '../../src/world/types.js';
import { resolveWorldOptions } from '../../src/world/validation.js';

function expectNexusError(fn: () => unknown, code: string, path?: string): NexusError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(NexusError);
    const nexusError = error as NexusError;
    expect(nexusError.code).toBe(code);
    if (path !== undefined) expect(nexusError.path).toBe(path);
    expect(nexusError.hint).toBeTruthy();
    return nexusError;
  }
  throw new Error(`Expected a ${code} error.`);
}

function makeScene(cameraPosition: [number, number, number] = [24, 10, 28]): Scene {
  const scene = new Scene({ name: 'World test scene' }, 1, () => undefined);
  scene.cameras.add({
    position: cameraPosition,
    lookAt: [0, 1, 0],
    far: 1200,
    near: 0.1,
    fov: 55,
  });
  return scene;
}

const baseStats: NexusStats = {
  backend: 'webgl2',
  running: false,
  frames: 0,
  fps: 0,
  frameTimeMs: 0,
  drawCalls: 0,
  triangles: 0,
  width: 960,
  height: 600,
  pixelRatio: 1,
  memory: { geometries: 0, textures: 0, programs: 0, renderTargets: 0, totalBytes: 0 },
};

function createWorld(
  scene: Scene,
  options: WorldOptions = {},
  statsSource: { stats: NexusStats } = { stats: baseStats },
): World {
  return new World('world-test', scene, resolveWorldOptions(options), {
    getStats: () => statsSource.stats,
    onDisposed: () => undefined,
  });
}

function closeTo(actual: number, expected: number, tolerance: number): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);
}

describe('world validation and options', () => {
  it('exposes the three supported tiers and fills defaults', () => {
    expect(SUPPORTED_WORLD_TIERS).toEqual(['low', 'medium', 'high']);
    const resolved = resolveWorldOptions(undefined);
    expect(resolved.tier).toBe('medium');
    expect(resolved.seed).toBe(1337);
    expect(resolved.size).toBe(96);
    expect(resolved.sky.timeOfDay).toBe(10.5);
    expect(resolved.weather.type).toBe('clear');
    expect(resolved.weather.transitionSeconds).toBe(2);
    expect(resolved.terrain.hills).toBe(1);
    expect(resolved.vegetation.enabled).toBe(true);
    expect(resolved.water.level).toBe(0);
    expect(resolved.streaming.enabled).toBe(true);
    expect(resolved.streaming.radius).toBe(WORLD_TIER_SETTINGS.medium.streamRadius);
    expect(resolved.culling.frustum).toBe(true);
    expect(resolved.culling.occlusion).toBe(true);
  });

  it('rejects invalid options with paths and hints', () => {
    expectNexusError(() => resolveWorldOptions({ tier: 'ultra' as never }), 'INVALID_OPTION', 'world.tier');
    expectNexusError(() => resolveWorldOptions({ seed: -1 }), 'INVALID_OPTION', 'world.seed');
    expectNexusError(() => resolveWorldOptions({ seed: 1.5 }), 'INVALID_OPTION', 'world.seed');
    expectNexusError(() => resolveWorldOptions({ size: 8 }), 'INVALID_OPTION', 'world.size');
    expectNexusError(() => resolveWorldOptions({ sky: { timeOfDay: 25 } }), 'INVALID_OPTION', 'world.sky.timeOfDay');
    expectNexusError(() => resolveWorldOptions({ sky: { azimuth: 'noon' as never } }), 'INVALID_OPTION', 'world.sky.azimuth');
    expectNexusError(() => resolveWorldOptions({ weather: { type: 'hail' as never } }), 'INVALID_OPTION', 'world.weather.type');
    expectNexusError(() => resolveWorldOptions({ weather: { intensity: 2 } }), 'INVALID_OPTION', 'world.weather.intensity');
    expectNexusError(() => resolveWorldOptions({ terrain: { hills: -1 } }), 'INVALID_OPTION', 'world.terrain.hills');
    expectNexusError(() => resolveWorldOptions({ vegetation: { density: 3 } }), 'INVALID_OPTION', 'world.vegetation.density');
    expectNexusError(() => resolveWorldOptions({ water: { opacity: 1.5 } }), 'INVALID_OPTION', 'world.water.opacity');
    expectNexusError(() => resolveWorldOptions({ streaming: { radius: -2 } }), 'INVALID_OPTION', 'world.streaming.radius');
    expectNexusError(() => resolveWorldOptions({ culling: { frustum: 'yes' as never } }), 'INVALID_OPTION', 'world.culling.frustum');
  });

  it('validates instancing, batching, and occluder arguments', () => {
    const scene = makeScene();
    const world = createWorld(scene, { streaming: { enabled: false } });
    expectNexusError(
      () => world.instancing.add({ transforms: [] }),
      'INVALID_OPTION',
      'world.instancing.options.transforms',
    );
    expectNexusError(
      () => world.batching.add({ parts: [] }),
      'INVALID_OPTION',
      'world.batching.options.parts',
    );
    expectNexusError(
      () => world.sectors.addOccluder({ position: [0, 0, 0], size: [0, 10, 2] }),
      'INVALID_OPTION',
      'world.sectors.occluder.size',
    );
    expectNexusError(() => world.update(-1), 'INVALID_OPTION', 'world.update.delta');
    expect(() => world.update(61)).not.toThrow();
    expectNexusError(() => world.terrain.heightAt(Number.NaN, 0), 'INVALID_OPTION');
    world.dispose();
    scene.dispose();
  });
});

describe('terrain, sky, and water', () => {
  it('builds deterministic terrain per seed and reports bounds', () => {
    const sceneA = makeScene();
    const sceneB = makeScene();
    const worldA = createWorld(sceneA, { streaming: { enabled: false } });
    const worldB = createWorld(sceneB, { seed: 99, streaming: { enabled: false } });
    for (const point of [
      [0, 0],
      [12, -9],
      [-30, 22],
      [40, -40],
    ] as const) {
      expect(worldA.terrain.heightAt(point[0], point[1])).toBe(
        worldA.terrain.heightAt(point[0], point[1]),
      );
      expect(worldA.terrain.heightAt(point[0], point[1])).not.toBe(
        worldB.terrain.heightAt(point[0], point[1]),
      );
    }
    const terrain = worldA.terrain.snapshot();
    expect(terrain.size).toBe(96);
    expect(terrain.sectorSize).toBe(24);
    expect(terrain.gridWidth).toBe(4);
    expect(terrain.gridDepth).toBe(4);
    expect(terrain.totalTriangles).toBe(16 * 8 * 8 * 2);
    expect(terrain.loadedTiles).toBe(16);
    expect(terrain.minHeight).toBeLessThan(0);
    expect(terrain.maxHeight).toBeGreaterThan(1);
    expect(worldA.terrain.heightAt(96 * 0.14, -96 * 0.1)).toBeLessThan(-1);

    worldA.terrain.configure({ hills: 0.4, heightScale: 1.5 });
    const changed = worldA.terrain.snapshot();
    expect(changed.hills).toBe(0.4);
    expect(changed.heightScale).toBe(1.5);
    expect(changed.loadedTiles).toBe(16);
    expect(worldA.terrain.heightAt(12, -9)).not.toBe(
      worldB.terrain.heightAt(12, -9),
    );
    expectNexusError(() => worldA.terrain.configure({ heightScale: 0 }), 'INVALID_OPTION', 'world.terrain.heightScale');

    worldA.dispose();
    worldB.dispose();
    sceneA.dispose();
    sceneB.dispose();
  });

  it('runs all supported tiers with different detail and load', () => {
    const totals: number[] = [];
    const grassCounts: number[] = [];
    const resident: number[] = [];
    for (const tier of SUPPORTED_WORLD_TIERS) {
      const scene = makeScene();
      const world = createWorld(scene, { tier, streaming: { enabled: false } });
      const snapshot = world.snapshot();
      expect(snapshot.tier).toBe(tier);
      expect(snapshot.sectors.total).toBe(16);
      expect(snapshot.sectors.loaded).toBe(16);
      expect(snapshot.terrain.segmentsPerSector).toBe(
        WORLD_TIER_SETTINGS[tier].terrainSegmentsPerSector,
      );
      expect(snapshot.terrain.totalTriangles).toBe(
        16 * WORLD_TIER_SETTINGS[tier].terrainSegmentsPerSector ** 2 * 2,
      );
      expect(snapshot.vegetation.drawCallsPerSector).toBe(2);
      expect(snapshot.vegetation.loadedGrass + snapshot.vegetation.loadedTrees).toBeGreaterThan(0);
      expect(snapshot.sectors.residentBytes).toBeGreaterThan(0);
      totals.push(snapshot.terrain.totalTriangles);
      grassCounts.push(snapshot.vegetation.loadedGrass);
      resident.push(snapshot.sectors.residentBytes);
      world.dispose();
      scene.dispose();
    }
    expect(totals[0]!).toBeLessThan(totals[1]!);
    expect(totals[1]!).toBeLessThan(totals[2]!);
    expect(grassCounts[0]!).toBeLessThan(grassCounts[1]!);
    expect(grassCounts[1]!).toBeLessThan(grassCounts[2]!);
    expect(resident[0]!).toBeLessThan(resident[1]!);
    expect(resident[1]!).toBeLessThan(resident[2]!);
  });

  it('sets environment lighting and sun lights from time of day', () => {
    const scene = makeScene();
    const before = scene.resourceCount;
    const world = createWorld(scene, { sky: { timeOfDay: 12 }, streaming: { enabled: false } });
    expect(scene.resourceCount).toBeGreaterThan(before);
    expect(scene.environment?.preset).toBe('neutral');
    expect(scene.lights.list().length).toBe(2);
    const noon = world.sky.snapshot();
    expect(noon.environmentPreset).toBe('neutral');
    expect(noon.sunIntensity).toBeGreaterThan(2);
    expect(noon.sunVisible).toBe(true);
    expect(noon.sunElevation).toBeGreaterThan(30);
    expect(scene.nativeScene.environment).not.toBeNull();
    expect(scene.nativeScene.environmentIntensity).toBeGreaterThan(0);

    world.sky.configure({ timeOfDay: 0, azimuth: 40 });
    const midnight = world.sky.snapshot();
    expect(midnight.environmentPreset).toBe('night');
    expect(scene.environment?.preset).toBe('night');
    expect(midnight.sunIntensity).toBeLessThan(0.7);
    expect(midnight.sunVisible).toBe(false);
    expect(midnight.azimuth).toBe(40);

    world.sky.configure({ timeOfDay: 18.5 });
    const sunset = world.sky.snapshot();
    expect(sunset.environmentPreset).toBe('sunset');
    expect(scene.environment?.preset).toBe('sunset');
    expect(sunset.horizonColor).not.toBe(noon.horizonColor);
    world.dispose();
    expect(scene.environment).toBeNull();
    expect(scene.nativeScene.environment).toBeNull();
    expect(scene.lights.list().length).toBe(0);
    scene.dispose();
  });

  it('animates water settings and clouds', () => {
    const scene = makeScene();
    const world = createWorld(scene, {
      sky: { cloudSpeed: 1 },
      water: { level: 0, waveSpeed: 1 },
      weather: { type: 'clear' },
    });
    const initial = world.water.snapshot();
    expect(initial.level).toBe(0);
    expect(initial.enabled).toBe(true);
    expect(initial.color).toBe('#2f6f9a');
    expect(initial.size).toBe(240);
    const skyBefore = world.sky.snapshot();
    world.advance(1, 0.25);
    const skyAfter = world.sky.snapshot();
    expect(skyAfter.cloudOffset).not.toBe(skyBefore.cloudOffset);
    expect(world.snapshot().elapsed).toBe(1);

    const loadsBeforeWater = world.snapshot().streaming.loads;
    world.water.configure({
      level: -0.5,
      color: '#123456',
      opacity: 0.5,
      waveScale: 1.2,
      waveSpeed: 2,
      enabled: false,
    });
    expect(world.snapshot().streaming.loads).toBeGreaterThan(loadsBeforeWater);
    const changed = world.water.snapshot();
    expect(changed.level).toBe(-0.5);
    expect(changed.color).toBe('#123456');
    expect(changed.opacity).toBe(0.5);
    expect(changed.waveScale).toBe(1.2);
    expect(changed.waveSpeed).toBe(2);
    expect(changed.enabled).toBe(false);
    expectNexusError(() => world.water.configure({ level: 99 }), 'INVALID_OPTION', 'world.water.level');
    world.dispose();
    scene.dispose();
  });
});

describe('weather transitions', () => {
  it('blends weather states without recreating sky resources', () => {
    const scene = makeScene();
    const world = createWorld(scene, {
      weather: { type: 'clear', transitionSeconds: 2 },
    });
    const initial = world.weather.snapshot();
    expect(initial.type).toBe('clear');
    expect(initial.transitioning).toBe(false);
    expect(initial.precipitationType).toBe('none');
    expect(initial.precipitationCount).toBe(0);

    const skyInitial = world.sky.snapshot();
    const lightsBefore = scene.lights.list().map((light) => light.id);
    const resourcesBefore = scene.resourceCount;
    const fogBefore = scene.nativeScene.fog as FogExp2 | null;
    expect(fogBefore).toBeInstanceOf(FogExp2);

    world.weather.configure({ type: 'storm', transitionSeconds: 1 });
    const started = world.weather.snapshot();
    expect(started.type).toBe('storm');
    expect(started.fromType).toBe('clear');
    expect(started.transitioning).toBe(true);
    expect(started.progress).toBe(0);

    world.advance(0.5, 0.1);
    const halfway = world.weather.snapshot();
    expect(halfway.transitioning).toBe(true);
    closeTo(halfway.progress, 0.5, 0.001);
    expect(halfway.precipitation).toBeGreaterThan(0.2);
    expect(halfway.precipitation).toBeLessThanOrEqual(0.5);
    expect(halfway.precipitationType).toBe('rain');
    expect(halfway.cloudCover).toBeGreaterThan(initial.cloudCover);
    expect(halfway.sunFactor).toBeLessThan(initial.sunFactor);

    world.advance(0.6, 0.1);
    const storm = world.weather.snapshot();
    expect(storm.transitioning).toBe(false);
    expect(storm.progress).toBe(1);
    expect(storm.type).toBe('storm');
    expect(storm.fromType).toBe('storm');
    expect(storm.precipitationType).toBe('rain');
    expect(storm.precipitation).toBe(1);
    expect(storm.precipitationCount).toBeGreaterThan(100);
    expect(storm.cloudCover).toBeGreaterThan(0.9);
    expect(storm.sunFactor).toBeLessThan(0.3);
    expect(storm.fogDensity).toBeGreaterThan(0.01);
    expect(world.sky.snapshot().cloudCover).toBeGreaterThan(0.9);
    expect(world.sky.snapshot().sunIntensity).toBeLessThan(skyInitial.sunIntensity * 0.5);
    const fogStorm = scene.nativeScene.fog as FogExp2;
    expect(fogStorm.density).toBeGreaterThan(0.01);

    // Weather changes must not recreate lights, world roots, or sky/weather attachments.
    expect(scene.lights.list().map((light) => light.id)).toEqual(lightsBefore);
    expect(scene.resourceCount).toBe(resourcesBefore);
    expect(scene.nativeScene.fog).toBe(fogStorm);

    world.weather.configure({ type: 'snow', transitionSeconds: 0.5 });
    world.advance(0.6, 0.1);
    const snow = world.weather.snapshot();
    expect(snow.type).toBe('snow');
    expect(snow.precipitationType).toBe('snow');
    expect(snow.precipitation).toBeGreaterThan(0.7);

    world.weather.configure({ type: 'fog', transitionSeconds: 0.25, intensity: 0.8 });
    world.advance(0.3, 0.05);
    const fog = world.weather.snapshot();
    expect(fog.type).toBe('fog');
    expect(fog.precipitationType).toBe('none');
    expect(fog.precipitationCount).toBe(0);
    expect(fog.fogDensity).toBeGreaterThan(storm.fogDensity * 0.5);

    world.weather.configure({ type: 'clear', transitionSeconds: 0 });
    const cleared = world.weather.snapshot();
    expect(cleared.type).toBe('clear');
    expect(cleared.transitioning).toBe(false);
    expect(cleared.progress).toBe(1);
    expect(cleared.precipitationType).toBe('none');
    expect(cleared.cloudCover).toBeLessThan(0.4);
    expect(scene.resourceCount).toBe(resourcesBefore);

    expectNexusError(() => world.weather.configure({ type: 'hail' as never }), 'INVALID_OPTION', 'world.weather.type');
    expectNexusError(() => world.weather.configure({ intensity: 5 }), 'INVALID_OPTION', 'world.weather.intensity');
    world.dispose();
    scene.dispose();
  });

  it('applies configured wind and intensity', () => {
    const scene = makeScene();
    const world = createWorld(scene, { weather: { type: 'clear', wind: 2.5 } });
    expect(world.weather.snapshot().wind).toBe(2.5);
    world.weather.configure({ type: 'cloudy', wind: 0.2, intensity: 0.5, transitionSeconds: 0 });
    const cloudy = world.weather.snapshot();
    expect(cloudy.type).toBe('cloudy');
    expect(cloudy.wind).toBe(0.2);
    expect(cloudy.intensity).toBe(0.5);
    expect(cloudy.cloudCover).toBeGreaterThan(0.3);
    expect(cloudy.cloudCover).toBeLessThan(0.6);
    expect(world.sky.snapshot().wind).toBe(0.2);
    world.dispose();
    scene.dispose();
  });
});

describe('sectors, streaming, and culling', () => {
  it('streams sectors around the camera and reduces residents and draw calls', () => {
    const scene = makeScene([24, 10, 28]);
    const stats = { stats: { ...baseStats } };
    const world = createWorld(
      scene,
      { streaming: { enabled: true, radius: 12 } },
      stats,
    );
    const streamed = world.snapshot();
    expect(streamed.sectors.total).toBe(16);
    expect(streamed.sectors.loaded).toBe(4);
    expect(streamed.streaming.loadedSectors).toBe(4);
    expect(streamed.terrain.loadedTiles).toBe(4);
    expect(streamed.culling.streamingHidden).toBe(12);
    expect(streamed.sectors.residentBytes).toBeGreaterThan(0);
    expect(streamed.streaming.residentBytes).toBe(streamed.sectors.residentBytes);
    expect(streamed.streaming.lastCameraPosition).toEqual([24, 10, 28]);
    for (const info of world.sectors.list()) {
      if (info.loaded) {
        expect(info.distance).toBeLessThanOrEqual(12);
        expect(info.culledBy).not.toBe('streaming');
      } else {
        expect(info.distance).toBeGreaterThan(12);
        expect(info.culledBy).toBe('streaming');
        expect(info.residentBytes).toBe(0);
      }
    }
    const streamedDrawCalls = streamed.sectors.drawCalls;
    const streamedResident = streamed.sectors.residentBytes;

    world.streaming.configure({ enabled: false });
    const full = world.snapshot();
    expect(full.sectors.loaded).toBe(16);
    expect(full.terrain.loadedTiles).toBe(16);
    expect(full.streaming.loadedSectors).toBe(16);
    expect(full.sectors.residentBytes).toBeGreaterThan(streamedResident);
    expect(full.sectors.drawCalls).toBeGreaterThan(streamedDrawCalls);
    expect(full.streaming.loads).toBeGreaterThan(4);
    expect(full.streaming.unloads).toBe(0);
    expect(world.sectors.list().every((sector) => sector.loaded)).toBe(true);

    world.streaming.configure({ enabled: true, radius: 40 });
    const wide = world.snapshot();
    expect(wide.sectors.loaded).toBeGreaterThan(4);
    expect(wide.sectors.loaded).toBeLessThan(16);
    expect(wide.sectors.residentBytes).toBeLessThan(full.sectors.residentBytes);
    expect(wide.sectors.drawCalls).toBeLessThan(full.sectors.drawCalls);
    expect(wide.streaming.unloads).toBeGreaterThan(0);

    // Move the camera to the opposite corner and confirm sectors swap.
    const camera = scene.cameras.list()[0]!;
    camera.setPosition(-30, 10, -32);
    camera.lookAt(0, 1, 0);
    world.streaming.update();
    const moved = world.snapshot();
    expect(moved.streaming.lastCameraPosition).toEqual([-30, 10, -32]);
    expect(moved.sectors.loaded).toBeGreaterThan(0);
    expect(moved.sectors.loaded).toBeLessThan(16);
    const loadedIds = world.sectors
      .list()
      .filter((sector) => sector.loaded)
      .map((sector) => sector.id);
    expect(loadedIds.some((id) => id === 'sector-0-0' || id === 'sector-0-1' || id === 'sector-1-0')).toBe(
      true,
    );
    expect(moved.streaming.unloads).toBeGreaterThan(wide.streaming.unloads);

    // Explicit streaming update position.
    world.streaming.configure({ radius: 20 });
    world.streaming.update([0, 10, 0]);
    expect(world.streaming.snapshot().lastCameraPosition).toEqual([0, 10, 0]);
    expect(world.streaming.snapshot().loadedSectors).toBe(4);

    // Measure merges stats with world counters.
    stats.stats = {
      ...baseStats,
      drawCalls: 42,
      triangles: 1234,
      memory: { ...baseStats.memory, geometries: 9, textures: 4, totalBytes: 654321 },
    };
    const measured = world.measure();
    expect(measured.drawCalls).toBe(42);
    expect(measured.geometries).toBe(9);
    expect(measured.totalBytes).toBe(654321);
    expect(measured.residentBytes).toBe(world.snapshot().sectors.residentBytes);
    expect(measured.loadedSectors).toBe(world.streaming.snapshot().loadedSectors);
    world.dispose();
    scene.dispose();
  });

  it('culls sectors with the frustum and registered occluders', () => {
    const scene = makeScene([0, 8, 40]);
    const camera = scene.cameras.list()[0]!;
    camera.lookAt(0, 2, -20);
    const world = createWorld(scene, {
      streaming: { enabled: false },
      culling: { frustum: true, occlusion: true },
    });
    const all = world.sectors.snapshot();
    expect(all.loaded).toBe(16);

    world.sectors.setCulling({ frustum: false, occlusion: false });
    const uncull = world.sectors.snapshot();
    expect(uncull.visible).toBe(16);
    expect(uncull.culling.frustumCulled).toBe(0);
    expect(uncull.drawCalls).toBeGreaterThanOrEqual(all.drawCalls);

    world.sectors.setCulling({ frustum: true, occlusion: true });
    const frustumCulled = world.sectors.snapshot();
    expect(frustumCulled.culling.frustum).toBe(true);
    expect(frustumCulled.visible).toBeGreaterThan(0);
    expect(frustumCulled.visible).toBeLessThan(16);
    expect(frustumCulled.culling.frustumCulled).toBeGreaterThan(0);
    expect(frustumCulled.drawCalls).toBeLessThan(uncull.drawCalls);
    expect(
      world.sectors.list().some((sector) => sector.culledBy === 'frustum' && !sector.visible),
    ).toBe(true);

    world.sectors.setCulling({ frustum: false, occlusion: true });
    const beforeOccluder = world.sectors.snapshot();
    expect(beforeOccluder.culling.occlusionCulled).toBe(0);
    const occluder = world.sectors.addOccluder({
      name: 'test wall',
      position: [0, 4, 10],
      size: [120, 60, 4],
    });
    expect(world.sectors.listOccluders().length).toBe(1);
    expect(world.sectors.snapshot().occluderCount).toBe(1);
    const occluded = world.sectors.snapshot();
    expect(occluded.culling.occlusionCulled).toBeGreaterThan(0);
    expect(occluded.visible).toBeLessThan(beforeOccluder.visible);
    expect(occluded.drawCalls).toBeLessThan(beforeOccluder.drawCalls);
    expect(
      world.sectors.list().some((sector) => sector.culledBy === 'occlusion' && !sector.visible),
    ).toBe(true);

    occluder.setEnabled(false);
    expect(world.sectors.snapshot().culling.occlusionCulled).toBe(0);
    expect(world.sectors.snapshot().visible).toBe(beforeOccluder.visible);
    occluder.setEnabled(true);
    expect(world.sectors.snapshot().culling.occlusionCulled).toBeGreaterThan(0);
    occluder.setPosition(0, 6, 10);
    occluder.setSize(120, 70, 4);
    expect(occluder.snapshot().size).toEqual([120, 70, 4]);
    expect(occluder.snapshot().position).toEqual([0, 6, 10]);
    occluder.dispose();
    expect(world.sectors.listOccluders().length).toBe(0);
    expect(world.sectors.snapshot().culling.occlusionCulled).toBe(0);
    expectNexusError(() => occluder.setEnabled(true), 'DISPOSED');
    world.dispose();
    scene.dispose();
  });

  it('rebuilds sectors when vegetation or terrain changes', () => {
    const scene = makeScene([24, 10, 28]);
    const world = createWorld(scene, { streaming: { enabled: true, radius: 12 } });
    const before = world.snapshot();
    expect(before.vegetation.loadedGrass).toBeGreaterThan(0);
    expect(before.vegetation.loadedTrees).toBeGreaterThanOrEqual(0);

    world.vegetation.configure({ density: 0.5 });
    const half = world.snapshot();
    expect(half.vegetation.density).toBe(0.5);
    expect(half.vegetation.grassPerSector).toBe(
      Math.round(WORLD_TIER_SETTINGS.medium.grassPerSector * 0.5),
    );
    expect(half.vegetation.loadedGrass).toBeLessThan(before.vegetation.loadedGrass);
    expect(half.sectors.loaded).toBe(before.sectors.loaded);
    expect(half.streaming.loads).toBeGreaterThan(before.streaming.loads);

    world.vegetation.configure({ density: 0 });
    const empty = world.snapshot();
    expect(empty.vegetation.loadedGrass).toBe(0);
    expect(empty.vegetation.drawCallsPerSector).toBe(0);

    world.vegetation.configure({ enabled: false });
    const off = world.snapshot();
    expect(off.vegetation.enabled).toBe(false);
    expect(off.vegetation.loadedGrass).toBe(0);
    expect(off.vegetation.loadedTrees).toBe(0);
    expect(off.vegetation.drawCallsPerSector).toBe(0);
    expect(off.sectors.drawCalls).toBeLessThan(half.sectors.drawCalls);

    world.vegetation.regenerate();
    expect(world.snapshot().sectors.loaded).toBe(before.sectors.loaded);

    world.terrain.configure({ hills: 1.6 });
    const terrainChanged = world.snapshot();
    expect(terrainChanged.terrain.hills).toBe(1.6);
    expect(terrainChanged.terrain.loadedTiles).toBe(terrainChanged.sectors.loaded);
    world.dispose();
    scene.dispose();
  });
});

describe('instancing and batching', () => {
  it('draws instanced groups as one draw call and supports updates', () => {
    const scene = makeScene();
    const world = createWorld(scene, { streaming: { enabled: false } });
    const resourcesBefore = scene.resourceCount;
    const transforms = Array.from({ length: 24 }, (_, index) => ({
      position: [((index % 6) - 2.5) * 1.5, 1 + Math.floor(index / 6), -10] as [number, number, number],
      rotation: [0, index * 15, 0] as [number, number, number],
      scale: 1 + (index % 3) * 0.2,
      color: index % 2 === 0 ? '#ff8844' : '#4488ff',
    }));
    const group = world.instancing.add({
      name: 'crystals',
      geometry: 'box',
      size: [0.5, 1.4, 0.5],
      transforms,
      castShadow: true,
    });
    expect(scene.resourceCount).toBe(resourcesBefore + 1);
    expect(group.count).toBe(24);
    expect(group.snapshot().drawCalls).toBe(1);
    expect(group.snapshot().triangles).toBe(24 * 12);
    const counts = world.instancing.snapshot();
    expect(counts.groups).toBe(1);
    expect(counts.instances).toBe(24);
    expect(counts.drawCalls).toBe(1);
    expect(world.snapshot().instancing.instances).toBe(24);

    group.setTransform(0, { position: [4, 5, -6], rotation: [0, 45, 0], scale: 2 });
    expectNexusError(() => group.setTransform(99, { position: [0, 0, 0] }), 'INVALID_OPTION', 'world.instancing.index');
    expectNexusError(
      () => group.setTransform(0, { position: [1, 2] as never }),
      'INVALID_OPTION',
    );

    group.setVisible(false);
    expect(world.instancing.snapshot().drawCalls).toBe(0);
    expect(group.visible).toBe(false);
    group.setVisible(true);
    expect(world.instancing.snapshot().drawCalls).toBe(1);

    group.dispose();
    expect(world.instancing.list().length).toBe(0);
    expect(scene.resourceCount).toBe(resourcesBefore);
    expectNexusError(() => group.setVisible(true), 'DISPOSED');
    group.dispose();
    world.dispose();
    scene.dispose();
  });

  it('merges many parts into one batch draw call', () => {
    const scene = makeScene();
    const world = createWorld(scene, { streaming: { enabled: false } });
    const resourcesBefore = scene.resourceCount;
    const parts = Array.from({ length: 16 }, (_, index) => ({
      geometry: (index % 4 === 0 ? 'sphere' : index % 4 === 1 ? 'cylinder' : index % 4 === 2 ? 'cone' : 'box') as
        | 'sphere'
        | 'cylinder'
        | 'cone'
        | 'box',
      size: [0.8, 1.2, 0.8] as [number, number, number],
      position: [((index % 4) - 1.5) * 2, 0.8, (Math.floor(index / 4) - 1.5) * 2] as [number, number, number],
      rotation: [0, index * 20, 0] as [number, number, number],
      color: index % 3 === 0 ? '#ddaa66' : undefined,
    }));
    const batch = world.batching.add({ name: 'ruins', parts });
    expect(scene.resourceCount).toBe(resourcesBefore + 1);
    expect(batch.partCount).toBe(16);
    expect(batch.drawCalls).toBe(1);
    expect(batch.triangles).toBeGreaterThan(16 * 12);
    expect(batch.snapshot().partCount).toBe(16);
    const counts = world.batching.snapshot();
    expect(counts.batches).toBe(1);
    expect(counts.parts).toBe(16);
    expect(counts.drawCalls).toBe(1);
    expect(counts.triangles).toBe(batch.triangles);

    batch.setVisible(false);
    expect(world.batching.snapshot().drawCalls).toBe(0);
    expect(batch.visible).toBe(false);
    batch.setVisible(true);

    batch.dispose();
    expect(world.batching.list().length).toBe(0);
    expect(scene.resourceCount).toBe(resourcesBefore);
    expectNexusError(() => batch.setVisible(true), 'DISPOSED');
    world.dispose();
    scene.dispose();
  });
});

describe('world disposal', () => {
  it('detaches every resource and refuses work after disposal', () => {
    const scene = makeScene();
    const world = createWorld(scene, { streaming: { enabled: false } });
    world.instancing.add({ transforms: [{ position: [0, 1, 0] }] });
    world.batching.add({ parts: [{ geometry: 'box', position: [0, 1, 0] }] });
    const occluder = world.sectors.addOccluder({ position: [0, 2, 5], size: [4, 4, 1] });
    expect(scene.resourceCount).toBeGreaterThan(0);
    expect(scene.lights.list().length).toBe(2);

    world.dispose();
    expect(world.disposed).toBe(true);
    // Only the camera added by the test remains in the scene.
    expect(scene.resourceCount).toBe(1);
    expect(scene.lights.list().length).toBe(0);
    expect(scene.environment).toBeNull();
    expect(scene.nativeScene.fog).toBeNull();
    expectNexusError(() => world.instancing.list(), 'DISPOSED');
    expectNexusError(() => world.batching.list(), 'DISPOSED');
    expectNexusError(() => world.sectors.listOccluders(), 'DISPOSED');
    expectNexusError(() => world.update(0), 'DISPOSED');
    expectNexusError(() => world.snapshot(), 'DISPOSED');
    expectNexusError(() => world.measure(), 'DISPOSED');
    expectNexusError(() => world.sky.configure({ timeOfDay: 4 }), 'DISPOSED');
    expectNexusError(() => world.weather.configure({ type: 'rain' }), 'DISPOSED');
    expectNexusError(() => occluder.setEnabled(false), 'DISPOSED');
    world.dispose();
    scene.dispose();
  });

  it('disposes the world when its scene is disposed', () => {
    const scene = makeScene();
    const before = scene.environment;
    expect(before).toBeNull();
    const world = createWorld(scene);
    scene.dispose();
    expect(scene.resourceCount).toBe(0);
    expect(world.disposed).toBe(true);
    expectNexusError(() => world.update(0), 'DISPOSED');
    expectNexusError(() => world.snapshot(), 'DISPOSED');
    world.dispose();
    expect(world.disposed).toBe(true);
  });

  it('removes worlds from the manager when their scene is disposed', () => {
    const scene = makeScene();
    const manager = new WorldManager({
      resolveScene: (value) => value as Scene,
      getStats: () => baseStats,
      isEngineDisposed: () => false,
    });
    const world = manager.create(scene, { streaming: { enabled: false } });
    expect(manager.list().length).toBe(1);
    expect(manager.snapshot().worlds).toBe(1);
    scene.dispose();
    expect(world.disposed).toBe(true);
    expect(manager.list().length).toBe(0);
    expect(manager.snapshot().worlds).toBe(0);
    expect(scene.resourceCount).toBe(0);
  });

  it('restores a pre-existing scene fog on dispose', () => {
    const scene = makeScene();
    const previousFog = new FogExp2('#123456', 0.02);
    scene.nativeScene.fog = previousFog;
    const world = createWorld(scene, { weather: { type: 'clear', transitionSeconds: 0 } });
    expect(scene.nativeScene.fog).not.toBe(previousFog);
    world.dispose();
    expect(scene.nativeScene.fog).toBe(previousFog);
    expect(previousFog.density).toBe(0.02);
    scene.dispose();
  });

  it('restores a previous scene environment preset on dispose', () => {
    const scene = makeScene();
    scene.setEnvironment({ preset: 'studio', intensity: 1.4, rotation: 15 });
    const world = createWorld(scene, { sky: { timeOfDay: 18.5 } });
    expect(scene.environment?.preset).toBe('sunset');
    world.dispose();
    expect(scene.environment?.preset).toBe('studio');
    expect(scene.environment?.intensity).toBe(1.4);
    expect(scene.environment?.rotation).toBe(15);
    scene.dispose();
  });
});
