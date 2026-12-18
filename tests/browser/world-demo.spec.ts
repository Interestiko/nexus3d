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

async function openWorldDemo(page: Page, requestedBackend: 'webgpu' | 'webgl2'): Promise<string[]> {
  const errors = trackErrors(page);
  await page.goto(
    requestedBackend === 'webgl2' ? '/world.html?backend=webgl2' : '/world.html',
  );
  await page.waitForFunction(
    () =>
      (window.__nexusWorld?.ready === true &&
        window.__nexusWorld.nexus.stats.snapshot().frames > 2) ||
      window.__nexusWorldError !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  const error = await page.evaluate(() => window.__nexusWorldError ?? null);
  expect(error).toBeNull();
  const backend = await page.evaluate(() => window.__nexusWorld!.nexus.backend);
  test.skip(
    requestedBackend === 'webgpu' && backend !== 'webgpu',
    'WebGPU is not available in this browser.',
  );
  expect(backend).toBe(requestedBackend);
  return errors;
}

async function waitFrames(page: Page): Promise<void> {
  await page.waitForTimeout(240);
}

for (const backend of ['webgpu', 'webgl2'] as const) {
  test.describe(`Phase 6 living world demo (${backend})`, () => {
    test('renders the world and blends weather without a restart', async ({ page }) => {
      const errors = await openWorldDemo(page, backend);
      await expect(page.locator('body')).toHaveAttribute('data-state', 'ready');
      await expect(page.locator('#fatal')).toBeHidden();
      await expect(page.locator('#control-panel')).toBeVisible();
      await expect(page.locator('#backend-badge')).toContainText(
        backend === 'webgpu' ? 'WebGPU' : 'WebGL2',
      );
      expect(await page.title()).toBe('Nexus3D Living Worlds');

      const initial = await page.evaluate(() => {
        const handle = window.__nexusWorld!;
        const world = handle.getWorld()!;
        return {
          state: handle.state,
          id: world.id,
          measure: world.measure(),
          weather: world.weather.snapshot(),
          sky: world.sky.snapshot(),
          sectors: world.sectors.snapshot(),
          frames: handle.nexus.stats.snapshot().frames,
        };
      });
      expect(initial.state).toMatchObject({
        tier: 'medium',
        weather: 'clear',
        timeOfDay: 10.5,
        streaming: true,
        culling: true,
      });
      expect(initial.measure.drawCalls).toBeGreaterThan(10);
      expect(initial.measure.triangles).toBeGreaterThan(1000);
      expect(initial.sectors.loaded).toBeGreaterThan(0);
      expect(initial.sectors.loaded).toBeLessThan(initial.sectors.total);
      expect(initial.sectors.residentBytes).toBeGreaterThan(0);
      expect(initial.weather.type).toBe('clear');
      expect(initial.weather.transitioning).toBe(false);
      expect(initial.sky.sunVisible).toBe(true);
      await expect(page.locator('#m-draw')).not.toHaveText('—');
      await expect(page.locator('#m-sectors')).toContainText('/16 loaded');
      await expect(page.locator('#live-stats')).toContainText('draw calls');

      await page.evaluate(() => {
        (window as unknown as { __worldBefore?: unknown }).__worldBefore =
          window.__nexusWorld!.getWorld();
      });
      await page.locator('[data-weather="storm"]').click();
      await expect(page.locator('[data-weather="storm"]')).toHaveAttribute('aria-pressed', 'true');
      await page.waitForFunction(
        () => {
          const weather = window.__nexusWorld!.getWorld()!.weather.snapshot();
          return weather.transitioning && weather.progress > 0.02 && weather.progress < 1;
        },
        undefined,
        { timeout: 5_000 },
      );
      const mid = await page.evaluate(() => window.__nexusWorld!.getWorld()!.weather.snapshot());
      expect(mid.type).toBe('storm');
      expect(mid.fromType).toBe('clear');
      expect(mid.progress).toBeGreaterThan(0);
      expect(mid.progress).toBeLessThan(1);
      await expect(page.locator('#weather-status')).toContainText('Blending to storm');

      await page.waitForFunction(
        () => {
          const weather = window.__nexusWorld!.getWorld()!.weather.snapshot();
          return weather.type === 'storm' && !weather.transitioning;
        },
        undefined,
        { timeout: 15_000 },
      );
      const storm = await page.evaluate(() => {
        const handle = window.__nexusWorld!;
        const world = handle.getWorld()!;
        return {
          state: handle.state,
          sameWorld: world === (window as unknown as { __worldBefore?: unknown }).__worldBefore,
          id: world.id,
          weather: world.weather.snapshot(),
          sky: world.sky.snapshot(),
          frames: handle.nexus.stats.snapshot().frames,
        };
      });
      expect(storm.sameWorld).toBe(true);
      expect(storm.id).toBe(initial.id);
      expect(storm.state.weather).toBe('storm');
      expect(storm.weather.transitioning).toBe(false);
      expect(storm.weather.progress).toBe(1);
      expect(storm.weather.precipitationType).toBe('rain');
      expect(storm.weather.precipitationCount).toBeGreaterThan(100);
      expect(storm.weather.cloudCover).toBeGreaterThan(0.85);
      expect(storm.weather.sunFactor).toBeLessThan(0.5);
      expect(storm.sky.cloudCover).toBeGreaterThan(0.85);
      expect(storm.frames).toBeGreaterThan(initial.frames);
      await expect(page.locator('#weather-status')).toContainText('Storm');

      await page.evaluate(() => window.__nexusWorld!.setWeather('snow', 0.4));
      await page.waitForFunction(
        () => {
          const weather = window.__nexusWorld!.getWorld()!.weather.snapshot();
          return weather.type === 'snow' && !weather.transitioning;
        },
        undefined,
        { timeout: 10_000 },
      );
      const snow = await page.evaluate(() => {
        const world = window.__nexusWorld!.getWorld()!;
        return {
          weather: world.weather.snapshot(),
          sameWorld: world === (window as unknown as { __worldBefore?: unknown }).__worldBefore,
        };
      });
      expect(snow.sameWorld).toBe(true);
      expect(snow.weather.precipitationType).toBe('snow');
      expect(snow.weather.precipitationCount).toBeGreaterThan(100);
      await expect(page.locator('[data-weather="snow"]')).toHaveAttribute('aria-pressed', 'true');

      await page.locator('#time-slider').evaluate((element) => {
        const input = element as HTMLInputElement;
        input.value = '21.5';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const evening = await page.evaluate(() => {
        const world = window.__nexusWorld!.getWorld()!;
        return {
          timeOfDay: window.__nexusWorld!.state.timeOfDay,
          sky: world.sky.snapshot(),
        };
      });
      expect(evening.timeOfDay).toBe(21.5);
      expect(evening.sky.timeOfDay).toBe(21.5);
      expect(evening.sky.environmentPreset).toBe('night');
      expect(evening.sky.sunVisible).toBe(false);
      await expect(page.locator('#time-value')).toHaveText('21.5');
      expect(errors).toEqual([]);
    });

    test('streaming, culling, tiers, and world objects change measurements', async ({ page }) => {
      const errors = await openWorldDemo(page, backend);
      const base = await page.evaluate(() => {
        const handle = window.__nexusWorld!;
        const world = handle.getWorld()!;
        return {
          measure: world.measure(),
          sectors: world.sectors.snapshot(),
          id: world.id,
        };
      });
      expect(base.sectors.loaded).toBeLessThan(base.sectors.total);
      expect(base.sectors.culling.streamingHidden).toBeGreaterThan(0);
      expect(base.sectors.culling.frustumCulled).toBeGreaterThan(0);

      await page.locator('[data-toggle="streaming"]').click();
      await expect(page.locator('[data-toggle="streaming"]')).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      await waitFrames(page);
      const streamOff = await page.evaluate(() => {
        const world = window.__nexusWorld!.getWorld()!;
        return { measure: world.measure(), sectors: world.sectors.snapshot() };
      });
      expect(streamOff.sectors.loaded).toBe(streamOff.sectors.total);
      expect(streamOff.sectors.culling.streamingHidden).toBe(0);
      expect(streamOff.sectors.residentBytes).toBeGreaterThan(base.sectors.residentBytes);
      expect(streamOff.measure.drawCalls).toBeGreaterThan(base.measure.drawCalls);
      expect(streamOff.measure.triangles).toBeGreaterThan(base.measure.triangles);
      await expect(page.locator('#m-sectors')).toContainText('16/16 loaded');

      await page.locator('[data-toggle="streaming"]').click();
      await waitFrames(page);
      const streamOn = await page.evaluate(() => {
        const world = window.__nexusWorld!.getWorld()!;
        return { measure: world.measure(), sectors: world.sectors.snapshot() };
      });
      expect(streamOn.sectors.loaded).toBe(base.sectors.loaded);
      expect(streamOn.sectors.residentBytes).toBe(base.sectors.residentBytes);
      expect(streamOn.measure.drawCalls).toBeLessThan(streamOff.measure.drawCalls);

      await page.locator('[data-toggle="culling"]').click();
      await expect(page.locator('[data-toggle="culling"]')).toHaveAttribute('aria-pressed', 'false');
      await waitFrames(page);
      const cullOff = await page.evaluate(() => {
        const world = window.__nexusWorld!.getWorld()!;
        return { measure: world.measure(), sectors: world.sectors.snapshot() };
      });
      expect(cullOff.sectors.culling.frustum).toBe(false);
      expect(cullOff.sectors.culling.occlusion).toBe(false);
      expect(cullOff.sectors.visible).toBe(cullOff.sectors.loaded);
      expect(cullOff.sectors.culling.frustumCulled).toBe(0);
      expect(cullOff.sectors.culling.occlusionCulled).toBe(0);
      expect(cullOff.measure.drawCalls).toBeGreaterThan(streamOn.measure.drawCalls);
      await expect(page.locator('#m-culled')).toContainText('frustum 0');

      await page.locator('[data-toggle="culling"]').click();
      await waitFrames(page);
      const cullOn = await page.evaluate(() => {
        const world = window.__nexusWorld!.getWorld()!;
        return { measure: world.measure(), sectors: world.sectors.snapshot() };
      });
      expect(cullOn.sectors.visible).toBeLessThan(cullOn.sectors.loaded);
      expect(cullOn.sectors.culling.frustumCulled).toBeGreaterThan(0);
      expect(cullOn.measure.drawCalls).toBeLessThan(cullOff.measure.drawCalls);

      await page.locator('[data-toggle="occluder"]').click();
      await waitFrames(page);
      const withWall = await page.evaluate(() => {
        const world = window.__nexusWorld!.getWorld()!;
        return { measure: world.measure(), sectors: world.sectors.snapshot() };
      });
      expect(withWall.sectors.occluderCount).toBe(1);
      expect(withWall.sectors.culling.occlusionCulled).toBeGreaterThan(0);
      expect(withWall.sectors.visible).toBeLessThan(cullOn.sectors.visible);
      expect(withWall.measure.triangles).toBeLessThan(cullOn.measure.triangles);
      await expect(page.locator('#m-culled')).toContainText(/occlusion [1-9]/);
      await page.locator('[data-toggle="occluder"]').click();
      const withoutWall = await page.evaluate(() => {
        const world = window.__nexusWorld!.getWorld()!;
        return { sectors: world.sectors.snapshot() };
      });
      expect(withoutWall.sectors.occluderCount).toBe(0);
      expect(withoutWall.sectors.visible).toBe(cullOn.sectors.visible);

      await page.locator('[data-toggle="crystals"]').click();
      await waitFrames(page);
      const crystals = await page.evaluate(() => {
        const world = window.__nexusWorld!.getWorld()!;
        return { measure: world.measure(), instancing: world.instancing.snapshot() };
      });
      expect(crystals.instancing.groups).toBe(1);
      expect(crystals.instancing.instances).toBeGreaterThan(10);
      expect(crystals.instancing.drawCalls).toBe(1);
      expect(crystals.measure.drawCalls - cullOn.measure.drawCalls).toBeLessThanOrEqual(4);
      await expect(page.locator('[data-toggle="crystals"]')).toHaveAttribute('aria-pressed', 'true');

      await page.locator('[data-toggle="batch"]').click();
      await waitFrames(page);
      const batch = await page.evaluate(() => {
        const world = window.__nexusWorld!.getWorld()!;
        return { measure: world.measure(), batching: world.batching.snapshot() };
      });
      expect(batch.batching.batches).toBe(1);
      expect(batch.batching.parts).toBe(28);
      expect(batch.batching.drawCalls).toBe(1);
      expect(batch.measure.drawCalls - crystals.measure.drawCalls).toBeLessThanOrEqual(4);

      await page.locator('[data-toggle="crystals"]').click();
      await page.locator('[data-toggle="batch"]').click();
      await waitFrames(page);
      const cleared = await page.evaluate(() => {
        const world = window.__nexusWorld!.getWorld()!;
        return {
          instancing: world.instancing.snapshot(),
          batching: world.batching.snapshot(),
          measure: world.measure(),
        };
      });
      expect(cleared.instancing.groups).toBe(0);
      expect(cleared.batching.batches).toBe(0);
      expect(cleared.measure.drawCalls).toBeLessThanOrEqual(batch.measure.drawCalls);

      await page.locator('[data-tier="high"]').click();
      await waitFrames(page);
      const high = await page.evaluate(() => {
        const handle = window.__nexusWorld!;
        const world = handle.getWorld()!;
        return {
          state: handle.state,
          id: world.id,
          tier: world.tier,
          measure: world.measure(),
          supportedTiers: handle.nexus.worlds.supportedTiers,
        };
      });
      expect(high.id).not.toBe(base.id);
      expect(high.state.tier).toBe('high');
      expect(high.tier).toBe('high');
      expect(high.supportedTiers).toEqual(['low', 'medium', 'high']);
      expect(high.measure.triangles).toBeGreaterThan(base.measure.triangles);
      expect(high.measure.residentBytes).toBeGreaterThan(base.measure.residentBytes);
      await expect(page.locator('[data-tier="high"]')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('[data-toggle="streaming"]')).toHaveAttribute('aria-pressed', 'true');

      await page.locator('[data-tier="low"]').click();
      await waitFrames(page);
      const low = await page.evaluate(() => {
        const handle = window.__nexusWorld!;
        const world = handle.getWorld()!;
        return {
          measure: world.measure(),
          sectors: world.sectors.snapshot(),
          state: handle.state,
        };
      });
      expect(low.state.tier).toBe('low');
      expect(low.measure.triangles).toBeLessThan(high.measure.triangles);
      expect(low.measure.residentBytes).toBeLessThan(high.measure.residentBytes);
      expect(low.sectors.total).toBe(16);
      expect(errors).toEqual([]);
    });
  });
}

test('demo pages link to the living world demo', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/?backend=webgl2');
  await page.waitForFunction(
    () => {
      const demo = window.__nexusDemo;
      return demo?.ready === true && demo.nexus.stats.snapshot().frames > 2;
    },
    undefined,
    { timeout: 30_000 },
  );
  await expect(page.locator('#world-link')).toBeVisible();
  await page.locator('#world-link').click();
  await expect(page).toHaveURL(/\/world\.html$/);
  await expect(page).toHaveTitle('Nexus3D Living Worlds');
  await page.waitForFunction(
    () => window.__nexusWorld?.ready === true || window.__nexusWorldError !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  expect(await page.evaluate(() => window.__nexusWorldError ?? null)).toBeNull();
  await expect(page.locator('body')).toHaveAttribute('data-state', 'ready');
  expect(errors).toEqual([]);
});
