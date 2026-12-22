import { describe, expect, it, vi } from 'vitest';
import type { WebGPURenderer } from 'three/webgpu';
import { NexusError } from '../../src/core/errors.js';
import { Pipeline } from '../../src/pipeline/Pipeline.js';
import type { PipelineMeasurementAdapter } from '../../src/pipeline/Pipeline.js';
import { resolvePipelineOptions } from '../../src/pipeline/validation.js';
import type { NexusParticles } from '../../src/particles/types.js';

function makePipeline(
  disposed = () => false,
  adapter: PipelineMeasurementAdapter | null = null,
): {
  pipeline: Pipeline;
  renderer: { render: ReturnType<typeof vi.fn> };
  setDisposed: (value: boolean) => void;
} {
  let disposedFlag = disposed();
  const renderer = { render: vi.fn() };
  const pipeline = new Pipeline(
    renderer as unknown as WebGPURenderer,
    resolvePipelineOptions(),
    () => disposedFlag,
    adapter,
  );
  return {
    pipeline,
    renderer,
    setDisposed: (value) => {
      disposedFlag = value;
    },
  };
}

function expectNexusError(fn: () => unknown, code: string, path?: string): NexusError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(NexusError);
    const nexusError = error as NexusError;
    expect(nexusError.code).toBe(code);
    if (path !== undefined) expect(nexusError.path).toBe(path);
    expect(nexusError.hint).toBeTruthy();
    return nexusError;
  }
  throw new Error(`Expected a ${code} error.`);
}

