import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { LineBasicMaterial, MeshStandardMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createNexusInstance } from '../../src/Nexus.js';
import {
  Diagnostics,
  createBackendFallbackDiagnostic,
  createMaterialUnsupportedDiagnostic,
} from '../../src/core/diagnostics.js';
import { NexusError } from '../../src/core/errors.js';
import type { NexusErrorCode } from '../../src/core/errors.js';
import type { ResolvedNexusOptions } from '../../src/core/types.js';
import { diagnoseError } from '../../src/core/diagnostics.js';
import { resolvePerformanceOptions } from '../../src/performance/validation.js';
import { resolvePipelineOptions } from '../../src/pipeline/validation.js';

const ERROR_CODES: readonly NexusErrorCode[] = [
  'INVALID_OPTION',
  'CANVAS_NOT_FOUND',
  'INVALID_CANVAS',
  'INIT_FAILED',
  'RENDER_FAILED',
  'DISPOSED',
  'SCENE_DISPOSED',
  'UNKNOWN_SCENE',
  'UNKNOWN_CAMERA',
  'NO_ACTIVE_CAMERA',
  'RESOURCE_DISPOSE_FAILED',
  'TEXTURE_LOAD_FAILED',
  'UNKNOWN_TEXTURE',
  'UNKNOWN_MATERIAL',
  'MATERIAL_COMPILE_FAILED',
  'ASSET_LOAD_FAILED',
  'ASSET_INVALID_FORMAT',
  'ASSET_UNSUPPORTED',
  'ASSET_ABORTED',
];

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

function makeRenderer(render?: () => void): {
  renderer: Record<string, unknown>;
  getLoop: () => ((time: number) => void) | null;
} {
  let loop: ((time: number) => void) | null = null;
  const renderer = {
    setAnimationLoop: vi.fn(async (callback: ((time: number) => void) | null) => {
      loop = callback;
    }),
    dispose: vi.fn(async () => undefined),
    compileAsync: vi.fn(async () => undefined),
    toneMapping: 0,
    toneMappingExposure: 1,
    render: vi.fn(render ?? (() => undefined)),
    info: {
      reset: vi.fn(),
      render: { drawCalls: 0, triangles: 0 },
      memory: { geometries: 0, textures: 0, programs: 0, renderTargets: 0, total: 0 },
    },
  };
  return { renderer, getLoop: () => loop };
}

describe('diagnoseError', () => {
  it('maps a NexusError to a complete structured diagnostic with context', () => {
    const error = new NexusError('INVALID_OPTION', 'options.pixelRatio is out of range.', {
      path: 'options.pixelRatio',
      hint: 'Use a number from 0.25 to 4.',
      cause: new Error('inner reason'),
    });
    const diagnostic = diagnoseError(error, { backend: 'webgl2', frame: 7 });

    expect(diagnostic).toMatchObject({
      id: 'NEXUS3D-1001',
      code: 'INVALID_OPTION',
      category: 'validation',
      severity: 'error',
      subsystem: 'engine',
      summary: 'An option or argument is invalid.',
      message: 'options.pixelRatio is out of range.',
      path: 'options.pixelRatio',
      hint: 'Use a number from 0.25 to 4.',
      backend: 'webgl2',
      cause: 'inner reason',
      frame: 7,
    });
    expect(diagnostic.explanation.length).toBeGreaterThan(30);
    expect(diagnostic.api).toContain('createNexus');
    expect(diagnostic.causes.length).toBeGreaterThanOrEqual(2);
    expect(diagnostic.solutions.length).toBeGreaterThanOrEqual(2);
  });

  it('covers every NexusErrorCode with a unique diagnostic id and non-empty catalog', () => {
    expect(ERROR_CODES).toHaveLength(19);
    const ids = new Set<string>();
    const categories = new Set([
      'validation',
      'configuration',
      'lifecycle',
      'ownership',
      'backend',
      'resource',
      'shader',
      'asset',
      'runtime',
    ]);
    const subsystems = new Set([
      'engine',
      'renderer',
      'scene',
      'materials',
      'textures',
      'assets',
      'animations',
      'worlds',
      'pipeline',
      'performance',
      'physics',
    ]);
    for (const code of ERROR_CODES) {
      const diagnostic = diagnoseError(new NexusError(code, `failure ${code}`));
      expect(diagnostic.code, code).toBe(code);
      expect(diagnostic.id, code).toMatch(/^NEXUS3D-10\d\d$/);
      expect(diagnostic.id, code).not.toBe('NEXUS3D-9000');
      expect(ids.has(diagnostic.id), code).toBe(false);
      ids.add(diagnostic.id);
      expect(diagnostic.severity, code).toBe('error');
      expect(categories.has(diagnostic.category), code).toBe(true);
      expect(subsystems.has(diagnostic.subsystem), code).toBe(true);
      expect(diagnostic.summary.length, code).toBeGreaterThan(7);
      expect(diagnostic.explanation.length, code).toBeGreaterThan(30);
      expect(diagnostic.message, code).toBe(`failure ${code}`);
      expect(diagnostic.api.length, code).toBeGreaterThan(0);
      expect(diagnostic.causes.length, code).toBeGreaterThanOrEqual(1);
      expect(diagnostic.solutions.length, code).toBeGreaterThanOrEqual(1);
    }
    expect(ids.size).toBe(19);
  });

  it('converts unknown thrown values to UNKNOWN_ERROR without throwing', () => {
    const withCause = new Error('boom', { cause: new Error('root cause') });
    const diagnostic = diagnoseError(withCause, { path: 'app.update', backend: 'webgpu', frame: 2 });
    expect(diagnostic).toMatchObject({
      id: 'NEXUS3D-9000',
      code: 'UNKNOWN_ERROR',
      category: 'runtime',
      severity: 'error',
      subsystem: 'engine',
      summary: 'An unknown error occurred.',
      message: 'boom',
      path: 'app.update',
      backend: 'webgpu',
      cause: 'root cause',
      frame: 2,
    });
    expect(diagnoseError('oops').message).toBe('oops');
    expect(diagnoseError(null).message).toBe('null');
    expect(diagnoseError({ code: 42 }).message).toBe('[object Object]');
  });
});

