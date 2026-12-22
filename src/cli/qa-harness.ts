import { ShaderMaterial } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { color, mix, uv } from 'three/tsl';
import { createNexus } from 'nexus3d';
import type { Nexus, NexusMaterial, NexusScene } from 'nexus3d';
import { QA_COMPARE_THRESHOLDS, averageRegion, compareImages, imageStatistics } from './qa-compare.js';
import type { QaImageComparison, QaImageStatistics } from './qa-compare.js';
import {
  QA_TEST_DEFINITIONS,
  QA_VISUAL_CASES,
  QA_VISUAL_HEIGHT,
  QA_VISUAL_WIDTH,
} from './qa-types.js';
import type {
  QaBackend,
  QaBackendCapabilities,
  QaHarnessEnvironment,
  QaHarnessResult,
  QaHarnessRunOptions,
  QaHarnessTestResult,
  QaSelectedBackend,
  QaTestDefinition,
  QaTestStatus,
  QaVisualCapture,
  QaVisualResult,
  QaWarning,
} from './qa-types.js';

interface QaHarnessApi {
  readonly tests: typeof QA_TEST_DEFINITIONS;
  run(options: QaHarnessRunOptions): Promise<QaHarnessResult>;
}

declare global {
  interface Window {
    __nexusQa?: QaHarnessApi;
  }
}

type TestOutcomeStatus = Exclude<QaTestStatus, 'passed'>;

interface Outcome {
  status?: TestOutcomeStatus;
  message?: string;
  hint?: string;
  details?: Record<string, unknown>;
  errorCodes?: string[];
  warnings?: QaWarning[];
  visual?: QaVisualResult;
}

interface TestOutput extends Outcome {
  captures?: QaVisualCapture[];
}

interface TestContext {
  readonly backend: QaSelectedBackend;
  readonly requestedBackend: QaBackend;
  readonly updateReferences: boolean;
  readonly referencesBaseUrl: string | null;
}

interface EngineSpec {
  readonly shadows?: boolean;
  readonly toneMapping?: 'aces' | 'none';
  readonly exposure?: number;
  readonly antialias?: boolean;
}

interface CapturedFrame {
  readonly image: ImageData;
  readonly dataUrl: string;
  readonly stats: QaImageStatistics;
}

class QaFailure extends Error {
  readonly hint?: string;

  constructor(message: string, hint?: string) {
    super(message);
    this.name = 'QaFailure';
    if (hint !== undefined) this.hint = hint;
  }
}

