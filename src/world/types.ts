import type { ColorInput, NexusStats, Vec3 } from '../core/types.js';
import type { EnvironmentPreset } from '../environment/types.js';
import type { NexusScene } from '../scene/types.js';

/** Supported detail tiers for a NexusWorld. */
export type WorldTier = 'low' | 'medium' | 'high';

/** Built-in weather states. Weather changes blend without recreating the world. */
export type WeatherType = 'clear' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'fog';

/** Precipitation kind active for a weather state. */
export type PrecipitationType = 'none' | 'rain' | 'snow';

/** Options for an outdoor world. All fields are optional. */
export interface WorldOptions {
  /** Display name. Default: a generated id. */
  name?: string;
  /** Detail tier for terrain, vegetation, clouds, shadows, and streaming. Default: 'medium'. */
  tier?: WorldTier;
  /** Deterministic layout seed. Integer from 0 to 4294967295. Default: 1337. */
  seed?: number;
  /** Terrain width and depth in meters. Range 32 to 160. Default: 96. */
  size?: number;
  /** Sky API for this world. */
  sky?: SkyOptions;
  /** Weather API for this world. */
  weather?: WeatherOptions;
  /** Terrain API for this world. */
  terrain?: TerrainOptions;
  /** Vegetation API for this world. */
  vegetation?: VegetationOptions;
  /** Water API for this world. */
  water?: WaterOptions;
  /** Streaming API for this world. */
  streaming?: StreamingOptions;
  /** Culling counters. */
  culling?: CullingOptions;
}

/** Options for the sky dome, sun, clouds, and environment lighting. */
export interface SkyOptions {
  /** Time of day in hours. Range 0 to 24. Default: 10.5. */
  timeOfDay?: number;
  /** Compass azimuth of the sun path in degrees. Range -360 to 360. Default: -150. */
  azimuth?: number;
  /** Multiplier for sun and moon light intensity. Range 0 to 4. Default: 1. */
  sunIntensity?: number;
  /** Multiplier for environment lighting intensity. Range 0 to 4. Default: 1. */
  environmentIntensity?: number;
  /** Cloud scroll speed multiplier. Range 0 to 4. Default: 1. */
  cloudSpeed?: number;
  /** Sky dome radius in meters. Range 40 to 1000. Default: 260. */
  radius?: number;
}

/** Snapshot of the current sky and environment lighting. */
export interface SkyState {
  /** Time of day in hours. */
  readonly timeOfDay: number;
  /** Sun path azimuth in degrees. */
  readonly azimuth: number;
  /** Normalized direction to the sun. */
  readonly sunDirection: Vec3;
  /** Sun elevation in degrees. */
  readonly sunElevation: number;
  /** Sun color as a hex string. */
  readonly sunColor: string;
  /** Sky zenith color as a hex string. */
  readonly zenithColor: string;
  /** Sky horizon color as a hex string. */
  readonly horizonColor: string;
  /** Ground or clear color as a hex string. */
  readonly groundColor: string;
  /** Cloud cover from 0 to 1. */
  readonly cloudCover: number;
  /** Cloud opacity. */
  readonly cloudOpacity: number;
  /** Cloud texture offset. */
  readonly cloudOffset: number;
  /** Cloud scroll speed multiplier. */
  readonly cloudSpeed: number;
  /** Sun light intensity. */
  readonly sunIntensity: number;
  /** True when the sun is above the horizon. */
  readonly sunVisible: boolean;
  /** Hemisphere light intensity. */
  readonly hemisphereIntensity: number;
  /** Environment preset in use. */
  readonly environmentPreset: EnvironmentPreset;
  /** Environment lighting intensity. */
  readonly environmentIntensity: number;
  /** Radius value. */
  readonly radius: number;
  /** Wind strength. */
  readonly wind: number;
}

/** Sky configuration API. */
export interface SkyApi {
  /** Updates sky settings and reapplies lighting immediately. */
  configure(options: SkyOptions): this;
  /** Returns a copy of the current state. */
  snapshot(): SkyState;
}

/** Options for weather. Changing the weather blends over `transitionSeconds`. */
export interface WeatherOptions {
  /** Weather state. Default: 'clear'. */
  type?: WeatherType;
  /** Weather strength. Range 0 to 1. Default: 1. */
  intensity?: number;
  /** Blend time in seconds for later changes. Range 0 to 60. Default: 2. */
  transitionSeconds?: number;
  /** Wind strength override. Range 0 to 4. Default: the weather preset value. */
  wind?: number;
}