describe('nx.diagnostics', () => {
  it('records the WebGL2 fallback warning, supports explain/snapshot/clear, and stays readable after disposal', async () => {
    const fake = makeRenderer();
    const canvas = {} as HTMLCanvasElement;
    const nx = createNexusInstance(
      fake.renderer as never,
      makeOptions(canvas),
      canvas,
      'webgl2',
      'WebGPU is not available in this environment.',
      { width: 800, height: 600 },
    );

    expect(nx.diagnostics.history()).toHaveLength(1);
    expect(nx.diagnostics.snapshot()).toMatchObject({
      backend: 'webgl2',
      capacity: 100,
      counts: { error: 0, warning: 1, info: 0, total: 1 },
    });
    expect(nx.diagnostics.history()[0]).toMatchObject({
      id: 'NEXUS3D-W001',
      code: 'BACKEND_FALLBACK',
      category: 'backend',
      severity: 'warning',
      subsystem: 'renderer',
      backend: 'webgl2',
      frame: 0,
      message: 'WebGPU fell back to WebGL2: WebGPU is not available in this environment.',
    });

    const explained = nx.diagnostics.explain(new NexusError('NO_ACTIVE_CAMERA', 'No camera.'), {
      path: 'renderFrame',
    });
    expect(explained).toMatchObject({
      id: 'NEXUS3D-1010',
      code: 'NO_ACTIVE_CAMERA',
      backend: 'webgl2',
      path: 'renderFrame',
      frame: 0,
    });
    expect(nx.diagnostics.history()).toHaveLength(1);

    expect(nx.diagnostics.clear()).toBe(nx.diagnostics);
    expect(nx.diagnostics.snapshot().counts).toEqual({ error: 0, warning: 0, info: 0, total: 0 });

    await nx.dispose();
    expect(nx.diagnostics.history()).toEqual([]);
    expect(nx.diagnostics.snapshot().backend).toBe('webgl2');
    expect(() => nx.diagnostics.explain(new Error('late'))).not.toThrow();
  });

  it('records errors thrown by renderFrame', async () => {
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
    nx.scenes.create({ name: 'Empty' });
    expect(() => nx.renderFrame(0)).toThrowError(
      expect.objectContaining({ code: 'NO_ACTIVE_CAMERA' }),
    );
    expect(nx.diagnostics.history()).toHaveLength(1);
    expect(nx.diagnostics.history()[0]).toMatchObject({
      id: 'NEXUS3D-1010',
      code: 'NO_ACTIVE_CAMERA',
      backend: 'webgl2',
      frame: 0,
    });
    await nx.dispose();
  });

  it('records failed material compile calls with cause', async () => {
    const fake = makeRenderer();
    fake.renderer.compileAsync = vi.fn(async () => {
      throw new Error('shader compile exploded');
    });
    const canvas = {} as HTMLCanvasElement;
    const nx = createNexusInstance(
      fake.renderer as never,
      makeOptions(canvas),
      canvas,
      'webgl2',
      null,
      { width: 800, height: 600 },
    );
    const material = nx.materials.createCustom(new MeshStandardMaterial(), { name: 'Broken' });
    await expect(nx.materials.compile(material)).rejects.toMatchObject({
      code: 'MATERIAL_COMPILE_FAILED',
    });
    const history = nx.diagnostics.history();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      id: 'NEXUS3D-1015',
      code: 'MATERIAL_COMPILE_FAILED',
      category: 'shader',
      severity: 'error',
      subsystem: 'materials',
      backend: 'webgl2',
      path: 'material',
      cause: 'shader compile exploded',
    });
    expect(history[0]?.message).toContain('Broken');
    await nx.dispose();
  });

  it('records runtime errors with frame, backend, and cause', async () => {
    const fake = makeRenderer(() => {
      throw new Error('boom');
    });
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
    expect(nx.diagnostics.history()).toEqual([]);

    nx.start();
    fake.getLoop()?.(16);
    expect(nx.running).toBe(false);
    const history = nx.diagnostics.history();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      id: 'NEXUS3D-1005',
      code: 'RENDER_FAILED',
      category: 'runtime',
      severity: 'error',
      subsystem: 'renderer',
      message: 'Rendering failed.',
      backend: 'webgl2',
      cause: 'boom',
    });
    expect(history[0]?.frame).toBe(0);
    expect(nx.diagnostics.snapshot().counts).toEqual({ error: 1, warning: 0, info: 0, total: 1 });

    await nx.dispose();
    expect(nx.diagnostics.history()).toHaveLength(1);
  });

  it('records one MATERIAL_UNSUPPORTED warning per fresh unsupported compile result', async () => {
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
    const material = nx.materials.createCustom(new LineBasicMaterial(), { name: 'Guide lines' });
    const report = await nx.materials.compile(material);
    expect(report.unsupported).toBe(1);
    const limit = report.results[0]?.limit ?? '';
    expect(limit).toContain('LineBasicMaterial');

    const history = nx.diagnostics.history();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      id: 'NEXUS3D-W002',
      code: 'MATERIAL_UNSUPPORTED',
      category: 'shader',
      severity: 'warning',
      subsystem: 'materials',
      backend: 'webgl2',
      path: 'materials.compile',
      hint: limit,
    });
    expect(history[0]?.message).toContain('Guide lines');

    const cached = await nx.materials.compile(material);
    expect(cached.results[0]?.cached).toBe(true);
    expect(nx.diagnostics.history()).toHaveLength(1);

    await nx.dispose();
    expect(nx.diagnostics.history()).toHaveLength(1);
  });

  it('keeps the structured diagnostics table in docs/ERRORS.md aligned with the catalog', () => {
    const catalog = readFileSync(resolve(process.cwd(), 'docs/ERRORS.md'), 'utf8');
    const documented = new Map<
      string,
      { id: string; category: string; subsystem: string; severity: string }
    >();
    const rowPattern =
      /^\|\s*`([A-Z_]+)`\s*\|\s*`(NEXUS3D-[A-Z0-9]+)`\s*\|\s*`([a-z]+)`\s*\|\s*`([a-z]+)`\s*\|\s*`([a-z]+)`\s*\|\s*$/gm;
    for (const match of catalog.matchAll(rowPattern)) {
      const code = match[1] ?? '';
      documented.set(code, {
        id: match[2] ?? '',
        category: match[3] ?? '',
        subsystem: match[4] ?? '',
        severity: match[5] ?? '',
      });
    }

    const diagnostics = [
      ...ERROR_CODES.map((code) => diagnoseError(new NexusError(code, 'failure'))),
      createBackendFallbackDiagnostic('reason'),
      createMaterialUnsupportedDiagnostic({
        materialId: 'material-1',
        name: 'Unsupported',
        type: 'custom',
        backend: 'webgl2',
        status: 'unsupported',
        limit: 'not supported',
        cached: false,
      }),
      diagnoseError('unknown'),
    ];
    expect(documented.size).toBe(diagnostics.length);
    for (const diagnostic of diagnostics) {
      expect(documented.get(diagnostic.code), diagnostic.code).toEqual({
        id: diagnostic.id,
        category: diagnostic.category,
        subsystem: diagnostic.subsystem,
        severity: diagnostic.severity,
      });
    }
  });

  it('keeps only the most recent entries up to its capacity', () => {
    const diagnostics = new Diagnostics({
      backend: 'webgpu',
      getFrame: () => 9,
      capacity: 3,
    });
    for (let index = 0; index < 5; index += 1) {
      diagnostics.recordBackendFallback(`reason ${index}`);
    }
    const history = diagnostics.history();
    expect(history.map((entry) => entry.message)).toEqual([
      'WebGPU fell back to WebGL2: reason 2',
      'WebGPU fell back to WebGL2: reason 3',
      'WebGPU fell back to WebGL2: reason 4',
    ]);
    expect(diagnostics.snapshot()).toMatchObject({
      backend: 'webgpu',
      capacity: 3,
      counts: { error: 0, warning: 3, info: 0, total: 3 },
    });
    const copy = [...history];
    copy.pop();
    expect(diagnostics.history()).toHaveLength(3);
  });
});
