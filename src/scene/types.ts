import type { ColorInput, Vec3 } from '../core/types.js';
import type { EnvironmentOptions, EnvironmentState } from '../environment/types.js';
import type {
  SceneChanges,
  SceneDeserializeOptions,
  SceneDocument,
  SceneInspection,
  SceneModificationReport,
  SceneValidationReport,
  SceneValidateOptions,
} from './document.js';
import type { MaterialOptions, NexusMaterial } from '../materials/types.js';
import type { ParticleManagerApi } from '../particles/types.js';

export type { MaterialOptions, MaterialSide } from '../materials/types.js';

/** Geometry kinds supported by the engine. */
export type GeometryOptions =
  | {
      /** Box geometry. */
      type: 'box';
      /** Box width. Default: 1. */
      width?: number;
      /** Box height. Default: 1. */
      height?: number;
      /** Box depth. Default: 1. */
      depth?: number;
    }
  | {
      /** Sphere geometry. */
      type: 'sphere';
      /** Sphere radius. Default: 1. */
      radius?: number;
      /** Horizontal segment count, 3 to 256. Default: 32. */
      widthSegments?: number;
      /** Vertical segment count, 2 to 256. Default: 16. */
      heightSegments?: number;
    }
  | {
      /** Flat plane geometry. */
      type: 'plane';
      /** Plane width. Default: 1. */
      width?: number;
      /** Plane height. Default: 1. */
      height?: number;
      /** Horizontal segment count, 1 to 256. Default: 1. */
      widthSegments?: number;
      /** Vertical segment count, 1 to 256. Default: 1. */
      heightSegments?: number;
    };

/** Options for `scene.objects.add()`. */
export interface ObjectOptions {
  /** Optional display name. Defaults to a generated id. */
  name?: string;
  /** Geometry shape and dimensions. */
  geometry: GeometryOptions;
  /** Built-in material options or a material handle. Defaults to a standard material. */
  material?: MaterialOptions | NexusMaterial;
  /** Initial position. Default: `[0, 0, 0]`. */
  position?: Vec3;
  /** Initial rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
  /** Uniform or per-axis scale. Default: 1. */
  scale?: Vec3 | number;
  /** Cast shadows. Default: true. */
  castShadow?: boolean;
  /** Receive shadows. Default: true. */
  receiveShadow?: boolean;
  /** Initial visibility. Default: true. */
  visible?: boolean;
}

/** Options for `scene.cameras.add()`. */
export interface CameraOptions {
  /** Optional display name. Defaults to a generated id. */
  name?: string;
  /** Vertical field of view in degrees. Range 1 to 179. Default: 50. */
  fov?: number;
  /** Near clipping plane. Must be less than `far`. Default: 0.1. */
  near?: number;
  /** Far clipping plane. Must be greater than `near`. Default: 1000. */
  far?: number;
  /** Initial camera position. Default: `[0, 0, 5]`. */
  position?: Vec3;
  /** Initial look-at target. Default: `[0, 0, 0]`. */
  lookAt?: Vec3;
}

/** Fields shared by every light type. */
export interface LightBaseOptions {
  /** Optional display name. Defaults to a generated id. */
  name?: string;
  /** Light intensity multiplier. Range 0 to 1000. Default: 1. */
  intensity?: number;
}

/** Options for a uniform ambient light. */
export interface AmbientLightOptions extends LightBaseOptions {
  /** Ambient light type discriminator. */
  type: 'ambient';
  /** Light color. Default: '#ffffff'. */
  color?: ColorInput;
}

/** Options for a hemisphere light with sky and ground colors. */
export interface HemisphereLightOptions extends LightBaseOptions {
  /** Hemisphere light type discriminator. */
  type: 'hemisphere';
  /** Sky color. Default: '#ffffff'. */
  skyColor?: ColorInput;
  /** Ground color. Default: '#444444'. */
  groundColor?: ColorInput;
}

