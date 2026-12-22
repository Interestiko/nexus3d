import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PNG } from 'pngjs';
import type {
  EffectCostReport,
  EffectName,
  Nexus,
  NexusParticles,
  NexusScene,
} from '../../src/index.js';

interface Phase4Lab {
  nexus: Nexus;
  ready: boolean;
  backend: string;
  giSupported: boolean;
}

interface Phase4Store {
  scene: NexusScene;
  particles: NexusParticles;
}

declare global {
  interface Window {
    __phase4Lab?: Phase4Lab;
    __phase4LabError?: string;
    __phase4Store?: Phase4Store;
  }
}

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
    requestedBackend === 'webgl2' ? '/phase4-fixture.html?backend=webgl2' : '/phase4-fixture.html',
  );
  await page.waitForFunction(
    () => window.__phase4Lab?.ready === true || window.__phase4LabError !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  const error = await page.evaluate(() => window.__phase4LabError ?? null);
  expect(error).toBeNull();
  const backend = await page.evaluate(() => window.__phase4Lab!.nexus.backend);
  test.skip(
    requestedBackend === 'webgpu' && backend !== 'webgpu',
    'WebGPU is not available in this browser.',
  );
  expect(backend).toBe(requestedBackend);
  return errors;
}

const CLIP = { x: 180, y: 90, width: 600, height: 420 };

async function capture(page: Page): Promise<PNG> {
  await page.waitForTimeout(110);
  return PNG.sync.read(await page.screenshot({ clip: CLIP }));
}

interface ImageStats {
  meanLuma: number;
  variance: number;
}

function imageStats(png: PNG): ImageStats {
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

interface ImageDifference {
  changedPixels: number;
  meanDifference: number;
  maxChannelDifference: number;
}

function imageDifference(a: PNG, b: PNG, threshold = 8): ImageDifference {
  if (a.width !== b.width || a.height !== b.height || a.data.length !== b.data.length) {
    throw new Error('Cannot compare images with different sizes.');
  }
  let changedPixels = 0;
  let sumDifference = 0;
  let maxChannelDifference = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const dr = Math.abs((a.data[i] ?? 0) - (b.data[i] ?? 0));
    const dg = Math.abs((a.data[i + 1] ?? 0) - (b.data[i + 1] ?? 0));
    const db = Math.abs((a.data[i + 2] ?? 0) - (b.data[i + 2] ?? 0));
    const maximum = Math.max(dr, dg, db);
    if (maximum > threshold) changedPixels += 1;
    sumDifference += dr + dg + db;
    if (maximum > maxChannelDifference) maxChannelDifference = maximum;
  }
  return {
    changedPixels,
    meanDifference: sumDifference / (a.data.length / 4) / 3,
    maxChannelDifference,
  };
}

const EFFECT_ORDER: EffectName[] = [
  'ao',
  'ssr',
  'gi',
  'contactShadows',
  'fog',
  'bloom',
  'dof',
  'colorGrading',
  'antiAliasing',
  'particles',
];

const EFFECT_CONFIGS: Record<string, Record<string, unknown>> = {
  ao: { radius: 0.55, thickness: 1.2, intensity: 2.2, samples: 16, resolutionScale: 1 },
  ssr: { intensity: 2, maxDistance: 14, thickness: 0.6, quality: 1, resolutionScale: 1 },
  gi: { intensity: 4, radius: 8, thickness: 1, slices: 2, steps: 12, resolutionScale: 1 },
  contactShadows: { intensity: 1.2, maxDistance: 0.8, thickness: 0.4, steps: 10 },
  fog: {
    density: 0.22,
    color: '#9db7d9',
    scattering: 1.6,
    height: 0.2,
    falloff: 0.15,
    maxDistance: 30,
  },
  bloom: { strength: 1.6, radius: 0.75, threshold: 0.45 },
  dof: { focusDistance: 4.8, focalLength: 1.1, bokehScale: 6 },
  colorGrading: { brightness: 1.1, contrast: 1.35, saturation: 1.7, temperature: 0.45, tint: 0.15 },
  antiAliasing: { mode: 'smaa' },
};

