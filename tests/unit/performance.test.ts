import { describe, expect, it, vi } from 'vitest';
import { createNexusInstance } from '../../src/Nexus.js';
import { NexusError } from '../../src/core/errors.js';
import type { ResolvedNexusOptions } from '../../src/core/types.js';
import { PerformanceController } from '../../src/performance/PerformanceController.js';
import { PerformanceManager } from '../../src/performance/PerformanceManager.js';
import type { PerformanceAdapter } from '../../src/performance/PerformanceManager.js';
import {
  resolvePerformanceOptions,
  resolvePoolOptions,
  resolveWarmUpOptions,
  updatePerformanceOptions,
} from '../../src/performance/validation.js';
import type { QualityPreset } from '../../src/pipeline/types.js';
import { resolvePipelineOptions } from '../../src/pipeline/validation.js';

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

function makeNexus(overrides: {
  performance?: unknown;
  pixelRatio?: number;
  gpuTiming?: boolean;
  shadows?: boolean;
  timestamps?: () => Promise<number | undefined>;
} = {}): {
  nx: ReturnType<typeof createNexusInstance>;
  info: {
    render: { drawCalls: number; triangles: number };
    memory: {
      geometries: number;
      textures: number;
      programs: number;
      renderTargets: number;
      total: number;
    };
    reset: () => void;
  };
  setPixelRatio: ReturnType<typeof vi.fn>;
  render: ReturnType<typeof vi.fn>;
  compileAsync: ReturnType<typeof vi.fn>;
} {
  const info = {
    render: { drawCalls: 0, triangles: 0 },
    memory: { geometries: 0, textures: 0, programs: 0, renderTargets: 0, total: 0 },
    reset: () => undefined,
  };
  const setPixelRatio = vi.fn();
  const render = vi.fn();
  const compileAsync = vi.fn(async () => {
    info.memory.programs += 1;
  });
  const renderer = {
    setAnimationLoop: vi.fn(async () => undefined),
    dispose: vi.fn(async () => undefined),
    compileAsync,
    toneMapping: 0,
    toneMappingExposure: 1,
    render,
    setPixelRatio,
    setSize: vi.fn(),
    resolveTimestampsAsync: vi.fn(overrides.timestamps ?? (async () => undefined)),
    info,
  };
  const canvas = {} as HTMLCanvasElement;
  const options: ResolvedNexusOptions = {
    canvas,
    backend: 'webgl2',
    autoResize: false,
    pixelRatio: overrides.pixelRatio ?? 1,
    antialias: true,
    shadows: overrides.shadows ?? true,
    toneMapping: 'aces',
    exposure: 1,
    pipeline: resolvePipelineOptions(),
    performance: resolvePerformanceOptions(overrides.performance),
    gpuTiming: overrides.gpuTiming ?? false,
  };
  const nx = createNexusInstance(
    renderer as never,
    options,
    canvas,
    'webgl2',
    null,
    { width: 800, height: 600 },
  );
  return { nx, info, setPixelRatio, render, compileAsync };
}

