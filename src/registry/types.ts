/** Category of a central asset registry entry. */
export type RegistryAssetKind =
  | 'texture'
  | 'material'
  | 'shader'
  | 'geometry'
  | 'model'
  | 'environment'
  | 'lighting';

/** Lifecycle or load status of a registry asset. */
export type RegistryAssetStatus = 'ready' | 'loading' | 'missing' | 'disposed';

/** Origin of a registry asset: a live engine resource or a built-in catalog definition. */
export type RegistryAssetSource = 'runtime' | 'catalog';

/** Scalar or list metadata value stored on a registry entry. */
export type RegistryMetadataValue = string | number | boolean | null | readonly string[];

/** Read-only metadata map of one registry asset. */
export type RegistryMetadata = Readonly<Record<string, RegistryMetadataValue>>;

/** One asset entry in the central registry. */
export interface RegistryAsset {
  /** Unique registry id. Runtime resources use handle or scene-scoped ids; catalog entries use prefixed ids. */
  readonly id: string;
  /** Asset category. */
  readonly kind: RegistryAssetKind;
  /** Display name. */
  readonly name: string;
  /** Kind-specific type such as a material model, texture source, geometry type, or model format. */
  readonly type: string;
  /** Lifecycle or loading status. */
  readonly status: RegistryAssetStatus;
  /** True for built-in catalog entries, false for live engine resources. */
  readonly source: RegistryAssetSource;
  /** True when the entry is a disposed runtime resource. */
  readonly disposed: boolean;
  /** Machine-readable details that depend on the asset kind. */
  readonly metadata: RegistryMetadata;
}

/** One reference from a registry asset to another asset. */
export interface RegistryDependency {
  /** Registry asset id that holds the reference. */
  readonly from: string;
  /** Referenced asset id. It can be absent when the target is missing. */
  readonly to: string;
  /** Expected category of the referenced asset. */
  readonly kind: RegistryAssetKind;
  /** Optional slot or role of the reference, such as a material texture map name. */
  readonly slot?: string;
}

/** Counts of registry entries by kind and status. */
export interface RegistryCounts {
  /** Total number of entries. */
  readonly total: number;
  /** Entry counts by kind. */
  readonly byKind: Readonly<Record<RegistryAssetKind, number>>;
  /** Entry counts by status. */
  readonly byStatus: Readonly<Record<RegistryAssetStatus, number>>;
}

/** Snapshot of the central asset registry returned by `nx.registry.snapshot()`. */
export interface RegistrySnapshot {
  /** All asset entries in deterministic order. */
  readonly entries: readonly RegistryAsset[];
  /** Reference edges from entries to their dependencies in deterministic order. */
  readonly dependencies: readonly RegistryDependency[];
  /** Entry totals. */
  readonly counts: RegistryCounts;
}

/** Stable issue code returned by `nx.registry.validate()`. */
export type ResourceValidationIssueCode = 'missing-asset' | 'disposed-resource' | 'duplicate-asset';

/** One finding of `nx.registry.validate()`. */
export interface ResourceValidationIssue {
  /** Error issues make the report invalid; warnings do not block resource use. */
  readonly severity: 'error' | 'warning';
  /** Stable issue code. */
  readonly code: ResourceValidationIssueCode;
  /** Registry path of the finding, such as `entries[material-1].map` or `entries[model:failed:...]`. */
  readonly path: string;
  /** Human-readable description. */
  readonly message: string;
  /** Suggested fix. */
  readonly hint?: string;
  /** Registry id of the asset that owns the finding when applicable. */
  readonly assetId?: string;
}

/** Result of `nx.registry.validate()`. */
export interface ResourceValidationReport {
  /** True when the report contains no error issues. */
  readonly valid: boolean;
  /** Error issues only. */
  readonly errors: readonly ResourceValidationIssue[];
  /** Warning issues only. */
  readonly warnings: readonly ResourceValidationIssue[];
  /** All issues in traversal order. */
  readonly issues: readonly ResourceValidationIssue[];
}

/** Central asset registry surface at `nx.registry`. Read-only and safe after engine disposal. */
export interface AssetRegistryApi {
  /** Builds a fresh snapshot of catalog entries, live resources, pending loads, and failed loads. */
  snapshot(): RegistrySnapshot;
  /** Returns one registry entry by id, or null when it is absent. */
  get(id: string): RegistryAsset | null;
  /** Returns dependency edges from one asset, or all edges when id is omitted. */
  dependencies(id?: string): readonly RegistryDependency[];
  /** Returns dependency edges that point to one asset. */
  dependents(id: string): readonly RegistryDependency[];
  /** Validates live resources, dependencies, and failed asset loads. Never throws for missing resources. */
  validate(): ResourceValidationReport;
}
