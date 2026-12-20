import type { Vec3 } from '../core/types.js';
import type {
  AssetInspection,
  AssetValidationReport,
  NexusAsset,
  NexusAssetInstance,
} from '../assets/types.js';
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

/** Where the asset data of a library entry comes from. */
export type AssetLibrarySource = 'builtin' | 'asset' | 'url';

/** Source description for a registered entry: a live loaded asset handle or a glTF/GLB URL. */
export type AssetLibrarySourceInput =
  | { readonly asset: NexusAsset }
  | { readonly url: string; readonly format?: 'glb' | 'gltf' };

/** Metadata and capability description of one reusable asset entry. */
export interface AssetLibraryEntry {
  /** Stable entry id, such as `model/desk`, `creature/hollow-stalker`, or `custom/bench`. */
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
  /** Source kind: a built-in generator, a registered live asset, or a URL asset. */
  readonly source: AssetLibrarySource;
  /** Preview image URL or data URL, or null when no preview is set. */
  readonly preview: string | null;
  /** Free-form integration metadata supplied by external tools. */
  readonly metadata: Readonly<Record<string, unknown>>;
  /** License identifier or notice, or null when unknown. */
  readonly license: string | null;
}

/** Options for `nx.library.register()`. */
export interface AssetLibraryRegisterOptions {
  /** Unique lowercase entry id, such as `custom/lab-pump`. */
  id: string;
  /** Display name. */
  name: string;
  /** Asset kind. Defaults to `'model'`. */
  kind?: AssetLibraryKind;
  /** Live loaded asset handle, or a glTF/GLB URL loaded on instantiation. */
  source: AssetLibrarySourceInput;
  /** Category used for grouping. Default: `'imported'`. */
  category?: string;
  /** One-sentence description. Defaults to a generated sentence. */
  description?: string;
  /** Lowercase search tags. Default: none. */
  tags?: readonly string[];
  /** Supported configuration variants. Default: none. */
  variants?: readonly string[];
  /** Quality profiles supported by the asset. Default: `['high']`. */
  qualityProfiles?: readonly QualityProfile[];
  /** Entry ids or capability names the asset relies on. Default: none. */
  dependencies?: readonly string[];
  /** Entry version in major.minor.patch form. Default: `'1.0.0'`. */
  version?: string;
  /** Preview image URL or data URL. */
  preview?: string;
  /** Free-form integration metadata. */
  metadata?: Readonly<Record<string, unknown>>;
  /** License identifier or notice. */
  license?: string;
}

/** Options for `nx.library.replace()`. Every omitted field keeps its current value. */
export interface AssetLibraryUpdateOptions {
  /** Display name. */
  name?: string;
  /** New source asset or URL. */
  source?: AssetLibrarySourceInput;
  /** Category used for grouping. */
  category?: string;
  /** One-sentence description. */
  description?: string;
  /** Lowercase search tags. */
  tags?: readonly string[];
  /** Supported configuration variants. */
  variants?: readonly string[];
  /** Quality profiles supported by the asset. */
  qualityProfiles?: readonly QualityProfile[];
  /** Entry ids or capability names the asset relies on. */
  dependencies?: readonly string[];
  /** Entry version in major.minor.patch form. */
  version?: string;
  /** Preview image URL, data URL, or null to clear. */
  preview?: string | null;
  /** Free-form integration metadata. */
  metadata?: Readonly<Record<string, unknown>>;
  /** License identifier, notice, or null to clear. */
  license?: string | null;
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

/** Options for `nx.library.build()` and `nx.library.instantiate()`. */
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
  /** Uniform or per-axis scale for asset and URL backed entries. Default: 1. */
  scale?: Vec3 | number;
  /** Deterministic seed for generated assets. Integer 0 to 2147483647. Default: 1. */
  seed?: number;
  /** Palette slot overrides for models and environments. */
  palette?: ModelMaterialPalette;
}

