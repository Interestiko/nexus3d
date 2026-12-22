import type { AssetFormat } from '../assets/types.js';
import type { ColorInput, ToneMappingOptions, ToneMappingState, Vec3 } from '../core/types.js';
import type { EnvironmentOptions, EnvironmentPreset } from '../environment/types.js';
import type { MaterialOptions, MaterialPreset, NexusMaterial } from '../materials/types.js';
import type { ParticleBlending } from '../particles/types.js';
import type { PipelineOptions } from '../pipeline/types.js';
import type { ProceduralTextureOptions, TextureWrap } from '../textures/types.js';
import type { GeometryOptions, LightOptions, LightType, ObjectOptions } from './types.js';

/** Lighting environment section of a scene document. */
export interface SceneEnvironmentDocument {
  /** Environment preset, or null when a texture is used. */
  preset: EnvironmentPreset | null;
  /** Document texture id, or null when a preset is used. */
  textureId: string | null;
  /** Environment light intensity. */
  intensity: number;
  /** Environment rotation around the Y axis in degrees. */
  rotation: number;
}

/** Rendering settings captured with a scene document. */
export interface SceneRenderingDocument {
  /** Resolved tone mapping state. */
  toneMapping: ToneMappingState;
  /** Complete pipeline options including quality and effect settings. */
  pipeline: PipelineOptions;
}

/** One texture resource of a scene document. */
export interface SceneTextureDocument {
  /** Document-local texture id. */
  id: string;
  /** Display name. */
  name: string;
  /** Texture source kind. */
  source: 'procedural' | 'loaded';
  /** Texture width in pixels. */
  width: number;
  /** Texture height in pixels. */
  height: number;
  /** Complete procedural options, or null for image textures. */
  procedural: ProceduralTextureOptions | null;
  /** Source URL for loaded textures, or null for procedural textures. */
  url: string | null;
  /** Horizontal and vertical repeat. */
  repeat: readonly [number, number];
  /** Horizontal and vertical offset. */
  offset: readonly [number, number];
  /** Wrap mode. */
  wrap: TextureWrap;
  /** UV rotation around the texture center in degrees. Default: 0 when omitted. */
  rotation?: number;
  /** Anisotropic filtering level from 1 to 16. Default: 1 when omitted. */
  anisotropy?: number;
  /** True to generate mipmaps. Default: true when omitted. */
  generateMipmaps?: boolean;
}

/** One material resource of a scene document. */
export interface SceneMaterialDocument {
  /** Document-local material id. */
  id: string;
  /** Display name. */
  name: string;
  /** Built-in material with complete options, or custom material that needs an external handle. */
  kind: 'builtin' | 'custom';
  /** Material model for built-ins, or Three.js material type for custom materials. */
  type: string;
  /** Built-in material preset, or null. */
  preset: MaterialPreset | null;
  /** Complete built-in material fields without texture handles, or null for custom materials. */
  options: MaterialOptions | null;
  /** Texture slots mapped to document texture ids. */
  textures: Readonly<Record<string, string>>;
}

/** One asset resource referenced by scene instances. */
export interface SceneAssetDocument {
  /** Document-local asset id. */
  id: string;
  /** Display name of the asset. */
  name: string;
  /** Resolved source URL. */
  url: string;
  /** Asset container format. */
  format: AssetFormat;
}

/** Resource table of a scene document. */
export interface SceneResourcesDocument {
  /** Texture resources referenced by materials and the environment. */
  textures: readonly SceneTextureDocument[];
  /** Material resources referenced by scene objects. */
  materials: readonly SceneMaterialDocument[];
  /** Asset resources referenced by scene instances. */
  assets: readonly SceneAssetDocument[];
}

/** Camera entry of a scene document. */
export interface SceneCameraDocument {
  /** Document-local camera id. */
  id: string;
  /** Display name. */
  name: string;
  /** Vertical field of view in degrees. */
  fov: number;
  /** Near clipping plane. */
  near: number;
  /** Far clipping plane. */
  far: number;
  /** Camera position. */
  position: Vec3;
  /** Point the camera aims at. */
  lookAt: Vec3;
}