describe('performance validation', () => {
  it('fills defaults and derives adaptive targets from the frame budget', () => {
    const defaults = resolvePerformanceOptions();
    expect(defaults.budget).toEqual({ frameMs: 16.67, drawCalls: 0, triangles: 0, memoryBytes: 0 });
    expect(defaults.adaptive).toMatchObject({
      enabled: false,
      targetFrameMs: 16.67,
      minQuality: 'low',
      maxQuality: 'high',
      hysteresis: 0.1,
      downshiftFrames: 30,
      upshiftFrames: 90,
      cooldownFrames: 30,
    });
    expect(defaults.dynamicResolution).toMatchObject({
      enabled: false,
      targetFrameMs: 16.67,
      minScale: 0.5,
      maxScale: 1,
      step: 0.05,
      hysteresis: 0.1,
      downshiftFrames: 20,
      upshiftFrames: 60,
      cooldownFrames: 20,
    });

    const custom = resolvePerformanceOptions({ budget: { frameMs: 33 } });
    expect(custom.adaptive.targetFrameMs).toBe(33);
    expect(custom.dynamicResolution.targetFrameMs).toBe(33);
    const disabledBudget = resolvePerformanceOptions({ budget: { frameMs: 0 } });
    expect(disabledBudget.adaptive.targetFrameMs).toBe(16.67);
  });

  it('rejects invalid performance options with full paths', () => {
    expectNexusError(
      () => resolvePerformanceOptions({ budget: { frameMs: -1 } }),
      'INVALID_OPTION',
      'options.performance.budget.frameMs',
    );
    expectNexusError(
      () => resolvePerformanceOptions({ budget: { drawCalls: 1.5 } }),
      'INVALID_OPTION',
      'options.performance.budget.drawCalls',
    );
    expectNexusError(
      () => resolvePerformanceOptions({ adaptive: { minQuality: 'high', maxQuality: 'low' } }),
      'INVALID_OPTION',
      'options.performance.adaptive.minQuality',
    );
    expectNexusError(
      () => resolvePerformanceOptions({ adaptive: { hysteresis: 0.6 } }),
      'INVALID_OPTION',
      'options.performance.adaptive.hysteresis',
    );
    expectNexusError(
      () => resolvePerformanceOptions({ adaptive: { downshiftFrames: 0 } }),
      'INVALID_OPTION',
      'options.performance.adaptive.downshiftFrames',
    );
    expectNexusError(
      () => resolvePerformanceOptions({ dynamicResolution: { minScale: 0.8, maxScale: 0.5 } }),
      'INVALID_OPTION',
      'options.performance.dynamicResolution.minScale',
    );
    expectNexusError(
      () => resolvePerformanceOptions({ dynamicResolution: { step: 0.001 } }),
      'INVALID_OPTION',
      'options.performance.dynamicResolution.step',
    );
    expectNexusError(
      () => resolvePerformanceOptions({ adaptive: 'on' }),
      'INVALID_OPTION',
      'options.performance.adaptive',
    );
  });

  it('keeps omitted fields during partial updates', () => {
    const base = resolvePerformanceOptions({
      budget: { frameMs: 20, drawCalls: 50 },
      adaptive: { enabled: true, targetFrameMs: 20 },
    });
    const next = updatePerformanceOptions(base, { adaptive: { downshiftFrames: 5 } });
    expect(next.budget).toEqual({ frameMs: 20, drawCalls: 50, triangles: 0, memoryBytes: 0 });
    expect(next.adaptive.enabled).toBe(true);
    expect(next.adaptive.targetFrameMs).toBe(20);
    expect(next.adaptive.downshiftFrames).toBe(5);
    expect(next.dynamicResolution.enabled).toBe(false);
  });

  it('validates warm-up and pool options', () => {
    expect(resolveWarmUpOptions()).toEqual({ frames: 2, materials: true, pipeline: true });
    expect(resolveWarmUpOptions({ frames: 0, materials: false, pipeline: false })).toEqual({
      frames: 0,
      materials: false,
      pipeline: false,
    });
    expectNexusError(
      () => resolveWarmUpOptions({ frames: 11 }),
      'INVALID_OPTION',
      'performance.warmUp.frames',
    );
    expectNexusError(
      () => resolveWarmUpOptions({ scene: null }),
      'INVALID_OPTION',
      'performance.warmUp.scene',
    );

    const create = (): { value: number } => ({ value: 0 });
    const pool = resolvePoolOptions({ create, maxSize: 4, initialSize: 2, itemBytes: 16 });
    expect(pool).toMatchObject({ maxSize: 4, initialSize: 2, itemBytes: 16 });
    expectNexusError(
      () => resolvePoolOptions({}),
      'INVALID_OPTION',
      'performance.pools.create.create',
    );
    expectNexusError(
      () => resolvePoolOptions({ create, maxSize: 2, initialSize: 3 }),
      'INVALID_OPTION',
      'performance.pools.create.initialSize',
    );
    expectNexusError(
      () => resolvePoolOptions({ create, reset: 'no' }),
      'INVALID_OPTION',
      'performance.pools.create.reset',
    );
  });
});

