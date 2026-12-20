import type { PerspectiveCamera, Scene as ThreeScene } from 'three';
import { NexusError } from '../core/errors.js';
import type { Backend, NexusEventMap } from '../core/types.js';
import type { MaterialCompileReport } from '../materials/types.js';
import type { PipelineState, QualityPreset } from '../pipeline/types.js';
import type { NexusScene } from '../scene/types.js';
import type { NexusTexture } from '../textures/types.js';
import { PerformanceController } from './PerformanceController.js';
import type { ControllerAction } from './PerformanceController.js';
import { PoolManager } from './PoolManager.js';
import {
  analyzePerformance,
  buildPerformanceMonitorSnapshot,
  type PerformanceRendererSnapshot,
  type PerformanceSceneState,
  type PerformanceWorldCullingState,
} from './intelligence.js';
import type {
  PerformanceAction,
  PerformanceAnalysisOptions,
  PerformanceAnalysisReport,
  PerformanceApi,
  PerformanceBudgetStatus,
  PerformanceBudgetValues,
  PerformanceBudgetViolations,
  PerformanceCounters,
  PerformanceGpuTimingSnapshot,
  PerformanceMemoryState,
  PerformanceMonitorOptions,
  PerformanceMonitorSnapshot,
  PerformanceOptions,
  PerformanceState,
  PerformanceWarmUpState,
  PoolManagerApi,
  WarmUpOptions,
  WarmUpReport,
} from './types.js';
import {
  resolveAnalysisOptions,
  resolveMonitorOptions,
  resolvePerformanceThresholds,
  resolveWarmUpOptions,
  updatePerformanceOptions,
  type ResolvedPerformanceOptions,
} from './validation.js';

/** Renderer counters read by the performance manager. */
export type PerformanceRendererInfo = PerformanceRendererSnapshot;

/** Scene and camera used for one warm-up frame. */
export interface PerformanceWarmUpTarget {
  scene: ThreeScene;
  camera: PerspectiveCamera;
  sceneHandle: NexusScene;
}

/** Engine services used by the performance manager. */
export interface PerformanceAdapter {
  getRendererInfo(): PerformanceRendererInfo;
  getBackend(): Backend;
  getBasePixelRatio(): number;
  setRenderPixelRatio(pixelRatio: number): void;
  getPipelineQuality(): QualityPreset;
  setPipelineQuality(quality: QualityPreset): void;
  compileMaterials(): Promise<MaterialCompileReport>;
  resolveWarmUpTarget(scene?: NexusScene): PerformanceWarmUpTarget;
  renderWarmUpFrame(target: PerformanceWarmUpTarget): void;
  getAssetCacheBytes(): number;
  trimAssetCache(): number;
  emitBudget(payload: NexusEventMap['budget']): void;
  emitQualityChange(payload: NexusEventMap['qualitychange']): void;
  isEngineDisposed(): boolean;
  getShadowsEnabled(): boolean;
  getPipelineState(): PipelineState;
  getPerformanceScene(scene?: NexusScene): PerformanceSceneState | null;
  getWorldCulling(sceneId: string): readonly PerformanceWorldCullingState[];
  getTextures(): readonly NexusTexture[];
  isGpuTimingRequested(): boolean;
  resolveGpuTiming(): Promise<number | null>;
}

const QUALITY_ORDER: readonly QualityPreset[] = ['low', 'medium', 'high', 'ultra', 'cinematic'];

