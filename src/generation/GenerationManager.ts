import { NexusError, isNexusError, toNexusError } from '../core/errors.js';
import {
  assertRecord,
  invalid,
  readEnum,
  readNumber,
  readOptionalEnum,
  readOptionalString,
  readVec3,
} from '../core/readers.js';
import type { Vec3 } from '../core/types.js';
import type { AssetManagerApi, NexusAsset } from '../assets/types.js';
import type { AssetLibraryApi, AssetLibraryEntry } from '../library/types.js';
import type { NexusScene } from '../scene/types.js';
import type { AssetCategory, QualityValidatorApi } from '../quality/types.js';
import type {
  GeneratedAsset,
  GenerationAdapter,
  GenerationAdapterCapabilities,
  GenerationAdapterInfo,
  GenerationImportOptions,
  GenerationImportResult,
  GenerationManagerApi,
  GenerationRequest,
  GenerationTaskKind,
} from './types.js';

/** @internal Dependencies for the generation manager. */
export interface GenerationManagerOptions {
  readonly isEngineDisposed: () => boolean;
  readonly assets: AssetManagerApi;
  readonly library: AssetLibraryApi;
  readonly quality: QualityValidatorApi;
}

const TASK_KINDS: readonly GenerationTaskKind[] = [
  'text-to-3d',
  'image-to-3d',
  'character-generation',
  'rigging',
  'animation-generation',
  'motion-capture',
  'procedural-asset',
];

function validateAdapter(adapter: unknown, path: string): GenerationAdapter {
  const record = assertRecord(adapter, path);
  if (typeof record.id !== 'string' || record.id.length === 0) {
    throw invalid(`${path}.id`, `${path}.id must be a non-empty string.`, 'Give each adapter a unique id.');
  }
  if (typeof record.name !== 'string' || record.name.length === 0) {
    throw invalid(`${path}.name`, `${path}.name must be a non-empty string.`, 'Provide an adapter display name.');
  }
  if (typeof record.description !== 'string') {
    throw invalid(`${path}.description`, `${path}.description must be a string.`, 'Describe what the adapter can do.');
  }
  if (typeof record.capabilities !== 'function') {
    throw invalid(`${path}.capabilities`, 'Adapter.capabilities must be a function.', 'Implement capabilities() on the adapter.');
  }
  if (typeof record.generate !== 'function') {
    throw invalid(`${path}.generate`, 'Adapter.generate must be a function.', 'Implement generate(request) on the adapter.');
  }
  return adapter as GenerationAdapter;
}

function validateCapabilities(value: unknown, path: string): GenerationAdapterCapabilities {
  const record = assertRecord(value, path);
  if (!Array.isArray(record.kinds) || record.kinds.length === 0) {
    throw invalid(`${path}.kinds`, `${path}.kinds must list at least one task kind.`, `Use one of: ${TASK_KINDS.join(', ')}.`);
  }
  const kinds = record.kinds.map((kind, index) => {
    if (typeof kind !== 'string' || !TASK_KINDS.includes(kind as GenerationTaskKind)) {
      throw invalid(`${path}.kinds[${index}]`, `${path}.kinds[${index}] must be one of: ${TASK_KINDS.join(', ')}.`, 'Use supported task kinds.');
    }
    return kind as GenerationTaskKind;
  });
  return {
    kinds,
    available: record.available === true,
    ...(typeof record.reason === 'string' ? { reason: record.reason } : {}),
    ...(record.requiresCredentials === true ? { requiresCredentials: true } : {}),
  };
}