describe('Pipeline state', () => {
  it('starts with direct high quality rendering and copies snapshots', () => {
    const { pipeline } = makePipeline();
    const state = pipeline.snapshot();
    expect(state).toEqual({
      quality: 'high',
      renderScale: 1,
      active: false,
      effects: [],
      bloom: {
        enabled: false,
        strength: 0.45,
        radius: 0.5,
        threshold: 0.85,
        resolutionScale: 0.5,
        fallback: false,
        fallbackActive: false,
      },
      vignette: { enabled: false, strength: 0.35, softness: 0.4 },
      ao: {
        enabled: false,
        radius: 0.5,
        thickness: 1,
        intensity: 1,
        samples: 12,
        resolutionScale: 0.5,
        fallback: false,
        fallbackActive: false,
      },
      ssr: {
        enabled: false,
        intensity: 1,
        maxDistance: 8,
        thickness: 0.5,
        quality: 0.5,
        resolutionScale: 0.5,
        fallback: false,
        fallbackActive: false,
      },
      gi: {
        enabled: false,
        intensity: 1,
        radius: 4,
        thickness: 1,
        slices: 2,
        steps: 8,
        resolutionScale: 0.5,
        fallback: false,
        fallbackActive: false,
      },
      contactShadows: {
        enabled: false,
        intensity: 0.65,
        maxDistance: 0.5,
        thickness: 0.25,
        steps: 8,
        fallback: false,
        fallbackActive: false,
      },
      fog: {
        enabled: false,
        density: 0.08,
        color: '#9db7d9',
        scattering: 0.8,
        height: 1.5,
        falloff: 0.35,
        maxDistance: 35,
        fallback: false,
        fallbackActive: false,
      },
      dof: {
        enabled: false,
        focusDistance: 4,
        focalLength: 1.5,
        bokehScale: 2,
        fallback: false,
        fallbackActive: false,
      },
      colorGrading: {
        enabled: false,
        brightness: 1,
        contrast: 1.08,
        saturation: 1.12,
        temperature: 0.08,
        tint: 0,
        fallback: false,
        fallbackActive: false,
      },
      antiAliasing: {
        enabled: false,
        mode: 'smaa',
        fallback: false,
        fallbackActive: false,
      },
    });

    const mutable = state as { quality: string; bloom: { enabled: boolean } };
    mutable.quality = 'low';
    mutable.bloom.enabled = true;
    expect(pipeline.snapshot()).toMatchObject({
      quality: 'high',
      bloom: { enabled: false },
    });
  });

  it('merges partial updates and keeps fields when toggles change', () => {
    const { pipeline } = makePipeline();

    pipeline.configure({ quality: 'medium' });
    expect(pipeline.snapshot()).toMatchObject({
      quality: 'medium',
      renderScale: 0.9,
      active: true,
      bloom: { enabled: false, resolutionScale: 0.35 },
    });

    pipeline.configure({ bloom: { strength: 1.2, radius: 0.7 } });
    expect(pipeline.snapshot().bloom).toEqual({
      enabled: true,
      strength: 1.2,
      radius: 0.7,
      threshold: 0.85,
      resolutionScale: 0.35,
      fallback: false,
      fallbackActive: false,
    });

    pipeline.configure({ quality: 'high', bloom: false });
    expect(pipeline.snapshot()).toMatchObject({
      quality: 'high',
      renderScale: 1,
      active: false,
      bloom: { enabled: false, strength: 1.2, radius: 0.7, resolutionScale: 0.5 },
    });

    pipeline.configure({ bloom: true, vignette: { softness: 0.6 } });
    expect(pipeline.snapshot()).toMatchObject({
      active: true,
      bloom: { enabled: true, strength: 1.2, radius: 0.7 },
      vignette: { enabled: true, strength: 0.35, softness: 0.6 },
    });

    pipeline.configure({ vignette: false });
    expect(pipeline.snapshot()).toMatchObject({
      active: true,
      vignette: { enabled: false, strength: 0.35, softness: 0.6 },
    });

    pipeline.configure({ bloom: { enabled: false } });
    expect(pipeline.snapshot().active).toBe(false);
  });

  it('accepts the documented option boundaries', () => {
    const { pipeline } = makePipeline();
    pipeline.configure({
      bloom: { enabled: true, strength: 0, radius: 0, threshold: 0 },
      vignette: { enabled: true, strength: 0, softness: 1 },
    });
    expect(pipeline.snapshot()).toMatchObject({
      bloom: { enabled: true, strength: 0, radius: 0, threshold: 0 },
      vignette: { enabled: true, strength: 0, softness: 1 },
    });

    pipeline.configure({
      bloom: { strength: 5, radius: 1, threshold: 10 },
      vignette: { strength: 1, softness: 0 },
    });
    expect(pipeline.snapshot()).toMatchObject({
      bloom: { strength: 5, radius: 1, threshold: 10 },
      vignette: { strength: 1, softness: 0 },
    });
  });

  it('rejects invalid updates without changing the current settings', () => {
    const { pipeline } = makePipeline();
    pipeline.configure({ bloom: { strength: 1.2 }, vignette: { softness: 0.6 } });
    const before = pipeline.snapshot();

    expectNexusError(
      () => pipeline.configure({ quality: 'extreme' as never }),
      'INVALID_OPTION',
      'pipeline.quality',
    );
    expectNexusError(
      () => pipeline.configure({ bloom: { radius: 2 } }),
      'INVALID_OPTION',
      'pipeline.bloom.radius',
    );
    expectNexusError(
      () => pipeline.configure({ bloom: { strength: -1 } }),
      'INVALID_OPTION',
      'pipeline.bloom.strength',
    );
    expectNexusError(
      () => pipeline.configure({ bloom: { threshold: 11 } }),
      'INVALID_OPTION',
      'pipeline.bloom.threshold',
    );
    expectNexusError(
      () => pipeline.configure({ vignette: { strength: 1.5 } }),
      'INVALID_OPTION',
      'pipeline.vignette.strength',
    );
    expectNexusError(
      () => pipeline.configure({ vignette: { softness: -0.1 } }),
      'INVALID_OPTION',
      'pipeline.vignette.softness',
    );
    expectNexusError(
      () => pipeline.configure({ vignette: null as never }),
      'INVALID_OPTION',
      'pipeline.vignette',
    );
    expectNexusError(
      () => pipeline.configure(undefined as never),
      'INVALID_OPTION',
      'pipeline',
    );
    expect(pipeline.snapshot()).toEqual(before);
  });

  it('renders directly when inactive', () => {
    const { pipeline, renderer } = makePipeline();
    const scene = {} as never;
    const camera = {} as never;
    pipeline.render(scene, camera);
    expect(renderer.render).toHaveBeenCalledWith(scene, camera);
  });

  it('rejects changes after engine or pipeline disposal', () => {
    const disposed = makePipeline();
    disposed.pipeline.dispose();
    expectNexusError(
      () => disposed.pipeline.configure({ quality: 'low' }),
      'DISPOSED',
    );
    expect(() => disposed.pipeline.dispose()).not.toThrow();

    const engineDisposed = makePipeline();
    engineDisposed.setDisposed(true);
    expectNexusError(
      () => engineDisposed.pipeline.configure({ bloom: true }),
      'DISPOSED',
    );
  });
});

