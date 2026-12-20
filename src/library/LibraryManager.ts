import { NexusError } from '../core/errors.js';
import { assertRecord, invalid, readNumber, readOptionalString, readVec3 } from '../core/readers.js';
import type { CharacterBuild, CharacterPreset, CreaturePreset, CharacterManagerApi } from '../characters/types.js';
import type { EnvironmentManagerApi, InteriorPreset } from '../environments/types.js';
import type { ModelMaterialPalette, ModelPreset, ModelingApi, NexusModel, QualityProfile } from '../modeling/types.js';
import type { NexusScene } from '../scene/types.js';
import type {
  AssetLibraryApi,
  AssetLibraryBuildOptions,
  AssetLibraryBuildResult,
  AssetLibraryEntry,
  AssetLibraryKind,
  AssetLibrarySearch,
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
}

const KINDS: readonly AssetLibraryKind[] = ['model', 'character', 'creature', 'environment'];
const QUALITY_PROFILES: readonly QualityProfile[] = ['standard', 'high', 'ultra', 'cinematic'];
const CHARACTER_BUILDS: readonly CharacterBuild[] = ['slim', 'athletic', 'heavy'];
const CHARACTER_PRESETS: readonly CharacterPreset[] = ['scout', 'sentinel'];
const CREATURE_PRESETS: readonly CreaturePreset[] = ['hollow-stalker', 'mire-crawler'];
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

function variantsForModel(variants: readonly string[]): string[] {
  return variants.slice();
}

/** Reusable metadata catalog backed by the live modeling, environment, and character systems. */
export class LibraryManager implements AssetLibraryApi {
  private readonly isEngineDisposed: () => boolean;
  private readonly modeling: LibraryModelingApi;
  private readonly environments: EnvironmentManagerApi;
  private readonly characters: CharacterManagerApi;
  private readonly entries: readonly AssetLibraryEntry[];
  private readonly byId: ReadonlyMap<string, AssetLibraryEntry>;
  private readonly categoryList: readonly string[];
  private readonly tagList: readonly string[];

  constructor(options: LibraryManagerOptions) {
    this.isEngineDisposed = options.isEngineDisposed;
    this.modeling = options.modeling;
    this.environments = options.environments;
    this.characters = options.characters;
    const entries: AssetLibraryEntry[] = [];
    for (const info of this.modeling.presets()) {
      entries.push({
        id: `model/${info.preset}`,
        name: info.name,
        kind: 'model',
        category: info.category,
        description: info.description,
        tags: [...info.tags, 'model', 'procedural'],
        variants: variantsForModel(info.variants),
        qualityProfiles: QUALITY_PROFILES,
        dependencies: info.materialSlots.map((slot) => `palette:${slot}`),
        version: '1.0.0',
      });
    }
    for (const info of this.environments.presets()) {
      entries.push({
        id: `environment/${info.preset}`,
        name: info.name,
        kind: 'environment',
        category: 'environment',
        description: info.description,
        tags: [...info.tags, 'environment', 'interior'],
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
      entries.push({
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
      entries.push({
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
    this.entries = entries;
    this.byId = new Map(entries.map((entry) => [entry.id, entry]));
    this.categoryList = [...new Set(entries.map((entry) => entry.category))].sort();
    this.tagList = [...new Set(entries.flatMap((entry) => entry.tags))].sort();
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
    return this.entries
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
      .sort((left, right) => kindOrder[left.kind] - kindOrder[right.kind] || left.name.localeCompare(right.name));
  }

  get(id: string): AssetLibraryEntry {
    const entry = this.lookup(id, 'library.id');
    return entry;
  }

  variants(id: string): readonly string[] {
    return this.lookup(id, 'library.id').variants;
  }

  categories(): readonly string[] {
    return this.categoryList;
  }

  tags(): readonly string[] {
    return this.tagList;
  }

  build(id: string, options: AssetLibraryBuildOptions): AssetLibraryBuildResult {
    if (this.isEngineDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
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
    if (variant !== undefined && entry.variants.length > 0 && !entry.variants.includes(variant)) {
      throw invalid('library.build.variant', `Entry "${entry.id}" does not support variant "${variant}".`, `Use one of: ${entry.variants.join(', ')}.`);
    }
    if (variant !== undefined && entry.variants.length === 0) {
      throw invalid('library.build.variant', `Entry "${entry.id}" has no named variants.`, 'Omit variant for this entry.');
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

  private lookup(id: string, path: string): AssetLibraryEntry {
    if (typeof id !== 'string' || id.length === 0) {
      throw invalid(path, `${path} must be a non-empty entry id.`, 'Use nx.library.list() to see ids.');
    }
    const entry = this.byId.get(id);
    if (entry === undefined) {
      throw invalid(path, `Unknown asset library entry "${id}".`, 'Use nx.library.list() to see available ids.');
    }
    return entry;
  }
}
