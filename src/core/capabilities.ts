import { ENVIRONMENT_PRESET_NAMES } from '../environment/validation.js';
import type { EnvironmentPreset } from '../environment/types.js';
import { SUPPORTED_CUSTOM_MATERIAL_TYPES, MATERIAL_PRESETS, MATERIAL_TYPES } from '../materials/validation.js';
import type { MaterialPreset, MaterialType } from '../materials/types.js';
import { QUALITY_PRESET_NAMES } from '../pipeline/quality.js';
import type { EffectName, PipelineState, QualityPreset } from '../pipeline/types.js';
import type { LightType } from '../scene/types.js';
import {
  MAX_PROCEDURAL_TEXTURE_SIZE,
  PROCEDURAL_TEXTURE_TYPES,
  TEXTURE_WRAPS,
} from '../textures/validation.js';
import type { ProceduralTextureType, TextureWrap } from '../textures/types.js';
import type { Backend } from './types.js';

/** Support state of one capability. */
export type CapabilityStatus = 'supported' | 'unsupported' | 'conditional';

/** One capability with a support status and an explanation. */
export interface Capability {
  /** Support state. `conditional` means the feature works only under the conditions in `detail`. */
  readonly status: CapabilityStatus;
  /** Short explanation of the status, limits, or fallback. */
  readonly detail: string;
}

/** Device limits reported by the active graphics backend. */
export interface DeviceLimitsSnapshot {
  /** Where the limits came from: `webgpu`, `webgl2`, or `unavailable`. */
  readonly source: 'webgpu' | 'webgl2' | 'unavailable';
  /** Numeric limits keyed by backend limit or parameter name. Empty when unavailable. */
  readonly limits: Readonly<Record<string, number>>;
  /** WebGPU device features. Empty for WebGL2 and when unavailable. */
  readonly features: readonly string[];
}

/** Runtime capability report returned by `nx.capabilities.snapshot()`. */
export interface CapabilitiesSnapshot {
  /** Active graphics backend. */
  readonly backend: Backend;
  /** Reason the engine fell back from WebGPU to WebGL2, or null when no fallback is active. */
  readonly fallbackReason: string | null;
  /** Availability of each rendering backend. */
  readonly backends: {
    /** WebGPU status. */
    readonly webgpu: Capability;
    /** WebGL2 status. */
    readonly webgl2: Capability;
  };
  /** Material system capabilities. */
  readonly materials: {
    /** Built-in material models. */
    readonly models: readonly MaterialType[];
    /** Named built-in material presets. */
    readonly presets: readonly MaterialPreset[];
    /** Supported material feature groups. */
    readonly features: readonly string[];
    /** Custom material support. */
    readonly customMaterials: Capability;
    /** Offline shader and probe compilation. */
    readonly compile: Capability;
  };
  /** Texture system capabilities. */
  readonly textures: {
    /** Procedural texture patterns. */
    readonly proceduralTypes: readonly ProceduralTextureType[];
    /** Texture wrap modes. */
    readonly wrapModes: readonly TextureWrap[];
    /** Maximum width or height of a procedural texture in pixels. */
    readonly maxProceduralSize: number;
    /** Procedural texture generation. */
    readonly procedural: Capability;
    /** Image texture loading. */
    readonly loadedImages: Capability;
    /** Pixel formats and decoder support for textures. */
    readonly formats: Capability;
  };
  /** Lighting, environment, and shadow capabilities. */
  readonly lighting: {
    /** Light types accepted by `scene.lights.add()`. */
    readonly lightTypes: readonly LightType[];
    /** Built-in procedural environment presets. */
    readonly environmentPresets: readonly EnvironmentPreset[];
    /** Shadow map support for the current engine options. */
    readonly shadows: Capability;
    /** Light types that can cast shadows. */
    readonly shadowCasters: readonly string[];
    /** Allowed shadow map size range in pixels. */
    readonly shadowMapSize: {
      /** Minimum shadow map size in pixels. */
      readonly min: number;
      /** Maximum shadow map size in pixels. */
      readonly max: number;
    };
    /** True when the engine was created with `shadows: true`. */
    readonly shadowsEnabled: boolean;
  };
  /** Shader capabilities. */
  readonly shaders: {
    /** TSL NodeMaterial support. */
    readonly nodeMaterials: Capability;
    /** Three.js material types accepted by `createCustom()` in addition to NodeMaterials. */
    readonly customMaterialTypes: readonly string[];
    /** Per-material compile reports. */
    readonly compileReports: Capability;
    /** Per-backend shader compile cache. */
    readonly compileCache: Capability;
  };
  /** Post-processing capabilities. */
  readonly postProcessing: {
    /** Quality presets accepted by `nx.pipeline.configure()`. */
    readonly qualityPresets: readonly QualityPreset[];
    /** Pipeline effects, their status, and their current enable and fallback state. */
    readonly effects: readonly {
      /** Effect name. */
      readonly name: EffectName;
      /** Support state of the primary path. */
      readonly status: CapabilityStatus;
      /** Primary path, fallback, and backend notes. */
      readonly detail: string;
      /** True when the effect is currently enabled (particles: the active scene has particles). */
      readonly enabled: boolean;
      /** True when the fallback path of an enabled effect is active. */
      readonly fallbackActive: boolean;
    }[];
  };
  /** Optional Rapier physics adapter capability. */
  readonly physics: Capability;
  /** Limits reported by the active backend. */
  readonly deviceLimits: DeviceLimitsSnapshot;
  /** Backend or API restrictions that callers must respect. */
  readonly restrictions: readonly Capability[];
}

