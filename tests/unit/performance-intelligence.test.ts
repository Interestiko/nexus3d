import { describe, expect, it, vi } from 'vitest';
import { createNexusInstance } from '../../src/Nexus.js';
import { NexusError } from '../../src/core/errors.js';
import type { ResolvedNexusOptions } from '../../src/core/types.js';
import { resolvePerformanceOptions, resolvePerformanceThresholds } from '../../src/performance/validation.js';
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
} {
  const info = {
    render: { drawCalls: 0, triangles: 0 },
    memory: { geometries: 0, textures: 0, programs: 0, renderTargets: 0, total: 0 },
    reset: () => undefined,
  };
  const renderer = {
    setAnimationLoop: vi.fn(async () => undefined),
    dispose: vi.fn(async () => undefined),
    compileAsync: vi.fn(async () => undefined),
    toneMapping: 0,
    toneMappingExposure: 1,
    render: vi.fn(),
    setPixelRatio: vi.fn(),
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
  return { nx, info };
}

describe('performance monitoring and analysis', () => {
  it('validates thresholds, monitor options, and default paths', async () => {
    expect(resolvePerformanceThresholds(undefined, 16.67)).toEqual({
      frameMs: 16.67,
      drawCalls: 200,
      triangles: 1_000_000,
      shadowLights: 2,
      shadowMapPixels: 4_194_304,
      effects: 4,
      largeTextureSize: 2048,
      memoryBytes: 268_435_456,
      unbatchedObjects: 12,
      singleUseMaterials: 8,
    });
    expect(resolvePerformanceThresholds({ frameMs: 0, drawCalls: 0, largeTextureSize: 4096 }, 0)).toMatchObject({
      frameMs: 0,
      drawCalls: 0,
      largeTextureSize: 4096,
    });
    expect(resolvePerformanceThresholds({ drawCalls: 300 }, 33)).toMatchObject({
      frameMs: 33,
      drawCalls: 300,
    });
    expectNexusError(
      () => resolvePerformanceThresholds({ drawCalls: 1.5 }, 16.67),
      'INVALID_OPTION',
      'performance.analyze.thresholds.drawCalls',
    );
    expectNexusError(
      () => resolvePerformanceThresholds({ triangles: -1 }, 16.67),
      'INVALID_OPTION',
      'performance.analyze.thresholds.triangles',
    );
    expectNexusError(
      () => resolvePerformanceThresholds(null, 16.67),
      'INVALID_OPTION',
      'performance.analyze.thresholds',
    );

    const { nx } = makeNexus();
    expectNexusError(
      () => nx.performance.monitor({ scene: null } as never),
      'INVALID_OPTION',
      'performance.monitor.scene',
    );
    expectNexusError(
      () => nx.performance.analyze({ thresholds: { frameMs: -1 } }),
      'INVALID_OPTION',
      'performance.analyze.thresholds.frameMs',
    );
    await nx.dispose();
  });

  it('reports measured, estimated, and unavailable monitoring metrics with sources', async () => {
    const { nx, info } = makeNexus();
    const empty = nx.performance.monitor();
    expect(empty.scene.sceneId).toBeNull();
    expect(empty.scene.objects).toMatchObject({ value: null, kind: 'unavailable', unit: 'count' });
    expect(empty.frame.averageMs).toMatchObject({ value: null, kind: 'unavailable', unit: 'ms' });
    expect(empty.frame.cpuAverageMs.kind).toBe('unavailable');
    expect(empty.frame.gpuMs.kind).toBe('unavailable');
    expect(empty.rendering.quality).toBe('high');
    expect(empty.gpuTiming).toMatchObject({
      requested: false,
      available: false,
      source: 'none',
      samples: 0,
      lastMs: null,
    });
    expect(empty.gpuTiming.reason).toContain('gpuTiming: true');

    const scene = nx.scenes.create({ name: 'Monitor scene' });
    scene.cameras.add({ name: 'Camera' });
    scene.lights.add({ type: 'directional', castShadow: true, shadowMapSize: 1024 });
    scene.lights.add({ type: 'point' });
    const material = nx.materials.create({ name: 'Monitor boxes', color: '#ff5500' });
    scene.objects.add({ name: 'Monitored box', geometry: { type: 'box' }, material });
    nx.textures.create({ type: 'checker', name: 'Small checker', width: 64, height: 64 });
    info.render.drawCalls = 7;
    info.render.triangles = 12;
    info.memory.geometries = 3;
    info.memory.textures = 4;
    info.memory.programs = 5;
    info.memory.renderTargets = 2;
    info.memory.total = 5000;
    nx.renderFrame(0.016);

    const monitor = nx.performance.monitor();
    expect(monitor.backend).toBe('webgl2');
    expect(monitor.frame.samples).toBe(1);
    expect(monitor.frame.averageMs).toMatchObject({ value: 16, kind: 'measured', unit: 'ms' });
    expect(monitor.frame.minMs).toMatchObject({ value: 16, kind: 'measured' });
    expect(monitor.frame.maxMs).toMatchObject({ value: 16, kind: 'measured' });
    expect(monitor.frame.p95Ms.kind).toBe('measured');
    expect(monitor.frame.fps.value).toBeCloseTo(62.5, 1);
    expect(monitor.frame.cpuLastMs.kind).toBe('measured');
    expect(monitor.frame.cpuLastMs.value).toBeGreaterThanOrEqual(0);
    expect(monitor.frame.cpuAverageMs.kind).toBe('measured');
    expect(monitor.frame.gpuMs.kind).toBe('unavailable');
    expect(monitor.frame.cpuLastMs.source).toContain('Nexus.renderFrame');
    expect(monitor.frame.cpuAverageMs.unit).toBe('ms');
    expect(monitor.scene).toMatchObject({
      sceneId: scene.id,
      sceneName: 'Monitor scene',
      objects: { value: 1, kind: 'measured' },
      visibleObjects: { value: 1, kind: 'measured' },
      shadowCastingObjects: { value: 1, kind: 'measured' },
      lights: { value: 2, kind: 'measured' },
      shadowLights: { value: 1, kind: 'measured' },
      lodGroups: { value: 0, kind: 'measured' },
      particles: { value: 0, kind: 'measured' },
      instances: { value: 0, kind: 'measured' },
    });
    expect(monitor.rendering).toMatchObject({
      drawCalls: { value: 7, kind: 'measured', unit: 'count' },
      triangles: { value: 12, kind: 'measured', unit: 'count' },
      geometries: { value: 3, kind: 'measured' },
      textures: { value: 4, kind: 'measured' },
      programs: { value: 5, kind: 'measured' },
      renderTargets: { value: 2, kind: 'measured' },
      quality: 'high',
      enabledEffects: [],
      fallbackEffects: [],
    });
    expect(monitor.memory.rendererBytes).toMatchObject({ value: 5000, kind: 'estimated', unit: 'bytes' });
    expect(monitor.memory.assetCacheBytes).toMatchObject({ value: 0, kind: 'measured', unit: 'bytes' });
    expect(monitor.memory.poolBytes).toMatchObject({ value: 0, kind: 'estimated', unit: 'bytes' });
    expect(monitor.memory.textureBytes).toMatchObject({ value: 21845, kind: 'estimated', unit: 'bytes' });
    expect(monitor.memory.geometryBytes).toMatchObject({ value: 840, kind: 'estimated', unit: 'bytes' });
    expect(monitor.memory.totalBytes).toMatchObject({ value: 5000, kind: 'estimated', unit: 'bytes' });
    expect(monitor.memory.rendererBytes.source).toContain('Three.js');
    expect(monitor.memory.textureBytes.source).toContain('width * height');
    await nx.dispose();
  });

  it('selects a scene, rejects foreign or disposed scenes, and rejects calls after disposal', async () => {
    const { nx } = makeNexus();
    const first = nx.scenes.create({ name: 'First scene' });
    first.cameras.add();
    const second = nx.scenes.create({ name: 'Second scene' });
    second.cameras.add();
    nx.scenes.setActive(first);

    expect(nx.performance.monitor().scene.sceneId).toBe(first.id);
    expect(nx.performance.monitor({ scene: second }).scene.sceneId).toBe(second.id);
    expect(nx.performance.monitor({ scene: second }).scene.sceneName).toBe('Second scene');

    const { nx: other } = makeNexus();
    const foreign = other.scenes.create({ name: 'Foreign scene' });
    expectNexusError(() => nx.performance.monitor({ scene: foreign }), 'UNKNOWN_SCENE');
    await other.dispose();

    second.dispose();
    expectNexusError(() => nx.performance.monitor({ scene: second }), 'SCENE_DISPOSED');
    expectNexusError(() => nx.performance.analyze({ scene: second }), 'SCENE_DISPOSED');

    await nx.dispose();
    expectNexusError(() => nx.performance.monitor(), 'DISPOSED');
    expectNexusError(() => nx.performance.analyze(), 'DISPOSED');
    await expect(nx.performance.sampleGpuTiming()).rejects.toMatchObject({ code: 'DISPOSED' });
  });

  it('resolves optional GPU timing when requested and reports unavailable reasons', async () => {
    let nextTimestamp: number | undefined = 2.3456;
    const { nx } = makeNexus({
      gpuTiming: true,
      timestamps: async () => nextTimestamp,
    });
    const scene = nx.scenes.create({ name: 'GPU timing scene' });
    scene.cameras.add();
    nx.renderFrame(0.016);

    const before = nx.performance.monitor();
    expect(before.gpuTiming).toMatchObject({
      requested: true,
      available: false,
      lastMs: null,
      samples: 0,
      source: 'none',
    });
    expect(before.gpuTiming.reason).toContain('No GPU timing sample yet');
    expect(before.frame.gpuMs.kind).toBe('unavailable');
    expect(before.frame.gpuMs.source).toContain('No GPU timing sample yet');

    const sampled = await nx.performance.sampleGpuTiming();
    expect(sampled).toMatchObject({
      requested: true,
      available: true,
      lastMs: 2.346,
      samples: 1,
      source: 'webgl2-timer-query',
    });
    expect(sampled.reason).toContain('EXT_disjoint_timer_query_webgl2');
    const afterSample = nx.performance.monitor();
    expect(afterSample.frame.gpuMs).toMatchObject({ value: 2.346, kind: 'measured', unit: 'ms' });

    nx.performance.resetStats();
    nextTimestamp = undefined;
    const failedSample = await nx.performance.sampleGpuTiming();
    expect(failedSample).toMatchObject({
      requested: true,
      available: false,
      lastMs: null,
      samples: 0,
      source: 'none',
    });
    expect(failedSample.reason).toContain('returned no value');
    nextTimestamp = 1.234;
    const recovered = await nx.performance.sampleGpuTiming();
    expect(recovered.available).toBe(true);
    expect(recovered.lastMs).toBe(1.234);
    expect(recovered.samples).toBe(1);
    await nx.dispose();

    const { nx: disabled } = makeNexus();
    const disabledSample = await disabled.performance.sampleGpuTiming();
    expect(disabledSample).toMatchObject({ requested: false, available: false, source: 'none' });
    expect(disabledSample.reason).toContain('GPU timing is disabled');
    await disabled.dispose();

    let resolveTimestamp: (value: number | undefined) => void = () => undefined;
    const { nx: pending } = makeNexus({
      gpuTiming: true,
      timestamps: () =>
        new Promise<number | undefined>((resolve) => {
          resolveTimestamp = resolve;
        }),
    });
    const sampling = pending.performance.sampleGpuTiming();
    await pending.dispose();
    resolveTimestamp(1);
    await expect(sampling).rejects.toMatchObject({ code: 'DISPOSED' });
  });

  it('analyzes a clean scene with counts for measured, estimated, and unavailable metrics', async () => {
    const { nx } = makeNexus();
    const scene = nx.scenes.create({ name: 'Analysis scene' });
    scene.cameras.add();
    scene.lights.add({ type: 'directional', castShadow: true });
    const material = nx.materials.create({ name: 'Analysis box', color: '#336699' });
    scene.objects.add({ geometry: { type: 'box' }, material });
    nx.renderFrame(0.016);

    const report = nx.performance.analyze();
    expect(report.backend).toBe('webgl2');
    expect(report.quality).toBe('high');
    expect(report.sceneId).toBe(scene.id);
    expect(report.thresholds.frameMs).toBeCloseTo(16.67, 2);
    expect(report.bottlenecks).toEqual([]);
    expect(report.suggestions).toEqual([]);
    expect(report.summary).toEqual({
      bottlenecks: 0,
      suggestions: 0,
      warnings: 0,
      critical: 0,
      highestSeverity: null,
      measuredMetrics: 23,
      estimatedMetrics: 5,
      unavailableMetrics: 1,
    });
    const again = nx.performance.analyze();
    expect(JSON.stringify(again)).toBe(JSON.stringify(report));
    await nx.dispose();

    const configured = makeNexus({ performance: { budget: { frameMs: 40 } } }).nx;
    expect(configured.performance.analyze().thresholds.frameMs).toBe(40);
    await configured.dispose();
  });

  it('detects high frame time with warning and critical severities and threshold overrides', async () => {
    const { nx } = makeNexus();
    const scene = nx.scenes.create({ name: 'Frame scene' });
    scene.cameras.add();
    nx.performance.configure({ budget: { frameMs: 16 } });

    nx.renderFrame(0.02);
    const warning = nx.performance.analyze();
    expect(warning.bottlenecks).toHaveLength(1);
    expect(warning.bottlenecks[0]).toMatchObject({
      code: 'frame-time-high',
      severity: 'warning',
      suggestionCodes: ['enable-adaptive-quality', 'enable-dynamic-resolution', 'measure-effect-cost'],
    });
    expect(warning.bottlenecks[0]?.evidence).toMatchObject({
      averageMs: 20,
      targetMs: 16,
      cpuAverageMs: expect.any(Number),
      gpuMs: null,
    });
    expect(warning.suggestions.map((entry) => entry.code)).toEqual([
      'enable-adaptive-quality',
      'enable-dynamic-resolution',
      'measure-effect-cost',
    ]);
    expect(warning.suggestions.every((entry) => entry.automatic === false)).toBe(true);
    expect(warning.summary.critical).toBe(0);
    expect(warning.summary.highestSeverity).toBe('warning');

    nx.performance.configure({
      adaptive: { enabled: true },
      dynamicResolution: { enabled: true },
    });
    const configured = nx.performance.analyze();
    expect(configured.bottlenecks[0]?.suggestionCodes).toEqual(['measure-effect-cost']);
    expect(configured.suggestions.map((entry) => entry.code)).toEqual(['measure-effect-cost']);
    nx.performance.configure({
      adaptive: { enabled: false },
      dynamicResolution: { enabled: false },
    });

    nx.performance.resetStats();
    nx.renderFrame(0.05);
    const critical = nx.performance.analyze();
    expect(critical.bottlenecks[0]).toMatchObject({ code: 'frame-time-high', severity: 'critical' });
    expect(critical.summary.highestSeverity).toBe('critical');

    expect(nx.performance.analyze({ thresholds: { frameMs: 100 } }).bottlenecks).toEqual([]);
    expect(nx.performance.analyze({ thresholds: { frameMs: 0 } }).bottlenecks).toEqual([]);
    nx.performance.resetStats();
    expect(nx.performance.analyze().bottlenecks).toEqual([]);
    await nx.dispose();
  });

  it('detects excessive draw calls and triangles at warning and critical levels', async () => {
    const { nx, info } = makeNexus();
    const scene = nx.scenes.create({ name: 'Rendering limits' });
    scene.cameras.add();

    info.render.drawCalls = 201;
    info.render.triangles = 10;
    nx.renderFrame(0.001);
    const drawWarning = nx.performance.analyze();
    expect(drawWarning.bottlenecks.map((entry) => entry.code)).toEqual(['excessive-draw-calls']);
    expect(drawWarning.bottlenecks[0]).toMatchObject({
      severity: 'warning',
      suggestionCodes: ['use-instancing', 'use-batching'],
    });
    expect(drawWarning.bottlenecks[0]?.evidence).toMatchObject({ drawCalls: 201, limit: 200 });
    expect(nx.performance.analyze({ thresholds: { drawCalls: 300 } }).bottlenecks).toEqual([]);
    expect(nx.performance.analyze({ thresholds: { drawCalls: 0 } }).bottlenecks).toEqual([]);

    info.render.drawCalls = 401;
    nx.renderFrame(0.001);
    expect(nx.performance.analyze().bottlenecks[0]).toMatchObject({
      code: 'excessive-draw-calls',
      severity: 'critical',
    });

    info.render.drawCalls = 0;
    info.render.triangles = 1_000_001;
    nx.renderFrame(0.001);
    const triangleWarning = nx.performance.analyze();
    expect(triangleWarning.bottlenecks.map((entry) => entry.code)).toEqual(['excessive-triangles']);
    expect(triangleWarning.bottlenecks[0]).toMatchObject({
      severity: 'warning',
      suggestionCodes: ['enable-lod', 'reduce-geometry-detail'],
    });
    expect(triangleWarning.bottlenecks[0]?.evidence).toMatchObject({
      triangles: 1_000_001,
      limit: 1_000_000,
    });
    expect(nx.performance.analyze({ thresholds: { triangles: 0 } }).bottlenecks).toEqual([]);

    info.render.triangles = 2_500_000;
    nx.renderFrame(0.001);
    expect(nx.performance.analyze().bottlenecks[0]).toMatchObject({
      code: 'excessive-triangles',
      severity: 'critical',
    });
    await nx.dispose();
  });

  it('detects unbatched repeated objects and ignores hidden objects', async () => {
    const { nx } = makeNexus();
    const scene = nx.scenes.create({ name: 'Repeated objects' });
    scene.cameras.add();
    const material = nx.materials.create({ name: 'Shared boxes', color: '#ffaa66' });
    for (let index = 0; index < 12; index += 1) {
      scene.objects.add({
        name: `Box ${String(index)}`,
        geometry: { type: 'box', width: 0.8, height: 0.8, depth: 0.8 },
        material,
        position: [index, 0, 0],
      });
    }
    nx.renderFrame(0.001);
    const report = nx.performance.analyze();
    const finding = report.bottlenecks.find((entry) => entry.code === 'unbatched-repeated-objects');
    expect(finding).toMatchObject({
      severity: 'warning',
      suggestionCodes: ['use-instancing', 'use-batching'],
    });
    expect(finding?.evidence).toMatchObject({
      groups: 1,
      largestGroup: 12,
      totalRepeatedObjects: 12,
      limit: 12,
      geometryType: 'box',
      materialName: 'Shared boxes',
    });
    expect((finding?.evidence.objectIds as readonly string[]).length).toBe(12);
    expect(report.suggestions.map((entry) => entry.code)).toEqual(['use-instancing', 'use-batching']);
    expect(nx.performance.analyze({ thresholds: { unbatchedObjects: 13 } }).bottlenecks).toEqual([]);
    expect(nx.performance.analyze({ thresholds: { unbatchedObjects: 0 } }).bottlenecks).toEqual([]);
    await nx.dispose();

    const hidden = makeNexus().nx;
    const hiddenScene = hidden.scenes.create({ name: 'Hidden repeated' });
    hiddenScene.cameras.add();
    const hiddenMaterial = hidden.materials.create({ name: 'Hidden boxes', color: '#ffaa66' });
    for (let index = 0; index < 12; index += 1) {
      hiddenScene.objects.add({
        geometry: { type: 'box' },
        material: hiddenMaterial,
        visible: index !== 0,
      });
    }
    hidden.renderFrame(0.001);
    expect(
      hidden.performance.analyze().bottlenecks.some((entry) => entry.code === 'unbatched-repeated-objects'),
    ).toBe(false);
    await hidden.dispose();
  });

  it('detects disabled LOD groups', async () => {
    const { nx } = makeNexus();
    const scene = nx.scenes.create({ name: 'LOD scene' });
    scene.cameras.add();
    const near = scene.objects.add({
      name: 'Near level',
      geometry: { type: 'sphere', widthSegments: 16, heightSegments: 8 },
      material: { name: 'Near material', color: '#228833' },
    });
    const far = scene.objects.add({
      name: 'Far level',
      geometry: { type: 'box' },
      material: { name: 'Far material', color: '#228833' },
    });
    scene.lods.add({
      name: 'Disabled LOD',
      enabled: false,
      levels: [
        { distance: 10, object: near },
        { distance: 30, object: far },
      ],
    });
    nx.renderFrame(0.001);
    const report = nx.performance.analyze();
    const finding = report.bottlenecks.find((entry) => entry.code === 'disabled-lod-groups');
    expect(finding).toMatchObject({
      severity: 'warning',
      suggestionCodes: ['enable-lod'],
    });
    expect(finding?.evidence).toMatchObject({
      disabledGroups: 1,
      totalGroups: 1,
      groupNames: ['Disabled LOD'],
    });
    expect(report.suggestions.map((entry) => entry.code)).toContain('enable-lod');
    expect(
      nx.performance
        .analyze()
        .bottlenecks.some((entry) => entry.code === 'unbatched-repeated-objects'),
    ).toBe(false);
    await nx.dispose();
  });

  it('detects excessive shadow rendering and skips it when shadows are disabled', async () => {
    const { nx } = makeNexus();
    const scene = nx.scenes.create({ name: 'Shadow scene' });
    scene.cameras.add();
    for (const x of [6, -6, 0]) {
      scene.lights.add({
        type: 'directional',
        position: [x, 10, 6],
        castShadow: true,
        shadowMapSize: 2048,
      });
    }
    scene.lights.add({ type: 'hemisphere' });
    nx.renderFrame(0.001);
    const report = nx.performance.analyze();
    const finding = report.bottlenecks.find((entry) => entry.code === 'excessive-shadow-rendering');
    expect(finding).toMatchObject({
      severity: 'warning',
      suggestionCodes: ['reduce-shadow-casters', 'reduce-shadow-map-size'],
    });
    expect(finding?.evidence).toMatchObject({
      shadowLights: 3,
      shadowLightLimit: 2,
      shadowMapPixels: 12_582_912,
      shadowMapPixelLimit: 4_194_304,
      shadowCastingObjects: 0,
    });
    expect(report.suggestions.map((entry) => entry.code)).toEqual([
      'reduce-shadow-casters',
      'reduce-shadow-map-size',
    ]);
    expect(
      nx.performance
        .analyze({ thresholds: { shadowLights: 3, shadowMapPixels: 20_000_000 } })
        .bottlenecks.some((entry) => entry.code === 'excessive-shadow-rendering'),
    ).toBe(false);
    expect(
      nx.performance
        .analyze({ thresholds: { shadowLights: 0 } })
        .bottlenecks.some((entry) => entry.code === 'excessive-shadow-rendering'),
    ).toBe(true);
    expect(
      nx.performance
        .analyze({ thresholds: { shadowMapPixels: 0 } })
        .bottlenecks.some((entry) => entry.code === 'excessive-shadow-rendering'),
    ).toBe(true);
    await nx.dispose();

    const { nx: noShadows } = makeNexus({ shadows: false });
    const shadowlessScene = noShadows.scenes.create({ name: 'No shadows' });
    shadowlessScene.cameras.add();
    for (const x of [6, -6, 0]) {
      shadowlessScene.lights.add({
        type: 'directional',
        position: [x, 10, 6],
        castShadow: true,
        shadowMapSize: 2048,
      });
    }
    noShadows.renderFrame(0.001);
    expect(
      noShadows.performance
        .analyze()
        .bottlenecks.some((entry) => entry.code === 'excessive-shadow-rendering'),
    ).toBe(false);
    await noShadows.dispose();
  });

  it('detects expensive shader configuration without applying optimizations', async () => {
    const { nx } = makeNexus();
    const scene = nx.scenes.create({ name: 'Effects scene' });
    scene.cameras.add();
    nx.renderFrame(0.001);
    nx.pipeline.configure({ quality: 'high', bloom: true, ao: true, fog: true, colorGrading: true });
    const before = nx.pipeline.snapshot();

    const report = nx.performance.analyze();
    const finding = report.bottlenecks.find((entry) => entry.code === 'expensive-shader-configuration');
    expect(finding).toMatchObject({
      severity: 'warning',
      suggestionCodes: [
        'measure-effect-cost',
        'use-effect-fallback',
        'reduce-quality',
        'reduce-post-effects',
      ],
    });
    expect(finding?.evidence).toMatchObject({
      quality: 'high',
      effectCount: 4,
      limit: 4,
      enabledEffects: before.effects,
      fallbackEffects: [],
      allFallbacksActive: false,
      renderScale: before.renderScale,
    });
    expect(report.suggestions.map((entry) => entry.code)).toEqual([
      'measure-effect-cost',
      'use-effect-fallback',
      'reduce-quality',
      'reduce-post-effects',
    ]);
    expect(report.suggestions.every((entry) => entry.automatic === false)).toBe(true);
    expect(nx.pipeline.snapshot()).toEqual(before);
    expect(nx.performance.snapshot().adaptive.enabled).toBe(false);
    expect(nx.performance.analyze({ thresholds: { effects: 5 } }).bottlenecks).toEqual([]);
    expect(nx.performance.analyze({ thresholds: { effects: 0 } }).bottlenecks).toEqual([]);

    nx.pipeline.configure({ quality: 'low' });
    const low = nx.performance.analyze();
    const lowFinding = low.bottlenecks.find((entry) => entry.code === 'expensive-shader-configuration');
    expect(lowFinding).toMatchObject({
      severity: 'warning',
      evidence: { quality: 'low', effectCount: 4 },
      suggestionCodes: ['measure-effect-cost', 'use-effect-fallback', 'reduce-post-effects'],
    });
    expect(lowFinding?.summary).toContain('Low quality with 4 enabled effects');

    nx.pipeline.configure({
      quality: 'high',
      bloom: { enabled: true, fallback: true },
      ao: { enabled: true, fallback: true },
      fog: { enabled: true, fallback: true },
      colorGrading: { enabled: true, fallback: true },
    });
    const fallbackReport = nx.performance.analyze();
    const fallbackFinding = fallbackReport.bottlenecks.find(
      (entry) => entry.code === 'expensive-shader-configuration',
    );
    expect(fallbackFinding?.evidence).toMatchObject({ allFallbacksActive: true });
    expect(fallbackFinding?.suggestionCodes).toEqual([
      'measure-effect-cost',
      'reduce-quality',
      'reduce-post-effects',
    ]);
    await nx.dispose();
  });

  it('detects unnecessary object rendering when world culling is disabled', async () => {
    const { nx } = makeNexus();
    const scene = nx.scenes.create({ name: 'World scene' });
    scene.cameras.add();
    const world = nx.worlds.create(scene, {
      name: 'Measured world',
      tier: 'low',
      culling: { frustum: false, occlusion: false },
    });
    nx.renderFrame(0.001);
    const report = nx.performance.analyze();
    const finding = report.bottlenecks.find((entry) => entry.code === 'unnecessary-object-rendering');
    expect(finding).toMatchObject({
      severity: 'warning',
      suggestionCodes: ['enable-culling'],
    });
    expect(finding?.evidence).toMatchObject({
      worlds: 1,
      worldNames: ['Measured world'],
      frustumCullingDisabled: 1,
      occlusionCullingDisabled: 1,
    });
    expect(report.suggestions.map((entry) => entry.code)).toEqual(['enable-culling']);
    expect(report.suggestions[0]?.automatic).toBe(false);

    world.sectors.setCulling({ frustum: true, occlusion: true });
    nx.renderFrame(0.001);
    expect(
      nx.performance
        .analyze()
        .bottlenecks.some((entry) => entry.code === 'unnecessary-object-rendering'),
    ).toBe(false);
    await nx.dispose();
  });

  it('detects large textures and excludes disposed textures', async () => {
    const { nx } = makeNexus();
    const scene = nx.scenes.create({ name: 'Texture scene' });
    scene.cameras.add();
    const texture = nx.textures.create({ type: 'checker', name: 'Big checker', width: 64, height: 64 });
    nx.renderFrame(0.001);

    const monitor = nx.performance.monitor();
    expect(monitor.memory.textureBytes).toMatchObject({ value: 21845, kind: 'estimated' });
    const report = nx.performance.analyze({ thresholds: { largeTextureSize: 64 } });
    const finding = report.bottlenecks.find((entry) => entry.code === 'large-textures');
    expect(finding).toMatchObject({
      severity: 'warning',
      suggestionCodes: ['reduce-texture-size'],
    });
    expect(finding?.evidence).toMatchObject({
      count: 1,
      limit: 64,
      largestPixels: 4096,
      textureNames: ['Big checker 64x64'],
    });
    expect(report.suggestions.map((entry) => entry.code)).toEqual(['reduce-texture-size']);
    expect(
      nx.performance
        .analyze({ thresholds: { largeTextureSize: 65 } })
        .bottlenecks.some((entry) => entry.code === 'large-textures'),
    ).toBe(false);

    texture.dispose();
    nx.renderFrame(0.001);
    expect(nx.performance.monitor().memory.textureBytes.value).toBe(0);
    expect(
      nx.performance
        .analyze({ thresholds: { largeTextureSize: 64 } })
        .bottlenecks.some((entry) => entry.code === 'large-textures'),
    ).toBe(false);
    await nx.dispose();
  });

  it('detects excessive memory allocation with pool estimates and severity scaling', async () => {
    const { nx, info } = makeNexus();
    const scene = nx.scenes.create({ name: 'Memory scene' });
    scene.cameras.add();
    nx.performance.pools.create({
      name: 'test-pool',
      create: () => ({ value: 0 }),
      initialSize: 2,
      itemBytes: 100,
    });
    info.memory.total = 300_000_000;
    nx.renderFrame(0.001);

    const monitor = nx.performance.monitor();
    expect(monitor.memory.poolBytes).toMatchObject({ value: 200, kind: 'estimated' });
    expect(monitor.memory.totalBytes).toMatchObject({ value: 300_000_200, kind: 'estimated' });
    const report = nx.performance.analyze();
    const finding = report.bottlenecks.find((entry) => entry.code === 'excessive-resource-allocation');
    expect(finding).toMatchObject({
      severity: 'warning',
      suggestionCodes: ['trim-resource-caches', 'release-unused-resources'],
    });
    expect(finding?.evidence).toMatchObject({
      totalBytes: 300_000_200,
      limitBytes: 268_435_456,
      rendererBytes: 300_000_000,
      poolBytes: 200,
    });
    expect(report.suggestions.map((entry) => entry.code)).toEqual([
      'trim-resource-caches',
      'release-unused-resources',
    ]);
    expect(
      nx.performance
        .analyze({ thresholds: { memoryBytes: 400_000_000 } })
        .bottlenecks.some((entry) => entry.code === 'excessive-resource-allocation'),
    ).toBe(false);
    expect(
      nx.performance
        .analyze({ thresholds: { memoryBytes: 0 } })
        .bottlenecks.some((entry) => entry.code === 'excessive-resource-allocation'),
    ).toBe(false);

    info.memory.total = 600_000_000;
    nx.renderFrame(0.001);
    const critical = nx.performance.analyze();
    expect(
      critical.bottlenecks.find((entry) => entry.code === 'excessive-resource-allocation'),
    ).toMatchObject({ severity: 'critical' });
    await nx.dispose();
  });

  it('detects single-use materials and accepts shared materials without that finding', async () => {
    const { nx } = makeNexus();
    const scene = nx.scenes.create({ name: 'Material scene' });
    scene.cameras.add();
    for (let index = 0; index < 8; index += 1) {
      const material = nx.materials.create({
        name: `Unique material ${String(index)}`,
        color: '#336699',
      });
      scene.objects.add({
        name: `Unique object ${String(index)}`,
        geometry: { type: 'box' },
        material,
        position: [index, 0, 0],
      });
    }
    nx.renderFrame(0.001);
    const report = nx.performance.analyze();
    const finding = report.bottlenecks.find((entry) => entry.code === 'unnecessary-material-changes');
    expect(finding).toMatchObject({
      severity: 'warning',
      suggestionCodes: ['reuse-materials'],
    });
    expect(finding?.evidence).toMatchObject({
      singleUseMaterials: 8,
      uniqueVisibleMaterials: 8,
      limit: 8,
    });
    expect((finding?.evidence.materialNames as readonly string[])[0]).toBe('Unique material 0');
    expect(report.suggestions.map((entry) => entry.code)).toEqual(['reuse-materials']);
    expect(
      nx.performance
        .analyze({ thresholds: { singleUseMaterials: 9 } })
        .bottlenecks.some((entry) => entry.code === 'unnecessary-material-changes'),
    ).toBe(false);
    expect(
      nx.performance
        .analyze({ thresholds: { singleUseMaterials: 0 } })
        .bottlenecks.some((entry) => entry.code === 'unnecessary-material-changes'),
    ).toBe(false);
    await nx.dispose();

    const { nx: shared } = makeNexus();
    const sharedScene = shared.scenes.create({ name: 'Shared material scene' });
    sharedScene.cameras.add();
    const sharedMaterial = shared.materials.create({ name: 'Shared material', color: '#336699' });
    for (let index = 0; index < 4; index += 1) {
      sharedScene.objects.add({
        geometry: { type: 'box' },
        material: sharedMaterial,
        position: [index, 0, 0],
      });
    }
    shared.renderFrame(0.001);
    expect(
      shared.performance
        .analyze()
        .bottlenecks.some((entry) => entry.code === 'unnecessary-material-changes'),
    ).toBe(false);
    await shared.dispose();
  });
});
