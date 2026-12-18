import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { diagnostic } from './diagnostics.js';
import type { CliDiagnostic } from './diagnostics.js';

/** Project configuration file name supported by the CLI. */
export const CONFIG_FILE_NAME = 'nexus3d.config.json';

/** Build command configuration. */
export interface ProjectBuildConfig {
  /** Shell command run by `nexus3d build`. */
  readonly command: string;
}

/** Resolved project configuration with defaults applied. */
export interface ResolvedProjectConfig {
  /** Entry source file relative to the project root, or null. */
  readonly entry: string | null;
  /** Configured source paths/files, or null to use the default `src` directory. */
  readonly source: readonly string[] | null;
  /** Scene document paths relative to the project root. */
  readonly scenes: readonly string[];
  /** Asset files or directories relative to the project root. */
  readonly assets: readonly string[];
  /** Build configuration, or null. */
  readonly build: ProjectBuildConfig | null;
}

/** Result of loading the optional project configuration file. */
export interface LoadedProjectConfig {
  /** True when `nexus3d.config.json` exists. */
  readonly exists: boolean;
  /** Relative file name, or null when the file is absent. */
  readonly file: string | null;
  /** Absolute path of the configuration file candidate. */
  readonly absolutePath: string;
  /** Declared schema version, or null when absent or invalid. */
  readonly schemaVersion: string | null;
  /** Resolved configuration values. Invalid fields fall back to defaults. */
  readonly config: ResolvedProjectConfig;
  /** Configuration diagnostics. */
  readonly diagnostics: readonly CliDiagnostic[];
}

/** Creates an empty configuration with defaults. */
export function emptyProjectConfig(): ResolvedProjectConfig {
  return { entry: null, source: null, scenes: [], assets: [], build: null };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeRelativePath(root: string, raw: string): { readonly value: string } | { readonly error: string } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { error: 'must be a non-empty relative path.' };
  if (isAbsolute(trimmed) || trimmed.startsWith('/') || trimmed.startsWith('\\') || /^[A-Za-z]:[\\/]/.test(trimmed)) {
    return { error: 'must be a relative path inside the project root.' };
  }
  const absolute = resolve(root, trimmed);
  const relativePath = relative(root, absolute);
  if (
    relativePath.length === 0 ||
    relativePath === '..' ||
    relativePath.startsWith(`..${sep}`) ||
    isAbsolute(relativePath)
  ) {
    return { error: 'must stay inside the project root.' };
  }
  return { value: relativePath.split(sep).join('/') };
}

/** Resolves a project-relative POSIX path to an absolute file system path. */
export function resolveProjectPath(projectRoot: string, relativePath: string): string {
  return resolve(projectRoot, ...relativePath.split('/'));
}

function readPathList(
  root: string,
  field: 'source' | 'scenes' | 'assets',
  value: unknown,
  configFile: string,
  diagnostics: CliDiagnostic[],
): readonly string[] | null {
  if (!Array.isArray(value)) {
    diagnostics.push(
      diagnostic('CLI_CONFIG_FIELD', `${field} must be an array of relative paths.`, {
        file: configFile,
        path: field,
        hint: 'Use a JSON array of paths relative to the project root.',
      }),
    );
    return null;
  }
  const result: string[] = [];
  const seen = new Set<string>();
  value.forEach((entry, index) => {
    const fieldPath = `${field}[${String(index)}]`;
    if (typeof entry !== 'string') {
      diagnostics.push(
        diagnostic('CLI_CONFIG_FIELD', `${fieldPath} must be a string.`, {
          file: configFile,
          path: fieldPath,
          hint: 'Use relative paths as strings.',
        }),
      );
      return;
    }
    const normalized = normalizeRelativePath(root, entry);
    if ('error' in normalized) {
      diagnostics.push(
        diagnostic('CLI_CONFIG_FIELD', `${fieldPath} "${entry}" ${normalized.error}`, {
          file: configFile,
          path: fieldPath,
          hint: 'Use a relative path inside the project root.',
        }),
      );
      return;
    }
    if (seen.has(normalized.value)) {
      diagnostics.push(
        diagnostic('CLI_CONFIG_FIELD', `Duplicate path "${normalized.value}" in ${field}.`, {
          file: configFile,
          path: fieldPath,
          hint: 'Remove the repeated path.',
        }),
      );
      return;
    }
    seen.add(normalized.value);
    result.push(normalized.value);
  });
  return result;
}

