import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { diagnosticCatalog } from '../core/diagnostics.js';
import { GEOMETRY_TYPES } from '../scene/geometryConstants.js';
import { apiCapabilitySummary } from './api.js';
import type { ApiMetadata } from './api.js';
import { SCENE_CHANGE_REFERENCE } from './mcp-scene.js';
import type { McpResourceContent, McpResourceDefinition, McpServerContext } from './mcp-types.js';
import { loadOwnEngine, loadPackageFile, resolveProjectEngine } from './project.js';
import { SceneValidatorUnavailableError, createSceneTemplate, loadSceneValidation } from './scene.js';

type SceneSchemaReference = ReturnType<typeof import('../scene/serialization.js').sceneSchemaReference>;

/** Error raised when a requested resource URI is unknown or its file is missing. */
export class McpResourceNotFoundError extends Error {
  /** Requested resource URI. */
  readonly uri: string;

  constructor(uri: string, message = `Resource "${uri}" was not found.`) {
    super(message);
    this.name = 'McpResourceNotFoundError';
    this.uri = uri;
  }
}

/** Error raised when a known resource cannot be built or read right now. */
export class McpResourceUnavailableError extends Error {
  /** Requested resource URI. */
  readonly uri: string;

  constructor(uri: string, message: string) {
    super(message);
    this.name = 'McpResourceUnavailableError';
    this.uri = uri;
  }
}

interface DocResourceSpec {
  readonly uri: string;
  readonly file: string;
  readonly name: string;
  readonly title: string;
  readonly description: string;
}

const DOC_RESOURCES: readonly DocResourceSpec[] = [
  {
    uri: 'nexus3d://docs/api',
    file: 'docs/API.md',
    name: 'api-reference',
    title: 'Nexus3D API reference',
    description: 'Human-readable public API reference generated from the engine API documentation: engine setup, scenes, materials, textures, lighting, rendering, assets, performance, and physics.',
  },
  {
    uri: 'nexus3d://docs/guide',
    file: 'AI_USAGE.md',
    name: 'ai-usage-guide',
    title: 'Nexus3D AI usage guide',
    description: 'The project AI_USAGE.md guide: how to build Nexus3D scenes and apps with the public API, avoid common mistakes, and verify work.',
  },
  {
    uri: 'nexus3d://docs/shaders',
    file: 'docs/SHADERS.md',
    name: 'shader-documentation',
    title: 'Nexus3D shader documentation',
    description: 'Shader authoring guide: TSL NodeMaterial custom materials, supported Three.js material classes, compile reports, the compile cache, unsupported GLSL behavior, and warm-up.',
  },
  {
    uri: 'nexus3d://docs/errors',
    file: 'docs/ERRORS.md',
    name: 'error-code-reference',
    title: 'Nexus3D error code reference',
    description: 'Structured engine error catalog: every Nexus3D error and warning code with id, subsystem, causes, and solutions.',
  },
  {
    uri: 'nexus3d://docs/mcp',
    file: 'docs/MCP.md',
    name: 'mcp-server-guide',
    title: 'Nexus3D MCP server guide',
    description: 'Guide to the nexus3d mcp stdio server: client configuration, protocol methods, tool reference, resource reference, safe scene modification, and limits.',
  },
  {
    uri: 'nexus3d://docs/cli',
    file: 'docs/CLI.md',
    name: 'cli-reference',
    title: 'Nexus3D CLI reference',
    description: 'Reference for the nexus3d command-line tool: commands, options, exit codes, JSON envelopes, scene validation, benchmarks, QA, and diagnostics.',
  },
  {
    uri: 'nexus3d://docs/qa',
    file: 'docs/QA.md',
    name: 'qa-reference',
    title: 'Nexus3D QA reference',
    description: 'Guide to the Nexus3D QA toolchain: suites, tests, visual references, reports, and diagnostic codes.',
  },
  {
    uri: 'nexus3d://docs/limitations',
    file: 'docs/LIMITATIONS.md',
    name: 'limitations',
    title: 'Nexus3D limitations',
    description: 'Documented limits and unsupported cases across the engine, assets, rendering, and developer tooling.',
  },
  {
    uri: 'nexus3d://docs/performance',
    file: 'docs/PERFORMANCE.md',
    name: 'performance-guide',
    title: 'Nexus3D performance guide',
    description: 'Performance guide: measurement, bottleneck analysis, adaptive quality, dynamic resolution, object pools, and GPU timing.',
  },
  {
    uri: 'nexus3d://docs/recipes',
    file: 'docs/RECIPES.md',
    name: 'recipes',
    title: 'Nexus3D recipes',
    description: 'Task recipes with complete code examples for common Nexus3D scenes and effects.',
  },
  {
    uri: 'nexus3d://docs/game-integration',
    file: 'docs/GAME_INTEGRATION.md',
    name: 'game-integration',
    title: 'Nexus3D game integration guide',
    description: 'Guide to integrating Nexus3D into a game shell: lifecycle, input, fixed-step updates, UI overlays, and packaging.',
  },
];

