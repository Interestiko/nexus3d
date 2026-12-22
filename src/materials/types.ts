import type { Material } from 'three';
import type { Backend, ColorInput } from '../core/types.js';
import type { NexusTexture } from '../textures/types.js';
import type { LayeredMaterialOptions } from './layered.js';

/** Face culling side for a material. */
export type MaterialSide = 'front' | 'back' | 'double';

/** Built-in material models. */
export type MaterialType = 'standard' | 'physical' | 'subsurface';

/** Material model reported by a material handle, including custom materials. */
export type MaterialKind = MaterialType | 'custom';

/** Built-in material presets, including descriptive surface presets. */
export type MaterialPreset =
  | 'standard'
  | 'matte'
  | 'metal'
  | 'plastic'
  | 'glass'
  | 'emissive'
  | 'subsurface'
  | 'rusty-metal'
  | 'wet-concrete'
  | 'weathered-wood'
  | 'polished-glass'
  | 'rough-stone'
  | 'painted-plastic'
  | 'brushed-steel';

/** Human-readable description of one built-in material preset. */
export interface MaterialPresetInfo {
  /** Preset identifier accepted by `MaterialOptions.preset`. */
  readonly preset: MaterialPreset;
  /** Short display name. */
  readonly name: string;
  /** One-sentence description of the look and the supported properties behind it. */
  readonly description: string;
  /** Material model produced by the preset. */
  readonly type: MaterialType;
  /** Lowercase search tags for choosing a preset from a description. */
  readonly tags: readonly string[];
}

/** Stable issue code returned by `nx.materials.validate()`. */
export type MaterialValidationIssueCode =
  | 'invalid-value'
  | 'unsupported-feature'
  | 'invalid-texture'
  | 'disposed-resource';

/** One finding of `nx.materials.validate()`. */
export interface MaterialValidationIssue {
  /** Severity of the finding. Material validation reports errors only. */
  readonly severity: 'error';
  /** Stable issue code. */
  readonly code: MaterialValidationIssueCode;
  /** Option path of the finding, such as `material.roughness`. */
  readonly path: string;
  /** Human-readable description. */
  readonly message: string;
  /** Suggested fix. */
  readonly hint?: string;
}

/** Result of `nx.materials.validate()`. */
export interface MaterialValidationReport {
  /** True when no issue was found. */
  readonly valid: boolean;
  /** One finding for the first invalid option. */
  readonly issues: readonly MaterialValidationIssue[];
}

/** Cheap translucency settings for the subsurface material model. */
export interface SubsurfaceOptions {
  /** Scattered tint. Default: '#ff5a36'. */
  color?: ColorInput;
  /** Normal distortion. Range 0 to 1. Default: 0.1. */
  distortion?: number;
  /** Uniform ambient scattering. Range 0 to 5. Default: 0.05. */
  ambient?: number;
  /** Strength of the scattered light term. Range 0 to 5. Default: 0.5. */
  attenuation?: number;
  /** Focus of the scattered light term. Range 0.1 to 20. Default: 2. */
  power?: number;
  /** Multiplier for the scattered light term. Range 0 to 100. Default: 10. */
  scale?: number;
}

/** Options for a built-in material. */
export interface MaterialOptions {
  /** Preset that supplies base values before explicit fields are applied. */
  preset?: MaterialPreset;
  /** Material model. Inferred from the preset and fields when omitted. */
  type?: MaterialType;
  /** Optional display name. The name is part of the cache key, so named and unnamed materials with identical options are separate entries. */
  name?: string;
  /** Base color. Default: '#cccccc'. */
  color?: ColorInput;
  /** Metalness. Range 0 to 1. Default: 0. */
  metalness?: number;
  /** Roughness. Range 0 to 1. Default: 0.5. */
  roughness?: number;
  /** Environment lighting intensity multiplier for this material. Range 0 to 20. Default: 1. */
  envMapIntensity?: number;
  /** Emissive color. Default: '#000000'. */
  emissive?: ColorInput;
  /** Emissive intensity. Range 0 to 10. Default: 1. */
  emissiveIntensity?: number;
  /** Opacity. Range 0 to 1. Default: 1. */
  opacity?: number;
  /** Enables alpha blending. Default: true when opacity is below 1. */
  transparent?: boolean;
  /** Fragments below this alpha are discarded. Range 0 to 1. Default: 0. */
  alphaTest?: number;
  /** Write to the depth buffer. Default: true. */
  depthWrite?: boolean;
  /** Face culling side. Default: 'front'. */
  side?: MaterialSide;