/** Options for a directional light, such as the sun. */
export interface DirectionalLightOptions extends LightBaseOptions {
  /** Directional light type discriminator. */
  type: 'directional';
  /** Light color. Default: '#ffffff'. */
  color?: ColorInput;
  /** Light position. Default: `[0, 5, 0]`. */
  position?: Vec3;
  /** Point the light aims at. Default: `[0, 0, 0]`. */
  target?: Vec3;
  /** Cast shadows. Default: false. */
  castShadow?: boolean;
  /** Shadow map resolution. Integer from 64 to 4096. Default: 1024. */
  shadowMapSize?: number;
  /** Half-size of the shadow camera volume. Default: 10. */
  shadowCameraSize?: number;
  /** Shadow camera near plane. Default: 0.1. */
  shadowNear?: number;
  /** Shadow camera far plane. Must be greater than `shadowNear`. Default: 50. */
  shadowFar?: number;
  /** Shadow depth bias. Range -0.01 to 0.01. Default: -0.0005. */
  shadowBias?: number;
  /** Shadow normal bias. Range 0 to 1. Default: 0.02. */
  shadowNormalBias?: number;
  /** Shadow edge blur radius. Range 0 to 16. Default: 1. */
  shadowRadius?: number;
}

/** Options for a point light. */
export interface PointLightOptions extends LightBaseOptions {
  /** Point light type discriminator. */
  type: 'point';
  /** Light color. Default: '#ffffff'. */
  color?: ColorInput;
  /** Light position. Default: `[0, 5, 0]`. */
  position?: Vec3;
  /** Maximum range. 0 means unlimited. Default: 0. */
  distance?: number;
  /** Falloff exponent. Default: 2. */
  decay?: number;
  /** Cast shadows. Default: false. */
  castShadow?: boolean;
  /** Shadow map resolution. Integer from 64 to 4096. Default: 1024. */
  shadowMapSize?: number;
  /** Shadow depth bias. Range -0.01 to 0.01. Default: -0.0005. */
  shadowBias?: number;
  /** Shadow normal bias. Range 0 to 1. Default: 0.02. */
  shadowNormalBias?: number;
  /** Shadow edge blur radius. Range 0 to 16. Default: 1. */
  shadowRadius?: number;
}

/** Options for a spot light. */
export interface SpotLightOptions extends LightBaseOptions {
  /** Spot light type discriminator. */
  type: 'spot';
  /** Light color. Default: '#ffffff'. */
  color?: ColorInput;
  /** Light position. Default: `[0, 5, 0]`. */
  position?: Vec3;
  /** Point the light aims at. Default: `[0, 0, 0]`. */
  target?: Vec3;
  /** Cone half-angle in degrees. Range 1 to 89. Default: 45. */
  angle?: number;
  /** Cone edge softness. Range 0 to 1. Default: 0.2. */
  penumbra?: number;
  /** Maximum range. 0 means unlimited. Default: 0. */
  distance?: number;
  /** Falloff exponent. Default: 2. */
  decay?: number;
  /** Cast shadows. Default: false. */
  castShadow?: boolean;
  /** Shadow map resolution. Integer from 64 to 4096. Default: 1024. */
  shadowMapSize?: number;
  /** Shadow camera near plane. Default: 0.1. */
  shadowNear?: number;
  /** Shadow camera far plane. Must be greater than `shadowNear`. Default: 50. */
  shadowFar?: number;
  /** Shadow depth bias. Range -0.01 to 0.01. Default: -0.0005. */
  shadowBias?: number;
  /** Shadow normal bias. Range 0 to 1. Default: 0.02. */
  shadowNormalBias?: number;
  /** Shadow edge blur radius. Range 0 to 16. Default: 1. */
  shadowRadius?: number;
}

/** Union of options for every supported light type. */
export type LightOptions =
  | AmbientLightOptions
  | HemisphereLightOptions
  | DirectionalLightOptions
  | PointLightOptions
  | SpotLightOptions;

/** Light type names accepted by `scene.lights.add()`. */
export type LightType = LightOptions['type'];

/** Options for `nx.scenes.create()`. */
export interface SceneOptions {
  /** Optional display name. Defaults to a generated id. */
  name?: string;
  /** Background color, or null for no background. */
  background?: ColorInput | null;
  /** Initial environment lighting settings. */
  environment?: EnvironmentOptions;
}

