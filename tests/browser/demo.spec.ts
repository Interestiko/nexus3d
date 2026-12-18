import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PNG } from 'pngjs';
import type { PipelineOptions, PipelineState } from '../../src/index.js';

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

async function waitForDemo(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const demo = window.__nexusDemo;
      return demo?.ready === true && demo.nexus.stats.snapshot().frames > 2;
    },
    undefined,
    { timeout: 30_000 },
  );
}

async function centerPixels(page: Page): Promise<PixelStats> {
  const buffer = await page.screenshot({
    clip: { x: 280, y: 150, width: 400, height: 300 },
  });
  const png = PNG.sync.read(buffer);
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

async function expectRenderedFrame(page: Page): Promise<void> {
  const pixels = await centerPixels(page);
  expect(pixels.mean).toBeGreaterThan(3);
  expect(pixels.variance).toBeGreaterThan(8);
  expect(pixels.distinctColors).toBeGreaterThan(12);
}

test('renders a shadowed PBR scene with WebGPU', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/');
  await waitForDemo(page);

  const info = await page.evaluate(() => {
    const demo = window.__nexusDemo!;
    return {
      backend: demo.nexus.backend,
      fallback: demo.nexus.fallbackReason,
      running: demo.nexus.running,
      sceneName: demo.scene.name,
      counts: demo.getResourceCounts(),
      stats: demo.nexus.stats.snapshot(),
    };
  });

  test.skip(info.backend !== 'webgpu', 'WebGPU is not available in this browser.');

  expect(info.backend).toBe('webgpu');
  expect(info.fallback).toBeNull();
  expect(info.running).toBe(true);
  expect(info.sceneName).toBe('Studio');
  expect(info.counts).toEqual({
    scenes: 1,
    cameras: 1,
    lights: 2,
    objects: 4,
    particles: 1,
    resources: 8,
  });
  expect(info.stats.backend).toBe('webgpu');
  expect(info.stats.drawCalls).toBeGreaterThan(0);
  expect(info.stats.triangles).toBeGreaterThan(0);
  expect(info.stats.memory.totalBytes).toBeGreaterThan(0);
  await expect(page.locator('#backend-badge')).toHaveText('WebGPU');
  await expect(page.locator('#backend-badge')).toHaveAttribute('data-backend', 'webgpu');
  await expect(page.locator('#fallback-note')).toBeHidden();
  await expectRenderedFrame(page);
  expect(errors).toEqual([]);
});

test('renders with forced WebGL2', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/?backend=webgl2');
  await waitForDemo(page);

  const info = await page.evaluate(() => {
    const demo = window.__nexusDemo!;
    return {
      backend: demo.nexus.backend,
      fallback: demo.nexus.fallbackReason,
      counts: demo.getResourceCounts(),
      stats: demo.nexus.stats.snapshot(),
    };
  });

  expect(info.backend).toBe('webgl2');
  expect(info.fallback).toBeNull();
  expect(info.counts).toEqual({
    scenes: 1,
    cameras: 1,
    lights: 2,
    objects: 4,
    particles: 1,
    resources: 8,
  });
  expect(info.stats.backend).toBe('webgl2');
  expect(info.stats.drawCalls).toBeGreaterThan(0);
  expect(info.stats.triangles).toBeGreaterThan(0);
  await expect(page.locator('#backend-badge')).toHaveText('WebGL2');
  await expect(page.locator('#backend-badge')).toHaveAttribute('data-backend', 'webgl2');
  await expect(page.locator('#fallback-note')).toBeHidden();
  await expectRenderedFrame(page);
  expect(errors).toEqual([]);
});

