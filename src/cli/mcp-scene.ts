import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import type { SceneValidationReport } from '../scene/document.js';
import { McpToolError } from './mcp-types.js';
import { SceneValidatorUnavailableError, loadSceneValidation } from './scene.js';

/** One issue found while applying a document change set. */
export interface SceneChangeIssue {
  /** Stable issue code; preflight errors use `invalid-change`. */
  readonly code: string;
  /** Change or document path of the finding. */
  readonly path: string;
  /** Human-readable description. */
  readonly message: string;
  /** Suggested fix, when known. */
  readonly hint?: string;
}

/** One duplicated object recorded in a change report. */
export interface SceneChangeDuplicatedObject {
  /** Id of the copied object. */
  readonly sourceId: string;
  /** Id of the new copy. */
  readonly objectId: string;
  /** Display name of the new copy. */
  readonly name: string;
}

/** Summary of the changes applied to a scene document. */
export interface SceneChangeReport {
  /** True when the scene name changed. */
  readonly nameChanged: boolean;
  /** True when the background changed. */
  readonly backgroundChanged: boolean;
  /** True when the environment changed. */
  readonly environmentChanged: boolean;
  /** True when tone mapping or pipeline settings changed. */
  readonly renderingChanged: boolean;
  /** Camera changes performed. */
  readonly cameras: {
    /** Camera ids that were updated. */
    readonly updated: readonly string[];
    /** Active camera id after the change, or null. */
    readonly activeCameraId: string | null;
  };
  /** Light changes performed. */
  readonly lights: {
    /** Ids of added lights. */
    readonly added: readonly string[];
    /** Ids of updated lights. */
    readonly updated: readonly string[];
    /** Ids of removed lights. */
    readonly removed: readonly string[];
  };
  /** Object changes performed. */
  readonly objects: {
    /** Ids of added objects. */
    readonly added: readonly string[];
    /** Ids of updated objects. */
    readonly updated: readonly string[];
    /** Ids of objects whose material was replaced. */
    readonly replacedMaterial: readonly string[];
    /** New copies created from existing objects. */
    readonly duplicated: readonly SceneChangeDuplicatedObject[];
    /** Ids of removed objects. */
    readonly removed: readonly string[];
  };
}

/** Result of applying partial changes to a scene document. */
export type ApplySceneChangesResult =
  | {
      /** True when every change was applied and the result passed preflight checks. */
      readonly ok: true;
      /** New scene document; the input document is not modified. */
      readonly document: Record<string, unknown>;
      /** Summary of applied changes. */
      readonly report: SceneChangeReport;
    }
  | {
      /** False when a change failed preflight validation. */
      readonly ok: false;
      /** Issues found; the input document is not modified. */
      readonly issues: readonly SceneChangeIssue[];
    };

/** Resolved project file location with its normalized display path. */
export interface ProjectFilePath {
  /** Absolute file system path inside the project root. */
  readonly absolute: string;
  /** Project-relative path with forward slashes. */
  readonly display: string;
}

const CHANGE_KEYS = ['name', 'background', 'environment', 'rendering', 'cameras', 'lights', 'objects'] as const;
const ENVIRONMENT_CHANGE_KEYS = ['preset', 'textureId', 'intensity', 'rotation'] as const;
const RENDERING_CHANGE_KEYS = ['toneMapping', 'pipeline'] as const;
const CAMERA_CHANGE_KEYS = ['update', 'setActive'] as const;
const CAMERA_UPDATE_KEYS = ['id', 'name', 'fov', 'near', 'far', 'position', 'lookAt'] as const;
const LIGHT_TYPES = ['ambient', 'hemisphere', 'directional', 'point', 'spot'] as const;
const LIGHT_DOCUMENT_FIELDS = [
  'id',
  'name',
  'type',
  'intensity',
  'color',
  'skyColor',
  'groundColor',
  'position',
  'target',
  'angle',
  'penumbra',
  'distance',
  'decay',
  'castShadow',
  'shadowMapSize',
  'shadowCameraSize',
  'shadowNear',
  'shadowFar',
  'shadowBias',
  'shadowNormalBias',
] as const;
const LIGHT_UPDATE_KEYS = [
  'id',
  'name',
  'intensity',
  'color',
  'skyColor',
  'groundColor',
  'position',
  'target',
  'angle',
  'penumbra',
  'distance',
  'decay',
  'castShadow',
  'shadowMapSize',
  'shadowCameraSize',
  'shadowNear',
  'shadowFar',
  'shadowBias',
  'shadowNormalBias',
] as const;
const LIGHT_CHANGE_KEYS = ['add', 'update', 'remove'] as const;
const OBJECT_DOCUMENT_FIELDS = [
  'id',
  'name',
  'geometry',
  'materialId',
  'position',
  'rotation',
  'scale',
  'castShadow',
  'receiveShadow',
  'visible',
] as const;
const OBJECT_UPDATE_KEYS = ['id', 'name', 'position', 'rotation', 'scale', 'castShadow', 'receiveShadow', 'visible'] as const;
const OBJECT_REPLACE_MATERIAL_KEYS = ['id', 'materialId'] as const;
const OBJECT_DUPLICATE_KEYS = ['id', 'newId', 'name', 'position', 'rotation', 'scale'] as const;
const OBJECT_CHANGE_KEYS = ['add', 'update', 'replaceMaterial', 'duplicate', 'remove'] as const;

