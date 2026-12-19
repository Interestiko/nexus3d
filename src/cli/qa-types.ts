/** Name of one Nexus3D QA suite. */
export type QaSuiteName = 'rendering' | 'backend' | 'shader' | 'visual';

/** QA suite names in execution order. */
export const QA_SUITE_NAMES: readonly QaSuiteName[] = ['rendering', 'backend', 'shader', 'visual'];

/** Suite value accepted by `nexus3d qa --suite`. */
export type QaSuiteSelection = QaSuiteName | 'all';

/** Metadata for one QA suite. */
export interface QaSuiteInfo {
  /** Stable suite name. */
  readonly name: QaSuiteName;
  /** Short display title. */
  readonly title: string;
  /** One-line description of the suite. */
  readonly description: string;
}

/** QA suites in report order. */
export const QA_SUITES: readonly QaSuiteInfo[] = [
  {
    name: 'rendering',
    title: 'Rendering tests',
    description:
      'Checks renderer, scene, camera, geometry, materials, textures, shaders, lighting, shadows, transparency, emissive materials, and disposal.',
  },
  {
    name: 'backend',
    title: 'Backend tests',
    description:
      'Checks backend initialization, capability discovery, unsupported features, WebGL2 fallback, and context or device loss recovery.',
  },
  {
    name: 'shader',
    title: 'Shader tests',
    description: 'Checks built-in material compilation, custom TSL NodeMaterials, GLSL limits, and the shader compile cache.',
  },
  {
    name: 'visual',
    title: 'Visual regression tests',
    description: 'Compares deterministic reference frames for lighting, shadows, materials, colors, geometry, and pipeline effects.',
  },
];

/** Backend request accepted by `nexus3d qa --backend`. */
export type QaBackend = 'auto' | 'webgpu' | 'webgl2';

/** Backend names accepted by `nexus3d qa --backend`. */
export const QA_BACKENDS: readonly QaBackend[] = ['auto', 'webgpu', 'webgl2'];

/** Graphics backend selected by the engine. */
export type QaSelectedBackend = 'webgpu' | 'webgl2';

/** Result state of one QA test. */
export type QaTestStatus = 'passed' | 'failed' | 'skipped';

/** Metadata for one built-in QA test. */
export interface QaTestDefinition {
  /** Stable test id in the form `suite/name`. */
  readonly id: string;
  /** Suite that owns the test. */
  readonly suite: QaSuiteName;
  /** Short display name. */
  readonly name: string;
}

/** Built-in QA tests in execution order. */
export const QA_TEST_DEFINITIONS: readonly QaTestDefinition[] = [
  { id: 'rendering/initializes-renderer', suite: 'rendering', name: 'Initializes renderer' },
  { id: 'rendering/creates-scene', suite: 'rendering', name: 'Creates scene' },
  { id: 'rendering/initializes-camera', suite: 'rendering', name: 'Initializes camera' },
  { id: 'rendering/renders-geometry', suite: 'rendering', name: 'Renders geometry' },
  { id: 'rendering/creates-materials', suite: 'rendering', name: 'Creates materials' },
  { id: 'rendering/loads-textures', suite: 'rendering', name: 'Loads textures' },
  { id: 'rendering/compiles-shaders', suite: 'rendering', name: 'Compiles shaders' },
  { id: 'rendering/applies-lighting', suite: 'rendering', name: 'Applies lighting' },
  { id: 'rendering/renders-shadows', suite: 'rendering', name: 'Renders shadows' },
  { id: 'rendering/supports-transparency', suite: 'rendering', name: 'Supports transparency' },
  { id: 'rendering/renders-emissive', suite: 'rendering', name: 'Renders emissive materials' },
  { id: 'rendering/disposes-resources', suite: 'rendering', name: 'Disposes resources' },
  { id: 'backend/initializes-backend', suite: 'backend', name: 'Initializes selected backend' },
  { id: 'backend/detects-capabilities', suite: 'backend', name: 'Detects capabilities and device limits' },
  { id: 'backend/handles-unsupported-features', suite: 'backend', name: 'Handles unsupported shader features' },
  { id: 'backend/falls-back-without-webgpu', suite: 'backend', name: 'Falls back to WebGL2 when WebGPU is unavailable' },
  { id: 'backend/recovers-by-engine-recreation', suite: 'backend', name: 'Handles context or device loss and recovers by engine recreation' },
  { id: 'shader/compiles-built-in-materials', suite: 'shader', name: 'Compiles built-in material presets' },
  { id: 'shader/compiles-tsl-node-material', suite: 'shader', name: 'Compiles custom TSL NodeMaterial' },
  { id: 'shader/reports-unsupported-glsl', suite: 'shader', name: 'Reports unsupported GLSL ShaderMaterial' },
  { id: 'shader/caches-compile-results', suite: 'shader', name: 'Caches shader compile results' },
  { id: 'visual/lighting', suite: 'visual', name: 'Lighting' },
  { id: 'visual/shadows', suite: 'visual', name: 'Shadows' },
  { id: 'visual/materials', suite: 'visual', name: 'Materials' },
  { id: 'visual/colors', suite: 'visual', name: 'Colors' },
  { id: 'visual/geometry', suite: 'visual', name: 'Geometry' },
  { id: 'visual/pipeline', suite: 'visual', name: 'Pipeline effects' },
];

