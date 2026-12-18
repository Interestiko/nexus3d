import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PNG } from 'pngjs';

const CLIP = { x: 280, y: 150, width: 400, height: 300 };

interface PixelStats {
  mean: number;
  variance: number;
  distinctColors: number;
}

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function waitForShowcase(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const showcase = window.__nexusShowcase;
      return showcase?.ready === true && showcase.nexus.stats.snapshot().frames > 2;
    },
    undefined,
    { timeout: 30_000 },
  );
}

async function captureClip(page: Page): Promise<PNG> {
  const buffer = await page.screenshot({ clip: CLIP });
  return PNG.sync.read(buffer);
}

async function captureViewport(page: Page): Promise<PNG> {
  const buffer = await page.screenshot();
  return PNG.sync.read(buffer);
}

function brightPixels(
  png: PNG,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  threshold = 50,
): number {
  let count = 0;
  const minX = Math.max(0, Math.floor(x0));
  const maxX = Math.min(png.width, Math.ceil(x1));
  const minY = Math.max(0, Math.floor(y0));
  const maxY = Math.min(png.height, Math.ceil(y1));
  for (let y = minY; y < maxY; y += 1) {
    for (let x = minX; x < maxX; x += 1) {
      const index = (y * png.width + x) * 4;
      const r = png.data[index] ?? 0;
      const g = png.data[index + 1] ?? 0;
      const b = png.data[index + 2] ?? 0;
      if (0.2126 * r + 0.7152 * g + 0.0722 * b > threshold) count += 1;
    }
  }
  return count;
}

function clipStats(png: PNG): PixelStats {
  const colors = new Set<number>();
  let sum = 0;
  let sumSquares = 0;
  let count = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    const r = png.data[i] ?? 0;
    const g = png.data[i + 1] ?? 0;
    const b = png.data[i + 2] ?? 0;
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sum += luminance;
    sumSquares += luminance * luminance;
    count += 1;
    colors.add(((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3));
  }
  const mean = sum / count;
  return {
    mean,
    variance: sumSquares / count - mean * mean,
    distinctColors: colors.size,
  };
}

function meanAbsDiff(a: PNG, b: PNG): number {
  expect(a.width).toBe(b.width);
  expect(a.height).toBe(b.height);
  let total = 0;
  let count = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const ar = a.data[i] ?? 0;
    const ag = a.data[i + 1] ?? 0;
    const ab = a.data[i + 2] ?? 0;
    const br = b.data[i] ?? 0;
    const bg = b.data[i + 1] ?? 0;
    const bb = b.data[i + 2] ?? 0;
    total +=
      Math.abs(0.2126 * (ar - br)) +
      Math.abs(0.7152 * (ag - bg)) +
      Math.abs(0.0722 * (ab - bb));
    count += 1;
  }
  return total / count;
}