function assert(condition: boolean, message: string, hint?: string): asserts condition {
  if (!condition) throw new QaFailure(message, hint);
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function nextAnimationFrame(): Promise<number> {
  return new Promise((resolve) => {
    requestAnimationFrame(resolve);
  });
}

function createTestCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${String(width)}px;height:${String(height)}px;display:block;`;
  document.body.appendChild(canvas);
  return canvas;
}

function engineBackendPreference(requested: QaBackend): 'auto' | 'webgl2' {
  return requested === 'webgl2' ? 'webgl2' : 'auto';
}

async function openRawEngine(
  requested: QaBackend,
  spec: EngineSpec,
): Promise<{ readonly nx: Nexus; readonly canvas: HTMLCanvasElement }> {
  const canvas = createTestCanvas(QA_VISUAL_WIDTH, QA_VISUAL_HEIGHT);
  try {
    const nx = await createNexus({
      canvas,
      backend: engineBackendPreference(requested),
      autoResize: false,
      pixelRatio: 1,
      antialias: spec.antialias ?? false,
      shadows: spec.shadows ?? true,
      toneMapping: spec.toneMapping ?? 'aces',
      exposure: spec.exposure ?? 1,
    });
    return { nx, canvas };
  } catch (error) {
    canvas.remove();
    throw error;
  }
}

function requestedWebGpuFailure(actual: QaSelectedBackend): QaFailure {
  return new QaFailure(
    `Requested WebGPU, but the engine selected ${actual}.`,
    'Use --backend webgl2, or run in a browser with WebGPU support.',
  );
}

async function withEngine<T>(
  ctx: TestContext,
  spec: EngineSpec,
  fn: (nx: Nexus, canvas: HTMLCanvasElement) => T | Promise<T>,
): Promise<T> {
  const { nx, canvas } = await openRawEngine(ctx.requestedBackend, spec);
  let failed = false;
  try {
    if (ctx.requestedBackend === 'webgpu' && nx.backend !== 'webgpu') {
      throw requestedWebGpuFailure(nx.backend);
    }
    return await fn(nx, canvas);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    try {
      await nx.dispose();
    } catch (error) {
      if (!failed) {
        canvas.remove();
        throw error;
      }
    }
    canvas.remove();
  }
}

function collectEngineDiagnostics(nx: Nexus, errorCodes: string[], warnings: QaWarning[]): void {
  for (const entry of nx.diagnostics.history()) {
    if (!errorCodes.includes(entry.code)) errorCodes.push(entry.code);
    if (entry.severity === 'warning') {
      const exists = warnings.some((warning) => warning.code === entry.code && warning.message === entry.message);
      if (!exists) warnings.push({ code: entry.code, message: entry.message });
    }
  }
}

function finish(nx: Nexus, details: Record<string, unknown>, extra: Outcome = {}): Outcome {
  const errorCodes: string[] = [...(extra.errorCodes ?? [])];
  const warnings: QaWarning[] = [...(extra.warnings ?? [])];
  collectEngineDiagnostics(nx, errorCodes, warnings);
  return {
    ...extra,
    details,
    errorCodes: [...new Set(errorCodes)],
    warnings,
  };
}

function describeError(error: unknown): { readonly message: string; readonly hint?: string; readonly code?: string } {
  if (error instanceof QaFailure) {
    return { message: error.message, ...(error.hint !== undefined ? { hint: error.hint } : {}) };
  }
  if (error !== null && typeof error === 'object') {
    const record = error as { message?: unknown; hint?: unknown; code?: unknown };
    const message = typeof record.message === 'string' ? record.message : String(error);
    const hint = typeof record.hint === 'string' ? record.hint : undefined;
    const code = typeof record.code === 'string' ? record.code : undefined;
    return {
      message,
      ...(hint !== undefined ? { hint } : {}),
      ...(code !== undefined ? { code } : {}),
    };
  }
  return { message: String(error) };
}

function summarizeFrame(stats: QaImageStatistics): Record<string, number> {
  return {
    meanLuma: round(stats.meanLuma),
    variance: round(stats.variance),
    meanR: round(stats.meanR),
    meanG: round(stats.meanG),
    meanB: round(stats.meanB),
  };
}

async function captureFrame(nx: Nexus, canvas: HTMLCanvasElement): Promise<CapturedFrame> {
  assert(
    canvas.width === QA_VISUAL_WIDTH && canvas.height === QA_VISUAL_HEIGHT,
    `Canvas drawing buffer is ${String(canvas.width)}x${String(canvas.height)}; expected ${String(QA_VISUAL_WIDTH)}x${String(QA_VISUAL_HEIGHT)}.`,
  );
  for (let index = 0; index < 3; index += 1) {
    await nextAnimationFrame();
    nx.renderFrame(0);
  }
  const output = document.createElement('canvas');
  output.width = QA_VISUAL_WIDTH;
  output.height = QA_VISUAL_HEIGHT;
  const context2d = output.getContext('2d', { willReadFrequently: true });
  assert(context2d !== null, 'A 2D canvas context is unavailable for frame capture.');
  context2d.drawImage(canvas, 0, 0, QA_VISUAL_WIDTH, QA_VISUAL_HEIGHT);
  const image = context2d.getImageData(0, 0, QA_VISUAL_WIDTH, QA_VISUAL_HEIGHT);
  const dataUrl = output.toDataURL('image/png');
  return { image, dataUrl, stats: imageStatistics(image) };
}

function isNonBlank(stats: QaImageStatistics): boolean {
  return stats.meanLuma > 2 && stats.variance > 4;
}

function addGround(
  scene: NexusScene,
  options: { readonly color: string; readonly roughness: number; readonly metalness: number; readonly size?: number },
): void {
  const size = options.size ?? 24;
  scene.objects.add({
    name: 'QA ground',
    geometry: { type: 'plane', width: size, height: size },
    material: { color: options.color, roughness: options.roughness, metalness: options.metalness },
    rotation: [-90, 0, 0],
    castShadow: false,
    receiveShadow: true,
  });
}

function disablePipelineEffects(nx: Nexus): void {
  nx.pipeline.configure({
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
}

function createGlslHandle(nx: Nexus): NexusMaterial {
  const shader = new ShaderMaterial({
    vertexShader:
      'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0); }',
  });
  return nx.materials.createCustom(shader, { name: 'QA GLSL shader' });
}

function createTslHandle(nx: Nexus): NexusMaterial {
  const custom = new MeshStandardNodeMaterial({ roughness: 0.4, metalness: 0.1 });
  custom.colorNode = mix(color('#ff2d55'), color('#22d3ee'), uv().x);
  return nx.materials.createCustom(custom, { name: 'QA TSL gradient' });
}

function detectWebGL2(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (gl === null) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function capabilitiesInfo(nx: Nexus): QaBackendCapabilities {
  const snapshot = nx.capabilities.snapshot();
  return {
    backends: {
      webgpu: { status: snapshot.backends.webgpu.status, detail: snapshot.backends.webgpu.detail },
      webgl2: { status: snapshot.backends.webgl2.status, detail: snapshot.backends.webgl2.detail },
    },
    deviceLimits: {
      source: snapshot.deviceLimits.source,
      limits: { ...snapshot.deviceLimits.limits },
      features: [...snapshot.deviceLimits.features],
    },
    restrictions: snapshot.restrictions.map((entry) => ({ status: entry.status, detail: entry.detail })),
    effects: snapshot.postProcessing.effects.map((entry) => ({
      name: entry.name,
      status: entry.status,
      enabled: entry.enabled,
      fallbackActive: entry.fallbackActive,
    })),
  };
}

interface ProbeResult {
  readonly backend: QaSelectedBackend;
  readonly fallbackReason: string | null;
  readonly webgpuAvailable: boolean;
  readonly webgl2Available: boolean;
  readonly capabilities: QaBackendCapabilities;
}

async function probeBackend(requested: QaBackend): Promise<ProbeResult> {
  const gpu = typeof navigator !== 'undefined' ? (navigator as { gpu?: unknown }).gpu : undefined;
  const webgpuAvailable = gpu !== undefined && gpu !== null;
  const webgl2Available = detectWebGL2();
  if (requested === 'webgl2' && !webgl2Available) {
    throw new Error('WebGL2 is not available in this browser.');
  }
  if (requested !== 'webgl2' && !webgpuAvailable && !webgl2Available) {
    throw new Error('Neither WebGPU nor WebGL2 is available in this browser.');
  }
  const canvas = createTestCanvas(64, 64);
  let nx: Nexus | null = null;
  try {
    nx = await createNexus({
      canvas,
      backend: engineBackendPreference(requested),
      autoResize: false,
      pixelRatio: 1,
      antialias: false,
      shadows: false,
    });
    return {
      backend: nx.backend,
      fallbackReason: nx.fallbackReason,
      webgpuAvailable,
      webgl2Available,
      capabilities: capabilitiesInfo(nx),
    };
  } finally {
    if (nx !== null) await nx.dispose().catch(() => undefined);
    canvas.remove();
  }
}

/* ------------------------------------------------------------------ */
/* Rendering tests                                                     */
/* ------------------------------------------------------------------ */

const RENDERING_TESTS: Readonly<Record<string, (ctx: TestContext) => Promise<TestOutput>>> = {
  'rendering/initializes-renderer': async (ctx) =>
    withEngine(ctx, {}, (nx) => {
      assert(nx.backend === ctx.backend, `Backend mismatch: expected ${ctx.backend}, got ${nx.backend}.`);
      assert(nx.disposed === false, 'A new engine reports disposed.');
      const stats = nx.stats.snapshot();
      const capabilities = nx.capabilities.snapshot();
      assert(stats.backend === nx.backend, `Stats report backend ${stats.backend}, expected ${nx.backend}.`);
      assert(stats.width === QA_VISUAL_WIDTH && stats.height === QA_VISUAL_HEIGHT, `Unexpected viewport ${String(stats.width)}x${String(stats.height)}.`);
      assert(stats.pixelRatio === 1, `Unexpected pixel ratio ${String(stats.pixelRatio)}.`);
      assert(capabilities.backend === nx.backend, 'Capabilities report a different backend.');
      assert(nx.scenes.active === null && nx.scenes.list().length === 0, 'A new engine has scenes.');
      assert(
        nx.fallbackReason === null || (ctx.requestedBackend !== 'webgl2' && nx.backend === 'webgl2'),
        'Unexpected WebGPU fallback reason.',
      );
      return finish(nx, {
        requestedBackend: ctx.requestedBackend,
        backend: nx.backend,
        fallbackReason: nx.fallbackReason,
        viewport: { width: stats.width, height: stats.height, pixelRatio: stats.pixelRatio },
      });
    }),

  'rendering/creates-scene': async (ctx) =>
    withEngine(ctx, {}, (nx) => {
      const scene = nx.scenes.create({
        name: 'QA scene',
        background: '#102030',
        environment: { preset: 'studio', intensity: 0.6 },
      });
      assert(scene.name === 'QA scene', `Unexpected scene name ${scene.name}.`);
      assert(scene.disposed === false, 'A new scene reports disposed.');
      assert(nx.scenes.active?.id === scene.id, 'The first scene is not active.');
      assert(nx.scenes.list().length === 1, 'The scene list does not contain the new scene.');
      scene.setBackground('#223344');
      const validation = scene.validate();
      assert(validation.valid, 'A valid scene failed validation.');
      assert(scene.environment?.preset === 'studio', 'Scene environment preset was not applied.');
      return finish(nx, {
        sceneId: scene.id,
        active: nx.scenes.active?.name ?? null,
        environment: { preset: scene.environment?.preset ?? null, intensity: scene.environment?.intensity ?? null },
        resourceCount: scene.resourceCount,
      });
    }),

  'rendering/initializes-camera': async (ctx) =>
    withEngine(ctx, {}, (nx) => {
      const scene = nx.scenes.create({ name: 'QA camera scene', background: '#0b1220' });
      const camera = scene.cameras.add({
        name: 'QA camera',
        fov: 45,
        near: 0.1,
        far: 100,
        position: [0, 2, 6],
        lookAt: [0, 0.5, 0],
      });
      assert(camera.name === 'QA camera', `Unexpected camera name ${camera.name}.`);
      assert(camera.fov === 45, `Unexpected camera fov ${String(camera.fov)}.`);
      assert(camera.aspect > 1 && camera.aspect < 2, `Unexpected camera aspect ${String(camera.aspect)}.`);
      assert(scene.cameras.list().length === 1, 'The camera list does not contain the new camera.');
      nx.renderFrame(0);
      const stats = nx.stats.snapshot();
      assert(stats.frames >= 1, 'Rendering with an active camera did not record a frame.');
      return finish(nx, {
        fov: camera.fov,
        aspect: round(camera.aspect, 4),
        frames: stats.frames,
      });
    }),

  'rendering/renders-geometry': async (ctx) =>
    withEngine(ctx, {}, async (nx, canvas) => {
      const scene = nx.scenes.create({
        name: 'QA geometry scene',
        background: '#0b1220',
        environment: { preset: 'studio', intensity: 0.6 },
      });
      scene.cameras.add({ position: [0, 3, 8], lookAt: [0, 0.7, 0], fov: 45 });
      scene.lights.add({ type: 'directional', color: '#fff1d6', intensity: 2.5, position: [4, 6, 4], target: [0, 0.7, 0] });
      scene.lights.add({ type: 'hemisphere', intensity: 0.4 });
      addGround(scene, { color: '#2a3446', roughness: 0.9, metalness: 0.05 });
      scene.objects.add({
        name: 'QA box',
        geometry: { type: 'box', width: 1.2, height: 1.2, depth: 1.2 },
        material: { color: '#6aa9ff', roughness: 0.55, metalness: 0.1 },
        position: [0, 0.6, 0],
      });
      scene.objects.add({
        name: 'QA sphere',
        geometry: { type: 'sphere', radius: 0.6, widthSegments: 24, heightSegments: 12 },
        material: { color: '#ffaa66', roughness: 0.5, metalness: 0.1 },
        position: [1.9, 0.6, 0.3],
      });
      const frame = await captureFrame(nx, canvas);
      const stats = nx.stats.snapshot();
      assert(stats.drawCalls >= 3, `Expected at least 3 draw calls, got ${String(stats.drawCalls)}.`);
      assert(stats.triangles > 24, `Expected rendered triangles, got ${String(stats.triangles)}.`);
      assert(isNonBlank(frame.stats), 'The geometry frame is blank.');
      return finish(nx, {
        drawCalls: stats.drawCalls,
        triangles: stats.triangles,
        frames: stats.frames,
        image: summarizeFrame(frame.stats),
      });
    }),

  'rendering/creates-materials': async (ctx) =>
    withEngine(ctx, {}, async (nx, canvas) => {
      const scene = nx.scenes.create({
        name: 'QA material scene',
        background: '#0b1220',
        environment: { preset: 'studio', intensity: 0.5 },
      });
      scene.cameras.add({ position: [0, 2.8, 7.5], lookAt: [0, 0.7, 0], fov: 45 });
      scene.lights.add({ type: 'directional', color: '#fff1d6', intensity: 2.8, position: [4, 7, 5], target: [0, 0.7, 0] });
      scene.lights.add({ type: 'hemisphere', intensity: 0.35 });
      addGround(scene, { color: '#2a3446', roughness: 0.9, metalness: 0.05 });
      const red = nx.materials.create({ name: 'QA red', color: '#d92d20', roughness: 0.6, metalness: 0.1 });
      const blue = nx.materials.create({ name: 'QA blue', color: '#2563eb', roughness: 0.3, metalness: 0.4 });
      const glass = nx.materials.create({ preset: 'glass', name: 'QA glass' });
      assert(red.type === 'standard' && !red.custom && red.disposed === false, 'Red material handle is invalid.');
      assert(glass.preset === 'glass', `Unexpected preset ${String(glass.preset)}.`);
      const validReport = nx.materials.validate({ color: '#ffffff', roughness: 0.5, metalness: 0.1 });
      assert(validReport.valid, 'A valid material option was rejected by validate().');
      const invalidReport = nx.materials.validate({ roughness: 5 });
      assert(!invalidReport.valid && invalidReport.issues.length > 0, 'An invalid roughness was accepted by validate().');
      const snapshot = nx.materials.snapshot();
      assert(snapshot.builtIn >= 3, `Expected at least 3 built-in materials, got ${String(snapshot.builtIn)}.`);
      scene.objects.add({
        name: 'QA red box',
        geometry: { type: 'box', width: 1.2, height: 1.2, depth: 1.2 },
        material: red,
        position: [-1.15, 0.6, 0],
      });
      scene.objects.add({
        name: 'QA blue sphere',
        geometry: { type: 'sphere', radius: 0.72, widthSegments: 32, heightSegments: 16 },
        material: blue,
        position: [1.2, 0.72, 0],
      });
      const frame = await captureFrame(nx, canvas);
      assert(isNonBlank(frame.stats), 'The material frame is blank.');
      const left = averageRegion(frame.image, 172, 176, 6);
      const right = averageRegion(frame.image, 312, 176, 6);
      assert(left.r > left.b + 15, `Red material did not render red (r=${left.r.toFixed(1)}, b=${left.b.toFixed(1)}).`);
      assert(right.b > right.r + 15, `Blue material did not render blue (r=${right.r.toFixed(1)}, b=${right.b.toFixed(1)}).`);
      return finish(nx, {
        materials: snapshot.materials,
        builtIn: snapshot.builtIn,
        redType: red.type,
        glassPreset: glass.preset,
        invalidField: invalidReport.issues[0]?.code ?? null,
        leftColor: { r: round(left.r, 1), g: round(left.g, 1), b: round(left.b, 1) },
        rightColor: { r: round(right.r, 1), g: round(right.g, 1), b: round(right.b, 1) },
      });
    }),

  'rendering/loads-textures': async (ctx) =>
    withEngine(ctx, {}, async (nx, canvas) => {
      const checker = nx.textures.create({ type: 'checker', cells: 4, width: 32, height: 32, repeat: [2, 2] });
      const gradient = nx.textures.create({ type: 'gradient', colorA: '#102040', colorB: '#f0b040', width: 32, height: 32 });
      assert(checker.width === 32 && checker.height === 32 && checker.source === 'procedural', 'Procedural texture metadata is wrong.');
      const swatch = document.createElement('canvas');
      swatch.width = 8;
      swatch.height = 8;
      const swatchContext = swatch.getContext('2d');
      assert(swatchContext !== null, 'A 2D canvas context is unavailable for the texture swatch.');
      swatchContext.fillStyle = '#ff8800';
      swatchContext.fillRect(0, 0, 8, 8);
      const loaded = await nx.textures.load(swatch.toDataURL('image/png'), {
        name: 'QA loaded swatch',
        repeat: [2, 2],
        wrap: 'repeat',
      });
      assert(loaded.source === 'loaded' && loaded.width === 8 && loaded.height === 8, 'Loaded texture metadata is wrong.');
      const beforeSnapshot = nx.textures.snapshot();
      assert(beforeSnapshot.live >= 3 && beforeSnapshot.loaded >= 1, 'Texture library snapshot does not count the live textures.');
      const errorCodes: string[] = [];
      for (const badUrl of ['', 'data:image/png;base64,AAAA']) {
        try {
          await nx.textures.load(badUrl);
          throw new QaFailure(`Invalid texture URL "${badUrl}" did not reject.`);
        } catch (error) {
          if (error instanceof QaFailure) throw error;
          const described = describeError(error);
          if (described.code !== undefined && !errorCodes.includes(described.code)) errorCodes.push(described.code);
        }
      }
      assert(errorCodes.includes('TEXTURE_LOAD_FAILED'), `Expected TEXTURE_LOAD_FAILED for invalid URLs, got ${errorCodes.join(', ') || 'none'}.`);
      const scene = nx.scenes.create({ name: 'QA texture scene', background: '#0b1220' });
      scene.cameras.add({ position: [0, 1.8, 4.6], lookAt: [0, 0.5, 0], fov: 45 });
      scene.lights.add({ type: 'directional', color: '#ffffff', intensity: 2.6, position: [3, 5, 4], target: [0, 0.5, 0] });
      scene.lights.add({ type: 'hemisphere', intensity: 0.4 });
      const material = nx.materials.create({ name: 'QA textured material', color: '#ffffff', roughness: 0.6, metalness: 0.05, map: checker });
      scene.objects.add({
        name: 'QA textured box',
        geometry: { type: 'box', width: 1.5, height: 1.5, depth: 1.5 },
        material,
        position: [0, 0.75, 0],
      });
      const frame = await captureFrame(nx, canvas);
      const stats = nx.stats.snapshot();
      assert(stats.memory.textures >= 1, 'Rendering a textured object did not upload a texture.');
      assert(isNonBlank(frame.stats), 'The textured frame is blank.');
      return finish(
        nx,
        {
          procedural: { checker: checker.name, gradient: gradient.name },
          loaded: { name: loaded.name, width: loaded.width, height: loaded.height },
          live: beforeSnapshot.live,
          renderTextures: stats.memory.textures,
          image: summarizeFrame(frame.stats),
        },
        { errorCodes },
      );
    }),

  'rendering/compiles-shaders': async (ctx) =>
    withEngine(ctx, {}, async (nx, canvas) => {
      const standard = nx.materials.create({ name: 'QA shader standard', color: '#c8c8c8', roughness: 0.55, metalness: 0.1 });
      const metal = nx.materials.create({ preset: 'metal', name: 'QA shader metal' });
      const custom = createTslHandle(nx);
      const materials = [standard, metal, custom];
      const report = await nx.materials.compile();
      assert(report.backend === nx.backend, `Compile report backend ${report.backend} does not match ${nx.backend}.`);
      assert(report.compiled === 3 && report.unsupported === 0, `Unexpected compile counts: ${String(report.compiled)} compiled, ${String(report.unsupported)} unsupported.`);
      assert(report.results.length === 3, `Unexpected compile result count ${String(report.results.length)}.`);
      assert(report.results.every((result) => result.status === 'compiled' && result.backend === nx.backend), 'A built-in shader did not compile.');
      const again = await nx.materials.compile(materials[0]!);
      assert(again.results[0]?.cached === true, 'A repeated compile did not hit the shader cache.');
      const scene = nx.scenes.create({ name: 'QA shader scene', background: '#0b1220' });
      scene.cameras.add({ position: [0, 1.8, 4.4], lookAt: [0, 0.55, 0], fov: 45 });
      scene.lights.add({ type: 'directional', color: '#ffffff', intensity: 2.6, position: [3, 5, 4], target: [0, 0.5, 0] });
      scene.lights.add({ type: 'hemisphere', intensity: 0.4 });
      scene.objects.add({
        name: 'QA shader box',
        geometry: { type: 'box', width: 1.5, height: 1.5, depth: 1.5 },
        material: custom,
        position: [0, 0.75, 0],
      });
      const frame = await captureFrame(nx, canvas);
      assert(isNonBlank(frame.stats), 'The shader frame is blank.');
      return finish(nx, {
        compiled: report.compiled,
        unsupported: report.unsupported,
        statuses: report.results.map((result) => result.status),
        cachedHit: again.results[0]?.cached ?? false,
        cacheEntries: nx.materials.snapshot().shaderCache.entries,
        image: summarizeFrame(frame.stats),
      });
    }),

  'rendering/applies-lighting': async (ctx) =>
    withEngine(ctx, {}, async (nx, canvas) => {
      const scene = nx.scenes.create({ name: 'QA lighting scene', background: '#0a0f18' });
      scene.cameras.add({ position: [0, 2.4, 7], lookAt: [0, 0.85, 0], fov: 45 });
      scene.objects.add({
        name: 'QA lit sphere',
        geometry: { type: 'sphere', radius: 0.95, widthSegments: 32, heightSegments: 16 },
        material: { color: '#e8e2d8', roughness: 0.5, metalness: 0.05 },
        position: [0, 0.95, 0],
      });
      addGround(scene, { color: '#2a3446', roughness: 0.9, metalness: 0.05 });
      scene.lights.add({ type: 'ambient', color: '#ffffff', intensity: 0.25 });
      const dimFrame = await captureFrame(nx, canvas);
      scene.lights.add({
        type: 'directional',
        color: '#fff1d6',
        intensity: 3.2,
        position: [4, 7, 4],
        target: [0, 0.8, 0],
        castShadow: false,
      });
      const litFrame = await captureFrame(nx, canvas);
      const comparison: QaImageComparison = compareImages(dimFrame.image, litFrame.image);
      assert(litFrame.stats.meanLuma > dimFrame.stats.meanLuma + 4, `Directional light did not brighten the frame (dim ${dimFrame.stats.meanLuma.toFixed(2)}, lit ${litFrame.stats.meanLuma.toFixed(2)}).`);
      assert(comparison.metrics.changedRatio > 0.05, `Lighting changed only ${(comparison.metrics.changedRatio * 100).toFixed(2)}% of pixels.`);
      assert(scene.lights.list().length === 2, 'Light list does not contain both lights.');
      return finish(nx, {
        lights: scene.lights.list().length,
        dim: summarizeFrame(dimFrame.stats),
        lit: summarizeFrame(litFrame.stats),
        luminanceGain: round(litFrame.stats.meanLuma - dimFrame.stats.meanLuma),
        changedRatio: round(comparison.metrics.changedRatio, 4),
      });
    }),

  'rendering/renders-shadows': async (ctx) => {
    const buildScene = (nx: Nexus): void => {
      const scene = nx.scenes.create({
        name: 'QA shadow scene',
        background: '#0b1220',
        environment: { preset: 'studio', intensity: 0.3 },
      });
      scene.cameras.add({ position: [0, 4.3, 9.4], lookAt: [0, 0.55, 0], fov: 45 });
      scene.lights.add({
        type: 'directional',
        color: '#fff1d6',
        intensity: 3.3,
        position: [5, 8, 4],
        target: [0, 0.4, 0],
        castShadow: true,
        shadowMapSize: 1024,
        shadowCameraSize: 8,
      });
      scene.lights.add({ type: 'hemisphere', intensity: 0.25 });
      addGround(scene, { color: '#5b6b82', roughness: 0.95, metalness: 0.02 });
      scene.objects.add({
        name: 'QA shadow box',
        geometry: { type: 'box', width: 1.4, height: 1.4, depth: 1.4 },
        material: { color: '#e2e8f0', roughness: 0.6, metalness: 0.05 },
        position: [0, 0.7, 0],
      });
      scene.objects.add({
        name: 'QA shadow small box',
        geometry: { type: 'box', width: 0.8, height: 0.8, depth: 0.8 },
        material: { color: '#e0a050', roughness: 0.55, metalness: 0.1 },
        position: [1.5, 0.4, 0.4],
      });
    };
    const open = await withEngine(ctx, { shadows: false }, async (nx, canvas) => {
      buildScene(nx);
      const frame = await captureFrame(nx, canvas);
      assert(isNonBlank(frame.stats), 'The shadow-disabled frame is blank.');
      return { image: frame.image, stats: frame.stats, outcome: finish(nx, {}) };
    });
    const shadow = await withEngine(ctx, { shadows: true }, async (nx, canvas) => {
      buildScene(nx);
      const frame = await captureFrame(nx, canvas);
      assert(isNonBlank(frame.stats), 'The shadow-enabled frame is blank.');
      const capabilities = nx.capabilities.snapshot();
      assert(capabilities.lighting.shadowsEnabled, 'Capabilities report shadows as disabled.');
      assert(capabilities.lighting.shadows.status === 'supported', 'Capabilities do not report shadow support.');
      assert(capabilities.lighting.shadowCasters.includes('directional'), 'Directional lights are not listed as shadow casters.');
      const shadowDetails = {
        shadowsEnabled: capabilities.lighting.shadowsEnabled,
        shadowCasters: [...capabilities.lighting.shadowCasters],
        image: summarizeFrame(frame.stats),
      };
      return { image: frame.image, stats: frame.stats, details: shadowDetails, outcome: finish(nx, shadowDetails) };
    });
    const comparison = compareImages(open.image, shadow.image);
    assert(comparison.metrics.changedPixels >= 100, `Enabling shadows changed only ${String(comparison.metrics.changedPixels)} pixels.`);
    assert(
      shadow.stats.meanLuma < open.stats.meanLuma,
      `Shadow frame is not darker than the shadow-disabled frame (open ${open.stats.meanLuma.toFixed(2)}, shadow ${shadow.stats.meanLuma.toFixed(2)}).`,
    );
    assert(isNonBlank(open.stats) && isNonBlank(shadow.stats), 'Shadow comparison frames are blank.');
    return {
      ...shadow.outcome,
      details: {
        ...shadow.details,
        noShadow: summarizeFrame(open.stats),
        withShadow: summarizeFrame(shadow.stats),
        changedPixels: comparison.metrics.changedPixels,
        changedRatio: round(comparison.metrics.changedRatio, 4),
        meanDifference: round(comparison.metrics.meanDifference, 3),
        luminanceDrop: round(open.stats.meanLuma - shadow.stats.meanLuma),
      },
    };
  },

  'rendering/supports-transparency': async (ctx) =>
    withEngine(ctx, { toneMapping: 'none', exposure: 1 }, async (nx, canvas) => {
      const capabilities = nx.capabilities.snapshot();
      assert(capabilities.materials.features.includes('transparency'), 'Capabilities do not list transparency.');
      const scene = nx.scenes.create({ name: 'QA transparency scene', background: '#000000' });
      scene.cameras.add({ position: [0, 0, 6], lookAt: [0, 0, 0], fov: 50 });
      scene.lights.add({ type: 'ambient', color: '#ffffff', intensity: 2.5 });
      scene.lights.add({ type: 'directional', color: '#ffffff', intensity: 2, position: [0, 0, 5], target: [0, 0, 0] });
      scene.lights.add({ type: 'hemisphere', intensity: 1 });
      scene.objects.add({
        name: 'QA red backdrop',
        geometry: { type: 'plane', width: 6, height: 6 },
        material: { color: '#ff2020', roughness: 0.9, metalness: 0 },
        position: [0, 0, 0],
        castShadow: false,
      });
      const opaqueBlue = nx.materials.create({ name: 'QA opaque blue', color: '#2040ff', roughness: 0.8, metalness: 0, opacity: 1, transparent: false });
      const front = scene.objects.add({
        name: 'QA blue overlay',
        geometry: { type: 'plane', width: 3, height: 3 },
        material: opaqueBlue,
        position: [0, 0, 0.2],
        castShadow: false,
      });
      const opaqueFrame = await captureFrame(nx, canvas);
      const opaqueCenter = averageRegion(opaqueFrame.image, 240, 180, 8);
      assert(opaqueCenter.b > opaqueCenter.r + 20, `Opaque blue overlay did not cover the red backdrop (r=${opaqueCenter.r.toFixed(1)}, b=${opaqueCenter.b.toFixed(1)}).`);
      const glassBlue = nx.materials.create({
        name: 'QA transparent blue',
        color: '#2040ff',
        roughness: 0.8,
        metalness: 0,
        opacity: 0.5,
        transparent: true,
      });
      front.setMaterial(glassBlue);
      const blendFrame = await captureFrame(nx, canvas);
      const blendCenter = averageRegion(blendFrame.image, 240, 180, 8);
      assert(
        blendCenter.r > 15 && blendCenter.b > 25,
        `Transparent blue over red did not blend (r=${blendCenter.r.toFixed(1)}, b=${blendCenter.b.toFixed(1)}).`,
      );
      assert(blendCenter.r > opaqueCenter.r + 20, 'Transparent overlay did not let the red backdrop through.');
      return finish(nx, {
        opaque: { r: round(opaqueCenter.r, 1), g: round(opaqueCenter.g, 1), b: round(opaqueCenter.b, 1) },
        blended: { r: round(blendCenter.r, 1), g: round(blendCenter.g, 1), b: round(blendCenter.b, 1) },
        features: [...capabilities.materials.features],
      });
    }),

  'rendering/renders-emissive': async (ctx) =>
    withEngine(ctx, { toneMapping: 'none', exposure: 1 }, async (nx, canvas) => {
      const capabilities = nx.capabilities.snapshot();
      assert(capabilities.materials.features.includes('emissive'), 'Capabilities do not list emissive materials.');
      const scene = nx.scenes.create({ name: 'QA emissive scene', background: '#000000' });
      scene.cameras.add({ position: [0, 0, 5], lookAt: [0, 0, 0], fov: 50 });
      scene.objects.add({
        name: 'QA emissive sphere',
        geometry: { type: 'sphere', radius: 1, widthSegments: 32, heightSegments: 16 },
        material: { color: '#000000', emissive: '#ff6600', emissiveIntensity: 1.2, roughness: 0.5, metalness: 0 },
        position: [0, 0, 0],
        castShadow: false,
      });
      const frame = await captureFrame(nx, canvas);
      const center = averageRegion(frame.image, 240, 180, 8);
      assert(center.r > 120, `Emissive sphere is not bright (r=${center.r.toFixed(1)}).`);
      assert(center.r > center.g + 20, `Emissive sphere is not orange (r=${center.r.toFixed(1)}, g=${center.g.toFixed(1)}).`);
      assert(center.g > center.b + 20, `Emissive sphere has too much blue (g=${center.g.toFixed(1)}, b=${center.b.toFixed(1)}).`);
      assert(isNonBlank(frame.stats), 'The emissive frame is blank.');
      return finish(nx, {
        center: { r: round(center.r, 1), g: round(center.g, 1), b: round(center.b, 1) },
        image: summarizeFrame(frame.stats),
        features: [...capabilities.materials.features],
      });
    }),

  'rendering/disposes-resources': async (ctx) => {
    const { nx, canvas } = await openRawEngine(ctx.requestedBackend, {});
    const errorCodes: string[] = [];
    const warnings: QaWarning[] = [];
    try {
      if (ctx.requestedBackend === 'webgpu' && nx.backend !== 'webgpu') {
        throw requestedWebGpuFailure(nx.backend);
      }
      const scene = nx.scenes.create({ name: 'QA disposal scene', background: '#0b1220' });
      scene.cameras.add({ position: [0, 2, 5], lookAt: [0, 0.5, 0] });
      scene.lights.add({ type: 'hemisphere', intensity: 0.6 });
      const material = nx.materials.create({ name: 'QA disposal material', color: '#6aa9ff' });
      const texture = nx.textures.create({ type: 'checker', cells: 4, width: 32, height: 32 });
      const object = scene.objects.add({
        name: 'QA disposal box',
        geometry: { type: 'box', width: 1, height: 1, depth: 1 },
        material,
        position: [0, 0.5, 0],
      });
      nx.renderFrame(0);
      assert(scene.objects.list().length === 1, 'Object was not added to the scene.');
      object.dispose();
      assert(scene.objects.list().length === 0, 'Disposed object is still listed in the scene.');
      scene.objects.add({
        name: 'QA disposal box 2',
        geometry: { type: 'box', width: 1, height: 1, depth: 1 },
        material,
        position: [0, 0.5, 0],
      });
      nx.renderFrame(0);
      scene.dispose();
      assert(scene.disposed, 'Scene does not report disposed after dispose().');
      texture.dispose();
      assert(texture.disposed, 'Texture does not report disposed after dispose().');
      texture.dispose();
      await nx.dispose();
      await nx.dispose();
      assert(nx.disposed, 'Engine does not report disposed after dispose().');
      let postDisposeCode: string | null = null;
      try {
        nx.renderFrame(0);
      } catch (error) {
        const described = describeError(error);
        postDisposeCode = described.code ?? null;
        if (described.code !== undefined && !errorCodes.includes(described.code)) errorCodes.push(described.code);
      }
      assert(postDisposeCode === 'DISPOSED', `renderFrame() after dispose() reported ${postDisposeCode ?? 'no error code'} instead of DISPOSED.`);
      collectEngineDiagnostics(nx, errorCodes, warnings);
      return {
        details: {
          sceneDisposed: scene.disposed,
          textureDisposed: texture.disposed,
          engineDisposed: nx.disposed,
          postDisposeCode,
        },
        errorCodes: [...new Set(errorCodes)],
        warnings,
      };
    } finally {
      await nx.dispose().catch(() => undefined);
      canvas.remove();
    }
  },
};

/* ------------------------------------------------------------------ */
/* Backend tests                                                       */
/* ------------------------------------------------------------------ */

const BACKEND_TESTS: Readonly<Record<string, (ctx: TestContext) => Promise<TestOutput>>> = {
  'backend/initializes-backend': async (ctx) =>
    withEngine(ctx, {}, (nx) => {
      const expected: QaSelectedBackend = ctx.requestedBackend === 'auto' ? ctx.backend : ctx.requestedBackend;
      assert(nx.backend === expected, `Requested ${ctx.requestedBackend}, expected ${expected}, got ${nx.backend}.`);
      const capabilities = nx.capabilities.snapshot();
      const stats = nx.stats.snapshot();
      assert(capabilities.backend === nx.backend, 'Capabilities backend does not match the engine backend.');
      assert(stats.backend === nx.backend, 'Stats backend does not match the engine backend.');
      if (nx.backend === 'webgl2') {
        assert(
          ctx.requestedBackend === 'webgl2' ? nx.fallbackReason === null : typeof nx.fallbackReason === 'string' || nx.fallbackReason === null,
          'Unexpected fallback state for WebGL2.',
        );
      } else {
        assert(nx.fallbackReason === null, 'WebGPU engine reports a fallback reason.');
      }
      return finish(nx, {
        requestedBackend: ctx.requestedBackend,
        selectedBackend: nx.backend,
        fallbackReason: nx.fallbackReason,
        statsBackend: stats.backend,
        capabilitiesBackend: capabilities.backend,
      });
    }),

  'backend/detects-capabilities': async (ctx) =>
    withEngine(ctx, {}, (nx) => {
      const snapshot = nx.capabilities.snapshot();
      assert(snapshot.backend === nx.backend, 'Capability snapshot backend mismatch.');
      const { webgpu, webgl2 } = snapshot.backends;
      assert(webgpu.detail.length > 0 && webgl2.detail.length > 0, 'Backend capability details are empty.');
      if (nx.backend === 'webgpu') {
        assert(webgpu.status === 'supported', `WebGPU is active but reported ${webgpu.status}.`);
      } else {
        assert(webgl2.status === 'supported', `WebGL2 is active but reported ${webgl2.status}.`);
        if (snapshot.fallbackReason !== null) {
          assert(webgpu.status === 'unsupported', `Fallback reason is set but WebGPU reported ${webgpu.status}.`);
        }
      }
      const limits = snapshot.deviceLimits;
      assert(limits.source === nx.backend, `Device limit source ${limits.source} does not match ${nx.backend}.`);
      const limitKeys = Object.keys(limits.limits);
      assert(limitKeys.length > 0, 'Device limits are empty.');
      assert(limitKeys.every((key) => typeof limits.limits[key] === 'number' && Number.isFinite(limits.limits[key])), 'Device limits contain non-finite values.');
      if (nx.backend === 'webgpu') {
        assert(Array.isArray(limits.features), 'WebGPU features are not an array.');
      } else {
        assert(limits.features.length === 0, 'WebGL2 device limits list WebGPU features.');
      }
      assert(snapshot.materials.models.includes('standard') && snapshot.materials.models.includes('physical'), 'Material models are incomplete.');
      assert(snapshot.materials.presets.includes('glass') && snapshot.materials.presets.length >= 10, 'Material presets are incomplete.');
      assert(snapshot.materials.features.includes('emissive') && snapshot.materials.features.includes('transparency'), 'Material features are incomplete.');
      assert(snapshot.materials.customMaterials.status === 'conditional' && snapshot.materials.customMaterials.detail.length > 0, 'Custom material capability is missing.');
      assert(snapshot.materials.compile.status === 'supported', 'Offline compile capability is not supported.');
      assert(snapshot.textures.procedural.status === 'supported' && snapshot.textures.maxProceduralSize >= 64, 'Texture capabilities are incomplete.');
      assert(snapshot.textures.proceduralTypes.length > 0 && snapshot.textures.wrapModes.length > 0, 'Texture types are empty.');
      assert(snapshot.shaders.nodeMaterials.status === 'supported', 'TSL NodeMaterial capability is not supported.');
      assert(snapshot.shaders.customMaterialTypes.includes('MeshStandardMaterial'), 'Custom material type list is incomplete.');
      assert(snapshot.shaders.compileCache.status === 'supported', 'Shader compile cache capability is not supported.');
      assert(snapshot.lighting.shadowsEnabled && snapshot.lighting.shadows.status === 'supported', 'Shadow capability is not enabled.');
      assert(snapshot.lighting.shadowCasters.includes('directional') && snapshot.lighting.shadowCasters.includes('point'), 'Shadow casters are incomplete.');
      assert(snapshot.lighting.lightTypes.includes('hemisphere') && snapshot.lighting.lightTypes.includes('spot'), 'Light types are incomplete.');
      assert(snapshot.lighting.environmentPresets.length > 0, 'Environment presets are empty.');
      assert(snapshot.lighting.shadowMapSize.min > 0 && snapshot.lighting.shadowMapSize.max >= snapshot.lighting.shadowMapSize.min, 'Shadow map size range is invalid.');
      const effectNames = snapshot.postProcessing.effects.map((effect) => effect.name);
      const expectedEffects = ['ao', 'ssr', 'gi', 'contactShadows', 'fog', 'bloom', 'dof', 'colorGrading', 'antiAliasing', 'particles'];
      for (const name of expectedEffects) {
        assert(effectNames.includes(name as (typeof effectNames)[number]), `Effect ${name} is missing from capabilities.`);
      }
      assert(snapshot.postProcessing.effects.every((effect) => effect.detail.length > 0), 'An effect has no capability detail.');
      assert(snapshot.postProcessing.qualityPresets.length > 0, 'Quality presets are empty.');
      assert(snapshot.restrictions.length >= 2, 'Backend restrictions are incomplete.');
      assert(snapshot.restrictions.every((restriction) => restriction.detail.length > 0), 'A restriction has no detail.');
      assert(snapshot.physics.detail.length > 0 && snapshot.physics.status === 'conditional', 'Physics capability is incomplete.');
      return finish(nx, {
        backend: nx.backend,
        deviceLimitSource: limits.source,
        deviceLimitCount: limitKeys.length,
        webgpuFeatureCount: limits.features.length,
        webgpuStatus: webgpu.status,
        webgl2Status: webgl2.status,
        effects: effectNames,
        restrictions: snapshot.restrictions.length,
        qualityPresets: [...snapshot.postProcessing.qualityPresets],
      });
    }),

  'backend/handles-unsupported-features': async (ctx) =>
    withEngine(ctx, {}, async (nx) => {
      const shader = createGlslHandle(nx);
      const report = await nx.materials.compile(shader);
      assert(report.backend === nx.backend, 'Unsupported report backend mismatch.');
      assert(report.compiled === 0 && report.unsupported === 1, `Unexpected unsupported counts: ${String(report.compiled)} compiled, ${String(report.unsupported)} unsupported.`);
      const result = report.results[0];
      assert(result !== undefined, 'Compile report has no result.');
      assert(result.status === 'unsupported', `GLSL ShaderMaterial was reported ${result.status}.`);
      assert(result.cached === false, 'First compile marked as cached.');
      const limit = result.limit ?? '';
      assert(limit.includes('ShaderMaterial'), 'Unsupported limit does not mention ShaderMaterial.');
      assert(limit.includes(nx.backend), 'Unsupported limit does not mention the active backend.');
      assert(limit.includes('TSL NodeMaterial'), 'Unsupported limit does not mention TSL NodeMaterial.');
      const second = await nx.materials.compile(shader);
      assert(second.results[0]?.status === 'unsupported' && second.results[0].cached === true, 'Repeated unsupported compile did not use the cache.');
      assert(
        nx.diagnostics.history().some((entry) => entry.code === 'MATERIAL_UNSUPPORTED'),
        'Unsupported material compile did not add a MATERIAL_UNSUPPORTED diagnostic.',
      );
      return finish(nx, {
        backend: nx.backend,
        status: result.status,
        limit,
        firstCached: result.cached,
        secondCached: second.results[0]?.cached ?? null,
        diagnosticRecorded: true,
      });
    }),

  'backend/falls-back-without-webgpu': async () => {
    if (!detectWebGL2()) {
      const warning = { code: 'webgl2-unavailable', message: 'WebGL2 is not available; fallback behavior could not be tested.' };
      return {
        status: 'skipped',
        message: warning.message,
        hint: 'Run in a browser with WebGL2 support.',
        warnings: [warning],
        errorCodes: [],
        details: { simulatedWebGpuMissing: false },
      };
    }
    const canvas = createTestCanvas(QA_VISUAL_WIDTH, QA_VISUAL_HEIGHT);
    const target = navigator as unknown as Record<string, unknown>;
    const hadOwn = Object.prototype.hasOwnProperty.call(navigator, 'gpu');
    const previous = target.gpu;
    let shadowed = false;
    let nx: Nexus | null = null;
    try {
      try {
        Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true, writable: true });
        shadowed = true;
      } catch {
        shadowed = false;
      }
      if (!shadowed) {
        const warning = { code: 'webgpu-hide-unavailable', message: 'navigator.gpu could not be hidden, so WebGPU fallback could not be simulated.' };
        return {
          status: 'skipped',
          message: warning.message,
          hint: 'Run in a browser where navigator.gpu is configurable.',
          warnings: [warning],
          errorCodes: [],
          details: { simulatedWebGpuMissing: false },
        };
      }
      nx = await createNexus({
        canvas,
        backend: 'auto',
        autoResize: false,
        pixelRatio: 1,
        antialias: false,
        shadows: true,
      });
      assert(nx.backend === 'webgl2', `Expected WebGL2 fallback, got ${nx.backend}.`);
      const reason = nx.fallbackReason;
      assert(typeof reason === 'string' && reason.length > 0, 'Fallback engine has no fallbackReason.');
      const capabilities = nx.capabilities.snapshot();
      assert(capabilities.backend === 'webgl2', 'Fallback capability backend is not webgl2.');
      assert(capabilities.fallbackReason === reason, 'Capability fallbackReason does not match the engine.');
      assert(capabilities.backends.webgpu.status === 'unsupported', `Fallback WebGPU status is ${capabilities.backends.webgpu.status}.`);
      assert(capabilities.backends.webgl2.status === 'supported', `Fallback WebGL2 status is ${capabilities.backends.webgl2.status}.`);
      assert(
        nx.diagnostics.history().some((entry) => entry.code === 'BACKEND_FALLBACK'),
        'Fallback did not record a BACKEND_FALLBACK diagnostic.',
      );
      assert(canvas.width === QA_VISUAL_WIDTH && canvas.height === QA_VISUAL_HEIGHT, 'Fallback canvas size is wrong.');
      return finish(nx, {
        simulatedWebGpuMissing: true,
        selectedBackend: nx.backend,
        fallbackReason: reason,
        webgpuStatus: capabilities.backends.webgpu.status,
        webgl2Status: capabilities.backends.webgl2.status,
      });
    } finally {
      if (shadowed) {
        if (hadOwn) {
          try {
            Object.defineProperty(navigator, 'gpu', { value: previous, configurable: true, writable: true });
          } catch {
            // The original own property is restored when possible.
          }
        } else {
          try {
            delete target.gpu;
          } catch {
            // The own property is not configurable; the page is discarded after the run.
          }
        }
      }
      if (nx !== null) await nx.dispose().catch(() => undefined);
      canvas.remove();
    }
  },

  'backend/recovers-by-engine-recreation': async (ctx) => {
    if (ctx.requestedBackend === 'webgpu' && ctx.backend !== 'webgpu') {
      throw requestedWebGpuFailure(ctx.backend);
    }
    if (ctx.backend === 'webgpu') {
      let beforeStats: QaImageStatistics | null = null;
      let oldBackend: QaSelectedBackend = 'webgpu';
      const oldCodes: string[] = [];
      const oldWarnings: QaWarning[] = [];
      return withEngine(ctx, {}, async (nx, canvas) => {
        buildRecoveryScene(nx);
        const before = await captureFrame(nx, canvas);
        assert(isNonBlank(before.stats), 'The frame before engine disposal is blank.');
        beforeStats = before.stats;
        oldBackend = nx.backend;
        collectEngineDiagnostics(nx, oldCodes, oldWarnings);
        await nx.dispose();
        assert(nx.disposed, 'Engine did not dispose for the recovery check.');
        return withEngine(ctx, {}, async (replacement, replacementCanvas) => {
          buildRecoveryScene(replacement);
          const after = await captureFrame(replacement, replacementCanvas);
          assert(isNonBlank(after.stats), 'The replacement engine rendered a blank frame.');
          return finish(
            replacement,
            {
              mechanism: 'engine-recreation',
              inPlaceRecoverySupported: false,
              note: 'WebGPU device loss cannot be triggered through the public API; recovery is verified by creating a new engine.',
              oldBackend,
              oldDisposed: nx.disposed,
              replacementBackend: replacement.backend,
              before: beforeStats !== null ? summarizeFrame(beforeStats) : null,
              after: summarizeFrame(after.stats),
            },
            { errorCodes: oldCodes, warnings: oldWarnings },
          );
        });
      });
    }
    if (!detectWebGL2()) {
      const warning = { code: 'webgl2-unavailable', message: 'WebGL2 is not available; context loss could not be tested.' };
      return {
        status: 'skipped',
        message: warning.message,
        hint: 'Run in a browser with WebGL2 support.',
        warnings: [warning],
        errorCodes: [],
        details: { mechanism: 'WEBGL_lose_context', simulated: false },
      };
    }
    const canvas = createTestCanvas(QA_VISUAL_WIDTH, QA_VISUAL_HEIGHT);
    let nx: Nexus | null = null;
    const errorCodes: string[] = [];
    const warnings: QaWarning[] = [];
    try {
      nx = await createNexus({
        canvas,
        backend: 'webgl2',
        autoResize: false,
        pixelRatio: 1,
        antialias: false,
        shadows: true,
        toneMapping: 'aces',
        exposure: 1,
      });
      buildRecoveryScene(nx);
      const before = await captureFrame(nx, canvas);
      assert(isNonBlank(before.stats), 'The frame before context loss is blank.');
      const gl = canvas.getContext('webgl2');
      assert(gl !== null, 'The WebGL2 test canvas has no WebGL2 context.');
      const extension = gl.getExtension('WEBGL_lose_context');
      if (extension === null) {
        collectEngineDiagnostics(nx, errorCodes, warnings);
        const warning = {
          code: 'context-loss-unavailable',
          message: 'WEBGL_lose_context is not available; WebGL2 context loss could not be simulated.',
        };
        return {
          status: 'skipped',
          message: warning.message,
          hint: 'Run in a browser that supports WEBGL_lose_context.',
          warnings: [...warnings, warning],
          errorCodes: [...new Set(errorCodes)],
          details: { mechanism: 'WEBGL_lose_context', simulated: false, before: summarizeFrame(before.stats) },
        };
      }
      extension.loseContext();
      await nextAnimationFrame();
      await nextAnimationFrame();
      let postLossErrorCode: string | null = null;
      let postLossMessage: string | null = null;
      try {
        nx.renderFrame(0);
      } catch (error) {
        const described = describeError(error);
        postLossErrorCode = described.code ?? null;
        postLossMessage = described.message;
        if (described.code !== undefined && !errorCodes.includes(described.code)) errorCodes.push(described.code);
      }
      const disposedAfterLoss = nx.disposed;
      assert(!disposedAfterLoss, 'The engine disposed itself after WebGL2 context loss.');
      extension.restoreContext();
      await nextAnimationFrame();
      await nextAnimationFrame();
      collectEngineDiagnostics(nx, errorCodes, warnings);
      await nx.dispose();
      nx = null;
      canvas.remove();
      const replacementCanvas = createTestCanvas(QA_VISUAL_WIDTH, QA_VISUAL_HEIGHT);
      let replacement: Nexus | null = null;
      try {
        replacement = await createNexus({
          canvas: replacementCanvas,
          backend: 'webgl2',
          autoResize: false,
          pixelRatio: 1,
          antialias: false,
          shadows: true,
          toneMapping: 'aces',
          exposure: 1,
        });
        buildRecoveryScene(replacement);
        const after = await captureFrame(replacement, replacementCanvas);
        assert(isNonBlank(after.stats), 'The replacement engine rendered a blank frame.');
        collectEngineDiagnostics(replacement, errorCodes, warnings);
        return {
          details: {
            mechanism: 'WEBGL_lose_context',
            simulated: true,
            contextLost: true,
            renderAfterLoss: postLossErrorCode === null ? 'ok' : 'error',
            postLossErrorCode,
            postLossMessage,
            engineDisposedAfterLoss: disposedAfterLoss,
            inPlaceRecoverySupported: false,
            replacementBackend: replacement.backend,
            before: summarizeFrame(before.stats),
            after: summarizeFrame(after.stats),
          },
          errorCodes: [...new Set(errorCodes)],
          warnings,
        };
      } finally {
        if (replacement !== null) await replacement.dispose().catch(() => undefined);
        replacementCanvas.remove();
      }
    } finally {
      if (nx !== null) await nx.dispose().catch(() => undefined);
      canvas.remove();
    }
  },
};

/* ------------------------------------------------------------------ */
/* Shader tests                                                        */
/* ------------------------------------------------------------------ */

const SHADER_TESTS: Readonly<Record<string, (ctx: TestContext) => Promise<TestOutput>>> = {
  'shader/compiles-built-in-materials': async (ctx) =>
    withEngine(ctx, {}, async (nx, canvas) => {
      const presets = ['standard', 'matte', 'metal', 'plastic', 'glass', 'emissive', 'subsurface', 'brushed-steel'] as const;
      const materials = presets.map((preset) => nx.materials.create({ preset, name: `QA preset ${preset}` }));
      assert(materials.every((material, index) => material.preset === presets[index]), 'A material preset was not recorded on its handle.');
      const report = await nx.materials.compile(materials);
      assert(report.backend === nx.backend, 'Compile report backend mismatch.');
      assert(report.compiled === presets.length, `Expected ${String(presets.length)} compiled materials, got ${String(report.compiled)}.`);
      assert(report.unsupported === 0, `Expected no unsupported materials, got ${String(report.unsupported)}.`);
      assert(report.results.length === presets.length, 'Compile report result count is wrong.');
      assert(
        report.results.every((result) => result.status === 'compiled' && result.backend === nx.backend && result.cached === false && result.limit === undefined),
        'A built-in material compile result is wrong.',
      );
      const scene = nx.scenes.create({
        name: 'QA preset scene',
        background: '#0b1220',
        environment: { preset: 'studio', intensity: 0.6 },
      });
      scene.cameras.add({ position: [0, 2.8, 7.4], lookAt: [0, 0.7, 0], fov: 45 });
      scene.lights.add({ type: 'directional', color: '#fff1d6', intensity: 2.6, position: [4, 7, 5], target: [0, 0.7, 0] });
      scene.lights.add({ type: 'hemisphere', intensity: 0.35 });
      addGround(scene, { color: '#2a3446', roughness: 0.9, metalness: 0.05 });
      scene.objects.add({
        name: 'QA metal sphere',
        geometry: { type: 'sphere', radius: 0.9, widthSegments: 32, heightSegments: 16 },
        material: materials[2]!,
        position: [0, 0.9, 0],
      });
      const frame = await captureFrame(nx, canvas);
      assert(isNonBlank(frame.stats), 'The preset material frame is blank.');
      return finish(nx, {
        presets: [...presets],
        compiled: report.compiled,
        unsupported: report.unsupported,
        backend: report.backend,
        cacheEntries: nx.materials.snapshot().shaderCache.entries,
        image: summarizeFrame(frame.stats),
      });
    }),

  'shader/compiles-tsl-node-material': async (ctx) =>
    withEngine(ctx, {}, async (nx, canvas) => {
      const handle = createTslHandle(nx);
      assert(handle.custom && handle.type === 'custom', 'Custom TSL material handle metadata is wrong.');
      const report = await nx.materials.compile(handle);
      assert(report.backend === nx.backend, 'Compile report backend mismatch.');
      assert(report.compiled === 1 && report.unsupported === 0, `Unexpected TSL compile counts: ${String(report.compiled)} compiled, ${String(report.unsupported)} unsupported.`);
      const result = report.results[0];
      assert(result !== undefined && result.status === 'compiled' && result.type === 'custom', 'TSL NodeMaterial did not compile.');
      assert(result.cached === false, 'First TSL compile marked as cached.');
      const scene = nx.scenes.create({
        name: 'QA TSL scene',
        background: '#0b1220',
        environment: { preset: 'studio', intensity: 0.45 },
      });
      scene.cameras.add({ position: [0, 1.5, 4.4], lookAt: [0, 0.5, 0], fov: 45 });
      scene.lights.add({ type: 'directional', color: '#ffffff', intensity: 2.6, position: [3, 5, 4], target: [0, 0.5, 0] });
      scene.lights.add({ type: 'hemisphere', intensity: 0.4 });
      scene.objects.add({
        name: 'QA TSL box',
        geometry: { type: 'box', width: 1.7, height: 1.7, depth: 1.7 },
        material: handle,
        position: [0, 0.85, 0],
      });
      const frame = await captureFrame(nx, canvas);
      assert(isNonBlank(frame.stats), 'The TSL material frame is blank.');
      const left = averageRegion(frame.image, 170, 180, 6);
      const right = averageRegion(frame.image, 310, 180, 6);
      assert(left.r > left.b + 12, `TSL gradient is not red on the left (r=${left.r.toFixed(1)}, b=${left.b.toFixed(1)}).`);
      assert(right.b > right.r + 12, `TSL gradient is not cyan on the right (r=${right.r.toFixed(1)}, b=${right.b.toFixed(1)}).`);
      return finish(nx, {
        backend: nx.backend,
        status: result.status,
        type: result.type,
        cached: result.cached,
        leftColor: { r: round(left.r, 1), g: round(left.g, 1), b: round(left.b, 1) },
        rightColor: { r: round(right.r, 1), g: round(right.g, 1), b: round(right.b, 1) },
        image: summarizeFrame(frame.stats),
      });
    }),

  'shader/reports-unsupported-glsl': async (ctx) =>
    withEngine(ctx, {}, async (nx) => {
      const builtIn = nx.materials.create({ name: 'QA mixed compile built-in', color: '#c8c8c8' });
      const shader = createGlslHandle(nx);
      const report = await nx.materials.compile([builtIn, shader]);
      assert(report.backend === nx.backend, 'Compile report backend mismatch.');
      assert(report.compiled === 1 && report.unsupported === 1, `Mixed compile counts are wrong: ${String(report.compiled)} compiled, ${String(report.unsupported)} unsupported.`);
      const builtInResult = report.results.find((entry) => entry.materialId === builtIn.id);
      const shaderResult = report.results.find((entry) => entry.materialId === shader.id);
      assert(builtInResult?.status === 'compiled', 'Built-in material did not compile in a mixed report.');
      assert(shaderResult?.status === 'unsupported', 'GLSL ShaderMaterial was not reported unsupported.');
      const limit = shaderResult.limit ?? '';
      assert(limit.includes('ShaderMaterial') && limit.includes(nx.backend) && limit.includes('TSL NodeMaterial'), `Unsupported limit is incomplete: ${limit}`);
      const repeat = await nx.materials.compile(shader);
      assert(repeat.compiled === 0 && repeat.unsupported === 1 && repeat.results[0]?.cached === true, 'Repeated unsupported compile was not cached.');
      assert(
        nx.diagnostics.history().some((entry) => entry.code === 'MATERIAL_UNSUPPORTED' && entry.severity === 'warning'),
        'MATERIAL_UNSUPPORTED warning was not recorded.',
      );
      return finish(nx, {
        backend: nx.backend,
        compiled: report.compiled,
        unsupported: report.unsupported,
        limit,
        cachedOnRepeat: repeat.results[0]?.cached ?? null,
      });
    }),

  'shader/caches-compile-results': async (ctx) =>
    withEngine(ctx, {}, async (nx) => {
      const first = nx.materials.create({ name: 'QA cache material A', color: '#c8c8c8', roughness: 0.5 });
      const second = nx.materials.create({ preset: 'metal', name: 'QA cache material B' });
      const initial = await nx.materials.compile([first, second]);
      assert(initial.compiled === 2 && initial.unsupported === 0, 'Initial compile counts are wrong.');
      assert(initial.results.every((result) => result.cached === false), 'Initial compile already reported cache hits.');
      const before = nx.materials.snapshot().shaderCache;
      const repeated = await nx.materials.compile([first, second]);
      assert(repeated.compiled === 2 && repeated.unsupported === 0, 'Repeated compile counts are wrong.');
      assert(repeated.results.every((result) => result.cached === true), 'Repeated compile did not report cache hits.');
      const single = await nx.materials.compile(first);
      assert(single.results.length === 1 && single.results[0]?.cached === true, 'Single repeated compile did not hit the cache.');
      const after = nx.materials.snapshot().shaderCache;
      assert(after.backend === nx.backend, 'Shader cache backend mismatch.');
      assert(after.entries >= 2 && after.compiled >= 2, 'Shader cache does not contain the compiled materials.');
      assert(after.hits >= before.hits + 3, `Shader cache hit count did not increase by 3 (before ${String(before.hits)}, after ${String(after.hits)}).`);
      return finish(nx, {
        backend: after.backend,
        entries: after.entries,
        compiledEntries: after.compiled,
        unsupportedEntries: after.unsupported,
        hitsBefore: before.hits,
        hitsAfter: after.hits,
        initialCached: initial.results.map((result) => result.cached),
        repeatedCached: repeated.results.map((result) => result.cached),
      });
    }),
};

/* ------------------------------------------------------------------ */
/* Visual regression tests                                             */
/* ------------------------------------------------------------------ */

function buildVisualScene(nx: Nexus, caseName: string): Record<string, unknown> {
  switch (caseName) {
    case 'lighting': {
      disablePipelineEffects(nx);
      const scene = nx.scenes.create({
        name: 'QA visual lighting',
        background: '#0b1220',
        environment: { preset: 'studio', intensity: 0.35 },
      });
      scene.cameras.add({ position: [0, 2.9, 8.2], lookAt: [0, 0.85, 0], fov: 45 });
      scene.lights.add({
        type: 'directional',
        color: '#fff1d6',
        intensity: 3.0,
        position: [5, 8, 5],
        target: [0, 0.8, 0],
        castShadow: false,
      });
      scene.lights.add({ type: 'hemisphere', skyColor: '#bcd7ff', groundColor: '#1a2233', intensity: 0.35 });
      addGround(scene, { color: '#2a3446', roughness: 0.9, metalness: 0.05 });
      scene.objects.add({
        name: 'QA lighting sphere',
        geometry: { type: 'sphere', radius: 0.95, widthSegments: 32, heightSegments: 16 },
        material: { color: '#e8e2d8', roughness: 0.5, metalness: 0.08 },
        position: [0, 0.95, 0],
      });
      return {};
    }
    case 'shadows': {
      disablePipelineEffects(nx);
      const scene = nx.scenes.create({
        name: 'QA visual shadows',
        background: '#0b1220',
        environment: { preset: 'studio', intensity: 0.3 },
      });
      scene.cameras.add({ position: [0, 4.3, 9.4], lookAt: [0, 0.55, 0], fov: 45 });
      scene.lights.add({
        type: 'directional',
        color: '#fff1d6',
        intensity: 3.3,
        position: [5, 8, 4],
        target: [0, 0.4, 0],
        castShadow: true,
        shadowMapSize: 1024,
        shadowCameraSize: 8,
      });
      scene.lights.add({ type: 'hemisphere', intensity: 0.25 });
      addGround(scene, { color: '#52617a', roughness: 0.95, metalness: 0.02 });
      scene.objects.add({
        name: 'QA visual shadow box',
        geometry: { type: 'box', width: 1.4, height: 1.4, depth: 1.4 },
        material: { color: '#e2e8f0', roughness: 0.6, metalness: 0.05 },
        position: [0, 0.7, 0],
      });
      scene.objects.add({
        name: 'QA visual shadow small box',
        geometry: { type: 'box', width: 0.8, height: 0.8, depth: 0.8 },
        material: { color: '#d97706', roughness: 0.55, metalness: 0.1 },
        position: [1.5, 0.4, 0.4],
      });
      return {};
    }
    case 'materials': {
      disablePipelineEffects(nx);
      const scene = nx.scenes.create({
        name: 'QA visual materials',
        background: '#0b1220',
        environment: { preset: 'studio', intensity: 0.85 },
      });
      scene.cameras.add({ position: [0, 2.5, 7.6], lookAt: [0, 0.75, 0], fov: 45 });
      scene.lights.add({
        type: 'directional',
        color: '#fff4e0',
        intensity: 2.6,
        position: [4, 7, 5],
        target: [0, 0.6, 0],
        castShadow: false,
      });
      addGround(scene, { color: '#3b4556', roughness: 0.35, metalness: 0.45, size: 24 });
      scene.objects.add({
        name: 'QA metal sphere',
        geometry: { type: 'sphere', radius: 0.9, widthSegments: 32, heightSegments: 16 },
        material: { color: '#e8edf5', metalness: 1, roughness: 0.08 },
        position: [1.3, 0.9, 0.2],
      });
      scene.objects.add({
        name: 'QA matte sphere',
        geometry: { type: 'sphere', radius: 0.7, widthSegments: 32, heightSegments: 16 },
        material: { color: '#d9d4cc', metalness: 0, roughness: 0.95 },
        position: [-1.3, 0.7, 0.2],
      });
      scene.objects.add({
        name: 'QA glossy box',
        geometry: { type: 'box', width: 1.0, height: 1.0, depth: 1.0 },
        material: { color: '#9b4dff', roughness: 0.25, metalness: 0.05 },
        position: [-0.1, 0.5, -0.9],
        rotation: [0, 25, 0],
      });
      return {};
    }
    case 'colors': {
      disablePipelineEffects(nx);
      const scene = nx.scenes.create({
        name: 'QA visual colors',
        background: '#10131a',
        environment: { preset: 'studio', intensity: 0.25 },
      });
      scene.cameras.add({ position: [0, 2.4, 8.0], lookAt: [0, 0.8, 0], fov: 45 });
      scene.lights.add({
        type: 'directional',
        color: '#ffffff',
        intensity: 2.2,
        position: [3, 7, 5],
        target: [0, 0.8, 0],
        castShadow: false,
      });
      scene.lights.add({ type: 'hemisphere', intensity: 0.45 });
      addGround(scene, { color: '#232a36', roughness: 0.9, metalness: 0.05 });
      scene.objects.add({
        name: 'QA red box',
        geometry: { type: 'box', width: 1.2, height: 1.2, depth: 1.2 },
        material: { color: '#e63946', roughness: 0.6, metalness: 0.05 },
        position: [-2.1, 0.6, 0],
      });
      scene.objects.add({
        name: 'QA teal box',
        geometry: { type: 'box', width: 1.2, height: 1.2, depth: 1.2 },
        material: { color: '#2a9d8f', roughness: 0.6, metalness: 0.05 },
        position: [0, 0.6, 0],
      });
      scene.objects.add({
        name: 'QA blue box',
        geometry: { type: 'box', width: 1.2, height: 1.2, depth: 1.2 },
        material: { color: '#3a86ff', roughness: 0.6, metalness: 0.05 },
        position: [2.1, 0.6, 0],
      });
      scene.objects.add({
        name: 'QA white sphere',
        geometry: { type: 'sphere', radius: 0.42, widthSegments: 24, heightSegments: 12 },
        material: { color: '#f8fafc', roughness: 0.4, metalness: 0.05 },
        position: [0, 0.42, 1.4],
      });
      return {};
    }
    case 'geometry': {
      disablePipelineEffects(nx);
      const scene = nx.scenes.create({
        name: 'QA visual geometry',
        background: '#0b1220',
        environment: { preset: 'studio', intensity: 0.45 },
      });
      scene.cameras.add({ position: [0, 2.8, 8.4], lookAt: [0, 0.8, 0], fov: 45 });
      scene.lights.add({
        type: 'directional',
        color: '#fff1d6',
        intensity: 2.8,
        position: [5, 8, 5],
        target: [0, 0.7, 0],
        castShadow: false,
      });
      scene.lights.add({ type: 'hemisphere', intensity: 0.35 });
      addGround(scene, { color: '#2a3446', roughness: 0.9, metalness: 0.05 });
      scene.objects.add({
        name: 'QA geometry box',
        geometry: { type: 'box', width: 1.4, height: 1.4, depth: 1.4 },
        material: { color: '#6aa9ff', roughness: 0.5, metalness: 0.1 },
        position: [-1.8, 0.7, 0],
        rotation: [0, 20, 0],
      });
      scene.objects.add({
        name: 'QA geometry tall box',
        geometry: { type: 'box', width: 1.0, height: 1.6, depth: 1.0 },
        material: { color: '#ffaa66', roughness: 0.6, metalness: 0.05 },
        position: [1.9, 0.8, 0],
        rotation: [0, -28, 0],
      });
      scene.objects.add({
        name: 'QA geometry sphere',
        geometry: { type: 'sphere', radius: 0.85, widthSegments: 32, heightSegments: 16 },
        material: { color: '#8fd6b4', roughness: 0.45, metalness: 0.15 },
        position: [0, 0.85, 0.4],
      });
      return {};
    }
    case 'pipeline': {
      const scene = nx.scenes.create({
        name: 'QA visual pipeline',
        background: '#070a12',
        environment: { preset: 'studio', intensity: 0.5 },
      });
      scene.cameras.add({ position: [0, 2.6, 8.2], lookAt: [0, 0.9, 0], fov: 45 });
      scene.lights.add({
        type: 'directional',
        color: '#fff1d6',
        intensity: 2.4,
        position: [5, 8, 5],
        target: [0, 0.8, 0],
        castShadow: false,
      });
      scene.lights.add({ type: 'hemisphere', intensity: 0.3 });
      addGround(scene, { color: '#1e2838', roughness: 0.4, metalness: 0.3 });
      scene.objects.add({
        name: 'QA pipeline sphere',
        geometry: { type: 'sphere', radius: 0.95, widthSegments: 32, heightSegments: 16 },
        material: { color: '#c4b5fd', roughness: 0.3, metalness: 0.25 },
        position: [0, 0.95, 0],
      });
      scene.objects.add({
        name: 'QA pipeline orange glow',
        geometry: { type: 'sphere', radius: 0.3, widthSegments: 24, heightSegments: 12 },
        material: { color: '#050505', emissive: '#ffb347', emissiveIntensity: 5, roughness: 0.5 },
        position: [1.45, 1.55, 0.3],
      });
      scene.objects.add({
        name: 'QA pipeline blue glow',
        geometry: { type: 'sphere', radius: 0.24, widthSegments: 24, heightSegments: 12 },
        material: { color: '#050505', emissive: '#38bdf8', emissiveIntensity: 4.5, roughness: 0.5 },
        position: [-1.45, 1.35, 0.2],
      });
      scene.objects.add({
        name: 'QA pipeline pink box',
        geometry: { type: 'box', width: 0.8, height: 0.8, depth: 0.8 },
        material: { color: '#f472b6', roughness: 0.4, metalness: 0.1 },
        position: [1.4, 0.4, 0.9],
        rotation: [0, 20, 0],
      });
      nx.pipeline.configure({
        quality: 'medium',
        bloom: { strength: 1.1, radius: 0.6, threshold: 0.55 },
        vignette: { strength: 0.5, softness: 0.45 },
        colorGrading: { brightness: 1.05, contrast: 1.12, saturation: 1.25, temperature: 0.15, tint: 0 },
        antiAliasing: true,
        ao: false,
        ssr: false,
        gi: false,
        fog: false,
        dof: false,
      });
      const state = nx.pipeline.snapshot();
      return {
        pipeline: {
          quality: state.quality,
          bloomFallback: state.bloom.fallbackActive,
          vignetteEnabled: state.vignette.enabled,
          colorGradingEnabled: state.colorGrading.enabled,
          antiAliasingFallback: state.antiAliasing.fallbackActive,
        },
      };
    }
    default:
      throw new QaFailure(`Unknown visual case "${caseName}".`);
  }
}

function buildRecoveryScene(nx: Nexus): void {
  const scene = nx.scenes.create({
    name: 'QA recovery scene',
    background: '#0b1220',
    environment: { preset: 'studio', intensity: 0.5 },
  });
  scene.cameras.add({ position: [0, 3.2, 8.6], lookAt: [0, 0.8, 0], fov: 45 });
  scene.lights.add({
    type: 'directional',
    color: '#fff1d6',
    intensity: 2.8,
    position: [5, 8, 5],
    target: [0, 0.7, 0],
    castShadow: true,
    shadowMapSize: 1024,
  });
  scene.lights.add({ type: 'hemisphere', intensity: 0.35 });
  addGround(scene, { color: '#2a3446', roughness: 0.9, metalness: 0.05, size: 20 });
  scene.objects.add({
    name: 'QA recovery sphere',
    geometry: { type: 'sphere', radius: 0.9, widthSegments: 24, heightSegments: 12 },
    material: { color: '#6aa9ff', roughness: 0.45, metalness: 0.15 },
    position: [0, 0.9, 0],
  });
  scene.objects.add({
    name: 'QA recovery box',
    geometry: { type: 'box', width: 1, height: 1, depth: 1 },
    material: { color: '#ffaa66', roughness: 0.5 },
    position: [1.7, 0.5, 0.3],
  });
}

async function decodeReference(response: Response, caseName: string): Promise<ImageData> {
  let bitmap: ImageBitmap;
  try {
    const blob = await response.blob();
    bitmap = await createImageBitmap(blob);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new QaFailure(
      `Reference image for "${caseName}" could not be decoded: ${message}`,
      'Regenerate the reference images with --update-references.',
    );
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context2d = canvas.getContext('2d', { willReadFrequently: true });
    if (context2d === null) throw new QaFailure('A 2D canvas context is unavailable for reference decoding.');
    context2d.drawImage(bitmap, 0, 0);
    return context2d.getImageData(0, 0, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

async function runVisualCase(ctx: TestContext, caseName: string, file: string): Promise<TestOutput> {
  return withEngine(ctx, {}, async (nx, canvas) => {
    const extraDetails = buildVisualScene(nx, caseName);
    const frame = await captureFrame(nx, canvas);
    assert(
      frame.image.width === QA_VISUAL_WIDTH && frame.image.height === QA_VISUAL_HEIGHT,
      `Frame is ${String(frame.image.width)}x${String(frame.image.height)}; expected ${String(QA_VISUAL_WIDTH)}x${String(QA_VISUAL_HEIGHT)}.`,
    );
    assert(
      isNonBlank(frame.stats),
      `The "${caseName}" frame is blank (mean luma ${frame.stats.meanLuma.toFixed(2)}, variance ${frame.stats.variance.toFixed(2)}).`,
    );
    const thresholds = QA_COMPARE_THRESHOLDS;
    const referencePath = `${ctx.backend}/${file}`;
    const frameSummary = summarizeFrame(frame.stats);
    if (ctx.updateReferences) {
      const visual: QaVisualResult = {
        caseName,
        file,
        backend: ctx.backend,
        width: QA_VISUAL_WIDTH,
        height: QA_VISUAL_HEIGHT,
        updateRequested: true,
        reference: referencePath,
        referenceLoaded: false,
        updated: true,
        metrics: null,
        thresholds,
      };
      const outcome = finish(nx, { caseName, referencePath, updateRequested: true, image: frameSummary, ...extraDetails }, { visual });
      return {
        ...outcome,
        captures: [{ caseName, file, backend: ctx.backend, dataUrl: frame.dataUrl }],
      };
    }
    const visualBase = {
      caseName,
      file,
      backend: ctx.backend,
      width: QA_VISUAL_WIDTH,
      height: QA_VISUAL_HEIGHT,
      updateRequested: false,
      thresholds,
    };
    if (ctx.referencesBaseUrl === null) {
      const warning = { code: 'reference-unavailable', message: `No references URL is configured for "${caseName}".` };
      return {
        ...finish(
          nx,
          { caseName, referencePath, image: frameSummary, ...extraDetails },
          {
            status: 'skipped',
            message: warning.message,
            hint: 'Start the run with a references directory.',
            warnings: [warning],
            visual: { ...visualBase, reference: null, referenceLoaded: false, updated: false, metrics: null },
          },
        ),
      };
    }
    const url = `${ctx.referencesBaseUrl}${ctx.backend}/${file}`;
    let response: Response;
    try {
      response = await fetch(url, { cache: 'no-store' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new QaFailure(
        `Could not fetch the reference image for "${caseName}" from ${url}: ${message}`,
        'Check the references directory and try again.',
      );
    }
    if (response.status === 404) {
      const warning = {
        code: 'reference-missing',
        message: `No reference image for "${caseName}" on ${ctx.backend}: ${referencePath} is missing.`,
      };
      return {
        ...finish(
          nx,
          { caseName, referencePath, image: frameSummary, ...extraDetails },
          {
            status: 'skipped',
            message: warning.message,
            hint: `Run "nexus3d qa --suite visual --backend ${ctx.backend} --update-references" to create it.`,
            warnings: [warning],
            visual: { ...visualBase, reference: null, referenceLoaded: false, updated: false, metrics: null },
          },
        ),
      };
    }
    if (!response.ok) {
      throw new QaFailure(
        `Could not load the reference image for "${caseName}": HTTP ${String(response.status)}.`,
        'Regenerate the reference images with --update-references.',
      );
    }
    const reference = await decodeReference(response, caseName);
    let comparison: QaImageComparison;
    try {
      comparison = compareImages(reference, frame.image, thresholds);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new QaFailure(message, `Regenerate the ${ctx.backend} reference images with --update-references.`);
    }
    const visual: QaVisualResult = {
      ...visualBase,
      reference: referencePath,
      referenceLoaded: true,
      updated: false,
      metrics: comparison.metrics,
    };
    const details = {
      caseName,
      referencePath,
      image: frameSummary,
      metrics: comparison.metrics,
      thresholds,
      ...extraDetails,
    };
    if (!comparison.passed) {
      return finish(nx, details, {
        status: 'failed',
        message: `Visual regression for "${caseName}" on ${ctx.backend}: ${comparison.failures.join('; ')}.`,
        hint: `If the change is expected, run "nexus3d qa --suite visual --backend ${ctx.backend} --update-references" and review the new reference image.`,
        visual,
      });
    }
    return finish(nx, details, { visual });
  });
}

const VISUAL_TESTS: Readonly<Record<string, (ctx: TestContext) => Promise<TestOutput>>> = Object.fromEntries(
  QA_VISUAL_CASES.map((definition) => [
    `visual/${definition.caseName}`,
    async (ctx: TestContext) => runVisualCase(ctx, definition.caseName, definition.file),
  ]),
);

const TEST_IMPLEMENTATIONS: Readonly<Record<string, (ctx: TestContext) => Promise<TestOutput>>> = {
  ...RENDERING_TESTS,
  ...BACKEND_TESTS,
  ...SHADER_TESTS,
  ...VISUAL_TESTS,
};

async function runTest(
  definition: QaTestDefinition,
  ctx: TestContext,
): Promise<{ readonly result: QaHarnessTestResult; readonly captures: readonly QaVisualCapture[] }> {
  const startedAt = performance.now();
  let output: TestOutput = {};
  let captures: readonly QaVisualCapture[] = [];
  try {
    const implementation = TEST_IMPLEMENTATIONS[definition.id];
    if (implementation === undefined) throw new QaFailure(`No implementation exists for QA test "${definition.id}".`);
    output = await implementation(ctx);
    captures = output.captures ?? [];
  } catch (error) {
    const described = describeError(error);
    output = {
      ...output,
      status: 'failed',
      message: described.message,
      ...(described.hint !== undefined ? { hint: described.hint } : {}),
      errorCodes: [
        ...new Set([...(output.errorCodes ?? []), ...(described.code !== undefined ? [described.code] : [])]),
      ],
    };
  }
  const durationMs = performance.now() - startedAt;
  const status: QaTestStatus = output.status ?? 'passed';
  const result: QaHarnessTestResult = {
    id: definition.id,
    suite: definition.suite,
    name: definition.name,
    status,
    durationMs,
    ...(output.message !== undefined ? { message: output.message } : {}),
    ...(output.hint !== undefined ? { hint: output.hint } : {}),
    ...(output.details !== undefined ? { details: output.details } : {}),
    errorCodes: [...new Set(output.errorCodes ?? [])],
    warnings: output.warnings ?? [],
    ...(output.visual !== undefined ? { visual: output.visual } : {}),
  };
  return { result, captures };
}

async function run(options: QaHarnessRunOptions): Promise<QaHarnessResult> {
  const warnings: QaWarning[] = [];
  const environment: QaHarnessEnvironment = {
    userAgent: navigator.userAgent,
    cores: typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 0,
    devicePixelRatio: window.devicePixelRatio,
    viewport: { width: window.innerWidth, height: window.innerHeight },
  };
  const probe = await probeBackend(options.backend);
  const ctx: TestContext = {
    backend: probe.backend,
    requestedBackend: options.backend,
    updateReferences: options.updateReferences,
    referencesBaseUrl: options.referencesBaseUrl,
  };
  const tests: QaHarnessTestResult[] = [];
  const captures: QaVisualCapture[] = [];
  const selectedSuites = new Set(options.suites);
  for (const definition of QA_TEST_DEFINITIONS) {
    if (!selectedSuites.has(definition.suite)) continue;
    const { result, captures: testCaptures } = await runTest(definition, ctx);
    tests.push(result);
    captures.push(...testCaptures);
  }
  return {
    requestedBackend: options.backend,
    backend: probe.backend,
    fallbackReason: probe.fallbackReason,
    webgpuAvailable: probe.webgpuAvailable,
    webgl2Available: probe.webgl2Available,
    capabilities: probe.capabilities,
    environment,
    tests,
    captures,
    warnings,
  };
}

window.__nexusQa = { tests: QA_TEST_DEFINITIONS, run };