/** A public handle for one scene object. */
export interface NexusObject {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Library material handle in use, or null for a standalone scene material. */
  readonly material: NexusMaterial | null;
  /** Sets position and returns this handle for chaining. */
  setPosition(x: number, y: number, z: number): this;
  /** Sets rotation in degrees and returns this handle for chaining. */
  setRotation(x: number, y: number, z: number): this;
  /** Sets scale and returns this handle for chaining. */
  setScale(x: number, y: number, z: number): this;
  /** Sets visibility and returns this handle for chaining. */
  setVisible(visible: boolean): this;
  /** Replaces the object material. Accepts material options or a library handle. */
  setMaterial(material: MaterialOptions | NexusMaterial): this;
  /** Removes and disposes the object. */
  dispose(): void;
}

/** A public handle for one camera. */
export interface NexusCamera {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Vertical field of view in degrees. */
  readonly fov: number;
  /** Current aspect ratio. */
  readonly aspect: number;
  /** Moves the camera and returns this handle for chaining. */
  setPosition(x: number, y: number, z: number): this;
  /** Aims the camera at a point and returns this handle for chaining. */
  lookAt(x: number, y: number, z: number): this;
  /** Sets the vertical field of view in degrees. */
  setFov(fov: number): this;
  /** Sets the near clipping plane. */
  setNear(near: number): this;
  /** Sets the far clipping plane. */
  setFar(far: number): this;
  /** Removes and disposes the camera. */
  dispose(): void;
}

/** A public handle for one light. */
export interface NexusLight {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Light type. */
  readonly type: LightType;
  /** Sets light intensity and returns this handle for chaining. */
  setIntensity(value: number): this;
  /** Sets light color and returns this handle for chaining. */
  setColor(color: ColorInput): this;
  /** Moves a directional, point, or spot light. */
  setPosition(x: number, y: number, z: number): this;
  /** Aims a directional or spot light. */
  setTarget(x: number, y: number, z: number): this;
  /** Sets the range of a point or spot light. */
  setDistance(distance: number): this;
  /** Sets the falloff of a point or spot light. */
  setDecay(decay: number): this;
  /** Sets the cone angle of a spot light in degrees. */
  setAngle(angle: number): this;
  /** Sets the cone edge softness of a spot light. */
  setPenumbra(penumbra: number): this;
  /** Removes and disposes the light. */
  dispose(): void;
}

/** Scene camera collection at `scene.cameras`. */
export interface CameraManagerApi {
  /** Adds a camera. The first camera becomes active automatically. */
  add(options?: CameraOptions): NexusCamera;
  /** Active camera, or null when the scene has none. */
  readonly active: NexusCamera | null;
  /** Selects a camera of this scene as the active render camera. */
  setActive(camera: NexusCamera): void;
  /** Returns a copy of all camera handles. */
  list(): readonly NexusCamera[];
}

/** Scene light collection at `scene.lights`. */
export interface LightManagerApi {
  /** Adds a light to the scene. */
  add(options: LightOptions): NexusLight;
  /** Returns a copy of all light handles. */
  list(): readonly NexusLight[];
}

/** One level of detail for a scene object. */
export interface LodLevel {
  /** Maximum camera distance in meters at which this level is shown. The last level stays active at larger distances. */
  distance: number;
  /** Object shown at this level. */
  object: NexusObject;
}

/** Options for `scene.lods.add()`. */
export interface LodOptions {
  /** Optional display name. Defaults to a generated id. */
  name?: string;
  /** Detail levels ordered from nearest to farthest. */
  levels: readonly LodLevel[];
  /** Distance multiplier applied to every level threshold. Range 0.01 to 100. Default: 1. */
  distanceScale?: number;
  /** Margin around each threshold that prevents rapid switching. Range 0 to 0.5. Default: 0.1. */
  hysteresis?: number;
  /** Start enabled. Default: true. */
  enabled?: boolean;
}

