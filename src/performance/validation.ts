import {
  assertRecord,
  invalid,
  readBoolean,
  readEnum,
  readNumber,
  readOptionalFunction,
  readOptionalString,
} from '../core/readers.js';
import { QUALITY_PRESET_NAMES } from '../pipeline/quality.js';
import type { QualityPreset } from '../pipeline/types.js';
import type { NexusScene } from '../scene/types.js';
import type {
  AdaptiveQualityOptions,
  DynamicResolutionOptions,
  PerformanceBudgetOptions,
  PerformanceOptions,
  PerformanceThresholds,
  PerformanceThresholdsState,
  PoolOptions,
  WarmUpOptions,
} from './types.js';

/** Fully resolved performance budget limits. */
export interface ResolvedPerformanceBudget {
  frameMs: number;
  drawCalls: number;
  triangles: number;
  memoryBytes: number;
}

/** Fully resolved adaptive quality settings. */
export interface ResolvedAdaptiveQuality {
  enabled: boolean;
  targetFrameMs: number;
  minQuality: QualityPreset;
  maxQuality: QualityPreset;
  hysteresis: number;
  downshiftFrames: number;
  upshiftFrames: number;
  cooldownFrames: number;
}

/** Fully resolved dynamic resolution settings. */
export interface ResolvedDynamicResolution {
  enabled: boolean;
  targetFrameMs: number;
  minScale: number;
  maxScale: number;
  step: number;
  hysteresis: number;
  downshiftFrames: number;
  upshiftFrames: number;
  cooldownFrames: number;
}

/** Fully resolved performance options. */
export interface ResolvedPerformanceOptions {
  budget: ResolvedPerformanceBudget;
  adaptive: ResolvedAdaptiveQuality;
  dynamicResolution: ResolvedDynamicResolution;
}

/** Fully resolved analysis thresholds. */
export type ResolvedPerformanceThresholds = PerformanceThresholdsState;

/** Resolved scene option for `monitor()` or `analyze()`. */
export interface ResolvedMonitorOptions {
  scene?: NexusScene;
}

/** Resolved options for `analyze()`. */
export interface ResolvedAnalysisOptions extends ResolvedMonitorOptions {
  thresholds?: unknown;
}

/** Fully resolved warm-up options. */
export interface ResolvedWarmUpOptions {
  frames: number;
  materials: boolean;
  pipeline: boolean;
  scene?: NexusScene;
}

/** Fully resolved pool options. */
export interface ResolvedPoolOptions<T> {
  name?: string;
  create: () => T;
  reset?: (item: T) => void;
  maxSize: number;
  initialSize: number;
  itemBytes: number;
}

const DEFAULT_BUDGET: ResolvedPerformanceBudget = {
  frameMs: 16.67,
  drawCalls: 0,
  triangles: 0,
  memoryBytes: 0,
};

function defaultTarget(budget: ResolvedPerformanceBudget): number {
  return budget.frameMs > 0 ? budget.frameMs : 16.67;
}

function defaultAdaptive(budget: ResolvedPerformanceBudget): ResolvedAdaptiveQuality {
  return {
    enabled: false,
    targetFrameMs: defaultTarget(budget),
    minQuality: 'low',
    maxQuality: 'high',
    hysteresis: 0.1,
    downshiftFrames: 30,
    upshiftFrames: 90,
    cooldownFrames: 30,
  };
}

function defaultDynamicResolution(budget: ResolvedPerformanceBudget): ResolvedDynamicResolution {
  return {
    enabled: false,
    targetFrameMs: defaultTarget(budget),
    minScale: 0.5,
    maxScale: 1,
    step: 0.05,
    hysteresis: 0.1,
    downshiftFrames: 20,
    upshiftFrames: 60,
    cooldownFrames: 20,
  };
}

function cloneBudget(budget: ResolvedPerformanceBudget): ResolvedPerformanceBudget {
  return { ...budget };
}

function cloneAdaptive(adaptive: ResolvedAdaptiveQuality): ResolvedAdaptiveQuality {
  return { ...adaptive };
}

function cloneDynamic(dynamic: ResolvedDynamicResolution): ResolvedDynamicResolution {
  return { ...dynamic };
}

