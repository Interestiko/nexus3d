import type { Group } from 'three';
import type { Vec3 } from '../core/types.js';
import type { AnimationLoopMode } from '../animations/types.js';
import type { NexusMaterial } from '../materials/types.js';
import type { NexusScene } from '../scene/types.js';

/** Container formats recognized by the asset pipeline. */
export type AssetFormat = 'gltf' | 'glb';

/** @internal Container formats recognized by the asset pipeline, in display order. */
export const ASSET_FORMATS: readonly AssetFormat[] = ['glb', 'gltf'];

/** Directory layout or explicit files for local decoders. */
export interface AssetDecoderPaths {
  /** Directory that holds the Draco decoder files. */
  draco?: string;
  /** Directory that holds the Basis transcoder files for KTX2. */
  ktx2?: string;
}

/**
 * Local decoder location. A string is a base directory that contains a
 * `draco/` and a `ktx2/` folder. An object sets each folder directly.
 * When omitted, Three.js bundled local decoder files are used.
 */
export type DecoderPathOption = string | AssetDecoderPaths;

/** Progress snapshot delivered to `onProgress` while an asset loads. */
export interface AssetProgress {
  /** Stage that produced this event. */
  readonly phase: 'download' | 'parse' | 'done';
  /** Downloaded bytes so far. */
  readonly loaded: number;
  /** Total bytes when known, otherwise 0. */
  readonly total: number;
  /** `loaded / total`, clamped from 0 to 1. 0 while the total is unknown. */
  readonly ratio: number;
}

/** Options for `nexus.assets.load()`. */
export interface AssetLoadOptions {
  /** Stable key used for the download and parse cache. Defaults to the resolved URL. */
  cacheKey?: string;
  /** Extra HTTP headers for the asset download. */
  headers?: Record<string, string>;
  /** Called with download progress and stage changes. */
  onProgress?: (progress: AssetProgress) => void;
  /** Cancels the download and load. The load rejects with `ASSET_ABORTED`. */
  signal?: AbortSignal;
}

/** Stable warning codes reported for imported assets. */
export type AssetImportWarningCode =
  | 'unsupported-extension'
  | 'unsupported-material-extension';

/** One non-fatal warning raised while loading an asset that uses data the loader cannot fully preserve. */
export interface AssetImportWarning {
  /** Stable warning code. */
  readonly code: AssetImportWarningCode;
  /** Human-readable explanation of what is ignored or approximated. */
  readonly message: string;
  /** glTF extension name related to this warning. */
  readonly extension?: string;
  /** Suggested corrective action. */
  readonly suggestion: string;
}

/** One morph target discovered on an asset instance mesh. */
export interface AssetMorphTargetInfo {
  /** Mesh name, or the object type when unnamed. */
  readonly mesh: string;
  /** Mesh path from the instance root, joined with `/`. */
  readonly meshPath: string;
  /** Morph target name from the mesh morph target dictionary, or the numeric index as text. */
  readonly target: string;
  /** Morph target dictionary index. */
  readonly index: number;
  /** Current influence weight. */
  readonly weight: number;
}

/** Static information about a loaded asset template. */
export interface AssetStats {
  /** Asset container format. */
  readonly format: AssetFormat;
  /** Download size in bytes. */
  readonly bytes: number;
  /** Node count. */
  readonly nodes: number;
  /** Mesh count. */
  readonly meshes: number;
  /** Geometry count. */
  readonly geometries: number;
  /** Material count. */
  readonly materials: number;
  /** Texture count. */
  readonly textures: number;
  /** Number of compressed textures. */
  readonly compressedTextures: number;
  /** Animation clip count. */
  readonly animations: number;
  /** Names of animation clips. */
  readonly animationNames: readonly string[];
  /** Triangle count. */
  readonly triangles: number;
}

/** Options for playing an asset animation clip. */
export interface AssetAnimationOptions {
  /** Playback mode. Default: `'repeat'`. */
  loop?: AnimationLoopMode;
  /** Time multiplier. Range 0 to 100. Default: 1. */
  speed?: number;
}

