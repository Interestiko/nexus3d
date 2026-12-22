import { describe, expect, it, vi } from 'vitest';
import { createNexusInstance } from '../../src/Nexus.js';
import type { ResolvedNexusOptions } from '../../src/core/types.js';
import { resolvePerformanceOptions } from '../../src/performance/validation.js';
import { resolvePipelineOptions } from '../../src/pipeline/validation.js';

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

function makeRenderer(backendInfo?: unknown): Record<string, unknown> {
  return {
    setAnimationLoop: vi.fn(async () => undefined),
    dispose: vi.fn(async () => undefined),
    compileAsync: vi.fn(async () => undefined),
    toneMapping: 0,
    toneMappingExposure: 1,
    render: vi.fn(() => undefined),
    ...(backendInfo !== undefined ? { backend: backendInfo } : {}),
    info: {
      reset: vi.fn(),
      render: { drawCalls: 0, triangles: 0 },
      memory: { geometries: 0, textures: 0, programs: 0, renderTargets: 0, total: 0 },
    },
  };
}

describe('nx.capabilities', () => {
  it('reports WebGL2 capabilities, live pipeline state, particles, and WebGL2 device limits', async () => {
    const gl = {
      getParameter: (parameter: number): number => {
        if (parameter === 0x0d33) return 8192;
        if (parameter === 0x8d57) return 8;
        throw new Error('unavailable parameter');
      },
    };
    const canvas = {} as HTMLCanvasElement;
    const nx = createNexusInstance(
      makeRenderer({ isWebGLBackend: true, gl }) as never,
      makeOptions(canvas),
      canvas,
      'webgl2',
      null,
      { width: 800, height: 600 },
    );

    const snapshot = nx.capabilities.snapshot();
    expect(snapshot.backend).toBe('webgl2');
    expect(snapshot.fallbackReason).toBeNull();
    expect(snapshot.backends.webgl2.status).toBe('supported');
    expect(snapshot.backends.webgpu.status).toBe('unsupported');
    expect(snapshot.materials.models).toEqual(['standard', 'physical', 'subsurface']);
    expect(snapshot.materials.presets).toEqual([
      'standard',
      'matte',
      'metal',
      'plastic',
      'glass',
      'emissive',
      'subsurface',
      'rusty-metal',
      'wet-concrete',
      'weathered-wood',
      'polished-glass',
      'rough-stone',
      'painted-plastic',
      'brushed-steel',
    ]);
    expect(snapshot.materials.features).toContain('physical-transmission');
    expect(snapshot.materials.customMaterials.status).toBe('conditional');
    expect(snapshot.materials.customMaterials.detail).toContain('MeshStandardMaterial');
    expect(snapshot.materials.compile.status).toBe('supported');
    expect(snapshot.textures.proceduralTypes).toEqual(['checker', 'gradient', 'noise', 'normal']);
    expect(snapshot.textures.wrapModes).toEqual(['repeat', 'clamp']);
    expect(snapshot.textures.maxProceduralSize).toBe(1024);
    expect(snapshot.textures.formats.status).toBe('conditional');
    expect(snapshot.textures.formats.detail).toContain('RGBA8');
    expect(snapshot.textures.formats.detail).toContain('PNG');
    expect(snapshot.restrictions.some((entry) => entry.detail.includes('WebGL2 is active'))).toBe(
      true,
    );
    expect(snapshot.lighting.lightTypes).toEqual([
      'ambient',
      'hemisphere',
      'directional',
      'point',
      'spot',
    ]);
    expect(snapshot.lighting.environmentPresets).toEqual(['studio', 'neutral', 'sunset', 'night']);
    expect(snapshot.lighting.shadows).toMatchObject({ status: 'supported' });
    expect(snapshot.lighting.shadowCasters).toEqual(['directional', 'point', 'spot']);
    expect(snapshot.lighting.shadowMapSize).toEqual({ min: 64, max: 4096 });
    expect(snapshot.lighting.shadowsEnabled).toBe(true);
    expect(snapshot.shaders.nodeMaterials.status).toBe('supported');
    expect(snapshot.shaders.customMaterialTypes).toContain('MeshPhysicalMaterial');
    expect(snapshot.shaders.compileReports.status).toBe('supported');
    expect(snapshot.shaders.compileCache.status).toBe('supported');
    expect(snapshot.postProcessing.qualityPresets).toEqual(['low', 'medium', 'high', 'ultra', 'cinematic']);
    expect(snapshot.postProcessing.effects.map((effect) => effect.name)).toEqual([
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
    ]);
    expect(snapshot.postProcessing.effects.every((effect) => !effect.enabled)).toBe(true);
    expect(snapshot.postProcessing.effects.find((effect) => effect.name === 'gi')?.detail).toContain(
      'rg11b10ufloat-renderable',
    );
    expect(snapshot.physics.status).toBe('conditional');
    expect(snapshot.deviceLimits).toEqual({
      source: 'webgl2',
      limits: { MAX_TEXTURE_SIZE: 8192, MAX_SAMPLES: 8 },
      features: [],
    });
    expect(snapshot.restrictions.length).toBeGreaterThanOrEqual(2);

    nx.pipeline.configure({
      quality: 'low',
      ao: { enabled: true, fallback: true },
      bloom: { enabled: true, fallback: true },
      gi: { enabled: true, fallback: true },
      antiAliasing: { enabled: true, fallback: false },
    });
    const scene = nx.scenes.create();
    const particles = scene.particles.add({ fallback: true });
    expect(particles.fallbackActive).toBe(true);
    const live = nx.capabilities.snapshot();
    const byName = new Map(live.postProcessing.effects.map((effect) => [effect.name, effect]));
    expect(byName.get('ao')).toMatchObject({
      enabled: true,
      fallbackActive: true,
      status: 'conditional',
    });
    expect(byName.get('bloom')).toMatchObject({
      enabled: true,
      fallbackActive: true,
      status: 'conditional',
    });
    expect(byName.get('gi')).toMatchObject({
      enabled: true,
      fallbackActive: true,
      status: 'conditional',
    });
    expect(byName.get('antiAliasing')).toMatchObject({
      enabled: true,
      fallbackActive: false,
      status: 'supported',
    });
    expect(byName.get('ssr')).toMatchObject({ enabled: false, fallbackActive: false });
    expect(byName.get('particles')).toMatchObject({
      enabled: true,
      fallbackActive: true,
      status: 'supported',
    });

    await nx.dispose();
    expect(nx.capabilities.snapshot().backend).toBe('webgl2');
  });

  it('reports WebGPU limits, features, fallback reason, and disabled shadows', async () => {
    const canvas = {} as HTMLCanvasElement;
    const gpuRenderer = makeRenderer({
      isWebGPUBackend: true,
      device: {
        limits: { maxTextureDimension2D: 16384, maxBindGroups: 4, unknownLimit: 99 },
        features: new Set(['timestamp-query', 'shader-f16', 7]),
      },
    });
    const nx = createNexusInstance(
      gpuRenderer as never,
      makeOptions(canvas, { shadows: false }),
      canvas,
      'webgpu',
      null,
      { width: 800, height: 600 },
    );
    const snapshot = nx.capabilities.snapshot();
    expect(snapshot.backends.webgpu.status).toBe('supported');
    expect(snapshot.deviceLimits).toEqual({
      source: 'webgpu',
      limits: { maxTextureDimension2D: 16384, maxBindGroups: 4 },
      features: ['shader-f16', 'timestamp-query'],
    });
    expect(snapshot.lighting.shadowsEnabled).toBe(false);
    expect(snapshot.lighting.shadows.status).toBe('conditional');
    expect(
      snapshot.restrictions.some((entry) => entry.detail.includes('rg11b10ufloat-renderable')),
    ).toBe(true);
    expect(nx.diagnostics.history()).toEqual([]);
    await nx.dispose();

    const fallbackCanvas = {} as HTMLCanvasElement;
    const fallback = createNexusInstance(
      makeRenderer({ isWebGPUBackend: true }) as never,
      makeOptions(fallbackCanvas),
      fallbackCanvas,
      'webgl2',
      'WebGPU is not available in this environment.',
      { width: 800, height: 600 },
    );
    const fallbackSnapshot = fallback.capabilities.snapshot();
    expect(fallbackSnapshot.backend).toBe('webgl2');
    expect(fallbackSnapshot.fallbackReason).toBe('WebGPU is not available in this environment.');
    expect(fallbackSnapshot.backends.webgpu).toEqual({
      status: 'unsupported',
      detail: 'WebGPU is not available in this environment.',
    });
    expect(fallbackSnapshot.backends.webgl2.status).toBe('supported');
    expect(fallbackSnapshot.deviceLimits).toEqual({ source: 'unavailable', limits: {}, features: [] });
    expect(fallback.diagnostics.history()).toHaveLength(1);
    expect(fallback.diagnostics.history()[0]).toMatchObject({
      code: 'BACKEND_FALLBACK',
      id: 'NEXUS3D-W001',
      severity: 'warning',
    });
    await fallback.dispose();
  });
});
