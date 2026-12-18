import type { Backend } from '../core/types.js';
import type { MaterialCompileReport } from '../materials/types.js';
import type { EffectName, QualityPreset } from '../pipeline/types.js';
import type { NexusScene } from '../scene/types.js';

/** Action taken by the performance manager after a frame sample. */
export type PerformanceAction =
  | 'none'
  | 'quality-down'
  | 'quality-up'
  | 'resolution-down'
  | 'resolution-up'
  | 'memory-trim';

/** Frame-time, draw-call, triangle, and memory budget options. A value of 0 disables that limit. */
export interface PerformanceBudgetOptions {
  /** Maximum frame time in milliseconds. Range 0 to 1000. Default: 16.67. */
  frameMs?: number;
  /** Maximum draw calls per frame. Integer from 0 to 10000000. Default: 0 (off). */
  drawCalls?: number;
  /** Maximum triangles per frame. Integer from 0 to 1000000000. Default: 0 (off). */
  triangles?: number;
  /** Maximum total memory in bytes. Integer from 0 to 1000000000000000. Default: 0 (off). */
  memoryBytes?: number;
}

/** Fully resolved performance budget limits. */
export interface PerformanceBudgetState {
  /** Maximum frame time in milliseconds. 0 disables the limit. */
  readonly frameMs: number;
  /** Maximum draw calls per frame. 0 disables the limit. */
  readonly drawCalls: number;
  /** Maximum triangles per frame. 0 disables the limit. */
  readonly triangles: number;
  /** Maximum total memory in bytes. 0 disables the limit. */
  readonly memoryBytes: number;
}

/** Measured values compared with the performance budget. */
export interface PerformanceBudgetValues {
  /** Measured frame time in milliseconds. */
  readonly frameMs: number;
  /** Measured draw calls. */
  readonly drawCalls: number;
  /** Measured triangles. */
  readonly triangles: number;
  /** Measured total memory in bytes. */
  readonly memoryBytes: number;
}

/** Which budget limits were exceeded on a frame. */
export interface PerformanceBudgetViolations {
  /** True when the frame-time budget was exceeded. */
  readonly frameMs: boolean;
  /** True when the draw-call budget was exceeded. */
  readonly drawCalls: boolean;
  /** True when the triangle budget was exceeded. */
  readonly triangles: boolean;
  /** True when the memory budget was exceeded. */
  readonly memoryBytes: boolean;
}

/** Current budget comparison returned by `nx.performance.snapshot()`. */
export interface PerformanceBudgetStatus {
  /** True when no budget limit was exceeded. */
  readonly withinBudget: boolean;
  /** Which limits were exceeded. */
  readonly violations: PerformanceBudgetViolations;
  /** Measured values. */
  readonly actual: PerformanceBudgetValues;
  /** Configured limits. */
  readonly budget: PerformanceBudgetState;
}

/** Options for adaptive quality. */
export interface AdaptiveQualityOptions {
  /** Enable automatic quality changes. Default: false. */
  enabled?: boolean;
  /** Target frame time in milliseconds. Range 0.1 to 1000. Default: the frame budget or 16.67. */
  targetFrameMs?: number;
  /** Lowest quality preset adaptive mode may select. Default: `'low'`. */
  minQuality?: QualityPreset;
  /** Highest quality preset adaptive mode may select. Default: `'high'`. */
  maxQuality?: QualityPreset;
  /** Margin around the target that prevents rapid changes. Range 0 to 0.5. Default: 0.1. */
  hysteresis?: number;
  /** Slow frames needed before a downshift. Integer from 1 to 600. Default: 30. */
  downshiftFrames?: number;
  /** Fast frames needed before an upshift. Integer from 1 to 3600. Default: 90. */
  upshiftFrames?: number;
  /** Frames to wait after a change. Integer from 0 to 600. Default: 30. */
  cooldownFrames?: number;
}

/** Current adaptive quality settings and counters. */
export interface AdaptiveQualityState {
  /** True when automatic quality changes are enabled. */
  readonly enabled: boolean;
  /** Target frame time in milliseconds. */
  readonly targetFrameMs: number;
  /** Lowest quality preset adaptive mode may select. */
  readonly minQuality: QualityPreset;
  /** Highest quality preset adaptive mode may select. */
  readonly maxQuality: QualityPreset;
  /** Margin around the target that prevents rapid changes. */
  readonly hysteresis: number;
  /** Slow frames needed before a downshift. */
  readonly downshiftFrames: number;
  /** Fast frames needed before an upshift. */
  readonly upshiftFrames: number;
  /** Frames to wait after a change. */
  readonly cooldownFrames: number;
  /** Quality preset currently in use. */
  readonly quality: QualityPreset;
  /** Number of adaptive quality changes since the last reset. */
  readonly qualityChanges: number;
  /** Last adaptive action, or `'none'`. */
  readonly lastAction: PerformanceAction;
}

