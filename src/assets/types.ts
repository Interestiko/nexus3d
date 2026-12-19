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
  /** True after disposal. */
  readonly disposed: boolean;
  /** Name of the selected clip, or null when stopped. */
  readonly activeAnimation: string | null;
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

/** The public asset pipeline surface at `nx.assets`. */
export interface AssetManagerApi {
  /** Loads a glTF or GLB document. Repeated loads share one download. */
  load(url: string, options?: AssetLoadOptions): Promise<NexusAsset>;
  /** Returns a copy of all live asset handles. */
  list(): readonly NexusAsset[];
  /** Returns a copy of all live scene instances. */
  listInstances(): readonly NexusAssetInstance[];
  /** Returns a copy of the asset manager counters. */
  snapshot(): AssetManagerSnapshot;
  /** Drops cached downloads. Live assets and instances are not affected. */
  clearCache(): void;
}