/** Width in pixels of every visual regression frame. */
export const QA_VISUAL_WIDTH = 480;

/** Height in pixels of every visual regression frame. */
export const QA_VISUAL_HEIGHT = 360;

/** Metadata for one visual regression case. */
export interface QaVisualCaseDefinition {
  /** Stable case name and test id suffix. */
  readonly caseName: string;
  /** Reference file name inside the backend reference folder. */
  readonly file: string;
  /** One-line description of the rendered scene. */
  readonly description: string;
}

/** Visual regression cases in report order. */
export const QA_VISUAL_CASES: readonly QaVisualCaseDefinition[] = [
  {
    caseName: 'lighting',
    file: 'lighting.png',
    description: 'Directional key light and hemisphere fill on a sphere above a ground plane.',
  },
  {
    caseName: 'shadows',
    file: 'shadows.png',
    description: 'Shadow-casting directional light over a box and a ground plane.',
  },
  {
    caseName: 'materials',
    file: 'materials.png',
    description: 'Metal, matte, and glossy materials under studio environment lighting.',
  },
  {
    caseName: 'colors',
    file: 'colors.png',
    description: 'Red, green, blue, and white material swatches in one frame.',
  },
  {
    caseName: 'geometry',
    file: 'geometry.png',
    description: 'Box, rotated box, sphere, and plane geometry in one frame.',
  },
  {
    caseName: 'pipeline',
    file: 'pipeline.png',
    description: 'Bloom, vignette, color grading, and anti-aliasing pipeline output.',
  },
];

/** Thresholds used by the visual regression image comparison. */
export interface QaCompareThresholds {
  /** Maximum allowed per-channel difference before a pixel counts as changed. */
  readonly pixelDifference: number;
  /** Maximum allowed fraction of changed pixels. */
  readonly maxChangedRatio: number;
  /** Maximum allowed mean absolute channel difference over all pixels. */
  readonly maxMeanDifference: number;
}

/** One warning produced by a QA test or the browser. */
export interface QaWarning {
  /** Stable warning code. */
  readonly code: string;
  /** One-line warning description. */
  readonly message: string;
}

/** Difference metrics of one visual comparison. */
export interface QaVisualMetrics {
  /** Pixels whose largest channel difference exceeds the pixel threshold. */
  readonly changedPixels: number;
  /** Total pixels in the frame. */
  readonly totalPixels: number;
  /** Fraction of changed pixels, from 0 to 1. */
  readonly changedRatio: number;
  /** Mean absolute channel difference over all pixels and channels. */
  readonly meanDifference: number;
  /** Largest absolute channel difference of any pixel. */
  readonly maxChannelDifference: number;
}

/** Visual comparison details attached to one visual test result. */
export interface QaVisualResult {
  /** Visual case name. */
  readonly caseName: string;
  /** Reference file name inside the backend reference folder. */
  readonly file: string;
  /** Backend whose reference folder applies to this frame. */
  readonly backend: QaSelectedBackend;
  /** Frame width in pixels. */
  readonly width: number;
  /** Frame height in pixels. */
  readonly height: number;
  /** True when the run requested a reference update. */
  readonly updateRequested: boolean;
  /** Reference path relative to the references directory, or null when no reference exists. */
  readonly reference: string | null;
  /** True when a reference image was fetched and decoded. */
  readonly referenceLoaded: boolean;
  /** True when this run wrote a new reference image for the frame. */
  readonly updated: boolean;
  /** Comparison metrics, or null when no comparison ran. */
  readonly metrics: QaVisualMetrics | null;
  /** Thresholds used for the comparison. */
  readonly thresholds: QaCompareThresholds;
}