/** Options for dynamic resolution. */
export interface DynamicResolutionOptions {
  /** Enable automatic render-scale changes. Default: false. */
  enabled?: boolean;
  /** Target frame time in milliseconds. Range 0.1 to 1000. Default: the frame budget or 16.67. */
  targetFrameMs?: number;
  /** Lowest render scale. Range 0.25 to 1. Default: 0.5. */
  minScale?: number;
  /** Highest render scale. Range 0.25 to 1. Default: 1. */
  maxScale?: number;
  /** Render-scale change per step. Range 0.01 to 0.5. Default: 0.05. */
  step?: number;
  /** Margin around the target that prevents rapid changes. Range 0 to 0.5. Default: 0.1. */
  hysteresis?: number;
  /** Slow frames needed before a scale decrease. Integer from 1 to 600. Default: 20. */
  downshiftFrames?: number;
  /** Fast frames needed before a scale increase. Integer from 1 to 3600. Default: 60. */
  upshiftFrames?: number;
  /** Frames to wait after a change. Integer from 0 to 600. Default: 20. */
  cooldownFrames?: number;
}

/** Current dynamic resolution settings and counters. */
export interface DynamicResolutionState {
  /** True when automatic render-scale changes are enabled. */
  readonly enabled: boolean;
  /** Target frame time in milliseconds. */
  readonly targetFrameMs: number;
  /** Lowest render scale. */
  readonly minScale: number;
  /** Highest render scale. */
  readonly maxScale: number;
  /** Render-scale change per step. */
  readonly step: number;
  /** Margin around the target that prevents rapid changes. */
  readonly hysteresis: number;
  /** Slow frames needed before a scale decrease. */
  readonly downshiftFrames: number;
  /** Fast frames needed before a scale increase. */
  readonly upshiftFrames: number;
  /** Frames to wait after a change. */
  readonly cooldownFrames: number;
  /** Current render scale. */
  readonly scale: number;
  /** Effective pixel ratio: base pixel ratio multiplied by `scale`. */
  readonly effectivePixelRatio: number;
  /** Number of render-scale changes since the last reset. */
  readonly resolutionChanges: number;
}

/** Frame-time statistics collected by the performance manager. */
export interface PerformanceFrameStats {
  /** Number of frame samples since the last reset. */
  readonly samples: number;
  /** Average frame time in milliseconds. */
  readonly averageMs: number;
  /** Shortest frame time in milliseconds. */
  readonly minMs: number;
  /** Longest frame time in milliseconds. */
  readonly maxMs: number;
  /** 95th percentile frame time over the recent sample window, in milliseconds. */
  readonly p95Ms: number;
  /** Smoothed frame time in milliseconds. */
  readonly emaMs: number;
  /** Frames per second derived from the average frame time. */
  readonly fps: number;
}

/** Memory usage and enforcement counters. */
export interface PerformanceMemoryState {
  /** Total memory in bytes: renderer estimate plus asset cache plus pool storage. */
  readonly usedBytes: number;
  /** Configured memory limit in bytes. 0 means no limit. */
  readonly limitBytes: number;
  /** True when a memory limit is set and `usedBytes` is above it. */
  readonly overBudget: boolean;
  /** Renderer memory estimate in bytes. */
  readonly rendererBytes: number;
  /** Asset download cache size in bytes. */
  readonly cacheBytes: number;
  /** Pool free-list storage in bytes. */
  readonly poolBytes: number;
  /** Number of memory trims since the last reset. */
  readonly trims: number;
  /** Total bytes freed by memory trims since the last reset. */
  readonly freedBytes: number;
}

/** Summary of the last shader warm-up. */
export interface PerformanceWarmUpState {
  /** Number of warm-up runs since the last reset. */
  readonly runs: number;
  /** Duration of the last warm-up in milliseconds. */
  readonly lastDurationMs: number;
  /** Shader programs added by the last warm-up. */
  readonly lastProgramsAdded: number;
  /** Frames rendered by the last warm-up. */
  readonly lastFrames: number;
}