test('falls back to WebGL2 when WebGPU is unavailable', async ({ page }) => {
  const errors = trackErrors(page);
  await page.addInitScript(() => {
    try {
      Object.defineProperty(Navigator.prototype, 'gpu', {
        get: () => undefined,
        configurable: true,
      });
    } catch {
      // The instance override below is enough when the prototype is locked.
    }
    Object.defineProperty(navigator, 'gpu', {
      value: undefined,
      configurable: true,
    });
  });
  await page.goto('/');
  await waitForDemo(page);

  const info = await page.evaluate(() => {
    const demo = window.__nexusDemo!;
    return {
      backend: demo.nexus.backend,
      fallback: demo.nexus.fallbackReason,
      stats: demo.nexus.stats.snapshot(),
    };
  });

  expect(info.backend).toBe('webgl2');
  expect(info.fallback).toContain('WebGPU');
  expect(info.stats.backend).toBe('webgl2');
  expect(info.stats.drawCalls).toBeGreaterThan(0);
  await expect(page.locator('#backend-badge')).toHaveText('WebGL2');
  await expect(page.locator('#fallback-note')).toBeVisible();
  await expect(page.locator('#fallback-note')).toContainText('WebGPU');
  await expectRenderedFrame(page);
  expect(errors).toEqual([]);
});

for (const requestedBackend of ['webgpu', 'webgl2'] as const) {
  test(`resizes the renderer with the canvas (${requestedBackend})`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(requestedBackend === 'webgl2' ? '/?backend=webgl2' : '/');
    await waitForDemo(page);

    const backend = await page.evaluate(() => {
      const demo = window.__nexusDemo!;
      const events: unknown[] = [];
      demo.nexus.on('resize', (event) => {
        events.push(event);
      });
      (window as Window & { __resizeEvents?: unknown[] }).__resizeEvents = events;
      return demo.nexus.backend;
    });

    test.skip(
      requestedBackend === 'webgpu' && backend !== 'webgpu',
      'WebGPU is not available in this browser.',
    );

    await page.setViewportSize({ width: 800, height: 500 });
    await expect
      .poll(async () => page.evaluate(() => window.__nexusDemo!.nexus.stats.snapshot()))
      .toMatchObject({ width: 800, height: 500 });

    const events = await page.evaluate(
      () => (window as Window & { __resizeEvents?: unknown[] }).__resizeEvents ?? [],
    );
    expect(events).toContainEqual(expect.objectContaining({ width: 800, height: 500 }));
    await expectRenderedFrame(page);
    expect(errors).toEqual([]);
  });
}

interface ShadowDiff {
  changedPixels: number;
  maxDifference: number;
}

async function shadowDifference(page: Page): Promise<ShadowDiff> {
  async function renderScene(castShadow: boolean): Promise<Buffer> {
    await page.evaluate((enabled) => {
      const demo = window.__nexusDemo!;
      demo.nexus.stop();
      const scene = demo.nexus.scenes.create({
        name: enabled ? 'Shadow test' : 'No-shadow test',
        background: '#000000',
      });
      scene.cameras.add({ fov: 45, position: [0, 6, 8], lookAt: [0, 0.5, 0] });
      scene.lights.add({
        type: 'directional',
        intensity: 4,
        position: [3, 6, 2],
        target: [0, 0, 0],
        castShadow: enabled,
        shadowMapSize: 1024,
        shadowCameraSize: 6,
      });
      scene.objects.add({
        geometry: { type: 'plane', width: 20, height: 20 },
        rotation: [-90, 0, 0],
        material: { color: '#888888', roughness: 1, metalness: 0 },
        castShadow: false,
        receiveShadow: true,
      });
      scene.objects.add({
        geometry: { type: 'sphere', radius: 1 },
        position: [0, 1, 0],
        material: { color: '#888888', roughness: 1, metalness: 0 },
        castShadow: true,
        receiveShadow: true,
      });
      demo.nexus.scenes.setActive(scene);
      demo.nexus.renderFrame(1 / 60);
    }, castShadow);
    return page.screenshot({ clip: { x: 280, y: 150, width: 400, height: 300 } });
  }

  const withShadow = PNG.sync.read(await renderScene(true));
  const withoutShadow = PNG.sync.read(await renderScene(false));
  let changedPixels = 0;
  let maxDifference = 0;
  for (let i = 0; i < withShadow.data.length; i += 4) {
    const difference = Math.max(
      Math.abs((withShadow.data[i] ?? 0) - (withoutShadow.data[i] ?? 0)),
      Math.abs((withShadow.data[i + 1] ?? 0) - (withoutShadow.data[i + 1] ?? 0)),
      Math.abs((withShadow.data[i + 2] ?? 0) - (withoutShadow.data[i + 2] ?? 0)),
    );
    if (difference > 8) changedPixels += 1;
    if (difference > maxDifference) maxDifference = difference;
  }
  return { changedPixels, maxDifference };
}

