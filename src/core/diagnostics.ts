import type { Backend } from './types.js';
import { isNexusError } from './errors.js';
import type { NexusError, NexusErrorCode } from './errors.js';
import type { MaterialCompileResult } from '../materials/types.js';

/** Severity of a structured diagnostic. */
export type DiagnosticSeverity = 'error' | 'warning' | 'info';

/** Broad category of a structured diagnostic. */
export type DiagnosticCategory =
  | 'validation'
  | 'configuration'
  | 'lifecycle'
  | 'ownership'
  | 'backend'
  | 'resource'
  | 'shader'
  | 'asset'
  | 'runtime';

/** Engine subsystem that owns a structured diagnostic. */
export type DiagnosticSubsystem =
  | 'engine'
  | 'renderer'
  | 'scene'
  | 'materials'
  | 'textures'
  | 'assets'
  | 'animations'
  | 'worlds'
  | 'pipeline'
  | 'performance'
  | 'physics';

/**
 * Stable code of a structured diagnostic. Errors use {@link NexusErrorCode} values.
 * `BACKEND_FALLBACK` and `MATERIAL_UNSUPPORTED` are warning codes. `UNKNOWN_ERROR`
 * covers thrown values that are not Nexus 3D errors.
 */
export type DiagnosticCode =
  | NexusErrorCode
  | 'BACKEND_FALLBACK'
  | 'MATERIAL_UNSUPPORTED'
  | 'UNKNOWN_ERROR';

/** Optional context added to a diagnostic report. */
export interface DiagnosticContext {
  /** Active graphics backend, when known. */
  readonly backend?: Backend;
  /** Configuration or state path, used when the error has no path. */
  readonly path?: string;
  /** Engine frame number at the time of the report. */
  readonly frame?: number;
}

/** Machine-readable structured diagnostic for a Nexus 3D error or warning. */
export interface NexusDiagnostic {
  /** Unique namespaced diagnostic id, for example `NEXUS3D-1001`. */
  readonly id: string;
  /** Stable diagnostic code. Error codes match `NexusErrorCode` values; warnings use a warning code. */
  readonly code: DiagnosticCode;
  /** Broad diagnostic category. */
  readonly category: DiagnosticCategory;
  /** Entry severity. */
  readonly severity: DiagnosticSeverity;
  /** Engine subsystem that owns the diagnostic. */
  readonly subsystem: DiagnosticSubsystem;
  /** One-line summary of the problem. */
  readonly summary: string;
  /** Detailed explanation of why the problem happens. */
  readonly explanation: string;
  /** Message from the error or warning source. */
  readonly message: string;
  /** Public APIs or API areas related to the diagnostic. */
  readonly api: readonly string[];
  /** Possible causes, most likely first. */
  readonly causes: readonly string[];
  /** Suggested solutions, safest first. */
  readonly solutions: readonly string[];
  /** Configuration or state path, when known. */
  readonly path?: string;
  /** Short fix hint, when known. */
  readonly hint?: string;
  /** Active graphics backend, when known. */
  readonly backend?: Backend;
  /** Original error cause converted to text, when known. */
  readonly cause?: string;
  /** Engine frame number at the time of the report, when known. */
  readonly frame?: number;
}

/** Machine-readable snapshot of the diagnostic history. */
export interface DiagnosticsSnapshot {
  /** Active graphics backend. */
  readonly backend: Backend;
  /** Maximum number of history entries kept. */
  readonly capacity: number;
  /** Recent diagnostic entries, oldest first. */
  readonly entries: readonly NexusDiagnostic[];
  /** Entry counts by severity. */
  readonly counts: {
    /** Error entries in the history. */
    readonly error: number;
    /** Warning entries in the history. */
    readonly warning: number;
    /** Informational entries in the history. */
    readonly info: number;
    /** Total entries in the history. */
    readonly total: number;
  };
}

