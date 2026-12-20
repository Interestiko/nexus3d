import { NexusError } from '../core/errors.js';
import {
  assertRecord,
  invalid,
  readBoolean,
  readEnum,
  readNumber,
  readOptionalEnum,
  readOptionalString,
  readVec3,
} from '../core/readers.js';
import type { AssetManagerApi, AssetValidationReport, NexusAsset } from '../assets/types.js';
import type { CharacterBuild, CharacterPreset, CreaturePreset, CharacterManagerApi } from '../characters/types.js';
import type { EnvironmentManagerApi, InteriorPreset } from '../environments/types.js';
import type { ModelMaterialPalette, ModelPreset, ModelingApi, NexusModel, QualityProfile } from '../modeling/types.js';
import type { NexusScene } from '../scene/types.js';
import type {
  AssetLibraryApi,
  AssetLibraryBuildOptions,
  AssetLibraryBuildResult,
  AssetLibraryDependency,
  AssetLibraryDependencyOptions,
  AssetLibraryEntry,
  AssetLibraryKind,
  AssetLibraryRegisterOptions,
  AssetLibrarySearch,
  AssetLibraryUpdateOptions,
  AssetLibraryValidationIssue,
  AssetLibraryValidationReport,
} from './types.js';

/** @internal Model template ownership hook used by library builds. */
interface LibraryModelingApi extends ModelingApi {
  releaseModelWithInstances(model: NexusModel): void;
}

/** @internal Dependencies for the asset library. */
export interface LibraryManagerOptions {
  readonly isEngineDisposed: () => boolean;
  readonly modeling: LibraryModelingApi;
  readonly environments: EnvironmentManagerApi;
  readonly characters: CharacterManagerApi;
  readonly assets?: AssetManagerApi;
}

type RuntimeSource =
  | { readonly kind: 'builtin' }
  | { readonly kind: 'asset'; readonly asset: NexusAsset }
  | { readonly kind: 'url'; readonly url: string; readonly format: 'glb' | 'gltf' | undefined };

const KINDS: readonly AssetLibraryKind[] = ['model', 'character', 'creature', 'environment'];
const QUALITY_PROFILES: readonly QualityProfile[] = ['standard', 'high', 'ultra', 'cinematic'];
const CHARACTER_BUILDS: readonly CharacterBuild[] = ['slim', 'athletic', 'heavy'];
const CHARACTER_PRESETS: readonly CharacterPreset[] = ['scout', 'sentinel'];
const CREATURE_PRESETS: readonly CreaturePreset[] = ['hollow-stalker', 'mire-crawler'];
const ID_PATTERN = /^[a-z0-9][a-z0-9/_-]*$/;
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const ENTRY_ID_PREFIXES = ['model/', 'environment/', 'character/', 'creature/'] as const;
const ENVIRONMENT_MODEL_DEPENDENCIES: Record<InteriorPreset, readonly string[]> = {
  room: ['model/table', 'model/chair', 'model/shelf', 'model/cabinet', 'model/crate', 'model/door'],
  laboratory: ['model/lab-bench', 'model/machine', 'model/console', 'model/shelf', 'model/server-rack', 'model/crate', 'model/door'],
  industrial: ['model/machine', 'model/pipe-run', 'model/workbench', 'model/server-rack', 'model/crate', 'model/door'],
  corridor: ['model/door', 'model/crate'],
  office: ['model/desk', 'model/chair', 'model/shelf', 'model/cabinet', 'model/server-rack', 'model/crate', 'model/door'],
  'server-room': ['model/server-rack', 'model/machine', 'model/console', 'model/crate', 'model/door'],
  underground: ['model/pipe-run', 'model/machine', 'model/server-rack', 'model/workbench', 'model/crate', 'model/door'],
  medical: ['model/lab-bench', 'model/cabinet', 'model/shelf', 'model/console', 'model/crate', 'model/chair', 'model/door'],
};

const CHARACTER_DESCRIPTIONS: Record<CharacterPreset, string> = {
  scout: 'Articulated humanoid scout with a 23-bone rig, normal-mapped materials, layered clothing geometry, and eight animation clips.',
  sentinel: 'Articulated humanoid sentinel with heavier armor proportions, a 23-bone rig, and eight animation clips.',
};