test('renders cast shadows on the floor', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/');
  await waitForDemo(page);

  const diff = await shadowDifference(page);
  expect(diff.maxDifference).toBeGreaterThan(30);
  expect(diff.changedPixels).toBeGreaterThan(500);
  expect(errors).toEqual([]);
});

test('pauses, resumes, and disposes cleanly', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/?backend=webgl2');
  await waitForDemo(page);

  await page.locator('#pause-button').click();
  await expect(page.locator('#pause-button')).toHaveText('Resume');
  await expect.poll(async () => page.evaluate(() => window.__nexusDemo!.nexus.running)).toBe(false);
  const pausedFrames = await page.evaluate(
    () => window.__nexusDemo!.nexus.stats.snapshot().frames,
  );
  await page.waitForTimeout(200);
  const laterFrames = await page.evaluate(
    () => window.__nexusDemo!.nexus.stats.snapshot().frames,
  );
  expect(laterFrames).toBeLessThanOrEqual(pausedFrames + 1);

  await page.locator('#pause-button').click();
  await expect(page.locator('#pause-button')).toHaveText('Pause');
  await expect
    .poll(async () => page.evaluate(() => window.__nexusDemo!.nexus.stats.snapshot().frames))
    .toBeGreaterThan(laterFrames + 2);

  await expect
    .poll(async () => page.evaluate(() => window.__nexusDemo!.getResourceCounts().resources))
    .toBe(8);
  await page.locator('#dispose-button').click();
  await expect.poll(async () => page.evaluate(() => window.__nexusDemo!.disposed)).toBe(true);
  await expect(page.locator('#status')).toHaveText('Disposed');

  const finalState = await page.evaluate(async () => {
    const demo = window.__nexusDemo!;
    const before = demo.getResourceCounts();
    await demo.nexus.dispose();
    return {
      before,
      after: demo.getResourceCounts(),
      disposed: demo.nexus.disposed,
      running: demo.nexus.running,
      scenes: demo.nexus.scenes.list().length,
      activeScene: demo.nexus.scenes.active,
      sceneDisposed: demo.scene.disposed,
    };
  });

  expect(finalState).toEqual({
    before: { scenes: 0, cameras: 0, lights: 0, objects: 0, particles: 0, resources: 0 },
    after: { scenes: 0, cameras: 0, lights: 0, objects: 0, particles: 0, resources: 0 },
    disposed: true,
    running: false,
    scenes: 0,
    activeScene: null,
    sceneDisposed: true,
  });
  expect(errors).toEqual([]);
});

interface LumaImage {
  data: Float64Array;
  width: number;
  height: number;
  mean: number;
}

function toLuma(buffer: Buffer): LumaImage {
  const png = PNG.sync.read(buffer);
  const data = new Float64Array(png.width * png.height);
  let sum = 0;
  for (let i = 0, pixel = 0; i < png.data.length; i += 4, pixel += 1) {
    const luma =
      0.2126 * (png.data[i] ?? 0) +
      0.7152 * (png.data[i + 1] ?? 0) +
      0.0722 * (png.data[i + 2] ?? 0);
    data[pixel] = luma;
    sum += luma;
  }
  return { data, width: png.width, height: png.height, mean: sum / data.length };
}

async function clipLuma(
  page: Page,
  clip: { x: number; y: number; width: number; height: number },
): Promise<LumaImage> {
  return toLuma(await page.screenshot({ clip }));
}

function imageDifference(
  a: LumaImage,
  b: LumaImage,
): { changedPixels: number; meanDifference: number; maxDifference: number } {
  if (a.width !== b.width || a.height !== b.height || a.data.length !== b.data.length) {
    throw new Error('Cannot compare images with different sizes.');
  }
  let changedPixels = 0;
  let sumDifference = 0;
  let maxDifference = 0;
  for (let i = 0; i < a.data.length; i += 1) {
    const difference = Math.abs((a.data[i] ?? 0) - (b.data[i] ?? 0));
    if (difference > 4) changedPixels += 1;
    sumDifference += difference;
    if (difference > maxDifference) maxDifference = difference;
  }
  return { changedPixels, meanDifference: sumDifference / a.data.length, maxDifference };
}