/** Creates the built-in deterministic procedural adapter backed by the asset library. */
export function createLocalAdapter(library: AssetLibraryApi): GenerationAdapter {
  return {
    id: 'local-library',
    name: 'Local procedural asset library',
    description: 'Selects and configures built-in Nexus procedural models, environments, characters, and creatures from prompt keywords. It uses deterministic library matching, not machine learning.',
    capabilities(): GenerationAdapterCapabilities {
      return {
        kinds: ['procedural-asset'],
        available: true,
        requiresCredentials: false,
      };
    },
    async generate(request: GenerationRequest): Promise<GeneratedAsset> {
      let selected: AssetLibraryEntry | undefined;
      let matchedBy = 'keywords';
      if (request.libraryEntryId !== undefined) {
        selected = library.get(request.libraryEntryId);
        matchedBy = 'libraryEntryId';
      } else {
        const tokens = request.prompt
          .toLowerCase()
          .split(/[^a-z0-9-]+/)
          .filter((token) => token.length >= 3);
        let bestScore = 0;
        for (const entry of library.list()) {
          const strong = new Set(
            [entry.id, entry.name, entry.category, ...entry.tags]
              .join(' ')
              .toLowerCase()
              .split(/[^a-z0-9-]+/)
              .filter((word) => word.length > 0),
          );
          const description = entry.description.toLowerCase();
          let score = 0;
          for (const token of tokens) {
            if (strong.has(token)) score += 3;
            else if (description.includes(token)) score += 1;
          }
          if (score > bestScore) {
            bestScore = score;
            selected = entry;
          }
        }
        if (selected === undefined) {
          matchedBy = 'default';
          selected = library.get('model/crate');
        }
      }
      if (selected === undefined) {
        throw new NexusError('INVALID_OPTION', 'The local adapter could not select a library entry.', {
          path: 'generation.request.libraryEntryId',
          hint: 'Use nx.library.list() to see available ids.',
        });
      }
      let variant = request.variant;
      if (variant !== undefined && selected.variants.length > 0 && !selected.variants.includes(variant)) {
        throw invalid(
          'generation.request.variant',
          `Entry "${selected.id}" does not support variant "${variant}".`,
          `Use one of: ${selected.variants.join(', ')}.`,
        );
      }
      if (variant !== undefined && selected.variants.length === 0) {
        variant = undefined;
      }
      const kind: GeneratedAsset['kind'] =
        selected.kind === 'environment'
          ? 'environment'
          : selected.kind === 'character'
            ? 'character'
            : selected.kind === 'creature'
              ? 'creature'
              : 'model';
      return {
        id: `local:${selected.id}${variant !== undefined ? `:${variant}` : ''}`,
        name: selected.name,
        kind,
        format: 'nexus-library',
        source: {
          libraryEntryId: selected.id,
          ...(variant !== undefined ? { variant } : {}),
        },
        metadata: {
          generator: 'local-library',
          method: 'deterministic-library-matching',
          matchedBy,
          note: 'Built-in procedural asset selection. No machine-learning model generation is performed.',
          entryKind: selected.kind,
          ...(request.prompt.length > 0 ? { prompt: request.prompt.slice(0, 200) } : {}),
        },
      };
    },
  };
}

function validateRequest(request: unknown): GenerationRequest {
  const record = assertRecord(request, 'generation.request');
  const kind = readOptionalEnum<GenerationTaskKind>(record.kind, 'generation.request.kind', TASK_KINDS);
  if (kind === undefined) {
    throw invalid('generation.request.kind', `generation.request.kind must be one of: ${TASK_KINDS.join(', ')}.`, 'Set the task kind.');
  }
  let prompt = '';
  if (record.prompt !== undefined) {
    if (typeof record.prompt !== 'string') {
      throw invalid('generation.request.prompt', 'generation.request.prompt must be a string.', 'Pass a text instruction.');
    }
    if (record.prompt.length > 4000) {
      throw invalid('generation.request.prompt', 'generation.request.prompt must be 4000 characters or fewer.', 'Shorten the prompt.');
    }
    prompt = record.prompt;
  }
  const imageUrl = readOptionalString(record.imageUrl, 'generation.request.imageUrl');
  const libraryEntryId = readOptionalString(record.libraryEntryId, 'generation.request.libraryEntryId');
  const variant = readOptionalString(record.variant, 'generation.request.variant');
  if (prompt.length === 0 && imageUrl === undefined && libraryEntryId === undefined) {
    throw invalid('generation.request.prompt', 'A generation request needs a prompt, imageUrl, or libraryEntryId.', 'Add a prompt.');
  }
  let parameters: Record<string, string | number | boolean> | undefined;
  if (record.parameters !== undefined) {
    const raw = assertRecord(record.parameters, 'generation.request.parameters');
    parameters = {};
    for (const [key, value] of Object.entries(raw)) {
      if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
        throw invalid(
          `generation.request.parameters.${key}`,
          `generation.request.parameters.${key} must be a string, number, or boolean.`,
          'Use plain scalar parameters and keep credentials out of requests.',
        );
      }
      parameters[key] = value;
    }
  }
  return {
    kind,
    prompt,
    ...(imageUrl !== undefined ? { imageUrl } : {}),
    ...(libraryEntryId !== undefined ? { libraryEntryId } : {}),
    ...(variant !== undefined ? { variant } : {}),
    ...(parameters !== undefined ? { parameters } : {}),
  };
}