/** Structured diagnostics surface at `nx.diagnostics`. */
export interface DiagnosticsApi {
  /** Returns a copy of the recent diagnostic history, oldest first. Readable after disposal. */
  history(): readonly NexusDiagnostic[];
  /** Returns a machine-readable diagnostics report. Readable after disposal. */
  snapshot(): DiagnosticsSnapshot;
  /** Converts an error into a structured diagnostic without adding it to history. */
  explain(error: unknown, context?: DiagnosticContext): NexusDiagnostic;
  /** Removes all history entries and returns this API. Readable after disposal. */
  clear(): this;
}

interface DiagnosticDefinition {
  readonly id: string;
  readonly category: DiagnosticCategory;
  readonly severity: DiagnosticSeverity;
  readonly subsystem: DiagnosticSubsystem;
  readonly summary: string;
  readonly explanation: string;
  readonly api: readonly string[];
  readonly causes: readonly string[];
  readonly solutions: readonly string[];
}

const DIAGNOSTICS: Record<DiagnosticCode, DiagnosticDefinition> = {
  INVALID_OPTION: {
    id: 'NEXUS3D-1001',
    category: 'validation',
    severity: 'error',
    subsystem: 'engine',
    summary: 'An option or argument is invalid.',
    explanation:
      'An option, argument, or setter value has the wrong type, an out-of-range number, an unknown enum value, an invalid color or vector, an option combination that is not accepted, a pool release of an item that is not held, or a built-in material passed to disposeCustom(). The failing call does not change existing state.',
    api: ['createNexus', 'Nexus', 'scenes', 'materials', 'textures', 'pipeline', 'performance', 'animations', 'assets', 'worlds', 'physics'],
    causes: [
      'A value has the wrong type or is outside the documented range.',
      'An enum, color, vector, or option combination is not accepted.',
      'A pool item was released twice or dropped, or disposeCustom() received a built-in material.',
    ],
    solutions: [
      'Read error.path to find the failing field.',
      'Pass a value of the documented type and range; error.hint lists accepted values.',
      'Release only items acquired from that pool, and call disposeCustom() only on custom material handles.',
    ],
  },
  CANVAS_NOT_FOUND: {
    id: 'NEXUS3D-1002',
    category: 'configuration',
    severity: 'error',
    subsystem: 'engine',
    summary: 'The canvas selector matches no element.',
    explanation:
      'createNexus() received a CSS selector string, but document.querySelector() returned null for it.',
    api: ['createNexus'],
    causes: [
      'The selector has a typo or points to an element outside the current document.',
      'The script runs before the canvas element exists in the DOM.',
    ],
    solutions: [
      'Pass the canvas element directly instead of a selector.',
      'Run createNexus() after the DOM is ready, or fix the selector.',
    ],
  },
  INVALID_CANVAS: {
    id: 'NEXUS3D-1003',
    category: 'configuration',
    severity: 'error',
    subsystem: 'engine',
    summary: 'The canvas option is not a usable HTMLCanvasElement.',
    explanation:
      'The canvas option must be an HTMLCanvasElement (or a selector that resolves to one) with a visible CSS or attribute size, and the code must run where document exists.',
    api: ['createNexus'],
    causes: [
      'A non-canvas element such as a div was passed.',
      'A value other than a canvas or string was passed.',
      'The code runs without a DOM document, or the canvas has no visible CSS or attribute size.',
    ],
    solutions: [
      'Create a canvas element with document.createElement("canvas") and pass it in a browser environment.',
      'Give the canvas a CSS width and height, or width and height attributes.',
    ],
  },
  INIT_FAILED: {
    id: 'NEXUS3D-1004',
    category: 'backend',
    severity: 'error',
    subsystem: 'engine',
    summary: 'The renderer or an adapter could not be initialized.',
    explanation:
      'createNexus() could not start the Three.js WebGPURenderer on the selected backend, or createPhysics() in nexus3d/physics could not initialize its WebAssembly module.',
    api: ['createNexus', 'createPhysics'],
    causes: [
      'WebGPU is unavailable and the WebGL2 fallback also failed.',
      'The canvas already has a context of an incompatible type, or the browser blocked or lost the graphics context.',
      'The optional physics adapter package or its WebAssembly module could not be loaded.',
    ],
    solutions: [
      'Check error.cause and the browser console for the underlying error.',
      'Try backend: "webgl2" or another browser/device; do not share one canvas between renderers or request a context yourself.',
      'For nexus3d/physics, install the optional peer dependency and let the browser load its WebAssembly module.',
    ],
  },
  RENDER_FAILED: {
    id: 'NEXUS3D-1005',
    category: 'runtime',
    severity: 'error',
    subsystem: 'renderer',
    summary: 'Rendering failed.',
    explanation:
      'The engine caught an exception from a frame or the animation loop and converted it into a NexusError. Rendering usually stops until the loop is started again.',
    api: ['Nexus.start', 'Nexus.renderFrame', 'pipeline'],
    causes: [
      'A scene, camera, or pipeline was in an invalid state during rendering.',
      'A custom material or texture failed during rendering.',
      'The graphics context was lost.',
    ],
    solutions: [
      'Inspect error.cause and the browser console for the original error.',
      'Fix the reported cause before calling start() again.',
      'Use nx.materials.compile() and nx.stats.snapshot() to validate the scene state.',
    ],
  },
  DISPOSED: {
    id: 'NEXUS3D-1006',
    category: 'lifecycle',
    severity: 'error',
    subsystem: 'engine',
    summary: 'The engine or a resource is disposed.',
    explanation:
      'A method was called on an engine, material, texture, scene, or other handle after dispose() completed or started its cleanup.',
    api: ['Nexus.dispose', 'Nexus', 'scenes', 'materials', 'textures', 'assets', 'animations', 'worlds', 'performance', 'physics'],
    causes: ['dispose() was called earlier on the engine or handle.', 'A stored reference was used after its owner was disposed.'],
    solutions: [
      'Create a new engine with createNexus() or a new resource through its manager.',
      'Stop using handles from a disposed scene or engine.',
    ],
  },
  SCENE_DISPOSED: {
    id: 'NEXUS3D-1007',
    category: 'lifecycle',
    severity: 'error',
    subsystem: 'scene',
    summary: 'The scene is disposed.',
    explanation: 'An operation targeted a scene that was disposed with scene.dispose() or by engine disposal.',
    api: ['scenes', 'scene'],
    causes: ['scene.dispose() was called earlier.', 'The scene belonged to a disposed engine.'],
    solutions: ['Create a new scene with nx.scenes.create() and activate it.'],
  },
  UNKNOWN_SCENE: {
    id: 'NEXUS3D-1008',
    category: 'ownership',
    severity: 'error',
    subsystem: 'scene',
    summary: 'The scene does not belong to this engine.',
    explanation: 'A scene handle from another engine or a value that is not a scene handle was passed to this engine.',
    api: ['scenes', 'worlds'],
    causes: ['A scene from a different Nexus instance was passed.', 'A plain object or disposed scene was passed instead of a live scene handle.'],
    solutions: ['Use a scene returned by this engine\'s nx.scenes.create() or nx.scenes.active.'],
  },
  UNKNOWN_CAMERA: {
    id: 'NEXUS3D-1009',
    category: 'ownership',
    severity: 'error',
    subsystem: 'scene',
    summary: 'The camera does not belong to this engine.',
    explanation: 'A camera handle from another engine or a value that is not a camera handle was passed.',
    api: ['cameras', 'scenes'],
    causes: ['A camera from another Nexus instance was passed.', 'The camera handle is from a disposed scene.'],
    solutions: ['Use a live camera returned by this engine\'s scene.cameras.add().'],
  },
  NO_ACTIVE_CAMERA: {
    id: 'NEXUS3D-1010',
    category: 'configuration',
    severity: 'error',
    subsystem: 'scene',
    summary: 'The active scene has no camera.',
    explanation: 'An operation that needs a camera, such as renderFrame() or performance warm-up, could not find an active camera.',
    api: ['Nexus.renderFrame', 'cameras', 'performance'],
    causes: ['The active scene has no camera.', 'No scene is active.'],
    solutions: ['Add a camera with scene.cameras.add() and make it active.'],
  },
  RESOURCE_DISPOSE_FAILED: {
    id: 'NEXUS3D-1011',
    category: 'resource',
    severity: 'error',
    subsystem: 'engine',
    summary: 'A resource could not be disposed.',
    explanation:
      'Cleanup of a scene, asset, material, texture, pipeline, renderer, or other resource threw an exception. The engine reports the failure through the error event and onError.',
    api: ['Nexus.dispose', 'scenes', 'assets', 'materials', 'textures'],
    causes: ['A resource or custom material disposed its own native objects too early.', 'A listener or resource method threw during cleanup.'],
    solutions: ['Inspect error.cause and any dispose listeners.', 'Let the engine dispose native resources it owns.'],
  },
  TEXTURE_LOAD_FAILED: {
    id: 'NEXUS3D-1012',
    category: 'resource',
    severity: 'error',
    subsystem: 'textures',
    summary: 'A texture could not be loaded.',
    explanation: 'Loading or decoding an image texture URL failed or returned no usable image. Engine disposal during a load rejects with DISPOSED instead.',
    api: ['textures'],
    causes: ['The URL is wrong, unreachable, or blocked by CORS.', 'The response is not a supported image.'],
    solutions: ['Check the URL, server headers, and browser network log.', 'Use a format the browser decodes, such as PNG, JPEG, or WebP.'],
  },
  UNKNOWN_TEXTURE: {
    id: 'NEXUS3D-1013',
    category: 'ownership',
    severity: 'error',
    subsystem: 'textures',
    summary: 'The texture does not belong to this engine.',
    explanation: 'A texture handle from another engine was passed to this engine.',
    api: ['textures', 'materials'],
    causes: ['A texture created by a different Nexus instance was used.'],
    solutions: ['Create or load the texture with this engine\'s nx.textures.'],
  },
  UNKNOWN_MATERIAL: {
    id: 'NEXUS3D-1014',
    category: 'ownership',
    severity: 'error',
    subsystem: 'materials',
    summary: 'The material does not belong to this engine.',
    explanation: 'A material handle from another engine or an unknown handle was passed.',
    api: ['materials', 'assets'],
    causes: ['A material from a different Nexus instance was passed.', 'A custom material was disposed by another owner.'],
    solutions: ['Use a material returned by this engine\'s nx.materials.create() or nx.materials.createCustom().'],
  },
  MATERIAL_COMPILE_FAILED: {
    id: 'NEXUS3D-1015',
    category: 'shader',
    severity: 'error',
    subsystem: 'materials',
    summary: 'A material failed to compile on the active backend.',
    explanation: 'The renderer threw while compiling a probe scene with the material. Shader compilation errors or invalid material state are the usual causes.',
    api: ['materials', 'performance'],
    causes: ['Shader source or node graph has errors.', 'A texture or uniform does not match the material.', 'The backend cannot compile this material.'],
    solutions: ['Run nx.materials.compile(material) to isolate the material.', 'Check the browser console for shader compiler output.', 'Switch the material to a supported TSL NodeMaterial or Three.js material type.'],
  },
  ASSET_LOAD_FAILED: {
    id: 'NEXUS3D-1016',
    category: 'asset',
    severity: 'error',
    subsystem: 'assets',
    summary: 'An asset could not be loaded.',
    explanation: 'Loading a model or other asset failed. The asset manager reports the failure and disposes partial resources.',
    api: ['assets'],
    causes: ['The URL is wrong, unreachable, or blocked by CORS.', 'The network request failed, timed out, or was aborted.', 'The worker or decoder could not start.'],
    solutions: ['Check the URL and network response.', 'Pass a decoderPath when the default decoder location is unavailable.', 'Load the asset again after fixing the network problem.'],
  },
  ASSET_INVALID_FORMAT: {
    id: 'NEXUS3D-1017',
    category: 'asset',
    severity: 'error',
    subsystem: 'assets',
    summary: 'The asset file format is invalid.',
    explanation: 'The loaded file could not be parsed as the requested format or does not match its extension.',
    api: ['assets'],
    causes: ['The file is corrupt or truncated.', 'The extension or format option does not match the file contents.'],
    solutions: ['Check that the URL returns the expected file.', 'Set format explicitly if the URL has no useful extension.'],
  },
  ASSET_UNSUPPORTED: {
    id: 'NEXUS3D-1018',
    category: 'asset',
    severity: 'error',
    subsystem: 'assets',
    summary: 'The asset format or feature is not supported.',
    explanation: 'The asset uses a format extension or model feature that Nexus 3D cannot load or instantiate.',
    api: ['assets'],
    causes: ['The file extension is not in the supported asset format list.', 'The model uses unsupported compression or an unsupported feature.'],
    solutions: ['Convert the asset to a supported format such as GLB.', 'Check the asset format list in docs/API.md and the error hint.'],
  },
  ASSET_ABORTED: {
    id: 'NEXUS3D-1019',
    category: 'asset',
    severity: 'error',
    subsystem: 'assets',
    summary: 'An asset load was aborted.',
    explanation: 'The caller cancelled an asset load before it finished through the AbortSignal passed to load(). Engine disposal during a load rejects with DISPOSED instead.',
    api: ['assets'],
    causes: ['The caller aborted the signal passed to load().'],
    solutions: ['Start the load again with a fresh AbortController signal if the asset is still needed.', 'Do not reuse an aborted signal for a new load.'],
  },
  BACKEND_FALLBACK: {
    id: 'NEXUS3D-W001',
    category: 'backend',
    severity: 'warning',
    subsystem: 'renderer',
    summary: 'The engine fell back from WebGPU to WebGL2.',
    explanation: 'backend "auto" could not start WebGPU, so the engine initialized on WebGL2. All public APIs remain available, but WebGPU-only GPU paths and device limits do not apply.',
    api: ['createNexus', 'capabilities', 'diagnostics'],
    causes: ['The browser has no navigator.gpu or no WebGPU adapter.', 'WebGPU initialization failed or was blocked.'],
    solutions: ['Check snapshot.backends.webgpu.detail for the exact reason.', 'Use nx.capabilities.snapshot() to adapt quality settings to WebGL2 limits.'],
  },
  MATERIAL_UNSUPPORTED: {
    id: 'NEXUS3D-W002',
    category: 'shader',
    severity: 'warning',
    subsystem: 'materials',
    summary: 'A material is not supported on the active backend.',
    explanation: 'nx.materials.compile() reported a material as unsupported. The material handle exists, but the active backend cannot compile it reliably.',
    api: ['materials', 'capabilities', 'diagnostics'],
    causes: ['A custom Three.js material type outside the supported list was compiled.', 'The material is not a TSL NodeMaterial and its type is not supported by WebGPURenderer on this backend.'],
    solutions: ['Use a TSL NodeMaterial such as MeshStandardNodeMaterial, or a supported Three.js material type.', 'Read cap.limit in the compile result for the material-specific reason.'],
  },
  UNKNOWN_ERROR: {
    id: 'NEXUS3D-9000',
    category: 'runtime',
    severity: 'error',
    subsystem: 'engine',
    summary: 'An unknown error occurred.',
    explanation: 'A thrown value was not a NexusError. diagnoseError() still returns a structured report with the original message and cause.',
    api: ['diagnoseError', 'diagnostics'],
    causes: ['Application code or a third-party library threw an error inside an engine callback.', 'A non-Error value was thrown.'],
    solutions: ['Inspect message and cause for the original problem.', 'Fix the underlying exception; if it comes from Nexus 3D, report the code and message.'],
  },
};