  /** Base color map. Sampled as sRGB. */
  map?: NexusTexture;
  /** Tangent-space normal map. Sampled as linear data. */
  normalMap?: NexusTexture;
  /** Normal map strength as one number or [x, y]. Range 0 to 10. Default: [1, 1]. */
  normalScale?: number | readonly [number, number];
  /** Bump map for height-based shading without tangent-space normals. Uses the color texture space. */
  bumpMap?: NexusTexture;
  /** Bump map depth multiplier. Range 0 to 10. Default: 1. */
  bumpScale?: number;
  /** Linear height map used for parallax UV offset. Reads the red channel. Sampled as linear data. */
  heightMap?: NexusTexture;
  /** Parallax offset strength when `heightMap` is set. Range 0 to 0.25. Default: 0.02. A value of 0 disables the offset. */
  parallaxScale?: number;
  /** Roughness map. Reads the green channel. Sampled as linear data. */
  roughnessMap?: NexusTexture;
  /** Metalness map. Reads the blue channel. Sampled as linear data. */
  metalnessMap?: NexusTexture;
  /** Emissive map. Sampled as sRGB. */
  emissiveMap?: NexusTexture;
  /** Vertex displacement height map. Sampled as linear data. */
  displacementMap?: NexusTexture;
  /** Displacement height multiplier. Range -100 to 100. Default: 1. */
  displacementScale?: number;
  /** Displacement height offset. Range -100 to 100. Default: 0. */
  displacementBias?: number;
  /** Ambient occlusion map. Reads the red channel. Sampled as linear data. */
  aoMap?: NexusTexture;
  /** Ambient occlusion strength. Range 0 to 10. Default: 1. */
  aoMapIntensity?: number;
  /** Alpha map. Reads the green channel. Sampled as linear data. */
  alphaMap?: NexusTexture;
  /** Transmission map. Reads the red channel. Sampled as linear data. Needs a physical material. */
  transmissionMap?: NexusTexture;
  /** Thickness map. Reads the green channel. Sampled as linear data. Needs a physical material. */
  thicknessMap?: NexusTexture;
  /** Clearcoat strength map. Reads the red channel. Sampled as linear data. Needs a physical material. */
  clearcoatMap?: NexusTexture;
  /** Clearcoat roughness map. Reads the green channel. Sampled as linear data. Needs a physical material. */
  clearcoatRoughnessMap?: NexusTexture;
  /** Clearcoat normal map. Sampled as linear data. Needs a physical material. */
  clearcoatNormalMap?: NexusTexture;
  /** Clearcoat normal strength as one number or [x, y]. Range 0 to 10. Default: [1, 1]. Needs a physical material. */
  clearcoatNormalScale?: number | readonly [number, number];
  /** Sheen color map. Sampled as sRGB. Needs a physical material. */
  sheenColorMap?: NexusTexture;
  /** Sheen roughness map. Reads the green channel. Sampled as linear data. Needs a physical material. */
  sheenRoughnessMap?: NexusTexture;
  /** Specular intensity map. Reads the alpha channel. Sampled as linear data. Needs a physical material. */
  specularIntensityMap?: NexusTexture;
  /** Specular color map. Sampled as sRGB. Needs a physical material. */
  specularColorMap?: NexusTexture;
  /** Iridescence strength map. Reads the red channel. Sampled as linear data. Needs a physical material. */
  iridescenceMap?: NexusTexture;
  /** Iridescence thickness map. Reads the green channel. Sampled as linear data. Needs a physical material. */
  iridescenceThicknessMap?: NexusTexture;
  /** Anisotropy strength and direction map. Reads roughness (G) and direction (B). Sampled as linear data. Needs a physical material. */
  anisotropyMap?: NexusTexture;
  /** Anisotropy direction rotation in degrees. Range -360 to 360. Default: 0. Needs a physical material. */
  anisotropyRotation?: number;

  /** Transmitted light fraction. Range 0 to 1. Default: 0. Infers a physical material. */
  transmission?: number;
  /** Glass thickness used by transmission and attenuation. Range 0 to 100. Default: 0. */
  thickness?: number;
  /** Index of refraction. Range 1 to 2.333. Default: 1.5. */
  ior?: number;
  /** Light color absorbed through the material. Default: '#ffffff'. */
  attenuationColor?: ColorInput;
  /** Distance for attenuation. Range 0.0001 to 10000, or omitted for no limit. */
  attenuationDistance?: number;
  /** Clearcoat layer strength. Range 0 to 1. Default: 0. */
  clearcoat?: number;
  /** Clearcoat layer roughness. Range 0 to 1. Default: 0. */
  clearcoatRoughness?: number;
  /** Sheen layer strength. Range 0 to 1. Default: 0. */
  sheen?: number;
  /** Sheen tint. Default: '#ffffff'. */
  sheenColor?: ColorInput;
  /** Sheen roughness. Range 0 to 1. Default: 1. */
  sheenRoughness?: number;
  /** Specular reflection strength. Range 0 to 1. Default: 1. */
  specularIntensity?: number;
  /** Specular reflection tint. Default: '#ffffff'. */
  specularColor?: ColorInput;
  /** Iridescence strength. Range 0 to 1. Default: 0. */
  iridescence?: number;
  /** Anisotropy strength. Range 0 to 1. Default: 0. */
  anisotropy?: number;
  /** Dispersion strength. Range 0 to 10. Default: 0. */
  dispersion?: number;
  /** Subsurface scattering settings. Infers a subsurface material. */
  subsurface?: SubsurfaceOptions;
}