/** Machine-readable description of the supported scene change set for AI clients. */
export const SCENE_CHANGE_REFERENCE = {
  topLevelFields: [...CHANGE_KEYS],
  name: { description: 'New non-empty scene name.' },
  background: { description: 'New background color (CSS color string or 24-bit number), or null to clear the background.' },
  environment: {
    fields: [...ENVIRONMENT_CHANGE_KEYS],
    description:
      'Partial environment update merged with the current environment, or null to turn environment lighting off. Set preset to a preset name or textureId to a texture resource id; setting one clears the other source.',
  },
  rendering: {
    fields: [...RENDERING_CHANGE_KEYS],
    description:
      'Partial update deep-merged into rendering.toneMapping and rendering.pipeline. Only the given fields change; the engine validator rejects unknown or out-of-range values.',
  },
  cameras: {
    fields: [...CAMERA_CHANGE_KEYS],
    updateFields: [...CAMERA_UPDATE_KEYS],
    description: 'Update existing cameras by id and/or set activeCameraId with setActive.',
  },
  lights: {
    fields: [...LIGHT_CHANGE_KEYS],
    addFields: [...LIGHT_DOCUMENT_FIELDS],
    updateFields: [...LIGHT_UPDATE_KEYS],
    addDefaults: { intensity: 1 },
    description:
      'Add light document entries (id and name are generated when omitted; intensity defaults to 1), update existing lights by id, or remove lights by id.',
  },
  objects: {
    fields: [...OBJECT_CHANGE_KEYS],
    addFields: [...OBJECT_DOCUMENT_FIELDS],
    updateFields: [...OBJECT_UPDATE_KEYS],
    replaceMaterialFields: [...OBJECT_REPLACE_MATERIAL_KEYS],
    duplicateFields: [...OBJECT_DUPLICATE_KEYS],
    addDefaults: {
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      castShadow: true,
      receiveShadow: true,
      visible: true,
    },
    description:
      'Add object document entries (id and name are generated when omitted; geometry and an existing materialId are required), update transforms and flags by id, replace material by id with an existing materialId, duplicate objects, or remove objects that are not used by a LOD group.',
  },
  safeguards: [
    'The source scene document must pass the engine scene validator before any change is applied.',
    'Every change is validated before mutation; the input document is cloned and never changed on failure.',
    'The modified document must pass the engine scene validator before it is returned or written.',
    'File paths must stay inside the project root. Nothing is written unless write is true and file is set.',
    'Writes use a temporary file and rename, so a failed write does not leave a partial scene file.',
    'Removing an object that is referenced by a LOD group is rejected.',
  ],
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function recordList(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

class ChangeFailure extends Error {
  readonly issue: SceneChangeIssue;

  constructor(issue: SceneChangeIssue) {
    super(issue.message);
    this.name = 'ChangeFailure';
    this.issue = issue;
  }
}

function invalid(path: string, message: string, hint?: string): never {
  throw new ChangeFailure({
    code: 'invalid-change',
    path,
    message,
    ...(hint !== undefined ? { hint } : {}),
  });
}

function assertKnownKeys(record: Record<string, unknown>, allowed: readonly string[], path: string): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      invalid(`${path}.${key}`, `Unknown field "${key}" in ${path}.`, `Use only: ${allowed.join(', ')}.`);
    }
  }
}

function requireSection(changes: Record<string, unknown>, key: string): Record<string, unknown> {
  const value = asRecord(changes[key]);
  if (value === null) invalid(`changes.${key}`, `changes.${key} must be an object.`, 'Pass a JSON object.');
  return value;
}

function readArrayField(section: Record<string, unknown>, key: string, path: string): readonly unknown[] {
  const value = section[key];
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    invalid(`${path}.${key}`, `${path}.${key} must be an array.`, 'Pass an array.');
  }
  return value;
}

function readId(record: Record<string, unknown>, path: string): string {
  const id = record.id;
  if (typeof id !== 'string' || id.trim().length === 0) {
    invalid(`${path}.id`, `${path}.id is required and must be a non-empty string.`, 'Pass the id of an existing scene entry.');
  }
  return id;
}

function readName(record: Record<string, unknown>, path: string): string {
  const name = record.name;
  if (typeof name !== 'string' || name.trim().length === 0) {
    invalid(`${path}.name`, `${path}.name must be a non-empty string.`, 'Pass a non-empty display name or omit name.');
  }
  return name;
}

