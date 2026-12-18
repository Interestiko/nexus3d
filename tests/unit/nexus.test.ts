import { AgXToneMapping, ACESFilmicToneMapping, MeshStandardMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createNexusInstance } from '../../src/Nexus.js';
import { resolvePerformanceOptions } from '../../src/performance/validation.js';
import { resolvePipelineOptions } from '../../src/pipeline/validation.js';
import type { ResolvedNexusOptions } from '../../src/core/types.js';

function makeOptions(
  canvas: HTMLCanvasElement,
  overrides: Partial<ResolvedNexusOptions> = {},
): ResolvedNexusOptions {
  return {
    canvas,
    backend: 'auto',
    autoResize: false,
    pixelRatio: 1,
    antialias: true,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1,
    pipeline: resolvePipelineOptions(),
    performance: resolvePerformanceOptions(),
    gpuTiming: false,
    ...overrides,
  };
}

function makeRenderer(
  overrides: { render?: () => void; dispose?: () => Promise<void> } = {},
): {
  renderer: Record<string, unknown>;
  calls: { setAnimationLoop: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> };
  getLoop: () => ((time: number) => void) | null;
} {
  let loop: ((time: number) => void) | null = null;
  const setAnimationLoop = vi.fn(async (callback: ((time: number) => void) | null) => {
    loop = callback;
  });
  const dispose = vi.fn(overrides.dispose ?? (async () => undefined));
  const compileAsync = vi.fn(async () => undefined);
  const renderer = {
    setAnimationLoop,
    dispose,
    compileAsync,
    toneMapping: 0,
    toneMappingExposure: 1,
    render: vi.fn(overrides.render ?? (() => undefined)),
    info: {
      reset: vi.fn(),
      render: { drawCalls: 0, triangles: 0 },
      memory: { geometries: 0, textures: 0, programs: 0, renderTargets: 0, total: 0 },
    },
  };
  return { renderer, calls: { setAnimationLoop, dispose }, getLoop: () => loop };
}

describe('Nexus Phase 3 surfaces', () => {
  it('exposes materials, textures, and tone mapping, and disposes them in order', async () => {
    const fake = makeRenderer();
    const canvas = {} as HTMLCanvasElement;
    const nx = createNexusInstance(
      fake.renderer as never,
      makeOptions(canvas),
      canvas,
      'webgl2',
      null,
      { width: 800, height: 600 },
    );

    expect(nx.toneMapping.snapshot()).toEqual({ mode: 'aces', exposure: 1 });
    expect(fake.renderer.toneMapping).toBe(ACESFilmicToneMapping);
    expect(fake.renderer.toneMappingExposure).toBe(1);
    nx.toneMapping.configure({ mode: 'agx', exposure: 1.4 });
    expect(nx.toneMapping.snapshot()).toEqual({ mode: 'agx', exposure: 1.4 });
    expect(fake.renderer.toneMapping).toBe(AgXToneMapping);
    expect(fake.renderer.toneMappingExposure).toBe(1.4);

    const texture = nx.textures.create({ type: 'checker', width: 16, height: 16 });
    const normal = nx.textures.create({ type: 'normal', width: 16, height: 16 });
    const material = nx.materials.create({
      preset: 'metal',
      map: texture,
      normalMap: normal,
      roughness: 0.3,
    });
    const customRaw = new MeshStandardMaterial({ color: '#00ff00' });
    const custom = nx.materials.createCustom(customRaw, { name: 'Green' });
    expect(nx.materials.snapshot()).toMatchObject({ materials: 2, builtIn: 1, custom: 1 });
    expect(nx.textures.snapshot()).toEqual({ count: 2, live: 2, procedural: 2, loaded: 0 });

    const scene = nx.scenes.create({ name: 'Phase 3', environment: { preset: 'studio', intensity: 1.3 } });
    scene.cameras.add();
    const object = scene.objects.add({
      geometry: { type: 'sphere' },
      material: { preset: 'glass' },
    });
    expect(object.material).not.toBeNull();
    expect(object.material?.type).toBe('physical');
    expect(object.material?.preset).toBe('glass');
    const second = scene.objects.add({ geometry: { type: 'sphere' }, material });
    expect(second.material).toBe(material);

    const compileReport = await nx.materials.compile();
    expect(compileReport.backend).toBe('webgl2');
    expect(compileReport.compiled).toBe(3);
    expect(compileReport.unsupported).toBe(0);
    expect(compileReport.results.every((entry) => entry.cached === false)).toBe(true);
    expect(fake.renderer.compileAsync).toHaveBeenCalledTimes(3);

    const secondReport = await nx.materials.compile();
    expect(secondReport.results.every((entry) => entry.cached === true)).toBe(true);
    expect(fake.renderer.compileAsync).toHaveBeenCalledTimes(3);

    await nx.dispose();
    expect(nx.disposed).toBe(true);
    expect(material.disposed).toBe(true);
    expect(custom.disposed).toBe(true);
    expect(object.material?.disposed).toBe(true);
    expect(texture.disposed).toBe(true);
    expect(normal.disposed).toBe(true);
    expect(scene.disposed).toBe(true);
    expect(nx.materials.snapshot().materials).toBe(0);
    expect(nx.textures.snapshot()).toEqual({ count: 2, live: 0, procedural: 0, loaded: 0 });

    expect(() => nx.materials.create()).toThrowError(expect.objectContaining({ code: 'DISPOSED' }));
    expect(() => nx.textures.create({ type: 'checker' })).toThrowError(
      expect.objectContaining({ code: 'DISPOSED' }),
    );
    expect(() => nx.toneMapping.configure({ exposure: 2 })).toThrowError(
      expect.objectContaining({ code: 'DISPOSED' }),
    );
    await expect(nx.materials.compile()).rejects.toMatchObject({ code: 'DISPOSED' });
    expect(() => scene.setEnvironment({ preset: 'sunset' })).toThrowError(
      expect.objectContaining({ code: 'SCENE_DISPOSED' }),
    );
  });

  it('rejects textures from another engine with UNKNOWN_TEXTURE', async () => {
    const fakeA = makeRenderer();
    const fakeB = makeRenderer();
    const canvasA = {} as HTMLCanvasElement;
    const canvasB = {} as HTMLCanvasElement;
    const nxA = createNexusInstance(
      fakeA.renderer as never,
      makeOptions(canvasA),
      canvasA,
      'webgpu',
      null,
      { width: 800, height: 600 },
    );
    const nxB = createNexusInstance(
      fakeB.renderer as never,
      makeOptions(canvasB),
      canvasB,
      'webgpu',
      null,
      { width: 800, height: 600 },
    );

    const texture = nxA.textures.create({ type: 'checker', width: 8, height: 8 });
    expect(nxA.materials.create({ map: texture })).toBeDefined();

    try {
      expect(() => nxB.materials.create({ map: texture })).toThrowError(
        expect.objectContaining({ code: 'UNKNOWN_TEXTURE', path: 'material.map' }),
      );

      const sceneB = nxB.scenes.create({ name: 'Other engine' });
      sceneB.setEnvironment({ preset: 'studio' });
      expect(() => sceneB.setEnvironment({ texture })).toThrowError(
        expect.objectContaining({ code: 'UNKNOWN_TEXTURE', path: 'scene.environment.texture' }),
      );
      expect(sceneB.environment?.preset).toBe('studio');
      expect(sceneB.environment?.textureId).toBeNull();

      expect(() =>
        sceneB.objects.add({
          geometry: { type: 'box' },
          material: { map: texture },
        }),
      ).toThrowError(expect.objectContaining({ code: 'UNKNOWN_TEXTURE', path: 'object.material.map' }));
      expect(sceneB.objects.list()).toEqual([]);

      expect(() => nxB.scenes.create({ environment: { texture } })).toThrowError(
        expect.objectContaining({ code: 'UNKNOWN_TEXTURE', path: 'scene.environment.texture' }),
      );
      expect(nxB.scenes.list()).toHaveLength(1);
      expect(nxB.materials.snapshot().materials).toBe(0);
    } finally {
      await nxA.dispose();
      expect(texture.disposed).toBe(true);
      await nxB.dispose();
    }
  });
});