const CREATURE_DESCRIPTIONS: Record<CreaturePreset, string> = {
  'hollow-stalker': 'Original elongated stalker creature with a 28-bone rig, elongated head, layered hide and membrane materials, and ten animation clips.',
  'mire-crawler': 'Original multi-limbed ground crawler with a 34-bone rig, low asymmetric silhouette, layered hide and membrane materials, and ten animation clips.',
};

function cloneEntry(entry: AssetLibraryEntry): AssetLibraryEntry {
  return {
    ...entry,
    tags: entry.tags.slice(),
    variants: entry.variants.slice(),
    qualityProfiles: entry.qualityProfiles.slice(),
    dependencies: entry.dependencies.slice(),
    metadata: JSON.parse(JSON.stringify(entry.metadata)) as Readonly<Record<string, unknown>>,
  };
}

function parseSourceInput(value: unknown, path: string): RuntimeSource {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw invalid(path, `${path} must be { asset } or { url, format? }.`, 'Pass a loaded asset handle or a glTF/GLB URL.');
  }
  const record = value as Record<string, unknown>;
  const hasAsset = record.asset !== undefined;
  const hasUrl = record.url !== undefined;
  if (hasAsset === hasUrl) {
    throw invalid(path, `${path} must set exactly one of asset or url.`, 'Use { asset } for a loaded handle or { url } for a URL.');
  }
  if (hasAsset) {
    const asset = record.asset as Partial<NexusAsset> | null;
    if (
      asset === null ||
      typeof asset !== 'object' ||
      typeof asset.instantiate !== 'function' ||
      typeof asset.dispose !== 'function'
    ) {
      throw invalid(`${path}.asset`, `${path}.asset must be a loaded asset handle from nx.assets.load().`, 'Load a glTF/GLB asset first and pass the handle.');
    }
    return { kind: 'asset', asset: asset as NexusAsset };
  }
  const url = readOptionalString(record.url, `${path}.url`);
  if (url === undefined) {
    throw invalid(`${path}.url`, `${path}.url must be a non-empty URL string.`, 'Pass a glTF or GLB URL.');
  }
  const format = readOptionalEnum<'glb' | 'gltf'>(record.format, `${path}.format`, ['glb', 'gltf']);
  return { kind: 'url', url, format };
}

function readStringList(value: unknown, path: string, fallback: readonly string[], options: { lowercase?: boolean } = {}): string[] {
  if (value === undefined) return fallback.slice();
  if (!Array.isArray(value)) {
    throw invalid(path, `${path} must be an array of strings.`, 'Pass string values.');
  }
  if (value.length > 64) {
    throw invalid(path, `${path} can contain at most 64 strings.`, 'Remove extra values.');
  }
  const result: string[] = [];
  value.forEach((entry, index) => {
    if (typeof entry !== 'string' || entry.trim().length === 0) {
      throw invalid(`${path}[${index}]`, `${path}[${index}] must be a non-empty string.`, 'Pass non-empty strings.');
    }
    const normalized = options.lowercase === true ? entry.trim().toLowerCase() : entry.trim();
    if (!result.includes(normalized)) result.push(normalized);
  });
  return result;
}

function readQualityProfiles(value: unknown, path: string, fallback: readonly QualityProfile[]): QualityProfile[] {
  if (value === undefined) return fallback.slice();
  if (!Array.isArray(value) || value.length === 0) {
    throw invalid(path, `${path} must be a non-empty array of quality profiles.`, `Use one or more of: ${QUALITY_PROFILES.join(', ')}.`);
  }
  const result: QualityProfile[] = [];
  value.forEach((entry, index) => {
    if (typeof entry !== 'string' || !QUALITY_PROFILES.includes(entry as QualityProfile)) {
      throw invalid(`${path}[${index}]`, `${path}[${index}] must be one of: ${QUALITY_PROFILES.join(', ')}.`, 'Use a supported quality profile.');
    }
    const profile = entry as QualityProfile;
    if (!result.includes(profile)) result.push(profile);
  });
  return result;
}

function readVersion(value: unknown, path: string, fallback: string): string {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !VERSION_PATTERN.test(value)) {
    throw invalid(path, `${path} must use major.minor.patch version syntax.`, 'Pass a version such as "1.0.0".');
  }
  return value;
}