/** Performance counters since the last reset. */
export interface PerformanceCounters {
  /** Frames sampled. */
  readonly frames: number;
  /** Frames with at least one budget violation. */
  readonly budgetViolations: number;
  /** Adaptive quality changes. */
  readonly qualityChanges: number;
  /** Dynamic resolution changes. */
  readonly resolutionChanges: number;
  /** Memory trims. */
  readonly memoryTrims: number;
  /** Warm-up runs. */
  readonly warmUps: number;
}

/** Options for `nx.performance.configure()`. Omitted fields keep their values. */
export interface PerformanceOptions {
  /** Frame-time, draw-call, triangle, and memory budgets. */
  budget?: PerformanceBudgetOptions;
  /** Adaptive quality settings. */
  adaptive?: AdaptiveQualityOptions;
  /** Dynamic resolution settings. */
  dynamicResolution?: DynamicResolutionOptions;
}

/** Complete performance state returned by `nx.performance.snapshot()`. */
export interface PerformanceState {
  /** Current budget comparison. */
  readonly budget: PerformanceBudgetStatus;
  /** Adaptive quality settings and counters. */
  readonly adaptive: AdaptiveQualityState;
  /** Dynamic resolution settings and counters. */
  readonly dynamicResolution: DynamicResolutionState;
  /** Frame-time statistics. */
  readonly frame: PerformanceFrameStats;
  /** Memory usage and enforcement counters. */
  readonly memory: PerformanceMemoryState;
  /** Pool manager totals. */
  readonly pools: PoolManagerSnapshot;
  /** Warm-up summary. */
  readonly warmUp: PerformanceWarmUpState;
  /** Performance counters. */
  readonly counters: PerformanceCounters;
}

/** Options for `nx.performance.warmUp()`. */
export interface WarmUpOptions {
  /** Frames to render after compiling materials. Integer from 0 to 10. Default: 2. */
  frames?: number;
  /** Compile every live material before rendering. Default: true. */
  materials?: boolean;
  /** Render warm-up frames to compile pipeline shaders. Default: true. */
  pipeline?: boolean;
  /** Scene to warm up. Default: the active scene. */
  scene?: NexusScene;
}

/** Result of `nx.performance.warmUp()`. */
export interface WarmUpReport {
  /** Graphics backend used for warm-up. */
  readonly backend: Backend;
  /** Number of warm-up frames rendered. */
  readonly frames: number;
  /** Total warm-up duration in milliseconds. */
  readonly durationMs: number;
  /** Material compile report, or null when material compilation was skipped. */
  readonly materials: MaterialCompileReport | null;
  /** Shader programs before warm-up. */
  readonly programsBefore: number;
  /** Shader programs after warm-up. */
  readonly programsAfter: number;
  /** Programs added by warm-up. */
  readonly programsAdded: number;
  /** Uploaded geometries after warm-up. */
  readonly geometries: number;
  /** Uploaded textures after warm-up. */
  readonly textures: number;
  /** Live render targets after warm-up. */
  readonly renderTargets: number;
  /** Renderer memory estimate after warm-up, in bytes. */
  readonly totalBytes: number;
}

/** Options for `nx.performance.pools.create()`. */
export interface PoolOptions<T> {
  /** Display name. Default: a generated id. */
  name?: string;
  /** Creates a new item when the free list is empty. */
  create: () => T;
  /** Resets an item before it is stored in the free list. */
  reset?: (item: T) => void;
  /** Maximum number of free items kept. Integer from 0 to 100000. Default: 1024. */
  maxSize?: number;
  /** Free items created at pool creation. Integer from 0 to `maxSize`. Default: 0. */
  initialSize?: number;
  /** Estimated bytes per pooled item, used for memory accounting. Range 0 to 1000000000. Default: 0. */
  itemBytes?: number;
}

/** Snapshot of one object pool. */
export interface PoolSnapshot {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Maximum number of free items kept. */
  readonly maxSize: number;
  /** Items currently in the free list. */
  readonly available: number;
  /** Items currently acquired. */
  readonly inUse: number;
  /** Items created since pool creation. */
  readonly created: number;
  /** Total acquire calls. */
  readonly acquired: number;
  /** Total release calls. */
  readonly released: number;
  /** Acquires served from the free list. */
  readonly reused: number;
  /** Releases dropped because the free list was full. */
  readonly dropped: number;
  /** Items removed by trim or clear calls. */
  readonly trimmed: number;
  /** Estimated bytes held by free items. */
  readonly bytes: number;
  /** True after disposal. */
  readonly disposed: boolean;
}

