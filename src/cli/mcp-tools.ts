import { existsSync } from 'node:fs';
import { SUPPORTED_GLTF_EXTENSIONS } from '../assets/gltfInspect.js';
import { ASSET_FORMATS } from '../assets/types.js';
import { diagnosticCatalog } from '../core/diagnostics.js';
import { SUPPORTED_CUSTOM_MATERIAL_TYPES } from '../materials/constants.js';
import type { SceneDocument } from '../scene/document.js';
import { GEOMETRY_TYPES } from '../scene/geometryConstants.js';
import { apiCapabilitySummary } from './api.js';
import type { ApiCapabilitySummary, ApiMetadata } from './api.js';
import { validateProjectAssets } from './assets.js';
import { runBenchmark } from './benchmark.js';
import { BENCHMARK_BACKENDS, BENCHMARK_DEFAULTS, BENCHMARK_LIMITS, BENCHMARK_SCENARIOS } from './benchmark-types.js';
import type { BenchmarkBackend } from './benchmark-types.js';
import { runDoctor, runInspectApi, runValidateProject } from './commands.js';
import type { CommandContext, CommandOutcome } from './commands.js';
import { loadProjectConfig } from './config.js';
import { CliUsageError, hasDiagnosticErrors, summarizeDiagnostics } from './diagnostics.js';
import type { CliDiagnostic } from './diagnostics.js';
import {
  applySceneDocumentChanges,
  readProjectTextFile,
  resolveProjectFilePath,
  resolveSceneWritePath,
  validateSceneValue,
  writeProjectTextFile,
} from './mcp-scene.js';
import type { ProjectFilePath } from './mcp-scene.js';
import { McpToolError } from './mcp-types.js';
import type { McpServerContext, McpToolDefinition } from './mcp-types.js';
import { loadOwnEngine, loadPackageFile, resolveProjectEngine } from './project.js';
import type { EngineInfo } from './project.js';
import { SCENE_TEMPLATES, createSceneTemplate, inspectSceneDocument, serializeSceneDocument } from './scene.js';
import type { SceneTemplateName } from './scene.js';

/** Shader authoring rules derived from the engine shader capability model. */
export const SHADER_RULES = {
  authoring:
    'Write custom materials as TSL NodeMaterial instances (for example MeshStandardNodeMaterial from "three/webgpu") or use one of the supported Three.js material classes. GLSL ShaderMaterial is not supported.',
  nodeMaterials:
    'TSL NodeMaterial instances compile and render on both WebGPU and WebGL2 through nx.materials.createCustom().',
  supportedCustomMaterialTypes: [...SUPPORTED_CUSTOM_MATERIAL_TYPES],
  glsl:
    'A raw GLSL ShaderMaterial compiles with status "unsupported" and a precise limit instead of failing; compiling it records the MATERIAL_UNSUPPORTED warning (NEXUS3D-W002).',
  compile:
    'nx.materials.compile(target?) compiles one handle, an array of handles, or every live material on the current backend and returns MaterialCompileReport { backend, results, compiled, unsupported }.',
  cache:
    'Compile results are cached per backend and material id and report cached=true on a hit. Setting needsUpdate=true on a custom material invalidates its cache entry. Failed compiles reject with MATERIAL_COMPILE_FAILED (NEXUS3D-1015) and are not cached.',
  warmUp:
    'nx.performance.warmUp({ frames?, materials?, pipeline?, scene? }) compiles live materials and renders warm-up frames. Call it before the first visible frame to avoid shader compile hitches.',
  budgets:
    'Keep the number of distinct custom materials and enabled post-processing effects small; shader compile work grows with every unique material and effect combination.',
} as const;

const TOOL_NAMES = [
  'nexus3d_get_api',
  'nexus3d_get_capabilities',
  'nexus3d_inspect_scene',
  'nexus3d_validate_scene',
  'nexus3d_get_diagnostics',
  'nexus3d_get_performance',
  'nexus3d_get_asset_registry',
  'nexus3d_generate_scene_template',
  'nexus3d_apply_scene_changes',
] as const;

const SCENE_SOURCE_PROPERTIES = {
  file: {
    type: 'string',
    description: 'Project-relative path to a scene JSON file, for example "scenes/main.json". Must stay inside the project root.',
  },
  document: {
    type: 'object',
    description: 'Inline scene document JSON value. Pass this or file, not both.',
  },
} as const;

const SCENE_SOURCE_ONE_OF = [{ required: ['file'] }, { required: ['document'] }] as const;