/** Runtime capability discovery surface at `nx.capabilities`. */
export interface CapabilitiesApi {
  /** Returns a fresh capability report. Does not change engine state. */
  snapshot(): CapabilitiesSnapshot;
}

/** @internal Providers used by the engine to answer capability queries. */
export interface CapabilitiesOptions {
  /** Active graphics backend. */
  readonly backend: Backend;
  /** Renderer whose backend context and device are inspected. */
  readonly renderer: unknown;
  /** True when shadow maps are enabled in the engine options. */
  readonly shadowsEnabled: boolean;
  /** WebGPU fallback reason, or null. */
  readonly fallbackReason: string | null;
  /** Returns the current pipeline state. */
  readonly getPipelineState: () => PipelineState;
  /** Returns whether the active scene has particles and whether a particle fallback is active. */
  readonly getParticleState: () => { readonly active: boolean; readonly fallbackActive: boolean };
}

const LIGHT_TYPES: readonly LightType[] = ['ambient', 'hemisphere', 'directional', 'point', 'spot'];
const SHADOW_CASTERS: readonly string[] = ['directional', 'point', 'spot'];
const MATERIAL_FEATURES: readonly string[] = [
  'pbr-metalness-roughness',
  'physical-clearcoat',
  'physical-transmission',
  'physical-iridescence',
  'physical-anisotropy',
  'physical-dispersion',
  'sheen',
  'specular',
  'subsurface-translucency',
  'emissive',
  'transparency',
  'alpha-test',
  'normal-mapping',
  'displacement',
  'ambient-occlusion-map',
];

const EFFECT_DEFINITIONS: readonly {
  readonly name: EffectName;
  readonly status: CapabilityStatus;
  readonly detail: string;
}[] = [
  {
    name: 'ao',
    status: 'conditional',
    detail: 'Ambient occlusion with a GTAO primary path and an SSAO fallback.',
  },
  {
    name: 'ssr',
    status: 'conditional',
    detail: 'Screen-space reflections; the fallback keeps environment lighting and skips screen-space reflections.',
  },
  {
    name: 'gi',
    status: 'conditional',
    detail:
      'Screen-space GI; the fallback keeps environment lighting and other effects. On WebGPU the primary path requires the rg11b10ufloat-renderable feature.',
  },
  {
    name: 'contactShadows',
    status: 'conditional',
    detail: 'Screen-space contact shadows along the first directional light; the fallback skips the pass.',
  },
  {
    name: 'fog',
    status: 'conditional',
    detail: 'Volumetric fog with a single-tap analytic fog fallback.',
  },
  {
    name: 'bloom',
    status: 'conditional',
    detail: 'Multi-mip bloom with a cheap threshold-and-glow fallback.',
  },
  {
    name: 'dof',
    status: 'conditional',
    detail: 'Bokeh depth of field with a simple depth-blur fallback.',
  },
  {
    name: 'colorGrading',
    status: 'conditional',
    detail: 'Color grading with a fallback that skips the saturation stage.',
  },
  {
    name: 'antiAliasing',
    status: 'conditional',
    detail: 'SMAA anti-aliasing with an FXAA fallback.',
  },
  {
    name: 'particles',
    status: 'supported',
    detail: 'Particle sprites; present when the active scene has particle systems.',
  },
];

