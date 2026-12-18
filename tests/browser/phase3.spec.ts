import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PNG } from 'pngjs';
import type {
  EnvironmentOptions,
  MaterialLibrarySnapshot,
  Nexus,
  NexusLight,
  NexusMaterial,
  NexusObject,
  NexusScene,
  NexusTexture,
  TextureManagerSnapshot,
} from '../../src/index.js';

interface Phase3Lab {
  nexus: Nexus;
  ready: boolean;
  backend: string;
  createTslCustomMaterial: () => NexusMaterial;
  createShaderMaterialHandle: () => NexusMaterial;
}

interface Phase3Store {
  nx: Nexus;
  scene: NexusScene;
  object: NexusObject;
  backdrop: NexusObject | null;
  materials: Record<string, NexusMaterial>;
  textures: Record<string, NexusTexture>;
  lights: Record<string, NexusLight>;
}

declare global {
  interface Window {
    __phase3Lab?: Phase3Lab;
    __phase3LabError?: string;
    __phase3Store?: Phase3Store;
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
    requestedBackend === 'webgl2' ? '/phase3-fixture.html?backend=webgl2' : '/phase3-fixture.html',
  );
  await page.waitForFunction(
    () => window.__phase3Lab?.ready === true || window.__phase3LabError !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  const error = await page.evaluate(() => window.__phase3LabError ?? null);
  expect(error).toBeNull();
  const backend = await page.evaluate(() => window.__phase3Lab!.nexus.backend);
  test.skip(
    requestedBackend === 'webgpu' && backend !== 'webgpu',
    'WebGPU is not available in this browser.',
  );
  expect(backend).toBe(requestedBackend);
  return errors;
}

interface ClipRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const CLIP: ClipRect = { x: 180, y: 90, width: 600, height: 420 };

async function capture(page: Page, clip: ClipRect = CLIP): Promise<PNG> {
  await page.waitForTimeout(110);
  return PNG.sync.read(await page.screenshot({ clip }));
}

async function renderMaterial(
  page: Page,
  key: string,
  options: { backdrop?: boolean; clip?: ClipRect } = {},
): Promise<PNG> {
  await page.evaluate(
    ({ materialKey, showBackdrop }) => {
      const store = window.__phase3Store!;
      const material = store.materials[materialKey];
      if (material === undefined) throw new Error(`Missing material: ${materialKey}`);
      store.object.setMaterial(material);
      if (store.backdrop !== null) store.backdrop.setVisible(showBackdrop);
      store.nx.renderFrame(1 / 60);
    },
    { materialKey: key, showBackdrop: options.backdrop ?? false },
  );
  return capture(page, options.clip ?? CLIP);
}

interface ImageStats {
  meanLuma: number;
  meanR: number;
  meanG: number;
  meanB: number;
  variance: number;
}

function imageStats(png: PNG): ImageStats {
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumLuma = 0;
  let sumSquares = 0;
  const count = png.width * png.height;
  for (let i = 0; i < png.data.length; i += 4) {
    const r = png.data[i] ?? 0;
    const g = png.data[i + 1] ?? 0;
    const b = png.data[i + 2] ?? 0;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sumR += r;
    sumG += g;
    sumB += b;
    sumLuma += luma;
    sumSquares += luma * luma;
  }
  const meanLuma = sumLuma / count;
  return {
    meanLuma,
    meanR: sumR / count,
    meanG: sumG / count,
    meanB: sumB / count,
    variance: sumSquares / count - meanLuma * meanLuma,
  };
}

interface ImageDifference {
  changedPixels: number;
  meanDifference: number;
  maxChannelDifference: number;
}

function imageDifference(a: PNG, b: PNG): ImageDifference {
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
    if (maximum > 12) changedPixels += 1;
    sumDifference += dr + dg + db;
    if (maximum > maxChannelDifference) maxChannelDifference = maximum;
  }
  return {
    changedPixels,
    meanDifference: sumDifference / (a.data.length / 4) / 3,
    maxChannelDifference,
  };
}