/** A reusable object pool. */
export interface NexusPool<T> {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Maximum number of free items kept. */
  readonly maxSize: number;
  /** Items currently in the free list. */
  readonly available: number;
  /** Items currently acquired. */
  readonly inUse: number;
  /** Items created since pool creation. */
  readonly created: number;
  /** Total acquire calls. */
  readonly acquired: number;
  /** Total release calls. */
  readonly released: number;
  /** Acquires served from the free list. */
  readonly reused: number;
  /** Releases dropped because the free list was full. */
  readonly dropped: number;
  /** Items removed by trim or clear calls. */
  readonly trimmed: number;
  /** Estimated bytes held by free items. */
  readonly bytes: number;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Takes an item from the free list or creates one. */
  acquire(): T;
  /** Resets an acquired item and returns it to the free list when there is room. */
  release(item: T): void;
  /** Removes free items until at most `targetFree` remain. Returns the number removed. */
  trim(targetFree?: number): number;
  /** Removes every free item. */
  clear(): void;
  /** Returns a copy of the pool state. */
  snapshot(): PoolSnapshot;
  /** Clears the free list and marks the pool disposed. */
  dispose(): void;
}

/** Aggregate pool totals returned by `nx.performance.pools.snapshot()`. */
export interface PoolManagerSnapshot {
  /** Number of live pools. */
  readonly pools: number;
  /** Free items across all pools. */
  readonly available: number;
  /** Acquired items across all pools. */
  readonly inUse: number;
  /** Items created across all pools. */
  readonly created: number;
  /** Total acquire calls across all pools. */
  readonly acquired: number;
  /** Total release calls across all pools. */
  readonly released: number;
  /** Acquires served from free lists across all pools. */
  readonly reused: number;
  /** Items removed by trim or clear calls across all pools. */
  readonly trimmed: number;
  /** Estimated bytes held by free items across all pools. */
  readonly bytes: number;
}

/** Pool collection at `nx.performance.pools`. */
export interface PoolManagerApi {
  /** Creates a pool owned by the engine. */
  create<T>(options: PoolOptions<T>): NexusPool<T>;
  /** Returns a copy of all live pools. */
  list(): readonly NexusPool<unknown>[];
  /** Returns aggregate pool totals. */
  snapshot(): PoolManagerSnapshot;
  /** Clears every free list and returns the estimated bytes freed. */
  trimAll(): number;
}

/** How a performance metric value was obtained. */
export type PerformanceMetricKind = 'measured' | 'estimated' | 'unavailable';

/** One performance metric with its unit and how the value was obtained. */
export interface PerformanceMetric {
  /** Numeric value, or null when the metric is unavailable. */
  readonly value: number | null;
  /** True measurement, estimate, or unavailable. */
  readonly kind: PerformanceMetricKind;
  /** Unit of `value`: frames per second, milliseconds, item count, or bytes. */
  readonly unit: 'fps' | 'ms' | 'count' | 'bytes';
  /** Short description of where the value comes from. */
  readonly source: string;
}

/** State of optional GPU timestamp collection. */
export interface PerformanceGpuTimingSnapshot {
  /** True when the engine was created with `gpuTiming: true`. */
  readonly requested: boolean;
  /** True when a valid GPU timing sample was resolved. */
  readonly available: boolean;
  /** Last resolved GPU duration in milliseconds, or null. */
  readonly lastMs: number | null;
  /** Number of resolved GPU timing samples since the last reset. */
  readonly samples: number;
  /** Query source in use, or `'none'`. */
  readonly source: 'webgpu-timestamp-query' | 'webgl2-timer-query' | 'none';
  /** Why GPU timing is unavailable, or how the value was obtained. */
  readonly reason: string;
}