function readBudget(
  value: unknown,
  path: string,
  base: ResolvedPerformanceBudget,
): ResolvedPerformanceBudget {
  const record = assertRecord(value, path);
  return {
    frameMs: readNumber(record.frameMs, `${path}.frameMs`, {
      fallback: base.frameMs,
      min: 0,
      max: 1000,
    }),
    drawCalls: readNumber(record.drawCalls, `${path}.drawCalls`, {
      fallback: base.drawCalls,
      min: 0,
      max: 10_000_000,
      integer: true,
    }),
    triangles: readNumber(record.triangles, `${path}.triangles`, {
      fallback: base.triangles,
      min: 0,
      max: 1_000_000_000,
      integer: true,
    }),
    memoryBytes: readNumber(record.memoryBytes, `${path}.memoryBytes`, {
      fallback: base.memoryBytes,
      min: 0,
      max: 1_000_000_000_000_000,
      integer: true,
    }),
  };
}

function readAdaptive(
  value: unknown,
  path: string,
  base: ResolvedAdaptiveQuality,
): ResolvedAdaptiveQuality {
  const record = assertRecord(value, path);
  const minQuality = readEnum<QualityPreset>(
    record.minQuality,
    `${path}.minQuality`,
    QUALITY_PRESET_NAMES,
    base.minQuality,
  );
  const maxQuality = readEnum<QualityPreset>(
    record.maxQuality,
    `${path}.maxQuality`,
    QUALITY_PRESET_NAMES,
    base.maxQuality,
  );
  if (QUALITY_PRESET_NAMES.indexOf(minQuality) > QUALITY_PRESET_NAMES.indexOf(maxQuality)) {
    throw invalid(
      `${path}.minQuality`,
      `${path}.minQuality must not be higher than ${path}.maxQuality.`,
      `Use a minQuality at or below maxQuality (${QUALITY_PRESET_NAMES.join(', ')}).`,
    );
  }
  return {
    enabled: readBoolean(record.enabled, `${path}.enabled`, base.enabled),
    targetFrameMs: readNumber(record.targetFrameMs, `${path}.targetFrameMs`, {
      fallback: base.targetFrameMs,
      min: 0.1,
      max: 1000,
    }),
    minQuality,
    maxQuality,
    hysteresis: readNumber(record.hysteresis, `${path}.hysteresis`, {
      fallback: base.hysteresis,
      min: 0,
      max: 0.5,
    }),
    downshiftFrames: readNumber(record.downshiftFrames, `${path}.downshiftFrames`, {
      fallback: base.downshiftFrames,
      min: 1,
      max: 600,
      integer: true,
    }),
    upshiftFrames: readNumber(record.upshiftFrames, `${path}.upshiftFrames`, {
      fallback: base.upshiftFrames,
      min: 1,
      max: 3600,
      integer: true,
    }),
    cooldownFrames: readNumber(record.cooldownFrames, `${path}.cooldownFrames`, {
      fallback: base.cooldownFrames,
      min: 0,
      max: 600,
      integer: true,
    }),
  };
}

function readDynamicResolution(
  value: unknown,
  path: string,
  base: ResolvedDynamicResolution,
): ResolvedDynamicResolution {
  const record = assertRecord(value, path);
  const minScale = readNumber(record.minScale, `${path}.minScale`, {
    fallback: base.minScale,
    min: 0.25,
    max: 1,
  });
  const maxScale = readNumber(record.maxScale, `${path}.maxScale`, {
    fallback: base.maxScale,
    min: 0.25,
    max: 1,
  });
  if (minScale > maxScale) {
    throw invalid(
      `${path}.minScale`,
      `${path}.minScale must not be greater than ${path}.maxScale.`,
      'Use a minScale at or below maxScale.',
    );
  }
  return {
    enabled: readBoolean(record.enabled, `${path}.enabled`, base.enabled),
    targetFrameMs: readNumber(record.targetFrameMs, `${path}.targetFrameMs`, {
      fallback: base.targetFrameMs,
      min: 0.1,
      max: 1000,
    }),
    minScale,
    maxScale,
    step: readNumber(record.step, `${path}.step`, {
      fallback: base.step,
      min: 0.01,
      max: 0.5,
    }),
    hysteresis: readNumber(record.hysteresis, `${path}.hysteresis`, {
      fallback: base.hysteresis,
      min: 0,
      max: 0.5,
    }),
    downshiftFrames: readNumber(record.downshiftFrames, `${path}.downshiftFrames`, {
      fallback: base.downshiftFrames,
      min: 1,
      max: 600,
      integer: true,
    }),
    upshiftFrames: readNumber(record.upshiftFrames, `${path}.upshiftFrames`, {
      fallback: base.upshiftFrames,
      min: 1,
      max: 3600,
      integer: true,
    }),
    cooldownFrames: readNumber(record.cooldownFrames, `${path}.cooldownFrames`, {
      fallback: base.cooldownFrames,
      min: 0,
      max: 600,
      integer: true,
    }),
  };
}