describe('PerformanceController', () => {
  it('steps resolution before quality and recovers without oscillating', () => {
    const config = resolvePerformanceOptions({
      budget: { frameMs: 16 },
      adaptive: {
        enabled: true,
        targetFrameMs: 16,
        downshiftFrames: 5,
        upshiftFrames: 10,
        cooldownFrames: 5,
        hysteresis: 0.1,
      },
      dynamicResolution: {
        enabled: true,
        targetFrameMs: 16,
        downshiftFrames: 4,
        upshiftFrames: 8,
        cooldownFrames: 4,
        hysteresis: 0.1,
        minScale: 0.5,
        maxScale: 1,
        step: 0.1,
      },
    });
    const controller = new PerformanceController(config, 'high');
    const actions: string[] = [];
    for (let index = 0; index < 200; index += 1) {
      const action = controller.sample(40);
      if (action !== null) actions.push(action.action);
    }
    expect(actions[0]).toBe('resolution-down');
    expect(actions).toContain('quality-down');
    expect(controller.getRenderScale()).toBe(0.5);
    expect(controller.getQuality()).toBe('low');

    for (let index = 0; index < 400; index += 1) controller.sample(5);
    expect(controller.getRenderScale()).toBe(1);
    expect(controller.getQuality()).toBe('high');

    for (let index = 0; index < 100; index += 1) controller.sample(16);
    const qualityChanges = controller.getQualityChanges();
    const resolutionChanges = controller.getResolutionChanges();
    for (let index = 0; index < 1000; index += 1) {
      controller.sample(index % 2 === 0 ? 14 : 18);
    }
    expect(controller.getQualityChanges()).toBe(qualityChanges);
    expect(controller.getResolutionChanges()).toBe(resolutionChanges);
  });

  it('waits for the cooldown after each change', () => {
    const config = resolvePerformanceOptions({
      budget: { frameMs: 16 },
      dynamicResolution: {
        enabled: true,
        targetFrameMs: 16,
        downshiftFrames: 1,
        upshiftFrames: 1,
        cooldownFrames: 3,
        hysteresis: 0.1,
        minScale: 0.5,
        maxScale: 1,
        step: 0.1,
      },
    });
    const controller = new PerformanceController(config, 'high');
    expect(controller.sample(40)?.action).toBe('resolution-down');
    expect(controller.sample(40)).toBeNull();
    expect(controller.sample(40)).toBeNull();
    expect(controller.sample(40)).toBeNull();
    expect(controller.sample(40)?.action).toBe('resolution-down');
    expect(controller.getRenderScale()).toBe(0.8);
  });

  it('keeps quality and scale on resetStats and reports frame statistics', () => {
    const config = resolvePerformanceOptions({
      budget: { frameMs: 16 },
      adaptive: { enabled: true, targetFrameMs: 16, downshiftFrames: 1, cooldownFrames: 0 },
    });
    const controller = new PerformanceController(config, 'high');
    controller.sample(40);
    expect(controller.getQuality()).toBe('medium');
    const stats = controller.frameStats();
    expect(stats.samples).toBe(1);
    expect(stats.maxMs).toBe(40);
    expect(stats.fps).toBe(25);
    controller.resetStats();
    expect(controller.getQuality()).toBe('medium');
    expect(controller.frameStats().samples).toBe(0);
    expect(controller.getQualityChanges()).toBe(0);
  });

  it('does not oscillate when frame time depends on quality', () => {
    const config = resolvePerformanceOptions({
      budget: { frameMs: 16 },
      adaptive: {
        enabled: true,
        targetFrameMs: 16,
        downshiftFrames: 2,
        upshiftFrames: 2,
        cooldownFrames: 0,
        hysteresis: 0.1,
        minQuality: 'low',
        maxQuality: 'high',
      },
    });
    const controller = new PerformanceController(config, 'high');
    for (let index = 0; index < 400; index += 1) {
      const quality = controller.getQuality();
      controller.sample(quality === 'high' ? 20 : quality === 'medium' ? 13 : 10);
    }
    expect(controller.getQuality()).toBe('medium');
    expect(controller.getQualityChanges()).toBe(1);
  });

  it('does not oscillate when frame time depends on render scale', () => {
    const config = resolvePerformanceOptions({
      budget: { frameMs: 16 },
      dynamicResolution: {
        enabled: true,
        targetFrameMs: 16,
        downshiftFrames: 2,
        upshiftFrames: 2,
        cooldownFrames: 0,
        hysteresis: 0.1,
        minScale: 0.5,
        maxScale: 1,
        step: 0.1,
      },
    });
    const controller = new PerformanceController(config, 'high');
    for (let index = 0; index < 400; index += 1) {
      const scale = controller.getRenderScale();
      controller.sample(scale >= 0.95 ? 20 : scale >= 0.85 ? 13 : 10);
    }
    expect(controller.getRenderScale()).toBe(0.9);
    expect(controller.getResolutionChanges()).toBe(1);
  });

  it('backs off after repeated failed upshifts', () => {
    const config = resolvePerformanceOptions({
      budget: { frameMs: 16 },
      adaptive: {
        enabled: true,
        targetFrameMs: 16,
        downshiftFrames: 2,
        upshiftFrames: 2,
        cooldownFrames: 0,
        hysteresis: 0.1,
        minQuality: 'low',
        maxQuality: 'high',
      },
    });
    const controller = new PerformanceController(config, 'high');
    for (let index = 0; index < 400; index += 1) {
      const quality = controller.getQuality();
      controller.sample(quality === 'high' ? 20 : quality === 'medium' ? 18 : 10);
    }
    expect(controller.getQuality()).toBe('low');
    expect(controller.getQualityChanges()).toBe(4);
  });
});