/** Snapshot of the weather state and active blend. */
export interface WeatherState {
  /** Target weather type of the current or latest blend. */
  readonly type: WeatherType;
  /** Weather type at the start of the blend. */
  readonly fromType: WeatherType;
  /** Intensity multiplier. */
  readonly intensity: number;
  /** Blend time in seconds. */
  readonly transitionSeconds: number;
  /** Transition progress from 0 to 1. */
  readonly progress: number;
  /** True while weather blends. */
  readonly transitioning: boolean;
  /** Wind strength. */
  readonly wind: number;
  /** Cloud cover from 0 to 1. */
  readonly cloudCover: number;
  /** Cloud opacity. */
  readonly cloudOpacity: number;
  /** Precipitation strength. */
  readonly precipitation: number;
  /** Precipitation kind. */
  readonly precipitationType: PrecipitationType;
  /** Number of precipitation particles. */
  readonly precipitationCount: number;
  /** Weather scale for sunlight. */
  readonly sunFactor: number;
  /** Fog density. */
  readonly fogDensity: number;
}

/** Weather API. */
export interface WeatherApi {
  /** Changes weather, or updates intensity/transition fields. */
  configure(options: WeatherOptions): this;
  /** Returns a copy of the current state. */
  snapshot(): WeatherState;
}

/** Options for procedural terrain shape. */
export interface TerrainOptions {
  /** Terrain height multiplier. Range 0.1 to 5. Default: 1. */
  heightScale?: number;
  /** Hill amplitude multiplier. Range 0 to 2. Default: 1. */
  hills?: number;
  /** Shape seed. Integer from 0 to 4294967295. Default: the world seed. */
  seed?: number;
}

/** Terrain configuration and topology snapshot. */
export interface TerrainState {
  /** Size value. */
  readonly size: number;
  /** Deterministic layout seed. */
  readonly seed: number;
  /** Terrain height multiplier. */
  readonly heightScale: number;
  /** Hill amplitude multiplier. */
  readonly hills: number;
  /** Sector width and depth in meters. */
  readonly sectorSize: number;
  /** Number of sector columns along X. */
  readonly gridWidth: number;
  /** Number of sector rows along Z. */
  readonly gridDepth: number;
  /** Terrain grid segments per sector edge. */
  readonly segmentsPerSector: number;
  /** Lowest terrain height. */
  readonly minHeight: number;
  /** Highest terrain height. */
  readonly maxHeight: number;
  /** Total terrain triangles. */
  readonly totalTriangles: number;
  /** Number of loaded terrain tiles. */
  readonly loadedTiles: number;
}

/** Terrain API. Terrain tiles stream with sectors. */
export interface TerrainApi {
  /** Changes terrain shape and rebuilds loaded sector tiles immediately. */
  configure(options: TerrainOptions): this;
  /** Samples the analytic terrain height in meters at world X/Z. */
  heightAt(x: number, z: number): number;
  /** Returns a copy of the terrain state. */
  snapshot(): TerrainState;
}

/** Options for terrain vegetation. */
export interface VegetationOptions {
  /** Draw grass and trees. Default: true. */
  enabled?: boolean;
  /** Instance density multiplier. Range 0 to 2. Default: 1. */
  density?: number;
}

/** Vegetation counts for the current camera and tier. */
export interface VegetationState {
  /** True when enabled. */
  readonly enabled: boolean;
  /** Density value. */
  readonly density: number;
  /** Grass instances per sector. */
  readonly grassPerSector: number;
  /** Trees per sector. */
  readonly treesPerSector: number;
  /** Number of loaded grass instances. */
  readonly loadedGrass: number;
  /** Number of loaded trees. */
  readonly loadedTrees: number;
  /** Total vegetation instances. */
  readonly totalInstances: number;
  /** Draw calls per loaded sector. */
  readonly drawCallsPerSector: number;
}

/** Vegetation API. */
export interface VegetationApi {
  /** Changes vegetation settings and rebuilds sectors. */
  configure(options: VegetationOptions): this;
  /** Re-scatters vegetation on the current terrain. */
  regenerate(): this;
  /** Returns a copy of the vegetation state. */
  snapshot(): VegetationState;
}