/** Light entry of a scene document. */
export interface SceneLightDocument {
  /** Document-local light id. */
  id: string;
  /** Display name. */
  name: string;
  /** Light type. */
  type: LightType;
  /** Light intensity. */
  intensity: number;
  /** Light color for ambient, directional, point, and spot lights. */
  color?: ColorInput;
  /** Sky color for hemisphere lights. */
  skyColor?: ColorInput;
  /** Ground color for hemisphere lights. */
  groundColor?: ColorInput;
  /** Light position for directional, point, and spot lights. */
  position?: Vec3;
  /** Target point for directional and spot lights. */
  target?: Vec3;
  /** Cone half-angle in degrees for spot lights. */
  angle?: number;
  /** Cone edge softness for spot lights. */
  penumbra?: number;
  /** Range for point and spot lights. */
  distance?: number;
  /** Falloff exponent for point and spot lights. */
  decay?: number;
  /** Shadow casting flag for directional, point, and spot lights. */
  castShadow?: boolean;
  /** Shadow map resolution for shadow-casting lights. */
  shadowMapSize?: number;
  /** Shadow camera half-size for directional lights. */
  shadowCameraSize?: number;
  /** Shadow camera near plane for directional and spot lights. */
  shadowNear?: number;
  /** Shadow camera far plane for directional and spot lights. */
  shadowFar?: number;
  /** Shadow depth bias. */
  shadowBias?: number;
  /** Shadow normal bias. */
  shadowNormalBias?: number;
  /** Shadow edge blur radius. */
  shadowRadius?: number;
}

/** Geometry object entry of a scene document. */
export interface SceneObjectDocument {
  /** Document-local object id. */
  id: string;
  /** Display name. */
  name: string;
  /** Resolved geometry options. */
  geometry: GeometryOptions;
  /** Document material id in `resources.materials`. */
  materialId: string;
  /** Object position. */
  position: Vec3;
  /** Object rotation in degrees. */
  rotation: Vec3;
  /** Object scale. */
  scale: Vec3;
  /** Shadow casting flag. */
  castShadow: boolean;
  /** Shadow receiving flag. */
  receiveShadow: boolean;
  /** Visibility flag. */
  visible: boolean;
}

/** Particle system entry of a scene document. */
export interface SceneParticleDocument {
  /** Document-local particle system id. */
  id: string;
  /** Display name. */
  name: string;
  /** Number of particles. */
  count: number;
  /** Emitter position. */
  position: Vec3;
  /** Particle color. */
  color: ColorInput;
  /** Particle size in world units. */
  size: number;
  /** Rise speed multiplier. */
  speed: number;
  /** Horizontal spawn radius. */
  spread: number;
  /** Rise height before looping. */
  height: number;
  /** Overall opacity. */
  opacity: number;
  /** Blend mode. */
  blending: ParticleBlending;
  /** True when the Points fallback is in use. */
  fallback: boolean;
  /** True when the system is enabled. */
  enabled: boolean;
}

/** One level of a LOD group document entry. */
export interface SceneLodLevelDocument {
  /** Maximum camera distance in meters for this level. */
  distance: number;
  /** Document object id in `objects`. */
  objectId: string;
}

/** LOD group entry of a scene document. */
export interface SceneLodDocument {
  /** Document-local LOD group id. */
  id: string;
  /** Display name. */
  name: string;
  /** Detail levels ordered from nearest to farthest. */
  levels: readonly SceneLodLevelDocument[];
  /** Distance multiplier applied to level thresholds. */
  distanceScale: number;
  /** Hysteresis margin around each threshold. */
  hysteresis: number;
  /** True when distance switching is enabled. */
  enabled: boolean;
}

/** Asset instance entry of a scene document. */
export interface SceneInstanceDocument {
  /** Document-local instance id. */
  id: string;
  /** Display name. */
  name: string;
  /** Document asset id in `resources.assets`. */
  assetId: string;
  /** Root position. */
  position: Vec3;
  /** Root rotation in degrees. */
  rotation: Vec3;
  /** Root scale. */
  scale: Vec3;
  /** Visibility flag. */
  visible: boolean;
  /** Shadow casting flag. */
  castShadow: boolean;
  /** Shadow receiving flag. */
  receiveShadow: boolean;
  /** Active animation clip name, or null when stopped. */
  animation: string | null;
}

/**
 * Versioned JSON scene document produced by `scene.serialize()` and accepted by
 * `nx.scenes.deserialize()`. All ids are document-local and differ from runtime handle ids.
 */
export interface SceneDocument {
  /** Document schema version. Currently `1`. */
  schemaVersion: 1;
  /** Scene display name. */
  name: string;
  /** Background color, or null for no background. */
  background: ColorInput | null;
  /** Environment lighting settings, or null when environment lighting is off. */
  environment: SceneEnvironmentDocument | null;
  /** Captured tone mapping and pipeline settings. */
  rendering: SceneRenderingDocument;
  /** Referenced textures, materials, and assets. */
  resources: SceneResourcesDocument;
  /** Scene cameras. */
  cameras: readonly SceneCameraDocument[];
  /** Document camera id of the active camera, or null when the scene has no cameras. */
  activeCameraId: string | null;
  /** Scene lights. */
  lights: readonly SceneLightDocument[];
  /** Scene geometry objects. */
  objects: readonly SceneObjectDocument[];
  /** Scene particle systems. */
  particles: readonly SceneParticleDocument[];
  /** Scene LOD groups. */
  lods: readonly SceneLodDocument[];
  /** Scene asset instances. */
  instances: readonly SceneInstanceDocument[];
}

