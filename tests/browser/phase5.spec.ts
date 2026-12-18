import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page, Route } from '@playwright/test';
import { PNG } from 'pngjs';
import type {
  AssetManagerSnapshot,
  AssetProgress,
  AssetStats,
  Nexus,
  NexusAsset,
  NexusAssetInstance,
  NexusScene,
} from '../../src/index.js';

interface Phase5Lab {
  nexus: Nexus;
  ready: boolean;
  backend: string;
  createForeignScene: () => Promise<{ engine: Nexus; scene: NexusScene }>;
}

interface Phase5Store {
  scene: NexusScene;
  asset?: NexusAsset;
  instances?: NexusAssetInstance[];
}

declare global {
  interface Window {
    __phase5Lab?: Phase5Lab;
    __phase5LabError?: string;
    __phase5Store?: Phase5Store;
  }
}

interface ErrorTrackers {
  consoleErrors: string[];
  pageErrors: string[];
}

function trackErrors(page: Page): ErrorTrackers {
  const trackers: ErrorTrackers = { consoleErrors: [], pageErrors: [] };
  page.on('console', (message) => {
    if (message.type() === 'error') trackers.consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => trackers.pageErrors.push(error.message));
  return trackers;
}

async function openLab(
  page: Page,
  requestedBackend: 'webgpu' | 'webgl2',
): Promise<{ errors: ErrorTrackers; requests: string[] }> {
  const errors = trackErrors(page);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto(
    requestedBackend === 'webgl2' ? '/phase5-fixture.html?backend=webgl2' : '/phase5-fixture.html',
  );
  await page.waitForFunction(
    () => window.__phase5Lab?.ready === true || window.__phase5LabError !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  const error = await page.evaluate(() => window.__phase5LabError ?? null);
  expect(error).toBeNull();
  const backend = await page.evaluate(() => window.__phase5Lab!.nexus.backend);
  test.skip(
    requestedBackend === 'webgpu' && backend !== 'webgpu',
    'WebGPU is not available in this browser.',
  );
  expect(backend).toBe(requestedBackend);
  return { errors, requests };
}

const CLIP = { x: 180, y: 90, width: 600, height: 420 };

async function capture(page: Page): Promise<PNG> {
  await page.waitForTimeout(100);
  return PNG.sync.read(await page.screenshot({ clip: CLIP }));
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

interface ResourceCounts {
  sceneResources: number;
  objects: number;
  materials: number;
  customMaterials: number;
  textures: number;
  assets: AssetManagerSnapshot;
  memory: {
    geometries: number;
    textures: number;
    programs: number;
    renderTargets: number;
    totalBytes: number;
  };
}

async function setupScene(page: Page): Promise<ResourceCounts> {
  return page.evaluate(() => {
    const nx = window.__phase5Lab!.nexus;
    nx.pipeline.configure({
      quality: 'high',
      bloom: false,
      vignette: false,
      ao: false,
      ssr: false,
      gi: false,
      fog: false,
      dof: false,
      colorGrading: false,
      antiAliasing: false,
    });
    const scene = nx.scenes.create({
      name: 'Phase 5 assets',
      background: '#101620',
    });
    scene.cameras.add({ fov: 50, position: [0, 1.45, 4.2], lookAt: [0, 0.8, 0] });
    scene.lights.add({ type: 'ambient', color: '#ffffff', intensity: 0.65 });
    scene.lights.add({
      type: 'directional',
      color: '#fff3dd',
      intensity: 3.2,
      position: [3.2, 5, 3.8],
    });
    scene.objects.add({
      name: 'Floor',
      geometry: { type: 'plane', width: 12, height: 12 },
      material: { color: '#3a4352', roughness: 0.9, metalness: 0 },
      rotation: [-90, 0, 0],
      position: [0, -0.4, 0],
      castShadow: false,
    });
    window.__phase5Store = { scene };
    nx.renderFrame(1 / 60);
    const materialState = nx.materials.snapshot();
    nx.renderFrame(1 / 60);
    return {
      sceneResources: scene.resourceCount,
      objects: scene.objects.list().length,
      materials: materialState.materials,
      customMaterials: materialState.custom,
      textures: nx.textures.snapshot().live,
      assets: nx.assets.snapshot(),
      memory: { ...nx.stats.snapshot().memory },
    };
  });
}

async function resources(page: Page): Promise<ResourceCounts> {
  return page.evaluate(() => {
    const nx = window.__phase5Lab!.nexus;
    const scene = window.__phase5Store!.scene;
    nx.renderFrame(1 / 60);
    const materialState = nx.materials.snapshot();
    return {
      sceneResources: scene.resourceCount,
      objects: scene.objects.list().length,
      materials: materialState.materials,
      customMaterials: materialState.custom,
      textures: nx.textures.snapshot().live,
      assets: nx.assets.snapshot(),
      memory: { ...nx.stats.snapshot().memory },
    };
  });
}

async function settleFrames(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const nx = window.__phase5Lab!.nexus;
    nx.renderFrame(1 / 60);
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    nx.renderFrame(1 / 60);
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    nx.renderFrame(1 / 60);
  });
}

function decoderRequests(requests: readonly string[], folder: 'draco' | 'ktx2'): string[] {
  return requests.filter((url) => {
    try {
      return new URL(url).pathname.startsWith(`/decoders/${folder}/`);
    } catch {
      return false;
    }
  });
}

function assertLocal(urls: readonly string[], origin: string): void {
  for (const url of urls) {
    expect(new URL(url).origin, `${url} is served locally`).toBe(origin);
  }
}

for (const requestedBackend of ['webgpu', 'webgl2'] as const) {
  test(`loads glTF and GLB assets, converts materials, and animates (${requestedBackend})`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { errors, requests } = await openLab(page, requestedBackend);
    const baseline = await setupScene(page);
    await settleFrames(page);
    const beforeShot = await capture(page);

    const loaded = await page.evaluate(async () => {
      const lab = window.__phase5Lab!;
      const nx = lab.nexus;
      const store = window.__phase5Store!;
      const progress: AssetProgress[] = [];
      const asset = await nx.assets.load('/fixtures/valid/animated.glb', {
        onProgress: (event) => progress.push({ ...event }),
      });
      const stats = asset.stats as AssetStats;
      const materials = asset.materials.map((material) => ({
        id: material.id,
        name: material.name,
        type: material.type,
        custom: material.custom,
        disposed: material.disposed,
      }));
      const compile = await nx.materials.compile(asset.materials);
      const instance = asset.instantiate({
        scene: store.scene,
        name: 'Primary',
        position: [0, 0.95, 0],
        rotation: [0, 15, 0],
        scale: 1.2,
      });
      const second = asset.instantiate({
        scene: store.scene,
        position: [1.5, 0.95, -0.4],
        name: 'Secondary',
        castShadow: false,
      });
      store.asset = asset;
      store.instances = [instance, second];

      const spinner = instance.object.getObjectByName('Spinner');
      if (spinner === undefined) throw new Error('Missing Spinner node');
      const beforeSpin = spinner.quaternion.toArray();
      instance.playAnimation('Spin', { loop: 'once', speed: 1 });
      const activeBefore = instance.activeAnimation;
      nx.renderFrame(0.25);
      const afterSpin = spinner.quaternion.toArray();
      instance.stopAnimation();
      const activeAfterStop = instance.activeAnimation;
      const stoppedAt = spinner.quaternion.toArray();
      nx.renderFrame(0.5);
      const afterStoppedAdvance = spinner.quaternion.toArray();
      let invalidClipCode: string | null = null;
      try {
        instance.playAnimation('DoesNotExist');
      } catch (error) {
        invalidClipCode = (error as { code?: string }).code ?? null;
      }
      instance.playAnimation(0);
      const activeByIndex = instance.activeAnimation;
      instance.stopAnimation();

      nx.renderFrame(1 / 60);
      const materialState = nx.materials.snapshot();
      const snap = nx.assets.snapshot();
      return {
        id: asset.id,
        name: asset.name,
        url: asset.url,
        format: asset.format,
        stats,
        animationNames: asset.animationNames,
        materials,
        compile: { compiled: compile.compiled, unsupported: compile.unsupported },
        progress,
        snap,
        materialState,
        sceneResources: store.scene.resourceCount,
        instance: {
          id: instance.id,
          name: instance.name,
          assetId: instance.assetId,
          activeBefore,
          activeAfterStop,
          activeByIndex,
          invalidClipCode,
          position: instance.object.position.toArray(),
          rotation: instance.object.rotation.toArray().slice(0, 3),
          scale: instance.object.scale.toArray(),
          animationNames: instance.animationNames,
          materialsMatch: instance.materials === asset.materials,
          beforeSpin,
          afterSpin,
          stoppedAt,
          afterStoppedAdvance,
        },
        second: {
          name: second.name,
          position: second.object.position.toArray(),
          castShadow: (second.object.getObjectByName('Cube') as { castShadow?: boolean } | undefined)?.castShadow,
        },
        assetList: nx.assets.list().length,
        instanceList: nx.assets.listInstances().length,
      };
    });

    expect(loaded.format).toBe('glb');
    expect(loaded.name).toBe('animated');
    expect(loaded.stats.meshes).toBe(2);
    expect(loaded.stats.materials).toBe(2);
    expect(loaded.stats.textures).toBe(1);
    expect(loaded.stats.compressedTextures).toBe(0);
    expect(loaded.stats.animations).toBe(1);
    expect(loaded.stats.animationNames).toEqual(['Spin']);
    expect(loaded.stats.triangles).toBe(24);
    expect(loaded.stats.geometries).toBe(2);
    expect(loaded.stats.bytes).toBeGreaterThan(1000);
    expect(loaded.animationNames).toEqual(['Spin']);
    expect(loaded.materials.map((entry) => entry.name).sort()).toEqual(['PaintedMetal', 'UnlitAccent']);
    expect(loaded.materials.every((entry) => entry.custom && entry.type === 'custom')).toBe(true);
    expect(loaded.compile).toEqual({ compiled: 2, unsupported: 0 });
    expect(loaded.progress.length).toBeGreaterThan(0);
    expect(loaded.progress[loaded.progress.length - 1]).toMatchObject({
      phase: 'done',
      ratio: 1,
      loaded: loaded.stats.bytes,
      total: loaded.stats.bytes,
    });
    expect(loaded.progress.some((event) => event.phase === 'download')).toBe(true);
    expect(loaded.progress.some((event) => event.phase === 'parse')).toBe(true);
    const phaseOrder = { download: 0, parse: 1, done: 2 } as const;
    let lastRatio = 0;
    let lastPhase = 0;
    for (const event of loaded.progress) {
      expect(event.ratio).toBeGreaterThanOrEqual(0);
      expect(event.ratio).toBeLessThanOrEqual(1);
      expect(event.ratio).toBeGreaterThanOrEqual(lastRatio);
      expect(phaseOrder[event.phase]).toBeGreaterThanOrEqual(lastPhase);
      lastRatio = event.ratio;
      lastPhase = phaseOrder[event.phase];
    }

    expect(loaded.snap.assets).toBe(1);
    expect(loaded.snap.templates).toBe(1);
    expect(loaded.snap.instances).toBe(2);
    expect(loaded.snap.downloads).toBe(1);
    expect(loaded.snap.parses).toBe(1);
    expect(loaded.snap.geometries).toBe(2);
    expect(loaded.snap.materials).toBe(2);
    expect(loaded.snap.textures).toBe(1);
    expect(loaded.snap.animations).toBe(1);
    expect(loaded.materialState.materials).toBe(baseline.materials + 2);
    expect(loaded.materialState.custom).toBe(baseline.customMaterials + 2);
    expect(loaded.sceneResources).toBe(baseline.sceneResources + 2);
    expect(loaded.assetList).toBe(1);
    expect(loaded.instanceList).toBe(2);
    expect(loaded.instance.name).toBe('Primary');
    expect(loaded.instance.assetId).toBe(loaded.id);
    expect(loaded.instance.animationNames).toEqual(['Spin']);
    expect(loaded.instance.materialsMatch).toBe(true);
    expect(loaded.instance.position[0]).toBeCloseTo(0);
    expect(loaded.instance.position[1]).toBeCloseTo(0.95);
    expect(loaded.instance.scale[0]).toBeCloseTo(1.2);
    expect(loaded.instance.rotation[1]).toBeCloseTo(15 * (Math.PI / 180));
    expect(loaded.instance.beforeSpin).not.toEqual(loaded.instance.afterSpin);
    expect(loaded.instance.activeBefore).toBe('Spin');
    expect(loaded.instance.activeAfterStop).toBeNull();
    expect(loaded.instance.stoppedAt).toEqual(loaded.instance.afterStoppedAdvance);
    expect(loaded.instance.activeByIndex).toBe('Spin');
    expect(loaded.instance.invalidClipCode).toBe('INVALID_OPTION');
    expect(loaded.second.name).toBe('Secondary');
    expect(loaded.second.position[0]).toBeCloseTo(1.5);
    expect(loaded.second.castShadow).toBe(false);

    await settleFrames(page);
    const assetShot = await capture(page);
    const visibleDiff = imageDifference(beforeShot, assetShot, 8);
    expect(visibleDiff.changedPixels, 'imported asset changes rendered pixels').toBeGreaterThan(500);

    const afterDispose = await page.evaluate(() => {
      const nx = window.__phase5Lab!.nexus;
      const store = window.__phase5Store!;
      const asset = store.asset!;
      const instances = store.instances!;
      instances[0]!.dispose();
      instances[1]!.dispose();
      asset.dispose();
      nx.renderFrame(1 / 60);
      return {
        assetDisposed: asset.disposed,
        instancesDisposed: instances.map((instance) => instance.disposed),
        materialsDisposed: asset.materials.map((material) => material.disposed),
        snap: nx.assets.snapshot(),
        materialState: nx.materials.snapshot(),
        textureState: nx.textures.snapshot(),
        sceneResources: store.scene.resourceCount,
        assetsList: nx.assets.list().length,
        instancesList: nx.assets.listInstances().length,
        invalidDisposedLoad: (() => {
          try {
            asset.instantiate({ scene: store.scene });
            return null;
          } catch (error) {
            return (error as { code?: string }).code ?? 'unknown';
          }
        })(),
      };
    });
    expect(afterDispose.assetDisposed).toBe(true);
    expect(afterDispose.instancesDisposed).toEqual([true, true]);
    expect(afterDispose.materialsDisposed).toEqual([true, true]);
    expect(afterDispose.assetsList).toBe(0);
    expect(afterDispose.instancesList).toBe(0);
    expect(afterDispose.invalidDisposedLoad).toBe('DISPOSED');
    expect(afterDispose.snap).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
      pending: 0,
      downloads: 1,
      cacheEntries: 1,
    });
    expect(afterDispose.materialState.materials).toBe(baseline.materials);
    expect(afterDispose.materialState.custom).toBe(baseline.customMaterials);
    expect(afterDispose.textureState.live).toBe(baseline.textures);
    expect(afterDispose.sceneResources).toBe(baseline.sceneResources);

    await settleFrames(page);
    const afterShot = await capture(page);
    const restoreDiff = imageDifference(beforeShot, afterShot, 10);
    expect(restoreDiff.changedPixels, 'unloading restores the rendered image').toBeLessThan(100);

    // External .gltf with relative .bin and .png resources. A second load after unload reuses cached downloads.
    const external = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const store = window.__phase5Store!;
      const progress: AssetProgress[] = [];
      const asset = await nx.assets.load('/fixtures/valid/scene.gltf', {
        onProgress: (event) => progress.push({ ...event }),
      });
      const stats = { ...asset.stats };
      const instance = asset.instantiate({ scene: store.scene, position: [0, 0.95, 0], autoplay: 'Spin' });
      nx.renderFrame(1 / 60);
      const active = instance.activeAnimation;
      instance.dispose();
      asset.dispose();
      nx.renderFrame(1 / 60);
      const firstSnap = nx.assets.snapshot();

      const second = await nx.assets.load('/fixtures/valid/scene.gltf');
      const secondStats = { ...second.stats };
      second.dispose();
      nx.renderFrame(1 / 60);
      return {
        format: asset.format,
        stats,
        secondStats,
        active,
        progressPhases: progress.map((event) => event.phase),
        snap: firstSnap,
        afterReload: nx.assets.snapshot(),
        materials: nx.materials.snapshot().materials,
        sceneResources: store.scene.resourceCount,
      };
    });
    expect(external.format).toBe('gltf');
    expect(external.stats.materials).toBe(2);
    expect(external.stats.textures).toBe(1);
    expect(external.stats.animations).toBe(1);
    expect(external.secondStats).toEqual(external.stats);
    expect(external.active).toBe('Spin');
    expect(external.progressPhases).toContain('done');
    expect(external.snap).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
      downloads: 2,
      parses: 2,
      pending: 0,
    });
    expect(external.afterReload).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
      downloads: 2,
      parses: 3,
      pending: 0,
      cacheEntries: 4,
    });
    expect(external.materials).toBe(baseline.materials);
    expect(external.sceneResources).toBe(baseline.sceneResources);
    for (const file of ['animated.glb', 'scene.gltf', 'scene.bin', 'checker.png']) {
      expect(
        requests.filter((url) => new URL(url).pathname === `/fixtures/valid/${file}`),
        `${file} requested once`,
      ).toHaveLength(1);
    }
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test(`loads KTX2 compressed textures and Draco geometry with local decoders (${requestedBackend})`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { errors, requests } = await openLab(page, requestedBackend);
    const origin = new URL(page.url()).origin;
    const baseline = await setupScene(page);
    await settleFrames(page);
    const beforeShot = await capture(page);

    const compressed = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const store = window.__phase5Store!;
      const progress: AssetProgress[] = [];
      const asset = await nx.assets.load('/fixtures/valid/compressed.gltf', {
        onProgress: (event) => progress.push({ ...event }),
      });
      const stats = { ...asset.stats };
      const materials = asset.materials.map((entry) => ({ name: entry.name, disposed: entry.disposed }));
      const instance = asset.instantiate({ scene: store.scene, position: [0, 0.95, 0] });
      store.asset = asset;
      store.instances = [instance];
      nx.renderFrame(1 / 60);
      return {
        format: asset.format,
        stats,
        materials,
        phases: progress.map((event) => event.phase),
        snap: nx.assets.snapshot(),
        instanceId: instance.id,
      };
    });
    expect(compressed.format).toBe('gltf');
    expect(compressed.stats.meshes).toBe(1);
    expect(compressed.stats.geometries).toBe(1);
    expect(compressed.stats.materials).toBe(1);
    expect(compressed.stats.textures).toBe(1);
    expect(compressed.stats.compressedTextures).toBe(1);
    expect(compressed.stats.triangles).toBe(12);
    expect(compressed.materials[0]).toMatchObject({ name: 'CompressedMaterial', disposed: false });
    expect(compressed.phases).toContain('done');

    await settleFrames(page);
    const compressedShot = await capture(page);
    expect(
      imageDifference(beforeShot, compressedShot, 8).changedPixels,
      'compressed material renders and changes pixels',
    ).toBeGreaterThan(300);

    const disposedCompressed = await page.evaluate(() => {
      const nx = window.__phase5Lab!.nexus;
      const store = window.__phase5Store!;
      store.instances![0]!.dispose();
      store.asset!.dispose();
      nx.renderFrame(1 / 60);
      return {
        disposed: store.asset!.disposed,
        materialDisposed: store.asset!.materials[0]!.disposed,
        snap: nx.assets.snapshot(),
        materials: nx.materials.snapshot().materials,
        sceneResources: store.scene.resourceCount,
      };
    });
    expect(disposedCompressed.disposed).toBe(true);
    expect(disposedCompressed.materialDisposed).toBe(true);
    expect(disposedCompressed.materials).toBe(baseline.materials);
    expect(disposedCompressed.sceneResources).toBe(baseline.sceneResources);
    expect(disposedCompressed.snap).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
      pending: 0,
      downloads: 1,
      parses: 1,
    });

    const ktx2Decoder = decoderRequests(requests, 'ktx2');
    expect(requests.some((url) => new URL(url).pathname === '/fixtures/valid/compressed.gltf')).toBe(true);
    expect(requests.some((url) => new URL(url).pathname === '/fixtures/valid/compressed.bin')).toBe(true);
    expect(requests.some((url) => new URL(url).pathname === '/fixtures/valid/compressed.ktx2')).toBe(true);
    expect(ktx2Decoder.some((url) => url.endsWith('/basis_transcoder.js'))).toBe(true);
    expect(ktx2Decoder.some((url) => url.endsWith('/basis_transcoder.wasm'))).toBe(true);
    assertLocal(ktx2Decoder, origin);
    expect(ktx2Decoder.length).toBeGreaterThanOrEqual(2);

    await settleFrames(page);
    const draco = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const store = window.__phase5Store!;
      const asset = await nx.assets.load('/fixtures/valid/draco.glb');
      const stats = { ...asset.stats };
      const instance = asset.instantiate({ scene: store.scene, position: [0, 0.95, 0] });
      store.asset = asset;
      store.instances = [instance];
      nx.renderFrame(1 / 60);
      return { stats, snap: nx.assets.snapshot() };
    });
    expect(draco.stats.meshes).toBe(1);
    expect(draco.stats.geometries).toBe(1);
    expect(draco.stats.materials).toBe(1);
    expect(draco.stats.triangles).toBe(12);
    expect(draco.stats.textures).toBe(0);
    expect(draco.snap).toMatchObject({
      assets: 1,
      templates: 1,
      instances: 1,
      geometries: 1,
      materials: 1,
      textures: 0,
      pending: 0,
      downloads: 2,
      parses: 2,
    });

    await settleFrames(page);
    const dracoShot = await capture(page);
    expect(
      imageDifference(beforeShot, dracoShot, 8).changedPixels,
      'Draco geometry renders and changes pixels',
    ).toBeGreaterThan(300);

    const dracoDecoder = decoderRequests(requests, 'draco');
    expect(requests.some((url) => new URL(url).pathname === '/fixtures/valid/draco.glb')).toBe(true);
    expect(dracoDecoder.length).toBeGreaterThanOrEqual(1);
    expect(
      dracoDecoder.some(
        (url) => url.endsWith('/draco_wasm_wrapper.js') || url.endsWith('/draco_decoder.wasm') || url.endsWith('/draco_decoder.js'),
      ),
    ).toBe(true);
    assertLocal(dracoDecoder, origin);

    const disposedDraco = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const store = window.__phase5Store!;
      store.instances![0]!.dispose();
      store.asset!.dispose();
      nx.renderFrame(1 / 60);
      return {
        snap: nx.assets.snapshot(),
        materials: nx.materials.snapshot().materials,
        sceneResources: store.scene.resourceCount,
      };
    });
    expect(disposedDraco.materials).toBe(baseline.materials);
    expect(disposedDraco.sceneResources).toBe(baseline.sceneResources);
    expect(disposedDraco.snap).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
      pending: 0,
      downloads: 2,
      parses: 2,
    });

    await settleFrames(page);
    const afterShot = await capture(page);
    expect(imageDifference(beforeShot, afterShot, 10).changedPixels).toBeLessThan(100);
    const final = await resources(page);
    expect(final.memory.geometries).toBe(baseline.memory.geometries);
    expect(final.memory.textures).toBe(baseline.memory.textures);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test(`shares downloads, cancels, validates broken assets, and recovers (${requestedBackend})`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { errors, requests } = await openLab(page, requestedBackend);
    const baseline = await setupScene(page);

    const shared = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const progress: AssetProgress[] = [];
      const assets = await Promise.all([
        nx.assets.load('/fixtures/valid/animated.glb'),
        nx.assets.load('/fixtures/valid/animated.glb'),
        nx.assets.load('/fixtures/valid/animated.glb'),
      ]);
      const ids = assets.map((asset) => asset.id);
      const snapshotLive = nx.assets.snapshot();
      const fourth = await nx.assets.load('/fixtures/valid/animated.glb', {
        onProgress: (event) => progress.push({ ...event }),
      });
      const snapshotCached = nx.assets.snapshot();
      for (const asset of [...assets, fourth]) asset.dispose();
      const snapshotUnloaded = nx.assets.snapshot();
      const fifth = await nx.assets.load('/fixtures/valid/animated.glb');
      const snapshotReloaded = nx.assets.snapshot();
      fifth.dispose();
      return {
        distinctHandles: new Set(assets).size,
        sameId: ids.every((id) => id === ids[0]),
        snapshotLive,
        snapshotCached,
        snapshotUnloaded,
        snapshotReloaded,
        final: nx.assets.snapshot(),
        cachedProgress: progress,
      };
    });
    expect(shared.distinctHandles).toBe(3);
    expect(shared.sameId).toBe(true);
    expect(shared.snapshotLive).toMatchObject({
      assets: 3,
      templates: 1,
      downloads: 1,
      parses: 1,
      pending: 0,
    });
    expect(shared.snapshotCached).toMatchObject({
      assets: 4,
      templates: 1,
      downloads: 1,
      cacheHits: 3,
      parses: 1,
      pending: 0,
    });
    expect(shared.snapshotUnloaded).toMatchObject({
      assets: 0,
      instances: 0,
      templates: 0,
      downloads: 1,
      parses: 1,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
    });
    expect(shared.snapshotReloaded).toMatchObject({
      assets: 1,
      templates: 1,
      downloads: 1,
      parses: 2,
      pending: 0,
    });
    expect(shared.final).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      downloads: 1,
      parses: 2,
      cacheEntries: 1,
      pending: 0,
    });
    expect(shared.cachedProgress[shared.cachedProgress.length - 1]).toMatchObject({
      phase: 'done',
      ratio: 1,
    });
    expect(requests.filter((url) => new URL(url).pathname === '/fixtures/valid/animated.glb')).toHaveLength(1);

    const preAborted = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const before = nx.assets.snapshot();
      const controller = new AbortController();
      controller.abort();
      let code: string | null = null;
      const progress: AssetProgress[] = [];
      try {
        await nx.assets.load('/fixtures/valid/animated.glb', {
          signal: controller.signal,
          onProgress: (event) => progress.push(event),
        });
      } catch (error) {
        code = (error as { code?: string }).code ?? null;
      }
      return { before, after: nx.assets.snapshot(), code, progress };
    });
    expect(preAborted.code).toBe('ASSET_ABORTED');
    expect(preAborted.progress).toEqual([]);
    expect(preAborted.after.cancelled).toBe(preAborted.before.cancelled + 1);
    expect(preAborted.after.failed).toBe(preAborted.before.failed);
    expect(preAborted.after.pending).toBe(0);

    // Shared delayed download: cancel one caller, the other caller still receives the asset.
    const validGlb = readFileSync(resolve(process.cwd(), 'demo/fixtures/valid/animated.glb'));

    await page.route('**/fixtures/valid/solo-slow.glb', async (route: Route) => {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 320));
      await route
        .fulfill({ status: 200, contentType: 'model/gltf-binary', body: validGlb })
        .catch(() => undefined);
    });
    const soloAborted = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const before = nx.assets.snapshot();
      const controller = new AbortController();
      const progress: AssetProgress[] = [];
      let code: string | null = null;
      const loading = nx.assets.load('/fixtures/valid/solo-slow.glb', {
        signal: controller.signal,
        onProgress: (event) => progress.push({ ...event }),
      });
      setTimeout(() => controller.abort(), 30);
      try {
        await loading;
      } catch (error) {
        code = (error as { code?: string }).code ?? null;
      }
      const atAbort = progress.length;
      const afterAbort = nx.assets.snapshot();
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 380));
      return {
        before,
        code,
        atAbort,
        afterWait: progress.length,
        phases: progress.map((event) => event.phase),
        afterAbort,
        later: nx.assets.snapshot(),
      };
    });
    await page.unroute('**/fixtures/valid/solo-slow.glb');
    expect(soloAborted.code).toBe('ASSET_ABORTED');
    expect(soloAborted.atAbort).toBeGreaterThan(0);
    expect(soloAborted.afterWait).toBe(soloAborted.atAbort);
    expect(soloAborted.phases).not.toContain('parse');
    expect(soloAborted.phases).not.toContain('done');
    expect(soloAborted.afterAbort.pending).toBe(0);
    expect(soloAborted.later).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      pending: 0,
      cacheEntries: soloAborted.before.cacheEntries,
      downloads: soloAborted.before.downloads + 1,
      cancelled: soloAborted.before.cancelled + 1,
      failed: soloAborted.before.failed,
    });

    let slowRequests = 0;
    await page.route('**/fixtures/valid/slow.glb', async (route: Route) => {
      slowRequests += 1;
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 320));
      await route
        .fulfill({ status: 200, contentType: 'model/gltf-binary', body: validGlb })
        .catch(() => undefined);
    });

    const cancelled = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const before = nx.assets.snapshot();
      const controller = new AbortController();
      const firstProgress: AssetProgress[] = [];
      const first = nx.assets.load('/fixtures/valid/slow.glb', {
        signal: controller.signal,
        onProgress: (event) => firstProgress.push({ ...event }),
      });
      const second = nx.assets.load('/fixtures/valid/slow.glb', { onProgress: () => undefined });
      let progressAtAbort = 0;
      setTimeout(() => controller.abort(), 30);
      let firstCode: string | null = null;
      try {
        await first;
      } catch (error) {
        firstCode = (error as { code?: string }).code ?? null;
        progressAtAbort = firstProgress.length;
      }
      const asset = await second;
      const stats = { ...asset.stats };
      const afterSettle = nx.assets.snapshot();
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 80));
      const progressAfterWait = firstProgress.length;
      const phases = firstProgress.map((event) => event.phase);
      asset.dispose();
      return {
        before,
        firstCode,
        stats,
        afterSettle,
        final: nx.assets.snapshot(),
        progressAtAbort,
        progressAfterWait,
        phases,
      };
    });
    await page.unroute('**/fixtures/valid/slow.glb');
    expect(slowRequests).toBe(1);
    expect(cancelled.firstCode).toBe('ASSET_ABORTED');
    expect(cancelled.stats.meshes).toBe(2);
    expect(cancelled.afterSettle.pending).toBe(0);
    expect(cancelled.afterSettle.downloads).toBe(cancelled.before.downloads + 1);
    expect(cancelled.afterSettle.cancelled).toBe(cancelled.before.cancelled + 1);
    expect(cancelled.progressAtAbort).toBeGreaterThan(0);
    expect(cancelled.progressAfterWait).toBe(cancelled.progressAtAbort);
    expect(cancelled.phases).not.toContain('parse');
    expect(cancelled.phases).not.toContain('done');
    expect(cancelled.final).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      pending: 0,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
    });

    // Failed download is not cached and a retry succeeds with request headers.
    let flakyRequests = 0;
    const sentHeaders: Array<string | undefined> = [];
    await page.route('**/fixtures/valid/flaky.glb', async (route: Route) => {
      flakyRequests += 1;
      sentHeaders.push(route.request().headers()['x-nexus-test']);
      if (flakyRequests === 1) {
        await route.fulfill({ status: 503, contentType: 'text/plain', body: 'try again' });
      } else {
        await route.fulfill({ status: 200, contentType: 'model/gltf-binary', body: validGlb });
      }
    });
    const flaky = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const before = nx.assets.snapshot();
      let firstCode: string | null = null;
      try {
        await nx.assets.load('/fixtures/valid/flaky.glb', {
          headers: { 'X-Nexus-Test': 'phase5' },
        });
      } catch (error) {
        firstCode = (error as { code?: string }).code ?? null;
      }
      const afterFailure = nx.assets.snapshot();
      const asset = await nx.assets.load('/fixtures/valid/flaky.glb', {
        headers: { 'X-Nexus-Test': 'phase5' },
      });
      const afterRetry = nx.assets.snapshot();
      asset.dispose();
      return { before, firstCode, afterFailure, afterRetry, final: nx.assets.snapshot() };
    });
    await page.unroute('**/fixtures/valid/flaky.glb');
    expect(flakyRequests).toBe(2);
    expect(sentHeaders).toEqual(['phase5', 'phase5']);
    expect(flaky.firstCode).toBe('ASSET_LOAD_FAILED');
    expect(flaky.afterFailure.failed).toBe(flaky.before.failed + 1);
    expect(flaky.afterFailure.downloads).toBe(flaky.before.downloads + 1);
    expect(flaky.afterFailure).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      pending: 0,
      cacheEntries: flaky.before.cacheEntries,
    });
    expect(flaky.afterRetry.downloads).toBe(flaky.before.downloads + 2);
    expect(flaky.afterRetry.parses).toBe(flaky.before.parses + 1);
    expect(flaky.afterRetry).toMatchObject({ assets: 1, templates: 1, pending: 0 });
    expect(flaky.final).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      pending: 0,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
    });

    // Invalid HTTP-200 payload fails, evicts the cached source, and the corrected URL succeeds on retry.
    let recoverRequests = 0;
    await page.route('**/fixtures/valid/recover-invalid.glb', async (route: Route) => {
      recoverRequests += 1;
      if (recoverRequests === 1) {
        await route.fulfill({
          status: 200,
          contentType: 'model/gltf-binary',
          body: Buffer.from('{not valid glTF'),
        });
      } else {
        await route.fulfill({ status: 200, contentType: 'model/gltf-binary', body: validGlb });
      }
    });
    const recovered = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const before = nx.assets.snapshot();
      let firstCode: string | null = null;
      try {
        await nx.assets.load('/fixtures/valid/recover-invalid.glb');
      } catch (error) {
        firstCode = (error as { code?: string }).code ?? null;
      }
      const afterFailure = nx.assets.snapshot();
      const asset = await nx.assets.load('/fixtures/valid/recover-invalid.glb');
      const afterRetry = nx.assets.snapshot();
      asset.dispose();
      return { before, firstCode, afterFailure, afterRetry, final: nx.assets.snapshot() };
    });
    await page.unroute('**/fixtures/valid/recover-invalid.glb');
    expect(recoverRequests).toBe(2);
    expect(recovered.firstCode).toBe('ASSET_INVALID_FORMAT');
    expect(recovered.afterFailure).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      pending: 0,
      cacheEntries: recovered.before.cacheEntries,
      downloads: recovered.before.downloads + 1,
      parses: recovered.before.parses + 1,
      failed: recovered.before.failed + 1,
    });
    expect(recovered.afterRetry).toMatchObject({
      assets: 1,
      templates: 1,
      pending: 0,
      downloads: recovered.before.downloads + 2,
      parses: recovered.before.parses + 2,
    });
    expect(recovered.final).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      pending: 0,
      cacheEntries: recovered.before.cacheEntries + 1,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
    });

    await page.route('**/fixtures/valid/does-not-exist.glb', async (route: Route) => {
      await route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
    });
    const brokenCases = [
      ['/fixtures/broken/truncated.glb', 'ASSET_INVALID_FORMAT'],
      ['/fixtures/broken/not-gltf.glb', 'ASSET_INVALID_FORMAT'],
      ['/fixtures/broken/invalid-json.gltf', 'ASSET_INVALID_FORMAT'],
      ['/fixtures/broken/unsupported-extension.gltf', 'ASSET_UNSUPPORTED'],
      ['/fixtures/broken/unsupported-version.gltf', 'ASSET_UNSUPPORTED'],
      ['/fixtures/broken/missing-buffer.gltf', 'ASSET_LOAD_FAILED'],
      ['/fixtures/broken/missing-texture.gltf', 'ASSET_LOAD_FAILED'],
      ['/fixtures/valid/does-not-exist.glb', 'ASSET_LOAD_FAILED'],
    ] as const;
    const broken = await page.evaluate(async (cases) => {
      const nx = window.__phase5Lab!.nexus;
      const results: Array<{
        url: string;
        code: string | null;
        path: string | null;
        hint: string | null;
        message: string;
        snap: AssetManagerSnapshot;
      }> = [];
      for (const [url] of cases) {
        let code: string | null = null;
        let path: string | null = null;
        let hint: string | null = null;
        let message = '';
        try {
          await nx.assets.load(url);
        } catch (error) {
          const nexusError = error as { code?: string; path?: string; hint?: string; message?: string };
          code = nexusError.code ?? null;
          path = nexusError.path ?? null;
          hint = nexusError.hint ?? null;
          message = nexusError.message ?? '';
        }
        results.push({ url, code, path, hint, message, snap: nx.assets.snapshot() });
      }
      return results;
    }, brokenCases);
    await page.unroute('**/fixtures/valid/does-not-exist.glb');
    for (let i = 0; i < brokenCases.length; i += 1) {
      const [url, expectedCode] = brokenCases[i]!;
      const entry = broken[i]!;
      expect(entry.url).toBe(url);
      expect(entry.code, `${url} error code`).toBe(expectedCode);
      expect(entry.path, `${url} error path`).toBe('asset.url');
      expect(entry.hint, `${url} error hint`).toBeTruthy();
      expect(entry.message.length).toBeGreaterThan(0);
      expect(entry.snap.pending).toBe(0);
      expect(entry.snap.assets).toBe(0);
      expect(entry.snap.templates).toBe(0);
      expect(entry.snap.instances).toBe(0);
      expect(entry.snap.geometries).toBe(0);
      expect(entry.snap.materials).toBe(0);
      expect(entry.snap.textures).toBe(0);
      expect(entry.snap.animations).toBe(0);
    }

    const recovery = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const store = window.__phase5Store!;
      const scene = store.scene;
      const asset = await nx.assets.load('/fixtures/valid/animated.glb');
      const instance = asset.instantiate({ scene, position: [0, 0.95, 0] });
      nx.renderFrame(1 / 60);
      instance.dispose();
      asset.dispose();
      nx.renderFrame(1 / 60);
      return {
        snap: nx.assets.snapshot(),
        materials: nx.materials.snapshot().materials,
        sceneResources: scene.resourceCount,
        stats: nx.stats.snapshot().memory,
      };
    });
    expect(recovery.snap).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
      pending: 0,
    });
    expect(recovery.materials).toBe(baseline.materials);
    expect(recovery.sceneResources).toBe(baseline.sceneResources);
    expect(recovery.stats.geometries).toBe(baseline.memory.geometries);
    expect(recovery.stats.textures).toBe(baseline.memory.textures);

    const lease = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const scene = window.__phase5Store!.scene;
      const asset = await nx.assets.load('/fixtures/valid/animated.glb');
      const instance = asset.instantiate({ scene, position: [0, 0.95, 0] });
      asset.dispose();
      const whileInstance = nx.assets.snapshot();
      const materialAlive = asset.materials.every((material) => !material.disposed);
      const instanceAlive = !instance.disposed;
      nx.renderFrame(1 / 60);
      instance.dispose();
      nx.renderFrame(1 / 60);
      return {
        whileInstance,
        materialAlive,
        instanceAlive,
        final: nx.assets.snapshot(),
        materials: nx.materials.snapshot().materials,
        sceneResources: scene.resourceCount,
      };
    });
    expect(lease.whileInstance).toMatchObject({
      assets: 0,
      templates: 1,
      instances: 1,
      geometries: 2,
      materials: 2,
      textures: 1,
      animations: 1,
      pending: 0,
    });
    expect(lease.materialAlive).toBe(true);
    expect(lease.instanceAlive).toBe(true);
    expect(lease.final).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
      pending: 0,
    });
    expect(lease.materials).toBe(baseline.materials);
    expect(lease.sceneResources).toBe(baseline.sceneResources);

    const cleared = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const scene = window.__phase5Store!.scene;
      const before = nx.assets.snapshot();
      nx.assets.clearCache();
      const afterClear = nx.assets.snapshot();
      const asset = await nx.assets.load('/fixtures/valid/animated.glb');
      const afterReload = nx.assets.snapshot();
      const instance = asset.instantiate({ scene, position: [0, 0.95, 0] });
      nx.renderFrame(1 / 60);
      instance.dispose();
      asset.dispose();
      nx.renderFrame(1 / 60);
      return {
        before,
        afterClear,
        afterReload,
        final: nx.assets.snapshot(),
        materials: nx.materials.snapshot().materials,
        sceneResources: scene.resourceCount,
      };
    });
    expect(cleared.afterClear).toMatchObject({
      assets: 0,
      templates: 0,
      pending: 0,
      cacheEntries: 0,
      downloads: cleared.before.downloads,
    });
    expect(cleared.afterReload.downloads).toBe(cleared.before.downloads + 1);
    expect(cleared.afterReload.parses).toBe(cleared.before.parses + 1);
    expect(cleared.afterReload.cacheEntries).toBe(1);
    expect(cleared.final).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
      pending: 0,
      cacheEntries: 1,
    });
    expect(cleared.materials).toBe(baseline.materials);
    expect(cleared.sceneResources).toBe(baseline.sceneResources);

    // Cancelling during parse rejects the load; the background parse result is disposed when no waiters remain.
    await page.route('**/fixtures/valid/scene.bin', async (route: Route) => {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 260));
      await route.continue().catch(() => undefined);
    });
    const parseAborted = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const store = window.__phase5Store!;
      const scene = store.scene;
      const before = nx.assets.snapshot();
      const materialsBefore = nx.materials.snapshot().materials;
      const sceneResourcesBefore = scene.resourceCount;
      const memoryBefore = { ...nx.stats.snapshot().memory };
      const controller = new AbortController();
      const progress: AssetProgress[] = [];
      let code: string | null = null;
      const loading = nx.assets.load('/fixtures/valid/scene.gltf', {
        signal: controller.signal,
        onProgress: (event) => progress.push({ ...event }),
      });
      setTimeout(() => controller.abort(), 50);
      try {
        await loading;
      } catch (error) {
        code = (error as { code?: string }).code ?? null;
      }
      const deadline = performance.now() + 2000;
      while (
        nx.assets.snapshot().cacheEntries < before.cacheEntries + 3 &&
        performance.now() < deadline
      ) {
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 20));
      }
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 60));
      nx.renderFrame(1 / 60);
      return {
        code,
        phases: progress.map((event) => event.phase),
        before,
        after: nx.assets.snapshot(),
        materialsBefore,
        materialsAfter: nx.materials.snapshot().materials,
        sceneResourcesBefore,
        sceneResourcesAfter: scene.resourceCount,
        memoryBefore,
        memoryAfter: { ...nx.stats.snapshot().memory },
      };
    });
    await page.unroute('**/fixtures/valid/scene.bin');
    expect(parseAborted.code).toBe('ASSET_ABORTED');
    expect(parseAborted.phases).toContain('download');
    expect(parseAborted.phases).toContain('parse');
    expect(parseAborted.phases).not.toContain('done');
    expect(parseAborted.after).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
      pending: 0,
      cacheEntries: parseAborted.before.cacheEntries + 3,
      cancelled: parseAborted.before.cancelled + 1,
      failed: parseAborted.before.failed,
    });
    expect(parseAborted.materialsAfter).toBe(parseAborted.materialsBefore);
    expect(parseAborted.sceneResourcesAfter).toBe(parseAborted.sceneResourcesBefore);
    expect(parseAborted.memoryAfter.geometries).toBe(parseAborted.memoryBefore.geometries);
    expect(parseAborted.memoryAfter.textures).toBe(parseAborted.memoryBefore.textures);
    expect(parseAborted.memoryAfter.renderTargets).toBe(parseAborted.memoryBefore.renderTargets);
    for (const file of ['scene.gltf', 'scene.bin', 'checker.png']) {
      expect(
        requests.filter((url) => new URL(url).pathname === `/fixtures/valid/${file}`),
        `${file} requested once`,
      ).toHaveLength(1);
    }

    // An asset cannot be instantiated into a scene owned by another engine.
    const foreign = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const { engine, scene: foreignScene } = await window.__phase5Lab!.createForeignScene();
      const asset = await nx.assets.load('/fixtures/valid/animated.glb');
      let code: string | null = null;
      let path: string | null = null;
      let hint: string | null = null;
      try {
        asset.instantiate({ scene: foreignScene });
      } catch (error) {
        const nexusError = error as { code?: string; path?: string; hint?: string };
        code = nexusError.code ?? null;
        path = nexusError.path ?? null;
        hint = nexusError.hint ?? null;
      }
      const afterReject = nx.assets.snapshot();
      const foreignResources = foreignScene.resourceCount;
      asset.dispose();
      const afterDispose = nx.assets.snapshot();
      await engine.dispose();
      const foreignDisposed = engine.disposed && foreignScene.disposed;
      engine.canvas.remove();
      return {
        code,
        path,
        hint,
        afterReject,
        foreignResources,
        afterDispose,
        foreignDisposed,
      };
    });
    expect(foreign.code).toBe('UNKNOWN_SCENE');
    expect(foreign.path).toBe('asset.instantiate.scene');
    expect(foreign.hint).toBeTruthy();
    expect(foreign.afterReject).toMatchObject({
      assets: 1,
      templates: 1,
      instances: 0,
      geometries: 2,
      materials: 2,
      textures: 1,
      animations: 1,
    });
    expect(foreign.foreignResources).toBe(0);
    expect(foreign.afterDispose).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
      pending: 0,
    });
    expect(foreign.foreignDisposed).toBe(true);
    expect(errors.pageErrors).toEqual([]);
  });

  test(`returns to baseline after 100 load and unload cycles (${requestedBackend})`, async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const { errors, requests } = await openLab(page, requestedBackend);
    const baseline = await setupScene(page);
    await settleFrames(page);

    const result = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      const scene = window.__phase5Store!.scene;
      const readCounts = () => {
        const materialState = nx.materials.snapshot();
        const memory = nx.stats.snapshot().memory;
        return {
          sceneResources: scene.resourceCount,
          objects: scene.objects.list().length,
          materials: materialState.materials,
          customMaterials: materialState.custom,
          textures: nx.textures.snapshot().live,
          assets: nx.assets.snapshot(),
          memory: {
            geometries: memory.geometries,
            textures: memory.textures,
            programs: memory.programs,
            renderTargets: memory.renderTargets,
            totalBytes: memory.totalBytes,
          },
        };
      };
      const samples: Array<{ cycle: number; counts: ReturnType<typeof readCounts> }> = [];
      let allDisposed = true;
      for (let cycle = 0; cycle < 100; cycle += 1) {
        const asset = await nx.assets.load('/fixtures/valid/animated.glb');
        const instance = asset.instantiate({ scene, position: [0, 0.95, 0] });
        nx.renderFrame(1 / 60);
        instance.dispose();
        asset.dispose();
        allDisposed = allDisposed && asset.disposed && instance.disposed;
        nx.renderFrame(1 / 60);
        if (cycle === 0 || cycle === 24 || cycle === 49 || cycle === 99) {
          samples.push({ cycle, counts: readCounts() });
        }
      }
      const afterCycles = readCounts();

      const liveAsset = await nx.assets.load('/fixtures/valid/draco.glb');
      const liveInstance = liveAsset.instantiate({ scene, position: [0, 0.95, 0] });
      nx.renderFrame(1 / 60);
      await nx.dispose();
      return {
        samples,
        afterCycles,
        allDisposed,
        engineDispose: {
          assetDisposed: liveAsset.disposed,
          instanceDisposed: liveInstance.disposed,
          materialDisposed: liveAsset.materials[0]!.disposed,
          sceneDisposed: scene.disposed,
          assets: nx.assets.snapshot(),
          materials: nx.materials.snapshot().materials,
          textures: nx.textures.snapshot().live,
        },
      };
    });

    expect(result.allDisposed).toBe(true);
    expect(requests.filter((url) => new URL(url).pathname === '/fixtures/valid/animated.glb')).toHaveLength(1);
    expect(requests.filter((url) => new URL(url).pathname === '/fixtures/valid/draco.glb')).toHaveLength(1);

    for (const sample of result.samples) {
      const counts = sample.counts;
      expect(counts.sceneResources, `cycle ${sample.cycle}: scene resources`).toBe(baseline.sceneResources);
      expect(counts.objects, `cycle ${sample.cycle}: scene objects`).toBe(baseline.objects);
      expect(counts.materials, `cycle ${sample.cycle}: materials`).toBe(baseline.materials);
      expect(counts.customMaterials, `cycle ${sample.cycle}: custom materials`).toBe(baseline.customMaterials);
      expect(counts.textures, `cycle ${sample.cycle}: textures`).toBe(baseline.textures);
      expect(counts.assets, `cycle ${sample.cycle}: asset counts`).toMatchObject({
        assets: 0,
        templates: 0,
        instances: 0,
        geometries: 0,
        materials: 0,
        textures: 0,
        animations: 0,
        pending: 0,
        downloads: 1,
        cacheEntries: 1,
        cancelled: 0,
        failed: 0,
      });
      expect(counts.assets.parses, `cycle ${sample.cycle}: parses`).toBe(sample.cycle + 1);
      expect(counts.memory.geometries, `cycle ${sample.cycle}: GPU geometries`).toBe(baseline.memory.geometries);
      expect(counts.memory.textures, `cycle ${sample.cycle}: GPU textures`).toBe(baseline.memory.textures);
      expect(counts.memory.programs, `cycle ${sample.cycle}: GPU programs`).toBe(baseline.memory.programs);
      expect(counts.memory.renderTargets, `cycle ${sample.cycle}: render targets`).toBe(baseline.memory.renderTargets);
      expect(counts.memory.totalBytes, `cycle ${sample.cycle}: GPU bytes`).toBe(baseline.memory.totalBytes);
    }
    expect(result.afterCycles.assets).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      downloads: 1,
      parses: 100,
      cacheHits: 99,
      pending: 0,
    });
    expect(result.engineDispose.assetDisposed).toBe(true);
    expect(result.engineDispose.instanceDisposed).toBe(true);
    expect(result.engineDispose.materialDisposed).toBe(true);
    expect(result.engineDispose.sceneDisposed).toBe(true);
    expect(result.engineDispose.materials).toBe(0);
    expect(result.engineDispose.textures).toBe(0);
    expect(result.engineDispose.assets).toMatchObject({
      assets: 0,
      templates: 0,
      instances: 0,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
      pending: 0,
    });
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test(`cancels a pending load when the engine is disposed (${requestedBackend})`, async ({
    page,
  }) => {
    const { errors } = await openLab(page, requestedBackend);
    await setupScene(page);
    const validGlb = readFileSync(resolve(process.cwd(), 'demo/fixtures/valid/animated.glb'));
    await page.route('**/fixtures/valid/pending-dispose.glb', async (route: Route) => {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 320));
      await route
        .fulfill({ status: 200, contentType: 'model/gltf-binary', body: validGlb })
        .catch(() => undefined);
    });

    const result = await page.evaluate(async () => {
      const nx = window.__phase5Lab!.nexus;
      let code: string | null = null;
      const loading = nx.assets.load('/fixtures/valid/pending-dispose.glb');
      const pendingBefore = nx.assets.snapshot();
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 30));
      const disposePromise = nx.dispose();
      try {
        await loading;
      } catch (error) {
        code = (error as { code?: string }).code ?? null;
      }
      await disposePromise;
      const afterDispose = nx.assets.snapshot();
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 320));
      const later = nx.assets.snapshot();
      return { code, pendingBefore, afterDispose, later, disposed: nx.disposed };
    });
    await page.unroute('**/fixtures/valid/pending-dispose.glb');

    expect(result.pendingBefore).toMatchObject({
      pending: 1,
      downloads: 1,
      assets: 0,
      templates: 0,
      cacheEntries: 0,
    });
    expect(result.code).toBe('DISPOSED');
    expect(result.disposed).toBe(true);
    const emptySnapshot = {
      assets: 0,
      templates: 0,
      instances: 0,
      geometries: 0,
      materials: 0,
      textures: 0,
      animations: 0,
      pending: 0,
      cacheEntries: 0,
    };
    expect(result.afterDispose).toMatchObject(emptySnapshot);
    expect(result.later).toMatchObject(emptySnapshot);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });
}
