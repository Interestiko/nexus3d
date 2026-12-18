import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PNG } from 'pngjs';
import type { NexusScene } from '../../src/index.js';

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function openLab(page: Page, requestedBackend: 'webgpu' | 'webgl2'): Promise<string[]> {
  const errors = trackErrors(page);
  await page.goto(
    requestedBackend === 'webgl2' ? '/phase6-fixture.html?backend=webgl2' : '/phase6-fixture.html',
  );
  await page.waitForFunction(
    () => window.__phase6Lab?.ready === true || window.__phase6LabError !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  const error = await page.evaluate(() => window.__phase6LabError ?? null);
  expect(error).toBeNull();
  const backend = await page.evaluate(() => window.__phase6Lab!.nexus.backend);
  test.skip(
    requestedBackend === 'webgpu' && backend !== 'webgpu',
    'WebGPU is not available in this browser.',
  );
  expect(backend).toBe(requestedBackend);
  return errors;
}

const CLIP = { x: 180, y: 90, width: 600, height: 420 };

async function capture(page: Page): Promise<PNG> {
  await page.waitForTimeout(140);
  return PNG.sync.read(await page.screenshot({ clip: CLIP }));
}

interface ImageStats {
  meanLuma: number;
  variance: number;
}

function imageStats(png: PNG): ImageStats {
  let sum = 0;
  let sumSquares = 0;
  const count = png.width * png.height;
  for (let i = 0; i < png.data.length; i += 4) {
    const r = png.data[i] ?? 0;
    const g = png.data[i + 1] ?? 0;
    const b = png.data[i + 2] ?? 0;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sum += luma;
    sumSquares += luma * luma;
  }
  const meanLuma = sum / count;
  return { meanLuma, variance: sumSquares / count - meanLuma * meanLuma };
}

interface ImageDifference {
  changedFraction: number;
  meanDifference: number;
  maxChannelDifference: number;
}

function imageDifference(a: PNG, b: PNG, threshold = 8): ImageDifference {
  if (a.width !== b.width || a.height !== b.height || a.data.length !== b.data.length) {
    throw new Error('Cannot compare images with different sizes.');
  }
  let changed = 0;
  let sumDifference = 0;
  let maxChannelDifference = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const dr = Math.abs((a.data[i] ?? 0) - (b.data[i] ?? 0));
    const dg = Math.abs((a.data[i + 1] ?? 0) - (b.data[i + 1] ?? 0));
    const db = Math.abs((a.data[i + 2] ?? 0) - (b.data[i + 2] ?? 0));
    const maximum = Math.max(dr, dg, db);
    if (maximum > threshold) changed += 1;
    sumDifference += dr + dg + db;
    if (maximum > maxChannelDifference) maxChannelDifference = maximum;
  }
  const pixels = a.data.length / 4;
  return {
    changedFraction: changed / pixels,
    meanDifference: sumDifference / pixels / 3,
    maxChannelDifference,
  };
}