for (const requestedBackend of ['webgpu', 'webgl2'] as const) {
  test(`compiles every material on ${requestedBackend} and reports GLSL limits`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await openLab(page, requestedBackend);

    const result = await page.evaluate(async () => {
      const lab = window.__phase3Lab!;
      const nx = lab.nexus;
      const checker = nx.textures.create({
        type: 'checker',
        cells: 4,
        width: 32,
        height: 32,
        repeat: [2, 2],
      });
      const noise = nx.textures.create({ type: 'noise', cells: 4, width: 32, height: 32 });
      const normal = nx.textures.create({ type: 'normal', cells: 4, width: 32, height: 32 });
      const gradient = nx.textures.create({
        type: 'gradient',
        colorA: '#102040',
        colorB: '#f0b040',
        width: 32,
        height: 32,
      });

      const materials = [
        nx.materials.create(),
        nx.materials.create({
          preset: 'standard',
          map: checker,
          normalMap: normal,
          normalScale: 0.8,
          roughnessMap: noise,
          metalnessMap: noise,
          emissiveMap: gradient,
          emissive: '#ff8800',
          emissiveIntensity: 0.4,
          aoMap: noise,
          alphaMap: noise,
          displacementMap: noise,
          displacementScale: 0.2,
        }),
        nx.materials.create({ preset: 'matte' }),
        nx.materials.create({ preset: 'metal', roughnessMap: noise }),
        nx.materials.create({ preset: 'plastic' }),
        nx.materials.create({
          preset: 'glass',
          map: checker,
          transmissionMap: noise,
          thicknessMap: noise,
        }),
        nx.materials.create({ preset: 'emissive', emissiveMap: gradient }),
        nx.materials.create({ preset: 'subsurface' }),
        nx.materials.create({
          type: 'physical',
          clearcoat: 0.7,
          clearcoatRoughness: 0.2,
          sheen: 0.4,
          sheenColor: '#88ccff',
          specularIntensity: 0.6,
          iridescence: 0.3,
          anisotropy: 0.4,
          dispersion: 0.2,
          transmission: 0.5,
          thickness: 0.4,
          ior: 1.4,
        }),
        nx.materials.create({
          type: 'subsurface',
          subsurface: { color: '#ff8844', distortion: 0.2, attenuation: 0.9 },
        }),
        lab.createTslCustomMaterial(),
      ];

      const scene = nx.scenes.create({ name: 'Compile gate', background: '#101820' });
      scene.setEnvironment({ preset: 'studio' });
      scene.cameras.add({ position: [0, 1.5, 7], lookAt: [0, 0.8, 0] });
      scene.lights.add({ type: 'directional', intensity: 2, position: [3, 5, 4] });
      materials.forEach((material, index) => {
        scene.objects.add({
          geometry: { type: 'sphere', radius: 0.42, widthSegments: 16, heightSegments: 8 },
          material,
          position: [((index % 6) - 2.5) * 1.15, index < 6 ? 1.4 : 0.35, 0],
        });
      });

      const duplicateMatte = nx.materials.create({ preset: 'matte' });
      const report = await nx.materials.compile();
      const cached = await nx.materials.compile(materials[0]);
      nx.renderFrame(1 / 60);
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      nx.renderFrame(1 / 60);

      const shader = lab.createShaderMaterialHandle();
      const shaderReport = await nx.materials.compile(shader);
      const secondShaderReport = await nx.materials.compile(shader);

      return {
        backend: nx.backend,
        report,
        cached,
        shaderReport,
        secondShaderReport,
        snapshot: nx.materials.snapshot(),
        textureSnapshot: nx.textures.snapshot(),
        materialTypes: materials.map((material) => material.type),
        cacheReused: duplicateMatte === materials[2],
      };
    });

    expect(result.report.backend).toBe(requestedBackend);
    expect(result.report.results).toHaveLength(11);
    expect(result.report.compiled).toBe(11);
    expect(result.report.unsupported).toBe(0);
    expect(result.report.results.every((entry) => entry.status === 'compiled')).toBe(true);
    expect(result.report.results.every((entry) => entry.cached === false)).toBe(true);
    expect(result.report.results.every((entry) => entry.limit === undefined)).toBe(true);
    expect(result.cacheReused).toBe(true);
    expect(result.materialTypes).toEqual([
      'standard',
      'standard',
      'standard',
      'standard',
      'physical',
      'physical',
      'standard',
      'subsurface',
      'physical',
      'subsurface',
      'custom',
    ]);

    expect(result.cached.backend).toBe(requestedBackend);
    expect(result.cached.results).toHaveLength(1);
    expect(result.cached.compiled).toBe(1);
    expect(result.cached.results[0]).toMatchObject({ status: 'compiled', cached: true });

    expect(result.shaderReport.unsupported).toBe(1);
    expect(result.shaderReport.compiled).toBe(0);
    const unsupported = result.shaderReport.results[0];
    expect(unsupported?.status).toBe('unsupported');
    expect(unsupported?.cached).toBe(false);
    expect(unsupported?.limit).toContain('ShaderMaterial');
    expect(unsupported?.limit).toContain(requestedBackend);
    expect(unsupported?.limit).toContain('TSL NodeMaterial');
    expect(result.secondShaderReport.results[0]).toMatchObject({
      status: 'unsupported',
      cached: true,
    });
    expect(result.secondShaderReport.results[0]?.limit).toBe(unsupported?.limit);

    const snapshot = result.snapshot as MaterialLibrarySnapshot;
    expect(snapshot.materials).toBe(12);
    expect(snapshot.custom).toBe(2);
    expect(snapshot.builtIn).toBe(10);
    expect(snapshot.cacheHits).toBe(1);
    expect(snapshot.shaderCache.backend).toBe(requestedBackend);
    expect(snapshot.shaderCache.entries).toBe(12);
    expect(snapshot.shaderCache.compiled).toBe(11);
    expect(snapshot.shaderCache.unsupported).toBe(1);
    expect(snapshot.shaderCache.hits).toBe(2);

    const textures = result.textureSnapshot as TextureManagerSnapshot;
    expect(textures).toEqual({ count: 4, live: 4, procedural: 4, loaded: 0 });

    await page.waitForTimeout(120);
    const image = await page.screenshot({ clip: { x: 200, y: 80, width: 560, height: 440 } });
    expect(image.length).toBeGreaterThan(1000);
    await page.evaluate(() => window.__phase3Lab!.nexus.stop());
    expect(errors).toEqual([]);
  });

  test(`maps, metalness, and roughness change rendered pixels (${requestedBackend})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await openLab(page, requestedBackend);

    await page.evaluate(() => {
      const lab = window.__phase3Lab!;
      const nx = lab.nexus;
      nx.pipeline.configure({ quality: 'high', bloom: false, vignette: false });
      nx.toneMapping.configure({ mode: 'aces', exposure: 1 });

      const checker = nx.textures.create({
        type: 'checker',
        width: 64,
        height: 64,
        cells: 4,
        colorA: '#ff5a3c',
        colorB: '#32b8ff',
        repeat: [2, 2],
      });
      const noise = nx.textures.create({ type: 'noise', width: 64, height: 64, cells: 5 });
      const roughChecker = nx.textures.create({
        type: 'checker',
        width: 64,
        height: 64,
        cells: 4,
        colorA: '#000000',
        colorB: '#ffffff',
      });
      const metalChecker = nx.textures.create({
        type: 'checker',
        width: 64,
        height: 64,
        cells: 4,
        colorA: '#000000',
        colorB: '#ffffff',
      });

      const scene = nx.scenes.create({
        name: 'Material factors',
        background: '#0b0d12',
        environment: { preset: 'studio', intensity: 0.9 },
      });
      scene.cameras.add({ fov: 40, position: [0, 0.3, 4.4], lookAt: [0, 0, 0] });
      scene.lights.add({
        type: 'directional',
        intensity: 3.2,
        color: '#ffffff',
        position: [3, 5, 4],
        target: [0, 0, 0],
      });

      const materials = {
        plain: nx.materials.create({ color: '#d0d0d0', metalness: 0, roughness: 0.5 }),
        mapped: nx.materials.create({
          color: '#ffffff',
          metalness: 0,
          roughness: 0.5,
          map: checker,
        }),
        metalZero: nx.materials.create({ color: '#d8dee9', metalness: 0, roughness: 0.25 }),
        metalOne: nx.materials.create({ color: '#d8dee9', metalness: 1, roughness: 0.25 }),
        roughLow: nx.materials.create({ color: '#d8dee9', metalness: 1, roughness: 0.04 }),
        roughHigh: nx.materials.create({ color: '#d8dee9', metalness: 1, roughness: 0.95 }),
        roughFlat: nx.materials.create({ color: '#ffffff', metalness: 0, roughness: 1 }),
        roughMapped: nx.materials.create({
          color: '#ffffff',
          metalness: 0,
          roughness: 1,
          roughnessMap: roughChecker,
        }),
        metalMapped: nx.materials.create({
          color: '#d8dee9',
          metalness: 1,
          roughness: 0.25,
          metalnessMap: metalChecker,
        }),
      };

      const object = scene.objects.add({
        geometry: { type: 'sphere', radius: 1, widthSegments: 48, heightSegments: 24 },
        material: materials.plain,
      });

      window.__phase3Store = {
        nx,
        scene,
        object,
        backdrop: null,
        materials,
        textures: { checker, noise, roughChecker, metalChecker },
        lights: {},
      };
    });

    const plain = imageStats(await renderMaterial(page, 'plain'));
    const mapped = await renderMaterial(page, 'mapped');
    const mappedStats = imageStats(mapped);
    const mapDiff = imageDifference(await renderMaterial(page, 'mapped'), await renderMaterial(page, 'plain'));
    expect(mapDiff.changedPixels).toBeGreaterThan(2000);
    expect(mapDiff.maxChannelDifference).toBeGreaterThan(40);
    expect(mappedStats.variance).toBeGreaterThan(30);
    expect(plain.variance).toBeGreaterThan(20);

    const metalZero = await renderMaterial(page, 'metalZero');
    const metalOne = await renderMaterial(page, 'metalOne');
    const metalDiff = imageDifference(metalZero, metalOne);
    expect(metalDiff.changedPixels).toBeGreaterThan(2000);
    expect(metalDiff.maxChannelDifference).toBeGreaterThan(30);

    const roughLow = await renderMaterial(page, 'roughLow');
    const roughHigh = await renderMaterial(page, 'roughHigh');
    const roughDiff = imageDifference(roughLow, roughHigh);
    expect(roughDiff.changedPixels).toBeGreaterThan(1500);
    expect(roughDiff.maxChannelDifference).toBeGreaterThan(15);

    const roughFlat = await renderMaterial(page, 'roughFlat');
    const roughMapped = await renderMaterial(page, 'roughMapped');
    const roughMapDiff = imageDifference(roughFlat, roughMapped);
    expect(roughMapDiff.changedPixels).toBeGreaterThan(1200);
    expect(roughMapDiff.maxChannelDifference).toBeGreaterThan(10);

    const metalMapped = await renderMaterial(page, 'metalMapped');
    const metalMapDiff = imageDifference(metalOne, metalMapped);
    expect(metalMapDiff.changedPixels).toBeGreaterThan(1500);
    expect(metalMapDiff.maxChannelDifference).toBeGreaterThan(20);

    expect(imageStats(mapped).meanLuma).toBeGreaterThan(10);
    expect(errors).toEqual([]);
  });

  test(`emission, transmission, and subsurface change rendered pixels (${requestedBackend})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await openLab(page, requestedBackend);

    await page.evaluate(() => {
      const lab = window.__phase3Lab!;
      const nx = lab.nexus;
      nx.pipeline.configure({ quality: 'high', bloom: false, vignette: false });
      nx.toneMapping.configure({ mode: 'aces', exposure: 1 });

      const checker = nx.textures.create({
        type: 'checker',
        width: 64,
        height: 64,
        cells: 4,
        colorA: '#ffd166',
        colorB: '#1b9aaa',
      });
      const blackout = nx.textures.create({
        type: 'gradient',
        width: 8,
        height: 8,
        colorA: '#000000',
        colorB: '#000000',
      });
      const whiteout = nx.textures.create({
        type: 'gradient',
        width: 8,
        height: 8,
        colorA: '#ffffff',
        colorB: '#ffffff',
      });

      const scene = nx.scenes.create({
        name: 'Emission and glass',
        background: '#05070b',
        environment: { preset: 'studio', intensity: 0.85 },
      });
      scene.cameras.add({ fov: 40, position: [0, 0, 4.3], lookAt: [0, 0, 0] });
      scene.lights.add({
        type: 'directional',
        intensity: 3.4,
        color: '#ffffff',
        position: [-2.5, 3.5, 4.5],
        target: [0, 0, 0],
      });

      const materials = {
        emissiveOff: nx.materials.create({
          color: '#2a2a2a',
          roughness: 0.5,
          metalness: 0,
          emissive: '#000000',
          emissiveIntensity: 0,
        }),
        emissiveOn: nx.materials.create({
          color: '#2a2a2a',
          roughness: 0.5,
          metalness: 0,
          emissive: '#ff7a2f',
          emissiveIntensity: 3,
        }),
        emissiveFlat: nx.materials.create({
          color: '#1a1a1a',
          roughness: 0.5,
          metalness: 0,
          emissive: '#ffffff',
          emissiveIntensity: 2.4,
        }),
        emissiveMapped: nx.materials.create({
          color: '#1a1a1a',
          roughness: 0.5,
          metalness: 0,
          emissive: '#ffffff',
          emissiveIntensity: 2.4,
          emissiveMap: checker,
        }),
        backdrop: nx.materials.create({
          color: '#ffffff',
          roughness: 0.8,
          metalness: 0,
          map: checker,
        }),
        opaque: nx.materials.create({ color: '#e0e0e0', roughness: 0.2, metalness: 0 }),
        glass: nx.materials.create({
          preset: 'glass',
          transmission: 1,
          thickness: 0.6,
          ior: 1.5,
          roughness: 0.03,
          color: '#ffffff',
        }),
        glassBlocked: nx.materials.create({
          preset: 'glass',
          transmission: 1,
          thickness: 0.6,
          ior: 1.5,
          roughness: 0.03,
          color: '#ffffff',
          transmissionMap: blackout,
        }),
        glassClearMap: nx.materials.create({
          preset: 'glass',
          transmission: 1,
          thickness: 0.6,
          ior: 1.5,
          roughness: 0.03,
          color: '#ffffff',
          transmissionMap: whiteout,
        }),
        matteBase: nx.materials.create({ color: '#e6a58a', roughness: 0.55, metalness: 0 }),
        subsurface: nx.materials.create({
          preset: 'subsurface',
          subsurface: {
            color: '#ff3300',
            distortion: 0.2,
            ambient: 0.15,
            attenuation: 1.2,
            power: 2,
            scale: 18,
          },
        }),
      };

      const object = scene.objects.add({
        geometry: { type: 'sphere', radius: 0.9, widthSegments: 48, heightSegments: 24 },
        material: materials.opaque,
      });
      const backdrop = scene.objects.add({
        name: 'Backdrop',
        geometry: { type: 'plane', width: 5, height: 5 },
        material: materials.backdrop,
        position: [0, 0, -1.5],
        castShadow: false,
        receiveShadow: false,
        visible: false,
      });

      window.__phase3Store = {
        nx,
        scene,
        object,
        backdrop,
        materials,
        textures: { checker, blackout, whiteout },
        lights: {},
      };
    });

    const emissiveOff = await renderMaterial(page, 'emissiveOff');
    const emissiveOn = await renderMaterial(page, 'emissiveOn');
    const emissiveDiff = imageDifference(emissiveOff, emissiveOn);
    const offStats = imageStats(emissiveOff);
    const onStats = imageStats(emissiveOn);
    expect(emissiveDiff.changedPixels).toBeGreaterThan(2000);
    expect(onStats.meanLuma).toBeGreaterThan(offStats.meanLuma + 10);
    expect(onStats.meanR).toBeGreaterThan(onStats.meanB + 8);

    const emissiveFlat = await renderMaterial(page, 'emissiveFlat');
    const emissiveMapped = await renderMaterial(page, 'emissiveMapped');
    const emissiveMapDiff = imageDifference(emissiveFlat, emissiveMapped);
    expect(emissiveMapDiff.changedPixels).toBeGreaterThan(1500);
    expect(emissiveMapDiff.maxChannelDifference).toBeGreaterThan(25);

    const opaque = await renderMaterial(page, 'opaque', { backdrop: true });
    const glass = await renderMaterial(page, 'glass', { backdrop: true });
    const transmissionDiff = imageDifference(opaque, glass);
    expect(transmissionDiff.changedPixels).toBeGreaterThan(2500);
    expect(transmissionDiff.maxChannelDifference).toBeGreaterThan(30);
    expect(imageStats(glass).variance).toBeGreaterThan(50);
    expect(imageStats(glass).meanLuma).toBeGreaterThan(15);

    const glassClearMap = await renderMaterial(page, 'glassClearMap', { backdrop: true });
    const glassBlocked = await renderMaterial(page, 'glassBlocked', { backdrop: true });
    const transmissionMapDiff = imageDifference(glassClearMap, glassBlocked);
    expect(transmissionMapDiff.changedPixels).toBeGreaterThan(1500);
    expect(transmissionMapDiff.maxChannelDifference).toBeGreaterThan(20);

    const matteBase = await renderMaterial(page, 'matteBase');
    const subsurface = await renderMaterial(page, 'subsurface');
    const subsurfaceDiff = imageDifference(matteBase, subsurface);
    expect(subsurfaceDiff.changedPixels).toBeGreaterThan(1200);
    expect(subsurfaceDiff.maxChannelDifference).toBeGreaterThan(10);
    expect(imageStats(subsurface).meanR).toBeGreaterThan(imageStats(matteBase).meanR + 1);

    expect(errors).toEqual([]);
  });

  test(`normal, displacement, transparency, and custom materials change pixels (${requestedBackend})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await openLab(page, requestedBackend);

    const customInfo = await page.evaluate(() => {
      const lab = window.__phase3Lab!;
      const nx = lab.nexus;
      nx.pipeline.configure({ quality: 'high', bloom: false, vignette: false });
      nx.toneMapping.configure({ mode: 'aces', exposure: 1 });

      const normal = nx.textures.create({ type: 'normal', width: 64, height: 64, cells: 4, strength: 1 });
      const noise = nx.textures.create({ type: 'noise', width: 64, height: 64, cells: 4 });
      const checker = nx.textures.create({
        type: 'checker',
        width: 64,
        height: 64,
        cells: 4,
        colorA: '#ffb703',
        colorB: '#219ebc',
      });

      const scene = nx.scenes.create({
        name: 'Surface detail',
        background: '#05070b',
        environment: { preset: 'studio', intensity: 0.5 },
      });
      scene.cameras.add({ fov: 40, position: [0, 0.2, 4.6], lookAt: [0, 0, 0] });
      scene.lights.add({
        type: 'directional',
        intensity: 3.2,
        color: '#ffffff',
        position: [2.5, 4, 4.5],
        target: [0, 0, 0],
      });

      const custom = lab.createTslCustomMaterial();
      const materials = {
        plain: nx.materials.create({ color: '#c8c8c8', roughness: 0.55, metalness: 0.1 }),
        normal: nx.materials.create({
          color: '#c8c8c8',
          roughness: 0.55,
          metalness: 0.1,
          normalMap: normal,
          normalScale: 1.6,
        }),
        displacementZero: nx.materials.create({
          color: '#c8c8c8',
          roughness: 0.55,
          metalness: 0.1,
          displacementMap: noise,
          displacementScale: 0,
          displacementBias: -0.15,
        }),
        displaced: nx.materials.create({
          color: '#c8c8c8',
          roughness: 0.55,
          metalness: 0.1,
          displacementMap: noise,
          displacementScale: 0.5,
          displacementBias: -0.15,
        }),
        opaque: nx.materials.create({ color: '#f0f0f0', roughness: 0.35, metalness: 0 }),
        transparent: nx.materials.create({
          color: '#ffffff',
          opacity: 0.25,
          transparent: true,
          roughness: 0.25,
          metalness: 0,
        }),
        backdrop: nx.materials.create({
          color: '#ffffff',
          roughness: 0.8,
          metalness: 0,
          map: checker,
        }),
        custom,
      };

      const object = scene.objects.add({
        geometry: { type: 'sphere', radius: 0.85, widthSegments: 64, heightSegments: 32 },
        material: materials.plain,
      });
      const backdrop = scene.objects.add({
        name: 'Backdrop',
        geometry: { type: 'plane', width: 5, height: 5 },
        material: materials.backdrop,
        position: [0, 0, -1.7],
        castShadow: false,
        receiveShadow: false,
        visible: false,
      });

      window.__phase3Store = {
        nx,
        scene,
        object,
        backdrop,
        materials,
        textures: { normal, noise, checker },
        lights: {},
      };
      return { customType: custom.type, customName: custom.name, customId: custom.id };
    });

    expect(customInfo.customType).toBe('custom');
    expect(customInfo.customName).toContain('Fixture TSL');

    const plain = await renderMaterial(page, 'plain');
    const normal = await renderMaterial(page, 'normal');
    const normalDiff = imageDifference(plain, normal);
    expect(normalDiff.changedPixels).toBeGreaterThan(1500);
    expect(normalDiff.maxChannelDifference).toBeGreaterThan(10);

    const displacementZero = await renderMaterial(page, 'displacementZero');
    const displaced = await renderMaterial(page, 'displaced');
    const displacementDiff = imageDifference(displacementZero, displaced);
    expect(displacementDiff.changedPixels).toBeGreaterThan(1500);
    expect(displacementDiff.maxChannelDifference).toBeGreaterThan(15);

    const opaque = await renderMaterial(page, 'opaque', { backdrop: true });
    const transparent = await renderMaterial(page, 'transparent', { backdrop: true });
    const transparentDiff = imageDifference(opaque, transparent);
    expect(transparentDiff.changedPixels).toBeGreaterThan(2000);
    expect(transparentDiff.maxChannelDifference).toBeGreaterThan(20);
    expect(imageStats(transparent).variance).toBeGreaterThan(40);

    const custom = await renderMaterial(page, 'custom');
    const customDiff = imageDifference(plain, custom);
    expect(customDiff.changedPixels).toBeGreaterThan(2000);
    expect(customDiff.maxChannelDifference).toBeGreaterThan(30);
    const customStats = imageStats(custom);
    expect(customStats.meanR).toBeGreaterThan(customStats.meanB + 5);

    const compiled = await page.evaluate(async () => {
      const store = window.__phase3Store!;
      return store.nx.materials.compile(store.materials.custom!);
    });
    expect(compiled.compiled).toBe(1);
    expect(compiled.results[0]?.type).toBe('custom');
    expect(compiled.results[0]?.status).toBe('compiled');

    expect(errors).toEqual([]);
  });

  test(`environment, local lights, and tone mapping change rendered pixels (${requestedBackend})`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = await openLab(page, requestedBackend);

    await page.evaluate(() => {
      const lab = window.__phase3Lab!;
      const nx = lab.nexus;
      nx.pipeline.configure({ quality: 'high', bloom: false, vignette: false });
      nx.toneMapping.configure({ mode: 'aces', exposure: 1 });

      const scene = nx.scenes.create({ name: 'Lighting', background: '#000000' });
      scene.cameras.add({ fov: 40, position: [0, 0.2, 4.4], lookAt: [0, 0, 0] });
      const materials = {
        metal: nx.materials.create({ color: '#dfe5ee', metalness: 0.95, roughness: 0.12 }),
        matte: nx.materials.create({ color: '#d8d8d8', metalness: 0, roughness: 0.65 }),
      };
      const object = scene.objects.add({
        geometry: { type: 'sphere', radius: 0.95, widthSegments: 48, heightSegments: 24 },
        material: materials.matte,
      });
      window.__phase3Store = {
        nx,
        scene,
        object,
        backdrop: null,
        materials,
        textures: {},
        lights: {},
      };
    });

    async function renderEnvironment(
      env: EnvironmentOptions | null,
      materialKey = 'metal',
    ): Promise<PNG> {
      await page.evaluate(
        ({ envOptions, key }) => {
          const store = window.__phase3Store!;
          store.scene.setEnvironment(envOptions);
          store.object.setMaterial(store.materials[key]!);
          store.nx.renderFrame(1 / 60);
        },
        { envOptions: env, key: materialKey },
      );
      return capture(page);
    }

    const envOff = await renderEnvironment(null);
    expect(imageStats(envOff).meanLuma).toBeLessThan(5);
    const envStudio = await renderEnvironment({ preset: 'studio', intensity: 1 });
    const envDiff = imageDifference(envOff, envStudio);
    expect(envDiff.changedPixels).toBeGreaterThan(1500);
    expect(imageStats(envStudio).meanLuma).toBeGreaterThan(imageStats(envOff).meanLuma + 10);

    const envZero = await renderEnvironment({ intensity: 0 });
    expect(imageStats(envZero).meanLuma).toBeLessThan(imageStats(envStudio).meanLuma - 8);

    const envSunset = await renderEnvironment({ preset: 'sunset', intensity: 1 });
    const sunsetStats = imageStats(envSunset);
    const studioStats = imageStats(envStudio);
    const sunsetDiff = imageDifference(envStudio, envSunset);
    expect(sunsetDiff.changedPixels).toBeGreaterThan(1500);
    expect(sunsetStats.meanR / Math.max(1, sunsetStats.meanB)).toBeGreaterThan(
      studioStats.meanR / Math.max(1, studioStats.meanB) + 0.08,
    );

    const envRotated = await renderEnvironment({ preset: 'studio', intensity: 1, rotation: 110 });
    const rotationDiff = imageDifference(envStudio, envRotated);
    expect(rotationDiff.changedPixels).toBeGreaterThan(400);

    const environmentState = await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.scene.setEnvironment({ preset: 'sunset', intensity: 1.3, rotation: 45 });
      return store.scene.environment;
    });
    expect(environmentState).toEqual({
      preset: 'sunset',
      textureId: null,
      intensity: 1.3,
      rotation: 45,
    });

    const textureEnvironment = await page.evaluate(() => {
      const store = window.__phase3Store!;
      const texture = store.nx.textures.create({
        type: 'gradient',
        name: 'Warm sky',
        width: 64,
        height: 32,
        colorA: '#0a1a3a',
        colorB: '#ffb45e',
      });
      store.textures.environment = texture;
      store.scene.setEnvironment({ texture, intensity: 1.2 });
      store.object.setMaterial(store.materials.metal!);
      store.nx.renderFrame(1 / 60);
      return { id: texture.id, state: store.scene.environment };
    });
    expect(textureEnvironment.state).toEqual({
      preset: null,
      textureId: textureEnvironment.id,
      intensity: 1.2,
      rotation: 45,
    });
    const textureEnvImage = await capture(page);
    const textureEnvDiff = imageDifference(envOff, textureEnvImage);
    expect(textureEnvDiff.changedPixels).toBeGreaterThan(1500);
    expect(imageStats(textureEnvImage).meanLuma).toBeGreaterThan(imageStats(envOff).meanLuma + 8);

    // Local lights: point and spot runtime controls.
    const pointLeft = await renderEnvironment(null, 'matte');
    void pointLeft;
    const pointSetup = await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.scene.setEnvironment(null);
      store.object.setMaterial(store.materials.matte!);
      const point = store.scene.lights.add({
        type: 'point',
        name: 'Point',
        color: '#ffffff',
        intensity: 55,
        position: [-2.2, 1.2, 3.2],
        distance: 0,
        decay: 2,
      });
      store.lights.point = point;
      store.nx.renderFrame(1 / 60);
      return { count: store.scene.lights.list().length };
    });
    expect(pointSetup.count).toBe(1);
    const pointLeftImage = await capture(page);
    expect(imageStats(pointLeftImage).meanLuma).toBeGreaterThan(3);

    await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.lights.point!.setPosition(2.2, 1.2, 3.2);
      store.nx.renderFrame(1 / 60);
    });
    const pointRightImage = await capture(page);
    const pointMoveDiff = imageDifference(pointLeftImage, pointRightImage);
    expect(pointMoveDiff.changedPixels).toBeGreaterThan(1500);
    expect(pointMoveDiff.maxChannelDifference).toBeGreaterThan(15);

    await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.lights.point!.setColor('#ff2d1a').setIntensity(40);
      store.nx.renderFrame(1 / 60);
    });
    const pointRedImage = await capture(page);
    const pointColorDiff = imageDifference(pointRightImage, pointRedImage);
    expect(pointColorDiff.changedPixels).toBeGreaterThan(1500);
    expect(imageStats(pointRedImage).meanR).toBeGreaterThan(imageStats(pointRedImage).meanB + 4);

    const spotState = await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.lights.point!.setIntensity(0);
      const spot = store.scene.lights.add({
        type: 'spot',
        name: 'Spot',
        color: '#ffffff',
        intensity: 240,
        position: [0, 3.5, 3.5],
        target: [0, 0, 0],
        angle: 36,
        penumbra: 0.2,
        distance: 0,
        decay: 2,
      });
      store.lights.spot = spot;
      store.nx.renderFrame(1 / 60);
      return { count: store.scene.lights.list().length };
    });
    expect(spotState.count).toBe(2);
    const spotWide = await capture(page);
    expect(imageStats(spotWide).meanLuma).toBeGreaterThan(2);

    await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.lights.spot!.setAngle(8);
      store.nx.renderFrame(1 / 60);
    });
    const spotNarrow = await capture(page);
    const angleDiff = imageDifference(spotWide, spotNarrow);
    expect(angleDiff.changedPixels).toBeGreaterThan(800);
    expect(imageStats(spotNarrow).meanLuma).toBeLessThan(imageStats(spotWide).meanLuma);

    await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.lights.spot!.setAngle(30).setPenumbra(0.9).setTarget(1.4, 0, 0);
      store.nx.renderFrame(1 / 60);
    });
    const spotMoved = await capture(page);
    const spotControlsDiff = imageDifference(spotWide, spotMoved);
    expect(spotControlsDiff.changedPixels).toBeGreaterThan(1000);

    await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.lights.spot!.setDistance(2).setDecay(0.2);
      store.nx.renderFrame(1 / 60);
    });
    const spotRange = await capture(page);
    expect(imageDifference(spotMoved, spotRange).changedPixels).toBeGreaterThan(500);

    await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.lights.spot!.setIntensity(0);
      const directional = store.scene.lights.add({
        type: 'directional',
        name: 'Sun',
        color: '#ffffff',
        intensity: 3.2,
        position: [-3, 2, 4],
        target: [0, 0, 0],
      });
      store.lights.directional = directional;
      store.nx.renderFrame(1 / 60);
    });
    const directionalLeft = await capture(page);
    await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.lights.directional!.setPosition(3, 2, 4).setTarget(0, 0, 0);
      store.nx.renderFrame(1 / 60);
    });
    const directionalRight = await capture(page);
    const directionalDiff = imageDifference(directionalLeft, directionalRight);
    expect(directionalDiff.changedPixels).toBeGreaterThan(1500);
    expect(directionalDiff.maxChannelDifference).toBeGreaterThan(10);
    await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.lights.directional!.setIntensity(0);
    });

    // Tone mapping: direct path and offscreen pipeline path.
    await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.lights.spot!.setIntensity(0);
      store.scene.setEnvironment({ preset: 'studio', intensity: 1.1 });
      store.object.setMaterial(store.materials.metal!);
      store.nx.toneMapping.configure({ mode: 'none', exposure: 1 });
      store.nx.renderFrame(1 / 60);
    });
    const toneNone = await capture(page);
    await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.nx.toneMapping.configure({ mode: 'aces', exposure: 1 });
      store.nx.renderFrame(1 / 60);
    });
    const toneAces = await capture(page);
    const toneModeDiff = imageDifference(toneNone, toneAces);
    expect(toneModeDiff.changedPixels).toBeGreaterThan(1500);
    expect(toneModeDiff.maxChannelDifference).toBeGreaterThan(15);

    await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.nx.toneMapping.configure({ mode: 'aces', exposure: 0.5 });
      store.nx.renderFrame(1 / 60);
    });
    const exposureLow = await capture(page);
    await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.nx.toneMapping.configure({ mode: 'aces', exposure: 2 });
      store.nx.renderFrame(1 / 60);
    });
    const exposureHigh = await capture(page);
    const exposureDiff = imageDifference(exposureLow, exposureHigh);
    expect(exposureDiff.changedPixels).toBeGreaterThan(1500);
    expect(imageStats(exposureHigh).meanLuma).toBeGreaterThan(imageStats(exposureLow).meanLuma + 10);
    const toneState = await page.evaluate(() => window.__phase3Lab!.nexus.toneMapping.snapshot());
    expect(toneState).toEqual({ mode: 'aces', exposure: 2 });

    await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.nx.pipeline.configure({
        quality: 'high',
        bloom: false,
        vignette: { enabled: true, strength: 0.3, softness: 0.2 },
      });
      store.nx.toneMapping.configure({ mode: 'aces', exposure: 0.5 });
      store.nx.renderFrame(1 / 60);
    });
    const pipelineLow = await capture(page);
    await page.evaluate(() => {
      const store = window.__phase3Store!;
      store.nx.toneMapping.configure({ mode: 'aces', exposure: 2 });
      store.nx.renderFrame(1 / 60);
    });
    const pipelineHigh = await capture(page);
    expect(imageStats(pipelineHigh).meanLuma).toBeGreaterThan(imageStats(pipelineLow).meanLuma + 8);
    expect(imageDifference(pipelineLow, pipelineHigh).changedPixels).toBeGreaterThan(1500);

    expect(errors).toEqual([]);
  });
}

for (const requestedBackend of ['webgpu', 'webgl2'] as const) {
  test(`loads URL textures and reports texture load errors (${requestedBackend})`, async ({
    page,
  }) => {
  test.setTimeout(90_000);
  const errors = await openLab(page, requestedBackend);

  const svg = encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16">' +
      '<rect width="16" height="16" fill="#ff3b30"/>' +
      '<rect x="8" width="8" height="8" fill="#34c759"/>' +
      '<rect y="8" width="8" height="8" fill="#0a84ff"/>' +
      '<rect x="8" y="8" width="8" height="8" fill="#ffd60a"/>' +
      '</svg>',
  );
  const dataUrl = `data:image/svg+xml,${svg}`;

  const loaded = await page.evaluate(async (url) => {
    const lab = window.__phase3Lab!;
    const nx = lab.nexus;
    nx.pipeline.configure({ quality: 'high', bloom: false, vignette: false });
    nx.toneMapping.configure({ mode: 'aces', exposure: 1 });

    const errorsCaught: Array<{ code?: string; path?: string; hint?: string; message?: string }> = [];
    try {
      await nx.textures.load('');
    } catch (error) {
      const nexusError = error as { code?: string; path?: string; hint?: string; message?: string };
      errorsCaught.push({
        code: nexusError.code,
        path: nexusError.path,
        hint: nexusError.hint,
        message: nexusError.message,
      });
    }
    try {
      await nx.textures.load('data:image/png;base64,AAAA');
    } catch (error) {
      const nexusError = error as { code?: string; path?: string; hint?: string; message?: string };
      errorsCaught.push({
        code: nexusError.code,
        path: nexusError.path,
        hint: nexusError.hint,
        message: nexusError.message,
      });
    }

    const handle = await nx.textures.load(url, {
      name: 'Loaded swatch',
      repeat: [2, 2],
      wrap: 'repeat',
    });
    const snapshotAfterLoad = nx.textures.snapshot();
    const scene = nx.scenes.create({ name: 'Loaded texture', background: '#0b0d12' });
    scene.cameras.add({ fov: 40, position: [0, 0, 4.3], lookAt: [0, 0, 0] });
    scene.lights.add({ type: 'directional', intensity: 3, position: [2, 4, 4] });
    const plainMaterial = nx.materials.create({ color: '#d0d0d0', roughness: 0.5 });
    const mappedMaterial = nx.materials.create({
      color: '#ffffff',
      roughness: 0.5,
      map: handle,
    });
    const object = scene.objects.add({
      geometry: { type: 'sphere', radius: 1, widthSegments: 48, heightSegments: 24 },
      material: plainMaterial,
    });
    window.__phase3Store = {
      nx,
      scene,
      object,
      backdrop: null,
      materials: { plain: plainMaterial, mapped: mappedMaterial },
      textures: { loaded: handle },
      lights: {},
    };
    object.setMaterial(mappedMaterial);
    nx.renderFrame(1 / 60);

    const handleInfo = {
      id: handle.id,
      name: handle.name,
      width: handle.width,
      height: handle.height,
      source: handle.source,
      disposed: handle.disposed,
    };
    handle.dispose();
    const snapshotAfterDispose = nx.textures.snapshot();
    let disposedError: { code?: string; path?: string; hint?: string } = {};
    try {
      nx.materials.create({ map: handle });
    } catch (error) {
      const nexusError = error as { code?: string; path?: string; hint?: string };
      disposedError = { code: nexusError.code, path: nexusError.path, hint: nexusError.hint };
    }
    return {
      errorsCaught,
      snapshotAfterLoad,
      snapshotAfterDispose,
      handleInfo,
      disposedError,
      backend: nx.backend,
    };
  }, dataUrl);

  expect(loaded.backend).toBe(requestedBackend);
  expect(loaded.errorsCaught[0]).toMatchObject({ code: 'INVALID_OPTION', path: 'texture.url' });
  expect(loaded.errorsCaught[1]).toMatchObject({
    code: 'TEXTURE_LOAD_FAILED',
    path: 'texture.url',
  });
  expect(loaded.errorsCaught[1]?.hint).toBeTruthy();
  expect(loaded.errorsCaught[1]?.message).toContain('data:image/png;base64,AAAA');
  expect(loaded.handleInfo).toMatchObject({
    name: 'Loaded swatch',
    source: 'loaded',
    disposed: false,
  });
  expect(loaded.handleInfo.width).toBeGreaterThan(0);
  expect(loaded.handleInfo.height).toBeGreaterThan(0);
  expect(loaded.snapshotAfterLoad).toEqual({ count: 1, live: 1, procedural: 0, loaded: 1 });
  expect(loaded.snapshotAfterDispose).toEqual({ count: 1, live: 0, procedural: 0, loaded: 0 });
  expect(loaded.disposedError).toMatchObject({ code: 'DISPOSED', path: 'material.map' });
  expect(loaded.disposedError.hint).toBeTruthy();

  // The mapped capture was rendered before disposal.
  const mappedImage = await capture(page);
  const plainImage = await renderMaterial(page, 'plain');
  const mapDiff = imageDifference(mappedImage, plainImage);
  expect(mapDiff.changedPixels).toBeGreaterThan(1500);
  expect(mapDiff.maxChannelDifference).toBeGreaterThan(30);
  expect(errors).toEqual([]);
  });
}