/** Options for `validateSceneDocument()` and `nx.scenes.validate()`. */
export interface SceneValidateOptions {
  /** External material handles keyed by document material id. When omitted, custom materials produce warnings; when provided, missing or disposed handles produce errors. */
  materials?: Readonly<Record<string, NexusMaterial>>;
}

/** Options for `nx.scenes.deserialize()`. */
export interface SceneDeserializeOptions {
  /** External material handles keyed by document material id. Required when the document contains custom materials. */
  materials?: Readonly<Record<string, NexusMaterial>>;
  /** Apply the document tone mapping and pipeline settings to the engine. Default: true. */
  rendering?: boolean;
  /** Make the deserialized scene the active scene. Default: true. */
  activate?: boolean;
  /** Overrides the scene name from the document. */
  name?: string;
}

/** Severity of one scene validation issue. */
export type SceneValidationIssueSeverity = 'error' | 'warning';

/** Stable issue codes returned by scene validation and inspection. */
export type SceneValidationIssueCode =
  | 'invalid-document'
  | 'invalid-field'
  | 'duplicate-id'
  | 'missing-reference'
  | 'custom-material-external'
  | 'missing-external-material'
  | 'disposed-resource'
  | 'world-not-serialized'
  | 'invalid-change';

/** One validation or inspection finding. */
export interface SceneValidationIssue {
  /** Error issues make a document invalid; warnings do not block deserialization. */
  readonly severity: SceneValidationIssueSeverity;
  /** Stable issue code. */
  readonly code: SceneValidationIssueCode;
  /** Document or scene path of the finding. */
  readonly path: string;
  /** Human-readable description. */
  readonly message: string;
  /** Suggested fix. */
  readonly hint?: string;
}

/** Result of validating a scene document or a live scene. */
export interface SceneValidationReport {
  /** True when the report contains no error issues. */
  readonly valid: boolean;
  /** Error issues only. */
  readonly errors: readonly SceneValidationIssue[];
  /** Warning issues only. */
  readonly warnings: readonly SceneValidationIssue[];
  /** All issues in traversal order. */
  readonly issues: readonly SceneValidationIssue[];
}

/** Kind of a scene dependency edge. */
export type SceneDependencyKind = 'material' | 'texture' | 'asset' | 'environment';

/** One reference edge between scene entries and resources. */
export interface SceneDependency {
  /** Source id: object, material, instance, or scene id. */
  readonly from: string;
  /** Target resource id: material, texture, or asset document id. */
  readonly to: string;
  /** Relationship kind. */
  readonly kind: SceneDependencyKind;
}

/** Camera entry of `scene.inspect()` with active state. */
export interface SceneInspectedCamera {
  /** Document-local camera id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Vertical field of view in degrees. */
  readonly fov: number;
  /** Near clipping plane. */
  readonly near: number;
  /** Far clipping plane. */
  readonly far: number;
  /** Camera position. */
  readonly position: Vec3;
  /** Point the camera aims at. */
  readonly lookAt: Vec3;
  /** True for the active camera. */
  readonly active: boolean;
}

/** Object entry of `scene.inspect()` with resolved material and LOD details. */
export interface SceneInspectedObject {
  /** Document-local object id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Resolved geometry options. */
  readonly geometry: GeometryOptions;
  /** Object position. */
  readonly position: Vec3;
  /** Object rotation in degrees. */
  readonly rotation: Vec3;
  /** Object scale. */
  readonly scale: Vec3;
  /** Shadow casting flag. */
  readonly castShadow: boolean;
  /** Shadow receiving flag. */
  readonly receiveShadow: boolean;
  /** Visibility flag. */
  readonly visible: boolean;
  /** Document material id in `resources.materials`. */
  readonly materialId: string;
  /** Material display name. */
  readonly materialName: string;
  /** True for built-in materials whose full options are in the document, false for custom materials. */
  readonly materialResolved: boolean;
  /** True for custom materials that need an external handle on deserialization. */
  readonly materialCustom: boolean;
  /** Document texture ids used by the object material. */
  readonly textureIds: readonly string[];
  /** Document LOD group id that uses this object, or null. */
  readonly lodId: string | null;
}