async function configureAndRender(page: Page, options: PipelineOptions): Promise<void> {
  await page.evaluate((pipelineOptions) => {
    const nx = window.__nexusDemo!.nexus;
    if (nx.running) nx.stop();
    nx.pipeline.configure(pipelineOptions);
    // Freeze demo rotation so pixel comparisons see only pipeline changes.
    nx.renderFrame(0);
  }, options);
  await page.waitForTimeout(120);
}

async function pipelineState(page: Page): Promise<PipelineState> {
  return page.evaluate(() => window.__nexusDemo!.nexus.pipeline.snapshot());
}

for (const requestedBackend of ['webgpu', 'webgl2'] as const) {
  test(`renders bloom, vignette, and quality presets (${requestedBackend})`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(requestedBackend === 'webgl2' ? '/?backend=webgl2' : '/');
    await waitForDemo(page);
    const backend = await page.evaluate(() => window.__nexusDemo!.nexus.backend);

    test.skip(
      requestedBackend === 'webgpu' && backend !== 'webgpu',
      'WebGPU is not available in this browser.',
    );

    expect(backend).toBe(requestedBackend);
    expect(await pipelineState(page)).toMatchObject({
      quality: 'high',
      renderScale: 1,
      active: true,
      effects: ['ao', 'fog', 'bloom', 'colorGrading', 'antiAliasing'],
      bloom: {
        enabled: true,
        strength: 0.4,
        radius: 0.55,
        threshold: 0.85,
        resolutionScale: 0.5,
        fallback: false,
        fallbackActive: false,
      },
      vignette: { enabled: true, strength: 0.25, softness: 0.4 },
      ao: { enabled: true, fallback: false, fallbackActive: false },
      fog: { enabled: true, fallback: false, fallbackActive: false },
      colorGrading: { enabled: true, fallback: false, fallbackActive: false },
      antiAliasing: { enabled: true, mode: 'smaa', fallback: false, fallbackActive: false },
    });
    await expect(page.locator('#bloom-button')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#vignette-button')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#ao-button')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#ssr-button')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#gi-button')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#fog-button')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#dof-button')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#grading-button')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#aa-button')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#particles-button')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#fallback-button')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#quality-select')).toHaveValue('high');

    const center = { x: 280, y: 150, width: 400, height: 300 };
    const edge = { x: 840, y: 240, width: 110, height: 140 };

    // Particles animate from wall-clock shader time; turn them off for stable pixel comparisons.
    await page.locator('#particles-button').click();
    await expect(page.locator('#particles-button')).toHaveAttribute('aria-pressed', 'false');

    await configureAndRender(page, {
      quality: 'high',
      bloom: false,
      vignette: false,
      ao: false,
      fog: false,
      colorGrading: false,
      antiAliasing: false,
    });
    expect(await pipelineState(page)).toMatchObject({
      quality: 'high',
      renderScale: 1,
      active: false,
      bloom: { enabled: false },
      vignette: { enabled: false },
    });
    const directCenter = await clipLuma(page, center);
    const directEdge = await clipLuma(page, edge);
    expect(directCenter.mean).toBeGreaterThan(10);

    await configureAndRender(page, {
      quality: 'high',
      bloom: { enabled: true, strength: 0.65, radius: 0.55, threshold: 0.55 },
      vignette: false,
    });
    expect((await pipelineState(page)).active).toBe(true);
    const bloomCenter = await clipLuma(page, center);
    const bloomDiff = imageDifference(directCenter, bloomCenter);
    expect(bloomCenter.mean).toBeGreaterThan(directCenter.mean + 5);
    expect(bloomDiff.changedPixels).toBeGreaterThan(5000);

    await configureAndRender(page, {
      quality: 'high',
      bloom: false,
      vignette: { enabled: true, strength: 0.85, softness: 0.15 },
    });
    const vignetteEdge = await clipLuma(page, edge);
    const vignetteDiff = imageDifference(directEdge, vignetteEdge);
    expect(vignetteEdge.mean).toBeLessThan(directEdge.mean - 2);
    expect(vignetteDiff.changedPixels).toBeGreaterThan(3000);

    await configureAndRender(page, {
      quality: 'high',
      bloom: false,
      vignette: { enabled: true, strength: 0.85, softness: 1 },
    });
    const softEdge = await clipLuma(page, edge);
    const softCenter = await clipLuma(page, center);
    expect(Math.abs(softEdge.mean - directEdge.mean)).toBeLessThan(1);
    expect(Math.abs(softCenter.mean - directCenter.mean)).toBeLessThan(1);

    await configureAndRender(page, { quality: 'low', bloom: false, vignette: false });
    expect(await pipelineState(page)).toMatchObject({
      quality: 'low',
      renderScale: 0.75,
      active: true,
      bloom: { resolutionScale: 0.25 },
    });
    const lowCenter = await clipLuma(page, center);
    const qualityDiff = imageDifference(directCenter, lowCenter);
    expect(lowCenter.mean).toBeGreaterThan(10);
    expect(qualityDiff.changedPixels).toBeGreaterThan(200);
    expect(qualityDiff.maxDifference).toBeGreaterThan(10);

    await configureAndRender(page, {
      quality: 'medium',
      bloom: { enabled: true },
      vignette: { enabled: true },
    });
    expect(await pipelineState(page)).toMatchObject({
      quality: 'medium',
      renderScale: 0.9,
      active: true,
      bloom: { enabled: true, strength: 0.65, resolutionScale: 0.35 },
      vignette: { enabled: true, strength: 0.85, softness: 1 },
    });
    const combinedCenter = await clipLuma(page, center);
    expect(combinedCenter.mean).toBeGreaterThan(10);

    await page.evaluate(() => {
      const demo = window.__nexusDemo!;
      const camera = demo.scene.cameras.add({
        fov: 35,
        position: [-4, 2, 6],
        lookAt: [0, 1, 0],
      });
      demo.scene.cameras.setActive(camera);
      demo.nexus.renderFrame(1 / 60);
    });
    await page.waitForTimeout(120);
    const switchedCamera = await clipLuma(page, center);
    expect(imageDifference(combinedCenter, switchedCamera).changedPixels).toBeGreaterThan(1000);

    await expect(page.locator('#error-overlay')).toBeHidden();
    expect(errors).toEqual([]);
  });
}

