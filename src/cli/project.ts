import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApiMaps, loadApiMetadata } from './api.js';
import type { ApiMaps, ApiMetadata, ApiEntryPoint } from './api.js';
import { diagnostic } from './diagnostics.js';
import type { CliDiagnostic } from './diagnostics.js';
import { versionSatisfies } from './semver.js';

/** Parsed package.json fields used by the CLI. */
export interface PackageJsonData {
  readonly name?: string;
  readonly version?: string;
  readonly type?: string;
  readonly private?: boolean;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
  readonly engines?: Readonly<Record<string, string>>;
  readonly scripts?: Readonly<Record<string, string>>;
  readonly exports?: Readonly<Record<string, unknown>>;
  readonly bin?: Readonly<Record<string, string>> | string;
}

/** Result of loading the project package.json. */
export interface LoadedPackage {
  readonly exists: boolean;
  readonly file: string;
  readonly packageJson: PackageJsonData | null;
  readonly diagnostics: readonly CliDiagnostic[];
}

/** Resolved Nexus3D engine package information. */
export interface EngineInfo {
  readonly root: string;
  readonly source: 'workspace' | 'node_modules' | 'cli';
  readonly displayRoot: string;
  readonly packageJson: PackageJsonData | null;
  readonly version: string | null;
  readonly metadata: ApiMetadata | null;
  readonly metadataVersion: string | null;
  readonly maps: ApiMaps | null;
  readonly subpathMap: ReadonlyMap<string, string | null>;
  readonly peers: {
    readonly required: Readonly<Record<string, string>>;
    readonly optional: Readonly<Record<string, string>>;
  };
  readonly files: {
    readonly indexJs: boolean;
    readonly indexDts: boolean;
    readonly physicsJs: boolean;
    readonly physicsDts: boolean;
  };
  readonly diagnostics: readonly CliDiagnostic[];
}

/** One checked peer dependency. */
export interface PeerCheck {
  readonly name: string;
  readonly required: boolean;
  readonly range: string;
  readonly installed: boolean;
  readonly version: string | null;
  readonly satisfied: boolean | null;
}

/** Result of peer dependency checks. */
export interface PeerCheckResult {
  readonly checks: readonly PeerCheck[];
  readonly diagnostics: readonly CliDiagnostic[];
}

/** Engine resolution result for a project. */
export interface ProjectEngineResolution {
  readonly engine: EngineInfo | null;
  readonly diagnostics: readonly CliDiagnostic[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stringRecord(value: unknown): Record<string, string> | null {
  if (!isRecord(value)) return null;
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== 'string') return null;
    result[key] = entry;
  }
  return result;
}

/** Finds the package root that contains the running CLI module. */
export function findOwnPackageRoot(): string {
  let current = dirname(fileURLToPath(import.meta.url));
  for (let depth = 0; depth < 8; depth += 1) {
    const packagePath = resolve(current, 'package.json');
    if (existsSync(packagePath)) {
      try {
        const parsed = JSON.parse(readFileSync(packagePath, 'utf8')) as unknown;
        if (isRecord(parsed) && parsed.name === 'nexus3d') return current;
      } catch {
        // Continue searching above malformed package files.
      }
    }
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return dirname(dirname(fileURLToPath(import.meta.url)));
}

/** Reads the CLI package name and version from the owning nexus3d package. */
export function readOwnPackage(ownRoot: string): { readonly name: string; readonly version: string } {
  const packagePath = resolve(ownRoot, 'package.json');
  try {
    const parsed = JSON.parse(readFileSync(packagePath, 'utf8')) as unknown;
    if (isRecord(parsed)) {
      const name = typeof parsed.name === 'string' ? parsed.name : 'nexus3d';
      const version = typeof parsed.version === 'string' ? parsed.version : '0.0.0';
      return { name, version };
    }
  } catch {
    // Fall back to a stable placeholder when the package file is unreadable.
  }
  return { name: 'nexus3d', version: '0.0.0' };
}

/** True when `path` is the entry file that started the current Node process. */
export function isCliEntryPoint(moduleUrl: string): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return realpathSync(resolve(entry)) === realpathSync(fileURLToPath(moduleUrl));
  } catch {
    return resolve(entry) === fileURLToPath(moduleUrl);
  }
}

