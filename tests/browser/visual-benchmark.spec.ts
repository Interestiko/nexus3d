import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { BenchmarkHandle, BenchmarkSnapshot, BenchmarkViewId } from '../../demo/benchmark.js';

declare global {
  interface Window {
    __nexusVisualBenchmark?: BenchmarkHandle;
    __nexusVisualBenchmarkError?: string;
  }
}

type Backend = 'webgpu' | 'webgl2';

const SHOT_DIR = process.env['VISUAL_BENCHMARK_SHOTS'];
const SHOT_CLIP = { x: 0, y: 0, width: 960, height: 600 };
const VIEWS: readonly BenchmarkViewId[] = ['overview', 'desk', 'chair', 'machine', 'materials', 'character', 'creature', 'laboratory'];
const QUALITY_ORDER = ['low', 'medium', 'high', 'ultra', 'cinematic'] as const;

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function openBenchmark(page: Page, requested: Backend, query = ''): Promise<string[]> {
  const errors = trackErrors(page);
  const suffix = requested === 'webgl2' ? 'backend=webgl2' : '';
  const parts = [query, suffix].filter((part) => part !== '');
  await page.goto(`/benchmark.html${parts.length > 0 ? `?${parts.join('&')}` : ''}`);
  await page.waitForFunction(
    () => window.__nexusVisualBenchmark?.ready === true || window.__nexusVisualBenchmarkError !== undefined,
    undefined,
    { timeout: 120_000 },
  );
  const fatal = await page.evaluate(() => window.__nexusVisualBenchmarkError ?? null);
  expect(fatal).toBeNull();
  const backend = await page.evaluate(() => window.__nexusVisualBenchmark!.backend);
  test.skip(requested === 'webgpu' && backend !== 'webgpu', 'WebGPU is not available in this browser.');
  expect(backend).toBe(requested);
  return errors;
}

async function snapshot(page: Page): Promise<BenchmarkSnapshot> {
  return page.evaluate(() => window.__nexusVisualBenchmark!.snapshot());
}

async function waitFrames(page: Page, count = 3): Promise<void> {
  const start = await page.evaluate(() => window.__nexusVisualBenchmark!.snapshot().frames);
  await page.waitForFunction(
    ({ base, need }) => window.__nexusVisualBenchmark!.snapshot().frames >= base + need,
    { base: start, need: count },
    { timeout: 30_000 },
  );
}

async function waitView(page: Page, view: BenchmarkViewId): Promise<void> {
  await page.evaluate((wanted) => window.__nexusVisualBenchmark!.setView(wanted), view);
  await page.waitForFunction(
    (wanted) => {
      const handle = window.__nexusVisualBenchmark;
      return handle !== undefined && handle.snapshot().ready && handle.snapshot().view === wanted;
    },
    view,
    { timeout: 30_000 },
  );
  await page.evaluate(() => window.__nexusVisualBenchmark!.setView(window.__nexusVisualBenchmark!.snapshot().view));
  await waitFrames(page, 4);
  await page.waitForTimeout(140);
}

for (const backend of ['webgpu', 'webgl2'] as const) {
  test.describe(`${backend} visual benchmark`, () => {
    test('builds every benchmark zone and imports the skinned technician', async ({ page }) => {
      const errors = await openBenchmark(page, backend);
      const snap = await snapshot(page);
      expect(snap.ready).toBe(true);
      expect(snap.backend).toBe(backend);
      expect(snap.errors).toEqual([]);
      expect(snap.views).toEqual(VIEWS);
      expect(snap.zones.deskTriangles).toBeGreaterThan(1000);
      expect(snap.zones.chairTriangles).toBeGreaterThan(1000);
      expect(snap.zones.machineTriangles).toBeGreaterThan(1000);
      expect(snap.zones.sampleCount).toBe(14);
      expect(snap.zones.creatureBones).toBeGreaterThan(20);
      expect(snap.zones.creatureClips).toBeGreaterThanOrEqual(8);
      expect(snap.zones.labTriangles).toBeGreaterThan(1000);
      expect(snap.zones.labProps).toBeGreaterThan(5);
      const character = snap.zones.character;
      expect(character.bones).toBe(19);
      expect(character.skinnedMeshes).toBeGreaterThanOrEqual(1);
      expect(character.morphTargets).toBe(2);
      expect(character.clips).toContain('Idle');
      expect(character.clips).toContain('Walk');
      expect(character.clips).toContain('Run');
      expect(character.clips).toContain('Wave');
      expect(character.clip).toBe('Wave');
      expect(character.time).toBeGreaterThan(0.5);
      expect(character.morphWeights.length).toBe(2);
      expect(character.triangles).toBeGreaterThan(500);
      expect(snap.samples.map((sample) => sample.variant)).toEqual(
        expect.arrayContaining(['walnut', 'end-grain', 'brushed', 'anodized', 'leather', 'skin']),
      );
      await waitFrames(page, 3);
      const later = await snapshot(page);
      expect(later.frames).toBeGreaterThan(snap.frames);
      expect(later.errors).toEqual([]);
      expect(errors).toEqual([]);
    });

    test('switches views, applies every quality profile, and captures review shots', async ({ page }) => {
      test.setTimeout(180_000);
      const errors = await openBenchmark(page, backend);
      if (SHOT_DIR !== undefined) mkdirSync(SHOT_DIR, { recursive: true });
      for (const view of VIEWS) {
        await waitView(page, view);
        const snap = await snapshot(page);
        expect(snap.view).toBe(view);
        expect(snap.errors).toEqual([]);
        expect(snap.stats.triangles).toBeGreaterThan(500);
        if (SHOT_DIR !== undefined) {
          await page.screenshot({ path: join(SHOT_DIR, `${backend}-${view}.png`), clip: SHOT_CLIP });
        }
      }
      for (const profile of QUALITY_ORDER) {
        const report = await page.evaluate((wanted) => {
          const handle = window.__nexusVisualBenchmark!;
          handle.setQuality(wanted);
          return handle.snapshot();
        }, profile);
        expect(report.quality).toBe(profile);
        expect(report.errors).toEqual([]);
        const expected = report.profiles.find((entry) => entry.profile === profile);
        expect(expected).toBeDefined();
        expect(expected!.shadowMapSize).toBeGreaterThanOrEqual(512);
        expect(expected!.textureScale).toBeGreaterThan(0);
        await waitFrames(page, 2);
      }
      const finalSnap = await snapshot(page);
      expect(finalSnap.quality).toBe('cinematic');
      expect(finalSnap.errors).toEqual([]);
      expect(errors).toEqual([]);
    });

    test('disposes the benchmark cleanly from the public handle', async ({ page }) => {
      await openBenchmark(page, backend);
      await waitFrames(page, 2);
      const result = await page.evaluate(async () => {
        const handle = window.__nexusVisualBenchmark!;
        await handle.dispose();
        const snap = handle.snapshot();
        return { disposed: snap.disposed, ready: snap.ready, errors: snap.errors };
      });
      expect(result.disposed).toBe(true);
      expect(result.ready).toBe(false);
      expect(result.errors).toEqual([]);
    });
  });
}