/** Options for `asset.instantiate()`. */
export interface AssetInstantiateOptions {
  /** Scene that owns and renders the instance. */
  scene: NexusScene;
  /** Display name for the instance root. Defaults to the asset name. */
  name?: string;
  /** Root position. Default: `[0, 0, 0]`. */
  position?: Vec3;
  /** Root rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
  /** Root scale. A single positive number scales uniformly. Default: 1. */
  scale?: Vec3 | number;
  /** Enable shadow casting on imported meshes. Default: true. */
  castShadow?: boolean;
  /** Enable shadow receiving on imported meshes. Default: true. */
  receiveShadow?: boolean;
  /** Initial visibility. Default: true. */
  visible?: boolean;
  /** Clip name or index to play on creation. `true` plays the first clip. */
  autoplay?: string | number | boolean;
}

/** A public handle for one asset instance placed in a scene. */
export interface NexusAssetInstance {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Id of the source asset. */
  readonly assetId: string;
  /** Native instance root. Use it for advanced scene graph access. */
  readonly object: Group;
  /** Material handles shared with the asset template. */
  readonly materials: readonly NexusMaterial[];
  /** Names of available animation clips. */
  readonly animationNames: readonly string[];
  /** Morph targets discovered on this instance and their current weights. */
  readonly morphTargets: readonly AssetMorphTargetInfo[];
  /** True after disposal. */
  readonly disposed: boolean;
  /** Name of the selected clip, or null when stopped. */
  readonly activeAnimation: string | null;
  /** Sets one morph target influence weight from 0 to 1 and returns this handle. */
  setMorphTarget(mesh: string, target: string, weight: number): this;
  /** Sets root position and returns this handle for chaining. */
  setPosition(x: number, y: number, z: number): this;
  /** Sets rotation in degrees. */
  setRotation(x: number, y: number, z: number): this;
  /** Sets root scale and returns this handle for chaining. */
  setScale(x: number, y: number, z: number): this;
  /** Sets visibility and returns this handle for chaining. */
  setVisible(visible: boolean): this;
  /** Selects and plays an animation clip by name or index. Defaults to the first clip. */
  playAnimation(clip?: string | number, options?: AssetAnimationOptions): this;
  /** Stops animation playback and restores the base pose. */
  stopAnimation(): this;
  /** Advances the animation mixer by a time step in seconds. */
  updateAnimation(deltaSeconds: number): this;
  /** Removes the instance from its scene and releases it. */
  dispose(): void;
}

/** A public handle for a loaded asset template. Dispose it when done. */
export interface NexusAsset {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Resolved source URL. */
  readonly url: string;
  /** Asset container format. */
  readonly format: AssetFormat;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Static statistics for the asset template. */
  readonly stats: AssetStats;
  /** Engine material handles converted from the asset materials. */
  readonly materials: readonly NexusMaterial[];
  /** Names of animation clips in the asset. */
  readonly animationNames: readonly string[];
  /** Non-fatal warnings for unsupported or partially preserved glTF data. */
  readonly warnings: readonly AssetImportWarning[];
  /** Creates an independent instance in a scene. */
  instantiate(options: AssetInstantiateOptions): NexusAssetInstance;
  /** Releases this load reference. The template is freed when no instances or handles remain. */
  dispose(): void;
}

/** Counters and live resource totals for `nx.assets.snapshot()`. */
export interface AssetManagerSnapshot {
  /** Live asset load handles. */
  readonly assets: number;
  /** Live parsed asset templates. */
  readonly templates: number;
  /** Live scene instances. */
  readonly instances: number;
  /** Network downloads started. */
  readonly downloads: number;
  /** Load calls served from a cache or a pending download. */
  readonly cacheHits: number;
  /** Parse operations started. */
  readonly parses: number;
  /** Load calls stopped with `ASSET_ABORTED`. */
  readonly cancelled: number;
  /** Load calls that failed with an error other than cancellation. */
  readonly failed: number;
  /** Load calls still in progress. */
  readonly pending: number;
  /** Downloaded source entries kept in memory. */
  readonly cacheEntries: number;
  /** Live converted geometry count. */
  readonly geometries: number;
  /** Live converted material count. */
  readonly materials: number;
  /** Live converted texture count. */
  readonly textures: number;
  /** Loaded animation clip count. */
  readonly animations: number;
}