function sanitizePackage(
  raw: Record<string, unknown>,
  displayFile: string,
  diagnostics: CliDiagnostic[],
): PackageJsonData {
  const packageJson: {
    name?: string;
    version?: string;
    type?: string;
    private?: boolean;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
    engines?: Record<string, string>;
    scripts?: Record<string, string>;
    exports?: Record<string, unknown>;
    bin?: Record<string, string> | string;
  } = {};

  if (raw.name !== undefined) {
    if (typeof raw.name === 'string') packageJson.name = raw.name;
    else {
      diagnostics.push(
        diagnostic('CLI_PACKAGE_INVALID', 'package.json field "name" must be a string.', {
          file: displayFile,
          path: 'name',
          hint: 'Fix the package.json field.',
        }),
      );
    }
  }
  if (raw.version !== undefined) {
    if (typeof raw.version === 'string') packageJson.version = raw.version;
    else {
      diagnostics.push(
        diagnostic('CLI_PACKAGE_INVALID', 'package.json field "version" must be a string.', {
          file: displayFile,
          path: 'version',
          hint: 'Fix the package.json field.',
        }),
      );
    }
  }
  if (raw.type !== undefined) {
    if (typeof raw.type === 'string') packageJson.type = raw.type;
    else {
      diagnostics.push(
        diagnostic('CLI_PACKAGE_INVALID', 'package.json field "type" must be a string.', {
          file: displayFile,
          path: 'type',
          hint: 'Use "module" or "commonjs".',
        }),
      );
    }
  }
  if (typeof raw.private === 'boolean') packageJson.private = raw.private;

  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const) {
    if (raw[field] === undefined) continue;
    const record = stringRecord(raw[field]);
    if (record === null) {
      diagnostics.push(
        diagnostic('CLI_PACKAGE_INVALID', `package.json field "${field}" must be an object of version strings.`, {
          file: displayFile,
          path: field,
          hint: 'Fix the dependency map in package.json.',
        }),
      );
    } else {
      packageJson[field] = record;
    }
  }
  for (const field of ['engines', 'scripts'] as const) {
    if (raw[field] === undefined) continue;
    const record = stringRecord(raw[field]);
    if (record === null) {
      diagnostics.push(
        diagnostic('CLI_PACKAGE_INVALID', `package.json field "${field}" must be an object of strings.`, {
          file: displayFile,
          path: field,
          hint: 'Fix the field in package.json.',
        }),
      );
    } else {
      packageJson[field] = record;
    }
  }
  if (raw.exports !== undefined) {
    if (isRecord(raw.exports)) packageJson.exports = raw.exports;
    else if (typeof raw.exports !== 'string') {
      diagnostics.push(
        diagnostic('CLI_PACKAGE_INVALID', 'package.json field "exports" must be an object or string.', {
          file: displayFile,
          path: 'exports',
          hint: 'Fix the exports map in package.json.',
        }),
      );
    }
  }
  if (raw.bin !== undefined) {
    if (typeof raw.bin === 'string') packageJson.bin = raw.bin;
    else {
      const record = stringRecord(raw.bin);
      if (record === null) {
        diagnostics.push(
          diagnostic('CLI_PACKAGE_INVALID', 'package.json field "bin" must be a string or object of strings.', {
            file: displayFile,
            path: 'bin',
            hint: 'Fix the bin field in package.json.',
          }),
        );
      } else {
        packageJson.bin = record;
      }
    }
  }
  return packageJson;
}