function validateDescriptor(value: unknown, path: string): GeneratedAsset {
  const record = assertRecord(value, path);
  if (typeof record.id !== 'string' || record.id.length === 0) {
    throw invalid(`${path}.id`, `${path}.id must be a non-empty string.`, 'Return a stable id from the adapter.');
  }
  if (typeof record.name !== 'string' || record.name.length === 0) {
    throw invalid(`${path}.name`, `${path}.name must be a non-empty string.`, 'Return a display name from the adapter.');
  }
  if (typeof record.kind !== 'string' || !['model', 'character', 'creature', 'environment', 'animation', 'other'].includes(record.kind)) {
    throw invalid(`${path}.kind`, `${path}.kind must be model, character, creature, environment, animation, or other.`, 'Set the semantic asset kind.');
  }
  if (typeof record.format !== 'string' || !['glb', 'gltf', 'nexus-library'].includes(record.format)) {
    throw invalid(`${path}.format`, `${path}.format must be glb, gltf, or nexus-library.`, 'Use a supported asset container.');
  }
  const source = assertRecord(record.source, `${path}.source`);
  const url = readOptionalString(source.url, `${path}.source.url`);
  const libraryEntryId = readOptionalString(source.libraryEntryId, `${path}.source.libraryEntryId`);
  const variant = readOptionalString(source.variant, `${path}.source.variant`);
  const data = source.data;
  if (data !== undefined && !(data instanceof ArrayBuffer)) {
    throw invalid(`${path}.source.data`, `${path}.source.data must be an ArrayBuffer.`, 'Pass raw glTF or GLB bytes in an ArrayBuffer.');
  }
  if (record.format === 'nexus-library' && libraryEntryId === undefined) {
    throw invalid(`${path}.source.libraryEntryId`, 'Library assets need source.libraryEntryId.', 'Return a library entry id.');
  }
  if (record.format !== 'nexus-library' && url === undefined && data === undefined) {
    throw invalid(`${path}.source`, 'glTF or GLB assets need source.url or source.data.', 'Return a URL or an ArrayBuffer.');
  }
  const metadata: Record<string, string | number | boolean> = {};
  if (record.metadata !== undefined) {
    const raw = assertRecord(record.metadata, `${path}.metadata`);
    for (const [key, entry] of Object.entries(raw)) {
      if (typeof entry !== 'string' && typeof entry !== 'number' && typeof entry !== 'boolean') {
        throw invalid(`${path}.metadata.${key}`, `${path}.metadata.${key} must be a scalar.`, 'Use string, number, or boolean metadata.');
      }
      metadata[key] = entry;
    }
  }
  return {
    id: record.id,
    name: record.name,
    kind: record.kind as GeneratedAsset['kind'],
    format: record.format as GeneratedAsset['format'],
    source: {
      ...(url !== undefined ? { url } : {}),
      ...(data !== undefined ? { data: data as ArrayBuffer } : {}),
      ...(libraryEntryId !== undefined ? { libraryEntryId } : {}),
      ...(variant !== undefined ? { variant } : {}),
    },
    metadata,
  };
}

function categoryForKind(kind: GeneratedAsset['kind']): AssetCategory {
  switch (kind) {
    case 'character':
      return 'character';
    case 'creature':
      return 'creature';
    case 'environment':
      return 'environment';
    default:
      return 'generic';
  }
}

/** Registry and importer for optional asset generation adapters. */
export class GenerationManager implements GenerationManagerApi {
  private readonly isEngineDisposed: () => boolean;
  private readonly assets: AssetManagerApi;
  private readonly library: AssetLibraryApi;
  private readonly quality: QualityValidatorApi;
  private readonly registry = new Map<string, GenerationAdapter>();