async function runShowcaseTest(page: Page, requestedBackend: 'webgpu' | 'webgl2'): Promise<void> {
  const errors = trackErrors(page);
  await page.goto(
    requestedBackend === 'webgl2' ? '/showcase.html?backend=webgl2' : '/showcase.html',
  );
  await waitForShowcase(page);

  const initial = await page.evaluate(() => {
    const showcase = window.__nexusShowcase!;
    const nexus = showcase.nexus;
    return {
      backend: nexus.backend,
      fallback: nexus.fallbackReason,
      state: showcase.state,
      running: nexus.running,
      sceneName: nexus.scenes.active?.name ?? null,
      assets: nexus.assets.snapshot(),
      stats: nexus.stats.snapshot(),
      meta: Array.from(document.querySelectorAll('.tab-meta')).map((node) => node.textContent),
      badge: document.querySelector('#backend-badge')?.textContent ?? '',
      badgeBackend: document.querySelector('#backend-badge')?.getAttribute('data-backend'),
      telemetry: document.querySelector('#telemetry')?.textContent ?? '',
      selected: Array.from(document.querySelectorAll('.tab')).map((node) =>
        node.getAttribute('aria-selected'),
      ),
      buttonsEnabled: [
        '#pause-button',
        '#bloom-button',
        '#reload-button',
        '#clone-button',
        '#broken-button',
      ].every((selector) => !(document.querySelector(selector) as HTMLButtonElement).disabled),
      clearDisabled: (document.querySelector('#clear-clones-button') as HTMLButtonElement).disabled,
    };
  });

  test.skip(
    requestedBackend === 'webgpu' && initial.backend !== 'webgpu',
    'WebGPU is not available in this browser.',
  );

  expect(initial.backend).toBe(requestedBackend);
  if (requestedBackend === 'webgpu') expect(initial.fallback).toBeNull();
  expect(initial.state).toBe('ready');
  expect(initial.running).toBe(true);
  expect(initial.sceneName).toBe('Asset Showcase');
  expect(initial.assets).toMatchObject({
    assets: 4,
    templates: 4,
    instances: 4,
    downloads: 4,
    cacheHits: 0,
    parses: 4,
    failed: 0,
    cancelled: 0,
    pending: 0,
    animations: 2,
  });
  expect(initial.assets.cacheEntries).toBeGreaterThanOrEqual(4);
  expect(initial.stats.drawCalls).toBeGreaterThan(0);
  expect(initial.stats.triangles).toBeGreaterThan(0);
  expect(initial.badgeBackend).toBe(requestedBackend);
  expect(initial.badge).toContain(requestedBackend === 'webgpu' ? 'WebGPU' : 'WebGL2');
  expect(initial.meta).toEqual([
    '4 exhibits',
    '24 tris · 2 mats · 1 clip',
    '24 tris · 2 mats · 1 clip',
    '12 tris · 1 mat · KTX2',
    '12 tris · 1 mat · Draco',
  ]);
  expect(initial.telemetry).toContain('Downloads 4');
  expect(initial.telemetry).toContain('Cache hits 0');
  expect(initial.telemetry).toContain('Parses 4');
  expect(initial.telemetry).toContain('Instances 4');
  expect(initial.selected).toEqual(['true', 'false', 'false', 'false', 'false']);
  expect(initial.buttonsEnabled).toBe(true);
  expect(initial.clearDisabled).toBe(true);
  await expect(page.locator('#loader')).toBeHidden();
  await expect(page.locator('body')).toHaveAttribute('data-state', 'ready');

  const overview = await captureClip(page);
  const pixels = clipStats(overview);
  expect(pixels.mean).toBeGreaterThan(6);
  expect(pixels.variance).toBeGreaterThan(12);
  expect(pixels.distinctColors).toBeGreaterThan(20);

  await expect(page.locator('#tab-overview')).toHaveAttribute('tabindex', '0');
  await expect(page.locator('#tab-animated')).toHaveAttribute('tabindex', '-1');
  await page.locator('#tab-overview').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#tab-animated')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#tab-animated')).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.locator('#tab-draco')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#tab-draco')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.locator('#tab-overview')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#tab-overview')).toBeFocused();
  await page.waitForTimeout(700);

  await page.locator('#tab-ktx2').click();
  await expect(page.locator('#tab-ktx2')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#tab-overview')).toHaveAttribute('aria-selected', 'false');
  await page.waitForTimeout(900);
  const ktx2 = await captureClip(page);
  expect(meanAbsDiff(overview, ktx2)).toBeGreaterThan(8);
  expect(await page.evaluate(() => document.querySelector('#tab-ktx2')?.classList.contains('is-active'))).toBe(true);

  await page.locator('#tab-animated').click();
  await expect(page.locator('#tab-animated')).toHaveAttribute('aria-selected', 'true');
  await page.locator('#tab-external').click();
  await expect(page.locator('#tab-external')).toHaveAttribute('aria-selected', 'true');
  await page.locator('#tab-draco').click();
  await expect(page.locator('#tab-draco')).toHaveAttribute('aria-selected', 'true');
  await page.locator('#tab-overview').click();
  await expect(page.locator('#tab-overview')).toHaveAttribute('aria-selected', 'true');

  await page.locator('#clone-button').click();
  await page.locator('#clone-button').click();
  await page.locator('#clone-button').click();
  await expect
    .poll(async () => page.evaluate(() => window.__nexusShowcase!.nexus.assets.snapshot().instances))
    .toBe(7);
  await expect(page.locator('#clear-clones-button')).toBeEnabled();
  await page.locator('#clear-clones-button').click();
  await expect
    .poll(async () => page.evaluate(() => window.__nexusShowcase!.nexus.assets.snapshot().instances))
    .toBe(4);
  await expect(page.locator('#clear-clones-button')).toBeDisabled();

  await page.locator('#broken-button').click();
  await expect(page.locator('#toast')).toBeVisible();
  await expect(page.locator('#toast')).toHaveAttribute('role', 'alert');
  await expect(page.locator('#toast')).toHaveClass(/tone-error/);
  await expect(page.locator('#toast-title')).toContainText('ASSET_INVALID_FORMAT');
  await expect(page.locator('#toast-hint')).toContainText('truncated');
  await expect
    .poll(async () => page.evaluate(() => window.__nexusShowcase!.nexus.assets.snapshot().failed))
    .toBe(1);
  const afterBroken = await page.evaluate(() => window.__nexusShowcase!.nexus.assets.snapshot());
  expect(afterBroken.instances).toBe(4);
  expect(afterBroken.assets).toBe(4);
  await page.locator('#toast-dismiss').click();
  await expect(page.locator('#toast')).toBeHidden();

  await page.locator('#reload-button').click();
  await page.waitForFunction(
    () => {
      const showcase = window.__nexusShowcase;
      return (
        showcase?.state === 'ready' &&
        document.querySelector('#toast-title')?.textContent === 'Reloaded from cache' &&
        document.querySelector('#loader')?.hasAttribute('hidden') === true
      );
    },
    undefined,
    { timeout: 30_000 },
  );
  await expect(page.locator('#toast')).toHaveClass(/tone-success/);
  await expect(page.locator('#toast')).toHaveAttribute('role', 'status');
  await expect(page.locator('#toast-hint')).toContainText('0 network downloads');
  const afterReload = await page.evaluate(() => {
    const showcase = window.__nexusShowcase!;
    const nexus = showcase.nexus;
    return {
      assets: nexus.assets.snapshot(),
      meta: Array.from(document.querySelectorAll('.tab-meta')).map((node) => node.textContent),
      clearDisabled: (document.querySelector('#clear-clones-button') as HTMLButtonElement).disabled,
      frame: nexus.stats.snapshot().frames,
    };
  });
  expect(afterReload.assets.downloads).toBe(afterBroken.downloads);
  expect(afterReload.assets.parses).toBe(afterBroken.parses + 4);
  expect(afterReload.assets.cacheHits).toBeGreaterThanOrEqual(4);
  expect(afterReload.assets.assets).toBe(4);
  expect(afterReload.assets.instances).toBe(4);
  expect(afterReload.assets.failed).toBe(1);
  expect(afterReload.meta).toEqual(initial.meta);
  expect(afterReload.clearDisabled).toBe(true);
  await expect
    .poll(async () => page.evaluate(() => window.__nexusShowcase!.nexus.stats.snapshot().frames))
    .toBeGreaterThan(afterReload.frame);

  await page.locator('#bloom-button').click();
  await expect(page.locator('#bloom-button')).toHaveAttribute('aria-pressed', 'false');
  await expect
    .poll(async () =>
      page.evaluate(() => window.__nexusShowcase!.nexus.pipeline.snapshot().bloom.enabled),
    )
    .toBe(false);
  await page.locator('#bloom-button').click();
  await expect(page.locator('#bloom-button')).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () =>
      page.evaluate(() => window.__nexusShowcase!.nexus.pipeline.snapshot().bloom.enabled),
    )
    .toBe(true);

  await page.locator('#pause-button').click();
  await expect(page.locator('#pause-button')).toHaveText('Resume');
  await expect
    .poll(async () => page.evaluate(() => window.__nexusShowcase!.nexus.running))
    .toBe(false);
  await page.locator('#pause-button').click();
  await expect(page.locator('#pause-button')).toHaveText('Pause');
  await expect
    .poll(async () => page.evaluate(() => window.__nexusShowcase!.nexus.running))
    .toBe(true);

  await page.evaluate(() => window.__nexusShowcase!.dispose());
  await expect.poll(async () => page.evaluate(() => window.__nexusShowcase!.disposed)).toBe(true);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'disposed');
  await expect(page.locator('#telemetry')).toHaveText('Disposed');
  for (const selector of [
    '#pause-button',
    '#bloom-button',
    '#reload-button',
    '#clone-button',
    '#clear-clones-button',
    '#broken-button',
    '#tab-overview',
    '#tab-animated',
    '#tab-external',
    '#tab-ktx2',
    '#tab-draco',
  ]) {
    await expect(page.locator(selector)).toBeDisabled();
  }
  const disposedCode = await page.evaluate(() => {
    try {
      window.__nexusShowcase!.nexus.renderFrame(0);
      return 'none';
    } catch (error) {
      return (error as { code?: string }).code ?? 'unknown';
    }
  });
  expect(disposedCode).toBe('DISPOSED');
  expect(errors).toEqual([]);
}

