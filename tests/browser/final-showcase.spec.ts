import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';

type Backend = 'webgpu' | 'webgl2';
type SceneId = 'interior' | 'landscape' | 'bay' | 'gallery';

const SCENES: readonly SceneId[] = ['interior', 'landscape', 'bay', 'gallery'];
const EFFECTS = [
  'ao',
  'ssr',
  'gi',
  'fog',
  'bloom',
  'dof',
  'colorGrading',
  'antiAliasing',
] as const;
const DEFAULT_EFFECTS: Record<SceneId, readonly string[]> = {
  interior: ['ao', 'fog', 'bloom', 'colorGrading', 'antiAliasing'],
  landscape: ['ao', 'fog', 'bloom', 'colorGrading', 'antiAliasing'],
  bay: ['ao', 'fog', 'bloom', 'colorGrading', 'antiAliasing'],
  gallery: ['ao', 'bloom', 'colorGrading', 'antiAliasing'],
};
const LIVE_CLIP = { x: 216, y: 108, width: 410, height: 430 };

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function assertBackend(page: Page, requested: Backend): Promise<void> {
  const error = await page.evaluate(() => window.__nexusShowcaseFinalError ?? null);
  expect(error).toBeNull();
  const backend = await page.evaluate(() => window.__nexusShowcaseFinal!.backend);
  test.skip(
    requested === 'webgpu' && backend !== 'webgpu',
    'WebGPU is not available in this browser.',
  );
  expect(backend).toBe(requested);
}

async function openLive(
  page: Page,
  requested: Backend,
  query = '',
): Promise<string[]> {
  const errors = trackErrors(page);
  const suffix = requested === 'webgl2' ? 'backend=webgl2' : '';
  const parts = [query, suffix].filter((part) => part !== '');
  const url = `/final.html${parts.length > 0 ? `?${parts.join('&')}` : ''}`;
  await page.goto(url);
  await page.waitForFunction(
    () =>
      window.__nexusShowcaseFinal?.ready === true ||
      window.__nexusShowcaseFinalError !== undefined,
    undefined,
    { timeout: 60_000 },
  );
  await assertBackend(page, requested);
  return errors;
}

async function openCapture(
  page: Page,
  requested: Backend,
  query: string,
): Promise<string[]> {
  const errors = trackErrors(page);
  const suffix = requested === 'webgl2' ? '&backend=webgl2' : '';
  await page.goto(`/final.html?capture=1&${query}${suffix}`);
  await page.waitForFunction(
    () =>
      window.__nexusShowcaseFinal?.snapshot().capture.ready === true ||
      window.__nexusShowcaseFinalError !== undefined,
    undefined,
    { timeout: 90_000 },
  );
  await assertBackend(page, requested);
  return errors;
}

async function waitScene(page: Page, scene: SceneId, quality?: string): Promise<void> {
  await page.waitForFunction(
    ({ scene: wanted, quality: wantedQuality }) => {
      const handle = window.__nexusShowcaseFinal;
      if (handle === undefined || handle.disposed) return false;
      const snap = handle.snapshot();
      return (
        snap.ready &&
        snap.state.scene === wanted &&
        snap.scene?.id === wanted &&
        (wantedQuality === undefined || snap.state.quality === wantedQuality)
      );
    },
    { scene, quality },
    { timeout: 45_000 },
  );
  await page.waitForTimeout(200);
}

async function waitFrames(page: Page, delta = 2): Promise<void> {
  const start = await page.evaluate(() => window.__nexusShowcaseFinal!.snapshot().frames);
  await page.waitForFunction(
    ({ base, need }) => window.__nexusShowcaseFinal!.snapshot().frames >= base + need,
    { base: start, need: delta },
    { timeout: 15_000 },
  );
}

async function snapshot(page: Page) {
  return page.evaluate(() => window.__nexusShowcaseFinal!.snapshot());
}

async function dataUrlPng(page: Page): Promise<{ dataUrl: string; png: PNG }> {
  const dataUrl = await page.evaluate(() => window.__nexusShowcaseFinal!.captureDataUrl());
  expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true);
  const buffer = Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
  return { dataUrl, png: PNG.sync.read(buffer) };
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

interface PixelDiff {
  changed: number;
  fraction: number;
  mean: number;
  max: number;
}