const WEBGPU_LIMIT_KEYS: readonly string[] = [
  'maxTextureDimension1D',
  'maxTextureDimension2D',
  'maxTextureDimension3D',
  'maxTextureArrayLayers',
  'maxBindGroups',
  'maxBindGroupsPlusVertexBuffers',
  'maxBindingsPerBindGroup',
  'maxDynamicUniformBuffersPerPipelineLayout',
  'maxDynamicStorageBuffersPerPipelineLayout',
  'maxSampledTexturesPerShaderStage',
  'maxSamplersPerShaderStage',
  'maxStorageBuffersPerShaderStage',
  'maxStorageTexturesPerShaderStage',
  'maxUniformBuffersPerShaderStage',
  'maxUniformBufferBindingSize',
  'maxStorageBufferBindingSize',
  'minUniformBufferOffsetAlignment',
  'minStorageBufferOffsetAlignment',
  'maxVertexBuffers',
  'maxBufferSize',
  'maxVertexAttributes',
  'maxVertexBufferArrayStride',
  'maxInterStageShaderVariables',
  'maxColorAttachments',
  'maxColorAttachmentBytesPerSample',
  'maxComputeWorkgroupStorageSize',
  'maxComputeInvocationsPerWorkgroup',
  'maxComputeWorkgroupSizeX',
  'maxComputeWorkgroupSizeY',
  'maxComputeWorkgroupSizeZ',
  'maxComputeWorkgroupsPerDimension',
  'maxImmediateSize',
];

const WEBGL2_PARAMETERS: readonly (readonly [string, number])[] = [
  ['MAX_TEXTURE_SIZE', 0x0d33],
  ['MAX_CUBE_MAP_TEXTURE_SIZE', 0x851c],
  ['MAX_RENDERBUFFER_SIZE', 0x84e8],
  ['MAX_TEXTURE_IMAGE_UNITS', 0x8872],
  ['MAX_VERTEX_TEXTURE_IMAGE_UNITS', 0x8b4c],
  ['MAX_COMBINED_TEXTURE_IMAGE_UNITS', 0x8b4d],
  ['MAX_VERTEX_ATTRIBS', 0x8869],
  ['MAX_VERTEX_UNIFORM_VECTORS', 0x8dfb],
  ['MAX_FRAGMENT_UNIFORM_VECTORS', 0x8dfd],
  ['MAX_VARYING_VECTORS', 0x8dfc],
  ['MAX_SAMPLES', 0x8d57],
  ['MAX_DRAW_BUFFERS', 0x8824],
  ['MAX_COLOR_ATTACHMENTS', 0x8cdf],
  ['MAX_ARRAY_TEXTURE_LAYERS', 0x88ff],
  ['MAX_3D_TEXTURE_SIZE', 0x8073],
  ['MAX_ELEMENT_INDEX', 0x8d6b],
  ['MAX_UNIFORM_BUFFER_BINDINGS', 0x8a2f],
];

interface WebGPUBackendLike {
  readonly isWebGPUBackend?: boolean;
  readonly device?: {
    readonly limits?: Readonly<Record<string, unknown>>;
    readonly features?: Iterable<string>;
  };
}

interface WebGLBackendLike {
  readonly isWebGLBackend?: boolean;
  readonly gl?: WebGL2RenderingContext | null;
}

function hasWebGPU(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator && navigator.gpu !== undefined;
}

function effectRuntimeState(
  state: PipelineState,
  name: Exclude<EffectName, 'particles'>,
): { enabled: boolean; fallbackActive: boolean } {
  switch (name) {
    case 'ao':
      return { enabled: state.ao.enabled, fallbackActive: state.ao.fallbackActive };
    case 'ssr':
      return { enabled: state.ssr.enabled, fallbackActive: state.ssr.fallbackActive };
    case 'gi':
      return { enabled: state.gi.enabled, fallbackActive: state.gi.fallbackActive };
    case 'contactShadows':
      return {
        enabled: state.contactShadows.enabled,
        fallbackActive: state.contactShadows.fallbackActive,
      };
    case 'fog':
      return { enabled: state.fog.enabled, fallbackActive: state.fog.fallbackActive };
    case 'bloom':
      return { enabled: state.bloom.enabled, fallbackActive: state.bloom.fallbackActive };
    case 'dof':
      return { enabled: state.dof.enabled, fallbackActive: state.dof.fallbackActive };
    case 'colorGrading':
      return {
        enabled: state.colorGrading.enabled,
        fallbackActive: state.colorGrading.fallbackActive,
      };
    case 'antiAliasing':
      return {
        enabled: state.antiAliasing.enabled,
        fallbackActive: state.antiAliasing.fallbackActive,
      };
  }
}

/** @internal Implements runtime capability discovery for one engine instance. */
export class Capabilities implements CapabilitiesApi {
  private readonly options: CapabilitiesOptions;
  private webgl2Available: boolean | null = null;

