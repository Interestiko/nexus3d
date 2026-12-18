import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PNG } from 'pngjs';

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function openDemo(page: Page, requestedBackend: 'webgpu' | 'webgl2'): Promise<string[]> {
  const errors = trackErrors(page);
  await page.goto(
    requestedBackend === 'webgl2' ? '/physics.html?backend=webgl2' : '/physics.html',
  );
  await page.waitForFunction(
    () =>
      (window.__nexusPhysicsDemo?.ready === true &&
        window.__nexusPhysicsDemo.nexus.stats.snapshot().frames > 2) ||
      window.__nexusPhysicsDemoError !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  const error = await page.evaluate(() => window.__nexusPhysicsDemoError ?? null);
  expect(error).toBeNull();
  const backend = await page.evaluate(() => window.__nexusPhysicsDemo!.nexus.backend);
  test.skip(
    requestedBackend === 'webgpu' && backend !== 'webgpu',
    'WebGPU is not available in this browser.',
  );
  expect(backend).toBe(requestedBackend);
  return errors;
}

const CLIP = { x: 180, y: 90, width: 600, height: 420 };

function imageStats(png: PNG): { meanLuma: number; variance: number } {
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

for (const backend of ['webgpu', 'webgl2'] as const) {
  test.describe(`Phase 7 animated physics demo (${backend})`, () => {
    test('runs animation events, physics stepping, controls, and disposal', async ({ page }) => {
      const errors = await openDemo(page, backend);
      await expect(page.locator('body')).toHaveAttribute('data-state', 'ready');
      await expect(page.locator('#fatal')).toBeHidden();
      await expect(page.locator('#control-panel')).toBeVisible();
      await expect(page.locator('#backend-badge')).toContainText(
        backend === 'webgpu' ? 'WebGPU' : 'WebGL2',
      );
      expect(await page.title()).toBe('Nexus3D Physics Playground');

      await expect
        .poll(async () => page.evaluate(() => window.__nexusPhysicsDemo!.snapshot().launches), {
          timeout: 12_000,
        })
        .toBeGreaterThan(0);

      const initial = await page.evaluate(() => {
        const handle = window.__nexusPhysicsDemo!;
        return {
          snapshot: handle.snapshot(),
          bodies: handle.physics.bodyCount,
          colliders: handle.physics.colliderCount,
          joints: handle.physics.jointCount,
          player: handle.nexus.animations.snapshot(),
        };
      });
      expect(initial.snapshot.clip).toBe('launcher');
      expect(initial.snapshot.events).toBeGreaterThan(0);
      expect(initial.snapshot.launches).toBeGreaterThan(0);
      expect(initial.snapshot.crates).toBe(6);
      expect(initial.snapshot.balls).toBeGreaterThan(0);
      expect(initial.snapshot.steps).toBeGreaterThan(0);
      expect(initial.bodies).toBeGreaterThanOrEqual(12);
      expect(initial.colliders).toBeGreaterThanOrEqual(12);
      expect(initial.joints).toBe(2);
      expect(initial.player.activePlayers).toBe(1);

      const png = PNG.sync.read(await page.screenshot({ clip: CLIP }));
      const stats = imageStats(png);
      expect(stats.meanLuma).toBeGreaterThan(5);
      expect(stats.variance).toBeGreaterThan(30);

      await page.locator('#auto-button').click();
      await expect(page.locator('#auto-button')).toHaveAttribute('aria-pressed', 'false');
      const launchesWithAutoOff = await page.evaluate(
        () => window.__nexusPhysicsDemo!.snapshot().launches,
      );
      await page.waitForTimeout(900);
      expect(
        await page.evaluate(() => window.__nexusPhysicsDemo!.snapshot().launches),
      ).toBe(launchesWithAutoOff);

      await page.locator('#launch-button').click();
      await expect
        .poll(async () => page.evaluate(() => window.__nexusPhysicsDemo!.snapshot().launches))
        .toBe(launchesWithAutoOff + 1);

      await page.locator('#reset-button').click();
      await expect
        .poll(async () => page.evaluate(() => window.__nexusPhysicsDemo!.snapshot().launches))
        .toBe(0);
      const afterReset = await page.evaluate(() => window.__nexusPhysicsDemo!.snapshot());
      expect(afterReset.events).toBe(0);
      expect(afterReset.balls).toBe(0);
      expect(afterReset.crates).toBe(6);

      await page.locator('#pause-button').click();
      await expect(page.locator('#pause-button')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('#pause-button')).toHaveText('Resume');
      await page.waitForTimeout(120);
      const pausedSteps = await page.evaluate(
        () => window.__nexusPhysicsDemo!.snapshot().steps,
      );
      await page.waitForTimeout(350);
      expect(await page.evaluate(() => window.__nexusPhysicsDemo!.snapshot().steps)).toBe(
        pausedSteps,
      );
      await page.locator('#pause-button').click();
      await expect(page.locator('#pause-button')).toHaveAttribute('aria-pressed', 'false');
      await expect.poll(
        async () => page.evaluate(() => window.__nexusPhysicsDemo!.snapshot().steps),
      ).toBeGreaterThan(pausedSteps);

      await page.evaluate(async () => {
        await window.__nexusPhysicsDemo!.dispose();
      });
      const disposed = await page.evaluate(() => ({
        demo: window.__nexusPhysicsDemo!.disposed,
        physics: window.__nexusPhysicsDemo!.physics.disposed,
        nexus: window.__nexusPhysicsDemo!.nexus.disposed,
      }));
      expect(disposed).toEqual({ demo: true, physics: true, nexus: true });
      await expect(page.locator('body')).toHaveAttribute('data-state', 'disposed');
      expect(errors).toEqual([]);
    });
  });
}