/** Loads and validates `package.json` from a directory. Never throws for file content. */
export function loadPackageFile(directory: string, displayFile = 'package.json'): LoadedPackage {
  const absolutePath = resolve(directory, 'package.json');
  const diagnostics: CliDiagnostic[] = [];
  if (!existsSync(absolutePath)) {
    diagnostics.push(
      diagnostic('CLI_PACKAGE_NOT_FOUND', 'Project has no package.json.', {
        file: displayFile,
        hint: 'Run the CLI in a JavaScript or TypeScript project root, or pass --project <dir>.',
      }),
    );
    return { exists: false, file: displayFile, packageJson: null, diagnostics };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(absolutePath, 'utf8')) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    diagnostics.push(
      diagnostic('CLI_PACKAGE_INVALID', `package.json is not valid JSON: ${message}`, {
        file: displayFile,
        hint: 'Fix the JSON syntax in package.json.',
      }),
    );
    return { exists: true, file: displayFile, packageJson: null, diagnostics };
  }
  if (!isRecord(parsed)) {
    diagnostics.push(
      diagnostic('CLI_PACKAGE_INVALID', 'package.json must contain a JSON object.', {
        file: displayFile,
        hint: 'Fix package.json so its root value is an object.',
      }),
    );
    return { exists: true, file: displayFile, packageJson: null, diagnostics };
  }
  const packageJson = sanitizePackage(parsed, displayFile, diagnostics);
  return { exists: true, file: displayFile, packageJson, diagnostics };
}

function packageHasDependency(packageJson: PackageJsonData | null, name: string): boolean {
  if (packageJson === null) return false;
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const) {
    if (packageJson[field]?.[name] !== undefined) return true;
  }
  return false;
}

function buildSubpathMap(
  packageJson: PackageJsonData | null,
  metadata: ApiMetadata | null,
): ReadonlyMap<string, string | null> {
  const map = new Map<string, string | null>();
  const entryPointsBySubpath = new Map<string, ApiEntryPoint>();
  if (metadata !== null) {
    for (const entryPoint of metadata.entryPoints) {
      entryPointsBySubpath.set(entryPoint.subpath, entryPoint);
    }
    for (const entryPoint of metadata.entryPoints) {
      const specifier =
        entryPoint.subpath === '.'
          ? 'nexus3d'
          : `nexus3d/${entryPoint.subpath.replace(/^\.\//, '')}`;
      map.set(specifier, entryPoint.name);
    }
  }
  if (packageJson?.exports !== undefined && isRecord(packageJson.exports)) {
    for (const key of Object.keys(packageJson.exports)) {
      const specifier = key === '.' ? 'nexus3d' : `nexus3d/${key.replace(/^\.\//, '')}`;
      const entryPoint = entryPointsBySubpath.get(key);
      map.set(specifier, entryPoint?.name ?? (key === './api.json' || key === './package.json' ? null : map.get(specifier) ?? key));
    }
  }
  if (!map.has('nexus3d/api.json')) map.set('nexus3d/api.json', null);
  if (!map.has('nexus3d/package.json')) map.set('nexus3d/package.json', null);
  return map;
}

function peersFrom(
  packageJson: PackageJsonData | null,
  metadata: ApiMetadata | null,
): { readonly required: Readonly<Record<string, string>>; readonly optional: Readonly<Record<string, string>> } {
  if (metadata !== null) {
    return {
      required: { ...metadata.compatibility.peerDependencies },
      optional: { ...metadata.compatibility.optionalPeerDependencies },
    };
  }
  return {
    required: { ...(packageJson?.peerDependencies ?? {}) },
    optional: {},
  };
}