describe('PerformanceManager', () => {
  it('adapts quality down and up through the adapter', () => {
    let quality: QualityPreset = 'high';
    let pixelRatio = 1;
    const budgetEvents: unknown[] = [];
    const qualityEvents: unknown[] = [];
    const adapter: PerformanceAdapter = {
      getRendererInfo: () => ({
        drawCalls: 1,
        triangles: 2,
        programs: 0,
        geometries: 0,
        textures: 0,
        renderTargets: 0,
        totalBytes: 0,
      }),
      getBackend: () => 'webgl2',
      getBasePixelRatio: () => 1,
      setRenderPixelRatio: (value) => {
        pixelRatio = value;
      },
      getPipelineQuality: () => quality,
      setPipelineQuality: (value) => {
        quality = value;
      },
      compileMaterials: async () => ({
        backend: 'webgl2',
        results: [],
        compiled: 0,
        unsupported: 0,
      }),
      resolveWarmUpTarget: () => {
        throw new Error('not used');
      },
      renderWarmUpFrame: () => undefined,
      getAssetCacheBytes: () => 0,
      trimAssetCache: () => 0,
      emitBudget: (payload) => budgetEvents.push(payload),
      emitQualityChange: (payload) => qualityEvents.push(payload),
      isEngineDisposed: () => false,
      getShadowsEnabled: () => false,
      getPipelineState: () => ({ quality } as never),
      getPerformanceScene: () => null,
      getWorldCulling: () => [],
      getTextures: () => [],
      isGpuTimingRequested: () => false,
      resolveGpuTiming: async () => null,
    };
    const manager = new PerformanceManager(
      resolvePerformanceOptions({
        budget: { frameMs: 16 },
        adaptive: {
          enabled: true,
          targetFrameMs: 16,
          downshiftFrames: 2,
          upshiftFrames: 2,
          cooldownFrames: 0,
          minQuality: 'low',
          maxQuality: 'high',
        },
      }),
      adapter,
    );
    for (let index = 0; index < 3; index += 1) manager.sampleFrame(50, index + 1);
    expect(quality).toBe('medium');
    expect(manager.snapshot().adaptive.quality).toBe('medium');
    expect(qualityEvents[0]).toMatchObject({
      action: 'quality-down',
      previousQuality: 'high',
      quality: 'medium',
    });
    manager.sampleFrame(50, 4);
    manager.sampleFrame(50, 5);
    expect(quality).toBe('low');
    for (let index = 0; index < 9; index += 1) manager.sampleFrame(5, 6 + index);
    expect(quality).toBe('medium');
    expect(manager.snapshot().adaptive.quality).toBe('medium');
    expect(qualityEvents[qualityEvents.length - 1]).toMatchObject({
      action: 'quality-up',
      quality: 'medium',
    });
    expect(pixelRatio).toBe(1);
    expect(budgetEvents.length).toBeGreaterThan(0);
    manager.disposeAll();
  });
});