function readMetadata(value: unknown, path: string): Readonly<Record<string, unknown>> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw invalid(path, `${path} must be an object.`, 'Pass integration metadata keyed by name.');
  }
  return { ...(value as Record<string, unknown>) };
}

function readEntryId(value: unknown, path: string): string {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw invalid(path, `${path} must be a lowercase id using letters, digits, "/", "_", or "-".`, 'Use an id such as "custom/lab-pump".');
  }
  return value;
}

/** Reusable metadata catalog and integration layer backed by the live engine subsystems. */
export class LibraryManager implements AssetLibraryApi {
  private readonly isEngineDisposed: () => boolean;
  private readonly modeling: LibraryModelingApi;
  private readonly environments: EnvironmentManagerApi;
  private readonly characters: CharacterManagerApi;
  private readonly assets: AssetManagerApi | undefined;
  private readonly entries = new Map<string, AssetLibraryEntry>();
  private readonly sources = new Map<string, RuntimeSource>();
  private readonly customIds = new Set<string>();

  constructor(options: LibraryManagerOptions) {
    this.isEngineDisposed = options.isEngineDisposed;
    this.modeling = options.modeling;
    this.environments = options.environments;
    this.characters = options.characters;
    this.assets = options.assets;
    const addBuiltin = (entry: Omit<AssetLibraryEntry, 'source' | 'preview' | 'metadata' | 'license'>): void => {
      this.entries.set(entry.id, {
        ...entry,
        source: 'builtin',
        preview: null,
        metadata: {},
        license: null,
      });
      this.sources.set(entry.id, { kind: 'builtin' });
    };
    for (const info of this.modeling.presets()) {
      addBuiltin({
        id: `model/${info.preset}`,
        name: info.name,
        kind: 'model',
        category: info.category,
        description: info.description,
        tags: [...info.tags, 'model', 'procedural'].map((tag) => tag.toLowerCase()),
        variants: info.variants.slice(),
        qualityProfiles: QUALITY_PROFILES,
        dependencies: info.materialSlots.map((slot) => `palette:${slot}`),
        version: '1.0.0',
      });
    }
    for (const info of this.environments.presets()) {
      addBuiltin({
        id: `environment/${info.preset}`,
        name: info.name,
        kind: 'environment',
        category: 'environment',
        description: info.description,
        tags: [...info.tags, 'environment', 'interior'].map((tag) => tag.toLowerCase()),
        variants: [],
        qualityProfiles: QUALITY_PROFILES,
        dependencies: [
          ...ENVIRONMENT_MODEL_DEPENDENCIES[info.preset],
          ...(info.tags.includes('furniture') ? ['palette:wood', 'palette:fabric'] : []),
        ],
        version: '1.0.0',
      });
    }
    for (const preset of CHARACTER_PRESETS) {
      addBuiltin({
        id: `character/${preset}`,
        name: preset === 'scout' ? 'Scout character' : 'Sentinel character',
        kind: 'character',
        category: 'characters',
        description: CHARACTER_DESCRIPTIONS[preset],
        tags: ['character', 'humanoid', 'rigged', 'skinned', 'animated', preset],
        variants: [...CHARACTER_BUILDS],
        qualityProfiles: ['high'],
        dependencies: ['rig:humanoid-23', 'animation:eight-clips', 'materials:character-palette'],
        version: '1.0.0',
      });
    }
    for (const preset of CREATURE_PRESETS) {
      addBuiltin({
        id: `creature/${preset}`,
        name: preset === 'hollow-stalker' ? 'Hollow stalker' : 'Mire crawler',
        kind: 'creature',
        category: 'creatures',
        description: CREATURE_DESCRIPTIONS[preset],
        tags: ['creature', 'original', 'rigged', 'skinned', 'animated', preset],
        variants: [],
        qualityProfiles: ['high'],
        dependencies: [
          preset === 'hollow-stalker' ? 'rig:stalker-28' : 'rig:crawler-34',
          'animation:ten-clips',
          'materials:creature-palette',
        ],
        version: '1.0.0',
      });
    }
  }