const DOC_FILES: ReadonlyMap<string, DocResourceSpec> = new Map(DOC_RESOURCES.map((entry) => [entry.uri, entry]));

function docResource(uri: string): McpResourceDefinition {
  const spec = DOC_FILES.get(uri);
  if (spec === undefined) throw new Error(`MCP resource definition is missing for ${uri}.`);
  return { uri: spec.uri, name: spec.name, title: spec.title, description: spec.description, mimeType: 'text/markdown' };
}

const MATERIALS_RESOURCE: McpResourceDefinition = {
  uri: 'nexus3d://catalog/materials',
  name: 'material-library',
  title: 'Nexus3D material library catalog',
  description: 'Built-in material library catalog from the engine constants: material types, presets with descriptions and tags, custom material types, lighting presets, environment presets, procedural textures, quality presets, and limits.',
  mimeType: 'application/json',
};

const SCENE_SCHEMA_RESOURCE: McpResourceDefinition = {
  uri: 'nexus3d://docs/scene-schema',
  name: 'scene-schema',
  title: 'Nexus3D scene document schema',
  description: 'Machine-readable scene document reference: required keys, light type fields, material texture slots, validation issue codes, geometry types, defaults, full minimal and lit templates, scene change operations, and related public API types.',
  mimeType: 'application/json',
};

/** Resources advertised by `resources/list`, in display order. */
export const MCP_RESOURCES: readonly McpResourceDefinition[] = [
  docResource('nexus3d://docs/api'),
  docResource('nexus3d://docs/guide'),
  MATERIALS_RESOURCE,
  docResource('nexus3d://docs/shaders'),
  SCENE_SCHEMA_RESOURCE,
  docResource('nexus3d://docs/errors'),
  docResource('nexus3d://docs/mcp'),
  docResource('nexus3d://docs/cli'),
  docResource('nexus3d://docs/qa'),
  docResource('nexus3d://docs/limitations'),
  docResource('nexus3d://docs/performance'),
  docResource('nexus3d://docs/recipes'),
  docResource('nexus3d://docs/game-integration'),
];

function engineRootFor(ctx: McpServerContext): string {
  const packageLoaded = loadPackageFile(ctx.projectRoot);
  const resolution = resolveProjectEngine(ctx.projectRoot, packageLoaded.packageJson);
  return resolution.engine?.root ?? ctx.ownRoot;
}

function readEngineTextFile(engineRoot: string, file: string, uri: string): string {
  const absolute = resolve(engineRoot, file);
  const rel = relative(engineRoot, absolute);
  if (rel.length === 0 || rel.startsWith('..') || isAbsolute(rel)) {
    throw new McpResourceNotFoundError(uri, `Resource "${uri}" has an invalid file location.`);
  }
  let isFile = false;
  try {
    isFile = existsSync(absolute) && statSync(absolute).isFile();
  } catch {
    isFile = false;
  }
  if (!isFile) {
    throw new McpResourceNotFoundError(uri, `Resource "${uri}" is not available: ${file} is missing from the Nexus3D install.`);
  }
  try {
    return readFileSync(absolute, 'utf8');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new McpResourceUnavailableError(uri, `Resource "${uri}" could not be read: ${message}`);
  }
}

function resolveMetadata(ctx: McpServerContext, uri: string): ApiMetadata {
  const packageLoaded = loadPackageFile(ctx.projectRoot);
  const resolution = resolveProjectEngine(ctx.projectRoot, packageLoaded.packageJson);
  const engine = resolution.engine ?? loadOwnEngine(ctx.ownRoot);
  if (engine.metadata === null) {
    throw new McpResourceUnavailableError(
      uri,
      'Nexus3D API metadata is not available for the resolved engine. Run "nexus3d doctor" to check the install.',
    );
  }
  return engine.metadata;
}