describe('object pools', () => {
  it('reuses, bounds, trims, and reports pool state', async () => {
    const { nx } = makeNexus();
    const pool = nx.performance.pools.create({
      name: 'vectors',
      create: () => ({ value: 0 }),
      reset: (item) => {
        item.value = 0;
      },
      maxSize: 2,
      initialSize: 1,
      itemBytes: 100,
    });
    expect(pool.name).toBe('vectors');
    expect(pool.available).toBe(1);
    expect(pool.created).toBe(1);
    const first = pool.acquire();
    expect(pool.reused).toBe(1);
    expect(pool.inUse).toBe(1);
    first.value = 5;
    pool.release(first);
    expect(first.value).toBe(0);
    expect(pool.available).toBe(1);

    const a = pool.acquire();
    const b = pool.acquire();
    const c = pool.acquire();
    expect(pool.created).toBe(3);
    pool.release(a);
    pool.release(b);
    pool.release(c);
    expectNexusError(() => pool.release(c), 'INVALID_OPTION', 'pool.release');
    expect(pool.available).toBe(2);
    expect(pool.dropped).toBe(1);
    expect(pool.bytes).toBe(200);
    expect(nx.performance.pools.snapshot()).toMatchObject({
      pools: 1,
      available: 2,
      inUse: 0,
      created: 3,
      acquired: 4,
      released: 4,
      reused: 2,
      bytes: 200,
    });
    expect(pool.trim(1)).toBe(1);
    expect(pool.available).toBe(1);
    expect(pool.trim()).toBe(1);
    expect(pool.available).toBe(0);

    const d = pool.acquire();
    expectNexusError(() => pool.release({ value: 0 }), 'INVALID_OPTION', 'pool.release');
    expect(pool.inUse).toBe(1);
    pool.release(d);
    expectNexusError(() => pool.release(d), 'INVALID_OPTION', 'pool.release');
    expectNexusError(() => pool.release({ value: 0 }), 'INVALID_OPTION', 'pool.release');

    const e = pool.acquire();
    pool.release(e);
    expect(nx.performance.pools.trimAll()).toBe(100);
    expect(pool.available).toBe(0);
    expect(pool.trimmed).toBe(3);

    pool.dispose();
    expect(pool.disposed).toBe(true);
    expect(nx.performance.pools.list()).toHaveLength(0);
    expectNexusError(() => pool.acquire(), 'DISPOSED');
    await nx.dispose();
  });

  it('disposes pools with the engine', async () => {
    const { nx } = makeNexus();
    const pool = nx.performance.pools.create({ create: () => ({}) });
    await nx.dispose();
    expect(pool.disposed).toBe(true);
    expectNexusError(() => nx.performance.pools.create({ create: () => ({}) }), 'DISPOSED');
  });
});