/** Tool definitions advertised by `tools/list`, in display order. */
export const MCP_TOOL_DEFINITIONS: readonly McpToolDefinition[] = [
  {
    name: 'nexus3d_get_api',
    title: 'Get Nexus3D API reference',
    description:
      'Returns public Nexus3D API exports from nexus3d-api.json with summaries, members, and signatures, plus compatibility, entry points, and static capability catalogs. Use it to check exact export names, option types, and defaults before writing code. Optional filters: entry point, export kind, and text search.',
    inputSchema: {
      type: 'object',
      properties: {
        entry: { type: 'string', description: 'Entry point filter, for example "nexus3d" or "nexus3d/physics".' },
        kind: { type: 'string', enum: ['class', 'interface', 'type', 'function', 'const', 'enum'], description: 'Export kind filter.' },
        search: { type: 'string', description: 'Case-insensitive text filter matched against export names and summaries.' },
      },
      additionalProperties: false,
    },
    annotations: { title: 'Get Nexus3D API reference', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'nexus3d_get_capabilities',
    title: 'Get Nexus3D capabilities',
    description:
      'Returns static engine capabilities from the same catalogs as the runtime API: rendering backends, entry points, material types and presets, custom material types, lighting presets, environment presets, procedural textures, quality presets, shader rules, and known restrictions. Runtime values such as the active backend, device limits, and effect fallback state need a browser engine; the result says so explicitly.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'Get Nexus3D capabilities', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'nexus3d_inspect_scene',
    title: 'Inspect a scene document',
    description:
      'Validates a scene document with the engine scene validator and returns a read-only inspection view: counts, cameras, lights, objects, LOD groups, particles, instances, resources, and dependency edges. Pass exactly one of file (project-relative path) or document (inline JSON). An invalid scene returns valid: false with the validation report instead of a tool error.',
    inputSchema: {
      type: 'object',
      properties: { ...SCENE_SOURCE_PROPERTIES },
      oneOf: SCENE_SOURCE_ONE_OF,
      additionalProperties: false,
    },
    annotations: { title: 'Inspect a scene document', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'nexus3d_validate_scene',
    title: 'Validate a scene document',
    description:
      'Validates a scene document with the engine scene validator and returns valid, errors, warnings, and every issue with its engine issue code, path, message, and hint. Pass exactly one of file (project-relative path) or document (inline JSON). Invalid scenes return valid: false with the report instead of a tool error.',
    inputSchema: {
      type: 'object',
      properties: { ...SCENE_SOURCE_PROPERTIES },
      oneOf: SCENE_SOURCE_ONE_OF,
      additionalProperties: false,
    },
    annotations: { title: 'Validate a scene document', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'nexus3d_get_diagnostics',
    title: 'Get diagnostics and error codes',
    description:
      'Returns structured diagnostics. scope "catalog" (default) lists every built-in engine diagnostic code with id, category, severity, subsystem, explanation, causes, and solutions; filter with code or search. scope "project" runs the project doctor and project validation checks. scope "scene" validates one scene document and lists its issues; it needs file or document.',
    inputSchema: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['catalog', 'project', 'scene'], description: 'Diagnostic scope. Default: "catalog".' },
        code: { type: 'string', description: 'Filter by diagnostic code or id, for example "NEXUS3D-1001" or "CLI_SCENE_NOT_FOUND".' },
        search: { type: 'string', description: 'Case-insensitive text filter on diagnostic messages, explanations, codes, and paths.' },
        file: { type: 'string', description: 'Scene scope only: project-relative scene JSON file path.' },
        document: { type: 'object', description: 'Scene scope only: inline scene document JSON value.' },
      },
      additionalProperties: false,
    },
    annotations: { title: 'Get diagnostics and error codes', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'nexus3d_get_performance',
    title: 'Get performance data',
    description:
      'With mode "benchmark" (default), runs the Nexus3D benchmark scenarios through the engine performance API in a browser and returns measured metrics, bottlenecks, and suggestions. Scenarios: baseline, draw-calls, shadows, shader-effects, or all. Needs the three peer, Playwright, and Chrome or Playwright Chromium; without them the result has ok: false with code CLI_BENCHMARK_UNAVAILABLE. With mode "catalog", lists scenarios, defaults, and limits without a browser.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['benchmark', 'catalog'], description: 'Run benchmarks or list the scenario catalog. Default: "benchmark".' },
        scenario: { type: 'string', enum: ['all', ...BENCHMARK_SCENARIOS.map((scenario) => scenario.name)], description: 'Scenario to run. Default: "all".' },
        frames: {
          type: 'integer',
          minimum: BENCHMARK_LIMITS.frames.min,
          maximum: BENCHMARK_LIMITS.frames.max,
          description: `Measured frames per scenario. Default: ${String(BENCHMARK_DEFAULTS.frames)}.`,
        },
        warmup: {
          type: 'integer',
          minimum: BENCHMARK_LIMITS.warmup.min,
          maximum: BENCHMARK_LIMITS.warmup.max,
          description: `Warm-up frames per scenario. Default: ${String(BENCHMARK_DEFAULTS.warmup)}.`,
        },
        backend: { type: 'string', enum: [...BENCHMARK_BACKENDS], description: 'Requested graphics backend. Default: "auto".' },
        gpuTiming: { type: 'boolean', description: 'Request GPU timestamp queries. Default: false.' },
      },
      additionalProperties: false,
    },
    annotations: { title: 'Get performance data', readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'nexus3d_get_asset_registry',
    title: 'Get asset registry catalogs',
    description:
      'Returns the static asset catalogs used by scene documents and the asset pipeline (material presets, material types, custom material types, lighting and environment presets, procedural textures, quality presets, geometry types, asset formats, and supported glTF extensions), validates the assets configured in nexus3d.config.json, and reports asset diagnostics. Runtime asset loading and runtime registry entries need a browser engine; the result says so explicitly.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'Get asset registry catalogs', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'nexus3d_generate_scene_template',
    title: 'Generate a scene template',
    description:
      'Creates a valid scene document from a built-in template ("minimal" or "lit"), validates it with the engine scene validator, and returns it. The document is returned in every mode. It is written only when write is true; file is then required, must be a .json path inside the project root, and must not be a protected package, config, TypeScript, dependency, or git file. Existing files are never overwritten unless write is true, force is true, and the existing file is a valid scene document.',
    inputSchema: {
      type: 'object',
      properties: {
        template: { type: 'string', enum: [...SCENE_TEMPLATES], description: 'Template name. Default: "minimal".' },
        name: { type: 'string', description: 'Scene name. Default: "Nexus3D Scene".' },
        file: { type: 'string', description: 'Project-relative destination path, for example "scenes/main.json". Must be a .json file when write is true.' },
        write: { type: 'boolean', description: 'Write the document to file. Default: false (return only).' },
        force: { type: 'boolean', description: 'Allow overwriting an existing valid scene document when write is true. Default: false.' },
      },
      additionalProperties: false,
    },
    annotations: { title: 'Generate a scene template', readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'nexus3d_apply_scene_changes',
    title: 'Apply safe scene changes',
    description:
      'Applies a partial change set to a scene document: name, background, environment, rendering tone mapping and pipeline, cameras, lights, and objects (add, update, replaceMaterial, duplicate, remove). The source scene must pass the engine validator; the change set is checked before mutation; the result is validated with the engine scene validator again. Preview is the default and changes nothing on disk. With write true, the validated result is written atomically to a .json scene path inside the project root; protected package, config, TypeScript, dependency, and git files are rejected, and an existing destination other than the source file must be a valid scene document. Output is required for inline documents. Read the nexus3d://docs/scene-schema resource for the change set fields.',
    inputSchema: {
      type: 'object',
      properties: {
        file: { type: 'string', description: 'Project-relative path of the source scene JSON file. The file is also the default destination when write is true.' },
        document: { type: 'object', description: 'Inline source scene document. Pass this or file, not both.' },
        changes: { type: 'object', description: 'Change set object; see nexus3d://docs/scene-schema for supported fields.' },
        write: { type: 'boolean', description: 'Write the validated result to disk. Default: false (preview only).' },
        output: { type: 'string', description: 'Project-relative .json destination path. Requires write: true; defaults to file for file input and is required for inline input. An existing destination other than the source file must be a valid scene document.' },
      },
      required: ['changes'],
      oneOf: [{ required: ['file', 'changes'] }, { required: ['document', 'changes'] }],
      additionalProperties: false,
    },
    annotations: { title: 'Apply safe scene changes', readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

function toCommandContext(ctx: McpServerContext): CommandContext {
  return {
    projectRoot: ctx.projectRoot,
    ownRoot: ctx.ownRoot,
    ownVersion: ctx.ownVersion,
    json: true,
    readStdin: () => {
      throw new Error('stdin is not available inside MCP tool calls.');
    },
    env: ctx.env,
  };
}

function mapCommandError(error: unknown): unknown {
  if (error instanceof CliUsageError) {
    return new McpToolError('invalid-arguments', error.message, {
      ...(error.hint !== undefined ? { hint: error.hint } : {}),
      ...(error.path !== undefined ? { path: error.path } : {}),
    });
  }
  return error;
}

function callCommandSync(run: () => CommandOutcome): CommandOutcome {
  try {
    return run();
  } catch (error) {
    throw mapCommandError(error);
  }
}

async function callCommand(run: () => Promise<CommandOutcome>): Promise<CommandOutcome> {
  try {
    return await run();
  } catch (error) {
    throw mapCommandError(error);
  }
}

function dataRecord(data: unknown): Record<string, unknown> {
  return asRecord(data) ?? {};
}

function assertArgKeys(args: Record<string, unknown>, allowed: readonly string[], toolName: string): void {
  for (const key of Object.keys(args)) {
    if (args[key] === undefined) continue;
    if (!allowed.includes(key)) {
      throw new McpToolError('invalid-arguments', `Unknown argument "${key}" for ${toolName}.`, {
        path: key,
        hint: `Allowed arguments: ${allowed.join(', ')}.`,
      });
    }
  }
}

function optionalString(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new McpToolError('invalid-arguments', `"${key}" must be a string.`, { path: key });
  }
  return value;
}

function requireString(args: Record<string, unknown>, key: string): string {
  const value = optionalString(args, key);
  if (value === undefined || value.trim().length === 0) {
    throw new McpToolError('invalid-arguments', `"${key}" is required and must be a non-empty string.`, { path: key });
  }
  return value;
}

function optionalBoolean(args: Record<string, unknown>, key: string): boolean | undefined {
  const value = args[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') {
    throw new McpToolError('invalid-arguments', `"${key}" must be a boolean.`, { path: key });
  }
  return value;
}

function optionalInteger(
  args: Record<string, unknown>,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const value = args[key];
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new McpToolError('invalid-arguments', `"${key}" must be an integer from ${String(min)} to ${String(max)}.`, {
      path: key,
      hint: `Pass an integer from ${String(min)} to ${String(max)}.`,
    });
  }
  return value;
}

interface ProjectApiMetadata {
  readonly engine: EngineInfo;
  readonly metadata: ApiMetadata;
  readonly diagnostics: readonly CliDiagnostic[];
}

function resolveApiMetadata(ctx: McpServerContext): ProjectApiMetadata {
  const packageLoaded = loadPackageFile(ctx.projectRoot);
  const resolution = resolveProjectEngine(ctx.projectRoot, packageLoaded.packageJson);
  const usingOwnEngine = resolution.engine === null;
  const engine = resolution.engine ?? loadOwnEngine(ctx.ownRoot);
  const diagnostics = usingOwnEngine ? engine.diagnostics : resolution.diagnostics;
  if (engine.metadata === null) {
    const firstError = diagnostics.find((entry) => entry.severity === 'error');
    throw new McpToolError('api-metadata-unavailable', firstError?.message ?? 'Nexus3D API metadata is not available.', {
      hint: firstError?.hint ?? 'Run "nexus3d doctor" in the project to check the Nexus3D install.',
      ...(firstError !== undefined ? { details: { diagnostics } } : {}),
    });
  }
  return { engine, metadata: engine.metadata, diagnostics };
}

function capabilityRestrictions(summary: ApiCapabilitySummary): readonly Record<string, unknown>[] {
  return [
    {
      status: 'conditional',
      detail: `Custom Three.js materials must be TSL NodeMaterial instances or one of: ${summary.customMaterialTypes.join(', ')}. Other material types report unsupported in nx.materials.compile().`,
    },
    {
      status: 'conditional',
      detail:
        'Texture, shadow-map, and render-target sizes must fit device limits. When a device limit blocks a primary effect path, the pipeline uses the documented fallback.',
    },
    {
      status: 'conditional',
      detail:
        'Both WebGPU and WebGL2 are supported. Create the engine with backend: "auto" to use WebGPU when available and fall back to WebGL2; WebGL2 uses the documented effect fallbacks.',
    },
    {
      status: 'conditional',
      detail:
        'On WebGPU, screen-space GI needs the rg11b10ufloat-renderable device feature. Without it, GI uses its environment-only fallback.',
    },
  ];
}

interface ResolvedSceneInput {
  readonly source: { readonly kind: 'file'; readonly file: string } | { readonly kind: 'inline' };
  readonly value: unknown;
  readonly document: Record<string, unknown> | null;
  readonly parseError: string | null;
}

async function assertSceneOverwriteAllowed(
  ctx: McpServerContext,
  destination: ProjectFilePath,
  sourceDisplay: string | null,
): Promise<void> {
  if (sourceDisplay !== null && destination.display === sourceDisplay) return;
  if (!existsSync(destination.absolute)) return;
  let text: string;
  try {
    text = readProjectTextFile(ctx.projectRoot, destination.display).text;
  } catch {
    throw new McpToolError('protected-path', `Refusing to overwrite "${destination.display}": the existing path is not a readable scene file.`, {
      path: 'file',
      hint: 'Choose a new scene file path. Existing non-scene paths are never overwritten.',
    });
  }
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    parsed = null;
  }
  const report = parsed === null ? null : await validateSceneValue(parsed);
  if (report === null || !report.valid) {
    throw new McpToolError('protected-path', `Refusing to overwrite "${destination.display}": the existing file is not a valid Nexus3D scene document.`, {
      path: 'file',
      hint: 'Choose a new destination path. Existing files that are not valid scene documents are never overwritten.',
    });
  }
}

function resolveSceneInput(ctx: McpServerContext, args: Record<string, unknown>, toolName: string): ResolvedSceneInput {
  const hasFile = args.file !== undefined;
  const hasDocument = args.document !== undefined;
  if (hasFile === hasDocument) {
    throw new McpToolError('invalid-arguments', `Pass exactly one of "file" or "document" to ${toolName}.`, {
      path: hasFile ? 'document' : 'file',
      hint: 'Use file for a project-relative scene JSON file, or document for an inline scene document.',
    });
  }
  if (hasFile) {
    const file = requireString(args, 'file');
    const read = readProjectTextFile(ctx.projectRoot, file);
    let value: unknown;
    let parseError: string | null = null;
    try {
      value = JSON.parse(read.text) as unknown;
    } catch (error) {
      parseError = error instanceof Error ? error.message : String(error);
      value = read.text;
    }
    return {
      source: { kind: 'file', file: read.path.display },
      value,
      document: isRecord(value) ? value : null,
      parseError,
    };
  }
  const value = args.document;
  return { source: { kind: 'inline' }, value, document: isRecord(value) ? value : null, parseError: null };
}

const API_EXPORT_KINDS = ['class', 'interface', 'type', 'function', 'const', 'enum'] as const;

function handleGetApi(ctx: McpServerContext, args: Record<string, unknown>): Record<string, unknown> {
  assertArgKeys(args, ['entry', 'kind', 'search'], 'nexus3d_get_api');
  const entry = optionalString(args, 'entry') ?? null;
  const kind = optionalString(args, 'kind') ?? null;
  if (kind !== null && !(API_EXPORT_KINDS as readonly string[]).includes(kind)) {
    throw new McpToolError('invalid-arguments', `Unknown export kind "${kind}".`, {
      path: 'kind',
      hint: `Use one of: ${API_EXPORT_KINDS.join(', ')}.`,
    });
  }
  const search = optionalString(args, 'search') ?? null;
  const outcome = callCommandSync(() =>
    runInspectApi(toCommandContext(ctx), { entry, kind, search, detailed: true }),
  );
  const diagnostics = [...outcome.diagnostics];
  return { ok: !hasDiagnosticErrors(diagnostics), ...dataRecord(outcome.data), diagnostics };
}

function handleGetCapabilities(ctx: McpServerContext, args: Record<string, unknown>): Record<string, unknown> {
  assertArgKeys(args, [], 'nexus3d_get_capabilities');
  const info = resolveApiMetadata(ctx);
  const summary = apiCapabilitySummary(info.metadata);
  return {
    ok: true,
    engine: {
      version: info.engine.version,
      source: info.engine.source,
      metadataVersion: info.engine.metadataVersion,
    },
    package: info.metadata.package,
    compatibility: info.metadata.compatibility,
    dependencies: info.metadata.dependencies,
    capabilities: summary,
    shaderRules: SHADER_RULES,
    restrictions: capabilityRestrictions(summary),
    runtimeSnapshot: {
      available: false,
      reason:
        'The active backend, device limits, effect fallback state, and shadows setting are runtime values. Create an engine in a browser and call nx.capabilities.snapshot() to read them.',
    },
    diagnostics: info.diagnostics,
  };
}

async function handleInspectScene(ctx: McpServerContext, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  assertArgKeys(args, ['file', 'document'], 'nexus3d_inspect_scene');
  const input = resolveSceneInput(ctx, args, 'nexus3d_inspect_scene');
  const report = await validateSceneValue(input.value);
  const inspection = input.document === null ? null : inspectSceneDocument(input.document);
  return {
    ok: true,
    source: input.source,
    valid: report.valid,
    inspection,
    validation: report,
    ...(input.parseError !== null ? { parseError: input.parseError } : {}),
  };
}

async function handleValidateScene(ctx: McpServerContext, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  assertArgKeys(args, ['file', 'document'], 'nexus3d_validate_scene');
  const input = resolveSceneInput(ctx, args, 'nexus3d_validate_scene');
  const report = await validateSceneValue(input.value);
  return {
    ok: true,
    source: input.source,
    valid: report.valid,
    validation: report,
    ...(input.parseError !== null ? { parseError: input.parseError } : {}),
  };
}

function dedupeDiagnostics(diagnostics: readonly CliDiagnostic[]): CliDiagnostic[] {
  const seen = new Set<string>();
  const unique: CliDiagnostic[] = [];
  for (const entry of diagnostics) {
    const key = [entry.code, entry.severity, entry.file ?? '', entry.path ?? '', entry.message].join('\u0000');
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(entry);
  }
  return unique;
}

function matchesText(haystack: string, search: string | undefined): boolean {
  if (search === undefined || search.trim().length === 0) return true;
  return haystack.toLowerCase().includes(search.trim().toLowerCase());
}

function filterCliDiagnostics(
  diagnostics: readonly CliDiagnostic[],
  code: string | undefined,
  search: string | undefined,
): CliDiagnostic[] {
  const normalizedCode = code?.trim().toLowerCase();
  return diagnostics.filter((entry) => {
    if (normalizedCode !== undefined && normalizedCode.length > 0 && entry.code.toLowerCase() !== normalizedCode) {
      return false;
    }
    const haystack = [entry.code, entry.severity, entry.category, entry.message, entry.file ?? '', entry.path ?? '', entry.hint ?? ''].join(' ');
    return matchesText(haystack, search);
  });
}

async function handleGetDiagnostics(ctx: McpServerContext, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  assertArgKeys(args, ['scope', 'code', 'search', 'file', 'document'], 'nexus3d_get_diagnostics');
  const scope = optionalString(args, 'scope') ?? 'catalog';
  if (scope !== 'catalog' && scope !== 'project' && scope !== 'scene') {
    throw new McpToolError('invalid-arguments', `Unknown diagnostics scope "${scope}".`, {
      path: 'scope',
      hint: 'Use one of: catalog, project, scene.',
    });
  }
  const code = optionalString(args, 'code');
  const search = optionalString(args, 'search');
  const hasSceneInput = args.file !== undefined || args.document !== undefined;

  if (scope === 'catalog') {
    if (hasSceneInput) {
      throw new McpToolError('invalid-arguments', '"file" and "document" are only valid with scope "scene".', {
        path: args.file !== undefined ? 'file' : 'document',
        hint: 'Remove file/document or use scope "scene".',
      });
    }
    const catalog = diagnosticCatalog();
    const normalizedCode = code?.trim().toLowerCase();
    const entries = catalog.filter((entry) => {
      if (normalizedCode !== undefined && normalizedCode.length > 0 && entry.code.toLowerCase() !== normalizedCode && entry.id.toLowerCase() !== normalizedCode) {
        return false;
      }
      return matchesText(
        [entry.id, entry.code, entry.category, entry.severity, entry.subsystem, entry.summary, entry.explanation, ...entry.causes, ...entry.solutions].join(' '),
        search,
      );
    });
    return { ok: true, scope: 'catalog', total: catalog.length, matched: entries.length, entries };
  }

  if (scope === 'project') {
    if (hasSceneInput) {
      throw new McpToolError('invalid-arguments', '"file" and "document" are only valid with scope "scene".', {
        path: args.file !== undefined ? 'file' : 'document',
        hint: 'Remove file/document or use scope "scene".',
      });
    }
    const commandCtx = toCommandContext(ctx);
    const doctor = callCommandSync(() => runDoctor(commandCtx));
    const validation = await callCommand(() => runValidateProject(commandCtx));
    const diagnostics = filterCliDiagnostics(dedupeDiagnostics([...doctor.diagnostics, ...validation.diagnostics]), code, search);
    const doctorData = dataRecord(doctor.data);
    const validationData = dataRecord(validation.data);
    const projectData = asRecord(doctorData.project) ?? {};
    return {
      ok: true,
      scope: 'project',
      project: { root: ctx.projectRoot, package: projectData.package ?? null },
      doctor: { checks: doctorData.checks ?? [], summary: doctorData.summary ?? null },
      validation: {
        valid: validationData.valid === true,
        scenes: validationData.scenes ?? [],
        assets: validationData.assets ?? null,
        summary: validationData.summary ?? null,
      },
      diagnostics,
      summary: summarizeDiagnostics(diagnostics),
    };
  }

  const input = resolveSceneInput(ctx, args, 'nexus3d_get_diagnostics');
  const report = await validateSceneValue(input.value);
  const normalizedCode = code?.trim().toLowerCase();
  const diagnostics = report.issues
    .filter((issue) => {
      if (normalizedCode !== undefined && normalizedCode.length > 0 && issue.code.toLowerCase() !== normalizedCode) return false;
      return matchesText([issue.code, issue.severity, issue.path, issue.message, issue.hint ?? ''].join(' '), search);
    })
    .map((issue) => ({
      severity: issue.severity,
      code: issue.code,
      path: issue.path,
      message: issue.message,
      ...(issue.hint !== undefined ? { hint: issue.hint } : {}),
    }));
  return {
    ok: true,
    scope: 'scene',
    source: input.source,
    valid: report.valid,
    diagnostics,
    summary: {
      errors: diagnostics.filter((entry) => entry.severity === 'error').length,
      warnings: diagnostics.filter((entry) => entry.severity === 'warning').length,
      total: diagnostics.length,
    },
    validation: report,
    ...(input.parseError !== null ? { parseError: input.parseError } : {}),
  };
}

async function handleGetPerformance(ctx: McpServerContext, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  assertArgKeys(args, ['mode', 'scenario', 'frames', 'warmup', 'backend', 'gpuTiming'], 'nexus3d_get_performance');
  const mode = optionalString(args, 'mode') ?? 'benchmark';
  if (mode !== 'benchmark' && mode !== 'catalog') {
    throw new McpToolError('invalid-arguments', `Unknown performance mode "${mode}".`, {
      path: 'mode',
      hint: 'Use one of: benchmark, catalog.',
    });
  }
  const commandCtx = toCommandContext(ctx);
  if (mode === 'catalog') {
    for (const key of ['scenario', 'frames', 'warmup', 'backend', 'gpuTiming']) {
      if (args[key] !== undefined) {
        throw new McpToolError('invalid-arguments', `"${key}" is only valid when mode is "benchmark".`, {
          path: key,
          hint: 'Remove the argument or use mode "benchmark".',
        });
      }
    }
    const outcome = await callCommand(() =>
      runBenchmark(commandCtx, {
        scenario: BENCHMARK_DEFAULTS.scenario,
        frames: BENCHMARK_DEFAULTS.frames,
        warmup: BENCHMARK_DEFAULTS.warmup,
        backend: BENCHMARK_DEFAULTS.backend,
        gpuTiming: BENCHMARK_DEFAULTS.gpuTiming,
        list: true,
      }),
    );
    return { ok: true, mode: 'catalog', ...dataRecord(outcome.data), diagnostics: [...outcome.diagnostics] };
  }

  const scenarioNames = BENCHMARK_SCENARIOS.map((scenario) => scenario.name);
  const scenario = optionalString(args, 'scenario') ?? BENCHMARK_DEFAULTS.scenario;
  if (scenario !== 'all' && !(scenarioNames as readonly string[]).includes(scenario)) {
    throw new McpToolError('invalid-arguments', `Unknown benchmark scenario "${scenario}".`, {
      path: 'scenario',
      hint: `Use one of: all, ${scenarioNames.join(', ')}.`,
    });
  }
  const frames = optionalInteger(args, 'frames', BENCHMARK_DEFAULTS.frames, BENCHMARK_LIMITS.frames.min, BENCHMARK_LIMITS.frames.max);
  const warmup = optionalInteger(args, 'warmup', BENCHMARK_DEFAULTS.warmup, BENCHMARK_LIMITS.warmup.min, BENCHMARK_LIMITS.warmup.max);
  const backendRaw = optionalString(args, 'backend') ?? BENCHMARK_DEFAULTS.backend;
  if (!(BENCHMARK_BACKENDS as readonly string[]).includes(backendRaw)) {
    throw new McpToolError('invalid-arguments', `Unknown benchmark backend "${backendRaw}".`, {
      path: 'backend',
      hint: `Use one of: ${BENCHMARK_BACKENDS.join(', ')}.`,
    });
  }
  const gpuTiming = optionalBoolean(args, 'gpuTiming') ?? BENCHMARK_DEFAULTS.gpuTiming;
  const outcome = await callCommand(() =>
    runBenchmark(commandCtx, {
      scenario,
      frames,
      warmup,
      backend: backendRaw as BenchmarkBackend,
      gpuTiming,
      list: false,
    }),
  );
  const diagnostics = [...outcome.diagnostics];
  const data = dataRecord(outcome.data);
  if (hasDiagnosticErrors(diagnostics) || outcome.exitCode !== undefined) {
    const firstError = diagnostics.find((entry) => entry.severity === 'error');
    return {
      ok: false,
      mode: 'benchmark',
      error: {
        code: firstError?.code ?? 'CLI_BENCHMARK_FAILED',
        message: firstError?.message ?? 'The benchmark could not run.',
        ...(firstError?.hint !== undefined ? { hint: firstError.hint } : {}),
      },
      ...data,
      diagnostics,
    };
  }
  return { ok: true, mode: 'benchmark', ...data, diagnostics };
}

function handleGetAssetRegistry(ctx: McpServerContext, args: Record<string, unknown>): Record<string, unknown> {
  assertArgKeys(args, [], 'nexus3d_get_asset_registry');
  const info = resolveApiMetadata(ctx);
  const summary = apiCapabilitySummary(info.metadata);
  const configLoaded = loadProjectConfig(ctx.projectRoot);
  const assets = validateProjectAssets(ctx.projectRoot, configLoaded.config.assets);
  return {
    ok: true,
    engine: { version: info.engine.version, source: info.engine.source },
    registry: {
      materialTypes: summary.materialTypes,
      materialPresets: summary.materialPresetCatalog,
      customMaterialTypes: summary.customMaterialTypes,
      lightingPresets: summary.lightingPresets,
      environmentPresets: summary.environmentPresets,
      proceduralTextureTypes: summary.proceduralTextureTypes,
      textureWrapModes: summary.textureWrapModes,
      maxProceduralTextureSize: summary.maxProceduralTextureSize,
      qualityPresets: summary.qualityPresets,
      geometryTypes: [...GEOMETRY_TYPES],
      assetFormats: [...ASSET_FORMATS],
      supportedGltfExtensions: [...SUPPORTED_GLTF_EXTENSIONS],
      textureFileFormats: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'],
      registryAssetKinds: ['texture', 'material', 'shader', 'geometry', 'model', 'environment', 'lighting'],
    },
    project: {
      configFile: configLoaded.file,
      configured: [...assets.configured],
      files: assets.files,
      summary: assets.summary,
    },
    diagnostics: [...configLoaded.diagnostics, ...assets.diagnostics],
    runtime: {
      available: false,
      reason:
        'Loading glTF/GLB assets and decoding textures needs a browser WebGL2/WebGPU engine. In the browser, nx.assets.load() and nx.registry.snapshot() return live asset and registry entries.',
    },
  };
}

async function handleGenerateSceneTemplate(ctx: McpServerContext, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  assertArgKeys(args, ['template', 'name', 'file', 'write', 'force'], 'nexus3d_generate_scene_template');
  const templateRaw = optionalString(args, 'template') ?? 'minimal';
  if (!(SCENE_TEMPLATES as readonly string[]).includes(templateRaw)) {
    throw new McpToolError('invalid-arguments', `Unknown scene template "${templateRaw}".`, {
      path: 'template',
      hint: `Use one of: ${SCENE_TEMPLATES.join(', ')}.`,
    });
  }
  const template = templateRaw as SceneTemplateName;
  const nameRaw = optionalString(args, 'name');
  const name = nameRaw === undefined ? 'Nexus3D Scene' : nameRaw.trim();
  if (name.length === 0) {
    throw new McpToolError('invalid-arguments', '"name" must not be empty.', {
      path: 'name',
      hint: 'Pass a non-empty scene name or omit name.',
    });
  }
  const file = optionalString(args, 'file');
  const write = optionalBoolean(args, 'write') ?? false;
  const force = optionalBoolean(args, 'force') ?? false;
  if (write && file === undefined) {
    throw new McpToolError('invalid-arguments', '"file" is required when write is true.', {
      path: 'file',
      hint: 'Pass a project-relative destination path or set write to false.',
    });
  }
  if (force && !write) {
    throw new McpToolError('invalid-arguments', '"force" requires write: true.', {
      path: 'force',
      hint: 'Set write to true to write the template, or remove force.',
    });
  }
  let display: string | null = null;
  if (file !== undefined) {
    display = resolveProjectFilePath(ctx.projectRoot, file).display;
  }
  if (write && file !== undefined) {
    const destination = resolveSceneWritePath(ctx.projectRoot, file);
    if (existsSync(destination.absolute)) {
      if (!force) {
        throw new McpToolError('file-exists', `File "${destination.display}" already exists.`, {
          path: 'file',
          hint: 'Pass force: true to overwrite an existing scene file or choose another path.',
        });
      }
      await assertSceneOverwriteAllowed(ctx, destination, null);
    }
  }
  const document = createSceneTemplate(template, name);
  const report = await validateSceneValue(document);
  if (!report.valid) {
    throw new McpToolError('template-invalid', 'The generated scene template failed engine validation.', {
      hint: 'This is a Nexus3D bug; report the template name and Nexus3D version.',
      details: { validation: report },
    });
  }
  let written = false;
  if (write && file !== undefined) {
    writeProjectTextFile(ctx.projectRoot, file, serializeSceneDocument(document));
    written = true;
  }
  return {
    ok: true,
    template,
    name,
    file: display,
    written,
    validation: { valid: report.valid, errors: report.errors.length, warnings: report.warnings.length },
    document,
  };
}

async function handleApplySceneChanges(ctx: McpServerContext, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  assertArgKeys(args, ['file', 'document', 'changes', 'write', 'output'], 'nexus3d_apply_scene_changes');
  if (args.changes === undefined) {
    throw new McpToolError('invalid-arguments', '"changes" is required.', {
      path: 'changes',
      hint: 'Pass a change set object; see nexus3d://docs/scene-schema.',
    });
  }
  const write = optionalBoolean(args, 'write') ?? false;
  const output = optionalString(args, 'output');
  if (output !== undefined && !write) {
    throw new McpToolError('invalid-arguments', '"output" requires write: true.', {
      path: 'output',
      hint: 'Set write to true to write the modified scene, or remove output for a preview.',
    });
  }
  const input = resolveSceneInput(ctx, args, 'nexus3d_apply_scene_changes');
  if (write && output === undefined && input.source.kind === 'inline') {
    throw new McpToolError('invalid-arguments', '"output" is required when write is true and the scene is inline.', {
      path: 'output',
      hint: 'Pass output as a project-relative file path.',
    });
  }
  const sourceReport = await validateSceneValue(input.value);
  if (input.document === null || !sourceReport.valid) {
    return {
      ok: false,
      stage: 'source-validation',
      error: {
        code: 'invalid-scene',
        message:
          input.parseError !== null
            ? `Source scene is not valid JSON: ${input.parseError}`
            : `Source scene has ${String(sourceReport.errors.length)} validation errors.`,
        hint: 'Fix the source scene first; use nexus3d_validate_scene for details.',
      },
      source: input.source,
      applied: false,
      written: false,
      valid: false,
      issues: sourceReport.issues,
      validation: sourceReport,
    };
  }
  const applied = applySceneDocumentChanges(input.document, args.changes);
  if (!applied.ok) {
    const first = applied.issues[0];
    return {
      ok: false,
      stage: 'changes',
      error: {
        code: 'invalid-changes',
        message: first?.message ?? 'The change set is invalid.',
        ...(first?.path !== undefined ? { path: first.path } : {}),
        ...(first?.hint !== undefined ? { hint: first.hint } : {}),
      },
      source: input.source,
      applied: false,
      written: false,
      issues: applied.issues,
    };
  }
  const resultReport = await validateSceneValue(applied.document);
  if (!resultReport.valid) {
    return {
      ok: false,
      stage: 'result-validation',
      error: {
        code: 'invalid-result',
        message: `The modified scene has ${String(resultReport.errors.length)} validation errors; nothing was written.`,
        hint: 'Adjust the change set and retry. The result is a preview only and was not saved.',
      },
      source: input.source,
      applied: false,
      written: false,
      report: applied.report,
      issues: resultReport.issues,
      validation: resultReport,
    };
  }
  if (write) {
    const target = output ?? (input.source.kind === 'file' ? input.source.file : null);
    if (target === null) {
      throw new McpToolError('invalid-arguments', '"output" is required for inline documents when write is true.', {
        path: 'output',
      });
    }
    const destination = resolveSceneWritePath(ctx.projectRoot, target);
    await assertSceneOverwriteAllowed(ctx, destination, input.source.kind === 'file' ? input.source.file : null);
    const writtenPath = writeProjectTextFile(
      ctx.projectRoot,
      target,
      serializeSceneDocument(applied.document as unknown as SceneDocument),
    );
    return {
      ok: true,
      stage: 'done',
      applied: true,
      written: true,
      file: writtenPath.display,
      source: input.source,
      report: applied.report,
      validation: resultReport,
      document: applied.document,
    };
  }
  return {
    ok: true,
    stage: 'done',
    applied: true,
    written: false,
    file: null,
    source: input.source,
    report: applied.report,
    validation: resultReport,
    document: applied.document,
  };
}

type McpToolHandler = (ctx: McpServerContext, args: Record<string, unknown>) => Promise<Record<string, unknown>> | Record<string, unknown>;

const MCP_TOOL_HANDLERS: Readonly<Record<string, McpToolHandler>> = {
  nexus3d_get_api: handleGetApi,
  nexus3d_get_capabilities: handleGetCapabilities,
  nexus3d_inspect_scene: handleInspectScene,
  nexus3d_validate_scene: handleValidateScene,
  nexus3d_get_diagnostics: handleGetDiagnostics,
  nexus3d_get_performance: handleGetPerformance,
  nexus3d_get_asset_registry: handleGetAssetRegistry,
  nexus3d_generate_scene_template: handleGenerateSceneTemplate,
  nexus3d_apply_scene_changes: handleApplySceneChanges,
};

for (const name of TOOL_NAMES) {
  if (MCP_TOOL_HANDLERS[name] === undefined) {
    throw new Error(`MCP tool handler "${name}" is not registered.`);
  }
}

/** Returns the handler for a tool name, or undefined for an unknown tool. */
export function getMcpToolHandler(name: string): McpToolHandler | undefined {
  return MCP_TOOL_HANDLERS[name];
}