function buildMaterialsCatalog(metadata: ApiMetadata): Record<string, unknown> {
  const summary = apiCapabilitySummary(metadata);
  return {
    source: {
      package: metadata.package.name,
      version: metadata.package.version,
      metadataSchemaVersion: metadata.schemaVersion,
    },
    ...summary,
    limits: [
      'This catalog is static and built from the same constants as the runtime API. Live material handles, compile results, and registry snapshots need a browser engine.',
      'Scene documents reference built-in materials by id and list built-in material options in resources.materials. Custom TSL materials are created at runtime with nx.materials.createCustom() and are not serializable in scene documents (issue code custom-material-external).',
    ],
  };
}

async function buildSceneSchema(ctx: McpServerContext, uri: string): Promise<Record<string, unknown>> {
  const metadata = resolveMetadata(ctx, uri);
  let schema: SceneSchemaReference;
  try {
    const module = await loadSceneValidation();
    schema = module.sceneSchemaReference();
  } catch (error) {
    if (error instanceof SceneValidatorUnavailableError) {
      throw new McpResourceUnavailableError(uri, error.message);
    }
    throw error;
  }
  const typePattern = /(Scene|Camera|Light|Geometry|Material|Texture|Environment|Pipeline|Lod|Particle|Instance|Asset|Quality|ToneMapping|Rendering)/u;
  const apiTypes = metadata.exports
    .filter((entry) => (entry.kind === 'interface' || entry.kind === 'type') && typePattern.test(entry.name))
    .map((entry) => ({ name: entry.name, entryPoint: entry.entryPoint, summary: entry.summary }));
  const minimal = createSceneTemplate('minimal', 'Nexus3D Scene');
  const lit = createSceneTemplate('lit', 'Nexus3D Scene');
  return {
    schemaVersion: 1,
    description:
      'Scene document schema reference for Nexus3D scene documents (schemaVersion 1). Validate documents with nexus3d_validate_scene before loading or writing them.',
    requiredKeys: [...schema.requiredKeys],
    materialTextureSlots: [...schema.materialTextureSlots],
    lightTypeFields: {
      ambient: [...schema.lightTypeFields.ambient],
      hemisphere: [...schema.lightTypeFields.hemisphere],
      directional: [...schema.lightTypeFields.directional],
      point: [...schema.lightTypeFields.point],
      spot: [...schema.lightTypeFields.spot],
    },
    issueCodes: [...schema.issueCodes],
    geometryTypes: [...GEOMETRY_TYPES],
    defaults: {
      object: {
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        castShadow: true,
        receiveShadow: true,
        visible: true,
      },
      light: { intensity: 1 },
    },
    templates: { minimal, lit },
    changeOperations: SCENE_CHANGE_REFERENCE,
    apiTypes,
    apiTypesNote:
      'Public type and interface exports related to scenes, cameras, lights, geometry, materials, textures, environments, pipelines, and assets. Use nexus3d_get_api for full declarations.',
    diagnosticCatalogSummary: {
      total: diagnosticCatalog().length,
      note: 'Use nexus3d_get_diagnostics with scope "catalog" for all engine diagnostic codes with causes and solutions.',
    },
    notes: [
      'resources.materials entries use built-in material options; custom TSL materials are created at runtime with nx.materials.createCustom() and cannot be stored in scene documents.',
      'Changes applied with nexus3d_apply_scene_changes are validated twice: the source must be valid, and the modified document must pass the engine validator before it is returned or written.',
      'File paths in MCP tools are project-relative and must stay inside the project root.',
    ],
  };
}

/** Reads one MCP resource by URI. */
export async function readMcpResource(uri: string, ctx: McpServerContext): Promise<McpResourceContent> {
  const definition = MCP_RESOURCES.find((entry) => entry.uri === uri);
  if (definition === undefined) throw new McpResourceNotFoundError(uri);
  if (uri === 'nexus3d://catalog/materials') {
    const metadata = resolveMetadata(ctx, uri);
    return { uri, mimeType: 'application/json', text: `${JSON.stringify(buildMaterialsCatalog(metadata), null, 2)}\n` };
  }
  if (uri === 'nexus3d://docs/scene-schema') {
    return { uri, mimeType: 'application/json', text: `${JSON.stringify(await buildSceneSchema(ctx, uri), null, 2)}\n` };
  }
  const doc = DOC_FILES.get(uri);
  if (doc === undefined) throw new McpResourceNotFoundError(uri);
  const text = readEngineTextFile(engineRootFor(ctx), doc.file, uri);
  return { uri, mimeType: definition.mimeType, text };
}