function mergePlain(base: unknown, patch: unknown, path: string): Record<string, unknown> {
  const patchRecord = asRecord(patch);
  if (patchRecord === null) {
    invalid(path, `${path} must be an object.`, 'Pass a JSON object.');
  }
  const baseRecord = asRecord(base) ?? {};
  const merged: Record<string, unknown> = cloneJson(baseRecord);
  for (const [key, value] of Object.entries(patchRecord)) {
    if (value === undefined) continue;
    const existing = merged[key];
    merged[key] = isRecord(value) && isRecord(existing) ? mergePlain(existing, value, `${path}.${key}`) : cloneJson(value);
  }
  return merged;
}

function applyFields(target: Record<string, unknown>, update: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(update)) {
    if (key === 'id' || value === undefined) continue;
    target[key] = cloneJson(value);
  }
}

function allDocumentIds(document: Record<string, unknown>): Set<string> {
  const ids = new Set<string>();
  const add = (list: unknown): void => {
    for (const entry of recordList(list)) {
      if (typeof entry.id === 'string') ids.add(entry.id);
    }
  };
  for (const key of ['cameras', 'lights', 'objects', 'particles', 'lods', 'instances']) add(document[key]);
  const resources = asRecord(document.resources);
  if (resources !== null) {
    for (const key of ['textures', 'materials', 'assets']) add(resources[key]);
  }
  return ids;
}

function nextGeneratedId(prefix: string, ids: ReadonlySet<string>): string {
  let max = 0;
  for (const id of ids) {
    if (!id.startsWith(prefix)) continue;
    const suffix = id.slice(prefix.length);
    if (/^\d+$/u.test(suffix)) {
      const value = Number.parseInt(suffix, 10);
      if (value > max) max = value;
    }
  }
  let next = max + 1;
  while (ids.has(`${prefix}${String(next)}`)) next += 1;
  return `${prefix}${String(next)}`;
}

function defaultName(prefix: string, id: string, count: number): string {
  const match = /-(\d+)$/u.exec(id);
  return `${prefix} ${match?.[1] ?? String(count)}`;
}

function uniqueCopyId(sourceId: string, ids: ReadonlySet<string>): string {
  const base = `${sourceId}-copy`;
  if (!ids.has(base)) return base;
  let suffix = 2;
  while (ids.has(`${base}-${String(suffix)}`)) suffix += 1;
  return `${base}-${String(suffix)}`;
}

function documentArray(document: Record<string, unknown>, key: string): Record<string, unknown>[] {
  const value = document[key];
  if (!Array.isArray(value)) {
    const created: Record<string, unknown>[] = [];
    document[key] = created;
    return created;
  }
  return value as Record<string, unknown>[];
}

function materialIdsOf(document: Record<string, unknown>): Set<string> {
  const ids = new Set<string>();
  const resources = asRecord(document.resources);
  if (resources !== null) {
    for (const material of recordList(resources.materials)) {
      if (typeof material.id === 'string') ids.add(material.id);
    }
  }
  return ids;
}

function readSceneInputFile(projectRoot: string, file: string): { readonly path: ProjectFilePath; readonly text: string } {
  const path = resolveProjectFilePath(projectRoot, file);
  if (!existsSync(path.absolute)) {
    throw new McpToolError('file-not-found', `File "${path.display}" does not exist.`, {
      path: 'file',
      hint: 'Check the path or generate a scene with nexus3d_generate_scene_template.',
    });
  }
  let isFile = false;
  try {
    isFile = statSync(path.absolute).isFile();
  } catch {
    isFile = false;
  }
  if (!isFile) {
    throw new McpToolError('file-unreadable', `Path "${path.display}" is not a file.`, {
      path: 'file',
      hint: 'Pass a project-relative JSON scene file.',
    });
  }
  try {
    return { path, text: readFileSync(path.absolute, 'utf8') };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new McpToolError('file-unreadable', `Cannot read "${path.display}": ${message}`, {
      path: 'file',
      hint: 'Check file permissions.',
    });
  }
}

const PROTECTED_SCENE_BASENAMES = new Set([
  'package.json',
  'package-lock.json',
  'npm-shrinkwrap.json',
  'nexus3d.config.json',
  'tsconfig.json',
  'jsconfig.json',
]);
const PROTECTED_JSON_PATTERN = /^tsconfig\..*\.json$/u;
const BLOCKED_WRITE_SEGMENTS = ['node_modules', '.git'] as const;

