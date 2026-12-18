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

async function openPerformanceDemo(
  page: Page,
  requestedBackend: 'webgpu' | 'webgl2',
): Promise<string[]> {
  const errors = trackErrors(page);
  await page.goto(
    requestedBackend === 'webgl2' ? '/performance.html?backend=webgl2' : '/performance.html',
  );
  await page.waitForFunction(
    () =>
      (window.__nexusPerformanceDemo?.ready === true &&
        window.__nexusPerformanceDemo.nexus.stats.snapshot().frames > 2) ||
      window.__nexusPerformanceDemoError !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  const error = await page.evaluate(() => window.__nexusPerformanceDemoError ?? null);
  expect(error).toBeNull();
  const backend = await page.evaluate(() => window.__nexusPerformanceDemo!.nexus.backend);
  test.skip(
    requestedBackend === 'webgpu' && backend !== 'webgpu',
    'WebGPU is not available in this browser.',
  );
  expect(backend).toBe(requestedBackend);
  return errors;
}

for (const backend of ['webgpu', 'webgl2'] as const) {
  test.describe(`Phase 9 performance demo (${backend})`, () => {
    test('renders live performance metrics and LOD state', async ({ page }) => {
      const errors = await openPerformanceDemo(page, backend);
      await expect(page.locator('body')).toHaveAttribute('data-state', 'ready');
      await expect(page.locator('#fatal')).toBeHidden();
      await expect(page.locator('#control-panel')).toBeVisible();
      await expect(page.locator('#backend-badge')).toContainText(
        backend === 'webgpu' ? 'WebGPU' : 'WebGL2',
      );
      await expect(page.locator('#top-links a')).toHaveCount(5);
      expect(await page.title()).toBe('Nexus3D Performance Lab');

      await expect(page.locator('#m-frame')).toContainText('fps');
      await expect(page.locator('#m-quality')).toHaveText('high');
      await expect(page.locator('#m-lod')).toHaveText('2 / 3');
      await expect(page.locator('#m-pool')).toContainText('2.0 KB');

      const initial = await page.evaluate(() => {
        const handle = window.__nexusPerformanceDemo!;
        const snapshot = handle.snapshot();
        return {
          state: handle.state,
          budgetFrameMs: snapshot.budget.budget.frameMs,
          adaptive: snapshot.adaptive.enabled,
          dynamic: snapshot.dynamicResolution.enabled,
          pools: snapshot.pools.pools,
          poolBytes: snapshot.memory.poolBytes,
          lod: handle.scene.lods.snapshot()[0]?.activeLevel ?? -1,
        };
      });
      expect(initial.state).toMatchObject({
        adaptive: false,
        dynamicResolution: false,
        budgetFps: 60,
        distance: 14,
        heavy: false,
        effects: false,
      });
      expect(initial.budgetFrameMs).toBeCloseTo(16.67, 2);
      expect(initial.adaptive).toBe(false);
      expect(initial.dynamic).toBe(false);
      expect(initial.pools).toBe(1);
      expect(initial.poolBytes).toBe(2048);
      expect(initial.lod).toBe(1);
      expect(errors).toEqual([]);
    });

    test('controls update adaptive mode, budget, LOD, effects, warm-up, and memory', async ({
      page,
    }) => {
      const errors = await openPerformanceDemo(page, backend);

      await page.locator('#toggle-adaptive').click();
      await page.locator('#toggle-dynamic').click();
      await page.locator('#budget-buttons .seg-btn[data-fps="30"]').click();
      const configured = await page.evaluate(() => {
        const handle = window.__nexusPerformanceDemo!;
        const snapshot = handle.snapshot();
        return {
          adaptive: snapshot.adaptive.enabled,
          dynamic: snapshot.dynamicResolution.enabled,
          budget: snapshot.budget.budget.frameMs,
          target: snapshot.adaptive.targetFrameMs,
          dynamicTarget: snapshot.dynamicResolution.targetFrameMs,
        };
      });
      expect(configured.adaptive).toBe(true);
      expect(configured.dynamic).toBe(true);
      expect(configured.budget).toBeCloseTo(33.33, 2);
      expect(configured.target).toBeCloseTo(33.33, 2);
      expect(configured.dynamicTarget).toBeCloseTo(33.33, 2);
      await expect(page.locator('#toggle-adaptive')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('#toggle-dynamic')).toHaveAttribute('aria-pressed', 'true');

      await page.locator('#toggle-effects').click();
      const effects = await page.evaluate(() =>
        window.__nexusPerformanceDemo!.nexus.pipeline.snapshot().effects,
      );
      expect(effects).toEqual(
        expect.arrayContaining(['bloom', 'ao', 'fog', 'colorGrading', 'antiAliasing']),
      );

      await page.locator('#toggle-heavy').click();
      await page.waitForTimeout(200);
      const heavy = await page.evaluate(() => {
        const handle = window.__nexusPerformanceDemo!;
        return {
          heavy: handle.state.heavy,
          drawCalls: handle.snapshot().budget.actual.drawCalls,
        };
      });
      expect(heavy.heavy).toBe(true);
      expect(heavy.drawCalls).toBeGreaterThan(200);

      await page.evaluate(() => window.__nexusPerformanceDemo!.setDistance(40));
      await page.waitForTimeout(200);
      await expect(page.locator('#m-lod')).toHaveText('3 / 3');
      await page.evaluate(() => window.__nexusPerformanceDemo!.setDistance(4));
      await page.waitForTimeout(200);
      await expect(page.locator('#m-lod')).toHaveText('1 / 3');

      await page.locator('#action-warmup').click();
      await expect(page.locator('#action-status')).toContainText('Warm-up:', { timeout: 15_000 });
      const warmUp = await page.evaluate(() => window.__nexusPerformanceDemo!.snapshot().warmUp);
      expect(warmUp.runs).toBe(1);
      expect(warmUp.lastFrames).toBe(2);

      await page.locator('#action-trim').click();
      await expect(page.locator('#action-status')).toContainText('Trimmed');
      const trimmed = await page.evaluate(() => {
        const handle = window.__nexusPerformanceDemo!;
        return {
          poolBytes: handle.snapshot().memory.poolBytes,
          trims: handle.snapshot().memory.trims,
        };
      });
      expect(trimmed.poolBytes).toBe(0);
      expect(trimmed.trims).toBeGreaterThanOrEqual(1);

      await page.locator('#toggle-heavy').click();
      await page.locator('#action-reset').click();
      await expect(page.locator('#action-status')).toHaveText('Statistics reset');
      const reset = await page.evaluate(() => {
        const handle = window.__nexusPerformanceDemo!;
        const snapshot = handle.snapshot();
        return {
          heavy: handle.state.heavy,
          memoryTrims: snapshot.memory.trims,
          freedBytes: snapshot.memory.freedBytes,
          warmUps: snapshot.warmUp.runs,
        };
      });
      expect(reset.heavy).toBe(false);
      expect(reset.memoryTrims).toBe(0);
      expect(reset.freedBytes).toBe(0);
      expect(reset.warmUps).toBe(0);
      expect(errors).toEqual([]);
    });
  });
}