for (const backend of ['webgpu', 'webgl2'] as const) {
  test.describe(`Phase 6 worlds (${backend})`, () => {
    test('renders an outdoor world with sky, terrain, vegetation, and water', async ({ page }) => {
      const errors = await openLab(page, backend);
      const snapshot = await page.evaluate(() => window.__phase6Lab!.setup());
      expect(snapshot.tier).toBe('medium');
      expect(snapshot.sectors.total).toBe(16);
      expect(snapshot.sectors.loaded).toBeGreaterThan(0);
      expect(snapshot.terrain.loadedTiles).toBe(snapshot.sectors.loaded);
      expect(snapshot.vegetation.loadedGrass).toBeGreaterThan(0);
      expect(snapshot.sky.sunIntensity).toBeGreaterThan(1);
      expect(snapshot.sky.sunVisible).toBe(true);
      expect(snapshot.water.enabled).toBe(true);

      const measurement = await page.evaluate(() => window.__phase6Lab!.render(0));
      expect(measurement.drawCalls).toBeGreaterThan(4);
      expect(measurement.triangles).toBeGreaterThan(500);
      expect(measurement.loadedSectors).toBe(snapshot.sectors.loaded);
      const stats = imageStats(await capture(page));
      expect(stats.meanLuma).toBeGreaterThan(18);
      expect(stats.variance).toBeGreaterThan(50);
      expect(errors).toEqual([]);
    });

    test('runs every supported tier with increasing detail', async ({ page }) => {
      const errors = await openLab(page, backend);
      const tiers = ['low', 'medium', 'high'] as const;
      const results: {
        tier: string;
        triangles: number;
        residentBytes: number;
        grass: number;
        segments: number;
        luma: number;
        variance: number;
      }[] = [];
      for (const tier of tiers) {
        const snapshot = await page.evaluate(
          (tierName) =>
            window.__phase6Lab!.setup({
              tier: tierName,
              weather: { type: 'clear', transitionSeconds: 0 },
              streaming: { enabled: false },
            }),
          tier,
        );
        expect(snapshot.tier).toBe(tier);
        expect(snapshot.sectors.loaded).toBe(16);
        expect(snapshot.terrain.loadedTiles).toBe(16);
        const measurement = await page.evaluate(() => window.__phase6Lab!.render(0));
        expect(measurement.drawCalls).toBeGreaterThan(4);
        expect(measurement.triangles).toBeGreaterThan(500);
        const stats = imageStats(await capture(page));
        expect(stats.meanLuma).toBeGreaterThan(18);
        expect(stats.variance).toBeGreaterThan(60);
        results.push({
          tier,
          triangles: measurement.triangles,
          residentBytes: measurement.residentBytes,
          grass: snapshot.vegetation.loadedGrass,
          segments: snapshot.terrain.segmentsPerSector,
          luma: stats.meanLuma,
          variance: stats.variance,
        });
      }
      expect(results).toHaveLength(3);
      expect(results[0]!.segments).toBeLessThan(results[1]!.segments);
      expect(results[1]!.segments).toBeLessThan(results[2]!.segments);
      expect(results[0]!.grass).toBeLessThan(results[1]!.grass);
      expect(results[1]!.grass).toBeLessThan(results[2]!.grass);
      expect(results[0]!.triangles).toBeLessThan(results[1]!.triangles);
      expect(results[1]!.triangles).toBeLessThan(results[2]!.triangles);
      expect(results[0]!.residentBytes).toBeLessThan(results[1]!.residentBytes);
      expect(results[1]!.residentBytes).toBeLessThan(results[2]!.residentBytes);
      expect(errors).toEqual([]);
    });

    test('weather transitions work without restarting the world', async ({ page }) => {
      const errors = await openLab(page, backend);
      await page.evaluate(() => window.__phase6Lab!.setup({ weather: { type: 'clear' } }));
      await page.evaluate(() => window.__phase6Lab!.render(0));
      const summaryBefore = await page.evaluate(() => window.__phase6Lab!.sceneSummary());
      const worldId = await page.evaluate(() => window.__phase6Lab!.world!.id);
      const clearImage = await capture(page);
      const clearState = await page.evaluate(() => window.__phase6Lab!.world!.weather.snapshot());
      expect(clearState.type).toBe('clear');
      expect(clearState.transitioning).toBe(false);
      expect(clearState.precipitationType).toBe('none');

      await page.evaluate(() => {
        window.__phase6Lab!.world!.weather.configure({ type: 'storm', transitionSeconds: 0.6, intensity: 1 });
      });
      await page.evaluate(() => window.__phase6Lab!.render(0.3));
      const midState = await page.evaluate(() => window.__phase6Lab!.world!.weather.snapshot());
      const midImage = await capture(page);
      expect(midState.transitioning).toBe(true);
      expect(midState.type).toBe('storm');
      expect(midState.fromType).toBe('clear');
      expect(midState.progress).toBeGreaterThan(0.4);
      expect(midState.progress).toBeLessThan(0.6);

      await page.evaluate(() => window.__phase6Lab!.render(0.35));
      const stormState = await page.evaluate(() => window.__phase6Lab!.world!.weather.snapshot());
      const stormImage = await capture(page);
      expect(stormState.transitioning).toBe(false);
      expect(stormState.progress).toBe(1);
      expect(stormState.precipitationType).toBe('rain');
      expect(stormState.precipitationCount).toBeGreaterThan(100);
      expect(stormState.sunFactor).toBeLessThan(0.3);
      expect(stormState.fogDensity).toBeGreaterThan(0.01);
      const stormSky = await page.evaluate(() => window.__phase6Lab!.world!.sky.snapshot());
      expect(stormSky.cloudCover).toBeGreaterThan(0.9);
      expect(stormSky.sunIntensity).toBeLessThan(clearState.sunFactor * 6);

      const clearToStorm = imageDifference(clearImage, stormImage);
      const clearToMid = imageDifference(clearImage, midImage);
      expect(clearToStorm.changedFraction).toBeGreaterThan(0.3);
      expect(clearToMid.changedFraction).toBeGreaterThan(0.08);

      await page.evaluate(() => {
        window.__phase6Lab!.world!.weather.configure({ type: 'snow', transitionSeconds: 0.2 });
      });
      await page.evaluate(() => window.__phase6Lab!.render(0.25));
      const snowState = await page.evaluate(() => window.__phase6Lab!.world!.weather.snapshot());
      const snowImage = await capture(page);
      expect(snowState.type).toBe('snow');
      expect(snowState.transitioning).toBe(false);
      expect(snowState.precipitationType).toBe('snow');
      expect(imageDifference(stormImage, snowImage).changedFraction).toBeGreaterThan(0.05);

      await page.evaluate(() => {
        window.__phase6Lab!.world!.weather.configure({ type: 'fog', transitionSeconds: 0 });
      });
      await page.evaluate(() => window.__phase6Lab!.render(0));
      const fogState = await page.evaluate(() => window.__phase6Lab!.world!.weather.snapshot());
      const fogImage = await capture(page);
      expect(fogState.type).toBe('fog');
      expect(fogState.precipitationType).toBe('none');
      expect(fogState.fogDensity).toBeGreaterThan(0.018);
      expect(imageDifference(snowImage, fogImage).changedFraction).toBeGreaterThan(0.05);

      await page.evaluate(() => {
        window.__phase6Lab!.world!.weather.configure({ type: 'clear', transitionSeconds: 0 });
      });
      await page.evaluate(() => window.__phase6Lab!.render(0));
      const clearedState = await page.evaluate(() => window.__phase6Lab!.world!.weather.snapshot());
      const clearedImage = await capture(page);
      expect(clearedState.type).toBe('clear');
      expect(clearedState.transitioning).toBe(false);
      expect(clearedState.precipitationType).toBe('none');
      expect(clearedState.precipitationCount).toBe(0);
      expect(clearedState.cloudCover).toBeLessThan(0.4);
      expect(imageDifference(clearImage, clearedImage).changedFraction).toBeLessThan(0.15);

      const summaryAfter = await page.evaluate(() => window.__phase6Lab!.sceneSummary());
      const worldIdAfter = await page.evaluate(() => window.__phase6Lab!.world!.id);
      expect(worldIdAfter).toBe(worldId);
      expect(summaryAfter.lights).toBe(summaryBefore.lights);
      expect(summaryAfter.lightIds).toEqual(summaryBefore.lightIds);
      expect(summaryAfter.environmentPreset).toBe('neutral');
      expect(errors).toEqual([]);
    });

    test('sky lighting and time of day change without rebuilding resources', async ({ page }) => {
      const errors = await openLab(page, backend);
      await page.evaluate(() => window.__phase6Lab!.setup({ weather: { type: 'clear' } }));
      await page.evaluate(() => window.__phase6Lab!.render(0));
      const summary = await page.evaluate(() => window.__phase6Lab!.sceneSummary());
      const dayImage = await capture(page);
      const day = await page.evaluate(() => window.__phase6Lab!.world!.sky.snapshot());
      expect(day.environmentPreset).toBe('neutral');
      expect(day.sunVisible).toBe(true);

      await page.evaluate(() => window.__phase6Lab!.world!.sky.configure({ timeOfDay: 0 }));
      await page.evaluate(() => window.__phase6Lab!.render(0));
      const nightImage = await capture(page);
      const night = await page.evaluate(() => window.__phase6Lab!.world!.sky.snapshot());
      expect(night.environmentPreset).toBe('night');
      expect(night.sunVisible).toBe(false);
      expect(night.sunIntensity).toBeLessThan(day.sunIntensity * 0.3);
      const dayStats = imageStats(dayImage);
      const nightStats = imageStats(nightImage);
      expect(nightStats.meanLuma).toBeLessThan(dayStats.meanLuma * 0.65);
      expect(nightStats.variance).toBeGreaterThan(10);

      await page.evaluate(() => window.__phase6Lab!.world!.sky.configure({ timeOfDay: 18.2 }));
      await page.evaluate(() => window.__phase6Lab!.render(0));
      const sunsetImage = await capture(page);
      const sunset = await page.evaluate(() => window.__phase6Lab!.world!.sky.snapshot());
      expect(sunset.environmentPreset).toBe('sunset');
      expect(imageDifference(dayImage, sunsetImage).changedFraction).toBeGreaterThan(0.25);
      expect(imageStats(sunsetImage).variance).toBeGreaterThan(50);

      await page.evaluate(() => window.__phase6Lab!.world!.sky.configure({ timeOfDay: 12 }));
      await page.evaluate(() => window.__phase6Lab!.render(0));
      const noon = await page.evaluate(() => window.__phase6Lab!.world!.sky.snapshot());
      expect(noon.environmentPreset).toBe('neutral');
      expect(noon.sunElevation).toBeGreaterThan(sunset.sunElevation);
      const summaryAfter = await page.evaluate(() => window.__phase6Lab!.sceneSummary());
      expect(summaryAfter.lights).toBe(summary.lights);
      expect(summaryAfter.lightIds).toEqual(summary.lightIds);
      expect(summaryAfter.resources).toBe(summary.resources);
      expect(errors).toEqual([]);
    });

    test('vegetation, water, and terrain changes update the rendered world', async ({ page }) => {
      const errors = await openLab(page, backend);
      const initial = await page.evaluate(() =>
        window.__phase6Lab!.setup({
          weather: { type: 'clear', transitionSeconds: 0 },
          streaming: { enabled: true, radius: 16 },
        }),
      );
      await page.evaluate(() => window.__phase6Lab!.render(0));
      const baseImage = await capture(page);
      expect(initial.vegetation.loadedGrass).toBeGreaterThan(0);
      expect(initial.water.enabled).toBe(true);

      await page.evaluate(() => window.__phase6Lab!.world!.vegetation.configure({ enabled: false }));
      await page.evaluate(() => window.__phase6Lab!.render(0));
      const noVeg = await page.evaluate(() => window.__phase6Lab!.world!.snapshot());
      const noVegImage = await capture(page);
      expect(noVeg.vegetation.enabled).toBe(false);
      expect(noVeg.vegetation.loadedGrass).toBe(0);
      expect(noVeg.vegetation.loadedTrees).toBe(0);
      expect(noVeg.sectors.loaded).toBe(initial.sectors.loaded);
      const vegDiff = imageDifference(baseImage, noVegImage);
      expect(vegDiff.changedFraction).toBeGreaterThan(0.004);
      expect(vegDiff.meanDifference).toBeGreaterThan(0.1);

      await page.evaluate(() => window.__phase6Lab!.world!.vegetation.configure({ enabled: true }));
      await page.evaluate(() => window.__phase6Lab!.render(0));

      await page.evaluate(() => window.__phase6Lab!.world!.water.configure({ enabled: false }));
      await page.evaluate(() => window.__phase6Lab!.render(0));
      const dryImage = await capture(page);
      expect(
        await page.evaluate(() => window.__phase6Lab!.world!.water.snapshot().enabled),
      ).toBe(false);
      expect(imageDifference(baseImage, dryImage).changedFraction).toBeGreaterThan(0.02);

      await page.evaluate(() =>
        window.__phase6Lab!.world!.water.configure({
          enabled: true,
          level: 0.6,
          color: '#1b5f88',
          opacity: 0.9,
        }),
      );
      await page.evaluate(() => window.__phase6Lab!.render(0));
      const water = await page.evaluate(() => window.__phase6Lab!.world!.water.snapshot());
      expect(water.level).toBe(0.6);
      expect(water.color).toBe('#1b5f88');
      expect(imageDifference(dryImage, await capture(page)).changedFraction).toBeGreaterThan(0.02);

      const beforeTerrain = await page.evaluate(() => window.__phase6Lab!.world!.snapshot());
      await page.evaluate(() => window.__phase6Lab!.world!.terrain.configure({ hills: 1.7 }));
      await page.evaluate(() => window.__phase6Lab!.render(0));
      const afterTerrain = await page.evaluate(() => window.__phase6Lab!.world!.snapshot());
      expect(afterTerrain.terrain.hills).toBe(1.7);
      expect(afterTerrain.terrain.loadedTiles).toBe(afterTerrain.sectors.loaded);
      expect(afterTerrain.sectors.loaded).toBe(beforeTerrain.sectors.loaded);
      expect(afterTerrain.terrain.minHeight).not.toBe(beforeTerrain.terrain.minHeight);
      expect(errors).toEqual([]);
    });

    test('streaming reduces draw calls and memory', async ({ page }) => {
      const errors = await openLab(page, backend);
      await page.evaluate(() =>
        window.__phase6Lab!.setup({
          streaming: { enabled: true, radius: 12 },
          weather: { type: 'clear', transitionSeconds: 0 },
        }),
      );
      const streamed = await page.evaluate(() => window.__phase6Lab!.renderStable());
      const streamedSnapshot = await page.evaluate(() => window.__phase6Lab!.world!.snapshot());
      expect(streamed.loadedSectors).toBe(4);
      expect(streamed.loadedSectors).toBeLessThan(streamed.totalSectors);
      expect(streamed.visibleSectors).toBeLessThanOrEqual(streamed.loadedSectors);

      await page.evaluate(() => window.__phase6Lab!.world!.streaming.configure({ enabled: false }));
      const full = await page.evaluate(() => window.__phase6Lab!.renderStable());
      const fullSnapshot = await page.evaluate(() => window.__phase6Lab!.world!.snapshot());
      expect(full.loadedSectors).toBe(16);
      expect(streamed.loadedSectors).toBeLessThan(full.loadedSectors);
      expect(streamed.drawCalls).toBeLessThan(full.drawCalls);
      expect(streamed.triangles).toBeLessThan(full.triangles);
      expect(streamed.geometries).toBeLessThan(full.geometries);
      expect(streamed.residentBytes).toBeLessThan(full.residentBytes);
      expect(streamed.totalBytes).toBeLessThan(full.totalBytes);
      expect(streamed.residentBytes).toBeLessThanOrEqual(streamedSnapshot.sectors.residentBytes);
      expect(fullSnapshot.sectors.residentBytes).toBeGreaterThan(streamedSnapshot.sectors.residentBytes);
      expect(fullSnapshot.terrain.loadedTiles).toBe(16);
      expect(streamedSnapshot.terrain.loadedTiles).toBe(4);

      await page.evaluate(() =>
        window.__phase6Lab!.world!.streaming.configure({ enabled: true, radius: 12 }),
      );
      const restored = await page.evaluate(() => window.__phase6Lab!.renderStable());
      expect(restored.loadedSectors).toBe(streamed.loadedSectors);
      expect(restored.drawCalls).toBe(streamed.drawCalls);
      expect(restored.geometries).toBeLessThanOrEqual(streamed.geometries + 1);
      expect(errors).toEqual([]);
    });

    test('frustum and occlusion culling reduce draw calls', async ({ page }) => {
      const errors = await openLab(page, backend);
      await page.evaluate(() =>
        window.__phase6Lab!.setup({
          cameraPosition: [0, 8, 40],
          cameraLookAt: [0, 2, -20],
          streaming: { enabled: false },
          culling: { frustum: false, occlusion: false },
          weather: { type: 'clear', transitionSeconds: 0 },
        }),
      );
      const unculled = await page.evaluate(() => window.__phase6Lab!.renderStable());
      expect(unculled.loadedSectors).toBe(16);
      expect(unculled.visibleSectors).toBe(16);

      await page.evaluate(() =>
        window.__phase6Lab!.world!.sectors.setCulling({ frustum: true, occlusion: true }),
      );
      const frustum = await page.evaluate(() => window.__phase6Lab!.renderStable());
      expect(frustum.frustumCulled).toBeGreaterThan(0);
      expect(frustum.visibleSectors).toBeLessThan(unculled.visibleSectors);
      expect(frustum.drawCalls).toBeLessThan(unculled.drawCalls);
      expect(frustum.triangles).toBeLessThan(unculled.triangles);

      await page.evaluate(() =>
        window.__phase6Lab!.world!.sectors.setCulling({ frustum: false, occlusion: true }),
      );
      const occlusionOff = await page.evaluate(() => window.__phase6Lab!.renderStable());
      expect(occlusionOff.visibleSectors).toBe(16);
      expect(occlusionOff.occlusionCulled).toBe(0);

      const occluderState = await page.evaluate(() => {
        const lab = window.__phase6Lab!;
        const occluder = lab.world!.sectors.addOccluder({
          name: 'measurement wall',
          position: [0, 4, 10],
          size: [120, 60, 4],
        });
        const measurement = lab.renderStable();
        const snapshot = lab.world!.sectors.snapshot();
        return { occluder: occluder.snapshot(), snapshot, measurement };
      });
      const occluded = occluderState.measurement;
      expect(occluderState.snapshot.occluderCount).toBe(1);
      expect(occluderState.snapshot.culling.occlusionCulled).toBeGreaterThan(0);
      expect(occluded.occlusionCulled).toBeGreaterThan(0);
      expect(occluded.visibleSectors).toBeLessThan(occlusionOff.visibleSectors);
      expect(occluded.drawCalls).toBeLessThan(occlusionOff.drawCalls);
      expect(occluded.triangles).toBeLessThan(occlusionOff.triangles);

      const occlusionRemoved = await page.evaluate(() => {
        const lab = window.__phase6Lab!;
        lab.world!.sectors.listOccluders()[0]!.dispose();
        return lab.renderStable();
      });
      expect(occlusionRemoved.occlusionCulled).toBe(0);
      expect(occlusionRemoved.visibleSectors).toBe(16);
      expect(occlusionRemoved.drawCalls).toBe(occlusionOff.drawCalls);
      expect(errors).toEqual([]);
    });

    test('instancing and batching draw many objects in one draw call', async ({ page }) => {
      const errors = await openLab(page, backend);
      await page.evaluate(() =>
        window.__phase6Lab!.setup({
          weather: { type: 'clear', transitionSeconds: 0 },
        }),
      );
      const base = await page.evaluate(() => window.__phase6Lab!.renderStable());
      const baseImage = await capture(page);

      await page.evaluate(() => window.__phase6Lab!.addSeparateBoxes(12));
      const boxes = await page.evaluate(() => window.__phase6Lab!.renderStable());
      expect(boxes.drawCalls).toBeGreaterThanOrEqual(base.drawCalls + 12);
      await page.evaluate(() => window.__phase6Lab!.clearSeparateBoxes());
      const cleared = await page.evaluate(() => window.__phase6Lab!.renderStable());
      expect(cleared.drawCalls).toBe(base.drawCalls);

      const transforms = Array.from({ length: 12 }, (_, index) => ({
        position: [-3 + (index % 6) * 1.15, 3.2 + Math.floor(index / 6) * 1.5, 4] as [
          number,
          number,
          number,
        ],
        rotation: [0, index * 18, 0] as [number, number, number],
        scale: 1,
      }));
      const groupState = await page.evaluate((instanceTransforms) => {
        const lab = window.__phase6Lab!;
        const group = lab.world!.instancing.add({
          name: 'measurement instances',
          geometry: 'box',
          size: [1, 1.4, 1],
          color: '#ff7744',
          transforms: instanceTransforms,
          castShadow: true,
        });
        const measurement = lab.renderStable();
        return {
          snapshot: group.snapshot(),
          instancing: lab.world!.instancing.snapshot(),
          measurement,
        };
      }, transforms);
      expect(groupState.snapshot.count).toBe(12);
      expect(groupState.snapshot.drawCalls).toBe(1);
      expect(groupState.instancing.groups).toBe(1);
      expect(groupState.instancing.instances).toBe(12);
      expect(groupState.measurement.drawCalls).toBe(base.drawCalls + 1);
      const instancedImage = await capture(page);
      expect(imageDifference(baseImage, instancedImage).changedFraction).toBeGreaterThan(0.002);

      await page.evaluate(() => {
        const lab = window.__phase6Lab!;
        lab.world!.instancing.list()[0]!.dispose();
      });
      const afterInstances = await page.evaluate(() => window.__phase6Lab!.renderStable());
      expect(afterInstances.drawCalls).toBe(base.drawCalls);

      const parts = transforms.map((transform) => ({
        geometry: 'box' as const,
        size: [1, 1.4, 1] as [number, number, number],
        position: transform.position,
        rotation: transform.rotation,
      }));
      const batchState = await page.evaluate((batchParts) => {
        const lab = window.__phase6Lab!;
        const batch = lab.world!.batching.add({
          name: 'measurement batch',
          parts: batchParts,
          color: '#44aaff',
          castShadow: true,
        });
        const measurement = lab.renderStable();
        return {
          snapshot: batch.snapshot(),
          batching: lab.world!.batching.snapshot(),
          measurement,
        };
      }, parts);
      expect(batchState.snapshot.partCount).toBe(12);
      expect(batchState.snapshot.drawCalls).toBe(1);
      expect(batchState.batching.batches).toBe(1);
      expect(batchState.batching.parts).toBe(12);
      expect(batchState.measurement.drawCalls).toBe(base.drawCalls + 1);
      const batchImage = await capture(page);
      expect(imageDifference(instancedImage, batchImage).changedFraction).toBeGreaterThan(0.002);

      await page.evaluate(() => {
        const lab = window.__phase6Lab!;
        lab.world!.batching.list()[0]!.dispose();
      });
      const afterBatch = await page.evaluate(() => window.__phase6Lab!.renderStable());
      expect(afterBatch.drawCalls).toBe(base.drawCalls);
      expect(errors).toEqual([]);
    });

    test('world disposal restores a custom texture environment', async ({ page }) => {
      const errors = await openLab(page, backend);
      await page.evaluate(() =>
        window.__phase6Lab!.setup({
          streaming: { enabled: false },
          weather: { type: 'clear', transitionSeconds: 0 },
        }),
      );
      const result = await page.evaluate(() => {
        const lab = window.__phase6Lab!;
        lab.disposeWorld();
        const texture = lab.nexus.textures.create({ type: 'gradient', width: 16, height: 16 });
        lab.scene.setEnvironment({ texture, intensity: 0.8, rotation: 30 });
        const before = lab.scene.environment;
        const world = lab.nexus.worlds.create(lab.scene, {
          streaming: { enabled: false },
          weather: { type: 'clear', transitionSeconds: 0 },
        });
        const during = lab.scene.environment;
        world.dispose();
        const after = lab.scene.environment;
        const textureId = texture.id;
        texture.dispose();
        return { before, during, after, textureId };
      });
      expect(result.before).toMatchObject({
        textureId: result.textureId,
        intensity: 0.8,
        rotation: 30,
      });
      expect(result.during?.textureId).toBeNull();
      expect(result.during?.preset).toBe('neutral');
      expect(result.after).toMatchObject({
        textureId: result.textureId,
        intensity: 0.8,
        rotation: 30,
      });
      expect(errors).toEqual([]);
    });

    test('world manager validates scenes and disposes world resources', async ({ page }) => {
      const errors = await openLab(page, backend);
      await page.evaluate(() =>
        window.__phase6Lab!.setup({
          streaming: { enabled: false },
          weather: { type: 'clear', transitionSeconds: 0 },
        }),
      );
      const before = await page.evaluate(() => window.__phase6Lab!.sceneSummary());
      expect(before.lights).toBe(2);
      expect(before.environmentPreset).toBe('neutral');
      expect(before.resources).toBeGreaterThan(20);

      const errorsReported = await page.evaluate(() => {
        const lab = window.__phase6Lab!;
        const engine = lab.nexus;
        const codes: string[] = [];
        try {
          engine.worlds.create(lab.scene, { tier: 'ultra' as never });
        } catch (error) {
          codes.push((error as { code?: string }).code ?? 'unknown');
        }
        const tempScene = engine.scenes.create({ name: 'Disposed temp scene' });
        tempScene.dispose();
        try {
          engine.worlds.create(tempScene);
        } catch (error) {
          codes.push((error as { code?: string }).code ?? 'unknown');
        }
        try {
          engine.worlds.create({ id: 'foreign-scene' } as unknown as NexusScene);
        } catch (error) {
          codes.push((error as { code?: string }).code ?? 'unknown');
        }
        const worlds = engine.worlds.list();
        return {
          codes,
          worlds: worlds.length,
          supportedTiers: engine.worlds.supportedTiers,
          managerWorlds: engine.worlds.snapshot().worlds,
        };
      });
      expect(errorsReported.codes).toEqual(['INVALID_OPTION', 'SCENE_DISPOSED', 'UNKNOWN_SCENE']);
      expect(errorsReported.worlds).toBe(1);
      expect(errorsReported.managerWorlds).toBe(1);
      expect(errorsReported.supportedTiers).toEqual(['low', 'medium', 'high']);

      const afterDispose = await page.evaluate(() => {
        const lab = window.__phase6Lab!;
        lab.disposeWorld();
        const summary = lab.sceneSummary();
        const worlds = lab.nexus.worlds.list().length;
        lab.setup({ streaming: { enabled: false }, weather: { type: 'clear', transitionSeconds: 0 } });
        const rendered = lab.render(0);
        return { summary, worlds, rendered, newWorlds: lab.nexus.worlds.list().length };
      });
      expect(afterDispose.summary.lights).toBe(0);
      expect(afterDispose.summary.environmentPreset).toBeNull();
      expect(afterDispose.summary.resources).toBeLessThan(before.resources);
      expect(afterDispose.worlds).toBe(0);
      expect(afterDispose.newWorlds).toBe(1);
      expect(afterDispose.rendered.drawCalls).toBeGreaterThan(4);
      expect(errors).toEqual([]);
    });
  });
}