test('showcase loads assets, focuses views, clones, rejects a broken file, and reloads from cache with WebGPU', async ({
  page,
}) => {
  await runShowcaseTest(page, 'webgpu');
});

test('showcase loads assets, focuses views, clones, rejects a broken file, and reloads from cache with WebGL2', async ({
  page,
}) => {
  await runShowcaseTest(page, 'webgl2');
});

test('showcase frames all exhibits and keeps tabs usable on narrow viewports', async ({
  page,
}) => {
  const errors = trackErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/showcase.html?backend=webgl2');
  await waitForShowcase(page);
  for (const selector of [
    '#tab-overview',
    '#tab-animated',
    '#tab-external',
    '#tab-ktx2',
    '#tab-draco',
  ]) {
    await expect(page.locator(selector)).toBeVisible();
  }
  await page.waitForTimeout(500);
  const portrait = await captureViewport(page);
  expect(brightPixels(portrait, 0, 130, 360, 500)).toBeGreaterThan(80);
  expect(brightPixels(portrait, 260, 390, 360, 500)).toBeGreaterThan(80);

  await page.locator('#tab-draco').click();
  await expect(page.locator('#tab-draco')).toHaveAttribute('aria-selected', 'true');
  await page.waitForTimeout(900);
  const focus = await captureViewport(page);
  expect(brightPixels(focus, 90, 300, 180, 480)).toBeGreaterThan(200);

  await page.setViewportSize({ width: 768, height: 1024 });
  await page.locator('#tab-overview').click();
  await expect(page.locator('#tab-overview')).toHaveAttribute('aria-selected', 'true');
  await page.waitForTimeout(900);
  const tablet = await captureViewport(page);
  expect(brightPixels(tablet, 0, 256, 430, 660)).toBeGreaterThan(150);
  expect(brightPixels(tablet, 512, 768, 430, 660)).toBeGreaterThan(150);
  expect(errors).toEqual([]);
});