/** Result of building or instantiating one library entry. */
export interface AssetLibraryBuildResult {
  /** Source entry id. */
  readonly entryId: string;
  /** Built asset kind. */
  readonly kind: AssetLibraryKind;
  /** Variant used, or null when none was requested. */
  readonly variant: string | null;
  /** Live asset handle. Asset-backed entries return a glTF/GLB instance. */
  readonly asset: NexusModelInstance | NexusEnvironment | NexusCharacter | NexusAssetInstance;
}

/** One issue found by `nx.library.validate()`. */
export interface AssetLibraryValidationIssue {
  /** Stable machine-readable issue code. */
  readonly code: string;
  /** Severity. Errors make the entry invalid; warnings reduce the score. */
  readonly severity: 'error' | 'warning' | 'info';
  /** Entry field or related path. */
  readonly field: string;
  /** Human-readable explanation. */
  readonly message: string;
  /** Suggested corrective action. */
  readonly suggestion: string;
}

/** Result of `nx.library.validate()`. */
export interface AssetLibraryValidationReport {
  /** Validated entry id. */
  readonly entryId: string;
  /** True when no error-severity issue was found. */
  readonly valid: boolean;
  /** Score from 0 to 100: errors cost 20 points, warnings cost 5 points. */
  readonly score: number;
  /** Entry metadata issues followed by source asset validation issues. */
  readonly issues: readonly AssetLibraryValidationIssue[];
  /** Technical validation report of the live asset source, or null. */
  readonly asset: AssetValidationReport | null;
  /** Inspection summary of the live asset source, or null. */
  readonly inspection: AssetInspection | null;
}

/** One resolved dependency of a library entry. */
export interface AssetLibraryDependency {
  /** Entry that declares the dependency. */
  readonly entryId: string;
  /** Raw dependency string as stored on the entry. */
  readonly dependency: string;
  /** `entry` for library entry ids; `capability` for palette, rig, or animation capabilities. */
  readonly kind: 'entry' | 'capability';
  /** Resolved entry id when the dependency points to a library entry. */
  readonly targetEntryId: string | null;
  /** True when a capability is informational or the target entry exists. */
  readonly exists: boolean;
}

/** Options for `nx.library.dependencies()`. */
export interface AssetLibraryDependencyOptions {
  /** Follow entry dependencies recursively. Default: false. */
  recursive?: boolean;
}

/** The reusable asset library surface at `nx.library`. */
export interface AssetLibraryApi {
  /** Returns matching entries, sorted by kind and name. */
  list(filter?: AssetLibrarySearch): readonly AssetLibraryEntry[];
  /** Returns one entry by id. Throws `INVALID_OPTION` when the id is unknown. */
  get(id: string): AssetLibraryEntry;
  /** Registers a new entry backed by a live asset handle or a glTF/GLB URL. */
  register(options: AssetLibraryRegisterOptions): AssetLibraryEntry;
  /** Updates fields of an existing entry, including built-in entries. */
  replace(id: string, options: AssetLibraryUpdateOptions): AssetLibraryEntry;
  /** Removes an entry added with `register()`. Built-in entries cannot be removed. */
  unregister(id: string): void;
  /** Builds a live asset from a built-in or live-asset entry synchronously. URL entries require `instantiate()`. */
  build(id: string, options: AssetLibraryBuildOptions): AssetLibraryBuildResult;
  /** Builds a live asset from any entry, loading URL-backed entries before instantiating them. */
  instantiate(id: string, options: AssetLibraryBuildOptions): Promise<AssetLibraryBuildResult>;
  /** Validates entry metadata, dependencies, and live asset data without throwing for content issues. */
  validate(id: string): AssetLibraryValidationReport;
  /** Resolves entry and capability dependencies of one entry. */
  dependencies(id: string, options?: AssetLibraryDependencyOptions): readonly AssetLibraryDependency[];
  /** Returns all distinct categories. */
  categories(): readonly string[];
  /** Returns all distinct lowercase tags. */
  tags(): readonly string[];
  /** Returns the supported variants of one entry. */
  variants(id: string): readonly string[];
}