  constructor(options: CapabilitiesOptions) {
    this.options = options;
  }

  snapshot(): CapabilitiesSnapshot {
    const { backend, fallbackReason, shadowsEnabled } = this.options;
    const pipeline = this.options.getPipelineState();
    const deviceLimits = this.deviceLimits();
    const particleState = this.options.getParticleState();

    const webgpuBackend = this.webgpuBackend(backend, fallbackReason);
    const webgl2Backend = this.webgl2Backend(backend);
    const customMaterialTypes = SUPPORTED_CUSTOM_MATERIAL_TYPES.slice();
    const restrictions: Capability[] = [
      {
        status: 'conditional',
        detail:
          'Custom Three.js materials must be TSL NodeMaterial instances or one of: ' +
          `${customMaterialTypes.join(', ')}. Other material types report unsupported in compile().`,
      },
      {
        status: 'conditional',
        detail:
          'Texture, shadow-map, and render-target sizes must fit deviceLimits. When a device limit blocks a primary effect path, the pipeline uses the documented fallback.',
      },
    ];
    if (backend === 'webgl2') {
      restrictions.push({
        status: 'conditional',
        detail:
          'WebGL2 is active: WebGPU-only features such as WebGPU device features are unavailable, and post-processing effects use their documented fallbacks when a primary path cannot be built.',
      });
    } else if (!deviceLimits.features.includes('rg11b10ufloat-renderable')) {
      restrictions.push({
        status: 'conditional',
        detail:
          'The WebGPU device does not report rg11b10ufloat-renderable; screen-space GI uses its environment-only fallback.',
      });
    }

    return {
      backend,
      fallbackReason,
      backends: { webgpu: webgpuBackend, webgl2: webgl2Backend },
      materials: {
        models: MATERIAL_TYPES.slice(),
        presets: MATERIAL_PRESETS.slice(),
        features: MATERIAL_FEATURES.slice(),
        customMaterials: {
          status: 'conditional',
          detail:
            'createCustom() accepts TSL NodeMaterial instances and these Three.js material types: ' +
            `${customMaterialTypes.join(', ')}. Other material types compile as unsupported.`,
        },
        compile: {
          status: 'supported',
          detail:
            'nx.materials.compile() reports compiled and unsupported materials per backend and caches results.',
        },
      },
      textures: {
        proceduralTypes: PROCEDURAL_TEXTURE_TYPES.slice(),
        wrapModes: TEXTURE_WRAPS.slice(),
        maxProceduralSize: MAX_PROCEDURAL_TEXTURE_SIZE,
        procedural: {
          status: 'supported',
          detail:
            `nx.textures.create() generates ${PROCEDURAL_TEXTURE_TYPES.join(', ')} textures up to ` +
            `${MAX_PROCEDURAL_TEXTURE_SIZE} x ${MAX_PROCEDURAL_TEXTURE_SIZE} pixels.`,
        },
        loadedImages: {
          status: 'conditional',
          detail:
            'nx.textures.load(url) decodes images with the browser image decoder; supported formats depend on the browser.',
        },
        formats: {
          status: 'conditional',
          detail:
            'Procedural textures are generated as RGBA8 data textures. Image textures decode PNG, JPEG, WebP, GIF, and AVIF when the browser supports them. glTF assets can use Draco and KTX2 decoders configured by options.decoderPath.',
        },
      },
      lighting: {
        lightTypes: LIGHT_TYPES.slice(),
        environmentPresets: ENVIRONMENT_PRESET_NAMES.slice(),
        shadows: {
          status: shadowsEnabled ? 'supported' : 'conditional',
          detail: shadowsEnabled
            ? 'Shadow maps are enabled. Directional, point, and spot lights can cast shadows.'
            : 'Shadow maps are disabled by options.shadows; create the engine with shadows: true to use them.',
        },
        shadowCasters: SHADOW_CASTERS.slice(),
        shadowMapSize: { min: 64, max: 4096 },
        shadowsEnabled,
      },
      shaders: {
        nodeMaterials: {
          status: 'supported',
          detail:
            'TSL NodeMaterial instances are supported on both WebGPU and WebGL2 through nx.materials.createCustom().',
        },
        customMaterialTypes,
        compileReports: {
          status: 'supported',
          detail: 'nx.materials.compile() returns one report entry per material with backend and cache state.',
        },
        compileCache: {
          status: 'supported',
          detail: 'Compile results are cached per backend and material, and invalidated when the material version changes.',
        },
      },
      postProcessing: {
        qualityPresets: QUALITY_PRESET_NAMES.slice(),
        effects: EFFECT_DEFINITIONS.map((definition) => {
          if (definition.name === 'particles') {
            return {
              name: definition.name,
              status: definition.status,
              detail: definition.detail,
              enabled: particleState.active,
              fallbackActive: particleState.fallbackActive,
            };
          }
          const runtime = effectRuntimeState(pipeline, definition.name);
          const status: CapabilityStatus = runtime.fallbackActive
            ? 'conditional'
            : runtime.enabled
              ? 'supported'
              : definition.status;
          return {
            name: definition.name,
            status,
            detail: definition.detail,
            enabled: runtime.enabled,
            fallbackActive: runtime.fallbackActive,
          };
        }),
      },
      physics: {
        status: 'conditional',
        detail:
          'Optional physics adapter in nexus3d/physics. Install the optional peer dependency listed in nexus3d-api.json and import createPhysics from nexus3d/physics; the core entry never loads physics code.',
      },
      deviceLimits,
      restrictions,
    };
  }