/** Options for registering a custom Three.js material. */
export interface CustomMaterialOptions {
  /** Optional display name. Defaults to the Three.js material name or the handle id. */
  name?: string;
}

/** A public material handle. Materials are owned by the engine material library. */
export interface NexusMaterial {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Material model or kind. */
  readonly type: MaterialKind;
  /** Preset that created the material, or null. */
  readonly preset: MaterialPreset | null;
  /** True for a custom material handle. */
  readonly custom: boolean;
  /** True after disposal. */
  readonly disposed: boolean;
}

/** Result status for one material compile attempt. */
export type MaterialCompileStatus = 'compiled' | 'unsupported';

/** Compile state of one material on the current backend. */
export interface MaterialCompileResult {
  /** Material id. */
  readonly materialId: string;
  /** Material display name. */
  readonly name: string;
  /** Material kind. */
  readonly type: MaterialKind;
  /** Graphics backend used for compiling. */
  readonly backend: Backend;
  /** Compile status. */
  readonly status: MaterialCompileStatus;
  /** True when the result came from the shader compile cache. */
  readonly cached: boolean;
  /** Precise backend limit when status is 'unsupported'. */
  readonly limit?: string;
}

/** Report returned by `nx.materials.compile()`. */
export interface MaterialCompileReport {
  /** Graphics backend used for compiling. */
  readonly backend: Backend;
  /** Result for each compiled material. */
  readonly results: readonly MaterialCompileResult[];
  /** Number of compiled materials. */
  readonly compiled: number;
  /** Number of unsupported materials. */
  readonly unsupported: number;
}

/** Compile cache counts for the current backend. */
export interface ShaderCacheSnapshot {
  /** Graphics backend of this cache. */
  readonly backend: Backend;
  /** Number of cache entries. */
  readonly entries: number;
  /** Number of compiled entries. */
  readonly compiled: number;
  /** Number of unsupported entries. */
  readonly unsupported: number;
  /** Number of cache hits. */
  readonly hits: number;
}

/** Material library state returned by `nx.materials.snapshot()`. */
export interface MaterialLibrarySnapshot {
  /** Number of live material handles. */
  readonly materials: number;
  /** Live built-in materials. */
  readonly builtIn: number;
  /** Live custom materials. */
  readonly custom: number;
  /** Material creation requests that reused an existing cached material. */
  readonly cacheHits: number;
  /** Shader compile cache counters. */
  readonly shaderCache: ShaderCacheSnapshot;
}

/** The public material library surface at `nx.materials`. */
export interface MaterialLibraryApi {
  /** Creates or reuses a built-in material from validated options. */
  create(options?: MaterialOptions): NexusMaterial;
  /** Creates a PBR material with coherent surface and layer maps generated by the engine texture library. */
  createLayered(options: LayeredMaterialOptions): NexusMaterial;
  /** Registers a custom Three.js material, such as a TSL NodeMaterial. */
  createCustom(material: Material, options?: CustomMaterialOptions): NexusMaterial;
  /** Returns the built-in preset catalog with names, descriptions, models, and search tags. */
  presets(): readonly MaterialPresetInfo[];
  /** Validates built-in material options without throwing and reports the first invalid value, unsupported field, or bad texture. */
  validate(options?: MaterialOptions): MaterialValidationReport;
  /**
   * Compiles materials on the current backend. Pass no argument to compile every
   * material in the library. Unsupported materials return a precise `limit`.
   */
  compile(target?: NexusMaterial | readonly NexusMaterial[]): Promise<MaterialCompileReport>;
  /** Releases a custom material handle and its Three.js material. */
  disposeCustom(handle: NexusMaterial): void;
  /** Returns a copy of all material handles. */
  list(): readonly NexusMaterial[];
  /** Returns library and shader cache counts. */
  snapshot(): MaterialLibrarySnapshot;
}