/** Counts of top-level scene entries. */
export interface SceneInspectionSummary {
  /** Number of geometry objects. */
  readonly objects: number;
  /** Number of cameras. */
  readonly cameras: number;
  /** Number of lights. */
  readonly lights: number;
  /** Number of particle systems. */
  readonly particles: number;
  /** Number of LOD groups. */
  readonly lods: number;
  /** Number of material resources. */
  readonly materials: number;
  /** Number of texture resources. */
  readonly textures: number;
  /** Number of asset resources. */
  readonly assets: number;
  /** Number of asset instances. */
  readonly instances: number;
  /** Number of dependency edges. */
  readonly dependencies: number;
}

/** Read-only analysis of one scene returned by `scene.inspect()`. */
export interface SceneInspection {
  /** Runtime scene id. */
  readonly sceneId: string;
  /** Scene display name. */
  readonly name: string;
  /** True when the scene is disposed. Inspection still works after disposal. */
  readonly disposed: boolean;
  /** Background color as a hex string, or null. */
  readonly background: string | null;
  /** Environment settings with document-local texture id, or null. */
  readonly environment: SceneEnvironmentDocument | null;
  /** Captured rendering settings. */
  readonly rendering: SceneRenderingDocument;
  /** Camera entries including the active flag. */
  readonly cameras: readonly SceneInspectedCamera[];
  /** Document id of the active camera, or null. */
  readonly activeCameraId: string | null;
  /** Light entries. */
  readonly lights: readonly SceneLightDocument[];
  /** Object entries with material and LOD details. */
  readonly objects: readonly SceneInspectedObject[];
  /** Particle system entries. */
  readonly particles: readonly SceneParticleDocument[];
  /** LOD group entries. */
  readonly lods: readonly SceneLodDocument[];
  /** Asset instance entries. */
  readonly instances: readonly SceneInstanceDocument[];
  /** Material, texture, and asset resources. */
  readonly resources: SceneResourcesDocument;
  /** Reference edges between scene entries and resources in deterministic order. */
  readonly dependencies: readonly SceneDependency[];
  /** Number of world-owned attachments that are not part of the document. */
  readonly worldAttachmentCount: number;
  /** Validation and runtime issues for this scene. */
  readonly issues: readonly SceneValidationIssue[];
  /** Entry counts. */
  readonly summary: SceneInspectionSummary;
}

/** Partial update for one scene object. */
export interface SceneObjectUpdate {
  /** Id of the object to update. */
  id: string;
  /** New display name. */
  name?: string;
  /** New position. */
  position?: Vec3;
  /** New rotation in degrees. */
  rotation?: Vec3;
  /** New scale. */
  scale?: Vec3 | number;
  /** New visibility. */
  visible?: boolean;
  /** New shadow casting flag. */
  castShadow?: boolean;
  /** New shadow receiving flag. */
  receiveShadow?: boolean;
}

/** Material replacement for one scene object. */
export interface SceneObjectMaterialReplacement {
  /** Id of the object whose material is replaced. */
  id: string;
  /** Built-in material options or a material handle from the same engine. */
  material: MaterialOptions | NexusMaterial;
}

/** Duplicate operation for one scene object. */
export interface SceneObjectDuplicate {
  /** Id of the object to duplicate. */
  id: string;
  /** Optional display name for the copy. Defaults to the source name followed by " copy". */
  name?: string;
  /** Optional position override for the copy. */
  position?: Vec3;
  /** Optional rotation override in degrees. */
  rotation?: Vec3;
  /** Optional scale override for the copy. */
  scale?: Vec3 | number;
}

/** Object changes for `scene.apply()`. */
export interface SceneObjectChanges {
  /** Objects to add in order. */
  add?: readonly ObjectOptions[];
  /** Objects to update by id. */
  update?: readonly SceneObjectUpdate[];
  /** Objects whose material is replaced by id. */
  replaceMaterial?: readonly SceneObjectMaterialReplacement[];
  /** Objects to duplicate by id. */
  duplicate?: readonly SceneObjectDuplicate[];
  /** Object ids to remove and dispose. Objects used by a LOD group are rejected. */
  remove?: readonly string[];
}