/** Frame metrics returned by `nx.performance.monitor()`. */
export interface PerformanceMonitorFrame {
  /** Number of frame samples since the last reset. */
  readonly samples: number;
  /** Frames per second derived from the average frame time. */
  readonly fps: PerformanceMetric;
  /** Average frame time in milliseconds. */
  readonly averageMs: PerformanceMetric;
  /** Shortest frame time in milliseconds. */
  readonly minMs: PerformanceMetric;
  /** Longest frame time in milliseconds. */
  readonly maxMs: PerformanceMetric;
  /** 95th percentile frame time in the recent sample window, in milliseconds. */
  readonly p95Ms: PerformanceMetric;
  /** Smoothed frame time in milliseconds. */
  readonly emaMs: PerformanceMetric;
  /** JavaScript side wall time of the last rendered frame in milliseconds. */
  readonly cpuLastMs: PerformanceMetric;
  /** Average JavaScript side wall time per rendered frame in milliseconds. */
  readonly cpuAverageMs: PerformanceMetric;
  /** Last resolved GPU frame duration in milliseconds. */
  readonly gpuMs: PerformanceMetric;
}

/** Scene metrics returned by `nx.performance.monitor()`. */
export interface PerformanceMonitorScene {
  /** Selected scene id, or null when no scene is selected. */
  readonly sceneId: string | null;
  /** Selected scene name, or null when no scene is selected. */
  readonly sceneName: string | null;
  /** Geometry objects in the selected scene. */
  readonly objects: PerformanceMetric;
  /** Visible geometry objects in the selected scene. */
  readonly visibleObjects: PerformanceMetric;
  /** Geometry objects that cast shadows. */
  readonly shadowCastingObjects: PerformanceMetric;
  /** Asset instances in the selected scene. */
  readonly instances: PerformanceMetric;
  /** Lights in the selected scene. */
  readonly lights: PerformanceMetric;
  /** Shadow-casting lights in the selected scene. */
  readonly shadowLights: PerformanceMetric;
  /** LOD groups in the selected scene. */
  readonly lodGroups: PerformanceMetric;
  /** Particle systems in the selected scene. */
  readonly particles: PerformanceMetric;
}

/** Renderer and pipeline metrics returned by `nx.performance.monitor()`. */
export interface PerformanceMonitorRendering {
  /** Draw calls in the last rendered frame. */
  readonly drawCalls: PerformanceMetric;
  /** Triangles in the last rendered frame. */
  readonly triangles: PerformanceMetric;
  /** Uploaded geometries reported by the renderer. */
  readonly geometries: PerformanceMetric;
  /** Uploaded textures reported by the renderer. */
  readonly textures: PerformanceMetric;
  /** Compiled shader programs reported by the renderer. */
  readonly programs: PerformanceMetric;
  /** Live render targets reported by the renderer. */
  readonly renderTargets: PerformanceMetric;
  /** Current pipeline quality preset. */
  readonly quality: QualityPreset;
  /** Enabled pipeline effects in render order. */
  readonly enabledEffects: readonly EffectName[];
  /** Enabled pipeline effects whose fallback path is active. */
  readonly fallbackEffects: readonly EffectName[];
}

/** Memory metrics returned by `nx.performance.monitor()`. Estimates are labeled `estimated`. */
export interface PerformanceMonitorMemory {
  /** Renderer memory estimate reported by Three.js. */
  readonly rendererBytes: PerformanceMetric;
  /** Texture memory estimate from live texture dimensions. */
  readonly textureBytes: PerformanceMetric;
  /** Geometry memory estimate from built-in geometry buffers in the selected scene. */
  readonly geometryBytes: PerformanceMetric;
  /** Asset download cache bytes. */
  readonly assetCacheBytes: PerformanceMetric;
  /** Pool free-list bytes from configured `itemBytes` values. */
  readonly poolBytes: PerformanceMetric;
  /** Renderer estimate plus asset cache plus pool bytes. */
  readonly totalBytes: PerformanceMetric;
}

/** Complete monitoring snapshot returned by `nx.performance.monitor()`. */
export interface PerformanceMonitorSnapshot {
  /** Active graphics backend. */
  readonly backend: Backend;
  /** Frame timing metrics and sample count. */
  readonly frame: PerformanceMonitorFrame;
  /** Selected scene metrics. */
  readonly scene: PerformanceMonitorScene;
  /** Renderer counters and pipeline state. */
  readonly rendering: PerformanceMonitorRendering;
  /** Memory measurements and estimates. */
  readonly memory: PerformanceMonitorMemory;
  /** GPU timing state. */
  readonly gpuTiming: PerformanceGpuTimingSnapshot;
}

