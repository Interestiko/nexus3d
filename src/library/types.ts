import type { Vec3 } from '../core/types.js';
import type { NexusCharacter } from '../characters/types.js';
import type { NexusEnvironment } from '../environments/types.js';
import type {
  ModelMaterialPalette,
  NexusModelInstance,
  QualityProfile,
} from '../modeling/types.js';
import type { NexusScene } from '../scene/types.js';

/** Kinds of reusable entries in the asset library. */
export type AssetLibraryKind = 'model' | 'character' | 'creature' | 'environment';

/** Metadata and capability description of one reusable asset entry. */
export interface AssetLibraryEntry {
  /** Stable entry id, such as `model/desk` or `creature/hollow-stalker`. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Asset kind. */
  readonly kind: AssetLibraryKind;
  /** Category used for grouping, such as `furniture` or `industrial`. */
  readonly category: string;
  /** One-sentence description. */
  readonly description: string;
  /** Lowercase search tags. */
  readonly tags: readonly string[];
  /** Supported configuration variants. Empty when the entry has no named variants. */
  readonly variants: readonly string[];
  /** Quality profiles that materially change the built asset. */
  readonly qualityProfiles: readonly QualityProfile[];
  /** Informational dependencies: palette slots, rigs, or dependent entry ids. */
  readonly dependencies: readonly string[];
  /** Entry schema version. */
  readonly version: string;
}

/** Search filter for `nx.library.list()`. */
export interface AssetLibrarySearch {
  /** Restrict to one asset kind. */
  kind?: AssetLibraryKind;
  /** Restrict to one category, case-insensitive. */
  category?: string;
  /** Require this tag, case-insensitive. */
  tag?: string;
  /** Require support for this variant. */
  variant?: string;
  /** Require support for this quality profile. */
  quality?: QualityProfile;
  /** Free-text query matched against id, name, description, category, and tags. */
  query?: string;
}

/** Options for `nx.library.build()`. */
export interface AssetLibraryBuildOptions {
  /** Scene that owns the built asset. */
  scene: NexusScene;
  /** Quality profile for models and environments. Default: `'high'`. */
  quality?: QualityProfile;
  /** Entry variant, such as `tower` for a machine or `armchair` for a chair. */
  variant?: string;
  /** Optional display name. */
  name?: string;
  /** Placement position in the scene. Default: `[0, 0, 0]`. */
  position?: Vec3;
  /** Placement rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
  /** Deterministic seed for generated assets. Integer 0 to 2147483647. Default: 1. */
  seed?: number;
  /** Palette slot overrides for models and environments. */
  palette?: ModelMaterialPalette;
}

/** Result of building one library entry. */
export interface AssetLibraryBuildResult {
  /** Source entry id. */
  readonly entryId: string;
  /** Built asset kind. */
  readonly kind: AssetLibraryKind;
  /** Variant used, or null when none was requested. */
  readonly variant: string | null;
  /** Live asset handle. */
  readonly asset: NexusModelInstance | NexusEnvironment | NexusCharacter;
}

/** The reusable asset library surface at `nx.library`. */
export interface AssetLibraryApi {
  /** Returns matching entries, sorted by kind and name. */
  list(filter?: AssetLibrarySearch): readonly AssetLibraryEntry[];
  /** Returns one entry by id. Throws `INVALID_OPTION` when the id is unknown. */
  get(id: string): AssetLibraryEntry;
  /** Builds a live asset from an entry using the engine subsystems. */
  build(id: string, options: AssetLibraryBuildOptions): AssetLibraryBuildResult;
  /** Returns all distinct categories. */
  categories(): readonly string[];
  /** Returns all distinct lowercase tags. */
  tags(): readonly string[];
  /** Returns the supported variants of one entry. */
  variants(id: string): readonly string[];
}