  constructor(options: GenerationManagerOptions) {
    this.isEngineDisposed = options.isEngineDisposed;
    this.assets = options.assets;
    this.library = options.library;
    this.quality = options.quality;
    this.registry.set('local-library', createLocalAdapter(this.library));
  }

  register(adapter: GenerationAdapter): void {
    this.assertAlive();
    const valid = validateAdapter(adapter, 'generation.adapter');
    if (this.registry.has(valid.id)) {
      throw invalid('generation.adapter.id', `An adapter with id "${valid.id}" is already registered.`, 'Unregister it first or use another id.');
    }
    // Check capabilities eagerly so broken adapters fail at registration.
    validateCapabilities(valid.capabilities(), 'generation.adapter.capabilities');
    this.registry.set(valid.id, valid);
  }

  unregister(id: string): void {
    this.assertAlive();
    if (typeof id !== 'string' || id.length === 0) {
      throw invalid('generation.adapter.id', 'generation.adapter.id must be a non-empty string.', 'Pass a registered adapter id.');
    }
    if (!this.registry.delete(id)) {
      throw invalid('generation.adapter.id', `No generation adapter with id "${id}" is registered.`, 'Use nx.generation.adapters() to see ids.');
    }
  }

  adapters(): readonly GenerationAdapterInfo[] {
    const result: GenerationAdapterInfo[] = [];
    for (const adapter of this.registry.values()) {
      let capabilities: GenerationAdapterCapabilities;
      try {
        capabilities = validateCapabilities(adapter.capabilities(), `generation.adapter.${adapter.id}.capabilities`);
      } catch {
        capabilities = {
          kinds: [],
          available: false,
          reason: 'Adapter capabilities could not be read.',
        };
      }
      result.push({
        id: adapter.id,
        name: adapter.name,
        description: adapter.description,
        kinds: capabilities.kinds,
        available: capabilities.available,
        ...(capabilities.reason !== undefined ? { reason: capabilities.reason } : {}),
        requiresCredentials: capabilities.requiresCredentials === true,
      });
    }
    return result;
  }

  async generate(adapterId: string, request: GenerationRequest): Promise<GeneratedAsset> {
    this.assertAlive();
    if (typeof adapterId !== 'string' || adapterId.length === 0) {
      throw invalid('generation.adapterId', 'generation.adapterId must be a non-empty string.', 'Use nx.generation.adapters() to see ids.');
    }
    const adapter = this.registry.get(adapterId);
    if (adapter === undefined) {
      throw invalid('generation.adapterId', `No generation adapter with id "${adapterId}" is registered.`, 'Register an adapter or use "local-library".');
    }
    const validated = validateRequest(request);
    const capabilities = validateCapabilities(adapter.capabilities(), `generation.adapter.${adapter.id}.capabilities`);
    if (!capabilities.available) {
      throw new NexusError('INVALID_OPTION', `Generation adapter "${adapter.id}" is not available${capabilities.reason !== undefined ? `: ${capabilities.reason}` : '.'}`, {
        path: 'generation.adapterId',
        hint: 'Configure the external service, or use the built-in local-library adapter.',
      });
    }
    if (!capabilities.kinds.includes(validated.kind)) {
      throw new NexusError('INVALID_OPTION', `Generation adapter "${adapter.id}" does not support task kind "${validated.kind}".`, {
        path: 'generation.request.kind',
        hint: `Supported kinds: ${capabilities.kinds.join(', ')}.`,
      });
    }
    let generated: unknown;
    try {
      generated = await adapter.generate(validated);
    } catch (error) {
      throw toNexusError(error, 'ASSET_LOAD_FAILED', `Generation adapter "${adapter.id}" failed.`, {
        hint: 'Check the adapter configuration and service response.',
      });
    }
    return validateDescriptor(generated, 'generation.asset');
  }