/** @internal Catalog entry returned by diagnosticCatalog(). */
export interface DiagnosticCatalogEntry {
  /** Unique namespaced diagnostic id, for example `NEXUS3D-1001`. */
  readonly id: string;
  /** Stable diagnostic code. */
  readonly code: DiagnosticCode;
  /** Broad diagnostic category. */
  readonly category: DiagnosticCategory;
  /** Entry severity. */
  readonly severity: DiagnosticSeverity;
  /** Engine subsystem that owns the diagnostic. */
  readonly subsystem: DiagnosticSubsystem;
  /** One-line summary of the problem. */
  readonly summary: string;
  /** Detailed explanation of why the problem happens. */
  readonly explanation: string;
  /** Public APIs or API areas related to the diagnostic. */
  readonly api: readonly string[];
  /** Possible causes, most likely first. */
  readonly causes: readonly string[];
  /** Suggested solutions, safest first. */
  readonly solutions: readonly string[];
}

/** @internal Returns every built-in structured diagnostic definition in stable code order. */
export function diagnosticCatalog(): readonly DiagnosticCatalogEntry[] {
  const codes = Object.keys(DIAGNOSTICS) as DiagnosticCode[];
  return codes.map((code) => {
    const definition = DIAGNOSTICS[code];
    return {
      id: definition.id,
      code,
      category: definition.category,
      severity: definition.severity,
      subsystem: definition.subsystem,
      summary: definition.summary,
      explanation: definition.explanation,
      api: definition.api.slice(),
      causes: definition.causes.slice(),
      solutions: definition.solutions.slice(),
    };
  });
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function causeOf(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  const cause = (error as Error & { cause?: unknown }).cause;
  if (cause === undefined) return undefined;
  return cause instanceof Error ? cause.message : String(cause);
}

function buildDiagnostic(
  definition: DiagnosticDefinition,
  code: DiagnosticCode,
  message: string,
  details: { path?: string; hint?: string; backend?: Backend; cause?: string; frame?: number },
): NexusDiagnostic {
  const diagnostic: NexusDiagnostic = {
    id: definition.id,
    code,
    category: definition.category,
    severity: definition.severity,
    subsystem: definition.subsystem,
    summary: definition.summary,
    explanation: definition.explanation,
    message,
    api: definition.api,
    causes: definition.causes,
    solutions: definition.solutions,
    ...(details.path !== undefined ? { path: details.path } : {}),
    ...(details.hint !== undefined ? { hint: details.hint } : {}),
    ...(details.backend !== undefined ? { backend: details.backend } : {}),
    ...(details.cause !== undefined ? { cause: details.cause } : {}),
    ...(details.frame !== undefined ? { frame: details.frame } : {}),
  };
  return diagnostic;
}

/**
 * Converts any thrown value into a structured diagnostic. Nexus errors use their catalog
 * entry; other errors use `UNKNOWN_ERROR`. The function never throws.
 */
export function diagnoseError(error: unknown, context: DiagnosticContext = {}): NexusDiagnostic {
  if (isNexusError(error)) {
    const definition = DIAGNOSTICS[error.code] ?? DIAGNOSTICS.UNKNOWN_ERROR;
    const code: DiagnosticCode = DIAGNOSTICS[error.code] === undefined ? 'UNKNOWN_ERROR' : error.code;
    return buildDiagnostic(definition, code, error.message, {
      ...(error.path ?? context.path !== undefined ? { path: error.path ?? context.path } : {}),
      ...(error.hint !== undefined ? { hint: error.hint } : {}),
      ...(context.backend !== undefined ? { backend: context.backend } : {}),
      ...(causeOf(error) !== undefined ? { cause: causeOf(error) } : {}),
      ...(context.frame !== undefined ? { frame: context.frame } : {}),
    });
  }
  const definition = DIAGNOSTICS.UNKNOWN_ERROR;
  return buildDiagnostic(definition, 'UNKNOWN_ERROR', messageOf(error), {
    ...(context.path !== undefined ? { path: context.path } : {}),
    ...(context.backend !== undefined ? { backend: context.backend } : {}),
    ...(causeOf(error) !== undefined ? { cause: causeOf(error) } : {}),
    ...(context.frame !== undefined ? { frame: context.frame } : {}),
  });
}

/** @internal Creates the warning entry for a WebGL2 fallback. */
export function createBackendFallbackDiagnostic(
  reason: string,
  context: DiagnosticContext = {},
): NexusDiagnostic {
  const definition = DIAGNOSTICS.BACKEND_FALLBACK;
  return buildDiagnostic(definition, 'BACKEND_FALLBACK', `WebGPU fell back to WebGL2: ${reason}`, {
    ...(context.backend !== undefined ? { backend: context.backend } : {}),
    ...(context.frame !== undefined ? { frame: context.frame } : {}),
  });
}

/** @internal Creates the warning entry for an unsupported material compile result. */
export function createMaterialUnsupportedDiagnostic(
  result: MaterialCompileResult,
  context: DiagnosticContext = {},
): NexusDiagnostic {
  const definition = DIAGNOSTICS.MATERIAL_UNSUPPORTED;
  return buildDiagnostic(
    definition,
    'MATERIAL_UNSUPPORTED',
    `Material "${result.name}" (${result.materialId}) is not supported on the ${result.backend} backend.`,
    {
      path: 'materials.compile',
      hint: result.limit,
      backend: context.backend ?? result.backend,
      ...(context.frame !== undefined ? { frame: context.frame } : {}),
    },
  );
}

/** @internal Default maximum number of diagnostic entries kept in history. */
export const DIAGNOSTICS_CAPACITY = 100;

/** @internal Options for the engine's diagnostics store. */
export interface DiagnosticsOptions {
  /** Active graphics backend. */
  readonly backend: Backend;
  /** Returns the current engine frame number. */
  readonly getFrame: () => number;
  /** Maximum number of entries kept in history. */
  readonly capacity?: number;
}

/** @internal Stores recent structured diagnostics for one engine instance. */
export class Diagnostics implements DiagnosticsApi {
  private readonly backend: Backend;
  private readonly getFrame: () => number;
  private readonly capacity: number;
  private readonly entries: NexusDiagnostic[] = [];
  private readonly recordedErrors = new WeakSet<object>();

  constructor(options: DiagnosticsOptions) {
    this.backend = options.backend;
    this.getFrame = options.getFrame;
    this.capacity = Math.max(1, options.capacity ?? DIAGNOSTICS_CAPACITY);
  }

  /** @internal Records a NexusError with the active backend and frame. */
  recordError(error: NexusError): void {
    if (this.recordedErrors.has(error)) return;
    this.recordedErrors.add(error);
    this.push(diagnoseError(error, this.context()));
  }

  /** @internal Records the WebGL2 fallback warning produced during engine creation. */
  recordBackendFallback(reason: string): void {
    this.push(createBackendFallbackDiagnostic(reason, this.context()));
  }

  /** @internal Records an unsupported material compile warning. */
  recordUnsupportedMaterial(result: MaterialCompileResult): void {
    this.push(createMaterialUnsupportedDiagnostic(result, this.context()));
  }

  history(): readonly NexusDiagnostic[] {
    return this.entries.slice();
  }

  snapshot(): DiagnosticsSnapshot {
    const entries = this.entries.slice();
    let error = 0;
    let warning = 0;
    let info = 0;
    for (const entry of entries) {
      if (entry.severity === 'error') error += 1;
      else if (entry.severity === 'warning') warning += 1;
      else info += 1;
    }
    return {
      backend: this.backend,
      capacity: this.capacity,
      entries,
      counts: { error, warning, info, total: entries.length },
    };
  }

  explain(error: unknown, context: DiagnosticContext = {}): NexusDiagnostic {
    const merged: DiagnosticContext = {
      backend: context.backend ?? this.backend,
      ...(context.path !== undefined ? { path: context.path } : {}),
      frame: context.frame ?? this.getFrame(),
    };
    return diagnoseError(error, merged);
  }

  clear(): this {
    this.entries.length = 0;
    return this;
  }

  private context(): DiagnosticContext {
    return { backend: this.backend, frame: this.getFrame() };
  }

  private push(entry: NexusDiagnostic): void {
    this.entries.push(entry);
    while (this.entries.length > this.capacity) {
      this.entries.shift();
    }
  }
}