/** Options for `nx.performance.monitor()`. */
export interface PerformanceMonitorOptions {
  /** Scene to inspect. Default: the active scene. */
  scene?: NexusScene;
}

/** Configurable limits used by `nx.performance.analyze()`. A value of 0 disables that check. */
export interface PerformanceThresholds {
  /** Frame-time target in milliseconds. Range 0 to 1000. Default: the configured frame budget, or 16.67. */
  frameMs?: number;
  /** Draw-call limit. Integer from 0 to 10000000. Default: 200. */
  drawCalls?: number;
  /** Triangle limit. Integer from 0 to 1000000000. Default: 1000000. */
  triangles?: number;
  /** Shadow-casting light limit. Integer from 0 to 1000. Default: 2. */
  shadowLights?: number;
  /** Total shadow-map pixel limit for shadow-casting lights. Integer from 0 to 1000000000000. Default: 4194304. */
  shadowMapPixels?: number;
  /** Enabled-effect limit for the expensive-shader check. Integer from 0 to 100. Default: 4. */
  effects?: number;
  /** Texture dimension in pixels at or above which a texture is large. Integer from 0 to 65536. Default: 2048. */
  largeTextureSize?: number;
  /** Total memory estimate limit in bytes. Integer from 0 to 1000000000000000. Default: 268435456. */
  memoryBytes?: number;
  /** Repeated visible objects with shared geometry and material before batching is suggested. Integer from 0 to 10000000. Default: 12. */
  unbatchedObjects?: number;
  /** Materials used by exactly one object before material reuse is suggested. Integer from 0 to 10000000. Default: 8. */
  singleUseMaterials?: number;
}

/** Fully resolved threshold values returned in an analysis report. */
export interface PerformanceThresholdsState {
  /** Frame-time target in milliseconds. 0 disables the check. */
  readonly frameMs: number;
  /** Draw-call limit. 0 disables the check. */
  readonly drawCalls: number;
  /** Triangle limit. 0 disables the check. */
  readonly triangles: number;
  /** Shadow-casting light limit. 0 disables the check. */
  readonly shadowLights: number;
  /** Total shadow-map pixel limit. 0 disables the check. */
  readonly shadowMapPixels: number;
  /** Enabled-effect limit. 0 disables the check. */
  readonly effects: number;
  /** Threshold texture dimension in pixels. 0 disables the check. */
  readonly largeTextureSize: number;
  /** Total memory limit in bytes. 0 disables the check. */
  readonly memoryBytes: number;
  /** Repeated-object count limit. 0 disables the check. */
  readonly unbatchedObjects: number;
  /** Single-use material count limit. 0 disables the check. */
  readonly singleUseMaterials: number;
}

/** Severity of a detected performance bottleneck. */
export type PerformanceBottleneckSeverity = 'warning' | 'critical';

/** Stable code of a detected performance bottleneck. */
export type PerformanceBottleneckCode =
  | 'frame-time-high'
  | 'excessive-draw-calls'
  | 'excessive-triangles'
  | 'unbatched-repeated-objects'
  | 'disabled-lod-groups'
  | 'unnecessary-object-rendering'
  | 'excessive-shadow-rendering'
  | 'expensive-shader-configuration'
  | 'large-textures'
  | 'excessive-resource-allocation'
  | 'unnecessary-material-changes';

/** A scalar or string-list value in bottleneck evidence. */
export type PerformanceEvidenceValue = string | number | boolean | null | readonly string[];

/** One detected performance problem with measured evidence. */
export interface PerformanceBottleneck {
  /** Stable bottleneck code. */
  readonly code: PerformanceBottleneckCode;
  /** Warning for a limit overrun; critical for a large or sustained overrun. */
  readonly severity: PerformanceBottleneckSeverity;
  /** One-line description of the finding. */
  readonly summary: string;
  /** Longer explanation of the cause and what to compare. */
  readonly detail: string;
  /** Measured or estimated values that support the finding. */
  readonly evidence: Readonly<Record<string, PerformanceEvidenceValue>>;
  /** Codes of the related optimization suggestions. */
  readonly suggestionCodes: readonly PerformanceSuggestionCode[];
}