describe('Pipeline Phase 4 effects', () => {
  it('enables every effect at runtime and lists them in render order', () => {
    const { pipeline } = makePipeline();
    pipeline.configure({
      ao: true,
      ssr: true,
      gi: true,
      fog: true,
      bloom: true,
      dof: true,
      colorGrading: true,
      antiAliasing: true,
    });
    const state = pipeline.snapshot();
    expect(state.active).toBe(true);
    expect(state.effects).toEqual([
      'ao',
      'ssr',
      'gi',
      'fog',
      'bloom',
      'dof',
      'colorGrading',
      'antiAliasing',
    ]);
    expect(state.ao.enabled).toBe(true);
    expect(state.ssr.enabled).toBe(true);
    expect(state.gi.enabled).toBe(true);
    expect(state.fog.enabled).toBe(true);
    expect(state.dof.enabled).toBe(true);
    expect(state.colorGrading.enabled).toBe(true);
    expect(state.antiAliasing.enabled).toBe(true);

    for (const effect of state.effects) {
      expect(pipeline.snapshot()[effect].fallbackActive).toBe(false);
    }

    pipeline.configure({
      ao: false,
      ssr: false,
      gi: false,
      fog: false,
      bloom: false,
      dof: false,
      colorGrading: false,
      antiAliasing: false,
    });
    expect(pipeline.snapshot().active).toBe(false);
    expect(pipeline.snapshot().effects).toEqual([]);
  });

  it('marks fallbackActive when fallback is requested', () => {
    const { pipeline } = makePipeline();
    pipeline.configure({
      ao: { fallback: true },
      ssr: { fallback: true },
      gi: { fallback: true },
      fog: { fallback: true },
      bloom: { fallback: true },
      dof: { fallback: true },
      colorGrading: { fallback: true },
      antiAliasing: { mode: 'fxaa' },
      vignette: true,
    });
    const state = pipeline.snapshot();
    expect(state.ao.fallbackActive).toBe(true);
    expect(state.ssr.fallbackActive).toBe(true);
    expect(state.gi.fallbackActive).toBe(true);
    expect(state.fog.fallbackActive).toBe(true);
    expect(state.bloom.fallbackActive).toBe(true);
    expect(state.dof.fallbackActive).toBe(true);
    expect(state.colorGrading.fallbackActive).toBe(true);
    expect(state.antiAliasing.mode).toBe('fxaa');
    expect(state.antiAliasing.fallbackActive).toBe(false);
    expect(state.vignette.enabled).toBe(true);

    pipeline.configure({
      ao: { fallback: false },
      ssr: false,
      gi: false,
      fog: false,
      bloom: false,
      dof: false,
      colorGrading: false,
      antiAliasing: { fallback: true },
      vignette: false,
    });
    const next = pipeline.snapshot();
    expect(next.ao.fallbackActive).toBe(false);
    expect(next.ssr.fallbackActive).toBe(false);
    expect(next.antiAliasing.fallbackActive).toBe(true);
    expect(next.effects).toEqual(['ao', 'antiAliasing']);
  });

  it('validates effect options and rejects bad updates without changing state', () => {
    const { pipeline } = makePipeline();
    const before = pipeline.snapshot();
    expectNexusError(
      () => pipeline.configure({ ao: { samples: 2 } }),
      'INVALID_OPTION',
      'pipeline.ao.samples',
    );
    expectNexusError(
      () => pipeline.configure({ ssr: { maxDistance: 0 } }),
      'INVALID_OPTION',
      'pipeline.ssr.maxDistance',
    );
    expectNexusError(
      () => pipeline.configure({ gi: { steps: 1.5 } }),
      'INVALID_OPTION',
      'pipeline.gi.steps',
    );
    expectNexusError(
      () => pipeline.configure({ fog: { color: 'blue' } }),
      'INVALID_OPTION',
      'pipeline.fog.color',
    );
    expectNexusError(
      () => pipeline.configure({ dof: { focusDistance: 0 } }),
      'INVALID_OPTION',
      'pipeline.dof.focusDistance',
    );
    expectNexusError(
      () => pipeline.configure({ colorGrading: { contrast: 4 } }),
      'INVALID_OPTION',
      'pipeline.colorGrading.contrast',
    );
    expectNexusError(
      () => pipeline.configure({ antiAliasing: { mode: 'msaa' as never } }),
      'INVALID_OPTION',
      'pipeline.antiAliasing.mode',
    );
    expectNexusError(
      () => pipeline.configure({ bloom: { fallback: 'yes' as never } }),
      'INVALID_OPTION',
      'pipeline.bloom.fallback',
    );
    expect(pipeline.snapshot()).toEqual(before);
  });

  it('activates the GI fallback automatically when WebGPU lacks float render targets', () => {
    const renderer = {
      render: vi.fn(),
      backend: { isWebGPUBackend: true },
      hasFeature: vi.fn(() => false),
    };
    const pipeline = new Pipeline(
      renderer as unknown as WebGPURenderer,
      resolvePipelineOptions(),
      () => false,
    );
    pipeline.configure({ gi: true, ao: true, fog: true });
    const state = pipeline.snapshot();
    expect(state.gi.enabled).toBe(true);
    expect(state.gi.fallbackActive).toBe(true);
    expect(state.ao.fallbackActive).toBe(false);
    expect(state.fog.fallbackActive).toBe(false);
    expect(renderer.hasFeature).toHaveBeenCalledWith('rg11b10ufloat-renderable');

    pipeline.configure({ gi: false });
    expect(pipeline.snapshot().gi.fallbackActive).toBe(false);
    pipeline.configure({ gi: { enabled: true, fallback: true } });
    expect(pipeline.snapshot().gi.fallbackActive).toBe(true);
  });
});