/** Result of one QA test returned by the browser harness. */
export interface QaHarnessTestResult {
  /** Stable test id in the form `suite/name`. */
  readonly id: string;
  /** Owning suite. */
  readonly suite: QaSuiteName;
  /** Short display name. */
  readonly name: string;
  /** Test outcome. */
  readonly status: QaTestStatus;
  /** Wall-clock test duration in milliseconds. */
  readonly durationMs: number;
  /** Failure or skip reason, when present. */
  readonly message?: string;
  /** Suggested fix, when known. */
  readonly hint?: string;
  /** Structured test evidence such as counts, metrics, and state flags. */
  readonly details?: Readonly<Record<string, unknown>>;
  /** Engine error and diagnostic codes observed by the test. */
  readonly errorCodes: readonly string[];
  /** Engine and test warnings collected during the test. */
  readonly warnings: readonly QaWarning[];
  /** Visual regression details for visual tests. */
  readonly visual?: QaVisualResult;
}

/** Options sent from the CLI to the browser harness. */
export interface QaHarnessRunOptions {
  /** Suites to run in order. */
  readonly suites: readonly QaSuiteName[];
  /** Requested graphics backend. */
  readonly backend: QaBackend;
  /** True to capture new reference images instead of comparing against existing ones. */
  readonly updateReferences: boolean;
  /** URL prefix where reference images are served, ending with a slash. */
  readonly referencesBaseUrl: string | null;
}

/** Browser environment recorded with a QA run. */
export interface QaHarnessEnvironment {
  /** Browser user agent string. */
  readonly userAgent: string;
  /** Reported logical CPU count, or 0 when unavailable. */
  readonly cores: number;
  /** Device pixel ratio at test time. */
  readonly devicePixelRatio: number;
  /** Viewport size in CSS pixels. */
  readonly viewport: { readonly width: number; readonly height: number };
}

/** Status and explanation of one backend capability. */
export interface QaCapabilityInfo {
  /** Support state. */
  readonly status: 'supported' | 'unsupported' | 'conditional';
  /** Short explanation of the status, limits, or fallback. */
  readonly detail: string;
}

/** Device limits reported by the active backend. */
export interface QaDeviceLimits {
  /** Where the limits came from. */
  readonly source: 'webgpu' | 'webgl2' | 'unavailable';
  /** Numeric limits keyed by backend limit or parameter name. */
  readonly limits: Readonly<Record<string, number>>;
  /** WebGPU device features; empty for WebGL2. */
  readonly features: readonly string[];
}

/** Pipeline effect runtime state recorded with backend information. */
export interface QaEffectInfo {
  /** Effect name. */
  readonly name: string;
  /** Support state of the primary path. */
  readonly status: 'supported' | 'unsupported' | 'conditional';
  /** True when the effect is enabled. */
  readonly enabled: boolean;
  /** True when the fallback path of an enabled effect is active. */
  readonly fallbackActive: boolean;
}

/** Backend capability information captured by the harness. */
export interface QaBackendCapabilities {
  /** WebGPU and WebGL2 availability states. */
  readonly backends: { readonly webgpu: QaCapabilityInfo; readonly webgl2: QaCapabilityInfo };
  /** Limits reported by the active backend. */
  readonly deviceLimits: QaDeviceLimits;
  /** Backend or API restrictions. */
  readonly restrictions: readonly QaCapabilityInfo[];
  /** Post-processing effect states. */
  readonly effects: readonly QaEffectInfo[];
}

/** A captured reference frame produced in reference update mode. */
export interface QaVisualCapture {
  /** Visual case name. */
  readonly caseName: string;
  /** Reference file name. */
  readonly file: string;
  /** Backend whose reference folder receives the file. */
  readonly backend: QaSelectedBackend;
  /** PNG image encoded as a data URL. */
  readonly dataUrl: string;
}

/** Result returned by the browser harness `run()` function. */
export interface QaHarnessResult {
  /** Backend requested for the run. */
  readonly requestedBackend: QaBackend;
  /** Backend selected by the engine for the run. */
  readonly backend: QaSelectedBackend;
  /** WebGPU fallback reason for the selected engine, or null. */
  readonly fallbackReason: string | null;
  /** True when the WebGPU API exists in the browser. */
  readonly webgpuAvailable: boolean;
  /** True when a WebGL2 context can be created in the browser. */
  readonly webgl2Available: boolean;
  /** Capability snapshot of the selected backend. */
  readonly capabilities: QaBackendCapabilities;
  /** Browser environment at test time. */
  readonly environment: QaHarnessEnvironment;
  /** Test results in execution order. */
  readonly tests: readonly QaHarnessTestResult[];
  /** Reference frames captured in reference update mode. */
  readonly captures: readonly QaVisualCapture[];
  /** Browser-level warnings such as uncaught page errors. */
  readonly warnings: readonly QaWarning[];
}