/** Snapshot of one LOD group. */
export interface LodState {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Number of levels. */
  readonly levelCount: number;
  /** Active level index, or -1 when disabled. */
  readonly activeLevel: number;
  /** True when distance switching is enabled. */
  readonly enabled: boolean;
  /** Distance multiplier. */
  readonly distanceScale: number;
  /** Hysteresis margin. */
  readonly hysteresis: number;
  /** Last camera distance used for selection, or null before the first update. */
  readonly lastDistance: number | null;
}

/** A distance-based level-of-detail group. */
export interface NexusLod {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Number of levels. */
  readonly levelCount: number;
  /** Active level index, or -1 when disabled. */
  readonly activeLevel: number;
  /** True when distance switching is enabled. */
  readonly enabled: boolean;
  /** Enables or disables distance switching and returns this handle for chaining. */
  setEnabled(enabled: boolean): this;
  /** Sets the distance multiplier and returns this handle for chaining. */
  setDistanceScale(scale: number): this;
  /** Returns a copy of the LOD state. */
  snapshot(): LodState;
  /** Removes the LOD group. Objects keep their current visibility. */
  dispose(): void;
}

/** LOD collection at `scene.lods`. */
export interface LodManagerApi {
  /** Adds a LOD group. */
  add(options: LodOptions): NexusLod;
  /** Returns a copy of all LOD handles. */
  list(): readonly NexusLod[];
  /** Returns a copy of all LOD states. */
  snapshot(): readonly LodState[];
}

/** Scene object collection at `scene.objects`. */
export interface ObjectManagerApi {
  /** Adds a geometry object to the scene. */
  add(options: ObjectOptions): NexusObject;
  /** Returns a copy of all object handles. */
  list(): readonly NexusObject[];
  /** Removes and disposes an object of this scene. */
  remove(object: NexusObject): void;
}

/** A public scene handle. */
export interface NexusScene {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Camera manager. */
  readonly cameras: CameraManagerApi;
  /** Light manager. */
  readonly lights: LightManagerApi;
  /** Object manager. */
  readonly objects: ObjectManagerApi;
  /** Particle manager. */
  readonly particles: ParticleManagerApi;
  /** Level-of-detail manager. */
  readonly lods: LodManagerApi;
  /** Current environment settings, or null when environment lighting is off. */
  readonly environment: EnvironmentState | null;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Number of tracked resources in the scene. */
  readonly resourceCount: number;
  /** Sets the background color, or null to clear it, and returns this scene. */
  setBackground(color: ColorInput | null): this;
  /** Changes environment lighting. Omitted fields keep their current values. Pass null to clear. */
  setEnvironment(options: EnvironmentOptions | null): this;
  /** Serializes the scene to a versioned document. Read-only; throws `SCENE_DISPOSED` after disposal. */
  serialize(): SceneDocument;
  /** Inspects the scene, its resources, dependencies, and issues. Read-only and also works after disposal. */
  inspect(): SceneInspection;
  /** Validates the scene and returns errors and warnings. Read-only and also works after disposal. */
  validate(): SceneValidationReport;
  /** Applies partial changes atomically. Invalid changes throw `INVALID_OPTION` without changing the scene. */
  apply(changes: SceneChanges): SceneModificationReport;
  /** Disposes the scene and all of its objects, cameras, lights, and particles. */
  dispose(): void;
}

/** Scene collection at `nx.scenes`. */
export interface SceneManagerApi {
  /** Creates a scene. The first scene becomes active automatically. */
  create(options?: SceneOptions): NexusScene;
  /** Active scene, or null when no scene exists. */
  readonly active: NexusScene | null;
  /** Selects a scene of this engine as the active render scene. */
  setActive(scene: NexusScene): void;
  /** Returns a copy of all scene handles. */
  list(): readonly NexusScene[];
  /** Removes and disposes a scene of this engine. */
  remove(scene: NexusScene): void;
  /** Rebuilds a scene from a document or JSON string. Rejects with `INVALID_OPTION` for invalid documents. */
  deserialize(document: SceneDocument | string, options?: SceneDeserializeOptions): Promise<NexusScene>;
  /** Validates a document or JSON string without creating a scene. Never throws for invalid document content. */
  validate(document: unknown, options?: SceneValidateOptions): SceneValidationReport;
}