  list(filter: AssetLibrarySearch = {}): readonly AssetLibraryEntry[] {
    const record = filter === undefined ? {} : assertRecord(filter, 'library.filter');
    if (record.kind !== undefined && (typeof record.kind !== 'string' || !KINDS.includes(record.kind as AssetLibraryKind))) {
      throw invalid('library.filter.kind', `library.filter.kind must be one of: ${KINDS.join(', ')}.`, 'Use a supported asset kind.');
    }
    const kind = record.kind as AssetLibraryKind | undefined;
    const category = readOptionalString(record.category, 'library.filter.category')?.toLowerCase();
    const tag = readOptionalString(record.tag, 'library.filter.tag')?.toLowerCase();
    const variant = readOptionalString(record.variant, 'library.filter.variant');
    const quality = readOptionalString(record.quality, 'library.filter.quality') as QualityProfile | undefined;
    if (quality !== undefined && !QUALITY_PROFILES.includes(quality)) {
      throw invalid('library.filter.quality', `library.filter.quality must be one of: ${QUALITY_PROFILES.join(', ')}.`, 'Use a supported quality profile.');
    }
    const query = readOptionalString(record.query, 'library.filter.query')?.toLowerCase();
    const kindOrder: Record<AssetLibraryKind, number> = { model: 0, environment: 1, character: 2, creature: 3 };
    return [...this.entries.values()]
      .filter((entry) => {
        if (kind !== undefined && entry.kind !== kind) return false;
        if (category !== undefined && entry.category.toLowerCase() !== category) return false;
        if (tag !== undefined && !entry.tags.some((value) => value.toLowerCase() === tag)) return false;
        if (variant !== undefined && !entry.variants.includes(variant)) return false;
        if (quality !== undefined && !entry.qualityProfiles.includes(quality)) return false;
        if (query !== undefined) {
          const haystack = [entry.id, entry.name, entry.description, entry.category, ...entry.tags].join(' ').toLowerCase();
          if (!haystack.includes(query)) return false;
        }
        return true;
      })
      .sort((left, right) => kindOrder[left.kind] - kindOrder[right.kind] || left.name.localeCompare(right.name))
      .map(cloneEntry);
  }

  get(id: string): AssetLibraryEntry {
    return cloneEntry(this.lookup(id, 'library.id'));
  }

  variants(id: string): readonly string[] {
    return this.lookup(id, 'library.id').variants.slice();
  }

  categories(): readonly string[] {
    return [...new Set([...this.entries.values()].map((entry) => entry.category))].sort();
  }

  tags(): readonly string[] {
    return [...new Set([...this.entries.values()].flatMap((entry) => entry.tags))].sort();
  }

  register(options: AssetLibraryRegisterOptions): AssetLibraryEntry {
    this.assertAlive();
    const record = assertRecord(options, 'library.register');
    const id = readEntryId(record.id, 'library.register.id');
    if (this.entries.has(id)) {
      throw invalid('library.register.id', `Asset library entry "${id}" already exists.`, 'Use nx.library.replace() to update an existing entry.');
    }
    const name = readOptionalString(record.name, 'library.register.name');
    if (name === undefined) {
      throw invalid('library.register.name', 'library.register.name must be a non-empty string.', 'Pass a display name.');
    }
    const kind = readEnum<AssetLibraryKind>(record.kind, 'library.register.kind', KINDS, 'model');
    const source = parseSourceInput(record.source, 'library.register.source');
    const category = readOptionalString(record.category, 'library.register.category') ?? 'imported';
    const description = readOptionalString(record.description, 'library.register.description') ?? `Imported ${kind} asset "${name}".`;
    const tags = readStringList(record.tags, 'library.register.tags', [], { lowercase: true });
    const variants = readStringList(record.variants, 'library.register.variants', []);
    const qualityProfiles = readQualityProfiles(record.qualityProfiles, 'library.register.qualityProfiles', ['high']);
    const dependencies = readStringList(record.dependencies, 'library.register.dependencies', []);
    const version = readVersion(record.version, 'library.register.version', '1.0.0');
    const preview = readOptionalString(record.preview, 'library.register.preview') ?? null;
    const metadata = record.metadata === undefined ? {} : readMetadata(record.metadata, 'library.register.metadata');
    const license = readOptionalString(record.license, 'library.register.license') ?? null;
    const entry: AssetLibraryEntry = {
      id,
      name,
      kind,
      category,
      description,
      tags,
      variants,
      qualityProfiles,
      dependencies,
      version,
      source: source.kind,
      preview,
      metadata,
      license,
    };
    this.entries.set(id, entry);
    this.sources.set(id, source);
    this.customIds.add(id);
    return cloneEntry(entry);
  }