/** Partial update for one scene light. Only fields valid for the light type are accepted. */
export interface SceneLightUpdate {
  /** Id of the light to update. */
  id: string;
  /** New intensity. */
  intensity?: number;
  /** New light color for ambient, directional, point, and spot lights. */
  color?: ColorInput;
  /** New sky color for hemisphere lights. */
  skyColor?: ColorInput;
  /** New ground color for hemisphere lights. */
  groundColor?: ColorInput;
  /** New position for directional, point, and spot lights. */
  position?: Vec3;
  /** New target for directional and spot lights. */
  target?: Vec3;
  /** New range for point and spot lights. */
  distance?: number;
  /** New falloff exponent for point and spot lights. */
  decay?: number;
  /** New cone angle in degrees for spot lights. */
  angle?: number;
  /** New cone edge softness for spot lights. */
  penumbra?: number;
}

/** Light changes for `scene.apply()`. */
export interface SceneLightChanges {
  /** Lights to add in order. */
  add?: readonly LightOptions[];
  /** Lights to update by id. */
  update?: readonly SceneLightUpdate[];
  /** Light ids to remove and dispose. */
  remove?: readonly string[];
}

/** Partial update for one scene camera. */
export interface SceneCameraUpdate {
  /** Id of the camera to update. */
  id: string;
  /** New position. */
  position?: Vec3;
  /** New look-at target. */
  lookAt?: Vec3;
  /** New vertical field of view in degrees. */
  fov?: number;
  /** New near clipping plane. */
  near?: number;
  /** New far clipping plane. */
  far?: number;
}

/** Camera changes for `scene.apply()`. */
export interface SceneCameraChanges {
  /** Cameras to update by id. */
  update?: readonly SceneCameraUpdate[];
  /** Id of the camera to set as active. */
  setActive?: string;
}

/** Rendering changes for `scene.apply()`. */
export interface SceneRenderingChanges {
  /** Partial tone mapping update applied to the engine. */
  toneMapping?: ToneMappingOptions;
  /** Partial pipeline update applied to the engine. */
  pipeline?: PipelineOptions;
}

/**
 * Partial scene changes applied atomically by `scene.apply()`. Omitted fields and
 * sections leave the current state unchanged; `null` clears background or environment.
 */
export interface SceneChanges {
  /** New background color, or null to clear the background. */
  background?: ColorInput | null;
  /** Environment update with omitted fields kept, or null to turn environment lighting off. */
  environment?: EnvironmentOptions | null;
  /** Tone mapping and pipeline changes applied to the engine. */
  rendering?: SceneRenderingChanges;
  /** Object additions, updates, material replacements, duplicates, and removals. */
  objects?: SceneObjectChanges;
  /** Light additions, updates, and removals. */
  lights?: SceneLightChanges;
  /** Camera updates and active camera selection. */
  cameras?: SceneCameraChanges;
}

/** One duplicated object entry in a modification report. */
export interface SceneDuplicatedObject {
  /** Id of the source object. */
  readonly sourceId: string;
  /** Runtime id of the new copy. */
  readonly objectId: string;
  /** Display name of the new copy. */
  readonly name: string;
}

/** Object part of `SceneModificationReport`. */
export interface SceneObjectModificationSummary {
  /** Runtime ids of added objects. */
  readonly added: readonly string[];
  /** Runtime ids of updated objects. */
  readonly updated: readonly string[];
  /** Runtime ids of objects whose material was replaced. */
  readonly replacedMaterial: readonly string[];
  /** New copies created from existing objects. */
  readonly duplicated: readonly SceneDuplicatedObject[];
  /** Runtime ids of removed objects. */
  readonly removed: readonly string[];
}

/** Light part of `SceneModificationReport`. */
export interface SceneLightModificationSummary {
  /** Runtime ids of added lights. */
  readonly added: readonly string[];
  /** Runtime ids of updated lights. */
  readonly updated: readonly string[];
  /** Runtime ids of removed lights. */
  readonly removed: readonly string[];
}

/** Camera part of `SceneModificationReport`. */
export interface SceneCameraModificationSummary {
  /** Runtime ids of updated cameras. */
  readonly updated: readonly string[];
  /** Runtime id of the active camera after the change, or null. */
  readonly activeCameraId: string | null;
}

/** Report returned by `scene.apply()`. */
export interface SceneModificationReport {
  /** Runtime scene id. */
  readonly sceneId: string;
  /** True when a background change was requested. */
  readonly backgroundChanged: boolean;
  /** True when an environment change was requested. */
  readonly environmentChanged: boolean;
  /** True when tone mapping or pipeline changes were applied. */
  readonly renderingChanged: boolean;
  /** Object changes performed. */
  readonly objects: SceneObjectModificationSummary;
  /** Light changes performed. */
  readonly lights: SceneLightModificationSummary;
  /** Camera changes performed. */
  readonly cameras: SceneCameraModificationSummary;
}
