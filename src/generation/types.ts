import type { AssetCategory, QualityReport } from '../quality/types.js';
import type { NexusAssetInstance } from '../assets/types.js';
import type { NexusCharacter } from '../characters/types.js';
import type { NexusScene } from '../scene/types.js';
import type { Vec3 } from '../core/types.js';

/** Task families an external or local generation adapter can advertise. */
export type GenerationTaskKind =
  | 'text-to-3d'
  | 'image-to-3d'
  | 'character-generation'
  | 'rigging'
  | 'animation-generation'
  | 'motion-capture'
  | 'procedural-asset';

/** Capabilities reported by one adapter. */
export interface GenerationAdapterCapabilities {
  /** Task kinds this adapter can handle. */
  readonly kinds: readonly GenerationTaskKind[];
  /** True when the adapter can run in the current environment. */
  readonly available: boolean;
  /** Why the adapter is unavailable, when known. */
  readonly reason?: string;
  /** True when the external service needs credentials supplied by the application. */
  readonly requiresCredentials?: boolean;
}

/** Metadata returned by `nx.generation.adapters()`. */
export interface GenerationAdapterInfo {
  /** Unique adapter id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Short description of the service or local strategy. */
  readonly description: string;
  /** Task kinds the adapter can handle. */
  readonly kinds: readonly GenerationTaskKind[];
  /** True when the adapter can run in the current environment. */
  readonly available: boolean;
  /** Why the adapter is unavailable, when known. */
  readonly reason?: string;
  /** True when the external service needs credentials supplied by the application. */
  readonly requiresCredentials: boolean;
}

/** Request passed to a generation adapter. */
export interface GenerationRequest {
  /** Task family. Must be listed by the adapter capabilities. */
  kind: GenerationTaskKind;
  /** Text prompt or instruction. */
  prompt: string;
  /** Optional source image URL for image-conditioned tasks. */
  imageUrl?: string;
  /** Explicit built-in library entry for procedural adapters. */
  libraryEntryId?: string;
  /** Optional variant passed to the adapter or library builder. */
  variant?: string;
  /** Adapter-specific string, number, or boolean parameters. Never put secret API keys here. */
  parameters?: Readonly<Record<string, string | number | boolean>>;
}

/** Location and metadata of one generated asset descriptor. */
export interface GeneratedAssetSource {
  /** Public URL of a glTF or GLB document. */
  url?: string;
  /** In-memory glTF or GLB bytes. */
  data?: ArrayBuffer;
  /** Built-in Nexus library entry id for procedural assets. */
  libraryEntryId?: string;
  /** Optional library variant. */
  variant?: string;
}

/** Descriptor returned by a generation adapter. */
export interface GeneratedAsset {
  /** Stable id assigned by the adapter or caller. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Semantic asset kind used for validation defaults. */
  readonly kind: 'model' | 'character' | 'creature' | 'environment' | 'animation' | 'other';
  /** Container format. `nexus-library` selects a built-in procedural asset. */
  readonly format: 'glb' | 'gltf' | 'nexus-library';
  /** Where the asset bytes or library entry live. */
  readonly source: GeneratedAssetSource;
  /** Informational metadata from the adapter. */
  readonly metadata: Readonly<Record<string, string | number | boolean>>;
}

/**
 * Interface implemented by optional generation adapters.
 * The engine never claims that an adapter is an AI generator; each adapter describes its own real capability.
 */
export interface GenerationAdapter {
  /** Unique adapter id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Short description of the capability. */
  readonly description: string;
  /** Returns current capabilities and availability. */
  capabilities(): GenerationAdapterCapabilities;
  /** Produces a descriptor for a generated asset. */
  generate(request: GenerationRequest): Promise<GeneratedAsset>;
}

/** Options for importing a generated descriptor into a scene. */
export interface GenerationImportOptions {
  /** Scene that owns the imported asset. */
  scene: NexusScene;
  /** Optional display name. */
  name?: string;
  /** Placement position. Default: `[0, 0, 0]`. */
  position?: Vec3;
  /** Placement rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
  /** Scale applied to glTF/GLB imports. Default: 1. */
  scale?: Vec3 | number;
  /** Quality category used in the returned validation report. Defaults from the asset kind. */
  category?: AssetCategory;
}

/** Result of importing a generated descriptor. */
export interface GenerationImportResult {
  /** Source descriptor. */
  readonly asset: GeneratedAsset;
  /** Live imported handle: a glTF instance, built-in model instance, environment, or character. */
  readonly imported: NexusAssetInstance | NexusCharacter | import('../modeling/types.js').NexusModelInstance | import('../environments/types.js').NexusEnvironment;
  /** Technical validation report for the scene after import. */
  readonly validation: QualityReport;
}

/** The generation adapter surface at `nx.generation`. */
export interface GenerationManagerApi {
  /** Registers an optional adapter. Duplicate ids are rejected with `INVALID_OPTION`. */
  register(adapter: GenerationAdapter): void;
  /** Removes a registered adapter by id. The built-in local adapter can be removed. */
  unregister(id: string): void;
  /** Returns metadata for all registered adapters. */
  adapters(): readonly GenerationAdapterInfo[];
  /** Calls an adapter and returns its generated asset descriptor. */
  generate(adapterId: string, request: GenerationRequest): Promise<GeneratedAsset>;
  /** Imports a generated descriptor into a scene and runs technical validation. */
  importAsset(asset: GeneratedAsset, options: GenerationImportOptions): Promise<GenerationImportResult>;
}