/** One node of an asset hierarchy. */
export interface AssetNodeInfo {
  /** Node path from the asset root, joined with `/`. */
  readonly path: string;
  /** Node name, or the object type when unnamed. */
  readonly name: string;
  /** Three.js object type, such as `Group`, `Mesh`, `Bone`, or `LOD`. */
  readonly type: string;
  /** Number of direct children. */
  readonly children: number;
}

/** Geometry and material facts for one mesh in an asset. */
export interface AssetMeshInfo {
  /** Node path from the asset root. */
  readonly path: string;
  /** Mesh name or node name. */
  readonly name: string;
  /** True for skinned meshes. */
  readonly skinned: boolean;
  /** Vertex count. */
  readonly vertices: number;
  /** Triangle count. */
  readonly triangles: number;
  /** True when the geometry uses an index buffer. */
  readonly indexed: boolean;
  /** Geometry attribute names, such as `position`, `normal`, `uv`, or `tangent`. */
  readonly attributes: readonly string[];
  /** Names of the materials assigned to this mesh. */
  readonly materials: readonly string[];
  /** Number of morph targets on the geometry. */
  readonly morphTargets: number;
  /** Number of UV attribute sets (`uv`, `uv1`, `uv2`, and so on) on the geometry. */
  readonly uvSets: number;
  /** True when the geometry has a `color` vertex color attribute. */
  readonly vertexColors: boolean;
  /** True when the geometry has a `tangent` attribute. */
  readonly tangents: boolean;
}

/** One material used by an asset. */
export interface AssetMaterialInfo {
  /** Material name. */
  readonly name: string;
  /** Three.js material type, such as `MeshStandardMaterial`. */
  readonly type: string;
  /** Texture slots that hold a texture, such as `map` or `normalMap`. */
  readonly textureSlots: readonly string[];
  /** True when the material is rendered double sided. */
  readonly doubleSided: boolean;
  /** True when the material is transparent or uses alpha testing. */
  readonly transparent: boolean;
  /** Active PBR features: `clearcoat`, `transmission`, `sheen`, `specular`, `iridescence`, `anisotropy`, `dispersion`, `bump`, `vertex-colors`, `emissive` (emissive color above black), `base-color-map`, `normal-map`, `bump-map`, `clearcoat-map`, `transmission-map`, `sheen-map`, `specular-map`, `iridescence-map`, `anisotropy-map`, or `alpha`. */
  readonly features: readonly string[];
}

/** One texture referenced by an asset material. */
export interface AssetTextureInfo {
  /** Texture name. */
  readonly name: string;
  /** Image width in pixels, or 0 when no image is decoded. */
  readonly width: number;
  /** Image height in pixels, or 0 when no image is decoded. */
  readonly height: number;
  /** True for GPU-compressed textures. */
  readonly compressed: boolean;
  /** Texture slots that reference this texture, such as `map` or `normalMap`. */
  readonly slots: readonly string[];
}

/** One animation clip in an asset. */
export interface AssetAnimationInfo {
  /** Clip name. */
  readonly name: string;
  /** Clip duration in seconds. */
  readonly duration: number;
  /** Number of animation tracks. */
  readonly tracks: number;
  /** Number of tracks whose target node is missing from the asset hierarchy. */
  readonly unresolvedTracks: number;
}

/** Axis-aligned bounds in asset root space. */
export interface AssetBounds {
  /** Minimum corner. */
  readonly min: Vec3;
  /** Maximum corner. */
  readonly max: Vec3;
  /** Size along each axis. */
  readonly size: Vec3;
}