/** Options for the water plane. */
export interface WaterOptions {
  /** Enable the water plane. Default: true. */
  enabled?: boolean;
  /** Water height in meters. Range -20 to 20. Default: 0. */
  level?: number;
  /** Water tint. Default: '#2f6f9a'. */
  color?: ColorInput;
  /** Water opacity. Range 0 to 1. Default: 0.82. */
  opacity?: number;
  /** Wave normal strength. Range 0 to 2. Default: 0.36. */
  waveScale?: number;
  /** Wave animation speed. Range 0 to 4. Default: 1. */
  waveSpeed?: number;
}

/** Snapshot of the water plane. */
export interface WaterState {
  /** True when enabled. */
  readonly enabled: boolean;
  /** Water height in meters. */
  readonly level: number;
  /** Color as a hex string or 24-bit number. */
  readonly color: string;
  /** Opacity from 0 to 1. */
  readonly opacity: number;
  /** Wave normal strength. */
  readonly waveScale: number;
  /** Wave animation speed. */
  readonly waveSpeed: number;
  /** Size value. */
  readonly size: number;
}

/** Water API. */
export interface WaterApi {
  /** Updates water settings and returns this API for chaining. */
  configure(options: WaterOptions): this;
  /** Returns a copy of the water state. */
  snapshot(): WaterState;
}

/** Options for sector streaming. */
export interface StreamingOptions {
  /** Stream sectors around the camera. Default: true. */
  enabled?: boolean;
  /** Load radius in meters from the camera to sector bounds. Range 0 to 400. Default depends on tier. */
  radius?: number;
}

/** Snapshot of streaming state. */
export interface StreamingState {
  /** True when enabled. */
  readonly enabled: boolean;
  /** Radius value. */
  readonly radius: number;
  /** Number of loaded sectors. */
  readonly loadedSectors: number;
  /** Total number of sectors. */
  readonly totalSectors: number;
  /** Number of sector loads. */
  readonly loads: number;
  /** Number of sector unloads. */
  readonly unloads: number;
  /** Memory held by resident resources, in bytes. */
  readonly residentBytes: number;
  /** Last camera position used for streaming, or null. */
  readonly lastCameraPosition: Vec3 | null;
}

/** Streaming API. */
export interface StreamingApi {
  /** Updates streaming settings and returns this API for chaining. */
  configure(options: StreamingOptions): this;
  /** Reconciles sectors immediately for a position or the active camera. */
  update(cameraPosition?: Vec3): this;
  /** Returns a copy of the streaming state. */
  snapshot(): StreamingState;
}

/** Options for culling. */
export interface CullingOptions {
  /** Cull loaded sectors outside the camera frustum. Default: true. */
  frustum?: boolean;
  /** Cull loaded sectors hidden behind registered occluders. Default: true. */
  occlusion?: boolean;
}

/** Snapshot of sector culling counts. */
export interface CullingState {
  /** True when frustum culling is enabled. */
  readonly frustum: boolean;
  /** True when occlusion culling is enabled. */
  readonly occlusion: boolean;
  /** Total count. */
  readonly total: number;
  /** Number of loaded sectors. */
  readonly loaded: number;
  /** Number of sectors that pass culling. */
  readonly visible: number;
  /** Sectors hidden by frustum culling. */
  readonly frustumCulled: number;
  /** Sectors hidden by occlusion culling. */
  readonly occlusionCulled: number;
  /** Sectors hidden by streaming. */
  readonly streamingHidden: number;
}

/** Description of why a sector is or is not drawn. */
export type SectorCullReason = 'none' | 'streaming' | 'frustum' | 'occlusion';

/** Per-sector snapshot. */
export interface SectorInfo {
  /** Unique id. */
  readonly id: string;
  /** Sector index along X. */
  readonly ix: number;
  /** Sector index along Z. */
  readonly iz: number;
  /** Minimum X bound in world units. */
  readonly minX: number;
  /** Maximum X bound in world units. */
  readonly maxX: number;
  /** Minimum Z bound in world units. */
  readonly minZ: number;
  /** Maximum Z bound in world units. */
  readonly maxZ: number;
  /** Sector center X in world units. */
  readonly centerX: number;
  /** Sector center Z in world units. */
  readonly centerZ: number;
  /** True when the sector is loaded. */
  readonly loaded: boolean;
  /** True when the sector passes culling. */
  readonly visible: boolean;
  /** Reason the sector is culled, or `none`. */
  readonly culledBy: SectorCullReason;
  /** Distance along the ray or cast. */
  readonly distance: number;
  /** Number of triangles. */
  readonly triangles: number;
  /** Memory held by resident resources, in bytes. */
  readonly residentBytes: number;
  /** Number of grass instances. */
  readonly grass: number;
  /** Number of trees. */
  readonly trees: number;
  /** Number of props. */
  readonly props: number;
  /** Number of draw calls. */
  readonly drawCalls: number;
  /** Number of occluders behind the sector. */
  readonly occluders: number;
}