/** Stable code of an optimization suggestion. */
export type PerformanceSuggestionCode =
  | 'enable-adaptive-quality'
  | 'enable-dynamic-resolution'
  | 'reduce-quality'
  | 'reduce-post-effects'
  | 'use-effect-fallback'
  | 'use-instancing'
  | 'use-batching'
  | 'enable-lod'
  | 'enable-culling'
  | 'reduce-geometry-detail'
  | 'reduce-shadow-casters'
  | 'reduce-shadow-map-size'
  | 'reduce-texture-size'
  | 'reuse-materials'
  | 'trim-resource-caches'
  | 'release-unused-resources'
  | 'measure-effect-cost';

/** Priority of an optimization suggestion. */
export type PerformanceSuggestionPriority = 'high' | 'medium' | 'low';

/** One actionable optimization suggestion. Suggestions are never applied automatically. */
export interface PerformanceSuggestion {
  /** Stable suggestion code. */
  readonly code: PerformanceSuggestionCode;
  /** Suggested order of work: high, medium, or low. */
  readonly priority: PerformanceSuggestionPriority;
  /** Short action title. */
  readonly title: string;
  /** What to change and why. */
  readonly detail: string;
  /** Existing APIs that can apply the change. */
  readonly apis: readonly string[];
  /** Always false: the engine never applies an optimization without an explicit call. */
  readonly automatic: false;
}

/** Options for `nx.performance.analyze()`. */
export interface PerformanceAnalysisOptions extends PerformanceMonitorOptions {
  /** Threshold overrides. Omitted fields use defaults derived from the frame budget. */
  thresholds?: PerformanceThresholds;
}

/** Counts in a performance analysis report. */
export interface PerformanceAnalysisSummary {
  /** Number of detected bottlenecks. */
  readonly bottlenecks: number;
  /** Number of unique suggestions. */
  readonly suggestions: number;
  /** Bottlenecks with warning severity. */
  readonly warnings: number;
  /** Bottlenecks with critical severity. */
  readonly critical: number;
  /** Highest bottleneck severity, or null when no bottleneck was found. */
  readonly highestSeverity: PerformanceBottleneckSeverity | null;
  /** Metrics with kind `measured`. */
  readonly measuredMetrics: number;
  /** Metrics with kind `estimated`. */
  readonly estimatedMetrics: number;
  /** Metrics with kind `unavailable`. */
  readonly unavailableMetrics: number;
}

/** Result of `nx.performance.analyze()`. Read-only; makes no rendering changes. */
export interface PerformanceAnalysisReport {
  /** Active graphics backend. */
  readonly backend: Backend;
  /** Current pipeline quality preset. */
  readonly quality: QualityPreset;
  /** Selected scene id, or null when no scene is selected. */
  readonly sceneId: string | null;
  /** Monitoring snapshot used by the detectors. */
  readonly metrics: PerformanceMonitorSnapshot;
  /** Thresholds used by the detectors. */
  readonly thresholds: PerformanceThresholdsState;
  /** Detected bottlenecks in deterministic order. */
  readonly bottlenecks: readonly PerformanceBottleneck[];
  /** Unique actionable suggestions derived from the bottlenecks. */
  readonly suggestions: readonly PerformanceSuggestion[];
  /** Counts and highest severity. */
  readonly summary: PerformanceAnalysisSummary;
}

/** The public performance surface at `nx.performance`. */
export interface PerformanceApi {
  /** Object pools owned by the engine. */
  readonly pools: PoolManagerApi;
  /** Changes budget, adaptive quality, or dynamic resolution settings. Omitted fields keep their values. */
  configure(options: PerformanceOptions): this;
  /** Returns a copy of the current performance state. */
  snapshot(): PerformanceState;
  /** Returns measured and estimated monitoring metrics for the engine and a scene. Does not change engine state. */
  monitor(options?: PerformanceMonitorOptions): PerformanceMonitorSnapshot;
  /** Detects bottlenecks and returns actionable suggestions. Read-only; never applies an optimization. */
  analyze(options?: PerformanceAnalysisOptions): PerformanceAnalysisReport;
  /** Resolves the latest GPU timestamp query when `gpuTiming` is enabled. */
  sampleGpuTiming(): Promise<PerformanceGpuTimingSnapshot>;
  /** Compiles materials and renders warm-up frames before the first visible frame. */
  warmUp(options?: WarmUpOptions): Promise<WarmUpReport>;
  /** Trims asset caches and pool free lists. Returns the estimated bytes freed. */
  trimMemory(): number;
  /** Resets frame statistics, counters, CPU samples, and GPU timing samples. Settings, quality, and render scale stay unchanged. */
  resetStats(): this;
}