function comparePng(a: PNG, b: PNG): PixelDiff {
  expect(a.width).toBe(b.width);
  expect(a.height).toBe(b.height);
  const total = a.width * a.height;
  let changed = 0;
  let sum = 0;
  let max = 0;
  for (let index = 0; index < total; index += 1) {
    const offset = index * 4;
    const delta = Math.max(
      Math.abs(a.data[offset]! - b.data[offset]!),
      Math.abs(a.data[offset + 1]! - b.data[offset + 1]!),
      Math.abs(a.data[offset + 2]! - b.data[offset + 2]!),
    );
    if (delta > 0) changed += 1;
    if (delta > max) max = delta;
    sum += delta;
  }
  return { changed, fraction: changed / total, mean: sum / total, max };
}

async function liveClip(page: Page): Promise<PNG> {
  return PNG.sync.read(await page.screenshot({ clip: LIVE_CLIP }));
}

async function expectNonBlank(png: PNG, minSd = 12): Promise<void> {
  const stats = imageStats(png);
  expect(stats.mean).toBeGreaterThan(5);
  expect(stats.sd).toBeGreaterThan(minSd);
}

// Fresh loads are byte-identical in all observed runs; allow at most two pixels to differ by
// one 8-bit level so a rare GPU rounding difference does not fail the release gate.
function expectRepeatable(a: PNG, b: PNG): void {
  const diff = comparePng(a, b);
  expect(diff.changed).toBeLessThanOrEqual(2);
  expect(diff.max).toBeLessThanOrEqual(1);
}

function distance(a: readonly number[], b: readonly number[]): number {
  return Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
}