describe('Nexus disposal', () => {
  it('shares one disposal promise between concurrent callers', async () => {
    let releaseDispose!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseDispose = resolve;
    });
    const fake = makeRenderer({ dispose: async () => gate });
    const canvas = {} as HTMLCanvasElement;
    const nx = createNexusInstance(
      fake.renderer as never,
      makeOptions(canvas),
      canvas,
      'webgl2',
      null,
      { width: 800, height: 600 },
    );
    let disposeEvents = 0;
    nx.on('dispose', () => {
      disposeEvents += 1;
    });

    const first = nx.dispose();
    const second = nx.dispose();

    expect(second).toBe(first);
    expect(nx.disposed).toBe(true);
    releaseDispose();
    await Promise.all([first, second]);

    expect(fake.calls.dispose).toHaveBeenCalledTimes(1);
    expect(disposeEvents).toBe(1);
  });
});

describe('Nexus manual frames', () => {
  it('rejects invalid deltaSeconds values on renderFrame', async () => {
    const fake = makeRenderer();
    const canvas = {} as HTMLCanvasElement;
    const nx = createNexusInstance(
      fake.renderer as never,
      makeOptions(canvas),
      canvas,
      'webgl2',
      null,
      { width: 800, height: 600 },
    );
    const scene = nx.scenes.create();
    scene.cameras.add();

    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => nx.renderFrame(bad)).toThrowError(
        expect.objectContaining({ code: 'INVALID_OPTION', path: 'renderFrame.deltaSeconds' }),
      );
    }
    expect(nx.stats.snapshot().frames).toBe(0);

    nx.renderFrame(0.5);
    nx.renderFrame(0);
    expect(nx.stats.snapshot().frames).toBe(2);
    await nx.dispose();
  });
});

describe('Nexus runtime errors', () => {
  it('reports an animation loop error through the event and onError, then stops', async () => {
    const onError = vi.fn();
    const fake = makeRenderer({
      render: () => {
        throw new Error('boom');
      },
    });
    const canvas = {} as HTMLCanvasElement;
    const nx = createNexusInstance(
      fake.renderer as never,
      makeOptions(canvas, { onError }),
      canvas,
      'webgl2',
      null,
      { width: 800, height: 600 },
    );
    const scene = nx.scenes.create();
    scene.cameras.add();
    const errors: unknown[] = [];
    nx.on('error', ({ error }) => errors.push(error));

    nx.start();
    expect(nx.running).toBe(true);
    const loop = fake.getLoop();
    expect(loop).not.toBeNull();
    loop?.(16);

    expect(nx.running).toBe(false);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ code: 'RENDER_FAILED' });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(errors[0]);

    await nx.dispose();
    expect(errors).toHaveLength(1);
  });
});