test('matches vignette darkening across WebGPU and WebGL2', async ({ page, context }) => {
  const errors = trackErrors(page);
  await page.goto('/');
  await waitForDemo(page);
  const backend = await page.evaluate(() => window.__nexusDemo!.nexus.backend);
  test.skip(backend !== 'webgpu', 'WebGPU is not available in this browser.');

  const webglPage = await context.newPage();
  const webglErrors = trackErrors(webglPage);
  await webglPage.goto('/?backend=webgl2');
  await waitForDemo(webglPage);
  const webglBackend = await webglPage.evaluate(() => window.__nexusDemo!.nexus.backend);
  expect(webglBackend).toBe('webgl2');

  const edge = { x: 840, y: 240, width: 110, height: 140 };
  async function edgeRatio(target: Page): Promise<number> {
    await configureAndRender(target, {
      quality: 'high',
      bloom: false,
      vignette: false,
      ao: false,
      fog: false,
      colorGrading: false,
      antiAliasing: false,
    });
    const direct = await clipLuma(target, edge);
    await configureAndRender(target, {
      quality: 'high',
      bloom: false,
      vignette: { enabled: true, strength: 0.85, softness: 0.15 },
    });
    const vignette = await clipLuma(target, edge);
    return vignette.mean / direct.mean;
  }

  const webgpuRatio = await edgeRatio(page);
  const webgl2Ratio = await edgeRatio(webglPage);
  expect(webgpuRatio).toBeLessThan(0.75);
  expect(webgl2Ratio).toBeLessThan(0.75);
  expect(Math.abs(webgpuRatio - webgl2Ratio)).toBeLessThan(0.05);
  await webglPage.close();
  expect(errors).toEqual([]);
  expect(webglErrors).toEqual([]);
});

