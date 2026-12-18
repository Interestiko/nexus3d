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

async function openLab(page: Page, requestedBackend: 'webgpu' | 'webgl2'): Promise<string[]> {
  const errors = trackErrors(page);
  await page.goto(
    requestedBackend === 'webgl2' ? '/phase9-fixture.html?backend=webgl2' : '/phase9-fixture.html',
  );
  await page.waitForFunction(
    () => window.__phase9Lab?.ready === true || window.__phase9LabError !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  const error = await page.evaluate(() => window.__phase9LabError ?? null);
  expect(error).toBeNull();
  const backend = await page.evaluate(() => window.__phase9Lab!.nexus.backend);
  test.skip(
    requestedBackend === 'webgpu' && backend !== 'webgpu',
    'WebGPU is not available in this browser.',
  );
  expect(backend).toBe(requestedBackend);
  return errors;
}

for (const backend of ['webgpu', 'webgl2'] as const) {
  test.describe(`Phase 9 performance (${backend})`, () => {
    test('budget, adaptive quality, and dynamic resolution respond without oscillation', async ({
      page,
    }) => {
      const errors = await openLab(page, backend);
      const result = await page.evaluate(() => {
        const lab = window.__phase9Lab!;
        lab.configure({
          budget: { frameMs: 16 },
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
        for (let index = 0; index < 30; index += 1) lab.render(0.05);
        const slow = lab.snapshot();
        for (let index = 0; index < 80; index += 1) lab.render(0.005);
        const fast = lab.snapshot();
        lab.resetStats();
        for (let index = 0; index < 600; index += 1) {
          lab.render(index % 2 === 0 ? 0.014 : 0.018);
        }
        const noise = lab.snapshot();
        return {
          slow: {
            withinBudget: slow.budget.withinBudget,
            frameViolation: slow.budget.violations.frameMs,
            violations: slow.counters.budgetViolations,
            quality: slow.adaptive.quality,
            scale: slow.dynamicResolution.scale,
            pixelRatio: slow.dynamicResolution.effectivePixelRatio,
            qualityChanges: slow.counters.qualityChanges,
            resolutionChanges: slow.counters.resolutionChanges,
          },
          fast: {
            quality: fast.adaptive.quality,
            scale: fast.dynamicResolution.scale,
            qualityChanges: fast.counters.qualityChanges,
            resolutionChanges: fast.counters.resolutionChanges,
          },
          noise: {
            quality: noise.adaptive.quality,
            scale: noise.dynamicResolution.scale,
            qualityChanges: noise.counters.qualityChanges,
            resolutionChanges: noise.counters.resolutionChanges,
            samples: noise.frame.samples,
          },
        };
      });
      expect(result.slow.withinBudget).toBe(false);
      expect(result.slow.frameViolation).toBe(true);
      expect(result.slow.violations).toBeGreaterThanOrEqual(30);
      expect(result.slow.quality).toBe('low');
      expect(result.slow.scale).toBe(0.5);
      expect(result.slow.pixelRatio).toBeCloseTo(0.5, 5);
      expect(result.slow.qualityChanges).toBe(2);
      expect(result.slow.resolutionChanges).toBe(5);
      expect(result.fast.quality).toBe('high');
      expect(result.fast.scale).toBe(1);
      expect(result.fast.qualityChanges).toBe(4);
      expect(result.fast.resolutionChanges).toBe(10);
      expect(result.noise.quality).toBe('high');
      expect(result.noise.scale).toBe(1);
      expect(result.noise.qualityChanges).toBe(0);
      expect(result.noise.resolutionChanges).toBe(0);
      expect(result.noise.samples).toBe(600);
      expect(errors).toEqual([]);
    });

    test('adaptive quality and dynamic resolution do not oscillate in a closed feedback loop', async ({
      page,
    }) => {
      const errors = await openLab(page, backend);
      const result = await page.evaluate(() => {
        const lab = window.__phase9Lab!;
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
        const adaptive = lab.snapshot();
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
        const dynamic = lab.snapshot();
        return {
          adaptive: {
            quality: adaptive.adaptive.quality,
            changes: adaptive.counters.qualityChanges,
          },
          dynamic: {
            scale: dynamic.dynamicResolution.scale,
            changes: dynamic.counters.resolutionChanges,
          },
        };
      });
      expect(result.adaptive.quality).toBe('medium');
      expect(result.adaptive.changes).toBe(1);
      expect(result.dynamic.scale).toBe(0.9);
      expect(result.dynamic.changes).toBe(1);
      expect(errors).toEqual([]);
    });

    test('warm-up compiles materials and renders warm-up frames', async ({ page }) => {
      const errors = await openLab(page, backend);
      const result = await page.evaluate(async () => {
        const lab = window.__phase9Lab!;
        const before = lab.snapshot();
        const report = await lab.warmUp({ frames: 2 });
        const after = lab.snapshot();
        const minimal = await lab.warmUp({ frames: 0, materials: false, pipeline: false });
        const final = lab.snapshot();
        return {
          beforeRuns: before.warmUp.runs,
          report: {
            backend: report.backend,
            frames: report.frames,
            durationMs: report.durationMs,
            compiled: report.materials?.compiled ?? -1,
            programsBefore: report.programsBefore,
            programsAfter: report.programsAfter,
            programsAdded: report.programsAdded,
            geometries: report.geometries,
            textures: report.textures,
            renderTargets: report.renderTargets,
            totalBytes: report.totalBytes,
          },
          after: {
            runs: after.warmUp.runs,
            lastFrames: after.warmUp.lastFrames,
            counters: after.counters.warmUps,
          },
          minimal: {
            frames: minimal.frames,
            materials: minimal.materials,
            programsAdded: minimal.programsAdded,
          },
          finalRuns: final.warmUp.runs,
        };
      });
      expect(result.beforeRuns).toBe(0);
      expect(result.report.backend).toBe(backend);
      expect(result.report.frames).toBe(2);
      expect(result.report.durationMs).toBeGreaterThanOrEqual(0);
      expect(result.report.compiled).toBeGreaterThanOrEqual(2);
      expect(result.report.programsAfter).toBeGreaterThanOrEqual(result.report.programsBefore);
      expect(result.report.programsAdded).toBeGreaterThanOrEqual(0);
      expect(result.report.geometries).toBeGreaterThan(0);
      expect(result.report.totalBytes).toBeGreaterThan(0);
      expect(result.after.runs).toBe(1);
      expect(result.after.lastFrames).toBe(2);
      expect(result.after.counters).toBe(1);
      expect(result.minimal.frames).toBe(0);
      expect(result.minimal.materials).toBeNull();
      expect(result.minimal.programsAdded).toBe(0);
      expect(result.finalRuns).toBe(2);
      expect(errors).toEqual([]);
    });

    test('pools and memory budget trim free lists', async ({ page }) => {
      const errors = await openLab(page, backend);
      const result = await page.evaluate(() => {
        const lab = window.__phase9Lab!;
        const pool = lab.createPool(32, 64);
        const before = lab.snapshot();
        const item = pool.acquire();
        item.value = 7;
        pool.release(item);
        let doubleRelease: string | null = null;
        try {
          pool.release(item);
        } catch (error) {
          doubleRelease = (error as { code?: string }).code ?? 'unknown';
        }
        const afterRelease = pool.snapshot();
        lab.configure({ budget: { memoryBytes: 1 } });
        const trimmed = lab.render(0.001);
        const manualFreed = lab.trimMemory();
        const afterTrim = lab.snapshot();
        lab.configure({ budget: { memoryBytes: 0 } });
        lab.resetStats();
        const reset = lab.snapshot();
        return {
          before: {
            pools: before.pools.pools,
            available: before.pools.available,
            bytes: before.pools.bytes,
            poolBytes: before.memory.poolBytes,
          },
          afterRelease: {
            available: afterRelease.available,
            inUse: afterRelease.inUse,
            acquired: afterRelease.acquired,
            released: afterRelease.released,
            reused: afterRelease.reused,
          },
          doubleRelease,
          trimmed: {
            memoryViolation: trimmed.budget.violations.memoryBytes,
            overBudget: trimmed.memory.overBudget,
            poolBytes: trimmed.memory.poolBytes,
            trims: trimmed.memory.trims,
            freedBytes: trimmed.memory.freedBytes,
            poolAvailable: trimmed.pools.available,
            poolBytesTotal: trimmed.pools.bytes,
          },
          manualFreed,
          afterTrim: {
            trims: afterTrim.memory.trims,
            freedBytes: afterTrim.memory.freedBytes,
          },
          reset: {
            frames: reset.counters.frames,
            budgetViolations: reset.counters.budgetViolations,
            memoryTrims: reset.counters.memoryTrims,
            freedBytes: reset.memory.freedBytes,
            withinBudget: reset.budget.withinBudget,
          },
        };
      });
      expect(result.before.pools).toBe(1);
      expect(result.before.available).toBe(32);
      expect(result.before.bytes).toBe(2048);
      expect(result.before.poolBytes).toBe(2048);
      expect(result.afterRelease.available).toBe(32);
      expect(result.afterRelease.inUse).toBe(0);
      expect(result.afterRelease.acquired).toBe(1);
      expect(result.afterRelease.released).toBe(1);
      expect(result.afterRelease.reused).toBe(1);
      expect(result.doubleRelease).toBe('INVALID_OPTION');
      expect(result.trimmed.memoryViolation).toBe(true);
      expect(result.trimmed.overBudget).toBe(true);
      expect(result.trimmed.poolBytes).toBe(0);
      expect(result.trimmed.trims).toBeGreaterThanOrEqual(1);
      expect(result.trimmed.freedBytes).toBeGreaterThanOrEqual(2048);
      expect(result.trimmed.poolAvailable).toBe(0);
      expect(result.trimmed.poolBytesTotal).toBe(0);
      expect(result.manualFreed).toBeGreaterThanOrEqual(0);
      expect(result.afterTrim.trims).toBe(result.trimmed.trims + 1);
      expect(result.reset.frames).toBe(0);
      expect(result.reset.budgetViolations).toBe(0);
      expect(result.reset.memoryTrims).toBe(0);
      expect(result.reset.freedBytes).toBe(0);
      expect(result.reset.withinBudget).toBe(true);
      expect(errors).toEqual([]);
    });

    test('scene LOD and batch LOD switch with camera distance', async ({ page }) => {
      const errors = await openLab(page, backend);
      const result = await page.evaluate(() => {
        const lab = window.__phase9Lab!;
        const lod = lab.addLodGroup();
        const near = (() => {
          lab.setCamera([0, 1, 5], [0, 1, 0]);
          const state = lab.render(0);
          return {
            level: lab.lodState()!.activeLevel,
            triangles: state.budget.actual.triangles,
          };
        })();
        const mid = (() => {
          lab.setCamera([0, 1, 15], [0, 1, 0]);
          const state = lab.render(0);
          return {
            level: lab.lodState()!.activeLevel,
            triangles: state.budget.actual.triangles,
          };
        })();
        const far = (() => {
          lab.setCamera([0, 1, 25], [0, 1, 0]);
          const state = lab.render(0);
          return {
            level: lab.lodState()!.activeLevel,
            triangles: state.budget.actual.triangles,
          };
        })();
        const batch = lab.addBatchLod();
        const batchNear = (() => {
          lab.setCamera([0, 1, 5], [0, 1, 0]);
          lab.render(0);
          return lab.batchLodState()!;
        })();
        const batchMid = (() => {
          lab.setCamera([0, 1, 25], [0, 1, 0]);
          lab.render(0);
          return lab.batchLodState()!;
        })();
        const batchFar = (() => {
          lab.setCamera([0, 1, 45], [0, 1, 0]);
          lab.render(0);
          return lab.batchLodState()!;
        })();
        return {
          lod: { levelCount: lod.levelCount, near, mid, far },
          batch: {
            levelCount: batch.levelCount,
            near: { level: batchNear.activeLevel, triangles: batchNear.triangles, drawCalls: batchNear.drawCalls },
            mid: { level: batchMid.activeLevel, triangles: batchMid.triangles, drawCalls: batchMid.drawCalls },
            far: { level: batchFar.activeLevel, triangles: batchFar.triangles, drawCalls: batchFar.drawCalls },
          },
        };
      });
      expect(result.lod.levelCount).toBe(3);
      expect(result.lod.near.level).toBe(0);
      expect(result.lod.mid.level).toBe(1);
      expect(result.lod.far.level).toBe(2);
      expect(result.lod.mid.triangles).toBeLessThan(result.lod.near.triangles);
      expect(result.lod.far.triangles).toBeLessThan(result.lod.mid.triangles);
      expect(result.batch.levelCount).toBe(3);
      expect(result.batch.near.level).toBe(0);
      expect(result.batch.mid.level).toBe(1);
      expect(result.batch.far.level).toBe(2);
      expect(result.batch.near.triangles).toBe(96);
      expect(result.batch.mid.triangles).toBe(24);
      expect(result.batch.far.triangles).toBe(12);
      expect(result.batch.near.drawCalls).toBe(1);
      expect(result.batch.mid.drawCalls).toBe(1);
      expect(result.batch.far.drawCalls).toBe(1);
      expect(errors).toEqual([]);
    });

    test('soak keeps memory stable and dispose rejects later calls', async ({ page }) => {
      const errors = await openLab(page, backend);
      const result = await page.evaluate(async () => {
        const lab = window.__phase9Lab!;
        const pool = lab.createPool(64, 64);
        lab.addSeparateBoxes(40);
        lab.configure({ budget: { memoryBytes: 0 } });
        lab.render(0);
        lab.resetStats();
        const sample = () => {
          const snapshot = lab.snapshot();
          const stats = lab.nexus.stats.snapshot();
          return {
            usedBytes: snapshot.memory.usedBytes,
            rendererBytes: snapshot.memory.rendererBytes,
            poolBytes: snapshot.memory.poolBytes,
            geometries: stats.memory.geometries,
            textures: stats.memory.textures,
            programs: stats.memory.programs,
            renderTargets: stats.memory.renderTargets,
            totalBytes: stats.memory.totalBytes,
          };
        };
        const held: { value: number }[] = [];
        let start: ReturnType<typeof sample> | null = null;
        for (let frame = 1; frame <= 600; frame += 1) {
          for (let index = 0; index < 4; index += 1) {
            const item = pool.acquire();
            item.value = frame;
            held.push(item);
          }
          for (const item of held) pool.release(item);
          held.length = 0;
          lab.render(1 / 60);
          if (frame === 100) start = sample();
        }
        const end = sample();
        const counters = lab.snapshot().counters;
        await lab.dispose();
        let disposedCode: string | null = null;
        try {
          lab.configure({ budget: { frameMs: 16 } });
        } catch (error) {
          disposedCode = (error as { code?: string }).code ?? 'unknown';
        }
        return { start, end, counters, disposedCode };
      });
      expect(result.start).not.toBeNull();
      const start = result.start!;
      expect(result.counters.frames).toBe(600);
      expect(result.end.usedBytes).toBe(start.usedBytes);
      expect(result.end.rendererBytes).toBe(start.rendererBytes);
      expect(result.end.poolBytes).toBe(start.poolBytes);
      expect(result.end.geometries).toBe(start.geometries);
      expect(result.end.textures).toBe(start.textures);
      expect(result.end.programs).toBe(start.programs);
      expect(result.end.renderTargets).toBe(start.renderTargets);
      expect(result.end.totalBytes).toBe(start.totalBytes);
      expect(result.disposedCode).toBe('DISPOSED');
      expect(errors).toEqual([]);
    });
  });
}