describe('Pipeline cost measurement', () => {
  function makeParticles(): NexusParticles {
    let enabled = true;
    let fallback = false;
    const handle: NexusParticles = {
      id: 'particles-1',
      name: 'Dust',
      count: 32,
      position: [0, 0, 0],
      get enabled() {
        return enabled;
      },
      get fallbackActive() {
        return fallback;
      },
      setEnabled(value: boolean) {
        enabled = value;
        return handle;
      },
      setFallback(value: boolean) {
        fallback = value;
        return handle;
      },
      setPosition() {
        return handle;
      },
      setOpacity() {
        return handle;
      },
      dispose() {
        // Nothing to release in the fake handle.
      },
    };
    return handle;
  }

  it('measures particle cost, switches fallbacks, and restores state', async () => {
    const scene = {} as never;
    const camera = {} as never;
    const particles = makeParticles();
    particles.setFallback(true);
    let paused = 0;
    let resumed = 0;
    const adapter: PipelineMeasurementAdapter = {
      getActiveScene: () => scene,
      getActiveCamera: () => camera,
      getActiveParticles: () => [particles],
      pauseLoop: () => {
        paused += 1;
      },
      resumeLoop: () => {
        resumed += 1;
      },
    };
    const { pipeline, renderer } = makePipeline(() => false, adapter);
    const report = await pipeline.measureCost({ frames: 1, warmup: 0, effects: ['particles'] });

    expect(paused).toBe(1);
    expect(resumed).toBe(1);
    expect(report.backend).toBe('webgl2');
    expect(report.method).toBe('timer');
    expect(report.frames).toBe(1);
    expect(report.effects).toHaveLength(1);
    const entry = report.effects[0]!;
    expect(entry.effect).toBe('particles');
    expect(entry.present).toBe(true);
    expect(entry.fallback).toBe('points');
    expect(entry.baselineMs).toBeGreaterThanOrEqual(0);
    expect(entry.enabledMs).toBeGreaterThanOrEqual(0);
    expect(entry.costMs).toBeGreaterThanOrEqual(0);
    expect(entry.fallbackMs).toBeGreaterThanOrEqual(0);
    expect(entry.fallbackCostMs).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(entry.baselineMs)).toBe(true);
    // Each configuration is primed once before the single measured frame.
    expect(renderer.render).toHaveBeenCalledTimes(6);

    expect(particles.enabled).toBe(true);
    expect(particles.fallbackActive).toBe(true);
    expect(pipeline.snapshot().effects).toEqual([]);
  });

  it('rejects with DISPOSED when disposed during measurement and restores state', async () => {
    const scene = {} as never;
    const camera = {} as never;
    let paused = 0;
    let resumed = 0;
    const adapter: PipelineMeasurementAdapter = {
      getActiveScene: () => scene,
      getActiveCamera: () => camera,
      getActiveParticles: () => [],
      pauseLoop: () => {
        paused += 1;
      },
      resumeLoop: () => {
        resumed += 1;
      },
    };
    const { pipeline, renderer } = makePipeline(() => false, adapter);
    const pending = pipeline.measureCost({ frames: 1, warmup: 0, effects: ['particles'] });
    expect(renderer.render).toHaveBeenCalledTimes(1);
    pipeline.dispose();

    await expect(pending).rejects.toMatchObject({ code: 'DISPOSED' });
    expect(renderer.render).toHaveBeenCalledTimes(1);
    expect(paused).toBe(1);
    expect(resumed).toBe(1);
    expectNexusError(() => pipeline.configure({ bloom: true }), 'DISPOSED');
  });

  it('reports absent particles and rejects invalid measurement requests', async () => {
    const scene = {} as never;
    const camera = {} as never;
    const adapter: PipelineMeasurementAdapter = {
      getActiveScene: () => scene,
      getActiveCamera: () => camera,
      getActiveParticles: () => [],
      pauseLoop: () => undefined,
      resumeLoop: () => undefined,
    };
    const { pipeline } = makePipeline(() => false, adapter);
    const report = await pipeline.measureCost({ frames: 1, warmup: 0, effects: ['particles'] });
    expect(report.effects[0]).toMatchObject({
      effect: 'particles',
      present: false,
      enabledMs: null,
      costMs: null,
      fallbackMs: null,
      fallbackCostMs: null,
      fallback: 'points',
    });

    await expect(
      pipeline.measureCost({ frames: 0, effects: ['particles'] }),
    ).rejects.toMatchObject({ code: 'INVALID_OPTION', path: 'pipeline.measureCost.frames' });
    await expect(
      pipeline.measureCost({ effects: ['vignette' as never] }),
    ).rejects.toMatchObject({
      code: 'INVALID_OPTION',
      path: 'pipeline.measureCost.effects[0]',
    });
    await expect(
      pipeline.measureCost({ effects: 'bloom' as never }),
    ).rejects.toMatchObject({ code: 'INVALID_OPTION', path: 'pipeline.measureCost.effects' });

    const noScene = makePipeline();
    await expect(noScene.pipeline.measureCost()).rejects.toMatchObject({
      code: 'NO_ACTIVE_CAMERA',
    });
  });
});