function loadEngineAt(
  root: string,
  source: EngineInfo['source'],
  displayRoot: string,
  labelPrefix: string,
): EngineInfo {
  const diagnostics: CliDiagnostic[] = [];
  const packageFile = `${labelPrefix}package.json`;
  let rawPackage: Record<string, unknown> | null = null;
  let packageJson: PackageJsonData | null = null;
  const packagePath = resolve(root, 'package.json');
  if (!existsSync(packagePath)) {
    diagnostics.push(
      diagnostic('CLI_ENGINE_INVALID', 'Nexus3D engine package has no package.json.', {
        file: packageFile,
        hint: 'Reinstall nexus3d or point --project at a valid project.',
      }),
    );
  } else {
    try {
      const parsed = JSON.parse(readFileSync(packagePath, 'utf8')) as unknown;
      if (isRecord(parsed)) {
        rawPackage = parsed;
        packageJson = sanitizePackage(parsed, packageFile, diagnostics);
      } else {
        diagnostics.push(
          diagnostic('CLI_ENGINE_INVALID', 'Nexus3D engine package.json must contain an object.', {
            file: packageFile,
            hint: 'Reinstall nexus3d.',
          }),
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      diagnostics.push(
        diagnostic('CLI_ENGINE_INVALID', `Nexus3D engine package.json is not valid JSON: ${message}`, {
          file: packageFile,
          hint: 'Reinstall nexus3d.',
        }),
      );
    }
  }
  if (rawPackage !== null && rawPackage.name !== 'nexus3d') {
    diagnostics.push(
      diagnostic('CLI_ENGINE_INVALID', `Engine package name must be "nexus3d", got ${JSON.stringify(rawPackage.name)}.`, {
        file: packageFile,
        path: 'name',
        hint: 'Reinstall nexus3d from the official package.',
      }),
    );
  }
  const version = packageJson?.version ?? null;
  if (rawPackage !== null && typeof rawPackage.name === 'string' && rawPackage.name === 'nexus3d' && version === null) {
    diagnostics.push(
      diagnostic('CLI_ENGINE_INVALID', 'Nexus3D engine package.json has no version string.', {
        file: packageFile,
        path: 'version',
        hint: 'Reinstall nexus3d.',
      }),
    );
  }

  const files = {
    indexJs: existsSync(resolve(root, 'dist', 'index.js')),
    indexDts: existsSync(resolve(root, 'dist', 'index.d.ts')),
    physicsJs: existsSync(resolve(root, 'dist', 'physics.js')),
    physicsDts: existsSync(resolve(root, 'dist', 'physics', 'index.d.ts')),
  };
  const missingFiles: string[] = [];
  if (!files.indexJs) missingFiles.push('dist/index.js');
  if (!files.indexDts) missingFiles.push('dist/index.d.ts');
  if (!files.physicsJs) missingFiles.push('dist/physics.js');
  if (!files.physicsDts) missingFiles.push('dist/physics/index.d.ts');
  if (missingFiles.length > 0) {
    diagnostics.push(
      diagnostic('CLI_ENGINE_BUILD_MISSING', `Nexus3D engine build files are missing: ${missingFiles.join(', ')}.`, {
        file: `${labelPrefix}${missingFiles[0] ?? 'dist'}`,
        hint: 'Run "npm run build:lib" in the nexus3d package.',
      }),
    );
  }

  const loadedMetadata = loadApiMetadata(
    resolve(root, 'nexus3d-api.json'),
    `${labelPrefix}nexus3d-api.json`,
    version ?? undefined,
  );
  diagnostics.push(...loadedMetadata.diagnostics);
  const metadata = loadedMetadata.metadata;
  const maps = metadata === null ? null : buildApiMaps(metadata);
  return {
    root,
    source,
    displayRoot,
    packageJson,
    version,
    metadata,
    metadataVersion: metadata?.package.version ?? null,
    maps,
    subpathMap: buildSubpathMap(packageJson, metadata),
    peers: peersFrom(packageJson, metadata),
    files,
    diagnostics,
  };
}

/** Loads the Nexus3D engine bundled with the running CLI package. */
export function loadOwnEngine(ownRoot: string): EngineInfo {
  return loadEngineAt(ownRoot, 'cli', '.', '');
}

/** Resolves the Nexus3D engine used by a project: its checkout or node_modules install. */
export function resolveProjectEngine(
  projectRoot: string,
  projectPackage: PackageJsonData | null,
): ProjectEngineResolution {
  if (projectPackage?.name === 'nexus3d') {
    const engine = loadEngineAt(projectRoot, 'workspace', '.', '');
    return { engine, diagnostics: engine.diagnostics };
  }
  const installedRoot = resolve(projectRoot, 'node_modules', 'nexus3d');
  if (existsSync(resolve(installedRoot, 'package.json'))) {
    const engine = loadEngineAt(installedRoot, 'node_modules', 'node_modules/nexus3d', 'node_modules/nexus3d/');
    return { engine, diagnostics: engine.diagnostics };
  }
  const declared = packageHasDependency(projectPackage, 'nexus3d');
  const diagnostics = [
    diagnostic(
      'CLI_ENGINE_NOT_FOUND',
      declared
        ? 'nexus3d is declared in package.json but is not installed in node_modules.'
        : 'Project does not depend on nexus3d.',
      {
        file: 'package.json',
        path: 'dependencies',
        hint: declared
          ? 'Run npm install to install the declared dependencies.'
          : 'Add nexus3d to package.json, install it, or run the CLI inside a nexus3d checkout.',
      },
    ),
  ];
  return { engine: null, diagnostics };
}

function findInstalledVersion(projectRoot: string, engineRoot: string, packageName: string): string | null {
  const segments = packageName.split('/');
  const candidates = [
    resolve(projectRoot, 'node_modules', ...segments, 'package.json'),
    resolve(engineRoot, 'node_modules', ...segments, 'package.json'),
  ];
  for (const candidate of new Set(candidates)) {
    if (!existsSync(candidate)) continue;
    try {
      const parsed = JSON.parse(readFileSync(candidate, 'utf8')) as unknown;
      if (isRecord(parsed) && typeof parsed.version === 'string') return parsed.version;
    } catch {
      // Treat malformed installed package metadata as missing.
    }
  }
  return null;
}

/** Checks required and optional peer dependencies against installed packages. */
export function checkPeers(
  projectRoot: string,
  engine: EngineInfo,
  physicsUsed: boolean,
): PeerCheckResult {
  const checks: PeerCheck[] = [];
  const diagnostics: CliDiagnostic[] = [];
  const requiredNames = Object.keys(engine.peers.required).sort();
  for (const name of requiredNames) {
    const range = engine.peers.required[name] ?? '';
    const installedVersion = findInstalledVersion(projectRoot, engine.root, name);
    const satisfied = installedVersion === null ? null : versionSatisfies(installedVersion, range);
    checks.push({
      name,
      required: true,
      range,
      installed: installedVersion !== null,
      version: installedVersion,
      satisfied,
    });
    if (installedVersion === null) {
      diagnostics.push(
        diagnostic('CLI_PEER_MISSING', `Required peer dependency "${name}" is not installed.`, {
          file: 'package.json',
          path: 'dependencies',
          hint: `Install a compatible version: npm install ${name}@"${range}".`,
        }),
      );
    } else if (satisfied === false) {
      diagnostics.push(
        diagnostic(
          'CLI_PEER_RANGE',
          `Installed ${name} ${installedVersion} does not satisfy required range "${range}".`,
          {
            file: `node_modules/${name}/package.json`,
            hint: `Install a compatible version: npm install ${name}@"${range}".`,
          },
        ),
      );
    }
  }

  const optionalNames = Object.keys(engine.peers.optional).sort();
  for (const name of optionalNames) {
    const range = engine.peers.optional[name] ?? '';
    const installedVersion = findInstalledVersion(projectRoot, engine.root, name);
    const satisfied = installedVersion === null ? null : versionSatisfies(installedVersion, range);
    checks.push({
      name,
      required: false,
      range,
      installed: installedVersion !== null,
      version: installedVersion,
      satisfied,
    });
    if (installedVersion === null) {
      if (physicsUsed) {
        diagnostics.push(
          diagnostic(
            'CLI_PEER_OPTIONAL_MISSING',
            `Optional peer dependency "${name}" is required when importing "nexus3d/physics".`,
            {
              file: 'package.json',
              path: 'dependencies',
              hint: `Install a compatible version: npm install ${name}@"${range}".`,
            },
          ),
        );
      }
    } else if (satisfied === false && physicsUsed) {
      diagnostics.push(
        diagnostic(
          'CLI_PEER_RANGE',
          `Installed ${name} ${installedVersion} does not satisfy range "${range}" required by nexus3d/physics.`,
          {
            file: `node_modules/${name}/package.json`,
            hint: `Install a compatible version: npm install ${name}@"${range}".`,
          },
        ),
      );
    }
  }
  return { checks, diagnostics };
}
