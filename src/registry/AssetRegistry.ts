import type { AssetStats, NexusAsset, NexusAssetInstance } from '../assets/types.js';
import { ENVIRONMENT_PRESET_NAMES } from '../environment/validation.js';
import { LIGHTING_PRESETS } from '../lighting/presets.js';
import { isMaterialHandle } from '../materials/MaterialHandle.js';
import type { MaterialHandle } from '../materials/MaterialHandle.js';
import type { MaterialPresetInfo, NexusMaterial } from '../materials/types.js';
import type { ResolvedMaterialOptions } from '../materials/validation.js';
import { Scene } from '../scene/Scene.js';
import type { GeometryOptions } from '../scene/types.js';
import type { NexusScene } from '../scene/types.js';
import { isTextureHandle } from '../textures/TextureHandle.js';
import type { NexusTexture } from '../textures/types.js';
import type {
  AssetRegistryApi,
  RegistryAsset,
  RegistryAssetKind,
  RegistryAssetStatus,
  RegistryCounts,
  RegistryDependency,
  RegistryMetadata,
  RegistryMetadataValue,
  RegistrySnapshot,
  ResourceValidationIssue,
  ResourceValidationReport,
} from './types.js';
import type { RegistryFailedLoad, RegistryPendingLoad } from './loadInfo.js';

/** Texture slot fields tracked as dependencies of built-in materials. */
const MATERIAL_TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'displacementMap',
  'aoMap',
  'alphaMap',
  'transmissionMap',
  'thicknessMap',
] as const;

const GEOMETRY_BUILTINS: readonly { readonly type: 'box' | 'sphere' | 'plane'; readonly label: string }[] = [
  { type: 'box', label: 'Box' },
  { type: 'sphere', label: 'Sphere' },
  { type: 'plane', label: 'Plane' },
];

/** @internal Engine data sources used to build registry snapshots. */
export interface AssetRegistryProviders {
  readonly textures: () => readonly NexusTexture[];
  readonly materials: () => readonly NexusMaterial[];
  readonly assets: () => readonly NexusAsset[];
  readonly instances: () => readonly NexusAssetInstance[];
  readonly scenes: () => readonly NexusScene[];
  readonly materialPresets: () => readonly MaterialPresetInfo[];
  readonly pendingLoads: () => readonly RegistryPendingLoad[];
  readonly failedLoads: () => readonly RegistryFailedLoad[];
  readonly texturePendingLoads: () => readonly RegistryPendingLoad[];
  readonly textureFailedLoads: () => readonly RegistryFailedLoad[];
}

function capitalize(value: string): string {
  return value.length === 0 ? value : `${value[0]?.toUpperCase() ?? ''}${value.slice(1)}`;
}