test('demo pipeline controls update state and lock after dispose', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/?backend=webgl2');
  await waitForDemo(page);

  await expect(page.locator('#bloom-button')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#bloom-button').click();
  await expect(page.locator('#bloom-button')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await pipelineState(page)).bloom.enabled).toBe(false);

  await page.locator('#vignette-button').click();
  await expect(page.locator('#vignette-button')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await pipelineState(page)).vignette.enabled).toBe(false);

  for (const effectButton of ['ao-button', 'fog-button', 'grading-button', 'aa-button']) {
    await page.locator(`#${effectButton}`).click();
    await expect(page.locator(`#${effectButton}`)).toHaveAttribute('aria-pressed', 'false');
  }
  expect(await pipelineState(page)).toMatchObject({
    effects: [],
    ao: { enabled: false },
    fog: { enabled: false },
    colorGrading: { enabled: false },
    antiAliasing: { enabled: false },
  });

  await page.locator('#particles-button').click();
  await expect(page.locator('#particles-button')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => page.evaluate(() => window.__nexusDemo!.particles.enabled)).toBe(false);

  await page.locator('#quality-select').selectOption('medium');
  await expect.poll(async () => (await pipelineState(page)).quality).toBe('medium');
  expect(await pipelineState(page)).toMatchObject({
    quality: 'medium',
    renderScale: 0.9,
    active: true,
    bloom: { enabled: false, resolutionScale: 0.35 },
    vignette: { enabled: false },
  });

  await page.locator('#quality-select').selectOption('high');
  await expect.poll(async () => (await pipelineState(page)).quality).toBe('high');
  expect(await pipelineState(page)).toMatchObject({
    quality: 'high',
    renderScale: 1,
    active: false,
    bloom: { resolutionScale: 0.5 },
  });

  await page.locator('#bloom-button').click();
  await expect(page.locator('#bloom-button')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await pipelineState(page)).active).toBe(true);

  await page.locator('#fallback-button').click();
  await expect(page.locator('#fallback-button')).toHaveAttribute('aria-pressed', 'true');
  expect(await pipelineState(page)).toMatchObject({
    bloom: { enabled: true, fallback: true, fallbackActive: true },
    ao: { fallback: true },
  });
  await page.locator('#fallback-button').click();
  await expect(page.locator('#fallback-button')).toHaveAttribute('aria-pressed', 'false');
  expect((await pipelineState(page)).bloom.fallbackActive).toBe(false);

  await page.locator('#dispose-button').click();
  await expect.poll(async () => page.evaluate(() => window.__nexusDemo!.disposed)).toBe(true);
  await expect(page.locator('#bloom-button')).toBeDisabled();
  await expect(page.locator('#vignette-button')).toBeDisabled();
  await expect(page.locator('#ao-button')).toBeDisabled();
  await expect(page.locator('#particles-button')).toBeDisabled();
  await expect(page.locator('#fallback-button')).toBeDisabled();
  await expect(page.locator('#quality-select')).toBeDisabled();

  const code = await page.evaluate(() => {
    try {
      window.__nexusDemo!.nexus.pipeline.configure({ quality: 'low' });
      return null;
    } catch (error) {
      return (error as { code?: string }).code ?? 'unknown';
    }
  });
  expect(code).toBe('DISPOSED');
  expect(errors).toEqual([]);
});

