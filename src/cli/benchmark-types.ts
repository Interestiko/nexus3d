import type { PerformanceAnalysisReport } from '../performance/types.js';

/** Name of one built-in benchmark scenario. */
export type BenchmarkScenarioName = 'baseline' | 'draw-calls' | 'shadows' | 'shader-effects';

/** Metadata for one built-in benchmark scenario. */
export interface BenchmarkScenarioInfo {
  /** Stable scenario name used by `--scenario`. */
  readonly name: BenchmarkScenarioName;
  /** Short display title. */
  readonly title: string;
  /** One-line description of the workload. */
  readonly description: string;
}

/** Built-in benchmark scenarios in report order. */
export const BENCHMARK_SCENARIOS: readonly BenchmarkScenarioInfo[] = [
  {
    name: 'baseline',
    title: 'Baseline lit scene',
    description: 'A lit ground plane with four shadowed boxes and one shadow-casting directional light.',
  },
  {
    name: 'draw-calls',
    title: 'Draw-call stress',
    description: '225 visible boxes share one geometry and one material above a lit ground plane.',
  },
  {
    name: 'shadows',
    title: 'Shadow stress',
    description: 'Three shadow-casting directional lights at 2048 px shadow maps illuminate eight boxes.',
  },
  {
    name: 'shader-effects',
    title: 'High-quality effects',
    description:
      'High pipeline quality with ambient occlusion, volumetric fog, bloom, and color grading enabled.',
  },
];

/** Backend request accepted by `nexus3d benchmark --backend`. */
export type BenchmarkBackend = 'auto' | 'webgpu' | 'webgl2';

/** Backend names accepted by `nexus3d benchmark --backend`. */
export const BENCHMARK_BACKENDS: readonly BenchmarkBackend[] = ['auto', 'webgpu', 'webgl2'];

/** Default benchmark options shared by the CLI and the MCP tool. */
export const BENCHMARK_DEFAULTS = {
  scenario: 'all',
  frames: 60,
  warmup: 10,
  backend: 'auto',
  gpuTiming: false,
} as const;

/** Inclusive limits for benchmark counts shared by the CLI and the MCP tool. */
export const BENCHMARK_LIMITS = {
  frames: { min: 1, max: 600 },
  warmup: { min: 0, max: 120 },
} as const;

/** Options sent from the CLI to the browser harness. */
export interface BenchmarkRunOptions {
  /** Scenario names to run in order. */
  readonly scenarios: readonly BenchmarkScenarioName[];
  /** Number of measured frames. */
  readonly frames: number;
  /** Number of warm-up frames before measurement. */
  readonly warmup: number;
  /** Requested graphics backend. */
  readonly backend: BenchmarkBackend;
  /** True to request GPU timestamp queries. */
  readonly gpuTiming: boolean;
}

/** Browser environment recorded with a benchmark result. */
export interface BenchmarkEnvironment {
  /** Browser user agent string. */
  readonly userAgent: string;
  /** Reported logical CPU count, or 0 when unavailable. */
  readonly cores: number;
  /** Device pixel ratio at measurement time. */
  readonly devicePixelRatio: number;
  /** Viewport size in CSS pixels. */
  readonly viewport: { readonly width: number; readonly height: number };
}

/** One scenario result returned by the browser harness. */
export interface BenchmarkScenarioResult {
  /** Stable scenario name. */
  readonly name: BenchmarkScenarioName;
  /** Short display title. */
  readonly title: string;
  /** One-line scenario description. */
  readonly description: string;
  /** Performance analysis report for the measured frames. */
  readonly report: PerformanceAnalysisReport;
}

/** Result returned by the browser harness `run()` function. */
export interface BenchmarkHarnessResult {
  /** Backend selected by the engine. */
  readonly backend: 'webgpu' | 'webgl2';
  /** Backend requested for the run. */
  readonly requestedBackend: BenchmarkBackend;
  /** True when GPU timing was requested. */
  readonly gpuTimingRequested: boolean;
  /** Browser environment at measurement time. */
  readonly environment: BenchmarkEnvironment;
  /** Scenario results in run order. */
  readonly scenarios: readonly BenchmarkScenarioResult[];
}

/** Summary counts of one benchmark run. */
export interface BenchmarkSummary {
  /** Number of scenario reports. */
  readonly scenarios: number;
  /** Total bottleneck count across scenarios. */
  readonly bottlenecks: number;
  /** Total unique suggestion count across scenarios. */
  readonly suggestions: number;
  /** Total critical bottlenecks across scenarios. */
  readonly critical: number;
  /** Total warning bottlenecks across scenarios. */
  readonly warnings: number;
}

/** Structured `data` payload of a successful `nexus3d benchmark` run. */
export interface BenchmarkData {
  /** Backend selected by the engine. */
  readonly backend: 'webgpu' | 'webgl2';
  /** Backend requested with `--backend`. */
  readonly requestedBackend: BenchmarkBackend;
  /** True when `--gpu-timing` was passed. */
  readonly gpuTimingRequested: boolean;
  /** Browser product and version. */
  readonly browser: { readonly name: string; readonly version: string };
  /** Browser environment at measurement time. */
  readonly environment: BenchmarkEnvironment;
  /** Number of measured frames per scenario. */
  readonly frames: number;
  /** Number of warm-up frames per scenario. */
  readonly warmup: number;
  /** Scenario results in run order. */
  readonly scenarios: readonly BenchmarkScenarioResult[];
  /** Summary counts across scenarios. */
  readonly summary: BenchmarkSummary;
}
