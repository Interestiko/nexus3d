import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function openFixture(page: Page): Promise<string[]> {
  const errors = trackErrors(page);
  await page.goto('/phase9-fixture.html');
  await page.waitForFunction(
    () => window.__phase9Lab?.ready === true || window.__phase9LabError !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  const error = await page.evaluate(() => window.__phase9LabError ?? null);
  expect(error).toBeNull();
  return errors;
}

test('Phase 9 benchmark on named hardware', async ({ page, context }) => {
  test.setTimeout(120_000);
  const errors = await openFixture(page);

  const results = await page.evaluate(async () => {
    const lab = window.__phase9Lab!;
    const info = {
      userAgent: navigator.userAgent,
      cores: navigator.hardwareConcurrency,
      devicePixelRatio: window.devicePixelRatio,
      width: window.innerWidth,
      height: window.innerHeight,
      backend: lab.nexus.backend,
    };

    lab.render(0);
    lab.resetStats();
    lab.addLodGroup();
    lab.setCamera([0, 1, 5], [0, 1, 0]);
    const lodNearState = lab.render(0);
    const lodNear = {
      level: lab.lodState()!.activeLevel,
      drawCalls: lodNearState.budget.actual.drawCalls,
      triangles: lodNearState.budget.actual.triangles,
    };
    lab.setCamera([0, 1, 25], [0, 1, 0]);
    const lodFarState = lab.render(0);
    const lodFar = {
      level: lab.lodState()!.activeLevel,
      drawCalls: lodFarState.budget.actual.drawCalls,
      triangles: lodFarState.budget.actual.triangles,
    };

    lab.setCamera([0, 4, 14], [0, 1, 0]);
    lab.ensureWorld();
    lab.render(0);
    lab.resetStats();
    lab.addSeparateBoxes(300);
    const separateTiming = lab.measureRenderCalls(20, 0);
    const separateState = lab.render(0);
    const separate = {
      drawCalls: separateState.budget.actual.drawCalls,
      triangles: separateState.budget.actual.triangles,
      cpuMs: separateTiming,
    };
    lab.clearSeparateBoxes();

    lab.resetStats();
    lab.addBatch(300);
    const batchTiming = lab.measureRenderCalls(20, 0);
    const batchState = lab.render(0);
    const batch = {
      drawCalls: batchState.budget.actual.drawCalls,
      triangles: batchState.budget.actual.triangles,
      cpuMs: batchTiming,
    };
    lab.clearBatch();

    lab.addBatchLod();
    lab.setCamera([0, 1, 5], [0, 1, 0]);
    lab.render(0);
    const batchLodNear = lab.batchLodState()!;
    lab.setCamera([0, 1, 45], [0, 1, 0]);
    lab.render(0);
    const batchLodFar = lab.batchLodState()!;
    const batchLod = {
      near: {
        level: batchLodNear.activeLevel,
        drawCalls: batchLodNear.drawCalls,
        triangles: batchLodNear.triangles,
      },
      far: {
        level: batchLodFar.activeLevel,
        drawCalls: batchLodFar.drawCalls,
        triangles: batchLodFar.triangles,
      },
    };

    lab.setCamera([0, 4, 14], [0, 1, 0]);
    lab.addSeparateBoxes(300);
    lab.setPipelineEffects(true);
    lab.configure({
      budget: { frameMs: 0 },
      adaptive: { enabled: false },
      dynamicResolution: { enabled: false },
    });
    lab.render(0.005);
    const fullResTiming = await lab.measureRafFrames(30);
    const fullRes = lab.snapshot();
    lab.resetStats();
    lab.configure({
      budget: { frameMs: 0 },
      adaptive: { enabled: false },
      dynamicResolution: {
        enabled: true,
        targetFrameMs: 16,
        minScale: 0.5,
        maxScale: 1,
        step: 0.1,
        hysteresis: 0.1,
        downshiftFrames: 2,
        upshiftFrames: 3600,
        cooldownFrames: 0,
      },
    });
    for (let index = 0; index < 30; index += 1) lab.render(0.05);
    const lowRes = lab.snapshot();
    const lowResTiming = await lab.measureRafFrames(30);
    const dynamicResolution = {
      fullScale: fullRes.dynamicResolution.scale,
      fullPixelRatio: fullRes.dynamicResolution.effectivePixelRatio,
      fullResMs: fullResTiming.averageMs,
      lowScale: lowRes.dynamicResolution.scale,
      lowPixelRatio: lowRes.dynamicResolution.effectivePixelRatio,
      lowResMs: lowResTiming.averageMs,
      changes: lowRes.counters.resolutionChanges,
    };
    lab.configure({ dynamicResolution: { enabled: false } });
    lab.setPipelineEffects(false);
    lab.clearSeparateBoxes();

    lab.resetStats();
    lab.configure({
      budget: { frameMs: 0 },
      adaptive: {
        enabled: true,
        targetFrameMs: 16,
        minQuality: 'low',
        maxQuality: 'high',
        hysteresis: 0.1,
        downshiftFrames: 2,
        upshiftFrames: 2,
        cooldownFrames: 0,
      },
      dynamicResolution: { enabled: false },
    });
    for (let index = 0; index < 20; index += 1) lab.render(0.05);
    const adaptiveSlow = lab.snapshot();
    for (let index = 0; index < 40; index += 1) lab.render(0.005);
    const adaptiveFast = lab.snapshot();
    lab.resetStats();
    for (let index = 0; index < 600; index += 1) {
      lab.render(index % 2 === 0 ? 0.014 : 0.018);
    }
    const adaptiveNoise = lab.snapshot();
    const adaptive = {
      slowQuality: adaptiveSlow.adaptive.quality,
      slowChanges: adaptiveSlow.counters.qualityChanges,
      fastQuality: adaptiveFast.adaptive.quality,
      fastChanges: adaptiveFast.counters.qualityChanges,
      noiseQualityChanges: adaptiveNoise.counters.qualityChanges,
      noiseResolutionChanges: adaptiveNoise.counters.resolutionChanges,
      noiseSamples: adaptiveNoise.frame.samples,
    };

    lab.configure({
      budget: { frameMs: 0 },
      adaptive: {
        enabled: true,
        targetFrameMs: 16,
        minQuality: 'low',
        maxQuality: 'high',
        hysteresis: 0.1,
        downshiftFrames: 2,
        upshiftFrames: 2,
        cooldownFrames: 0,
      },
      dynamicResolution: { enabled: false },
    });
    lab.resetStats();
    for (let index = 0; index < 400; index += 1) {
      const quality = lab.snapshot().adaptive.quality;
      lab.render(quality === 'high' ? 0.02 : quality === 'medium' ? 0.013 : 0.01);
    }
    const closedLoopAdaptive = lab.snapshot();
    lab.configure({
      budget: { frameMs: 0 },
      adaptive: { enabled: false },
      dynamicResolution: {
        enabled: true,
        targetFrameMs: 16,
        minScale: 0.5,
        maxScale: 1,
        step: 0.1,
        hysteresis: 0.1,
        downshiftFrames: 2,
        upshiftFrames: 2,
        cooldownFrames: 0,
      },
    });
    lab.resetStats();
    for (let index = 0; index < 400; index += 1) {
      const scale = lab.snapshot().dynamicResolution.scale;
      lab.render(scale >= 0.95 ? 0.02 : scale >= 0.85 ? 0.013 : 0.01);
    }
    const closedLoopDynamic = lab.snapshot();
    const closedLoop = {
      adaptiveQuality: closedLoopAdaptive.adaptive.quality,
      adaptiveChanges: closedLoopAdaptive.counters.qualityChanges,
      dynamicScale: closedLoopDynamic.dynamicResolution.scale,
      dynamicChanges: closedLoopDynamic.counters.resolutionChanges,
    };
    lab.configure({ adaptive: { enabled: false }, dynamicResolution: { enabled: false } });
    lab.setPipelineQuality('high');

    const pool = lab.createPool(1024, 1024);
    const poolBefore = lab.snapshot();
    lab.configure({ budget: { memoryBytes: 1 } });
    const memoryFrame = lab.render(0.001);
    const memory = {
      poolBytesBefore: poolBefore.memory.poolBytes,
      poolBytesAfter: memoryFrame.memory.poolBytes,
      trims: memoryFrame.memory.trims,
      freedBytes: memoryFrame.memory.freedBytes,
      memoryViolation: memoryFrame.budget.violations.memoryBytes,
      poolAvailable: pool.available,
    };
    lab.configure({ budget: { memoryBytes: 0 } });

    lab.resetStats();
    const soakPool = lab.createPool(64, 64);
    lab.addSeparateBoxes(40);
    lab.render(0);
    lab.resetStats();
    const soakSample = () => {
      const snapshot = lab.snapshot();
      const stats = lab.nexus.stats.snapshot();
      return {
        usedBytes: snapshot.memory.usedBytes,
        geometries: stats.memory.geometries,
        textures: stats.memory.textures,
        programs: stats.memory.programs,
        renderTargets: stats.memory.renderTargets,
        poolBytes: snapshot.memory.poolBytes,
      };
    };
    let soakStart: ReturnType<typeof soakSample> | null = null;
    const held: { value: number }[] = [];
    for (let frame = 1; frame <= 600; frame += 1) {
      for (let index = 0; index < 4; index += 1) {
        const item = soakPool.acquire();
        item.value = frame;
        held.push(item);
      }
      for (const item of held) soakPool.release(item);
      held.length = 0;
      lab.render(1 / 60);
      if (frame === 100) soakStart = soakSample();
    }
    const soakEnd = soakSample();
    const soak = {
      start: soakStart,
      end: soakEnd,
      frames: lab.snapshot().counters.frames,
    };
    lab.clearSeparateBoxes();

    return {
      info,
      batching: { separate, batch },
      lod: { near: lodNear, far: lodFar },
      batchLod,
      dynamicResolution,
      adaptive,
      closedLoop,
      memory,
      soak,
    };
  });

  const warmUpRuns: {
    coldMs: number;
    warmMs: number;
    warmUpDurationMs: number;
    programsAdded: number;
    programsBefore: number;
    programsAfter: number;
    compiled: number;
  }[] = [];
  for (let iteration = 0; iteration < 2; iteration += 1) {
    const coldPage = await context.newPage();
    await openFixture(coldPage);
    const coldMs = await coldPage.evaluate(() => window.__phase9Lab!.timeNextFrame(0));
    await coldPage.close();

    const warmPage = await context.newPage();
    await openFixture(warmPage);
    const warm = await warmPage.evaluate(async () => {
      const lab = window.__phase9Lab!;
      const report = await lab.warmUp({ frames: 2 });
      const ms = lab.timeNextFrame(0);
      return {
        ms,
        durationMs: report.durationMs,
        programsAdded: report.programsAdded,
        programsBefore: report.programsBefore,
        programsAfter: report.programsAfter,
        compiled: report.materials?.compiled ?? -1,
      };
    });
    await warmPage.close();
    warmUpRuns.push({
      coldMs,
      warmMs: warm.ms,
      warmUpDurationMs: warm.durationMs,
      programsAdded: warm.programsAdded,
      programsBefore: warm.programsBefore,
      programsAfter: warm.programsAfter,
      compiled: warm.compiled,
    });
  }

  const output = { ...results, warmUp: warmUpRuns };
  console.log(`PHASE9_BENCHMARK ${JSON.stringify(output)}`);

  expect(results.batching.batch.drawCalls).toBeLessThan(results.batching.separate.drawCalls);
  expect(results.batching.batch.triangles).toBeGreaterThanOrEqual(results.batching.separate.triangles);
  expect(results.lod.far.triangles).toBeLessThan(results.lod.near.triangles);
  expect(results.batchLod.far.triangles).toBeLessThan(results.batchLod.near.triangles);
  expect(results.dynamicResolution.lowScale).toBe(0.5);
  expect(results.dynamicResolution.changes).toBe(5);
  expect(results.adaptive.slowQuality).toBe('low');
  expect(results.adaptive.fastQuality).toBe('high');
  expect(results.adaptive.noiseQualityChanges).toBe(0);
  expect(results.adaptive.noiseResolutionChanges).toBe(0);
  expect(results.closedLoop.adaptiveQuality).toBe('medium');
  expect(results.closedLoop.adaptiveChanges).toBe(1);
  expect(results.closedLoop.dynamicScale).toBe(0.9);
  expect(results.closedLoop.dynamicChanges).toBe(1);
  expect(results.memory.memoryViolation).toBe(true);
  expect(results.memory.poolBytesAfter).toBe(0);
  expect(results.soak.frames).toBe(600);
  expect(results.soak.end?.usedBytes).toBe(results.soak.start?.usedBytes);
  expect(results.soak.end?.geometries).toBe(results.soak.start?.geometries);
  expect(results.soak.end?.textures).toBe(results.soak.start?.textures);
  expect(results.soak.end?.programs).toBe(results.soak.start?.programs);
  expect(results.soak.end?.renderTargets).toBe(results.soak.start?.renderTargets);
  expect(warmUpRuns.every((run) => run.compiled >= 2)).toBe(true);
  expect(errors).toEqual([]);
});