describe('Nexus performance integration', () => {
  it('enforces budgets, adapts quality and resolution, and emits events', async () => {
    const { nx, setPixelRatio } = makeNexus({ pixelRatio: 1 });
    const scene = nx.scenes.create({ name: 'Performance' });
    scene.cameras.add({ position: [0, 0, 5] });
    const material = nx.materials.create({ color: '#ff0000' });
    scene.objects.add({ geometry: { type: 'box' }, material });

    const budgetEvents: unknown[] = [];
    const qualityEvents: unknown[] = [];
    nx.on('budget', (payload) => budgetEvents.push(payload));
    nx.on('qualitychange', (payload) => qualityEvents.push(payload));

    nx.performance.configure({
      budget: { frameMs: 16, drawCalls: 10, triangles: 1000, memoryBytes: 0 },
      adaptive: {
        enabled: true,
        targetFrameMs: 16,
        downshiftFrames: 2,
        upshiftFrames: 2,
        cooldownFrames: 0,
        minQuality: 'high',
        maxQuality: 'high',
      },
      dynamicResolution: {
        enabled: true,
        targetFrameMs: 16,
        downshiftFrames: 2,
        upshiftFrames: 2,
        cooldownFrames: 0,
        step: 0.1,
        minScale: 0.5,
        maxScale: 1,
      },
    });

    nx.renderFrame(0.05);
    expect(nx.performance.snapshot().dynamicResolution.scale).toBe(1);
    nx.renderFrame(0.05);
    const slow = nx.performance.snapshot();
    expect(slow.dynamicResolution.scale).toBe(0.9);
    expect(slow.dynamicResolution.effectivePixelRatio).toBe(0.9);
    expect(setPixelRatio).toHaveBeenCalledWith(0.9);
    expect(slow.adaptive.quality).toBe('high');
    expect(qualityEvents).toHaveLength(1);
    expect(qualityEvents[0]).toMatchObject({
      action: 'resolution-down',
      previousScale: 1,
      scale: 0.9,
      quality: 'high',
    });
    expect(budgetEvents).toHaveLength(2);
    expect(budgetEvents[1]).toMatchObject({
      frame: 2,
      violations: { frameMs: true, drawCalls: false, triangles: false, memoryBytes: false },
      action: 'resolution-down',
    });
    expect(slow.counters.frames).toBe(2);
    expect(slow.counters.budgetViolations).toBe(2);
    expect(slow.frame.samples).toBe(2);
    expect(slow.frame.maxMs).toBe(50);
    expect(slow.budget.withinBudget).toBe(false);

    for (let index = 0; index < 24; index += 1) nx.renderFrame(0.005);
    const recovered = nx.performance.snapshot();
    expect(recovered.dynamicResolution.scale).toBe(1);
    expect(setPixelRatio).toHaveBeenLastCalledWith(1);
    expect(qualityEvents[qualityEvents.length - 1]).toMatchObject({
      action: 'resolution-up',
      scale: 1,
    });

    for (let index = 0; index < 3; index += 1) nx.renderFrame(0.05);
    expect(nx.performance.snapshot().dynamicResolution.scale).toBeLessThan(1);
    nx.performance.configure({ dynamicResolution: { enabled: false } });
    const disabled = nx.performance.snapshot();
    expect(disabled.dynamicResolution.scale).toBe(1);
    expect(disabled.dynamicResolution.effectivePixelRatio).toBe(1);
    expect(setPixelRatio).toHaveBeenLastCalledWith(1);

    nx.performance.resetStats();
    const reset = nx.performance.snapshot();
    expect(reset.counters.frames).toBe(0);
    expect(reset.counters.budgetViolations).toBe(0);
    expect(reset.frame.samples).toBe(0);
    expect(reset.adaptive.quality).toBe('high');
    expect(reset.dynamicResolution.scale).toBe(1);

    await nx.dispose();
  });

  it('clamps adaptive quality into the configured range', async () => {
    const { nx } = makeNexus();
    nx.scenes.create();
    const qualityEvents: unknown[] = [];
    nx.on('qualitychange', (payload) => qualityEvents.push(payload));
    nx.pipeline.configure({ quality: 'low' });
    nx.performance.configure({ adaptive: { enabled: true, minQuality: 'medium', maxQuality: 'high' } });
    expect(nx.pipeline.snapshot().quality).toBe('medium');
    expect(nx.performance.snapshot().adaptive.quality).toBe('medium');
    expect(qualityEvents).toHaveLength(1);
    expect(qualityEvents[0]).toMatchObject({
      action: 'quality-up',
      previousQuality: 'low',
      quality: 'medium',
    });
    await nx.dispose();
  });

  it('trims memory when the memory budget is exceeded', async () => {
    const { nx, info } = makeNexus();
    const scene = nx.scenes.create();
    scene.cameras.add();
    const pool = nx.performance.pools.create({
      create: () => ({}),
      initialSize: 3,
      itemBytes: 100,
    });
    const events: unknown[] = [];
    nx.on('budget', (payload) => events.push(payload));
    nx.performance.configure({ budget: { memoryBytes: 1 } });
    info.memory.total = 500;
    nx.renderFrame(0.001);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      violations: { memoryBytes: true, frameMs: false },
      action: 'memory-trim',
    });
    expect(pool.available).toBe(0);
    const state = nx.performance.snapshot();
    expect(state.memory).toMatchObject({
      usedBytes: 500,
      limitBytes: 1,
      overBudget: true,
      rendererBytes: 500,
      poolBytes: 0,
      trims: 1,
      freedBytes: 300,
    });

    const second = nx.performance.pools.create({
      create: () => ({}),
      initialSize: 2,
      itemBytes: 50,
    });
    expect(nx.performance.trimMemory()).toBe(100);
    expect(second.available).toBe(0);
    expect(nx.performance.snapshot().memory.freedBytes).toBe(400);
    await nx.dispose();
  });

  it('warms up materials and pipeline frames', async () => {
    const { nx, render, compileAsync } = makeNexus();
    const scene = nx.scenes.create();
    scene.cameras.add();
    const material = nx.materials.create({ color: '#00ff00' });
    scene.objects.add({ geometry: { type: 'sphere' }, material });

    const report = await nx.performance.warmUp({ frames: 2 });
    expect(report.backend).toBe('webgl2');
    expect(report.frames).toBe(2);
    expect(report.materials?.compiled).toBe(1);
    expect(report.programsBefore).toBe(0);
    expect(report.programsAfter).toBe(1);
    expect(report.programsAdded).toBe(1);
    expect(compileAsync).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledTimes(2);
    const state = nx.performance.snapshot();
    expect(state.warmUp).toMatchObject({ runs: 1, lastFrames: 2, lastProgramsAdded: 1 });
    expect(state.warmUp.lastDurationMs).toBeGreaterThanOrEqual(0);
    expect(state.counters.warmUps).toBe(1);

    const skipped = await nx.performance.warmUp({ frames: 3, materials: false, pipeline: false });
    expect(skipped.frames).toBe(0);
    expect(skipped.materials).toBeNull();
    expect(render).toHaveBeenCalledTimes(2);

    const temp = nx.scenes.create();
    temp.dispose();
    await expect(nx.performance.warmUp({ scene: temp })).rejects.toMatchObject({
      code: 'SCENE_DISPOSED',
    });
    await nx.dispose();
  });

  it('rejects warm-up when the target scene is disposed during material compile', async () => {
    const { nx, render, compileAsync } = makeNexus();
    const scene = nx.scenes.create({ name: 'Warm target' });
    scene.cameras.add();
    const material = nx.materials.create({ color: '#ffffff' });
    scene.objects.add({ geometry: { type: 'box' }, material });
    compileAsync.mockImplementationOnce(async () => {
      scene.dispose();
    });

    await expect(nx.performance.warmUp({ scene, frames: 2 })).rejects.toMatchObject({
      code: 'SCENE_DISPOSED',
    });
    expect(render).not.toHaveBeenCalled();
    expect(compileAsync).toHaveBeenCalledTimes(1);
    await nx.dispose();
  });

  it('rejects warm-up without an active camera and rejects calls after disposal', async () => {
    const { nx } = makeNexus();
    await expect(nx.performance.warmUp()).rejects.toMatchObject({ code: 'NO_ACTIVE_CAMERA' });
    nx.scenes.create();
    await expect(nx.performance.warmUp()).rejects.toMatchObject({ code: 'NO_ACTIVE_CAMERA' });
    const pool = nx.performance.pools.create({ create: () => ({}) });
    await nx.dispose();
    expect(pool.disposed).toBe(true);
    expectNexusError(
      () => nx.performance.configure({ budget: { frameMs: 20 } }),
      'DISPOSED',
    );
    expectNexusError(() => nx.performance.trimMemory(), 'DISPOSED');
    expectNexusError(() => nx.performance.resetStats(), 'DISPOSED');
    await expect(nx.performance.warmUp()).rejects.toMatchObject({ code: 'DISPOSED' });
    expect(nx.performance.snapshot().counters.frames).toBe(0);
  });
});