/** Loads and validates the optional `nexus3d.config.json` file. Never throws for file content. */
export function loadProjectConfig(projectRoot: string): LoadedProjectConfig {
  const absolutePath = resolve(projectRoot, CONFIG_FILE_NAME);
  const diagnostics: CliDiagnostic[] = [];
  const defaults = emptyProjectConfig();
  if (!existsSync(absolutePath)) {
    return {
      exists: false,
      file: null,
      absolutePath,
      schemaVersion: null,
      config: defaults,
      diagnostics,
    };
  }
  let text: string;
  try {
    text = readFileSync(absolutePath, 'utf8');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    diagnostics.push(
      diagnostic('CLI_CONFIG_INVALID', `Cannot read ${CONFIG_FILE_NAME}: ${message}`, {
        file: CONFIG_FILE_NAME,
        hint: 'Check file permissions and read the file again.',
      }),
    );
    return { exists: true, file: CONFIG_FILE_NAME, absolutePath, schemaVersion: null, config: defaults, diagnostics };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    diagnostics.push(
      diagnostic('CLI_CONFIG_INVALID', `${CONFIG_FILE_NAME} is not valid JSON: ${message}`, {
        file: CONFIG_FILE_NAME,
        hint: 'Fix the JSON syntax or remove the file to use defaults.',
      }),
    );
    return { exists: true, file: CONFIG_FILE_NAME, absolutePath, schemaVersion: null, config: defaults, diagnostics };
  }
  if (!isRecord(parsed)) {
    diagnostics.push(
      diagnostic('CLI_CONFIG_INVALID', `${CONFIG_FILE_NAME} must contain a JSON object.`, {
        file: CONFIG_FILE_NAME,
        hint: 'Use an object with a schemaVersion field and optional project fields.',
      }),
    );
    return { exists: true, file: CONFIG_FILE_NAME, absolutePath, schemaVersion: null, config: defaults, diagnostics };
  }

  const knownFields = new Set(['schemaVersion', 'entry', 'source', 'scenes', 'assets', 'build']);
  for (const key of Object.keys(parsed)) {
    if (!knownFields.has(key)) {
      diagnostics.push(
        diagnostic('CLI_CONFIG_FIELD', `Unknown field "${key}" in ${CONFIG_FILE_NAME}.`, {
          file: CONFIG_FILE_NAME,
          path: key,
          hint: `Supported fields: ${[...knownFields].join(', ')}.`,
        }),
      );
    }
  }

  let schemaVersion: string | null = null;
  if (parsed.schemaVersion !== '1.0') {
    diagnostics.push(
      diagnostic('CLI_CONFIG_FIELD', 'schemaVersion must be "1.0".', {
        file: CONFIG_FILE_NAME,
        path: 'schemaVersion',
        hint: 'Set "schemaVersion": "1.0" in the configuration file.',
      }),
    );
  } else {
    schemaVersion = '1.0';
  }

  let entry: string | null = null;
  if (parsed.entry !== undefined) {
    if (typeof parsed.entry !== 'string') {
      diagnostics.push(
        diagnostic('CLI_CONFIG_FIELD', 'entry must be a non-empty relative path string.', {
          file: CONFIG_FILE_NAME,
          path: 'entry',
          hint: 'Set entry to a source file such as "src/main.ts".',
        }),
      );
    } else {
      const normalized = normalizeRelativePath(projectRoot, parsed.entry);
      if ('error' in normalized) {
        diagnostics.push(
          diagnostic('CLI_CONFIG_FIELD', `entry "${parsed.entry}" ${normalized.error}`, {
            file: CONFIG_FILE_NAME,
            path: 'entry',
            hint: 'Set entry to a relative file path inside the project root.',
          }),
        );
      } else {
        entry = normalized.value;
      }
    }
  }

  let source: readonly string[] | null = null;
  if (parsed.source !== undefined) {
    source = readPathList(projectRoot, 'source', parsed.source, CONFIG_FILE_NAME, diagnostics);
  }

  const scenes = parsed.scenes === undefined
    ? []
    : readPathList(projectRoot, 'scenes', parsed.scenes, CONFIG_FILE_NAME, diagnostics) ?? [];
  const assets = parsed.assets === undefined
    ? []
    : readPathList(projectRoot, 'assets', parsed.assets, CONFIG_FILE_NAME, diagnostics) ?? [];

  let build: ProjectBuildConfig | null = null;
  if (parsed.build !== undefined) {
    if (!isRecord(parsed.build)) {
      diagnostics.push(
        diagnostic('CLI_CONFIG_FIELD', 'build must be an object with a command string.', {
          file: CONFIG_FILE_NAME,
          path: 'build',
          hint: 'Set build to { "command": "npm run build" }.',
        }),
      );
    } else {
      for (const key of Object.keys(parsed.build)) {
        if (key !== 'command') {
          diagnostics.push(
            diagnostic('CLI_CONFIG_FIELD', `Unknown field "build.${key}".`, {
              file: CONFIG_FILE_NAME,
              path: `build.${key}`,
              hint: 'Only build.command is supported.',
            }),
          );
        }
      }
      if (typeof parsed.build.command !== 'string' || parsed.build.command.trim().length === 0) {
        diagnostics.push(
          diagnostic('CLI_CONFIG_FIELD', 'build.command must be a non-empty string.', {
            file: CONFIG_FILE_NAME,
            path: 'build.command',
            hint: 'Set build.command, for example "npm run build".',
          }),
        );
      } else {
        build = { command: parsed.build.command.trim() };
      }
    }
  }

  return {
    exists: true,
    file: CONFIG_FILE_NAME,
    absolutePath,
    schemaVersion,
    config: { entry, source, scenes, assets, build },
    diagnostics,
  };
}