async function setupScene(page: Page): Promise<void> {
  await page.evaluate(() => {
    const lab = window.__phase4Lab!;
    const nx = lab.nexus;
    nx.toneMapping.configure({ mode: 'aces', exposure: 1 });
    nx.pipeline.configure({
      quality: 'high',
      bloom: false,
      vignette: false,
      ao: false,
      ssr: false,
      gi: false,
      contactShadows: false,
      fog: false,
      dof: false,
      colorGrading: false,
      antiAliasing: false,
    });

    const scene = nx.scenes.create({
      name: 'Phase 4 effects',
      background: '#05070b',
      environment: { preset: 'studio', intensity: 0.75 },
    });
    scene.cameras.add({ fov: 50, position: [0, 1.7, 6.2], lookAt: [0, 0.9, -0.4] });
    scene.lights.add({
      type: 'directional',
      color: '#fff1d6',
      intensity: 3.2,
      position: [3.5, 5.5, 4],
      target: [0, 0.8, 0],
      castShadow: true,
      shadowMapSize: 1024,
      shadowCameraSize: 8,
    });

    scene.objects.add({
      name: 'Reflective floor',
      geometry: { type: 'plane', width: 20, height: 20 },
      material: { color: '#7c8494', roughness: 0.28, metalness: 0.6 },
      rotation: [-90, 0, 0],
      castShadow: false,
      receiveShadow: true,
    });
    scene.objects.add({
      name: 'Back wall',
      geometry: { type: 'plane', width: 12, height: 6 },
      material: { color: '#4a5568', roughness: 0.85, metalness: 0 },
      position: [0, 2.4, -3.2],
      castShadow: false,
      receiveShadow: false,
    });
    scene.objects.add({
      name: 'Metal sphere',
      geometry: { type: 'sphere', radius: 0.85, widthSegments: 32, heightSegments: 16 },
      material: { color: '#e8edf5', metalness: 1, roughness: 0.05 },
      position: [0.95, 0.85, 0.35],
    });
    scene.objects.add({
      name: 'Matte sphere',
      geometry: { type: 'sphere', radius: 0.65, widthSegments: 32, heightSegments: 16 },
      material: { color: '#d9d4cc', roughness: 0.95, metalness: 0 },
      position: [-1.35, 0.65, 0.15],
    });
    scene.objects.add({
      name: 'Crate lower',
      geometry: { type: 'box', width: 1.1, height: 1.1, depth: 1.1 },
      material: { color: '#aab0b8', roughness: 0.9, metalness: 0 },
      position: [-0.35, 0.55, -0.85],
    });
    scene.objects.add({
      name: 'Crate upper',
      geometry: { type: 'box', width: 0.78, height: 0.78, depth: 0.78 },
      material: { color: '#9aa0a8', roughness: 0.9, metalness: 0 },
      position: [-0.12, 1.49, -0.85],
    });
    scene.objects.add({
      name: 'Red wall',
      geometry: { type: 'box', width: 0.3, height: 2.4, depth: 2.2 },
      material: { color: '#d92d20', roughness: 0.9, metalness: 0 },
      position: [-2.65, 1.2, -1.0],
    });
    scene.objects.add({
      name: 'Teal wall',
      geometry: { type: 'box', width: 0.3, height: 2.4, depth: 2.2 },
      material: { color: '#14b8a6', roughness: 0.9, metalness: 0 },
      position: [2.65, 1.2, -1.0],
    });
    scene.objects.add({
      name: 'Glow sphere',
      geometry: { type: 'sphere', radius: 0.22, widthSegments: 24, heightSegments: 12 },
      material: { color: '#050505', emissive: '#ffb347', emissiveIntensity: 6, roughness: 0.5 },
      position: [1.9, 2.05, -0.9],
    });
    scene.objects.add({
      name: 'Glow small',
      geometry: { type: 'sphere', radius: 0.14, widthSegments: 20, heightSegments: 10 },
      material: { color: '#050505', emissive: '#ff7a59', emissiveIntensity: 5, roughness: 0.5 },
      position: [2.25, 2.45, -1.1],
    });
    scene.objects.add({
      name: 'Near block',
      geometry: { type: 'box', width: 0.55, height: 0.55, depth: 0.55 },
      material: { color: '#c4b5fd', roughness: 0.7, metalness: 0 },
      position: [-2.0, 0.55, 3.35],
    });

    const particles = scene.particles.add({
      name: 'Dust',
      count: 350,
      position: [0, 0.25, 0.9],
      color: '#9fd4ff',
      size: 0.09,
      speed: 0.45,
      spread: 2.2,
      height: 2.8,
      opacity: 0.95,
      blending: 'additive',
    });
    particles.setEnabled(false);
    (window as Window & { __phase4Store?: unknown }).__phase4Store = { scene, particles };
    nx.renderFrame(1 / 60);
  });
}