function nameFromUrl(url: string): string {
  const pathname = url.split(/[?#]/)[0] ?? url;
  const segment = pathname.split('/').filter((part) => part.length > 0).pop() ?? '';
  let decoded = segment;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    // Keep the raw segment for malformed escapes.
  }
  const withoutExtension = decoded.replace(/\.(gltf|glb|png|jpe?g|webp|gif|avif)$/i, '');
  return withoutExtension.length > 0 ? withoutExtension : 'asset';
}

function geometryMetadata(
  sceneId: string,
  objectId: string,
  options: GeometryOptions,
): RegistryMetadata {
  const metadata: Record<string, RegistryMetadataValue> = {
    sceneId,
    objectId,
    geometryType: options.type,
  };
  for (const [key, value] of Object.entries(options)) {
    if (key !== 'type' && typeof value === 'number') {
      metadata[key] = value;
    }
  }
  return metadata;
}

interface InstanceRegistryDetails {
  readonly template: {
    readonly id: string;
    readonly name: string;
    readonly url: string;
    readonly format: string;
  } | null;
  readonly stats: AssetStats | null;
  readonly sceneId: string | null;
}

function instanceRegistryDetails(instance: NexusAssetInstance): InstanceRegistryDetails {
  const candidate = instance as unknown as {
    templateInfo?: { readonly id: string; readonly name: string; readonly url: string; readonly format: string };
    templateStats?: AssetStats;
    sceneId?: string;
  };
  return {
    template: candidate.templateInfo ?? null,
    stats: candidate.templateStats ?? null,
    sceneId: candidate.sceneId ?? null,
  };
}

function makeReport(issues: readonly ResourceValidationIssue[]): ResourceValidationReport {
  const errors = issues.filter((issue) => issue.severity === 'error');
  const warnings = issues.filter((issue) => issue.severity === 'warning');
  return { valid: errors.length === 0, errors, warnings, issues };
}

/** @internal Builds one consistent registry snapshot from current engine data sources. */
class SnapshotBuilder {
  readonly entries: RegistryAsset[] = [];
  readonly dependencies: RegistryDependency[] = [];
  private readonly entryIds = new Set<string>();
  private readonly dependencyKeys = new Set<string>();
  private readonly materials = new Set<string>();

  constructor(private readonly providers: AssetRegistryProviders) {}

  addEntry(entry: RegistryAsset): boolean {
    if (this.entryIds.has(entry.id)) return false;
    this.entryIds.add(entry.id);
    this.entries.push(entry);
    return true;
  }

  addDependency(dependency: RegistryDependency): void {
    const key = `${dependency.from}\u0000${dependency.to}\u0000${dependency.kind}\u0000${dependency.slot ?? ''}`;
    if (this.dependencyKeys.has(key)) return;
    this.dependencyKeys.add(key);
    this.dependencies.push(dependency);
  }

  addMaterial(handle: MaterialHandle): void {
    if (this.materials.has(handle.id)) return;
    this.materials.add(handle.id);
    const disposed = handle.disposed;
    const custom = handle.custom;
    const nativeMaterial = handle.nativeMaterial as { type?: unknown; isNodeMaterial?: unknown };
    const nativeType =
      typeof nativeMaterial.type === 'string' && nativeMaterial.type.length > 0
        ? nativeMaterial.type
        : 'custom';
    const entryType = custom ? nativeType : handle.type;
    const status: RegistryAssetStatus = disposed ? 'disposed' : 'ready';
    let metadata: RegistryMetadata;
    if (custom) {
      metadata = {
        custom: true,
        nodeMaterial: nativeMaterial.isNodeMaterial === true,
      };
    } else {
      const options: ResolvedMaterialOptions | null = handle.options;
      const slots: string[] = [];
      for (const slot of MATERIAL_TEXTURE_SLOTS) {
        const texture = options?.[slot];
        if (texture !== undefined) {
          slots.push(slot);
          this.addDependency({ from: handle.id, to: texture.id, kind: 'texture', slot });
        }
      }
      metadata = {
        custom: false,
        preset: handle.preset,
        color: options?.color ?? null,
        metalness: options?.metalness ?? null,
        roughness: options?.roughness ?? null,
        opacity: options?.opacity ?? null,
        textureSlots: slots,
      };
    }
    this.addEntry({
      id: handle.id,
      kind: 'material',
      name: handle.name,
      type: entryType,
      status,
      source: 'runtime',
      disposed,
      metadata,
    });
    const shaderId = `shader:${handle.id}`;
    this.addEntry({
      id: shaderId,
      kind: 'shader',
      name: `${handle.name} shader`,
      type: entryType,
      status,
      source: 'runtime',
      disposed,
      metadata: {
        materialId: handle.id,
        mode: custom ? 'custom' : 'built-in',
      },
    });
    this.addDependency({ from: handle.id, to: shaderId, kind: 'shader', slot: 'shader' });
    if (!custom && handle.preset !== null) {
      this.addDependency({
        from: handle.id,
        to: `material-preset:${handle.preset}`,
        kind: 'material',
        slot: 'preset',
      });
    }
  }

  buildCatalog(): void {
    for (const info of this.providers.materialPresets()) {
      this.addEntry({
        id: `material-preset:${info.preset}`,
        kind: 'material',
        name: info.name,
        type: info.type,
        status: 'ready',
        source: 'catalog',
        disposed: false,
        metadata: {
          preset: info.preset,
          description: info.description,
          tags: info.tags.slice(),
          catalog: true,
        },
      });
    }
    for (const preset of ENVIRONMENT_PRESET_NAMES) {
      this.addEntry({
        id: `environment-preset:${preset}`,
        kind: 'environment',
        name: `${capitalize(preset)} environment`,
        type: 'preset',
        status: 'ready',
        source: 'catalog',
        disposed: false,
        metadata: {
          preset,
          catalog: true,
        },
      });
    }
    for (const info of LIGHTING_PRESETS) {
      const environmentPreset = info.environment.preset ?? null;
      const id = `lighting-preset:${info.id}`;
      this.addEntry({
        id,
        kind: 'lighting',
        name: info.name,
        type: 'preset',
        status: 'ready',
        source: 'catalog',
        disposed: false,
        metadata: {
          preset: info.id,
          description: info.description,
          tags: info.tags.slice(),
          environmentPreset,
          environmentIntensity: info.environment.intensity ?? null,
          lightCount: info.lights.length,
          lightTypes: info.lights.map((light) => light.type),
          catalog: true,
        },
      });
      if (environmentPreset !== null) {
        this.addDependency({
          from: id,
          to: `environment-preset:${environmentPreset}`,
          kind: 'environment',
          slot: 'environment',
        });
      }
    }
    for (const builtin of GEOMETRY_BUILTINS) {
      this.addEntry({
        id: `geometry:builtin:${builtin.type}`,
        kind: 'geometry',
        name: `${builtin.label} geometry`,
        type: builtin.type,
        status: 'ready',
        source: 'catalog',
        disposed: false,
        metadata: {
          geometryType: builtin.type,
          builtIn: true,
          catalog: true,
        },
      });
    }
  }

  buildTextures(): void {
    for (const texture of this.providers.textures()) {
      const disposed = texture.disposed;
      let source: 'procedural' | 'loaded' = texture.source;
      let width: number = texture.width;
      let height: number = texture.height;
      let url: string | null = null;
      let pattern: string | null = null;
      let wrap: string | null = null;
      if (isTextureHandle(texture)) {
        const info = texture.getDocumentInfo();
        source = info.source;
        width = info.width;
        height = info.height;
        url = info.url;
        pattern = info.procedural?.type ?? null;
        wrap = info.wrap;
      }
      this.addEntry({
        id: texture.id,
        kind: 'texture',
        name: texture.name,
        type: source,
        status: disposed ? 'disposed' : 'ready',
        source: 'runtime',
        disposed,
        metadata: {
          textureSource: source,
          width,
          height,
          url,
          pattern,
          wrap,
        },
      });
    }
    const pending = this.providers
      .texturePendingLoads()
      .slice()
      .sort((a, b) => a.cacheKey.localeCompare(b.cacheKey));
    for (const load of pending) {
      this.addEntry({
        id: `texture:pending:${load.cacheKey}`,
        kind: 'texture',
        name: nameFromUrl(load.url),
        type: 'pending',
        status: 'loading',
        source: 'runtime',
        disposed: false,
        metadata: {
          url: load.url,
          cacheKey: load.cacheKey,
          phase: load.phase,
        },
      });
    }
    const failed = this.providers
      .textureFailedLoads()
      .slice()
      .sort((a, b) => a.cacheKey.localeCompare(b.cacheKey));
    for (const load of failed) {
      this.addEntry({
        id: `texture:failed:${load.cacheKey}`,
        kind: 'texture',
        name: nameFromUrl(load.url),
        type: 'failed',
        status: 'missing',
        source: 'runtime',
        disposed: false,
        metadata: {
          url: load.url,
          cacheKey: load.cacheKey,
          errorCode: load.code,
          message: load.message,
        },
      });
    }
  }

  buildMaterials(): void {
    for (const material of this.providers.materials()) {
      if (isMaterialHandle(material)) this.addMaterial(material);
    }
  }

  buildScenes(): void {
    for (const sceneHandle of this.providers.scenes()) {
      if (!(sceneHandle instanceof Scene)) continue;
      const scene = sceneHandle;
      for (const object of scene.objects.listObjects()) {
        const binding = object.getMaterialBinding();
        if (binding.handle !== null) this.addMaterial(binding.handle);
        const geometryId = `geometry:${object.id}`;
        this.addEntry({
          id: geometryId,
          kind: 'geometry',
          name: object.name,
          type: object.geometryOptions.type,
          status: 'ready',
          source: 'runtime',
          disposed: false,
          metadata: geometryMetadata(scene.id, object.id, object.geometryOptions),
        });
        if (binding.handle !== null) {
          this.addDependency({
            from: geometryId,
            to: binding.handle.id,
            kind: 'material',
            slot: 'material',
          });
        }
      }
    }
  }

  buildModels(): void {
    interface ModelInfo {
      readonly id: string;
      readonly name: string;
      readonly url: string;
      readonly format: string;
      handles: number;
      instances: number;
      stats: AssetStats | null;
      animationNames: readonly string[] | null;
      readonly materials: Map<string, NexusMaterial>;
      readonly sceneIds: Set<string>;
    }
    const models = new Map<string, ModelInfo>();
    for (const asset of this.providers.assets()) {
      let model = models.get(asset.id);
      if (model === undefined) {
        model = {
          id: asset.id,
          name: asset.name,
          url: asset.url,
          format: asset.format,
          handles: 0,
          instances: 0,
          stats: asset.stats,
          animationNames: asset.animationNames.slice(),
          materials: new Map(),
          sceneIds: new Set(),
        };
        models.set(asset.id, model);
      }
      model.handles += 1;
      for (const material of asset.materials) {
        model.materials.set(material.id, material);
      }
    }
    for (const instance of this.providers.instances()) {
      const details = instanceRegistryDetails(instance);
      const info = details.template;
      let model = models.get(instance.assetId);
      if (model === undefined) {
        model = {
          id: instance.assetId,
          name: info?.name ?? instance.name,
          url: info?.url ?? '',
          format: info?.format ?? 'unknown',
          handles: 0,
          instances: 0,
          stats: details.stats,
          animationNames: details.stats?.animationNames ?? instance.animationNames.slice(),
          materials: new Map(),
          sceneIds: new Set(),
        };
        models.set(instance.assetId, model);
      } else if (model.stats === null && details.stats !== null) {
        model.stats = details.stats;
        model.animationNames = details.stats.animationNames;
      }
      if (details.sceneId !== null) {
        model.sceneIds.add(details.sceneId);
      }
      model.instances += 1;
      for (const material of instance.materials) {
        model.materials.set(material.id, material);
      }
    }
    for (const model of models.values()) {
      for (const material of model.materials.values()) {
        if (isMaterialHandle(material)) this.addMaterial(material);
      }
      const metadata: Record<string, RegistryMetadataValue> = {
        url: model.url,
        format: model.format,
        handles: model.handles,
        instances: model.instances,
        sceneIds: [...model.sceneIds].sort(),
      };
      if (model.stats !== null) {
        metadata.bytes = model.stats.bytes;
        metadata.nodes = model.stats.nodes;
        metadata.meshes = model.stats.meshes;
        metadata.geometries = model.stats.geometries;
        metadata.materials = model.stats.materials;
        metadata.textures = model.stats.textures;
        metadata.compressedTextures = model.stats.compressedTextures;
        metadata.animations = model.stats.animations;
        metadata.triangles = model.stats.triangles;
        metadata.animationNames = model.stats.animationNames.slice();
      } else if (model.animationNames !== null) {
        metadata.animations = model.animationNames.length;
        metadata.animationNames = model.animationNames.slice();
      }
      this.addEntry({
        id: model.id,
        kind: 'model',
        name: model.name,
        type: model.format,
        status: 'ready',
        source: 'runtime',
        disposed: false,
        metadata,
      });
      for (const material of model.materials.values()) {
        this.addDependency({
          from: model.id,
          to: material.id,
          kind: 'material',
          slot: 'material',
        });
      }
    }

    const pending = this.providers
      .pendingLoads()
      .slice()
      .sort((a, b) => a.cacheKey.localeCompare(b.cacheKey));
    for (const load of pending) {
      this.addEntry({
        id: `model:pending:${load.cacheKey}`,
        kind: 'model',
        name: nameFromUrl(load.url),
        type: 'pending',
        status: 'loading',
        source: 'runtime',
        disposed: false,
        metadata: {
          url: load.url,
          cacheKey: load.cacheKey,
          phase: load.phase,
        },
      });
    }
    const failed = this.providers
      .failedLoads()
      .slice()
      .sort((a, b) => a.cacheKey.localeCompare(b.cacheKey));
    for (const load of failed) {
      this.addEntry({
        id: `model:failed:${load.cacheKey}`,
        kind: 'model',
        name: nameFromUrl(load.url),
        type: 'failed',
        status: 'missing',
        source: 'runtime',
        disposed: false,
        metadata: {
          url: load.url,
          cacheKey: load.cacheKey,
          errorCode: load.code,
          message: load.message,
        },
      });
    }
  }

  buildEnvironments(): void {
    for (const sceneHandle of this.providers.scenes()) {
      if (!(sceneHandle instanceof Scene)) continue;
      const state = sceneHandle.environment;
      if (state === null) continue;
      const id = `environment:${sceneHandle.id}`;
      const textureId = state.textureId;
      this.addEntry({
        id,
        kind: 'environment',
        name: `${sceneHandle.name} environment`,
        type: state.preset !== null ? 'preset' : 'texture',
        status: 'ready',
        source: 'runtime',
        disposed: false,
        metadata: {
          sceneId: sceneHandle.id,
          preset: state.preset,
          textureId,
          intensity: state.intensity,
          rotation: state.rotation,
        },
      });
      if (state.preset !== null) {
        this.addDependency({
          from: id,
          to: `environment-preset:${state.preset}`,
          kind: 'environment',
          slot: 'preset',
        });
      } else if (textureId !== null) {
        this.addDependency({
          from: id,
          to: textureId,
          kind: 'texture',
          slot: 'texture',
        });
      }
    }
  }
}

function buildSnapshot(providers: AssetRegistryProviders): RegistrySnapshot {
  const builder = new SnapshotBuilder(providers);
  builder.buildCatalog();
  builder.buildTextures();
  builder.buildMaterials();
  builder.buildScenes();
  builder.buildModels();
  builder.buildEnvironments();
  const byKind: Record<RegistryAssetKind, number> = {
    texture: 0,
    material: 0,
    shader: 0,
    geometry: 0,
    model: 0,
    environment: 0,
    lighting: 0,
  };
  const byStatus: Record<RegistryAssetStatus, number> = {
    ready: 0,
    loading: 0,
    missing: 0,
    disposed: 0,
  };
  for (const entry of builder.entries) {
    byKind[entry.kind] += 1;
    byStatus[entry.status] += 1;
  }
  const counts: RegistryCounts = {
    total: builder.entries.length,
    byKind,
    byStatus,
  };
  return {
    entries: builder.entries,
    dependencies: builder.dependencies,
    counts,
  };
}

function validateSnapshot(snapshot: RegistrySnapshot): ResourceValidationReport {
  const issues: ResourceValidationIssue[] = [];
  const byId = new Map(snapshot.entries.map((entry) => [entry.id, entry]));
  for (const entry of snapshot.entries) {
    if (entry.status !== 'missing') continue;
    const url = typeof entry.metadata.url === 'string' ? entry.metadata.url : entry.name;
    const message = typeof entry.metadata.message === 'string' ? `: ${entry.metadata.message}` : '';
    const label = entry.kind === 'texture' ? 'Texture' : entry.kind === 'model' ? 'Model' : 'Asset';
    issues.push({
      severity: 'error',
      code: 'missing-asset',
      path: `entries[${entry.id}]`,
      assetId: entry.id,
      message: `${label} "${entry.name}" (${url}) failed to load${message}`,
      hint:
        entry.kind === 'texture'
          ? 'Check the image URL and load the texture again with nx.textures.load().'
          : 'Check the asset URL and load the asset again with nx.assets.load().',
    });
  }
  for (const dependency of snapshot.dependencies) {
    const target = byId.get(dependency.to);
    const path = `entries[${dependency.from}].${dependency.slot ?? dependency.kind}`;
    if (target === undefined) {
      issues.push({
        severity: 'error',
        code: 'missing-asset',
        path,
        assetId: dependency.from,
        message: `Referenced ${dependency.kind} "${dependency.to}" is missing.`,
        hint: 'Create or load the referenced asset before using it.',
      });
    } else if (target.status === 'missing') {
      issues.push({
        severity: 'error',
        code: 'missing-asset',
        path,
        assetId: dependency.from,
        message: `Referenced ${dependency.kind} "${dependency.to}" is missing.`,
        hint: 'Load the missing asset again or replace the reference.',
      });
    } else if (target.status === 'disposed' || target.disposed) {
      issues.push({
        severity: 'error',
        code: 'disposed-resource',
        path,
        assetId: dependency.from,
        message: `Referenced ${dependency.kind} "${dependency.to}" is disposed.`,
        hint: 'Create a new asset and assign it again.',
      });
    }
  }
  for (const kind of ['texture', 'model'] as const) {
    const groups = new Map<string, RegistryAsset[]>();
    for (const entry of snapshot.entries) {
      if (entry.kind !== kind || entry.status !== 'ready') continue;
      const url = entry.metadata.url;
      if (typeof url !== 'string' || url.length === 0) continue;
      const group = groups.get(url);
      if (group === undefined) groups.set(url, [entry]);
      else group.push(entry);
    }
    for (const [url, group] of groups) {
      if (group.length < 2) continue;
      const first = group[0];
      if (first === undefined) continue;
      const label = kind === 'texture' ? 'Texture' : 'Model';
      issues.push({
        severity: 'warning',
        code: 'duplicate-asset',
        path: `entries[${first.id}]`,
        assetId: first.id,
        message: `${label} URL "${url}" is used by ${group.length} live ${kind} assets (${group.map((entry) => entry.id).join(', ')}).`,
        hint: `Reuse one ${kind} asset instead of creating duplicates for the same URL.`,
      });
    }
  }
  return makeReport(issues);
}

/** @internal Central asset registry implementation for one engine instance. */
export class AssetRegistry implements AssetRegistryApi {
  constructor(private readonly providers: AssetRegistryProviders) {}

  snapshot(): RegistrySnapshot {
    return buildSnapshot(this.providers);
  }

  get(id: string): RegistryAsset | null {
    return this.snapshot().entries.find((entry) => entry.id === id) ?? null;
  }

  dependencies(id?: string): readonly RegistryDependency[] {
    const snapshot = this.snapshot();
    if (id === undefined) return snapshot.dependencies;
    return snapshot.dependencies.filter((dependency) => dependency.from === id);
  }

  dependents(id: string): readonly RegistryDependency[] {
    return this.snapshot().dependencies.filter((dependency) => dependency.to === id);
  }

  validate(): ResourceValidationReport {
    return validateSnapshot(this.snapshot());
  }
}