  replace(id: string, options: AssetLibraryUpdateOptions): AssetLibraryEntry {
    this.assertAlive();
    const existing = this.lookup(id, 'library.replace.id');
    const record = assertRecord(options, 'library.replace');
    const name = readOptionalString(record.name, 'library.replace.name') ?? existing.name;
    const category = readOptionalString(record.category, 'library.replace.category') ?? existing.category;
    const description = readOptionalString(record.description, 'library.replace.description') ?? existing.description;
    const tags = record.tags === undefined ? existing.tags : readStringList(record.tags, 'library.replace.tags', [], { lowercase: true });
    const variants = record.variants === undefined ? existing.variants : readStringList(record.variants, 'library.replace.variants', []);
    const qualityProfiles = record.qualityProfiles === undefined
      ? existing.qualityProfiles
      : readQualityProfiles(record.qualityProfiles, 'library.replace.qualityProfiles', existing.qualityProfiles);
    const dependencies = record.dependencies === undefined
      ? existing.dependencies
      : readStringList(record.dependencies, 'library.replace.dependencies', []);
    const version = readVersion(record.version, 'library.replace.version', existing.version);
    let preview = existing.preview;
    if (record.preview === null) preview = null;
    else if (record.preview !== undefined) preview = readOptionalString(record.preview, 'library.replace.preview') ?? existing.preview;
    const metadata = record.metadata === undefined ? existing.metadata : readMetadata(record.metadata, 'library.replace.metadata');
    let license = existing.license;
    if (record.license === null) license = null;
    else if (record.license !== undefined) license = readOptionalString(record.license, 'library.replace.license') ?? existing.license;
    let source = existing.source;
    if (record.source !== undefined) {
      const parsed = parseSourceInput(record.source, 'library.replace.source');
      this.sources.set(id, parsed);
      source = parsed.kind;
    }
    const updated: AssetLibraryEntry = {
      ...existing,
      name,
      category,
      description,
      tags,
      variants,
      qualityProfiles,
      dependencies,
      version,
      source,
      preview,
      metadata,
      license,
    };
    this.entries.set(id, updated);
    return cloneEntry(updated);
  }

  unregister(id: string): void {
    this.assertAlive();
    if (!this.entries.has(id)) {
      throw invalid('library.unregister.id', `Unknown asset library entry "${id}".`, 'Use nx.library.list() to see available ids.');
    }
    if (!this.customIds.has(id)) {
      throw invalid('library.unregister.id', `Built-in entry "${id}" cannot be removed.`, 'Only entries added with register() can be removed. Use replace() to change built-in entries.');
    }
    this.entries.delete(id);
    this.sources.delete(id);
    this.customIds.delete(id);
  }

  async instantiate(id: string, options: AssetLibraryBuildOptions): Promise<AssetLibraryBuildResult> {
    this.assertAlive();
    const entry = this.lookup(id, 'library.id');
    const source = this.sources.get(entry.id);
    if (source === undefined || source.kind !== 'url') {
      return this.build(id, options);
    }
    const record = assertRecord(options, 'library.instantiate');
    if (record.scene === null || typeof record.scene !== 'object') {
      throw invalid('library.instantiate.scene', 'library.instantiate.scene must be a scene handle from nx.scenes.create().', 'Pass a scene.');
    }
    const name = readOptionalString(record.name, 'library.instantiate.name');
    const variant = readOptionalString(record.variant, 'library.instantiate.variant');
    this.validateVariant(entry, variant, 'library.instantiate.variant');
    const position = readVec3(record.position, 'library.instantiate.position', [0, 0, 0]);
    const rotation = readVec3(record.rotation, 'library.instantiate.rotation', [0, 0, 0]);
    const scale = this.readScale(record.scale, 'library.instantiate.scale');
    if (this.assets === undefined) {
      throw invalid('library.instantiate', 'Asset loading is not available on this library.', 'Use nx.assets.load() and register() with a live asset handle.');
    }
    let handle: NexusAsset;
    try {
      handle = await this.assets.load(source.url);
    } catch (error) {
      throw error;
    }
    try {
      const instance = handle.instantiate({
        scene: record.scene as NexusScene,
        ...(name !== undefined ? { name } : {}),
        position,
        rotation,
        ...(scale !== undefined ? { scale } : {}),
      });
      return { entryId: entry.id, kind: entry.kind, variant: variant ?? null, asset: instance };
    } finally {
      try {
        handle.dispose();
      } catch {
        // The instance keeps the template alive; a lease release failure must not hide a success.
      }
    }
  }