/** Detailed read-only inspection of a loaded asset template. */
export interface AssetInspection {
  /** Asset id. */
  readonly id: string;
  /** Asset display name. */
  readonly name: string;
  /** Resolved source URL. */
  readonly url: string;
  /** Container format. */
  readonly format: AssetFormat;
  /** Downloaded source size in bytes. */
  readonly bytes: number;
  /** Bounds in asset root space. */
  readonly bounds: AssetBounds;
  /** Hierarchy nodes in depth-first order. */
  readonly nodes: readonly AssetNodeInfo[];
  /** Mesh facts in depth-first order. */
  readonly meshes: readonly AssetMeshInfo[];
  /** Materials in template order. */
  readonly materials: readonly AssetMaterialInfo[];
  /** Textures referenced by asset materials. */
  readonly textures: readonly AssetTextureInfo[];
  /** Animation clips. */
  readonly animations: readonly AssetAnimationInfo[];
  /** Number of skeletal skins. */
  readonly skeletons: number;
  /** Total bones across all skeletons. */
  readonly bones: number;
  /** Total rendered triangles before LOD switching. */
  readonly triangles: number;
  /** Total vertices across meshes. */
  readonly vertices: number;
  /** Draw calls for the active meshes and material slots. */
  readonly drawCalls: number;
  /** Number of LOD groups currently present in the template. */
  readonly lodGroups: number;
  /** Largest number of UV sets on any mesh. */
  readonly uvSets: number;
  /** Total morph targets across all active meshes. */
  readonly morphTargets: number;
  /** True when at least one active mesh has vertex colors. */
  readonly vertexColors: boolean;
  /** True when at least one active mesh has tangents. */
  readonly tangents: boolean;
  /** Extension names declared in `extensionsUsed`. */
  readonly extensionsUsed: readonly string[];
  /** Extension names declared in `extensionsRequired`. */
  readonly extensionsRequired: readonly string[];
  /** Used extensions that the loader does not implement and ignores. */
  readonly unsupportedExtensions: readonly string[];
  /** Non-fatal import warnings for unsupported glTF data. */
  readonly warnings: readonly AssetImportWarning[];
}

/** Stable issue codes returned by `nx.assets.validate()`. */
export type AssetValidationIssueCode =
  | 'missing-geometry'
  | 'invalid-positions'
  | 'degenerate-triangles'
  | 'missing-normals'
  | 'invalid-normals'
  | 'missing-uvs'
  | 'missing-material'
  | 'missing-texture-image'
  | 'texture-size-anomaly'
  | 'broken-skeleton'
  | 'invalid-skin-weights'
  | 'unresolved-animation-track'
  | 'missing-animation-clips'
  | 'implausible-bounds'
  | 'material-complexity';

/** One actionable finding of `nx.assets.validate()`. */
export interface AssetValidationIssue {
  /** Stable machine-readable issue code. */
  readonly code: AssetValidationIssueCode;
  /** Severity. Errors fail the report; warnings reduce the score. */
  readonly severity: 'error' | 'warning' | 'info';
  /** Human-readable explanation. */
  readonly message: string;
  /** Optional mesh, material, texture, or clip path. */
  readonly path?: string;
  /** Suggested corrective action. */
  readonly suggestion: string;
  /** Optional measured numeric value. */
  readonly metric?: number;
}

/** Options for `nx.assets.validate()`. */
export interface AssetValidationOptions {
  /** Largest allowed texture edge in pixels. Range 64 to 16384. Default 4096. */
  maxTextureSize?: number;
  /** Warn when the asset has no animation clips. Default false. */
  requireAnimations?: boolean;
  /** Maximum PBR feature count on one material before an info issue. Range 1 to 20. Default 8. */
  maxMaterialFeatures?: number;
}