for (const backend of ['webgpu', 'webgl2'] as const) {
  test.describe(`Phase 10 final showcase (${backend})`, () => {
    test('every scene renders at low, medium and high, and pure captures repeat exactly', async ({
      page,
    }) => {
      test.setTimeout(240_000);
      for (const scene of SCENES) {
        const errors = await openCapture(page, backend, `scene=${scene}&quality=medium`);
        let snap = await snapshot(page);
        expect(snap.ready).toBe(true);
        expect(snap.state).toMatchObject({
          scene,
          quality: 'medium',
          mode: 'capture',
          captureReady: true,
          view: snap.scene?.defaultPreset,
        });
        expect(snap.capture).toMatchObject({
          active: true,
          ready: true,
          width: 1280,
          height: 720,
          pixelWidth: 1280,
          pixelHeight: 720,
          scene,
          quality: 'medium',
        });
        expect(snap.pipeline.quality).toBe('medium');
        expect(snap.pipeline.effects).toEqual(DEFAULT_EFFECTS[scene]);
        expect(snap.scene?.presets.length).toBe(4);
        expect(snap.scene?.info.assets ?? -1).toBeGreaterThanOrEqual(0);
        expect(snap.errors).toEqual([]);
        expect(errors).toEqual([]);

        const dom = await page.evaluate(() => {
          const canvas = document.getElementById('stage') as HTMLCanvasElement;
          const hidden = (id: string): boolean => {
            const element = document.getElementById(id);
            return element === null || getComputedStyle(element).display === 'none';
          };
          return {
            captureClass: document.body.classList.contains('capture'),
            pureClass: document.body.classList.contains('pure-capture'),
            mode: document.body.dataset['mode'],
            canvasClientWidth: canvas.clientWidth,
            canvasClientHeight: canvas.clientHeight,
            chromeHidden: [
              'topbar',
              'scene-tabs',
              'control-panel',
              'capture-bar',
              'loading',
            ].every(hidden),
          };
        });
        expect(dom).toMatchObject({
          captureClass: true,
          pureClass: true,
          mode: 'capture',
          canvasClientWidth: 1280,
          canvasClientHeight: 720,
          chromeHidden: true,
        });
        await expect(page.locator('#fatal')).toBeHidden();

        const info = snap.scene!.info;
        if (scene === 'interior') {
          expect(info.objects).toBeGreaterThanOrEqual(55);
          expect(info.assets).toBe(7);
          expect(info.lights).toBe(4);
          expect(info.extras['mediumDetail']).toBeGreaterThanOrEqual(15);
          expect(info.extras['highDetail']).toBe(0);
          expect(info.extras['particles']).toBe(false);
        } else if (scene === 'bay') {
          expect(info.objects).toBeGreaterThanOrEqual(85);
          expect(info.assets).toBe(9);
          expect(info.lights).toBe(5);
          expect(info.extras['particles']).toBe(false);
        } else if (scene === 'gallery') {
          expect(info.objects).toBeGreaterThanOrEqual(60);
          expect(info.assets).toBe(0);
          expect(info.extras['exhibits']).toBe(8);
          expect(info.extras['highDetail']).toBe(0);
        } else {
          expect(info.assets).toBe(1);
          expect(info.extras['worldTier']).toBe('medium');
          expect(info.extras['boat']).toBe(true);
          expect(info.extras['weather']).toBe('clear');
          expect(info.extras['timeOfDay']).toBe(18);
          expect(Number(info.extras['loadedSectors'])).toBeGreaterThan(0);
        }

        const medium = await dataUrlPng(page);
        expect(medium.png.width).toBe(1280);
        expect(medium.png.height).toBe(720);
        await expectNonBlank(medium.png);

        // Low tier: fewer detail objects, lower render scale, different world tier.
        await page.evaluate(() => window.__nexusShowcaseFinal!.setQuality('low'));
        await page.waitForTimeout(250);
        snap = await snapshot(page);
        expect(snap.state.quality).toBe('low');
        expect(snap.pipeline.quality).toBe('low');
        expect(snap.capture.ready).toBe(true);
        if (scene === 'landscape') {
          expect(snap.scene!.info.extras['worldTier']).toBe('low');
        } else {
          expect(snap.scene!.info.extras['mediumDetail']).toBe(0);
          expect(snap.scene!.info.extras['highDetail']).toBe(0);
        }
        const lowScale = snap.pipeline.renderScale;
        const low = await dataUrlPng(page);
        await expectNonBlank(low.png);
        expect(comparePng(medium.png, low.png).fraction).toBeGreaterThan(0.01);

        // High tier: extra detail, full render scale, high world tier.
        await page.evaluate(() => window.__nexusShowcaseFinal!.setQuality('high'));
        await page.waitForTimeout(250);
        snap = await snapshot(page);
        expect(snap.state.quality).toBe('high');
        expect(snap.pipeline.quality).toBe('high');
        expect(snap.capture.ready).toBe(true);
        if (scene === 'landscape') {
          expect(snap.scene!.info.extras['worldTier']).toBe('high');
        } else {
          expect(Number(snap.scene!.info.extras['highDetail'])).toBeGreaterThan(0);
        }
        const highScale = snap.pipeline.renderScale;
        expect(highScale).toBeGreaterThan(lowScale);
        const high = await dataUrlPng(page);
        await expectNonBlank(high.png);
        expect(comparePng(medium.png, high.png).fraction).toBeGreaterThan(0.01);
        expect(comparePng(low.png, high.png).fraction).toBeGreaterThan(0.01);

        // Fresh load, same URL: pixel-identical capture.
        const freshErrors = await openCapture(page, backend, `scene=${scene}&quality=medium`);
        const fresh = await dataUrlPng(page);
        expectRepeatable(medium.png, fresh.png);
        expect(freshErrors).toEqual([]);
      }
    });

    test('live controls change scene, camera, quality, effects and landscape extras', async ({
      page,
    }) => {
      test.setTimeout(180_000);
      const errors = await openLive(page, backend);
      await expect(page.locator('body')).toHaveAttribute('data-state', 'ready');
      await expect(page.locator('#fatal')).toBeHidden();
      await expect(page.locator('#backend-badge')).toContainText(
        backend === 'webgpu' ? 'WebGPU' : 'WebGL2',
      );
      expect(await page.title()).toBe('Nexus3D Final Showcase');
      await expect(page.locator('#top-links a')).toHaveCount(5);
      await expect(page.locator('#scene-tabs [data-scene]')).toHaveCount(4);
      await expect(page.locator('#quality-buttons [data-quality]')).toHaveCount(3);
      await expect(page.locator('#effect-buttons [data-effect]')).toHaveCount(8);
      await expect(page.locator('#view-buttons [data-view]')).toHaveCount(4);
      await expect(page.locator('#extras-section')).toBeHidden();
      await expect(page.locator('#scene-tabs [data-scene="interior"]')).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(page.locator('#m-content')).toContainText('objects');
      await expect(page.locator('#m-scene')).toContainText('living room');
      await waitFrames(page, 2);

      const initial = await snapshot(page);
      expect(initial.state.scene).toBe('interior');
      expect(initial.state.quality).toBe('medium');
      expect(initial.state.view).toBe('overview');
      expect(initial.pipeline.effects).toEqual(DEFAULT_EFFECTS.interior);
      expect(initial.camera?.position[0]).toBeCloseTo(3.55, 3);
      expect(initial.camera?.position[1]).toBeCloseTo(2.0, 3);
      expect(initial.camera?.position[2]).toBeCloseTo(3.15, 3);
      const shotInitial = await liveClip(page);
      await expectNonBlank(shotInitial, 8);

      // Orbit drag changes the camera but keeps the preset id until reset.
      await page.mouse.move(420, 320);
      await page.mouse.down();
      await page.mouse.move(520, 370, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(150);
      const dragged = await snapshot(page);
      expect(distance(dragged.camera!.position, initial.camera!.position)).toBeGreaterThan(0.1);
      expect(dragged.state.view).toBe('overview');

      // Wheel zoom changes the orbit radius.
      const radiusBefore = distance(dragged.camera!.position, dragged.camera!.target);
      await page.mouse.move(420, 320);
      await page.mouse.wheel(0, -500);
      await page.waitForTimeout(150);
      const zoomed = await snapshot(page);
      const radiusAfter = distance(zoomed.camera!.position, zoomed.camera!.target);
      expect(Math.abs(radiusAfter - radiusBefore)).toBeGreaterThan(0.1);

      // Reset view restores the fixed preset camera.
      await page.locator('#reset-view').click();
      await page.waitForTimeout(120);
      const reset = await snapshot(page);
      expect(distance(reset.camera!.position, initial.camera!.position)).toBeLessThan(0.001);

      // Camera preset buttons switch framing and change pixels.
      await page.locator('#view-buttons [data-view="sofa"]').click();
      await page.waitForTimeout(250);
      const sofa = await snapshot(page);
      expect(sofa.state.view).toBe('sofa');
      expect(sofa.camera?.preset).toBe('sofa');
      expect(sofa.camera?.position[0]).toBeCloseTo(-3.35, 3);
      expect(sofa.camera?.position[2]).toBeCloseTo(2.25, 3);
      await expect(page.locator('#view-buttons [data-view="sofa"]')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      const shotSofa = await liveClip(page);
      expect(comparePng(shotInitial, shotSofa).fraction).toBeGreaterThan(0.02);

      // Each effect toggle updates UI, state and the pipeline.
      const beforeEffects = await snapshot(page);
      expect(beforeEffects.pipeline.effects).toEqual(DEFAULT_EFFECTS.interior);
      for (const effect of EFFECTS) {
        const wasOn = await page.evaluate(
          (id) => window.__nexusShowcaseFinal!.state.effects[id as 'ao' | 'ssr' | 'gi' | 'fog' | 'bloom' | 'dof' | 'colorGrading' | 'antiAliasing'],
          effect,
        );
        await page.locator(`#effect-buttons [data-effect="${effect}"]`).click();
        await page.waitForTimeout(160);
        const toggled = await snapshot(page);
        expect(toggled.state.effects[effect]).toBe(!wasOn);
        await expect(page.locator(`#effect-buttons [data-effect="${effect}"]`)).toHaveAttribute(
          'aria-pressed',
          String(!wasOn),
        );
        if (wasOn) {
          expect(toggled.pipeline.effects).not.toContain(effect);
        } else {
          expect(toggled.pipeline.effects).toContain(effect);
        }
        await page.locator(`#effect-buttons [data-effect="${effect}"]`).click();
        await page.waitForTimeout(160);
        const restored = await snapshot(page);
        expect(restored.state.effects[effect]).toBe(wasOn);
        expect(restored.pipeline.effects).toEqual(DEFAULT_EFFECTS.interior);
      }

      // Bloom changes pixels visibly.
      const shotBeforeBloom = await liveClip(page);
      await page.locator('#effect-buttons [data-effect="bloom"]').click();
      await page.waitForTimeout(260);
      const shotNoBloom = await liveClip(page);
      expect(comparePng(shotBeforeBloom, shotNoBloom).fraction).toBeGreaterThan(0.002);
      await page.locator('#effect-buttons [data-effect="bloom"]').click();
      await page.waitForTimeout(220);

      // All effects enabled together stay valid.
      const allOn = await page.evaluate(async () => {
        const handle = window.__nexusShowcaseFinal!;
        for (const id of ['ao', 'ssr', 'gi', 'fog', 'bloom', 'dof', 'colorGrading', 'antiAliasing'] as const) {
          handle.setEffect(id, true);
        }
        await new Promise((resolve) => setTimeout(resolve, 450));
        const snap = handle.snapshot();
        return { effects: [...snap.pipeline.effects], errors: [...snap.errors] };
      });
      expect(allOn.effects).toHaveLength(8);
      for (const effect of EFFECTS) expect(allOn.effects).toContain(effect);
      expect(allOn.errors).toEqual([]);
      await page.evaluate(() => {
        const handle = window.__nexusShowcaseFinal!;
        for (const id of ['ao', 'ssr', 'gi', 'fog', 'bloom', 'dof', 'colorGrading', 'antiAliasing'] as const) {
          handle.setEffect(id, id === 'ao' || id === 'fog' || id === 'bloom' || id === 'colorGrading' || id === 'antiAliasing');
        }
      });
      await page.waitForTimeout(220);

      // Quality buttons change state, pipeline, detail extras and pixels.
      await page.locator('#quality-buttons [data-quality="high"]').click();
      await page.waitForTimeout(320);
      const high = await snapshot(page);
      expect(high.state.quality).toBe('high');
      expect(high.pipeline.quality).toBe('high');
      expect(Number(high.scene!.info.extras['highDetail'])).toBeGreaterThan(0);
      await expect(page.locator('#quality-buttons [data-quality="high"]')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(page.locator('#m-quality')).toHaveText('high');
      const shotHigh = await liveClip(page);
      await page.locator('#quality-buttons [data-quality="low"]').click();
      await page.waitForTimeout(320);
      const low = await snapshot(page);
      expect(low.state.quality).toBe('low');
      expect(low.pipeline.quality).toBe('low');
      expect(low.scene!.info.extras['mediumDetail']).toBe(0);
      expect(low.scene!.info.extras['highDetail']).toBe(0);
      expect(low.pipeline.renderScale).toBeLessThan(high.pipeline.renderScale);
      const shotLow = await liveClip(page);
      expect(comparePng(shotHigh, shotLow).fraction).toBeGreaterThan(0.01);
      await page.locator('#quality-buttons [data-quality="medium"]').click();
      await page.waitForTimeout(250);

      // Scene tab: landscape with weather and time-of-day extras.
      await page.locator('#scene-tabs [data-scene="landscape"]').click();
      await waitScene(page, 'landscape');
      await expect(page.locator('#scene-tabs [data-scene="landscape"]')).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(page.locator('#extras-section')).toBeVisible();
      await expect(page.locator('#weather-buttons [data-weather]')).toHaveCount(6);
      await expect(page.locator('#view-buttons [data-view]')).toHaveCount(4);
      await page.waitForFunction(
        () => Number(window.__nexusShowcaseFinal!.snapshot().scene?.info.extras['loadedSectors'] ?? 0) > 0,
        undefined,
        { timeout: 20_000 },
      );
      const landscape = await snapshot(page);
      expect(landscape.state.scene).toBe('landscape');
      expect(landscape.state.view).toBe('vista');
      expect(landscape.state.weather).toBe('clear');
      expect(landscape.state.timeOfDay).toBe(18);
      expect(landscape.scene!.info.extras).toMatchObject({
        worldTier: 'medium',
        weather: 'clear',
        timeOfDay: 18,
        boat: true,
      });
      expect(landscape.scene!.info.assets).toBe(1);
      await expect(page.locator('#m-scene')).toContainText('medium tier');
      const shotSunset = await liveClip(page);
      await expectNonBlank(shotSunset, 8);

      await page.locator('#weather-buttons [data-weather="rain"]').click();
      await page.waitForTimeout(300);
      const raining = await snapshot(page);
      expect(raining.state.weather).toBe('rain');
      expect(raining.scene!.info.extras['weather']).toBe('rain');
      await expect(page.locator('#weather-buttons [data-weather="rain"]')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await page.locator('#weather-buttons [data-weather="fog"]').click();
      await page.locator('#time-slider').evaluate((element) => {
        const input = element as HTMLInputElement;
        input.value = '9.5';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.waitForTimeout(700);
      const foggy = await snapshot(page);
      expect(foggy.state.weather).toBe('fog');
      expect(foggy.state.timeOfDay).toBe(9.5);
      expect(foggy.scene!.info.extras).toMatchObject({ weather: 'fog', timeOfDay: 9.5 });
      await expect(page.locator('#time-value')).toHaveText('9.5');
      const shotFog = await liveClip(page);
      expect(comparePng(shotSunset, shotFog).fraction).toBeGreaterThan(0.02);

      await page.locator('#quality-buttons [data-quality="high"]').click();
      await page.waitForTimeout(450);
      const landscapeHigh = await snapshot(page);
      expect(landscapeHigh.scene!.info.extras['worldTier']).toBe('high');
      await expect(page.locator('#m-scene')).toContainText('high tier');
      await page.locator('#quality-buttons [data-quality="medium"]').click();
      await page.waitForTimeout(400);

      // Bay and gallery tabs.
      await page.locator('#scene-tabs [data-scene="bay"]').click();
      await waitScene(page, 'bay');
      await expect(page.locator('#extras-section')).toBeHidden();
      const bay = await snapshot(page);
      expect(bay.scene!.info.objects).toBeGreaterThanOrEqual(85);
      expect(bay.scene!.info.assets).toBe(9);
      await expect(page.locator('#view-buttons [data-view]')).toHaveCount(4);
      expect((await snapshot(page)).camera?.preset).toBe('overview');

      await page.locator('#scene-tabs [data-scene="gallery"]').click();
      await waitScene(page, 'gallery');
      const gallery = await snapshot(page);
      expect(gallery.scene!.info.extras['exhibits']).toBe(8);
      expect(gallery.scene!.info.assets).toBe(0);
      expect(gallery.pipeline.effects).toEqual(DEFAULT_EFFECTS.gallery);

      // Programmatic ensureScene calls are serialized and the last one wins.
      const queued = await page.evaluate(async () => {
        const handle = window.__nexusShowcaseFinal!;
        await Promise.all([handle.ensureScene('bay'), handle.ensureScene('interior')]);
        const snap = handle.snapshot();
        return {
          scene: snap.state.scene,
          view: snap.state.view,
          effects: snap.pipeline.effects,
          errors: [...snap.errors],
        };
      });
      expect(queued.scene).toBe('interior');
      // The showcase remembers the last camera preset per scene (sofa was selected earlier).
      expect(queued.view).toBe('sofa');
      expect(queued.effects).toEqual(DEFAULT_EFFECTS.interior);
      expect(queued.errors).toEqual([]);

      const final = await snapshot(page);
      expect(final.errors).toEqual([]);
      expect(errors).toEqual([]);
    });

    test('capture mode fixes the frame, saves a PNG and returns to live', async ({
      page,
    }) => {
      test.setTimeout(120_000);
      const errors = await openLive(page, backend);
      await waitFrames(page, 2);

      // Move the camera away from the preset before entering capture.
      await page.mouse.move(420, 320);
      await page.mouse.down();
      await page.mouse.move(540, 400, { steps: 6 });
      await page.mouse.up();
      await page.mouse.move(420, 320);
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(200);
      const beforeCapture = await snapshot(page);
      const presetPosition = [3.55, 2.0, 3.15];
      expect(distance(beforeCapture.camera!.position, presetPosition)).toBeGreaterThan(0.1);

      await page.locator('#capture-button').click();
      await page.waitForFunction(
        () => {
          const snap = window.__nexusShowcaseFinal?.snapshot();
          return snap?.state.mode === 'capture' && snap.capture.ready === true;
        },
        undefined,
        { timeout: 30_000 },
      );
      const capture = await snapshot(page);
      expect(capture.capture).toMatchObject({
        active: true,
        ready: true,
        width: 1280,
        height: 720,
        pixelWidth: 1280,
        pixelHeight: 720,
        scene: 'interior',
        quality: 'medium',
        view: 'overview',
      });
      expect(distance(capture.camera!.position, presetPosition)).toBeLessThan(0.001);
      expect(capture.camera?.target[0]).toBeCloseTo(-0.45, 4);
      expect(capture.camera?.target[2]).toBeCloseTo(-1.35, 4);

      const dom = await page.evaluate(() => {
        const canvas = document.getElementById('stage') as HTMLCanvasElement;
        const visible = (id: string): boolean => {
          const element = document.getElementById(id);
          if (element === null) return false;
          const style = getComputedStyle(element);
          return style.display !== 'none' && style.visibility !== 'hidden';
        };
        return {
          captureClass: document.body.classList.contains('capture'),
          pureClass: document.body.classList.contains('pure-capture'),
          mode: document.body.dataset['mode'],
          width: canvas.clientWidth,
          height: canvas.clientHeight,
          chrome: {
            topbar: visible('topbar'),
            tabs: visible('scene-tabs'),
            panel: visible('control-panel'),
            bar: visible('capture-bar'),
          },
          label: document.getElementById('capture-label')?.textContent ?? '',
        };
      });
      expect(dom.captureClass).toBe(true);
      expect(dom.pureClass).toBe(false);
      expect(dom.mode).toBe('capture');
      expect(dom.width).toBe(1280);
      expect(dom.height).toBe(720);
      expect(dom.chrome).toEqual({ topbar: false, tabs: false, panel: false, bar: true });
      expect(dom.label).toContain('Sunlit lounge');
      expect(dom.label).toContain('medium');
      expect(dom.label).toContain('overview');
      expect(dom.label).toContain('1280 × 720');
      expect(dom.label).toContain(backend === 'webgpu' ? 'WebGPU' : 'WebGL2');

      // The live loop is stopped; manual captures still render on demand.
      const framesStopped = await snapshot(page);
      await page.waitForTimeout(400);
      const framesLater = await snapshot(page);
      expect(framesLater.frames).toBe(framesStopped.frames);

      const first = await dataUrlPng(page);
      await expectNonBlank(first.png);
      await page.waitForTimeout(300);
      const second = await dataUrlPng(page);
      expect(second.dataUrl).toBe(first.dataUrl);

      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('#save-png-button').click(),
      ]);
      expect(download.suggestedFilename()).toBe(
        `nexus3d-interior-medium-overview-${backend}.png`,
      );
      const downloadPath = await download.path();
      expect(downloadPath).not.toBeNull();
      const saved = PNG.sync.read(readFileSync(downloadPath!));
      expect(saved.width).toBe(1280);
      expect(saved.height).toBe(720);
      await expectNonBlank(saved);
      expect(comparePng(first.png, saved).max).toBe(0);

      // Exit capture: chrome returns, the camera orbit is restored, frames resume.
      await page.locator('#exit-capture-button').click();
      await page.waitForFunction(
        () => {
          const snap = window.__nexusShowcaseFinal?.snapshot();
          return snap?.state.mode === 'live' && snap.capture.active === false;
        },
        undefined,
        { timeout: 15_000 },
      );
      await expect(page.locator('#control-panel')).toBeVisible();
      await expect(page.locator('#capture-bar')).toBeHidden();
      const exited = await snapshot(page);
      expect(await page.evaluate(() => document.body.classList.contains('capture'))).toBe(false);
      await expectNonBlank(await liveClip(page), 8);
      expect(distance(exited.camera!.position, beforeCapture.camera!.position)).toBeLessThan(0.01);
      const framesOnExit = exited.frames;
      await page.waitForFunction(
        (base) => window.__nexusShowcaseFinal!.snapshot().frames >= base + 2,
        framesOnExit,
        { timeout: 15_000 },
      );
      expect((await snapshot(page)).errors).toEqual([]);
      expect(errors).toEqual([]);
    });

    test('URL capture parameters and landscape weather repeat exactly', async ({ page }) => {
      test.setTimeout(180_000);
      const fogQuery = 'scene=landscape&quality=high&view=lake&time=9.5&weather=fog';
      const errors = await openCapture(page, backend, fogQuery);
      const fogA = await snapshot(page);
      expect(fogA.state).toMatchObject({
        scene: 'landscape',
        quality: 'high',
        view: 'lake',
        timeOfDay: 9.5,
        weather: 'fog',
        mode: 'capture',
      });
      expect(fogA.camera?.position[0]).toBeCloseTo(1.2, 4);
      expect(fogA.camera?.position[1]).toBeCloseTo(5.4, 4);
      expect(fogA.camera?.position[2]).toBeCloseTo(10.6, 4);
      expect(fogA.camera?.target[0]).toBeCloseTo(-3.2, 4);
      expect(fogA.camera?.target[2]).toBeCloseTo(-11.5, 4);
      expect(fogA.camera?.fov).toBeCloseTo(46, 3);
      expect(fogA.scene!.info.extras).toMatchObject({
        worldTier: 'high',
        weather: 'fog',
        timeOfDay: 9.5,
        weatherTransitioning: false,
        boat: true,
      });
      expect(Number(fogA.scene!.info.extras['loadedSectors'])).toBeGreaterThan(0);
      const fogFrame = await dataUrlPng(page);
      await expectNonBlank(fogFrame.png);
      expect(errors).toEqual([]);

      const freshErrors = await openCapture(page, backend, fogQuery);
      const fogFresh = await dataUrlPng(page);
      expectRepeatable(fogFrame.png, fogFresh.png);
      expect(freshErrors).toEqual([]);

      // Changing time and weather in capture mode re-renders synchronously.
      const clearFrame = await page.evaluate(async () => {
        const handle = window.__nexusShowcaseFinal!;
        handle.setWeather('clear');
        handle.setTimeOfDay(18);
        await new Promise((resolve) => setTimeout(resolve, 200));
        const snap = handle.snapshot();
        return {
          url: await handle.captureDataUrl(),
          state: { weather: snap.state.weather, timeOfDay: snap.state.timeOfDay },
          extras: {
            weather: snap.scene?.info.extras['weather'],
            timeOfDay: snap.scene?.info.extras['timeOfDay'],
            worldTier: snap.scene?.info.extras['worldTier'],
          },
          ready: snap.capture.ready,
        };
      });
      expect(clearFrame.state).toEqual({ weather: 'clear', timeOfDay: 18 });
      expect(clearFrame.extras).toEqual({ weather: 'clear', timeOfDay: 18, worldTier: 'high' });
      expect(clearFrame.ready).toBe(true);
      const clearPng = PNG.sync.read(
        Buffer.from(clearFrame.url.slice('data:image/png;base64,'.length), 'base64'),
      );
      await expectNonBlank(clearPng);
      expect(comparePng(fogFrame.png, clearPng).fraction).toBeGreaterThan(0.02);

      // Rain precipitation is also repeatable in pure capture mode.
      const rainA = await page.evaluate(async () => {
        const handle = window.__nexusShowcaseFinal!;
        handle.setWeather('rain');
        await new Promise((resolve) => setTimeout(resolve, 200));
        return {
          url: await handle.captureDataUrl(),
          weather: handle.snapshot().scene?.info.extras['weather'],
        };
      });
      expect(rainA.weather).toBe('rain');
      await openCapture(page, backend, 'scene=landscape&quality=high&view=lake&time=18&weather=rain');
      const rainB = await dataUrlPng(page);
      const rainPng = PNG.sync.read(
        Buffer.from(rainA.url.slice('data:image/png;base64,'.length), 'base64'),
      );
      expectRepeatable(rainPng, rainB.png);

      // Invalid URL values fall back to defaults.
      await openCapture(page, backend, 'scene=unknown&quality=ultra&view=missing');
      const fallback = await snapshot(page);
      expect(fallback.state.scene).toBe('interior');
      expect(fallback.state.quality).toBe('medium');
      expect(fallback.state.view).toBe('overview');
      expect(fallback.pipeline.quality).toBe('medium');
    });
  });
}

test('navigation links connect every demo to the final showcase', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = trackErrors(page);
  await page.goto('/index.html');
  await expect(page.locator('#final-link')).toBeVisible();
  await expect(page.locator('#final-link')).toHaveAttribute('href', '/final.html');
  await page.locator('#final-link').click();
  await page.waitForURL('**/final.html');
  await page.waitForFunction(
    () =>
      window.__nexusShowcaseFinal?.ready === true ||
      window.__nexusShowcaseFinalError !== undefined,
    undefined,
    { timeout: 60_000 },
  );
  expect(await page.evaluate(() => window.__nexusShowcaseFinalError ?? null)).toBeNull();
  await expect(page.locator('body')).toHaveAttribute('data-state', 'ready');
  const links = await page.locator('#top-links a').evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('href')),
  );
  expect(links).toEqual([
    '/index.html',
    '/showcase.html',
    '/world.html',
    '/physics.html',
    '/performance.html',
  ]);

  for (const path of ['/world.html', '/physics.html', '/performance.html', '/showcase.html']) {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    const finalLink = page.locator('a[href="/final.html"]');
    await expect(finalLink).toHaveCount(1);
    await expect(finalLink).toBeVisible();
  }
  expect(errors).toEqual([]);
});