test('demo loads and unloads an asset and disables asset controls after dispose', async ({
  page,
}) => {
  const errors = trackErrors(page);
  await page.goto('/?backend=webgl2');
  await waitForDemo(page);

  const before = await page.evaluate(() => ({
    counts: window.__nexusDemo!.getResourceCounts(),
    materials: window.__nexusDemo!.nexus.materials.snapshot().materials,
    assets: window.__nexusDemo!.nexus.assets.snapshot(),
  }));
  expect(before.counts.resources).toBe(8);
  expect(before.assets.assets).toBe(0);
  await expect(page.locator('#load-glb-button')).toBeEnabled();
  await expect(page.locator('#unload-asset-button')).toBeDisabled();

  await page.locator('#load-glb-button').click();
  await expect
    .poll(async () => page.evaluate(() => window.__nexusDemo!.getAsset() !== null))
    .toBe(true);
  await expect(page.locator('#asset-status')).toContainText('animated');
  await expect(page.locator('#asset-status')).toContainText('2 meshes');
  await expect(page.locator('#unload-asset-button')).toBeEnabled();

  const loaded = await page.evaluate(() => {
    const demo = window.__nexusDemo!;
    return {
      counts: demo.getResourceCounts(),
      materials: demo.nexus.materials.snapshot().materials,
      assets: demo.nexus.assets.snapshot(),
      assetName: demo.getAsset()?.name ?? null,
      activeAnimation: demo.getAssetInstance()?.activeAnimation ?? null,
    };
  });
  expect(loaded.assetName).toBe('animated');
  expect(loaded.activeAnimation).toBe('Spin');
  expect(loaded.counts.resources).toBe(before.counts.resources + 1);
  expect(loaded.materials).toBe(before.materials + 2);
  expect(loaded.assets).toMatchObject({
    assets: 1,
    templates: 1,
    instances: 1,
    downloads: 1,
    parses: 1,
    pending: 0,
  });

  await page.locator('#unload-asset-button').click();
  await expect(page.locator('#asset-status')).toHaveText('No asset loaded');
  const unloaded = await page.evaluate(() => ({
    counts: window.__nexusDemo!.getResourceCounts(),
    materials: window.__nexusDemo!.nexus.materials.snapshot().materials,
    assets: window.__nexusDemo!.nexus.assets.snapshot(),
    asset: window.__nexusDemo!.getAsset(),
  }));
  expect(unloaded.counts).toEqual(before.counts);
  expect(unloaded.materials).toBe(before.materials);
  expect(unloaded.asset).toBeNull();
  expect(unloaded.assets).toMatchObject({
    assets: 0,
    templates: 0,
    instances: 0,
    geometries: 0,
    materials: 0,
    textures: 0,
    pending: 0,
  });

  await page.locator('#load-gltf-button').click();
  await expect
    .poll(async () => page.evaluate(() => window.__nexusDemo!.getAsset()?.name ?? null))
    .toBe('scene');
  await expect(page.locator('#asset-status')).toContainText('scene');
  await expect(page.locator('#asset-status')).toContainText('2 meshes');
  await page.locator('#unload-asset-button').click();
  await expect(page.locator('#asset-status')).toHaveText('No asset loaded');

  await page.locator('#load-compressed-button').click();
  await expect
    .poll(async () => page.evaluate(() => window.__nexusDemo!.getAsset()?.name ?? null))
    .toBe('compressed');
  await expect(page.locator('#asset-status')).toContainText('compressed');
  await expect(page.locator('#asset-status')).toContainText('1 meshes');
  const compressed = await page.evaluate(() => {
    const demo = window.__nexusDemo!;
    return {
      compressedTextures: demo.getAsset()?.stats.compressedTextures ?? 0,
      counts: demo.getResourceCounts(),
      materials: demo.nexus.materials.snapshot().materials,
    };
  });
  expect(compressed.compressedTextures).toBe(1);
  expect(compressed.counts.objects).toBe(before.counts.objects);
  expect(compressed.counts.resources).toBe(before.counts.resources + 1);
  expect(compressed.materials).toBe(before.materials + 1);
  await page.locator('#unload-asset-button').click();
  await expect(page.locator('#asset-status')).toHaveText('No asset loaded');
  const finalUnloaded = await page.evaluate(() => ({
    counts: window.__nexusDemo!.getResourceCounts(),
    materials: window.__nexusDemo!.nexus.materials.snapshot().materials,
    assets: window.__nexusDemo!.nexus.assets.snapshot(),
  }));
  expect(finalUnloaded.counts).toEqual(before.counts);
  expect(finalUnloaded.materials).toBe(before.materials);
  expect(finalUnloaded.assets).toMatchObject({
    assets: 0,
    templates: 0,
    instances: 0,
    geometries: 0,
    materials: 0,
    textures: 0,
    pending: 0,
  });

  await page.locator('#dispose-button').click();
  await expect.poll(async () => page.evaluate(() => window.__nexusDemo!.disposed)).toBe(true);
  for (const id of [
    '#load-glb-button',
    '#load-gltf-button',
    '#load-compressed-button',
    '#unload-asset-button',
  ]) {
    await expect(page.locator(id)).toBeDisabled();
  }
  expect(errors).toEqual([]);
});