  build(id: string, options: AssetLibraryBuildOptions): AssetLibraryBuildResult {
    this.assertAlive();
    const entry = this.lookup(id, 'library.id');
    const record = assertRecord(options, 'library.build');
    if (record.scene === null || typeof record.scene !== 'object') {
      throw invalid('library.build.scene', 'library.build.scene must be a scene handle from nx.scenes.create().', 'Pass a scene.');
    }
    const scene = record.scene as NexusScene;
    const quality = record.quality === undefined
      ? 'high'
      : (() => {
          if (typeof record.quality !== 'string' || !QUALITY_PROFILES.includes(record.quality as QualityProfile)) {
            throw invalid('library.build.quality', `library.build.quality must be one of: ${QUALITY_PROFILES.join(', ')}.`, 'Use a supported quality profile.');
          }
          return record.quality as QualityProfile;
        })();
    const name = readOptionalString(record.name, 'library.build.name');
    const variant = readOptionalString(record.variant, 'library.build.variant');
    const position = readVec3(record.position, 'library.build.position', [0, 0, 0]);
    const rotation = readVec3(record.rotation, 'library.build.rotation', [0, 0, 0]);
    const seed = readNumber(record.seed, 'library.build.seed', {
      fallback: 1,
      min: 0,
      max: 2147483647,
      integer: true,
    });
    const palette = record.palette === undefined
      ? undefined
      : (assertRecord(record.palette, 'library.build.palette') as ModelMaterialPalette);
    this.validateVariant(entry, variant, 'library.build.variant');

    const source = this.sources.get(entry.id);
    if (source !== undefined && source.kind !== 'builtin') {
      if (source.kind === 'url') {
        throw invalid(
          'library.build',
          `Entry "${entry.id}" is backed by a URL asset and must be loaded first.`,
          'Use await nx.library.instantiate() for URL-backed entries.',
        );
      }
      if (source.asset.disposed) {
        throw invalid(
          'library.build.source',
          `The source asset of entry "${entry.id}" is disposed.`,
          'Load the asset again and call nx.library.replace() with the new handle.',
        );
      }
      const scale = this.readScale(record.scale, 'library.build.scale');
      const instance = source.asset.instantiate({
        scene,
        ...(name !== undefined ? { name } : {}),
        position,
        rotation,
        ...(scale !== undefined ? { scale } : {}),
      });
      return { entryId: entry.id, kind: entry.kind, variant: variant ?? null, asset: instance };
    }

    if (entry.kind === 'model') {
      const preset = entry.id.slice('model/'.length) as ModelPreset;
      const template = this.modeling.build(preset, {
        ...(name !== undefined ? { name } : {}),
        quality,
        ...(variant !== undefined ? { variant } : {}),
        ...(palette !== undefined ? { palette } : {}),
        seed,
      });
      try {
        const instance = template.instantiate({ scene, position, rotation, ...(name !== undefined ? { name } : {}) });
        // The returned instance is the only public handle, so it releases the hidden template on disposal.
        this.modeling.releaseModelWithInstances(template);
        return { entryId: entry.id, kind: 'model', variant: variant ?? null, asset: instance };
      } catch (error) {
        try {
          template.dispose();
        } catch {
          // The original failure is more useful.
        }
        throw error;
      }
    }
    if (entry.kind === 'environment') {
      const preset = entry.id.slice('environment/'.length) as InteriorPreset;
      const asset = this.environments.build({
        scene,
        preset,
        ...(name !== undefined ? { name } : {}),
        quality,
        seed,
        position,
        rotation,
        ...(palette !== undefined ? { palette } : {}),
      });
      return { entryId: entry.id, kind: 'environment', variant: null, asset };
    }
    if (entry.kind === 'character') {
      const preset = entry.id.slice('character/'.length) as CharacterPreset;
      const build = variant as CharacterBuild | undefined;
      const asset = this.characters.createCharacter({
        scene,
        preset,
        ...(name !== undefined ? { name } : {}),
        ...(build !== undefined ? { build } : {}),
        seed,
        placement: { position, rotation },
      });
      return { entryId: entry.id, kind: 'character', variant: variant ?? null, asset };
    }
    const preset = entry.id.slice('creature/'.length) as CreaturePreset;
    const asset = this.characters.createCreature({
      scene,
      preset,
      ...(name !== undefined ? { name } : {}),
      seed,
      placement: { position, rotation },
    });
    return { entryId: entry.id, kind: 'creature', variant: null, asset };
  }