/** Options for an opaque culling box. The box is visible and culls sectors behind it. */
export interface OccluderOptions {
  /** Display name. Default: a generated id. */
  name?: string;
  /** Center position in world space. */
  position: Vec3;
  /** Full box size in meters. Each axis must be greater than 0. */
  size: Vec3;
  /** Box color. Default: '#59606d'. */
  color?: ColorInput;
  /** Start enabled. Default: true. */
  enabled?: boolean;
}

/** Occluder snapshot. */
export interface OccluderState {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Center position in world space. */
  readonly position: Vec3;
  /** Full box size in meters. */
  readonly size: Vec3;
  /** True when enabled. */
  readonly enabled: boolean;
}

/** A visible opaque box that takes part in occlusion culling. */
export interface NexusOccluder {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** True when this occluder is active. */
  readonly enabled: boolean;
  /** Enables or disables the occluder and returns this handle for chaining. */
  setEnabled(enabled: boolean): this;
  /** Moves the box and returns this handle for chaining. */
  setPosition(x: number, y: number, z: number): this;
  /** Sets the full box size and returns this handle for chaining. */
  setSize(x: number, y: number, z: number): this;
  /** Returns a copy of the occluder state. */
  snapshot(): OccluderState;
  /** Removes and disposes the occluder. */
  dispose(): void;
}

/** Sector configuration, culling, and occluder API. */
export interface SectorsApi {
  /** Returns a snapshot of every sector. */
  list(): readonly SectorInfo[];
  /** Returns a copy of the sector and culling state. */
  snapshot(): SectorSnapshot;
  /** Reconciles streaming and culling immediately. */
  refresh(): this;
  /** Changes culling settings. */
  setCulling(options: CullingOptions): this;
  /** Adds an opaque culling box and returns its handle. */
  addOccluder(options: OccluderOptions): NexusOccluder;
  /** Returns a copy of all occluder handles. */
  listOccluders(): readonly NexusOccluder[];
}

/** Snapshot of the sector grid and culling state. */
export interface SectorSnapshot {
  /** Number of sector columns along X. */
  readonly gridWidth: number;
  /** Number of sector rows along Z. */
  readonly gridDepth: number;
  /** Sector width and depth in meters. */
  readonly sectorSize: number;
  /** Total number of sectors. */
  readonly total: number;
  /** Number of loaded sectors. */
  readonly loaded: number;
  /** Number of visible sectors. */
  readonly visible: number;
  /** Memory held by resident resources, in bytes. */
  readonly residentBytes: number;
  /** Number of draw calls. */
  readonly drawCalls: number;
  /** Current culling counters. */
  readonly culling: CullingState;
  /** Number of registered occluders. */
  readonly occluderCount: number;
}

/** Unit geometry shapes used by world instancing and batching. */
export type WorldGeometryKind = 'box' | 'sphere' | 'cylinder' | 'cone';

/** Transform for one instance. Rotation values are in degrees. */
export interface InstanceTransform {
  /** Position as `[x, y, z]`. */
  position?: Vec3;
  /** Euler rotation in degrees. */
  rotation?: Vec3;
  /** Uniform or per-axis scale. Default: 1. */
  scale?: Vec3 | number;
  /** Optional per-instance tint. */
  color?: ColorInput;
}

/** Options for an instanced group. One group draws in one draw call. */
export interface InstanceGroupOptions {
  /** Display name. */
  name?: string;
  /** Unit geometry shape. */
  geometry?: WorldGeometryKind;
  /** Base geometry size in meters. Default: 1. */
  size?: Vec3 | number;
  /** Material tint. Default: '#9aa7bb'. */
  color?: ColorInput;
  /** Surface roughness from 0 to 1. */
  roughness?: number;
  /** Surface metalness from 0 to 1. */
  metalness?: number;
  /** Instance transforms. */
  transforms: readonly InstanceTransform[];
  /** True when shadow casting is enabled. */
  castShadow?: boolean;
  /** True when shadow receiving is enabled. */
  receiveShadow?: boolean;
}

/** Snapshot of one instanced group. */
export interface InstanceGroupState {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Item count. */
  readonly count: number;
  /** True when drawn. */
  readonly visible: boolean;
  /** Number of triangles. */
  readonly triangles: number;
  /** Number of draw calls. */
  readonly drawCalls: number;
}