async function renderPipelineState(
  page: Page,
  options: Record<string, unknown>,
): Promise<void> {
  await page.evaluate(async (pipelineOptions) => {
    const nx = window.__phase4Lab!.nexus;
    nx.pipeline.configure(pipelineOptions);
    nx.renderFrame(1 / 60);
    // SMAA loads its lookup images asynchronously, so give it a moment before the final frame.
    await new Promise((resolve) => setTimeout(resolve, 80));
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    nx.renderFrame(1 / 60);
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    nx.renderFrame(1 / 60);
  }, options);
}

const ALL_OFF = {
  quality: 'high',
  bloom: false,
  vignette: false,
  ao: false,
  ssr: false,
  gi: false,
  contactShadows: false,
  fog: false,
  dof: false,
  colorGrading: false,
  antiAliasing: false,
};

for (const requestedBackend of ['webgpu', 'webgl2'] as const) {
  test(`toggles every effect on and off and renders its fallback (${requestedBackend})`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const errors = await openLab(page, requestedBackend);
    await setupScene(page);
    const giSupported = await page.evaluate(() => window.__phase4Lab!.giSupported);

    await renderPipelineState(page, ALL_OFF);
    const off = await capture(page);
    const offStats = imageStats(off);
    expect(offStats.meanLuma).toBeGreaterThan(2);
    expect(offStats.variance).toBeGreaterThan(8);

    for (const effect of EFFECT_ORDER) {
      if (effect === 'particles') continue;
      const settings = EFFECT_CONFIGS[effect] ?? {};

      await renderPipelineState(page, {
        ...ALL_OFF,
        [effect]: { ...settings, enabled: true, fallback: false },
      });
      const primary = await capture(page);
      const primaryState = await page.evaluate(() => window.__phase4Lab!.nexus.pipeline.snapshot());
      const primarySnapshot = (primaryState as unknown as Record<string, { fallbackActive: boolean }>)[
        effect
      ];

      await renderPipelineState(page, {
        ...ALL_OFF,
        [effect]: { ...settings, enabled: true, fallback: true },
      });
      const fallback = await capture(page);
      const fallbackStats = imageStats(fallback);
      const fallbackState = await page.evaluate(() => window.__phase4Lab!.nexus.pipeline.snapshot());
      const fallbackSnapshot = (fallbackState as unknown as Record<
        string,
        { fallbackActive: boolean }
      >)[effect];

      await renderPipelineState(page, ALL_OFF);
      const offAgain = await capture(page);
      const toggleDiff = imageDifference(off, offAgain, 10);

      const primaryDiff = imageDifference(off, primary, effect === 'antiAliasing' ? 2 : 8);
      const fallbackVsOff = imageDifference(off, fallback, effect === 'antiAliasing' ? 2 : 8);
      const primaryVsFallback = imageDifference(primary, fallback, 4);

      // Runtime toggle must restore the off image.
      expect(toggleDiff.changedPixels, `${effect}: turning the effect off restores the image`).toBeLessThan(80);

      // Fallback state is reported.
      expect(fallbackSnapshot?.fallbackActive, `${effect}: fallbackActive`).toBe(true);
      expect(fallbackStats.meanLuma, `${effect}: fallback image is not blank`).toBeGreaterThan(2);
      expect(fallbackStats.variance, `${effect}: fallback image has detail`).toBeGreaterThan(5);

      if (effect === 'gi' && !giSupported) {
        // WebGPU without the required float render target uses the fallback automatically.
        expect(primarySnapshot?.fallbackActive, 'gi: automatic fallbackActive').toBe(true);
        expect(primaryVsFallback.changedPixels, 'gi: fallback matches unsupported primary').toBeLessThan(60);
        continue;
      }

      expect(primarySnapshot?.fallbackActive, `${effect}: primary fallbackActive`).toBe(false);
      expect(primaryDiff.changedPixels, `${effect}: on differs from off`).toBeGreaterThan(
        effect === 'antiAliasing' ? 150 : 300,
      );
      expect(primaryDiff.maxChannelDifference, `${effect}: on/off max difference`).toBeGreaterThan(5);
      if (effect === 'contactShadows') {
        // Contact shadows darken occluded contact regions instead of only changing pixels.
        expect(imageStats(primary).meanLuma, 'contactShadows: primary darkens the image').toBeLessThan(
          offStats.meanLuma,
        );
      }

      if (effect === 'ssr' || effect === 'gi' || effect === 'contactShadows') {
        // These fallbacks deliberately leave environment lighting only.
        expect(fallbackVsOff.changedPixels, `${effect}: fallback equals off`).toBeLessThan(80);
        expect(primaryVsFallback.changedPixels, `${effect}: fallback differs from primary`).toBeGreaterThan(300);
      } else {
        expect(primaryVsFallback.changedPixels, `${effect}: fallback differs from primary`).toBeGreaterThan(40);
        if (effect !== 'antiAliasing') {
          expect(fallbackVsOff.changedPixels, `${effect}: fallback changes the image`).toBeGreaterThan(200);
        }
      }
    }

    // Particles: enabled vs disabled and the Points fallback.
    await renderPipelineState(page, ALL_OFF);
    const particlesOff = await capture(page);
    await page.evaluate(async () => {
      const store = window.__phase4Store!;
      store.particles.setEnabled(true);
      const nx = window.__phase4Lab!.nexus;
      nx.renderFrame(1 / 60);
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      nx.renderFrame(1 / 60);
    });
    const particlesOn = await capture(page);
    const particlesState = await page.evaluate(
      () => window.__phase4Lab!.nexus.pipeline.snapshot(),
    );
    await page.evaluate(async () => {
      const store = window.__phase4Store!;
      store.particles.setFallback(true);
      const nx = window.__phase4Lab!.nexus;
      nx.renderFrame(1 / 60);
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      nx.renderFrame(1 / 60);
    });
    const particlesFallback = await capture(page);
    await page.evaluate(() => {
      const store = window.__phase4Store!;
      store.particles.setEnabled(false);
      store.particles.setFallback(false);
      window.__phase4Lab!.nexus.renderFrame(1 / 60);
    });
    const particlesOffAgain = await capture(page);

    const particlesOnDiff = imageDifference(particlesOff, particlesOn, 4);
    const particlesFallbackDiff = imageDifference(particlesOff, particlesFallback, 4);
    const particlesPrimaryVsFallback = imageDifference(particlesOn, particlesFallback, 4);
    const particlesToggleDiff = imageDifference(particlesOff, particlesOffAgain, 10);

    expect(particlesOnDiff.changedPixels, 'particles: on differs from off').toBeGreaterThan(100);
    expect(particlesFallbackDiff.changedPixels, 'particles: fallback changes image').toBeGreaterThan(100);
    expect(particlesPrimaryVsFallback.changedPixels, 'particles: fallback differs from primary').toBeGreaterThan(40);
    expect(particlesToggleDiff.changedPixels, 'particles: disable restores image').toBeLessThan(80);
    expect(particlesState.effects).toEqual([]);
    expect(imageStats(particlesOn).meanLuma).toBeGreaterThan(offStats.meanLuma - 2);

    expect(errors).toEqual([]);
  });

  test(`measures cost for every effect and restores state (${requestedBackend})`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const errors = await openLab(page, requestedBackend);
    await setupScene(page);

    const result = await page.evaluate(async () => {
      const store = window.__phase4Store!;
      store.particles.setEnabled(true);
      const nx = window.__phase4Lab!.nexus;
      nx.pipeline.configure({
        quality: 'high',
        ao: { enabled: true, fallback: false },
        ssr: { enabled: true, fallback: false },
        gi: { enabled: true, fallback: false },
        contactShadows: { enabled: true, fallback: false },
        fog: { enabled: true, fallback: false },
        bloom: { enabled: true, fallback: false },
        dof: { enabled: true, fallback: false },
        colorGrading: { enabled: true, fallback: false },
        antiAliasing: { enabled: true, mode: 'smaa', fallback: false },
        vignette: false,
      });
      nx.renderFrame(1 / 60);
      const before = nx.pipeline.snapshot();
      const report = await nx.pipeline.measureCost({ frames: 1, warmup: 0 });
      const after = nx.pipeline.snapshot();
      const backend = nx.backend;
      return { before, after, report, backend };
    });

    expect(result.report.backend).toBe(requestedBackend);
    expect(result.report.method).toBe('raf');
    expect(result.report.frames).toBe(1);
    expect(result.report.effects.map((entry: EffectCostReport['effects'][number]) => entry.effect)).toEqual(
      EFFECT_ORDER,
    );
    for (const entry of result.report.effects) {
      expect(entry.baselineMs, `${entry.effect}: baselineMs`).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(entry.baselineMs), `${entry.effect}: finite baseline`).toBe(true);
      if (entry.effect === 'particles') {
        expect(entry.present).toBe(true);
        expect(entry.enabledMs).not.toBeNull();
        expect(entry.fallbackMs).not.toBeNull();
        expect(entry.costMs).toBeGreaterThanOrEqual(0);
        expect(entry.fallbackCostMs).toBeGreaterThanOrEqual(0);
      } else {
        expect(entry.present).toBe(true);
        expect(entry.enabledMs, `${entry.effect}: enabledMs`).not.toBeNull();
        expect(entry.fallbackMs, `${entry.effect}: fallbackMs`).not.toBeNull();
        expect(entry.costMs, `${entry.effect}: costMs`).toBeGreaterThanOrEqual(0);
        expect(entry.fallbackCostMs, `${entry.effect}: fallbackCostMs`).toBeGreaterThanOrEqual(0);
      }
      expect(typeof entry.fallback).toBe('string');
      expect(entry.fallback.length).toBeGreaterThan(0);
    }
    const fallbackNames = Object.fromEntries(
      result.report.effects.map((entry: EffectCostReport['effects'][number]) => [
        entry.effect,
        entry.fallback,
      ]),
    );
    expect(fallbackNames).toEqual({
      ao: 'ssao',
      ssr: 'environment-only',
      gi: 'environment-only',
      contactShadows: 'disabled',
      fog: 'analytic',
      bloom: 'glow',
      dof: 'blur',
      colorGrading: 'basic',
      antiAliasing: 'fxaa',
      particles: 'points',
    });
    const measured = result.report.effects.flatMap(
      (entry: EffectCostReport['effects'][number]) => [
        entry.baselineMs,
        entry.enabledMs ?? 0,
        entry.fallbackMs ?? 0,
      ],
    );
    expect(Math.max(...measured), 'at least one measured frame time is above zero').toBeGreaterThan(0);
    expect(result.after).toEqual(result.before);
    expect(errors).toEqual([]);
  });

  test(`pauses and resumes the loop and keeps render targets bounded (${requestedBackend})`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const errors = await openLab(page, requestedBackend);
    await setupScene(page);

    const measure = await page.evaluate(async () => {
      const nx = window.__phase4Lab!.nexus;
      const store = window.__phase4Store!;
      nx.pipeline.configure({ quality: 'high', bloom: { enabled: true } });
      store.particles.setEnabled(true);
      nx.start();
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      const framesBefore = nx.stats.snapshot().frames;
      const runningBefore = nx.running;
      const report = await nx.pipeline.measureCost({
        frames: 1,
        warmup: 0,
        effects: ['bloom', 'particles'],
      });
      return {
        report,
        runningBefore,
        runningAfter: nx.running,
        framesBefore,
        particlesEnabled: store.particles.enabled,
      };
    });

    expect(measure.runningBefore).toBe(true);
    expect(measure.runningAfter).toBe(true);
    expect(measure.particlesEnabled).toBe(true);
    expect(measure.report.effects.map((entry) => entry.effect)).toEqual(['bloom', 'particles']);
    await expect
      .poll(async () => page.evaluate(() => window.__phase4Lab!.nexus.stats.snapshot().frames))
      .toBeGreaterThan(measure.framesBefore);

    await page.evaluate(async () => {
      const nx = window.__phase4Lab!.nexus;
      nx.stop();
      await new Promise((resolve) => setTimeout(resolve, 80));
    });

    const rebuildOptions = {
      quality: 'high',
      ao: false,
      ssr: false,
      gi: false,
      fog: false,
      bloom: { enabled: true, fallback: true },
      dof: { enabled: true, fallback: true },
      colorGrading: false,
      antiAliasing: { enabled: true, mode: 'smaa', fallback: false },
      vignette: false,
    };
    const memory: Array<{ renderTargets: number; textures: number }> = [];
    for (let cycle = 0; cycle < 3; cycle += 1) {
      await renderPipelineState(page, rebuildOptions);
      memory.push(
        await page.evaluate(() => {
          const memorySnapshot = window.__phase4Lab!.nexus.stats.snapshot().memory;
          return {
            renderTargets: memorySnapshot.renderTargets,
            textures: memorySnapshot.textures,
          };
        }),
      );
    }

    // The first cycle loads SMAA lookup images; later rebuilds must not grow GPU memory.
    expect(memory[2]!.renderTargets).toBeGreaterThan(0);
    expect(memory[2]!.renderTargets).toBeLessThanOrEqual(memory[1]!.renderTargets + 1);
    expect(memory[2]!.textures).toBeLessThanOrEqual(memory[1]!.textures + 2);
    expect(errors).toEqual([]);
  });
}
