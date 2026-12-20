import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import type { FidelityHandle, FidelityMode, FidelitySnapshot } from '../../demo/fidelity.js';

declare global {
  interface Window {
    __nexusFidelity?: FidelityHandle;
    __nexusFidelityError?: string;
  }
}

type Backend = 'webgpu' | 'webgl2';

const SHOT_DIR = process.env['FIDELITY_SHOTS'];
const SHOT_CLIP = { x: 0, y: 0, width: 960, height: 600 };

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function assertBackend(page: Page, requested: Backend): Promise<void> {
  const error = await page.evaluate(() => window.__nexusFidelityError ?? null);
  expect(error).toBeNull();
  const backend = await page.evaluate(() => window.__nexusFidelity!.backend);
  test.skip(requested === 'webgpu' && backend !== 'webgpu', 'WebGPU is not available in this browser.');
  expect(backend).toBe(requested);
}

async function openShowcase(page: Page, requested: Backend, query = ''): Promise<string[]> {
  const errors = trackErrors(page);
  const suffix = requested === 'webgl2' ? 'backend=webgl2' : '';
  const parts = [query, suffix].filter((part) => part !== '');
  await page.goto(`/fidelity.html${parts.length > 0 ? `?${parts.join('&')}` : ''}`);
  await page.waitForFunction(
    () => window.__nexusFidelity?.ready === true || window.__nexusFidelityError !== undefined,
    undefined,
    { timeout: 90_000 },
  );
  await assertBackend(page, requested);
  return errors;
}

async function snapshot(page: Page): Promise<FidelitySnapshot> {
  return page.evaluate(() => window.__nexusFidelity!.snapshot());
}

async function waitMode(page: Page, mode: FidelityMode, quality?: string): Promise<void> {
  await page.waitForFunction(
    ({ wantedMode, wantedQuality }) => {
      const handle = window.__nexusFidelity;
      if (handle === undefined || handle.disposed) return false;
      const snap = handle.snapshot();
      return (
        snap.ready &&
        snap.mode === wantedMode &&
        snap.active[wantedMode] === true &&
        (wantedQuality === undefined || snap.quality === wantedQuality)
      );
    },
    { wantedMode: mode, wantedQuality: quality },
    { timeout: 60_000 },
  );
  await page.waitForTimeout(180);
}

async function waitFrames(page: Page, count = 2): Promise<void> {
  const start = await page.evaluate(() => window.__nexusFidelity!.snapshot().frames);
  await page.waitForFunction(
    ({ base, need }) => window.__nexusFidelity!.snapshot().frames >= base + need,
    { base: start, need: count },
    { timeout: 20_000 },
  );
}

function imageStats(png: PNG): { mean: number; sd: number } {
  const total = png.width * png.height;
  let sum = 0;
  let sumSquares = 0;
  for (let index = 0; index < total; index += 1) {
    const offset = index * 4;
    const luma =
      0.2126 * png.data[offset]! + 0.7152 * png.data[offset + 1]! + 0.0722 * png.data[offset + 2]!;
    sum += luma;
    sumSquares += luma * luma;
  }
  const mean = sum / total;
  return { mean, sd: Math.sqrt(Math.max(0, sumSquares / total - mean * mean)) };
}

async function captureShot(page: Page, backend: Backend, mode: FidelityMode): Promise<PNG> {
  const buffer = await page.screenshot(
    SHOT_DIR === undefined
      ? { clip: SHOT_CLIP }
      : { clip: SHOT_CLIP, path: join(SHOT_DIR, `${backend}-${mode}.png`) },
  );
  return PNG.sync.read(buffer);
}