/** One instanced group in a world. */
export interface NexusInstanceGroup {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Number of instances in the group. */
  readonly count: number;
  /** True when the group is drawn. */
  readonly visible: boolean;
  /** Sets visibility and returns this handle for chaining. */
  setVisible(visible: boolean): this;
  /** Replaces one instance transform at an index and returns this handle for chaining. */
  setTransform(index: number, transform: InstanceTransform): this;
  /** Returns a copy of the group state. */
  snapshot(): InstanceGroupState;
  /** Removes and disposes the group. */
  dispose(): void;
}

/** Instancing API. */
export interface InstancingApi {
  /** Adds a new item and returns its handle. */
  add(options: InstanceGroupOptions): NexusInstanceGroup;
  /** Returns a copy of all handles. */
  list(): readonly NexusInstanceGroup[];
  /** Returns a copy of the current state. */
  snapshot(): InstancingState;
}

/** Aggregate instancing counts. */
export interface InstancingState {
  /** Number of instance groups. */
  readonly groups: number;
  /** Number of instances. */
  readonly instances: number;
  /** Number of draw calls. */
  readonly drawCalls: number;
}

/** One part of a merged static batch. Rotation values are in degrees. */
export interface BatchPart {
  /** Unit geometry shape. */
  geometry: WorldGeometryKind;
  /** Base geometry size in meters. Default: 1. */
  size?: Vec3 | number;
  /** Position as `[x, y, z]`. */
  position?: Vec3;
  /** Euler rotation in degrees. */
  rotation?: Vec3;
  /** Additional part scale. Default: 1. */
  scale?: Vec3 | number;
  /** Optional per-part tint. */
  color?: ColorInput;
}

/** One additional level of detail for a static batch. */
export interface BatchLodLevel {
  /** Maximum camera distance in meters at which this level is shown. The last level stays active at larger distances. */
  distance: number;
  /** Parts that form this level. */
  parts: readonly BatchPart[];
}

/** Options for a static batch. All parts merge into one draw call per level. */
export interface BatchOptions {
  /** Display name. */
  name?: string;
  /** Parts that form the nearest level of the batch. */
  parts: readonly BatchPart[];
  /** Additional detail levels beyond `parts`. Distances must increase. */
  lod?: readonly BatchLodLevel[];
  /** Margin around each LOD threshold that prevents rapid switching. Range 0 to 0.5. Default: 0.1. */
  lodHysteresis?: number;
  /** Material tint. Default: '#8d96a8'. */
  color?: ColorInput;
  /** Surface roughness from 0 to 1. */
  roughness?: number;
  /** Surface metalness from 0 to 1. */
  metalness?: number;
  /** True when shadow casting is enabled. */
  castShadow?: boolean;
  /** True when shadow receiving is enabled. */
  receiveShadow?: boolean;
}

/** Snapshot of one static batch. */
export interface BatchState {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Number of parts in the base level of the batch. */
  readonly partCount: number;
  /** Number of triangles. */
  readonly triangles: number;
  /** Number of draw calls. */
  readonly drawCalls: number;
  /** True when drawn. */
  readonly visible: boolean;
  /** Number of detail levels. */
  readonly levelCount: number;
  /** Active detail level index. */
  readonly activeLevel: number;
}

/** One merged static batch in a world. */
export interface NexusBatch {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Number of merged parts in the base level. */
  readonly partCount: number;
  /** Number of triangles in the merged mesh. */
  readonly triangles: number;
  /** Number of draw calls. */
  readonly drawCalls: 1;
  /** True when the batch is drawn. */
  readonly visible: boolean;
  /** Number of detail levels. */
  readonly levelCount: number;
  /** Active detail level index. */
  readonly activeLevel: number;
  /** Sets visibility and returns this handle for chaining. */
  setVisible(visible: boolean): this;
  /** Returns a copy of the batch state. */
  snapshot(): BatchState;
  /** Removes and disposes the batch. */
  dispose(): void;
}

/** Batching API. */
export interface BatchingApi {
  /** Adds a new item and returns its handle. */
  add(options: BatchOptions): NexusBatch;
  /** Returns a copy of all handles. */
  list(): readonly NexusBatch[];
  /** Returns a copy of the current state. */
  snapshot(): BatchingState;
}