  private webgpuBackend(backend: Backend, fallbackReason: string | null): Capability {
    if (backend === 'webgpu') {
      return { status: 'supported', detail: 'WebGPU is the active rendering backend.' };
    }
    if (fallbackReason !== null) {
      return { status: 'unsupported', detail: fallbackReason };
    }
    if (hasWebGPU()) {
      return {
        status: 'conditional',
        detail:
          'The WebGPU API is present, but the engine was created with backend: "webgl2". Create it with backend: "auto" or "webgpu" to use WebGPU.',
      };
    }
    return {
      status: 'unsupported',
      detail: 'WebGPU is not available in this environment (navigator.gpu is missing).',
    };
  }

  private webgl2Backend(backend: Backend): Capability {
    if (backend === 'webgl2') {
      return { status: 'supported', detail: 'WebGL2 is the active rendering backend.' };
    }
    if (this.canUseWebGL2()) {
      return {
        status: 'conditional',
        detail:
          'WebGL2 is available as a fallback. Create the engine with backend: "webgl2" to use it.',
      };
    }
    return { status: 'unsupported', detail: 'WebGL2 is not available in this environment.' };
  }

  private canUseWebGL2(): boolean {
    if (this.webgl2Available !== null) return this.webgl2Available;
    let available = false;
    try {
      if (typeof document !== 'undefined' && typeof WebGL2RenderingContext !== 'undefined') {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (gl !== null) {
          available = true;
          gl.getExtension('WEBGL_lose_context')?.loseContext();
        }
      }
    } catch {
      available = false;
    }
    this.webgl2Available = available;
    return available;
  }

  private deviceLimits(): DeviceLimitsSnapshot {
    const backendInfo = (this.options.renderer as { backend?: unknown } | null)?.backend;
    if (this.options.backend === 'webgpu') {
      const device = (backendInfo as WebGPUBackendLike | undefined)?.device;
      if (device?.limits === undefined || device.limits === null) {
        return { source: 'unavailable', limits: {}, features: [] };
      }
      const limits: Record<string, number> = {};
      for (const key of WEBGPU_LIMIT_KEYS) {
        const value = device.limits[key];
        if (typeof value === 'number' && Number.isFinite(value)) limits[key] = value;
      }
      const features: string[] = [];
      if (device.features !== undefined && device.features !== null) {
        try {
          for (const feature of device.features) {
            if (typeof feature === 'string') features.push(feature);
          }
        } catch {
          // A broken feature set is reported as no features; limits stay usable.
        }
      }
      features.sort();
      return { source: 'webgpu', limits, features };
    }

    const webglBackend = backendInfo as WebGLBackendLike | undefined;
    const renderer = this.options.renderer as { getContext?: () => unknown } | null;
    const fromContext =
      typeof renderer?.getContext === 'function' ? renderer.getContext() : undefined;
    const gl = webglBackend?.gl ?? (fromContext as WebGL2RenderingContext | undefined);
    if (gl === undefined || gl === null || typeof gl.getParameter !== 'function') {
      return { source: 'unavailable', limits: {}, features: [] };
    }
    const limits: Record<string, number> = {};
    for (const [name, parameter] of WEBGL2_PARAMETERS) {
      try {
        const value: unknown = gl.getParameter(parameter);
        if (typeof value === 'number' && Number.isFinite(value)) limits[name] = value;
      } catch {
        // Some parameters may be unavailable on a lost context; keep the others.
      }
    }
    return { source: 'webgl2', limits, features: [] };
  }
}
