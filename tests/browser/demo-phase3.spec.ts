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

test('demo shows Phase 3 materials, environment, and tone mapping controls', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/?backend=webgl2');
  await waitForDemo(page);

  await expect(page).toHaveTitle('Nexus3D Phase 5');
  await expect(page.locator('#eyebrow')).toHaveText('Nexus3D · Phase 5');
  await expect(page.locator('#h1, h1')).toContainText('Asset pipeline');
  await expect(page.locator('#environment-select')).toHaveValue('studio');
  await expect(page.locator('#tone-mapping-select')).toHaveValue('aces');
  await expect(page.locator('#bloom-button')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#vignette-button')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#quality-select')).toHaveValue('high');

  const initial = await page.evaluate(() => {
    const demo = window.__nexusDemo!;
    return {
      environment: demo.scene.environment,
      materials: demo.nexus.materials.snapshot(),
      textures: demo.nexus.textures.snapshot(),
      toneMapping: demo.nexus.toneMapping.snapshot(),
      pipeline: demo.nexus.pipeline.snapshot(),
      objects: demo.scene.objects.list().map((object) => ({
        name: object.name,
        material: object.material?.name ?? null,
        type: object.material?.type ?? null,
        preset: object.material?.preset ?? null,
        custom: object.material?.custom ?? null,
      })),
    };
  });
  expect(initial.environment).toEqual({
    preset: 'studio',
    textureId: null,
    intensity: 0.65,
    rotation: 20,
  });
  expect(initial.materials).toMatchObject({
    materials: 4,
    builtIn: 3,
    custom: 1,
    cacheHits: 0,
    shaderCache: { entries: 0, compiled: 0, unsupported: 0, hits: 0 },
  });
  expect(initial.textures).toEqual({ count: 2, live: 2, procedural: 2, loaded: 0 });
  expect(initial.toneMapping).toEqual({ mode: 'aces', exposure: 1.1 });
  expect(initial.pipeline).toMatchObject({
    quality: 'high',
    active: true,
    bloom: { enabled: true, strength: 0.4, radius: 0.55, threshold: 0.85 },
    vignette: { enabled: true, strength: 0.25, softness: 0.4 },
  });
  expect(initial.objects).toEqual([
    {
      name: 'Floor',
      material: 'Tiled floor',
      type: 'standard',
      preset: null,
      custom: false,
    },
    {
      name: 'Glass sphere',
      material: 'Glass sphere material',
      type: 'physical',
      preset: 'glass',
      custom: false,
    },
    {
      name: 'Blue box',
      material: 'Blue glow',
      type: 'standard',
      preset: 'emissive',
      custom: false,
    },
    {
      name: 'Orange box',
      material: 'Sunset gradient',
      type: 'custom',
      preset: null,
      custom: true,
    },
  ]);

  await page.locator('#environment-select').selectOption('sunset');
  await expect
    .poll(async () => page.evaluate(() => window.__nexusDemo!.scene.environment))
    .toEqual({ preset: 'sunset', textureId: null, intensity: 0.65, rotation: 20 });
  await page.locator('#environment-select').selectOption('night');
  await expect
    .poll(async () => page.evaluate(() => window.__nexusDemo!.scene.environment?.preset))
    .toBe('night');

  await page.locator('#tone-mapping-select').selectOption('neutral');
  await expect
    .poll(async () => page.evaluate(() => window.__nexusDemo!.nexus.toneMapping.snapshot()))
    .toEqual({ mode: 'neutral', exposure: 1.1 });
  await page.locator('#tone-mapping-select').selectOption('agx');
  await expect
    .poll(async () => page.evaluate(() => window.__nexusDemo!.nexus.toneMapping.snapshot()))
    .toEqual({ mode: 'agx', exposure: 1.1 });

  await page.locator('#environment-select').selectOption('studio');
  await page.locator('#tone-mapping-select').selectOption('aces');

  const compile = await page.evaluate(async () => {
    const nx = window.__nexusDemo!.nexus;
    nx.stop();
    const first = await nx.materials.compile();
    const second = await nx.materials.compile();
    return {
      first,
      second,
      snapshot: nx.materials.snapshot(),
    };
  });
  expect(compile.first.backend).toBe('webgl2');
  expect(compile.first.results).toHaveLength(4);
  expect(compile.first.compiled).toBe(4);
  expect(compile.first.unsupported).toBe(0);
  expect(compile.first.results.every((entry) => entry.status === 'compiled')).toBe(true);
  expect(compile.first.results.every((entry) => entry.cached === false)).toBe(true);
  expect(compile.second.results.every((entry) => entry.cached === true)).toBe(true);
  expect(compile.snapshot.shaderCache).toEqual({
    backend: 'webgl2',
    entries: 4,
    compiled: 4,
    unsupported: 0,
    hits: 4,
  });

  await page.locator('#dispose-button').click();
  await expect.poll(async () => page.evaluate(() => window.__nexusDemo!.disposed)).toBe(true);
  await expect(page.locator('#environment-select')).toBeDisabled();
  await expect(page.locator('#tone-mapping-select')).toBeDisabled();
  await expect(page.locator('#quality-select')).toBeDisabled();

  const disposedState = await page.evaluate(() => {
    const demo = window.__nexusDemo!;
    return {
      environment: demo.scene.environment,
      materials: demo.nexus.materials.snapshot(),
      textures: demo.nexus.textures.snapshot(),
      disposed: demo.nexus.disposed,
    };
  });
  expect(disposedState.environment).toBeNull();
  expect(disposedState.materials.materials).toBe(0);
  expect(disposedState.textures).toEqual({ count: 2, live: 0, procedural: 0, loaded: 0 });
  expect(disposedState.disposed).toBe(true);
  expect(errors).toEqual([]);
});