for (const backend of ['webgpu', 'webgl2'] as const) {
  test.describe(`High-fidelity showcase (${backend})`, () => {
    test('every mode renders real geometry and exhibits its runtime behavior', async ({ page }) => {
      test.setTimeout(300_000);
      if (SHOT_DIR !== undefined) mkdirSync(SHOT_DIR, { recursive: true });
      const errors = await openShowcase(page, backend);
      await waitFrames(page);

      // 1. Furniture close-up.
      let snap = await snapshot(page);
      expect(snap.mode).toBe('furniture');
      expect(snap.active['furniture']).toBe(true);
      expect(snap.views).toEqual(['hero', 'tabletop', 'drawers', 'joinery']);
      expect(snap.details.furniture).toBeDefined();
      const furniture = snap.details.furniture!;
      expect(furniture.quality).toBe('high');
      expect(furniture.deskTriangles).toBeGreaterThan(5000);
      expect(furniture.deskParts).toBeGreaterThanOrEqual(40);
      expect(furniture.deskFasteners).toBeGreaterThanOrEqual(4);
      expect(furniture.chairTriangles).toBeGreaterThan(2000);
      expect(furniture.decalCount).toBeGreaterThanOrEqual(2);
      let png = await captureShot(page, backend, 'furniture');
      let stats = imageStats(png);
      expect(stats.mean).toBeGreaterThan(6);
      expect(stats.sd).toBeGreaterThan(12);
      const heroCamera = snap.camera.position;
      await page.evaluate(() => window.__nexusFidelity!.setView('drawers'));
      snap = await snapshot(page);
      expect(snap.view).toBe('drawers');
      expect(snap.camera.position).not.toEqual(heroCamera);

      // 2. Machine mode with live crank-slider animation.
      await page.evaluate(() => window.__nexusFidelity!.setMode('machine'));
      await waitMode(page, 'machine');
      await page.evaluate(() => window.__nexusFidelity!.setView('mechanism'));
      snap = await snapshot(page);
      expect(snap.active['machine']).toBe(true);
      const machineBefore = snap.details.machine!;
      expect(machineBefore.machineTriangles).toBeGreaterThan(6000);
      expect(machineBefore.movingParts).toBe(3);
      expect(machineBefore.decalCount).toBeGreaterThanOrEqual(3);
      await page.evaluate(() => window.__nexusFidelity!.step(0.45));
      const machineAfter = await snapshot(page);
      const machineMotion = machineAfter.details.machine!;
      expect(Math.abs(machineMotion.wheelDegrees - machineBefore.wheelDegrees)).toBeGreaterThan(5);
      expect(Math.abs(machineMotion.sliderX - machineBefore.sliderX)).toBeGreaterThan(0.005);
      expect(Math.abs(machineMotion.rodDegrees - machineBefore.rodDegrees)).toBeGreaterThan(1);
      await page.evaluate(() => window.__nexusFidelity!.setMachinePaused(true));
      await page.evaluate(() => window.__nexusFidelity!.step(0.4));
      const pausedA = (await snapshot(page)).details.machine!;
      await page.evaluate(() => window.__nexusFidelity!.step(0.4));
      const pausedB = (await snapshot(page)).details.machine!;
      expect(pausedB.paused).toBe(true);
      expect(pausedB.wheelDegrees).toBeCloseTo(pausedA.wheelDegrees, 6);
      expect(pausedB.sliderX).toBeCloseTo(pausedA.sliderX, 6);
      await page.evaluate(() => window.__nexusFidelity!.setMachinePaused(false));
      png = await captureShot(page, backend, 'machine');
      stats = imageStats(png);
      expect(stats.mean).toBeGreaterThan(6);
      expect(stats.sd).toBeGreaterThan(12);

      // 3. Creature mode with skeletal animation, look-at, patrol and state switching.
      await page.evaluate(() => window.__nexusFidelity!.setMode('creature'));
      await waitMode(page, 'creature');
      await waitFrames(page);
      snap = await snapshot(page);
      expect(snap.active['creature']).toBe(true);
      const creatureStart = snap.details.creature!;
      expect(creatureStart.preset).toBe('hollow-stalker');
      expect(creatureStart.bones).toBeGreaterThanOrEqual(28);
      expect(creatureStart.joints).toBeGreaterThanOrEqual(28);
      expect(creatureStart.clips).toBe(10);
      expect(creatureStart.triangles).toBeGreaterThan(2000);
      expect(creatureStart.skinnedMeshes).toBeGreaterThanOrEqual(2);
      expect(creatureStart.patrol).toBe(true);
      expect(creatureStart.lookAt).toBe(true);
      expect(creatureStart.clip).toBe('walk');
      const creatureT0 = creatureStart.position;
      const rotationT0 = creatureStart.rotationY;
      await page.evaluate(() => window.__nexusFidelity!.step(0.6));
      const creatureMoved = (await snapshot(page)).details.creature!;
      expect(creatureMoved.patrol).toBe(true);
      expect(Math.hypot(creatureMoved.position[0] - creatureT0[0], creatureMoved.position[2] - creatureT0[2])).toBeGreaterThan(0.15);
      expect(Math.abs(creatureMoved.rotationY - rotationT0)).toBeGreaterThan(5);
      await page.evaluate(() => window.__nexusFidelity!.setView('head'));
      png = await captureShot(page, backend, 'creature');
      stats = imageStats(png);
      expect(stats.mean).toBeGreaterThan(5);
      expect(stats.sd).toBeGreaterThan(10);
      await page.evaluate(() => window.__nexusFidelity!.setCreatureState('roar'));
      await page.evaluate(() => window.__nexusFidelity!.step(0.15));
      const roaring = (await snapshot(page)).details.creature!;
      expect(roaring.patrol).toBe(false);
      expect(roaring.state).toBe('roar');
      expect(roaring.clip).toBe('roar');
      expect(roaring.position).toEqual([0, 0, 0]);
      await page.evaluate(() => window.__nexusFidelity!.setCreaturePatrol(true));
      await page.evaluate(() => window.__nexusFidelity!.step(0.1));
      const patrolling = (await snapshot(page)).details.creature!;
      expect(patrolling.patrol).toBe(true);
      expect(patrolling.clip).toBe('walk');
      await page.evaluate(() => window.__nexusFidelity!.setView('hero'));

      // 4. Modular environment.
      await page.evaluate(() => window.__nexusFidelity!.setMode('environment'));
      await waitMode(page, 'environment');
      await waitFrames(page);
      snap = await snapshot(page);
      expect(snap.active['environment']).toBe(true);
      const env = snap.details.environment!;
      expect(env.preset).toBe('laboratory');
      expect(env.stats.walls).toBeGreaterThanOrEqual(4);
      expect(env.stats.panels).toBeGreaterThan(10);
      expect(env.stats.floorTiles).toBeGreaterThan(10);
      expect(env.stats.lightFixtures).toBeGreaterThanOrEqual(2);
      expect(env.stats.props).toBeGreaterThanOrEqual(5);
      expect(env.stats.doors).toBeGreaterThanOrEqual(1);
      expect(env.stats.lights).toBeGreaterThanOrEqual(3);
      expect(env.stats.triangles).toBeGreaterThan(20000);
      expect(env.lightingEnabled).toBe(true);
      expect(env.decalCount).toBeGreaterThanOrEqual(4);
      png = await captureShot(page, backend, 'environment');
      stats = imageStats(png);
      expect(stats.mean).toBeGreaterThan(8);
      expect(stats.sd).toBeGreaterThan(12);

      // 5. Material laboratory with layered surfaces.
      await page.evaluate(() => window.__nexusFidelity!.setMode('materials'));
      await waitMode(page, 'materials');
      await waitFrames(page);
      snap = await snapshot(page);
      expect(snap.active['materials']).toBe(true);
      const materials = snap.details.materials!;
      expect(materials.samples).toHaveLength(12);
      const surfaces = new Set(materials.samples.map((sample) => sample.surface));
      for (const required of ['metal', 'wood', 'concrete', 'glass', 'fabric', 'plastic', 'organic', 'rust', 'stone', 'water', 'dirt'] as const) {
        expect(surfaces.has(required)).toBe(true);
      }
      const painted = materials.samples.find((sample) => sample.id === 'painted-steel');
      expect(painted?.layers).toContain('paint-chips');
      const wet = materials.samples.find((sample) => sample.id === 'wet-concrete');
      expect(wet?.layers).toContain('wet');
      const overlayLayers = materials.samples.flatMap((sample) => sample.layers);
      expect(overlayLayers).toContain('cracks');
      expect(overlayLayers).toContain('fingerprints');
      expect(overlayLayers).toContain('oxidation');
      const shapes = new Set(materials.samples.map((sample) => sample.shape));
      expect(shapes.size).toBe(4);
      expect(materials.materialCount).toBeGreaterThanOrEqual(12);
      await page.evaluate(() => window.__nexusFidelity!.setView('metals'));
      png = await captureShot(page, backend, 'materials');
      stats = imageStats(png);
      expect(stats.mean).toBeGreaterThan(6);
      expect(stats.sd).toBeGreaterThan(12);

      // Scene must keep rendering frames, report real draw calls and stay error-free.
      await waitFrames(page, 2);
      snap = await snapshot(page);
      expect(snap.stats.drawCalls).toBeGreaterThan(10);
      expect(snap.stats.triangles).toBeGreaterThan(20000);
      expect(snap.errors).toEqual([]);
      expect(errors).toEqual([]);
    });

    test('UI tabs, view buttons, quality profiles and toggles drive the live scene', async ({ page }) => {
      test.setTimeout(300_000);
      const errors = await openShowcase(page, backend);
      await waitFrames(page);

      // Manual step frames render the full pipeline and report real statistics immediately.
      const manualFrame = await page.evaluate(() => {
        const handle = window.__nexusFidelity!;
        handle.step(0.25);
        return {
          stats: handle.snapshot().stats,
          hud: document.getElementById('live-stats')?.textContent ?? '',
        };
      });
      expect(manualFrame.stats.drawCalls).toBeGreaterThan(10);
      expect(manualFrame.stats.triangles).toBeGreaterThan(20000);
      expect(manualFrame.hud).not.toContain('· 1 calls');

      // Quality profiles change real geometry on rebuild.
      const highTriangles = (await snapshot(page)).details.furniture!.deskTriangles;
      await page.click('#quality-buttons button[data-quality="standard"]');
      await waitMode(page, 'furniture', 'standard');
      const standardTriangles = (await snapshot(page)).details.furniture!.deskTriangles;
      expect(standardTriangles).toBeLessThan(highTriangles);
      await page.click('#quality-buttons button[data-quality="cinematic"]');
      await waitMode(page, 'furniture', 'cinematic');
      const cinematicTriangles = (await snapshot(page)).details.furniture!.deskTriangles;
      expect(cinematicTriangles).toBeGreaterThan(highTriangles);

      // Mode tab click plus view button click.
      await page.click('#mode-tabs button[data-mode="materials"]');
      await waitMode(page, 'materials');
      await expect(page.locator('#quality-section')).toBeHidden();
      expect(await page.locator('#quality-buttons button').first().isDisabled()).toBe(true);
      await page.click('#view-buttons button[data-view="mid"]');
      let snap = await snapshot(page);
      expect(snap.view).toBe('mid');

      // Machine pause/resume buttons.
      await page.click('#mode-tabs button[data-mode="machine"]');
      await waitMode(page, 'machine');
      await expect(page.locator('#quality-section')).toBeVisible();
      expect(await page.locator('#quality-buttons button').first().isDisabled()).toBe(false);
      await page.click('#toggle-machine');
      expect((await snapshot(page)).details.machine!.paused).toBe(true);
      await page.click('#toggle-machine');
      expect((await snapshot(page)).details.machine!.paused).toBe(false);
      const beforeStep = (await snapshot(page)).details.machine!.wheelDegrees;
      await page.click('#step-machine');
      const afterStep = (await snapshot(page)).details.machine!.wheelDegrees;
      expect(Math.abs(afterStep - beforeStep)).toBeGreaterThan(5);
      expect((await snapshot(page)).details.machine!.paused).toBe(false);

      // Creature state buttons and patrol toggle.
      await page.click('#mode-tabs button[data-mode="creature"]');
      await waitMode(page, 'creature');
      await expect(page.locator('#quality-section')).toBeHidden();
      expect(
        await page.evaluate(() =>
          window.__nexusFidelity!.setQuality('ultra').then(
            () => 'resolved',
            (error: Error) => error.message,
          ),
        ),
      ).toContain('not available');
      await page.click('#extra-controls button[data-creature-state="run"]');
      await page.evaluate(() => window.__nexusFidelity!.step(0.1));
      snap = await snapshot(page);
      expect(snap.details.creature!.state).toBe('run');
      expect(snap.details.creature!.clip).toBe('run');
      expect(snap.details.creature!.patrol).toBe(false);
      await page.click('#toggle-patrol');
      await page.evaluate(() => window.__nexusFidelity!.step(0.1));
      snap = await snapshot(page);
      expect(snap.details.creature!.patrol).toBe(true);
      expect(snap.details.creature!.clip).toBe('walk');

      // Environment light toggle removes environment light without disposing the shell.
      await page.click('#mode-tabs button[data-mode="environment"]');
      await waitMode(page, 'environment');
      await page.click('#toggle-env-lighting');
      snap = await snapshot(page);
      expect(snap.details.environment!.lightingEnabled).toBe(false);
      expect(snap.details.environment!.stats.props).toBeGreaterThanOrEqual(5);
      await page.click('#toggle-env-lighting');
      snap = await snapshot(page);
      expect(snap.details.environment!.lightingEnabled).toBe(true);

      // View button for the default furniture mode after switching back.
      await page.click('#mode-tabs button[data-mode="furniture"]');
      await waitMode(page, 'furniture');
      await page.click('#view-buttons button[data-view="joinery"]');
      snap = await snapshot(page);
      expect(snap.view).toBe('joinery');
      expect(snap.ready).toBe(true);
      await waitFrames(page, 2);
      expect(snap.errors).toEqual([]);
      expect(errors).toEqual([]);

      await page.evaluate(() => window.__nexusFidelity!.dispose());
      expect(await page.evaluate(() => window.__nexusFidelity!.disposed)).toBe(true);
    });
  });
}