function isWithinRoot(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel.length === 0 || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function resolveRealTarget(projectRoot: string, absolute: string, file: string): string {
  const root = existsSync(projectRoot) ? realpathSync(projectRoot) : resolve(projectRoot);
  let probe = absolute;
  const missing: string[] = [];
  for (;;) {
    try {
      lstatSync(probe);
      break;
    } catch {
      const parent = dirname(probe);
      if (parent === probe) {
        throw new McpToolError('invalid-path', `Path "${file}" cannot be resolved.`, {
          path: 'file',
          hint: 'Pass a project-relative path inside the project root.',
        });
      }
      missing.unshift(basename(probe));
      probe = parent;
    }
  }
  let realProbe: string;
  try {
    realProbe = realpathSync(probe);
  } catch {
    throw new McpToolError('invalid-path', `Path "${file}" contains a link that cannot be resolved inside the project root.`, {
      path: 'file',
      hint: 'Pass a project-relative path inside the project root without broken or escaping links.',
    });
  }
  const canonical = missing.length === 0 ? realProbe : resolve(realProbe, ...missing);
  if (!isWithinRoot(root, canonical)) {
    throw new McpToolError('invalid-path', `Path "${file}" resolves outside the project root through a link.`, {
      path: 'file',
      hint: 'Pass a project-relative path inside the project root without links that point outside it.',
    });
  }
  return canonical;
}

/** Resolves a project-relative file path and rejects absolute paths, escapes, and escaping links. */
export function resolveProjectFilePath(projectRoot: string, file: string): ProjectFilePath {
  if (typeof file !== 'string') {
    throw new McpToolError('invalid-path', 'File path must be a string.', {
      path: 'file',
      hint: 'Pass a project-relative file path such as "scenes/main.json".',
    });
  }
  const raw = file.trim();
  if (raw.length === 0) {
    throw new McpToolError('invalid-path', 'File path must not be empty.', {
      path: 'file',
      hint: 'Pass a project-relative file path such as "scenes/main.json".',
    });
  }
  if (raw.includes('\0')) {
    throw new McpToolError('invalid-path', 'File path must not contain null characters.', { path: 'file' });
  }
  if (isAbsolute(raw) || raw.startsWith('/') || raw.startsWith('\\') || /^[A-Za-z]:/u.test(raw)) {
    throw new McpToolError('invalid-path', `Path "${file}" must be relative to the project root.`, {
      path: 'file',
      hint: 'Pass a project-relative path inside the project root.',
    });
  }
  const absolute = resolve(projectRoot, raw);
  const rel = relative(projectRoot, absolute);
  if (rel.length === 0 || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new McpToolError('invalid-path', `Path "${file}" must stay inside the project root.`, {
      path: 'file',
      hint: 'Pass a project-relative path inside the project root.',
    });
  }
  resolveRealTarget(projectRoot, absolute, file);
  return { absolute, display: rel.split(sep).join('/') };
}

/** Resolves a scene write destination and rejects non-JSON, protected, and dependency paths. */
export function resolveSceneWritePath(projectRoot: string, file: string): ProjectFilePath {
  const path = resolveProjectFilePath(projectRoot, file);
  const segments = path.display.toLowerCase().split('/');
  const base = segments[segments.length - 1] ?? '';
  if (!base.endsWith('.json')) {
    throw new McpToolError('protected-path', `Refusing to write "${path.display}": scene writes must target a .json file.`, {
      path: 'file',
      hint: 'Pass a project-relative scene file path such as "scenes/main.json".',
    });
  }
  if (BLOCKED_WRITE_SEGMENTS.some((segment) => segments.includes(segment)) || PROTECTED_SCENE_BASENAMES.has(base) || PROTECTED_JSON_PATTERN.test(base)) {
    throw new McpToolError('protected-path', `Refusing to write protected file "${path.display}".`, {
      path: 'file',
      hint: 'Choose a scene file path such as "scenes/main.json". Configuration, package, TypeScript, and dependency files are never written.',
    });
  }
  return path;
}

/** True when a project-relative file exists. Rejects paths outside the project root. */
export function projectFileExists(projectRoot: string, file: string): boolean {
  return existsSync(resolveProjectFilePath(projectRoot, file).absolute);
}

/** Reads a UTF-8 text file inside the project root. */
export function readProjectTextFile(projectRoot: string, file: string): { readonly path: ProjectFilePath; readonly text: string } {
  return readSceneInputFile(projectRoot, file);
}

/** Writes a UTF-8 text file atomically inside the project root. */
export function writeProjectTextFile(projectRoot: string, file: string, content: string): ProjectFilePath {
  const path = resolveProjectFilePath(projectRoot, file);
  const temp = `${path.absolute}.${String(process.pid)}.${String(Date.now())}.tmp`;
  try {
    mkdirSync(dirname(path.absolute), { recursive: true });
    writeFileSync(temp, content, 'utf8');
    renameSync(temp, path.absolute);
  } catch (error) {
    try {
      rmSync(temp, { force: true });
    } catch {
      // Ignore cleanup failures; the original write error is reported.
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new McpToolError('io-error', `Cannot write "${path.display}": ${message}`, {
      path: 'file',
      hint: 'Check directory permissions and the target path.',
    });
  }
  return path;
}

/** Validates a scene document or JSON text with the engine scene validator. */
export async function validateSceneValue(value: unknown): Promise<SceneValidationReport> {
  try {
    const module = await loadSceneValidation();
    return module.validateSceneDocument(value);
  } catch (error) {
    if (error instanceof SceneValidatorUnavailableError) {
      throw new McpToolError('scene-validator-unavailable', error.message, {
        hint: 'Install the required "three" peer dependency for this Nexus3D version, then retry.',
      });
    }
    throw error;
  }
}

/** Serializes a scene document with stable two-space indentation and a trailing newline. */
export function serializeSceneText(document: Record<string, unknown>): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}

/**
 * Applies partial changes to a cloned scene document and returns the new document
 * with a change report. The input is never modified. Document content is checked
 * by preflight rules; callers validate the result with the engine scene validator.
 */
export function applySceneDocumentChanges(document: Record<string, unknown>, changes: unknown): ApplySceneChangesResult {
  try {
    const next = cloneJson(document);
    const record = asRecord(changes);
    if (record === null) invalid('changes', 'changes must be an object.', 'Pass a change set object.');
    const keys = Object.keys(record).filter((key) => record[key] !== undefined);
    if (keys.length === 0) {
      invalid('changes', 'Change set is empty.', `Pass at least one of: ${CHANGE_KEYS.join(', ')}.`);
    }
    assertKnownKeys(record, CHANGE_KEYS, 'changes');

    const report = {
      nameChanged: false,
      backgroundChanged: false,
      environmentChanged: false,
      renderingChanged: false,
      cameras: { updated: [] as string[], activeCameraId: null as string | null },
      lights: { added: [] as string[], updated: [] as string[], removed: [] as string[] },
      objects: {
        added: [] as string[],
        updated: [] as string[],
        replacedMaterial: [] as string[],
        duplicated: [] as SceneChangeDuplicatedObject[],
        removed: [] as string[],
      },
    };

    if (record.name !== undefined) {
      const name = record.name;
      if (typeof name !== 'string' || name.trim().length === 0) {
        invalid('changes.name', 'changes.name must be a non-empty string.', 'Pass a non-empty scene name.');
      }
      next.name = name.trim();
      report.nameChanged = true;
    }

    if (record.background !== undefined) {
      const background = record.background;
      if (background !== null && typeof background !== 'string' && !(typeof background === 'number' && Number.isFinite(background))) {
        invalid('changes.background', 'changes.background must be a color string, a finite number, or null.', 'Pass a color such as "#101820" or null to clear the background.');
      }
      next.background = cloneJson(background);
      report.backgroundChanged = true;
    }

    if (record.environment !== undefined) {
      if (record.environment === null) {
        next.environment = null;
      } else {
        const patch = requireSection(record, 'environment');
        assertKnownKeys(patch, ENVIRONMENT_CHANGE_KEYS, 'changes.environment');
        const provided = Object.keys(patch).filter((key) => patch[key] !== undefined);
        if (provided.length === 0) {
          invalid('changes.environment', 'changes.environment is empty.', `Pass at least one of: ${ENVIRONMENT_CHANGE_KEYS.join(', ')}.`);
        }
        const base = asRecord(next.environment) ?? { preset: 'studio', textureId: null, intensity: 1, rotation: 0 };
        const merged: Record<string, unknown> = cloneJson(base);
        for (const key of ENVIRONMENT_CHANGE_KEYS) {
          if (patch[key] !== undefined) merged[key] = cloneJson(patch[key]);
        }
        if (patch.preset !== undefined && patch.preset !== null && patch.textureId === undefined) {
          merged.textureId = null;
        }
        if (patch.textureId !== undefined && patch.textureId !== null && patch.preset === undefined) {
          merged.preset = null;
        }
        next.environment = merged;
      }
      report.environmentChanged = true;
    }

    if (record.rendering !== undefined) {
      const rendering = requireSection(record, 'rendering');
      assertKnownKeys(rendering, RENDERING_CHANGE_KEYS, 'changes.rendering');
      const toneMapping = rendering.toneMapping;
      const pipeline = rendering.pipeline;
      if (toneMapping === undefined && pipeline === undefined) {
        invalid('changes.rendering', 'changes.rendering is empty.', 'Pass toneMapping and/or pipeline.');
      }
      const base = asRecord(next.rendering) ?? {};
      const merged: Record<string, unknown> = cloneJson(base);
      if (toneMapping !== undefined) merged.toneMapping = mergePlain(base.toneMapping, toneMapping, 'changes.rendering.toneMapping');
      if (pipeline !== undefined) merged.pipeline = mergePlain(base.pipeline, pipeline, 'changes.rendering.pipeline');
      next.rendering = merged;
      report.renderingChanged = true;
    }

    if (record.cameras !== undefined) {
      const section = requireSection(record, 'cameras');
      assertKnownKeys(section, CAMERA_CHANGE_KEYS, 'changes.cameras');
      const updateEntries = readArrayField(section, 'update', 'changes.cameras');
      if (updateEntries.length === 0 && section.setActive === undefined) {
        invalid('changes.cameras', 'changes.cameras is empty.', 'Pass update entries and/or setActive.');
      }
      const cameras = documentArray(next, 'cameras');
      const seen = new Set<string>();
      updateEntries.forEach((raw, index) => {
        const path = `changes.cameras.update[${String(index)}]`;
        const update = asRecord(raw);
        if (update === null) invalid(path, `${path} must be an object.`, 'Pass a camera update object.');
        const id = readId(update, path);
        if (seen.has(id)) invalid(`${path}.id`, `Camera "${id}" is updated more than once.`, 'Pass one update per camera id.');
        seen.add(id);
        assertKnownKeys(update, CAMERA_UPDATE_KEYS, path);
        const target = cameras.find((entry) => entry.id === id);
        if (target === undefined) {
          invalid(`${path}.id`, `Camera "${id}" was not found in this scene.`, 'Use a camera id from the scene document.');
        }
        applyFields(target, update);
        report.cameras.updated.push(id);
      });
      if (section.setActive !== undefined) {
        if (typeof section.setActive !== 'string' || section.setActive.trim().length === 0) {
          invalid('changes.cameras.setActive', 'changes.cameras.setActive must be a non-empty camera id.', 'Pass an existing camera id.');
        }
        if (!cameras.some((entry) => entry.id === section.setActive)) {
          invalid('changes.cameras.setActive', `Camera "${section.setActive}" was not found in this scene.`, 'Use a camera id from the scene document.');
        }
        next.activeCameraId = section.setActive;
      }
      report.cameras.activeCameraId = typeof next.activeCameraId === 'string' ? next.activeCameraId : null;
    }

    if (record.lights !== undefined) {
      const section = requireSection(record, 'lights');
      assertKnownKeys(section, LIGHT_CHANGE_KEYS, 'changes.lights');
      const addEntries = readArrayField(section, 'add', 'changes.lights');
      const updateEntries = readArrayField(section, 'update', 'changes.lights');
      const removeEntries = readArrayField(section, 'remove', 'changes.lights');
      if (addEntries.length === 0 && updateEntries.length === 0 && removeEntries.length === 0) {
        invalid('changes.lights', 'changes.lights is empty.', 'Pass add, update, and/or remove entries.');
      }
      const lights = documentArray(next, 'lights');
      const taken = allDocumentIds(next);
      addEntries.forEach((raw, index) => {
        const path = `changes.lights.add[${String(index)}]`;
        const entry = asRecord(raw);
        if (entry === null) invalid(path, `${path} must be an object.`, 'Pass a light document entry.');
        assertKnownKeys(entry, LIGHT_DOCUMENT_FIELDS, path);
        if (typeof entry.type !== 'string' || !(LIGHT_TYPES as readonly string[]).includes(entry.type)) {
          invalid(`${path}.type`, `${path}.type must be one of: ${LIGHT_TYPES.join(', ')}.`, 'Pass a supported light type.');
        }
        let id: string;
        if (entry.id !== undefined) {
          if (typeof entry.id !== 'string' || entry.id.trim().length === 0) {
            invalid(`${path}.id`, `${path}.id must be a non-empty string.`, 'Omit id to generate a unique id.');
          }
          if (taken.has(entry.id)) {
            invalid(`${path}.id`, `Id "${entry.id}" is already used in this scene document.`, 'Omit id to generate a unique id.');
          }
          id = entry.id;
        } else {
          id = nextGeneratedId('light-', taken);
        }
        const name = entry.name === undefined ? defaultName('Light', id, lights.length + 1) : readName(entry, path);
        const added: Record<string, unknown> = { ...cloneJson(entry), id, name };
        if (added.intensity === undefined) added.intensity = 1;
        taken.add(id);
        lights.push(added);
        report.lights.added.push(id);
      });
      const seenUpdates = new Set<string>();
      updateEntries.forEach((raw, index) => {
        const path = `changes.lights.update[${String(index)}]`;
        const update = asRecord(raw);
        if (update === null) invalid(path, `${path} must be an object.`, 'Pass a light update object.');
        const id = readId(update, path);
        if (seenUpdates.has(id)) invalid(`${path}.id`, `Light "${id}" is updated more than once.`, 'Pass one update per light id.');
        seenUpdates.add(id);
        if (update.type !== undefined) {
          invalid(`${path}.type`, 'A light update cannot change the light type.', 'Remove the light and add a new light instead.');
        }
        assertKnownKeys(update, LIGHT_UPDATE_KEYS, path);
        const target = lights.find((entry) => entry.id === id);
        if (target === undefined) {
          invalid(`${path}.id`, `Light "${id}" was not found in this scene.`, 'Use a light id from the scene document or add a light first.');
        }
        applyFields(target, update);
        report.lights.updated.push(id);
      });
      const seenRemoves = new Set<string>();
      removeEntries.forEach((raw, index) => {
        const path = `changes.lights.remove[${String(index)}]`;
        if (typeof raw !== 'string' || raw.trim().length === 0) {
          invalid(path, `${path} must be a non-empty light id string.`, 'Pass a light id.');
        }
        if (seenRemoves.has(raw)) {
          invalid(path, `Light "${raw}" is removed more than once.`, 'Pass one remove entry per light id.');
        }
        seenRemoves.add(raw);
        const position = lights.findIndex((entry) => entry.id === raw);
        if (position === -1) {
          invalid(path, `Light "${raw}" was not found in this scene.`, 'Use a light id from the scene document or add a light first.');
        }
        lights.splice(position, 1);
        report.lights.removed.push(raw);
      });
    }

    if (record.objects !== undefined) {
      const section = requireSection(record, 'objects');
      assertKnownKeys(section, OBJECT_CHANGE_KEYS, 'changes.objects');
      const addEntries = readArrayField(section, 'add', 'changes.objects');
      const updateEntries = readArrayField(section, 'update', 'changes.objects');
      const replaceEntries = readArrayField(section, 'replaceMaterial', 'changes.objects');
      const duplicateEntries = readArrayField(section, 'duplicate', 'changes.objects');
      const removeEntries = readArrayField(section, 'remove', 'changes.objects');
      if (
        addEntries.length === 0 &&
        updateEntries.length === 0 &&
        replaceEntries.length === 0 &&
        duplicateEntries.length === 0 &&
        removeEntries.length === 0
      ) {
        invalid('changes.objects', 'changes.objects is empty.', 'Pass add, update, replaceMaterial, duplicate, and/or remove entries.');
      }
      const objects = documentArray(next, 'objects');
      const materialIds = materialIdsOf(next);
      const taken = allDocumentIds(next);
      addEntries.forEach((raw, index) => {
        const path = `changes.objects.add[${String(index)}]`;
        const entry = asRecord(raw);
        if (entry === null) invalid(path, `${path} must be an object.`, 'Pass an object document entry.');
        assertKnownKeys(entry, OBJECT_DOCUMENT_FIELDS, path);
        const geometry = asRecord(entry.geometry);
        if (geometry === null) {
          invalid(`${path}.geometry`, `${path}.geometry is required and must be an object.`, 'Pass geometry such as { "type": "box", "width": 1, "height": 1, "depth": 1 }.');
        }
        if (typeof entry.materialId !== 'string' || entry.materialId.trim().length === 0) {
          invalid(`${path}.materialId`, `${path}.materialId is required and must be a material resource id.`, 'Pass an id from resources.materials.');
        }
        if (!materialIds.has(entry.materialId)) {
          invalid(`${path}.materialId`, `Material "${entry.materialId}" is not defined in resources.materials.`, 'Pass an id from resources.materials.');
        }
        let id: string;
        if (entry.id !== undefined) {
          if (typeof entry.id !== 'string' || entry.id.trim().length === 0) {
            invalid(`${path}.id`, `${path}.id must be a non-empty string.`, 'Omit id to generate a unique id.');
          }
          if (taken.has(entry.id)) {
            invalid(`${path}.id`, `Id "${entry.id}" is already used in this scene document.`, 'Omit id to generate a unique id.');
          }
          id = entry.id;
        } else {
          id = nextGeneratedId('object-', taken);
        }
        const name = entry.name === undefined ? defaultName('Object', id, objects.length + 1) : readName(entry, path);
        const added: Record<string, unknown> = {
          id,
          name,
          geometry: cloneJson(geometry),
          materialId: entry.materialId,
          position: entry.position === undefined ? [0, 0, 0] : cloneJson(entry.position),
          rotation: entry.rotation === undefined ? [0, 0, 0] : cloneJson(entry.rotation),
          scale: entry.scale === undefined ? [1, 1, 1] : cloneJson(entry.scale),
          castShadow: entry.castShadow === undefined ? true : cloneJson(entry.castShadow),
          receiveShadow: entry.receiveShadow === undefined ? true : cloneJson(entry.receiveShadow),
          visible: entry.visible === undefined ? true : cloneJson(entry.visible),
        };
        taken.add(id);
        objects.push(added);
        report.objects.added.push(id);
      });
      const seenUpdates = new Set<string>();
      updateEntries.forEach((raw, index) => {
        const path = `changes.objects.update[${String(index)}]`;
        const update = asRecord(raw);
        if (update === null) invalid(path, `${path} must be an object.`, 'Pass an object update.');
        const id = readId(update, path);
        if (seenUpdates.has(id)) invalid(`${path}.id`, `Object "${id}" is updated more than once.`, 'Pass one update per object id.');
        seenUpdates.add(id);
        if (update.materialId !== undefined) {
          invalid(`${path}.materialId`, 'An object update cannot change materialId.', 'Use changes.objects.replaceMaterial to change the material.');
        }
        assertKnownKeys(update, OBJECT_UPDATE_KEYS, path);
        const target = objects.find((entry) => entry.id === id);
        if (target === undefined) {
          invalid(`${path}.id`, `Object "${id}" was not found in this scene.`, 'Use an object id from the scene document or add an object first.');
        }
        applyFields(target, update);
        report.objects.updated.push(id);
      });
      replaceEntries.forEach((raw, index) => {
        const path = `changes.objects.replaceMaterial[${String(index)}]`;
        const entry = asRecord(raw);
        if (entry === null) invalid(path, `${path} must be an object.`, 'Pass { "id": "<object id>", "materialId": "<material id>" }.');
        assertKnownKeys(entry, OBJECT_REPLACE_MATERIAL_KEYS, path);
        const id = readId(entry, path);
        if (typeof entry.materialId !== 'string' || entry.materialId.trim().length === 0) {
          invalid(`${path}.materialId`, `${path}.materialId is required and must be a material resource id.`, 'Pass an id from resources.materials.');
        }
        if (!materialIds.has(entry.materialId)) {
          invalid(`${path}.materialId`, `Material "${entry.materialId}" is not defined in resources.materials.`, 'Pass an id from resources.materials.');
        }
        const target = objects.find((object) => object.id === id);
        if (target === undefined) {
          invalid(`${path}.id`, `Object "${id}" was not found in this scene.`, 'Use an object id from the scene document or add an object first.');
        }
        target.materialId = entry.materialId;
        report.objects.replacedMaterial.push(id);
      });
      duplicateEntries.forEach((raw, index) => {
        const path = `changes.objects.duplicate[${String(index)}]`;
        const entry = asRecord(raw);
        if (entry === null) invalid(path, `${path} must be an object.`, 'Pass { "id": "<object id>" } with optional overrides.');
        assertKnownKeys(entry, OBJECT_DUPLICATE_KEYS, path);
        const sourceId = readId(entry, path);
        const source = objects.find((object) => object.id === sourceId);
        if (source === undefined) {
          invalid(`${path}.id`, `Object "${sourceId}" was not found in this scene.`, 'Use an object id from the scene document or add an object first.');
        }
        let newId: string;
        if (entry.newId !== undefined) {
          if (typeof entry.newId !== 'string' || entry.newId.trim().length === 0) {
            invalid(`${path}.newId`, `${path}.newId must be a non-empty string.`, 'Omit newId to generate a unique id.');
          }
          if (taken.has(entry.newId)) {
            invalid(`${path}.newId`, `Id "${entry.newId}" is already used in this scene document.`, 'Omit newId to generate a unique id or pass an unused id.');
          }
          newId = entry.newId;
        } else {
          newId = uniqueCopyId(sourceId, taken);
        }
        const sourceName = typeof source.name === 'string' && source.name.length > 0 ? source.name : sourceId;
        const name = entry.name === undefined ? `${sourceName} copy` : readName(entry, path);
        const copy: Record<string, unknown> = cloneJson(source);
        copy.id = newId;
        copy.name = name;
        for (const field of ['position', 'rotation', 'scale'] as const) {
          if (entry[field] !== undefined) copy[field] = cloneJson(entry[field]);
        }
        taken.add(newId);
        objects.push(copy);
        report.objects.duplicated.push({ sourceId, objectId: newId, name });
      });
      const lods = recordList(next.lods);
      const seenRemoves = new Set<string>();
      removeEntries.forEach((raw, index) => {
        const path = `changes.objects.remove[${String(index)}]`;
        if (typeof raw !== 'string' || raw.trim().length === 0) {
          invalid(path, `${path} must be a non-empty object id string.`, 'Pass an object id.');
        }
        if (seenRemoves.has(raw)) {
          invalid(path, `Object "${raw}" is removed more than once.`, 'Pass one remove entry per object id.');
        }
        seenRemoves.add(raw);
        const position = objects.findIndex((entry) => entry.id === raw);
        if (position === -1) {
          invalid(path, `Object "${raw}" was not found in this scene.`, 'Use an object id from the scene document or add an object first.');
        }
        const lodGroup = lods.find((lod) => recordList(lod.levels).some((level) => level.objectId === raw));
        if (lodGroup !== undefined) {
          const lodId = typeof lodGroup.id === 'string' ? lodGroup.id : '?';
          invalid(path, `Object "${raw}" is used by LOD group "${lodId}".`, 'Remove the object from the LOD group before removing the object.');
        }
        objects.splice(position, 1);
        report.objects.removed.push(raw);
      });
    }

    return { ok: true, document: next, report };
  } catch (error) {
    if (error instanceof ChangeFailure) return { ok: false, issues: [error.issue] };
    throw error;
  }
}