  validate(id: string): AssetLibraryValidationReport {
    this.assertAlive();
    const entry = this.lookup(id, 'library.id');
    const issues: AssetLibraryValidationIssue[] = [];
    const add = (
      code: string,
      severity: 'error' | 'warning' | 'info',
      field: string,
      message: string,
      suggestion: string,
    ): void => {
      issues.push({ code, severity, field, message, suggestion });
    };
    if (!ID_PATTERN.test(entry.id)) {
      add('invalid-id', 'error', 'id', `Entry id "${entry.id}" is not a lowercase path id.`, 'Use lowercase letters, digits, "/", "_", or "-".');
    }
    if (entry.name.trim().length === 0) {
      add('missing-name', 'error', 'name', 'Entry name is empty.', 'Set a display name with nx.library.replace().');
    }
    if (entry.category.trim().length === 0) {
      add('missing-category', 'error', 'category', 'Entry category is empty.', 'Set a category such as "furniture" or "characters".');
    }
    if (entry.description.trim().length < 8) {
      add('short-description', 'warning', 'description', 'Entry description is missing or very short.', 'Describe what the asset contains and how it can be used.');
    }
    if (!VERSION_PATTERN.test(entry.version)) {
      add('invalid-version', 'error', 'version', `Entry version "${entry.version}" is not valid.`, 'Use major.minor.patch version syntax such as "1.0.0".');
    }
    if (entry.qualityProfiles.length === 0) {
      add('missing-quality-profiles', 'error', 'qualityProfiles', 'Entry lists no supported quality profiles.', 'List at least one of standard, high, ultra, or cinematic.');
    }
    if (new Set(entry.variants).size !== entry.variants.length) {
      add('duplicate-variant', 'warning', 'variants', 'Entry lists duplicate variants.', 'Remove duplicate variant names.');
    }
    entry.tags.forEach((tag) => {
      if (tag !== tag.toLowerCase()) {
        add('tag-case', 'warning', 'tags', `Tag "${tag}" is not lowercase.`, 'Use lowercase search tags.');
      }
    });
    if (new Set(entry.tags).size !== entry.tags.length) {
      add('duplicate-tag', 'warning', 'tags', 'Entry lists duplicate tags.', 'Remove duplicate tags.');
    }
    for (const dependency of entry.dependencies) {
      const looksLikeEntry = this.entries.has(dependency) || ENTRY_ID_PREFIXES.some((prefix) => dependency.startsWith(prefix));
      if (looksLikeEntry && !this.entries.has(dependency)) {
        add('missing-dependency', 'error', 'dependencies', `Dependency "${dependency}" does not exist in the library.`, 'Register the missing entry or update the dependency list.');
      } else if (!looksLikeEntry && !dependency.includes(':')) {
        add('unknown-dependency-format', 'warning', 'dependencies', `Dependency "${dependency}" is neither an entry id nor a capability name.`, 'Use an entry id such as "model/desk" or a capability such as "palette:wood".');
      }
    }
    const source = this.sources.get(entry.id);
    let assetReport: AssetValidationReport | null = null;
    let inspection: AssetLibraryValidationReport['inspection'] = null;
    if (source !== undefined && source.kind === 'asset') {
      if (source.asset.disposed) {
        add('disposed-source', 'error', 'source.asset', `Source asset "${source.asset.name}" is disposed.`, 'Replace the source with a live asset handle.');
      } else if (this.assets !== undefined) {
        try {
          assetReport = this.assets.validate(source.asset);
          inspection = this.assets.inspect(source.asset);
          for (const issue of assetReport.issues) {
            const severity = issue.severity === 'error' ? 'error' : issue.severity === 'warning' ? 'warning' : 'info';
            add(
              `asset-${issue.code}`,
              severity,
              issue.path !== undefined ? `asset.${issue.path}` : 'asset',
              issue.message,
              issue.suggestion,
            );
          }
          for (const warning of source.asset.warnings) {
            add('asset-import-warning', 'warning', 'asset.warnings', warning.message, warning.suggestion);
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          add('asset-validation-failed', 'error', 'source.asset', `Asset validation failed: ${message}`, 'Load the asset on the same engine before registering it.');
        }
      }
    } else if (source !== undefined && source.kind === 'url') {
      add('source-unverified', 'info', 'source.url', 'URL source content is validated when the entry is instantiated.', 'Use nx.library.instantiate() and validate the instance scene for asset checks.');
    }
    const errors = issues.filter((issue) => issue.severity === 'error').length;
    const warnings = issues.filter((issue) => issue.severity === 'warning').length;
    return {
      entryId: entry.id,
      valid: errors === 0,
      score: Math.max(0, 100 - errors * 20 - warnings * 5),
      issues,
      asset: assetReport,
      inspection,
    };
  }

  dependencies(id: string, options?: AssetLibraryDependencyOptions): readonly AssetLibraryDependency[] {
    this.assertAlive();
    const entry = this.lookup(id, 'library.id');
    const record = options === undefined ? {} : assertRecord(options, 'library.dependencies');
    const recursive = readBoolean(record.recursive, 'library.dependencies.recursive', false);
    const result: AssetLibraryDependency[] = [];
    const visited = new Set<string>([entry.id]);
    const collect = (current: AssetLibraryEntry): void => {
      for (const dependency of current.dependencies) {
        const target = this.entries.get(dependency);
        const looksLikeEntry = ENTRY_ID_PREFIXES.some((prefix) => dependency.startsWith(prefix));
        const kind: 'entry' | 'capability' = target !== undefined || looksLikeEntry ? 'entry' : 'capability';
        result.push({
          entryId: current.id,
          dependency,
          kind,
          targetEntryId: target?.id ?? null,
          exists: kind === 'capability' ? true : target !== undefined,
        });
        if (recursive && target !== undefined && !visited.has(target.id)) {
          visited.add(target.id);
          collect(target);
        }
      }
    };
    collect(entry);
    return result;
  }

  /** @internal Clears custom entries during engine disposal. */
  clearCustom(): void {
    for (const id of [...this.customIds]) {
      this.entries.delete(id);
      this.sources.delete(id);
    }
    this.customIds.clear();
  }

  private validateVariant(entry: AssetLibraryEntry, variant: string | undefined, path: string): void {
    if (variant === undefined) return;
    if (entry.variants.length === 0) {
      throw invalid(path, `Entry "${entry.id}" has no named variants.`, 'Omit variant for this entry.');
    }
    if (!entry.variants.includes(variant)) {
      throw invalid(path, `Entry "${entry.id}" does not support variant "${variant}".`, `Use one of: ${entry.variants.join(', ')}.`);
    }
  }

  private readScale(value: unknown, path: string): readonly [number, number, number] | number | undefined {
    if (value === undefined) return undefined;
    if (typeof value === 'number') return readNumber(value, path, { min: 0.0001 });
    if (!Array.isArray(value) || value.length !== 3) {
      throw invalid(path, `${path} must be a positive number or [x, y, z].`, 'Pass a positive number or three positive numbers.');
    }
    return [
      readNumber(value[0], `${path}[0]`, { min: 0.0001 }),
      readNumber(value[1], `${path}[1]`, { min: 0.0001 }),
      readNumber(value[2], `${path}[2]`, { min: 0.0001 }),
    ];
  }

  private lookup(id: string, path: string): AssetLibraryEntry {
    if (typeof id !== 'string' || id.length === 0) {
      throw invalid(path, `${path} must be a non-empty entry id.`, 'Use nx.library.list() to see ids.');
    }
    const entry = this.entries.get(id);
    if (entry === undefined) {
      throw invalid(path, `Unknown asset library entry "${id}".`, 'Use nx.library.list() to see available ids.');
    }
    return entry;
  }

  private assertAlive(): void {
    if (this.isEngineDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
  }
}