test('showcase cleans up a failed startup load and recovers from the fatal reload button', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  let failDraco = true;
  await page.route('**/fixtures/valid/draco.glb', async (route) => {
    if (failDraco) {
      await route.abort('failed');
    } else {
      await route.continue();
    }
  });
  await page.goto('/showcase.html?backend=webgl2');
  await expect(page.locator('#fatal')).toBeVisible();
  await expect(page.locator('#fatal-message')).toContainText('draco.glb');
  await expect(page.locator('#fatal-reload')).toBeVisible();
  await expect.poll(async () => page.evaluate(() => window.__nexusShowcase?.state)).toBe('error');
  await expect(page.locator('#loader')).toBeHidden();
  const failed = await page.evaluate(() => {
    const showcase = window.__nexusShowcase!;
    return {
      disposed: showcase.disposed,
      assets: showcase.nexus.assets.snapshot(),
      live: document.querySelector('#live-stats')?.textContent ?? '',
    };
  });
  expect(failed.disposed).toBe(true);
  expect(failed.assets).toMatchObject({
    assets: 0,
    templates: 0,
    instances: 0,
    pending: 0,
    cacheEntries: 0,
  });
  expect(failed.live).toBe('Preparing scene…');
  await page.waitForTimeout(400);
  await expect(page.locator('#live-stats')).toHaveText('Preparing scene…');

  failDraco = false;
  await page.locator('#fatal-reload').click();
  await waitForShowcase(page);
  await expect(page.locator('#fatal')).toBeHidden();
  const recovered = await page.evaluate(() => ({
    state: window.__nexusShowcase!.state,
    assets: window.__nexusShowcase!.nexus.assets.snapshot(),
  }));
  expect(recovered.state).toBe('ready');
  expect(recovered.assets).toMatchObject({
    assets: 4,
    templates: 4,
    instances: 4,
    downloads: 4,
    failed: 0,
  });
  expect(pageErrors).toEqual([]);
});

test('showcase disposal during startup load stays clean', async ({ page }) => {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await page.route('**/fixtures/valid/draco.glb', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    try {
      await route.continue();
    } catch {
      // The request was cancelled by disposal.
    }
  });
  await page.goto('/showcase.html?backend=webgl2', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__nexusShowcase !== undefined, undefined, {
    timeout: 30_000,
  });
  await page.evaluate(() => window.__nexusShowcase!.dispose());
  await expect.poll(async () => page.evaluate(() => window.__nexusShowcase!.disposed)).toBe(true);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'disposed');
  await expect(page.locator('#loader')).toBeHidden();
  await page.waitForTimeout(1600);
  const after = await page.evaluate(() => {
    const showcase = window.__nexusShowcase!;
    return {
      state: showcase.state,
      disposed: showcase.disposed,
      fatalHidden: document.querySelector('#fatal')?.hasAttribute('hidden') ?? false,
      assets: showcase.nexus.assets.snapshot(),
      telemetry: document.querySelector('#telemetry')?.textContent ?? '',
      live: document.querySelector('#live-stats')?.textContent ?? '',
    };
  });
  expect(after.state).toBe('disposed');
  expect(after.disposed).toBe(true);
  expect(after.fatalHidden).toBe(true);
  expect(after.assets).toMatchObject({
    assets: 0,
    templates: 0,
    instances: 0,
    pending: 0,
    cacheEntries: 0,
  });
  expect(after.telemetry).toBe('Disposed');
  expect(after.live).toBe('Disposed');
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('demo asset panel links to the showcase', async ({ page }) => {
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
  await expect(page.locator('#showcase-link')).toBeVisible();
  await page.locator('#showcase-link').click();
  await expect(page).toHaveURL(/\/showcase\.html$/);
  await expect(page).toHaveTitle('Nexus3D Asset Showcase');
  await waitForShowcase(page);
  await expect(page.locator('#tab-overview')).toHaveAttribute('aria-selected', 'true');
  expect(errors).toEqual([]);
});