/** Result of `nx.assets.validate()`. */
export interface AssetValidationReport {
  /** Asset display name. */
  readonly assetName: string;
  /** True when no error-severity issue was found. */
  readonly passed: boolean;
  /** Score from 0 to 100: errors cost 18 points, warnings 4 points. */
  readonly score: number;
  /** All issues, ordered errors first, then warnings, then info. */
  readonly issues: readonly AssetValidationIssue[];
  /** Issue counts by severity. */
  readonly counts: { readonly error: number; readonly warning: number; readonly info: number };
}

/** Options for `nx.assets.optimize()`. */
export interface AssetOptimizeOptions {
  /** Compute MikkTSpace tangents on indexed geometries with UVs that have no tangent attribute. Default true. */
  tangents?: boolean;
  /** Weld duplicate vertices that share all attributes. Default false. */
  weld?: boolean;
  /** Weld tolerance in asset units. Range 0.000001 to 0.1. Default 0.0001. */
  weldTolerance?: number;
  /** Merge sibling static meshes that share one material. Default true. */
  mergeStatic?: boolean;
  /** Replace large static meshes with distance-based LOD chains. Default false. */
  lods?: boolean;
  /** Simplified levels per LOD chain. Integer 1 to 3. Default 1. */
  lodLevels?: number;
  /** Triangle ratio kept per further LOD level. Range 0.1 to 0.9. Default 0.5. */
  lodRatio?: number;
  /** Distance of the first simplified level in meters. Range 0.01 to 10000. Default 25. */
  lodDistance?: number;
  /** Minimum triangles before a mesh gets a LOD chain. Integer 200 to 5000000. Default 800. */
  lodMinTriangles?: number;
}

/** Measured asset resource totals before or after optimization. */
export interface AssetOptimizationTotals {
  /** Total triangles across active meshes. */
  readonly triangles: number;
  /** Total vertices across active meshes. */
  readonly vertices: number;
  /** Estimated draw calls. */
  readonly drawCalls: number;
  /** Distinct live geometries in the template. */
  readonly geometries: number;
  /** Number of LOD groups. */
  readonly lodGroups: number;
}

/** Result of `nx.assets.optimize()`. */
export interface AssetOptimizationReport {
  /** Asset display name. */
  readonly assetName: string;
  /** Totals before optimization. */
  readonly before: AssetOptimizationTotals;
  /** Totals after optimization. */
  readonly after: AssetOptimizationTotals;
  /** Number of geometries that received a tangent attribute. */
  readonly tangentsGenerated: number;
  /** Number of geometries that were welded. */
  readonly weldedGeometries: number;
  /** Number of sibling meshes removed by static merging. */
  readonly mergedMeshes: number;
  /** Number of mesh nodes replaced by LOD chains. */
  readonly lodChains: number;
  /** Number of simplified LOD meshes generated. */
  readonly lodMeshes: number;
  /** True when no action changed the template. */
  readonly unchanged: boolean;
}

/** The public asset pipeline surface at `nx.assets`. */
export interface AssetManagerApi {
  /** Loads a glTF or GLB document. Repeated loads share one download. */
  load(url: string, options?: AssetLoadOptions): Promise<NexusAsset>;
  /** Returns mesh, material, texture, animation, hierarchy, skeleton, and bounds facts for a loaded asset. */
  inspect(asset: NexusAsset): AssetInspection;
  /** Validates a loaded asset and returns actionable geometry, material, skeleton, and animation findings. */
  validate(asset: NexusAsset, options?: AssetValidationOptions): AssetValidationReport;
  /** Optimizes the shared asset template in place and reports the measured result. Create new instances after optimizing. */
  optimize(asset: NexusAsset, options?: AssetOptimizeOptions): Promise<AssetOptimizationReport>;
  /** Returns a copy of all live asset handles. */
  list(): readonly NexusAsset[];
  /** Returns a copy of all live scene instances. */
  listInstances(): readonly NexusAssetInstance[];
  /** Returns a copy of the asset manager counters. */
  snapshot(): AssetManagerSnapshot;
  /** Drops cached downloads. Live assets and instances are not affected. */
  clearCache(): void;
}