function applyPerformanceOptions(
  current: ResolvedPerformanceOptions,
  value: unknown,
  path: string,
): ResolvedPerformanceOptions {
  const record = assertRecord(value, path);
  return {
    budget:
      record.budget === undefined
        ? cloneBudget(current.budget)
        : readBudget(record.budget, `${path}.budget`, current.budget),
    adaptive:
      record.adaptive === undefined
        ? cloneAdaptive(current.adaptive)
        : readAdaptive(record.adaptive, `${path}.adaptive`, current.adaptive),
    dynamicResolution:
      record.dynamicResolution === undefined
        ? cloneDynamic(current.dynamicResolution)
        : readDynamicResolution(
            record.dynamicResolution,
            `${path}.dynamicResolution`,
            current.dynamicResolution,
          ),
  };
}

/** Validates optional performance options and fills defaults. */
export function resolvePerformanceOptions(
  value?: unknown,
  path = 'options.performance',
): ResolvedPerformanceOptions {
  if (value === undefined) {
    return {
      budget: cloneBudget(DEFAULT_BUDGET),
      adaptive: defaultAdaptive(DEFAULT_BUDGET),
      dynamicResolution: defaultDynamicResolution(DEFAULT_BUDGET),
    };
  }
  const record = assertRecord(value, path);
  const budget =
    record.budget === undefined
      ? cloneBudget(DEFAULT_BUDGET)
      : readBudget(record.budget, `${path}.budget`, DEFAULT_BUDGET);
  const adaptive =
    record.adaptive === undefined
      ? defaultAdaptive(budget)
      : readAdaptive(record.adaptive, `${path}.adaptive`, defaultAdaptive(budget));
  const dynamicResolution =
    record.dynamicResolution === undefined
      ? defaultDynamicResolution(budget)
      : readDynamicResolution(
          record.dynamicResolution,
          `${path}.dynamicResolution`,
          defaultDynamicResolution(budget),
        );
  return { budget, adaptive, dynamicResolution };
}

/** Validates a partial performance update against the current settings. */
export function updatePerformanceOptions(
  current: ResolvedPerformanceOptions,
  value: unknown,
  path = 'performance',
): ResolvedPerformanceOptions {
  return applyPerformanceOptions(current, value, path);
}

/** Validates warm-up options and fills defaults. */
export function resolveWarmUpOptions(
  value?: unknown,
  path = 'performance.warmUp',
): ResolvedWarmUpOptions {
  if (value === undefined) {
    return { frames: 2, materials: true, pipeline: true };
  }
  const record = assertRecord(value, path);
  const frames = readNumber(record.frames, `${path}.frames`, {
    fallback: 2,
    min: 0,
    max: 10,
    integer: true,
  });
  const materials = readBoolean(record.materials, `${path}.materials`, true);
  const pipeline = readBoolean(record.pipeline, `${path}.pipeline`, true);
  const sceneValue = record.scene;
  if (sceneValue !== undefined && (sceneValue === null || typeof sceneValue !== 'object')) {
    throw invalid(
      `${path}.scene`,
      `${path}.scene must be a scene handle.`,
      'Pass a scene returned by nx.scenes.create().',
    );
  }
  const resolved: ResolvedWarmUpOptions = { frames, materials, pipeline };
  if (sceneValue !== undefined) {
    resolved.scene = sceneValue as NexusScene;
  }
  return resolved;
}

/** Validates pool options and fills defaults. */
export function resolvePoolOptions<T>(
  value: unknown,
  path = 'performance.pools.create',
): ResolvedPoolOptions<T> {
  const record = assertRecord(value, path);
  const create = record.create;
  if (typeof create !== 'function') {
    throw invalid(
      `${path}.create`,
      `${path}.create must be a function.`,
      'Pass a function that returns a new item.',
    );
  }
  const reset = readOptionalFunction<(item: T) => void>(record.reset, `${path}.reset`);
  const maxSize = readNumber(record.maxSize, `${path}.maxSize`, {
    fallback: 1024,
    min: 0,
    max: 100_000,
    integer: true,
  });
  const initialSize = readNumber(record.initialSize, `${path}.initialSize`, {
    fallback: 0,
    min: 0,
    max: maxSize,
    integer: true,
  });
  const itemBytes = readNumber(record.itemBytes, `${path}.itemBytes`, {
    fallback: 0,
    min: 0,
    max: 1_000_000_000,
  });
  const name = readOptionalString(record.name, `${path}.name`);
  const resolved: ResolvedPoolOptions<T> = {
    create: create as () => T,
    maxSize,
    initialSize,
    itemBytes,
  };
  if (reset !== undefined) resolved.reset = reset;
  if (name !== undefined) resolved.name = name;
  return resolved;
}