  async importAsset(asset: GeneratedAsset, options: GenerationImportOptions): Promise<GenerationImportResult> {
    this.assertAlive();
    const descriptor = validateDescriptor(asset, 'generation.asset');
    const record = assertRecord(options, 'generation.import');
    if (record.scene === null || typeof record.scene !== 'object') {
      throw invalid('generation.import.scene', 'generation.import.scene must be a scene handle from nx.scenes.create().', 'Pass a scene.');
    }
    const scene = record.scene as NexusScene;
    const name = readOptionalString(record.name, 'generation.import.name') ?? descriptor.name;
    const position = readVec3(record.position, 'generation.import.position', [0, 0, 0]);
    const rotation = readVec3(record.rotation, 'generation.import.rotation', [0, 0, 0]);
    let scale: Vec3 | number = 1;
    if (record.scale !== undefined) {
      if (typeof record.scale === 'number') {
        scale = readNumber(record.scale, 'generation.import.scale', { min: 0.0001 });
      } else {
        const raw = readVec3(record.scale, 'generation.import.scale');
        scale = [
          readNumber(raw[0], 'generation.import.scale.x', { min: 0.0001 }),
          readNumber(raw[1], 'generation.import.scale.y', { min: 0.0001 }),
          readNumber(raw[2], 'generation.import.scale.z', { min: 0.0001 }),
        ];
      }
    }
    const category = record.category === undefined
      ? categoryForKind(descriptor.kind)
      : readEnum<AssetCategory>(record.category, 'generation.import.category', this.quality.categories(), categoryForKind(descriptor.kind));
    let imported: GenerationImportResult['imported'];
    let temporaryUrl: string | null = null;
    let assetHandle: NexusAsset | null = null;
    try {
      if (descriptor.format === 'nexus-library') {
        const result = this.library.build(descriptor.source.libraryEntryId as string, {
          scene,
          name,
          position,
          rotation,
          ...(descriptor.source.variant !== undefined ? { variant: descriptor.source.variant } : {}),
        });
        imported = result.asset;
      } else {
        if (descriptor.kind === 'animation') {
          throw new NexusError('ASSET_UNSUPPORTED', 'Standalone animation descriptors are not directly importable.', {
            path: 'generation.asset.kind',
            hint: 'Return a rigged glTF or GLB character or model that contains the animation clips.',
          });
        }
        let url = descriptor.source.url;
        if (descriptor.source.data !== undefined) {
          if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function' || typeof Blob === 'undefined') {
            throw new NexusError('ASSET_UNSUPPORTED', 'This environment cannot create a temporary URL for in-memory asset bytes.', {
              path: 'generation.asset.source.data',
              hint: 'Use source.url instead of source.data.',
            });
          }
          const blob = new Blob([descriptor.source.data], {
            type: descriptor.format === 'glb' ? 'model/gltf-binary' : 'model/gltf+json',
          });
          temporaryUrl = URL.createObjectURL(blob);
          url = temporaryUrl;
        }
        if (url === undefined) {
          throw invalid('generation.asset.source', 'The generated asset has no URL or data to import.', 'Return source.url or source.data.');
        }
        const loaded = await this.assets.load(url);
        assetHandle = loaded;
        const instance = loaded.instantiate({
          scene,
          name,
          position,
          rotation,
          scale,
        });
        // Release the load handle; the live instance holds its own template reference.
        loaded.dispose();
        assetHandle = null;
        imported = instance;
      }
    } catch (error) {
      if (assetHandle !== null) {
        try {
          assetHandle.dispose();
        } catch {
          // The original failure is more useful.
        }
      }
      if (isNexusError(error)) throw error;
      throw toNexusError(error, 'ASSET_LOAD_FAILED', `Generated asset "${descriptor.name}" could not be imported.`, {
        hint: 'Check that the asset URL or bytes are valid glTF or GLB and that library ids exist.',
      });
    } finally {
      if (temporaryUrl !== null) {
        try {
          URL.revokeObjectURL(temporaryUrl);
        } catch {
          // Revocation failure after a completed load is not actionable.
        }
      }
    }
    const validation = this.quality.validate({ scene, category });
    return {
      asset: descriptor,
      imported,
      validation,
    };
  }

  /** @internal Disposes the registry; adapters are user-owned and receive no dispose call. */
  disposeAll(): void {
    this.registry.clear();
  }

  private assertAlive(): void {
    if (this.isEngineDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
  }
}
