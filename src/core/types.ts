import type { NexusError } from './errors.js';
import type { AssetDecoderPaths, DecoderPathOption } from '../assets/types.js';
import type {
  PerformanceAction,
  PerformanceBudgetState,
  PerformanceBudgetValues,
  PerformanceBudgetViolations,
  PerformanceOptions,
} from '../performance/types.js';
import type { ResolvedPerformanceOptions } from '../performance/validation.js';
import type { PipelineOptions, QualityPreset, ResolvedPipelineOptions } from '../pipeline/types.js';

/** Graphics backend selected at runtime. */
export type Backend = 'webgpu' | 'webgl2';

/** Backend preference for engine creation. */
export type BackendPreference = 'auto' | 'webgl2';

/** Tone mapping modes supported by the renderer. */
export type ToneMappingMode = 'aces' | 'agx' | 'neutral' | 'none';

/** Partial runtime update for tone mapping. */
export interface ToneMappingOptions {
  /** Tone mapping mode. */
  mode?: ToneMappingMode;
  /** Exposure. Range 0.1 to 10. */
  exposure?: number;
}

/** Current tone mapping settings returned by `nx.toneMapping.snapshot()`. */
export interface ToneMappingState {
  /** Tone mapping mode. */
  readonly mode: ToneMappingMode;
  /** Tone mapping exposure. */
  readonly exposure: number;
}

/** Runtime tone mapping controls at `nx.toneMapping`. */
export interface ToneMappingApi {
  /** Returns a copy of the tone mapping settings. */
  snapshot(): ToneMappingState;
  /** Changes one or more tone mapping settings. Omitted fields keep their values. */
  configure(options: ToneMappingOptions): this;
}

/** A color as a hex string or a 24-bit integer. */
export type ColorInput = string | number;

/** A three-component vector. */
export type Vec3 = readonly [number, number, number];

/** Options for {@link createNexus}. */
export interface NexusOptions {
  /** Canvas element or a CSS selector for a canvas. */
  canvas: HTMLCanvasElement | string;
  /** `auto` tries WebGPU first. `webgl2` forces the fallback backend. */
  backend?: BackendPreference;
  /** Keep the renderer and cameras in sync with the canvas size. */
  autoResize?: boolean;
  /** Device pixel ratio. Defaults to the browser ratio, capped at 2. */
  pixelRatio?: number;
  /** Enable multisample anti-aliasing. */
  antialias?: boolean;
  /** Enable shadow maps. */
  shadows?: boolean;
  /** Tone mapping mode. */
  toneMapping?: ToneMappingMode;
  /** Tone mapping exposure. */
  exposure?: number;
  /** Optional render pipeline settings. */
  pipeline?: PipelineOptions;
  /** Optional performance budget, adaptive quality, and dynamic resolution settings. */
  performance?: PerformanceOptions;
  /** Enable optional GPU timestamp queries for `nx.performance.sampleGpuTiming()`. Default: false. */
  gpuTiming?: boolean;
  /** Local decoder folders for Draco and KTX2 assets. Defaults to the bundled local files. */
  decoderPath?: DecoderPathOption;
  /** Called when a runtime error is reported. */
  onError?: (error: NexusError) => void;
}

/** Fully validated engine options. */
export interface ResolvedNexusOptions {
  canvas: HTMLCanvasElement | string;
  backend: BackendPreference;
  autoResize: boolean;
  pixelRatio: number;
  antialias: boolean;
  shadows: boolean;
  toneMapping: ToneMappingMode;
  exposure: number;
  pipeline: ResolvedPipelineOptions;
  performance: ResolvedPerformanceOptions;
  gpuTiming: boolean;
  decoderPath?: AssetDecoderPaths;
  onError?: (error: NexusError) => void;
}

/** A snapshot of rendering statistics. */
export interface NexusStats {
  /** Graphics backend in use. */
  backend: Backend;
  /** True while the loop runs. */
  running: boolean;
  /** Frames recorded since creation. */
  frames: number;
  /** Frames per second. */
  fps: number;
  /** Average frame time in milliseconds. */
  frameTimeMs: number;
  /** Number of draw calls. */
  drawCalls: number;
  /** Number of triangles. */
  triangles: number;
  /** Viewport width in CSS pixels. */
  width: number;
  /** Viewport height in CSS pixels. */
  height: number;
  /** Viewport pixel ratio. */
  pixelRatio: number;
  /** Memory counters from the renderer. */
  memory: {
    /** Number of uploaded geometries. */
    geometries: number;
    /** Number of uploaded textures. */
    textures: number;
    /** Number of compiled shader programs. */
    programs: number;
    /** Number of live render targets. */
    renderTargets: number;
    /** Total GPU memory estimate in bytes. */
    totalBytes: number;
  };
}

/** The public statistics surface. */
export interface StatsApi {
  /** Returns a copy of the current rendering statistics. */
  snapshot(): NexusStats;
}

/** Events emitted by a Nexus3D engine. */
export interface NexusEventMap {
  /** Fired once when `auto` falls back to WebGL2. */
  backendfallback: {
    /** Backend preference from the engine options. */
    requested: BackendPreference;
    /** Backend that was selected. */
    actual: Backend;
    /** Why WebGPU could not start. */
    reason: string;
  };
  /** Fired after the canvas size changes. */
  resize: {
    /** New viewport width in CSS pixels. */
    width: number;
    /** New viewport height in CSS pixels. */
    height: number;
    /** Current viewport pixel ratio. */
    pixelRatio: number;
  };
  /** Fired when a runtime error is caught by the engine. */
  error: {
    /** The reported error. */
    error: NexusError;
  };
  /** Fired after the engine releases its resources. */
  dispose: undefined;
  /** Fired after each rendered frame. */
  frame: {
    /** Time step in seconds. */
    delta: number;
    /** Total elapsed time in seconds. */
    elapsed: number;
    /** Rendered frame number. */
    frame: number;
  };
  /** Fired when a frame exceeds one or more performance budget limits. */
  budget: {
    /** Rendered frame number. */
    frame: number;
    /** Measured values. */
    actual: PerformanceBudgetValues;
    /** Configured limits. */
    budget: PerformanceBudgetState;
    /** Which limits were exceeded. */
    violations: PerformanceBudgetViolations;
    /** Action taken in response, or `'none'`. */
    action: PerformanceAction;
  };
  /** Fired when adaptive quality or dynamic resolution changes a setting. */
  qualitychange: {
    /** Action that caused the change. */
    action: PerformanceAction;
    /** Quality preset before the change. */
    previousQuality: QualityPreset;
    /** Quality preset after the change. */
    quality: QualityPreset;
    /** Render scale before the change. */
    previousScale: number;
    /** Render scale after the change. */
    scale: number;
    /** Effective pixel ratio after the change. */
    pixelRatio: number;
  };
}