/** Validates the optional scene option shared by monitoring and analysis. */
export function resolveMonitorOptions(
  value?: unknown,
  path = 'performance.monitor',
): ResolvedMonitorOptions {
  if (value === undefined) return {};
  const record = assertRecord(value, path);
  const sceneValue = record.scene;
  if (sceneValue !== undefined && (sceneValue === null || typeof sceneValue !== 'object')) {
    throw invalid(
      `${path}.scene`,
      `${path}.scene must be a scene handle.`,
      'Pass a scene returned by nx.scenes.create().',
    );
  }
  const resolved: ResolvedMonitorOptions = {};
  if (sceneValue !== undefined) resolved.scene = sceneValue as NexusScene;
  return resolved;
}

/** Validates options for `nx.performance.analyze()`. */
export function resolveAnalysisOptions(
  value?: unknown,
  path = 'performance.analyze',
): ResolvedAnalysisOptions {
  if (value === undefined) return {};
  const record = assertRecord(value, path);
  const sceneValue = record.scene;
  if (sceneValue !== undefined && (sceneValue === null || typeof sceneValue !== 'object')) {
    throw invalid(
      `${path}.scene`,
      `${path}.scene must be a scene handle.`,
      'Pass a scene returned by nx.scenes.create().',
    );
  }
  const resolved: ResolvedAnalysisOptions = {};
  if (sceneValue !== undefined) resolved.scene = sceneValue as NexusScene;
  if (record.thresholds !== undefined) resolved.thresholds = record.thresholds;
  return resolved;
}

/** Validates threshold overrides and fills defaults from the frame budget. */
export function resolvePerformanceThresholds(
  value: unknown,
  budgetFrameMs: number,
  path = 'performance.analyze.thresholds',
): ResolvedPerformanceThresholds {
  const defaults: ResolvedPerformanceThresholds = {
    frameMs: budgetFrameMs > 0 ? budgetFrameMs : 16.67,
    drawCalls: 200,
    triangles: 1_000_000,
    shadowLights: 2,
    shadowMapPixels: 4_194_304,
    effects: 4,
    largeTextureSize: 2048,
    memoryBytes: 268_435_456,
    unbatchedObjects: 12,
    singleUseMaterials: 8,
  };
  if (value === undefined) return defaults;
  const record = assertRecord(value, path);
  return {
    frameMs: readNumber(record.frameMs, `${path}.frameMs`, {
      fallback: defaults.frameMs,
      min: 0,
      max: 1000,
    }),
    drawCalls: readNumber(record.drawCalls, `${path}.drawCalls`, {
      fallback: defaults.drawCalls,
      min: 0,
      max: 10_000_000,
      integer: true,
    }),
    triangles: readNumber(record.triangles, `${path}.triangles`, {
      fallback: defaults.triangles,
      min: 0,
      max: 1_000_000_000,
      integer: true,
    }),
    shadowLights: readNumber(record.shadowLights, `${path}.shadowLights`, {
      fallback: defaults.shadowLights,
      min: 0,
      max: 1000,
      integer: true,
    }),
    shadowMapPixels: readNumber(record.shadowMapPixels, `${path}.shadowMapPixels`, {
      fallback: defaults.shadowMapPixels,
      min: 0,
      max: 1_000_000_000_000,
      integer: true,
    }),
    effects: readNumber(record.effects, `${path}.effects`, {
      fallback: defaults.effects,
      min: 0,
      max: 100,
      integer: true,
    }),
    largeTextureSize: readNumber(record.largeTextureSize, `${path}.largeTextureSize`, {
      fallback: defaults.largeTextureSize,
      min: 0,
      max: 65_536,
      integer: true,
    }),
    memoryBytes: readNumber(record.memoryBytes, `${path}.memoryBytes`, {
      fallback: defaults.memoryBytes,
      min: 0,
      max: 1_000_000_000_000_000,
      integer: true,
    }),
    unbatchedObjects: readNumber(record.unbatchedObjects, `${path}.unbatchedObjects`, {
      fallback: defaults.unbatchedObjects,
      min: 0,
      max: 10_000_000,
      integer: true,
    }),
    singleUseMaterials: readNumber(record.singleUseMaterials, `${path}.singleUseMaterials`, {
      fallback: defaults.singleUseMaterials,
      min: 0,
      max: 10_000_000,
      integer: true,
    }),
  };
}

export type {
  AdaptiveQualityOptions,
  DynamicResolutionOptions,
  PerformanceBudgetOptions,
  PerformanceOptions,
  PerformanceThresholds,
  PerformanceThresholdsState,
  PoolOptions,
  WarmUpOptions,
};