/** Aggregate batching counts. */
export interface BatchingState {
  /** Number of live batches. */
  readonly batches: number;
  /** Parts that form the batch. */
  readonly parts: number;
  /** Number of triangles. */
  readonly triangles: number;
  /** Number of draw calls. */
  readonly drawCalls: number;
  /** Number of batches with more than one detail level. */
  readonly lodBatches: number;
}

/** Full world snapshot. */
export interface WorldSnapshot {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Id of the scene that renders this world. */
  readonly sceneId: string;
  /** Detail tier of the world. */
  readonly tier: WorldTier;
  /** Deterministic layout seed. */
  readonly seed: number;
  /** Size value. */
  readonly size: number;
  /** Sector width and depth in meters. */
  readonly sectorSize: number;
  /** Elapsed time in seconds. */
  readonly elapsed: number;
  /** Current sky state. */
  readonly sky: SkyState;
  /** Current weather state. */
  readonly weather: WeatherState;
  /** Current terrain state. */
  readonly terrain: TerrainState;
  /** Current vegetation state. */
  readonly vegetation: VegetationState;
  /** Current water state. */
  readonly water: WaterState;
  /** Current sector state. */
  readonly sectors: SectorSnapshot;
  /** Current culling state. */
  readonly culling: CullingState;
  /** Current streaming state. */
  readonly streaming: StreamingState;
  /** Current instancing state. */
  readonly instancing: InstancingState;
  /** Current batching state. */
  readonly batching: BatchingState;
}

/** Measurement of a rendered world frame. Read it after `nexus.renderFrame()`. */
export interface WorldMeasurement {
  /** Detail tier of the measured world. */
  readonly tier: WorldTier;
  /** Number of draw calls. */
  readonly drawCalls: number;
  /** Number of triangles. */
  readonly triangles: number;
  /** Geometry count. */
  readonly geometries: number;
  /** Texture count. */
  readonly textures: number;
  /** Total memory in bytes. */
  readonly totalBytes: number;
  /** Memory held by resident resources, in bytes. */
  readonly residentBytes: number;
  /** Number of loaded sectors. */
  readonly loadedSectors: number;
  /** Number of visible sectors. */
  readonly visibleSectors: number;
  /** Total number of sectors. */
  readonly totalSectors: number;
  /** Sectors hidden by frustum culling. */
  readonly frustumCulled: number;
  /** Sectors hidden by occlusion culling. */
  readonly occlusionCulled: number;
  /** Sectors hidden by streaming. */
  readonly streamingHidden: number;
}

/** A streaming outdoor world with sky, weather, terrain, water, and sector management. */
export interface NexusWorld {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Id of the scene that renders this world. */
  readonly sceneId: string;
  /** Detail tier of this world. */
  readonly tier: WorldTier;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Sky API. */
  readonly sky: SkyApi;
  /** Weather API. */
  readonly weather: WeatherApi;
  /** Terrain API. */
  readonly terrain: TerrainApi;
  /** Vegetation API. */
  readonly vegetation: VegetationApi;
  /** Water API. */
  readonly water: WaterApi;
  /** Sector and culling API. */
  readonly sectors: SectorsApi;
  /** Sector streaming API. */
  readonly streaming: StreamingApi;
  /** Instanced group API. */
  readonly instancing: InstancingApi;
  /** Static batching API. */
  readonly batching: BatchingApi;
  /** Advances weather, water, clouds, streaming, and culling by `deltaSeconds`. */
  update(deltaSeconds?: number): this;
  /** Advances the world in fixed steps without rendering. */
  advance(seconds: number, step?: number): this;
  /** Returns a copy of the complete world state. */
  snapshot(): WorldSnapshot;
  /** Returns the last rendered frame statistics combined with world counters. */
  measure(): WorldMeasurement;
  /** Disposes the world and all of its resources. */
  dispose(): void;
}

/** Manager snapshot. */
export interface WorldManagerSnapshot {
  /** Number of live worlds. */
  readonly worlds: number;
  /** Supported detail tiers. */
  readonly tiers: readonly WorldTier[];
  /** Rendering statistics, or null when unavailable. */
  readonly stats: NexusStats | null;
}

/** Owns outdoor worlds for scenes of one engine. */
export interface WorldManagerApi {
  /** Detail tiers supported by this build. */
  readonly supportedTiers: readonly WorldTier[];
  /** Creates a world attached to a scene of this engine. */
  create(scene: NexusScene, options?: WorldOptions): NexusWorld;
  /** Returns a copy of all handles. */
  list(): readonly NexusWorld[];
  /** Returns a copy of the current state. */
  snapshot(): WorldManagerSnapshot;
}