function qualityIndex(quality: QualityPreset): number {
  const index = QUALITY_ORDER.indexOf(quality);
  return index < 0 ? QUALITY_ORDER.length - 1 : index;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** Owns budget checks, adaptive quality, dynamic resolution, pools, and warm-up. */
export class PerformanceManager implements PerformanceApi {
  readonly pools: PoolManagerApi;
  private readonly adapter: PerformanceAdapter;
  private readonly controller: PerformanceController;
  private readonly poolManager: PoolManager;
  private config: ResolvedPerformanceOptions;
  private frames = 0;
  private budgetViolations = 0;
  private memoryTrims = 0;
  private freedBytes = 0;
  private warmUpRuns = 0;
  private lastWarmUpDurationMs = 0;
  private lastWarmUpProgramsAdded = 0;
  private lastWarmUpFrames = 0;
  private cpuSamples = 0;
  private cpuSumMs = 0;
  private cpuLastMs = 0;
  private gpuTimingLastMs: number | null = null;
  private gpuTimingSamples = 0;
  private gpuTimingAttempts = 0;
  private disposedFlag = false;

  constructor(config: ResolvedPerformanceOptions, adapter: PerformanceAdapter) {
    this.config = config;
    this.adapter = adapter;
    this.controller = new PerformanceController(config, adapter.getPipelineQuality());
    this.poolManager = new PoolManager(
      () => this.disposedFlag || this.adapter.isEngineDisposed(),
    );
    this.pools = this.poolManager;
  }

  configure(options: PerformanceOptions): this {
    this.assertAlive();
    const next = updatePerformanceOptions(this.config, options, 'performance');
    const change = this.controller.configure(next, this.adapter.getPipelineQuality());
    this.config = next;
    const qualityChanged = change.quality !== change.previousQuality;
    const scaleChanged = change.renderScale !== change.previousRenderScale;
    if (qualityChanged) {
      this.adapter.setPipelineQuality(change.quality);
    }
    if (scaleChanged) {
      this.adapter.setRenderPixelRatio(this.adapter.getBasePixelRatio() * change.renderScale);
    }
    if (qualityChanged || scaleChanged) {
      let action: PerformanceAction;
      if (scaleChanged) {
        action = change.renderScale < change.previousRenderScale ? 'resolution-down' : 'resolution-up';
      } else {
        action =
          qualityIndex(change.quality) > qualityIndex(change.previousQuality)
            ? 'quality-up'
            : 'quality-down';
      }
      this.adapter.emitQualityChange({
        action,
        previousQuality: change.previousQuality,
        quality: change.quality,
        previousScale: change.previousRenderScale,
        scale: change.renderScale,
        pixelRatio: this.adapter.getBasePixelRatio() * change.renderScale,
      });
    }
    return this;
  }

  monitor(options?: PerformanceMonitorOptions): PerformanceMonitorSnapshot {
    this.assertAlive();
    const resolved = resolveMonitorOptions(options);
    const scene = this.adapter.getPerformanceScene(resolved.scene);
    return this.buildMonitorSnapshot(scene);
  }

  analyze(options?: PerformanceAnalysisOptions): PerformanceAnalysisReport {
    this.assertAlive();
    const resolved = resolveAnalysisOptions(options);
    const scene = this.adapter.getPerformanceScene(resolved.scene);
    const thresholds = resolvePerformanceThresholds(
      resolved.thresholds,
      this.config.budget.frameMs,
    );
    const pipeline = this.adapter.getPipelineState();
    const textures = this.adapter.getTextures();
    const metrics = this.buildMonitorSnapshot(scene, pipeline, textures);
    return analyzePerformance({
      metrics,
      pipeline,
      shadowsEnabled: this.adapter.getShadowsEnabled(),
      adaptiveEnabled: this.config.adaptive.enabled,
      dynamicResolutionEnabled: this.config.dynamicResolution.enabled,
      scene,
      worldCulling: scene === null ? [] : this.adapter.getWorldCulling(scene.sceneId),
      textures,
      thresholds,
    });
  }

  async sampleGpuTiming(): Promise<PerformanceGpuTimingSnapshot> {
    this.assertAlive();
    if (!this.adapter.isGpuTimingRequested()) return this.gpuTimingSnapshot();
    let value: number | null = null;
    try {
      value = await this.adapter.resolveGpuTiming();
    } catch {
      value = null;
    }
    this.assertAlive();
    this.gpuTimingAttempts += 1;
    if (value !== null && Number.isFinite(value) && value >= 0) {
      this.gpuTimingSamples += 1;
      this.gpuTimingLastMs = value;
    }
    return this.gpuTimingSnapshot();
  }

  snapshot(): PerformanceState {
    const base = this.adapter.getBasePixelRatio();
    const scale = this.controller.getRenderScale();
    const info = this.adapter.getRendererInfo();
    const cacheBytes = this.adapter.getAssetCacheBytes();
    const poolBytes = this.poolManager.snapshot().bytes;
    const usedBytes = info.totalBytes + cacheBytes + poolBytes;
    const limitBytes = this.config.budget.memoryBytes;
    const memory: PerformanceMemoryState = {
      usedBytes,
      limitBytes,
      overBudget: limitBytes > 0 && usedBytes > limitBytes,
      rendererBytes: info.totalBytes,
      cacheBytes,
      poolBytes,
      trims: this.memoryTrims,
      freedBytes: this.freedBytes,
    };
    const adaptive = this.config.adaptive;
    const dynamic = this.config.dynamicResolution;
    const warmUp: PerformanceWarmUpState = {
      runs: this.warmUpRuns,
      lastDurationMs: this.lastWarmUpDurationMs,
      lastProgramsAdded: this.lastWarmUpProgramsAdded,
      lastFrames: this.lastWarmUpFrames,
    };
    const counters: PerformanceCounters = {
      frames: this.frames,
      budgetViolations: this.budgetViolations,
      qualityChanges: this.controller.getQualityChanges(),
      resolutionChanges: this.controller.getResolutionChanges(),
      memoryTrims: this.memoryTrims,
      warmUps: this.warmUpRuns,
    };
    return {
      budget: this.computeBudget(this.controller.getLastFrameMs()),
      adaptive: {
        ...adaptive,
        quality: this.controller.getQuality(),
        qualityChanges: this.controller.getQualityChanges(),
        lastAction: this.controller.getLastAction(),
      },
      dynamicResolution: {
        ...dynamic,
        scale,
        effectivePixelRatio: base * scale,
        resolutionChanges: this.controller.getResolutionChanges(),
      },
      frame: this.controller.frameStats(),
      memory,
      pools: this.poolManager.snapshot(),
      warmUp,
      counters,
    };
  }

  async warmUp(options?: WarmUpOptions): Promise<WarmUpReport> {
    this.assertAlive();
    const resolved = resolveWarmUpOptions(options);
    const target = this.adapter.resolveWarmUpTarget(resolved.scene);
    const start = now();
    const before = this.adapter.getRendererInfo();
    let materials: MaterialCompileReport | null = null;
    if (resolved.materials) {
      materials = await this.adapter.compileMaterials();
    }
    this.assertAlive();
    // Re-resolve after the await so a scene or camera disposed during compilation is rejected.
    const currentTarget = resolved.materials
      ? this.adapter.resolveWarmUpTarget(target.sceneHandle)
      : target;
    let frames = 0;
    if (resolved.pipeline) {
      for (let index = 0; index < resolved.frames; index += 1) {
        this.adapter.renderWarmUpFrame(currentTarget);
        frames += 1;
      }
    }
    const durationMs = round(now() - start, 2);
    const after = this.adapter.getRendererInfo();
    const programsAdded = Math.max(0, after.programs - before.programs);
    this.warmUpRuns += 1;
    this.lastWarmUpDurationMs = durationMs;
    this.lastWarmUpProgramsAdded = programsAdded;
    this.lastWarmUpFrames = frames;
    return {
      backend: this.adapter.getBackend(),
      frames,
      durationMs,
      materials,
      programsBefore: before.programs,
      programsAfter: after.programs,
      programsAdded,
      geometries: after.geometries,
      textures: after.textures,
      renderTargets: after.renderTargets,
      totalBytes: after.totalBytes,
    };
  }

  trimMemory(): number {
    this.assertAlive();
    return this.trimMemoryInternal();
  }

  resetStats(): this {
    this.assertAlive();
    this.controller.resetStats();
    this.frames = 0;
    this.budgetViolations = 0;
    this.memoryTrims = 0;
    this.freedBytes = 0;
    this.warmUpRuns = 0;
    this.lastWarmUpDurationMs = 0;
    this.lastWarmUpProgramsAdded = 0;
    this.lastWarmUpFrames = 0;
    this.cpuSamples = 0;
    this.cpuSumMs = 0;
    this.cpuLastMs = 0;
    this.gpuTimingLastMs = null;
    this.gpuTimingSamples = 0;
    this.gpuTimingAttempts = 0;
    return this;
  }

  /** @internal Records one rendered frame and applies adaptive and budget rules. */
  sampleFrame(frameMs: number, frameNumber: number, cpuMs?: number): void {
    if (this.disposedFlag) return;
    this.frames += 1;
    if (cpuMs !== undefined && Number.isFinite(cpuMs) && cpuMs >= 0) {
      this.cpuSamples += 1;
      this.cpuSumMs += cpuMs;
      this.cpuLastMs = cpuMs;
    }
    this.controller.syncQuality(this.adapter.getPipelineQuality());
    const action = this.controller.sample(frameMs);
    let eventAction: PerformanceAction = 'none';
    if (action !== null) {
      this.applyAction(action);
      eventAction = action.action;
    }
    const budget = this.computeBudget(frameMs);
    const violated =
      budget.violations.frameMs ||
      budget.violations.drawCalls ||
      budget.violations.triangles ||
      budget.violations.memoryBytes;
    if (!violated) return;
    this.budgetViolations += 1;
    let trimmed = 0;
    if (budget.violations.memoryBytes) {
      trimmed = this.trimMemoryInternal();
    }
    if (eventAction === 'none' && trimmed > 0) eventAction = 'memory-trim';
    this.adapter.emitBudget({
      frame: frameNumber,
      actual: budget.actual,
      budget: budget.budget,
      violations: budget.violations,
      action: eventAction,
    });
  }

  /** @internal Returns the pixel ratio after dynamic resolution scaling. */
  getEffectivePixelRatio(): number {
    return this.adapter.getBasePixelRatio() * this.controller.getRenderScale();
  }

  /** @internal Disposes every pool and reports failures. */
  disposeAll(): NexusError[] {
    if (this.disposedFlag) return [];
    this.disposedFlag = true;
    return this.poolManager.disposeAll();
  }

  private buildMonitorSnapshot(
    scene: PerformanceSceneState | null,
    pipeline: PipelineState = this.adapter.getPipelineState(),
    textures: readonly NexusTexture[] = this.adapter.getTextures(),
  ): PerformanceMonitorSnapshot {
    const cpu = {
      samples: this.cpuSamples,
      lastMs: round(this.cpuLastMs, 2),
      averageMs: this.cpuSamples > 0 ? round(this.cpuSumMs / this.cpuSamples, 2) : 0,
    };
    return buildPerformanceMonitorSnapshot({
      backend: this.adapter.getBackend(),
      state: this.snapshot(),
      renderer: this.adapter.getRendererInfo(),
      cpu,
      gpuTiming: this.gpuTimingSnapshot(),
      pipeline,
      scene,
      textures,
    });
  }

  private gpuTimingSnapshot(): PerformanceGpuTimingSnapshot {
    const requested = this.adapter.isGpuTimingRequested();
    if (!requested) {
      return {
        requested: false,
        available: false,
        lastMs: null,
        samples: 0,
        source: 'none',
        reason:
          'GPU timing is disabled. Set gpuTiming: true in createNexus() to enable timestamp queries.',
      };
    }
    if (this.gpuTimingSamples > 0 && this.gpuTimingLastMs !== null) {
      const backend = this.adapter.getBackend();
      const source = backend === 'webgpu' ? 'webgpu-timestamp-query' : 'webgl2-timer-query';
      return {
        requested: true,
        available: true,
        lastMs: round(this.gpuTimingLastMs, 3),
        samples: this.gpuTimingSamples,
        source,
        reason:
          backend === 'webgpu'
            ? 'Resolved from WebGPU timestamp queries.'
            : 'Resolved from WebGL2 EXT_disjoint_timer_query_webgl2.',
      };
    }
    return {
      requested: true,
      available: false,
      lastMs: null,
      samples: 0,
      source: 'none',
      reason:
        this.gpuTimingAttempts > 0
          ? 'GPU timestamp queries returned no value. The backend or device may not support timestamp queries.'
          : 'No GPU timing sample yet. Render a frame and call nx.performance.sampleGpuTiming().',
    };
  }

  private applyAction(action: ControllerAction): void {
    if (action.action === 'resolution-down' || action.action === 'resolution-up') {
      this.adapter.setRenderPixelRatio(this.adapter.getBasePixelRatio() * action.renderScale);
    } else if (action.action === 'quality-down' || action.action === 'quality-up') {
      this.adapter.setPipelineQuality(action.quality);
    }
    this.adapter.emitQualityChange({
      action: action.action,
      previousQuality: action.previousQuality,
      quality: action.quality,
      previousScale: action.previousRenderScale,
      scale: action.renderScale,
      pixelRatio: this.adapter.getBasePixelRatio() * action.renderScale,
    });
  }

  private computeBudget(frameMs: number): PerformanceBudgetStatus {
    const info = this.adapter.getRendererInfo();
    const cacheBytes = this.adapter.getAssetCacheBytes();
    const poolBytes = this.poolManager.snapshot().bytes;
    const actual: PerformanceBudgetValues = {
      frameMs: round(Math.max(0, frameMs), 2),
      drawCalls: info.drawCalls,
      triangles: info.triangles,
      memoryBytes: info.totalBytes + cacheBytes + poolBytes,
    };
    const budget = this.config.budget;
    const violations: PerformanceBudgetViolations = {
      frameMs: budget.frameMs > 0 && actual.frameMs > budget.frameMs,
      drawCalls: budget.drawCalls > 0 && actual.drawCalls > budget.drawCalls,
      triangles: budget.triangles > 0 && actual.triangles > budget.triangles,
      memoryBytes: budget.memoryBytes > 0 && actual.memoryBytes > budget.memoryBytes,
    };
    return {
      withinBudget: !(
        violations.frameMs ||
        violations.drawCalls ||
        violations.triangles ||
        violations.memoryBytes
      ),
      violations,
      actual,
      budget: { ...budget },
    };
  }

  private trimMemoryInternal(): number {
    const cacheFreed = Math.max(0, this.adapter.trimAssetCache());
    const poolFreed = Math.max(0, this.poolManager.trimAll());
    const freed = cacheFreed + poolFreed;
    this.memoryTrims += 1;
    this.freedBytes += freed;
    return freed;
  }

  private assertAlive(): void {
    if (this.disposedFlag || this.adapter.isEngineDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
  }
}
