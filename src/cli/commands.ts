import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import {
  SCENE_TEMPLATES,
  SceneValidatorUnavailableError,
  createSceneTemplate,
  inspectSceneDocument,
  readSceneText,
  sceneDiagnostics,
  sceneValidatorDiagnostic,
  serializeSceneDocument,
  validateSceneText,
} from './scene.js';
import type { SceneTemplateName, ValidatedSceneText } from './scene.js';
import { apiCapabilitySummary } from './api.js';
import type { ApiMetadata } from './api.js';
import { validateProjectAssets } from './assets.js';
import { CONFIG_FILE_NAME, loadProjectConfig } from './config.js';
import type { LoadedProjectConfig } from './config.js';
import { CliUsageError, diagnostic, formatDiagnostics, hasDiagnosticErrors, summarizeDiagnostics } from './diagnostics.js';
import type { CliDiagnostic } from './diagnostics.js';
import { formatApiExportLines, formatPeerLine, formatSceneInspection } from './format.js';
import { checkPeers, loadOwnEngine, loadPackageFile, resolveProjectEngine } from './project.js';
import type { EngineInfo, LoadedPackage, PeerCheckResult } from './project.js';
import { versionSatisfies } from './semver.js';
import { scanProjectSources } from './source.js';
import type { SourceScanResult } from './source.js';

/** Runtime context passed to command handlers. */
export interface CommandContext {
  readonly projectRoot: string;
  readonly ownRoot: string;
  readonly ownVersion: string;
  readonly json: boolean;
  readonly readStdin: () => string;
  readonly env: NodeJS.ProcessEnv;
}

/** Result of one CLI command handler. */
export interface CommandOutcome {
  readonly data: unknown;
  readonly diagnostics: readonly CliDiagnostic[];
  readonly human: string;
  readonly exitCode?: number;
  readonly rawStdout?: string;
}

/** Options for `inspect api`. */
export interface InspectApiOptions {
  readonly entry: string | null;
  readonly kind: string | null;
  readonly search: string | null;
  readonly detailed: boolean;
}

/** Options for `generate scene`. */
export interface GenerateSceneOptions {
  readonly file: string;
  readonly template: string;
  readonly name: string | null;
  readonly force: boolean;
  readonly stdout: boolean;
}

interface ProjectBase {
  readonly packageLoaded: LoadedPackage;
  readonly configLoaded: LoadedProjectConfig;
  readonly engine: EngineInfo | null;
  readonly source: SourceScanResult;
  readonly peers: PeerCheckResult;
  readonly diagnostics: readonly CliDiagnostic[];
}

function analyzeProjectBase(projectRoot: string): ProjectBase {
  const packageLoaded = loadPackageFile(projectRoot);
  const configLoaded = loadProjectConfig(projectRoot);
  const engineResolution = resolveProjectEngine(projectRoot, packageLoaded.packageJson);
  const source = scanProjectSources(projectRoot, configLoaded.config, engineResolution.engine);
  const peers =
    engineResolution.engine === null
      ? { checks: [], diagnostics: [] }
      : checkPeers(projectRoot, engineResolution.engine, source.physicsUsed);
  return {
    packageLoaded,
    configLoaded,
    engine: engineResolution.engine,
    source,
    peers,
    diagnostics: [
      ...packageLoaded.diagnostics,
      ...configLoaded.diagnostics,
      ...engineResolution.diagnostics,
      ...source.diagnostics,
      ...peers.diagnostics,
    ],
  };
}

function engineData(engine: EngineInfo | null): Record<string, unknown> | null {
  if (engine === null) return null;
  const metadata = engine.metadata;
  return {
    root: engine.displayRoot,
    source: engine.source,
    version: engine.version,
    apiMetadataVersion: engine.metadataVersion,
    exportCount: metadata?.exports.length ?? null,
    entryPoints:
      metadata?.entryPoints.map((entryPoint) => ({
        name: entryPoint.name,
        subpath: entryPoint.subpath,
        exportCount: entryPoint.exportCount,
        renderingBackends: entryPoint.renderingBackends.slice(),
      })) ?? [],
    renderingBackends: metadata?.compatibility.renderingBackends.slice() ?? [],
    files: {
      indexJs: engine.files.indexJs,
      indexDts: engine.files.indexDts,
      physicsJs: engine.files.physicsJs,
      physicsDts: engine.files.physicsDts,
    },
  };
}

function packageData(loaded: LoadedPackage): Record<string, unknown> | null {
  const pkg = loaded.packageJson;
  if (pkg === null) return null;
  return {
    name: pkg.name ?? null,
    version: pkg.version ?? null,
    type: pkg.type ?? null,
    private: pkg.private ?? null,
    scripts: Object.keys(pkg.scripts ?? {}).sort(),
    dependencies: Object.keys(pkg.dependencies ?? {}).sort(),
    devDependencies: Object.keys(pkg.devDependencies ?? {}).sort(),
    peerDependencies: Object.keys(pkg.peerDependencies ?? {}).sort(),
    optionalDependencies: Object.keys(pkg.optionalDependencies ?? {}).sort(),
  };
}

function configData(loaded: LoadedProjectConfig): Record<string, unknown> {
  return {
    present: loaded.exists,
    file: loaded.file,
    schemaVersion: loaded.schemaVersion,
    entry: loaded.config.entry,
    source: loaded.config.source,
    sourceMode: loaded.config.source === null ? 'default' : 'configured',
    scenes: [...loaded.config.scenes],
    assets: [...loaded.config.assets],
    build: loaded.config.build === null ? null : { command: loaded.config.build.command },
  };
}

function projectLabel(loaded: LoadedPackage): string {
  const pkg = loaded.packageJson;
  if (pkg === null) return '(no package.json)';
  return `${pkg.name ?? '(unnamed)'}@${pkg.version ?? '0.0.0'}`;
}

function firstErrorCode(diagnostics: readonly CliDiagnostic[]): string | undefined {
  return diagnostics.find((entry) => entry.severity === 'error')?.code;
}

function configSummaryLines(loaded: LoadedProjectConfig): readonly string[] {
  const lines: string[] = [];
  lines.push(
    `Configuration: ${loaded.file !== null ? `${loaded.file} (schema ${loaded.schemaVersion ?? 'invalid'})` : 'none (defaults)'}`,
  );
  lines.push(`  entry: ${loaded.config.entry ?? 'none'}`);
  lines.push(
    `  source: ${loaded.config.source === null ? 'default (src)' : loaded.config.source.length > 0 ? loaded.config.source.join(', ') : 'none'}`,
  );
  lines.push(`  scenes: ${loaded.config.scenes.length > 0 ? loaded.config.scenes.join(', ') : 'none'}`);
  lines.push(`  assets: ${loaded.config.assets.length > 0 ? loaded.config.assets.join(', ') : 'none'}`);
  lines.push(`  build: ${loaded.config.build?.command ?? 'default (npm run build when package.json has a build script)'}`);
  return lines;
}

function engineSummaryLine(engine: EngineInfo | null): string {
  if (engine === null) return 'Engine: not installed for this project';
  const metadata = engine.metadata;
  const metadataText =
    metadata === null
      ? 'API metadata unavailable'
      : `API metadata ${metadata.schemaVersion}, ${String(metadata.exports.length)} exports, backends ${metadata.compatibility.renderingBackends.join(', ')}`;
  return `Engine: ${engine.displayRoot} ${engine.source} nexus3d@${engine.version ?? '?'} (${metadataText})`;
}

interface DoctorCheck {
  readonly id: string;
  readonly title: string;
  readonly status: 'pass' | 'warn' | 'fail' | 'skip';
  readonly detail: string;
  readonly code?: string;
}

/** Runs the `doctor` command. */
export function runDoctor(ctx: CommandContext): CommandOutcome {
  const base = analyzeProjectBase(ctx.projectRoot);
  const diagnostics: CliDiagnostic[] = [...base.diagnostics];
  const checks: DoctorCheck[] = [];

  const ownEngine = base.engine === null ? loadOwnEngine(ctx.ownRoot) : null;
  const nodeRange = base.engine?.metadata?.compatibility.node ?? ownEngine?.metadata?.compatibility.node ?? null;
  if (nodeRange === null) {
    checks.push({
      id: 'node-version',
      title: 'Node.js version',
      status: 'pass',
      detail: `Node.js ${process.version} (no Node.js range declared).`,
    });
  } else {
    const satisfies = versionSatisfies(process.versions.node, nodeRange);
    if (satisfies === false) {
      const entry = diagnostic(
        'CLI_NODE_VERSION',
        `Node.js ${process.version} does not satisfy required range "${nodeRange}".`,
        { file: 'package.json', hint: `Install Node.js ${nodeRange}.` },
      );
      diagnostics.push(entry);
      checks.push({
        id: 'node-version',
        title: 'Node.js version',
        status: 'fail',
        detail: `Node.js ${process.version} does not satisfy ${nodeRange}.`,
        code: entry.code,
      });
    } else {
      checks.push({
        id: 'node-version',
        title: 'Node.js version',
        status: 'pass',
        detail: `Node.js ${process.version} satisfies ${nodeRange}.`,
      });
    }
  }

  const packageErrors = base.packageLoaded.diagnostics.filter((entry) => entry.severity === 'error');
  checks.push(
    packageErrors.length > 0
      ? {
          id: 'project-package',
          title: 'Project package',
          status: 'fail',
          detail: base.packageLoaded.exists ? 'package.json is invalid.' : 'package.json is missing.',
          ...(firstErrorCode(packageErrors) !== undefined ? { code: firstErrorCode(packageErrors) ?? '' } : {}),
        }
      : {
          id: 'project-package',
          title: 'Project package',
          status: 'pass',
          detail: `package.json is valid (${projectLabel(base.packageLoaded)}).`,
        },
  );

  if (base.engine === null) {
    checks.push({
      id: 'engine-package',
      title: 'Nexus3D engine',
      status: 'fail',
      detail: 'Nexus3D is not installed for this project.',
      code: 'CLI_ENGINE_NOT_FOUND',
    });
    checks.push({
      id: 'api-metadata',
      title: 'API metadata',
      status: 'skip',
      detail: 'Skipped because the engine package was not found.',
    });
    checks.push({
      id: 'engine-build',
      title: 'Engine build files',
      status: 'skip',
      detail: 'Skipped because the engine package was not found.',
    });
  } else {
    const engineErrors = base.engine.diagnostics.filter(
      (entry) => entry.severity === 'error' && (entry.code === 'CLI_ENGINE_INVALID' || entry.code === 'CLI_ENGINE_NOT_FOUND'),
    );
    checks.push(
      engineErrors.length > 0
        ? {
            id: 'engine-package',
            title: 'Nexus3D engine',
            status: 'fail',
            detail: 'The Nexus3D engine package is invalid.',
            ...(firstErrorCode(engineErrors) !== undefined ? { code: firstErrorCode(engineErrors) ?? '' } : {}),
          }
        : {
            id: 'engine-package',
            title: 'Nexus3D engine',
            status: 'pass',
            detail: `nexus3d@${base.engine.version ?? '?'} (${base.engine.source} at ${base.engine.displayRoot}).`,
          },
    );
    const metadataErrors = base.engine.diagnostics.filter(
      (entry) =>
        entry.severity === 'error' &&
        (entry.code === 'CLI_API_METADATA_INVALID' ||
          entry.code === 'CLI_API_METADATA_MISSING' ||
          entry.code === 'CLI_API_METADATA_VERSION'),
    );
    checks.push(
      base.engine.metadata === null || metadataErrors.length > 0
        ? {
            id: 'api-metadata',
            title: 'API metadata',
            status: 'fail',
            detail: 'API metadata is missing, invalid, or does not match the engine version.',
            ...(firstErrorCode(metadataErrors) !== undefined ? { code: firstErrorCode(metadataErrors) ?? '' } : {}),
          }
        : {
            id: 'api-metadata',
            title: 'API metadata',
            status: 'pass',
            detail: `nexus3d-api.json schema ${base.engine.metadata.schemaVersion}, ${String(base.engine.metadata.exports.length)} exports, version ${base.engine.metadata.package.version}.`,
          },
    );
    const missingBuildFiles = base.engine.diagnostics
      .filter((entry) => entry.code === 'CLI_ENGINE_BUILD_MISSING')
      .map((entry) => entry.message.replace(/^Nexus3D engine build files are missing: /, '').replace(/\.$/, ''));
    checks.push(
      missingBuildFiles.length > 0
        ? {
            id: 'engine-build',
            title: 'Engine build files',
            status: 'warn',
            detail: `Missing build files: ${missingBuildFiles.join('; ')}.`,
            code: 'CLI_ENGINE_BUILD_MISSING',
          }
        : {
            id: 'engine-build',
            title: 'Engine build files',
            status: 'pass',
            detail: 'dist/index.js, dist/index.d.ts, dist/physics.js, and dist/physics/index.d.ts are present.',
          },
    );
  }

  const configErrors = base.configLoaded.diagnostics.filter((entry) => entry.severity === 'error');
  checks.push(
    !base.configLoaded.exists
      ? {
          id: 'config-file',
          title: 'Project configuration',
          status: 'skip',
          detail: 'No nexus3d.config.json (optional).',
        }
      : configErrors.length > 0
        ? {
            id: 'config-file',
            title: 'Project configuration',
            status: 'fail',
            detail: 'nexus3d.config.json has validation errors.',
            ...(firstErrorCode(configErrors) !== undefined ? { code: firstErrorCode(configErrors) ?? '' } : {}),
          }
        : {
            id: 'config-file',
            title: 'Project configuration',
            status: 'pass',
            detail: 'nexus3d.config.json is valid (schema 1.0).',
          },
  );

  for (const peer of base.peers.checks) {
    const id = `peer-${peer.required ? 'required' : 'optional'}-${peer.name}`;
    const title = `Peer ${peer.name}`;
    const detail = formatPeerLine(peer);
    if (peer.required) {
      if (!peer.installed) {
        checks.push({ id, title, status: 'fail', detail, code: 'CLI_PEER_MISSING' });
      } else if (peer.satisfied === false) {
        checks.push({ id, title, status: 'fail', detail, code: 'CLI_PEER_RANGE' });
      } else {
        checks.push({ id, title, status: 'pass', detail });
      }
    } else if (!peer.installed) {
      if (base.source.physicsUsed) {
        checks.push({ id, title, status: 'fail', detail: `${detail} (required by nexus3d/physics imports)`, code: 'CLI_PEER_OPTIONAL_MISSING' });
      } else {
        checks.push({ id, title, status: 'skip', detail: `${detail} (not needed unless importing nexus3d/physics)` });
      }
    } else if (peer.satisfied === false) {
      if (base.source.physicsUsed) {
        checks.push({ id, title, status: 'fail', detail, code: 'CLI_PEER_RANGE' });
      } else {
        checks.push({ id, title, status: 'skip', detail: `${detail} (optional)` });
      }
    } else {
      checks.push({ id, title, status: 'pass', detail: `${detail} (optional)` });
    }
  }

  const sourceErrors = base.source.diagnostics.filter((entry) => entry.severity === 'error');
  checks.push(
    sourceErrors.length > 0
      ? {
          id: 'source-scan',
          title: 'Source imports',
          status: 'fail',
          detail: `${String(base.source.files.length)} source files scanned; import errors found.`,
          ...(firstErrorCode(sourceErrors) !== undefined ? { code: firstErrorCode(sourceErrors) ?? '' } : {}),
        }
      : base.source.files.length === 0
        ? {
            id: 'source-scan',
            title: 'Source imports',
            status: 'skip',
            detail: 'No source files found; the default "src" directory is missing or empty.',
          }
        : {
            id: 'source-scan',
            title: 'Source imports',
            status: 'pass',
            detail: `${String(base.source.files.length)} source files scanned; ${String(base.source.imports.length)} nexus3d imports found.`,
          },
  );

  if (configErrors.length > 0) {
    checks.push({
      id: 'build-command',
      title: 'Build command',
      status: 'skip',
      detail: 'Skipped because the configuration file is invalid.',
    });
  } else {
    const configuredBuild = base.configLoaded.config.build?.command;
    const packageBuild = base.packageLoaded.packageJson?.scripts?.build;
    const buildCommand =
      configuredBuild ?? (packageBuild !== undefined ? 'npm run build' : null);
    if (buildCommand !== null) {
      checks.push({
        id: 'build-command',
        title: 'Build command',
        status: 'pass',
        detail: `Build command: ${buildCommand}${configuredBuild === null || configuredBuild === undefined ? ' (from package.json scripts.build)' : ' (from nexus3d.config.json)'}.`,
      });
    } else {
      const entry = diagnostic('CLI_BUILD_NOT_CONFIGURED', 'No build command is configured.', {
        severity: 'warning',
        file: CONFIG_FILE_NAME,
        hint: 'Add build.command to nexus3d.config.json or add a "build" script to package.json.',
      });
      diagnostics.push(entry);
      checks.push({
        id: 'build-command',
        title: 'Build command',
        status: 'warn',
        detail: 'No build command is configured.',
        code: entry.code,
      });
    }
  }

  const checkSummary = {
    passed: checks.filter((check) => check.status === 'pass').length,
    warnings: checks.filter((check) => check.status === 'warn').length,
    failed: checks.filter((check) => check.status === 'fail').length,
    skipped: checks.filter((check) => check.status === 'skip').length,
  };
  const diagnosticSummary = summarizeDiagnostics(diagnostics);
  const data = {
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
    },
    tool: { name: 'nexus3d', version: ctx.ownVersion, root: ctx.ownRoot },
    project: {
      root: ctx.projectRoot,
      package: packageData(base.packageLoaded),
    },
    engine: engineData(base.engine),
    configuration: configData(base.configLoaded),
    checks,
    summary: { checks: checkSummary, diagnostics: diagnosticSummary },
  };
  const lines = [
    `Nexus3D doctor - nexus3d ${ctx.ownVersion}`,
    `Project: ${ctx.projectRoot} (${projectLabel(base.packageLoaded)})`,
    engineSummaryLine(base.engine),
    'Checks:',
    ...checks.map(
      (check) =>
        `[${check.status.toUpperCase()}] ${check.title}: ${check.detail}`,
    ),
  ];
  if (diagnostics.length > 0) {
    lines.push('Diagnostics:', formatDiagnostics(diagnostics));
  }
  lines.push(
    `Summary: ${String(checkSummary.passed)} passed, ${String(checkSummary.warnings)} warnings, ${String(checkSummary.failed)} failed, ${String(checkSummary.skipped)} skipped; ${String(diagnosticSummary.errors)} errors, ${String(diagnosticSummary.warnings)} warnings.`,
  );
  return { data, diagnostics, human: `${lines.join('\n')}\n` };
}

/** Runs `inspect [project]`. */
export function runInspectProject(ctx: CommandContext): CommandOutcome {
  const base = analyzeProjectBase(ctx.projectRoot);
  const data = {
    project: {
      root: ctx.projectRoot,
      package: packageData(base.packageLoaded),
      engine: engineData(base.engine),
      configuration: configData(base.configLoaded),
    },
    source: {
      configuredPaths: [...base.source.configuredPaths],
      files: [...base.source.files],
      fileCount: base.source.files.length,
      importCount: base.source.imports.length,
      imports: base.source.imports,
      modules: base.source.moduleCounts,
      symbols: base.source.symbolCounts,
      entryPointsUsed: [...base.source.entryPointsUsed],
    },
    peers: base.peers.checks,
    resources: {
      scenes: [...base.configLoaded.config.scenes],
      assets: [...base.configLoaded.config.assets],
    },
  };
  const lines = [
    `Project: ${projectLabel(base.packageLoaded)} (${ctx.projectRoot})`,
    engineSummaryLine(base.engine),
    ...configSummaryLines(base.configLoaded),
  ];
  if (base.peers.checks.length > 0) {
    lines.push('Peers:');
    for (const peer of base.peers.checks) lines.push(`  ${formatPeerLine(peer)}`);
  } else {
    lines.push('Peers: none checked');
  }
  lines.push(
    `Source: ${String(base.source.files.length)} files scanned; ${String(base.source.imports.length)} nexus3d imports`,
  );
  const moduleEntries = Object.entries(base.source.moduleCounts);
  if (moduleEntries.length > 0) {
    lines.push(`  modules: ${moduleEntries.map(([name, count]) => `${name}=${String(count)}`).join(', ')}`);
  }
  const symbolEntries = Object.entries(base.source.symbolCounts);
  if (symbolEntries.length > 0) {
    lines.push(`  symbols: ${symbolEntries.map(([name, count]) => `${name} x${String(count)}`).join(', ')}`);
  }
  for (const record of base.source.imports) {
    lines.push(
      `  ${record.file}:${String(record.line)}:${String(record.column)} ${record.module}${record.names.length > 0 ? ` [${record.names.join(', ')}]` : ''}${record.typeOnly ? ' (type-only)' : ''}`,
    );
  }
  if (base.diagnostics.length > 0) {
    lines.push('Diagnostics:', formatDiagnostics(base.diagnostics));
  }
  return { data, diagnostics: base.diagnostics, human: `${lines.join('\n')}\n` };
}

async function validateConfiguredScenes(
  projectRoot: string,
  scenes: readonly string[],
): Promise<{
  readonly results: readonly Record<string, unknown>[];
  readonly diagnostics: readonly CliDiagnostic[];
}> {
  const results: Record<string, unknown>[] = [];
  const diagnostics: CliDiagnostic[] = [];
  let unavailableReported = false;
  for (const sceneFile of scenes) {
    const read = readSceneText(
      projectRoot,
      sceneFile,
      () => {
        throw new Error('stdin is not available for configured scene files');
      },
      false,
    );
    if (!read.ok) {
      diagnostics.push(...read.diagnostics);
      results.push({
        path: sceneFile,
        file: read.label,
        exists: false,
        valid: false,
        errors: read.diagnostics.filter((entry) => entry.severity === 'error').length,
        warnings: 0,
        validation: null,
      });
      continue;
    }
    let validated: ValidatedSceneText;
    try {
      validated = await validateSceneText(read.raw);
    } catch (error) {
      if (error instanceof SceneValidatorUnavailableError) {
        if (!unavailableReported) {
          diagnostics.push(sceneValidatorDiagnostic(error));
          unavailableReported = true;
        }
        results.push({
          path: sceneFile,
          file: read.label,
          exists: true,
          valid: false,
          errors: 0,
          warnings: 0,
          validation: null,
        });
        continue;
      }
      throw error;
    }
    const issues = sceneDiagnostics(read.label, validated.report.issues);
    diagnostics.push(...issues);
    results.push({
      path: sceneFile,
      file: read.label,
      exists: true,
      valid: validated.report.valid,
      errors: validated.report.errors.length,
      warnings: validated.report.warnings.length,
      validation: validated.report,
    });
  }
  return { results, diagnostics };
}

/** Runs `validate [project]`. */
export async function runValidateProject(ctx: CommandContext): Promise<CommandOutcome> {
  const base = analyzeProjectBase(ctx.projectRoot);
  const sceneOutcome = await validateConfiguredScenes(ctx.projectRoot, base.configLoaded.config.scenes);
  const assets = validateProjectAssets(ctx.projectRoot, base.configLoaded.config.assets);
  const diagnostics: CliDiagnostic[] = [
    ...base.diagnostics,
    ...sceneOutcome.diagnostics,
    ...assets.diagnostics,
  ];
  const valid = !hasDiagnosticErrors(diagnostics);
  const diagnosticSummary = summarizeDiagnostics(diagnostics);
  const validScenes = sceneOutcome.results.filter((scene) => scene.valid === true).length;
  const data = {
    valid,
    project: { root: ctx.projectRoot, package: packageData(base.packageLoaded) },
    engine: engineData(base.engine),
    configuration: configData(base.configLoaded),
    api: {
      metadataVersion: base.engine?.metadataVersion ?? null,
      filesScanned: base.source.files.length,
      imports: base.source.imports.length,
      modules: base.source.moduleCounts,
      symbols: base.source.symbolCounts,
      entryPointsUsed: base.source.entryPointsUsed,
    },
    peers: base.peers.checks,
    scenes: sceneOutcome.results,
    assets: {
      configured: [...assets.configured],
      files: assets.files,
      summary: assets.summary,
    },
    summary: {
      diagnostics: diagnosticSummary,
      scenes: {
        checked: sceneOutcome.results.length,
        valid: validScenes,
        invalid: sceneOutcome.results.length - validScenes,
      },
      assets: assets.summary,
    },
  };
  const lines = [
    `Project validation: ${valid ? 'PASS' : 'FAIL'}`,
    `Project: ${projectLabel(base.packageLoaded)} (${ctx.projectRoot})`,
    engineSummaryLine(base.engine),
    ...configSummaryLines(base.configLoaded),
  ];
  lines.push(
    `Scenes: ${String(sceneOutcome.results.length)} checked (${String(validScenes)} valid, ${String(sceneOutcome.results.length - validScenes)} invalid)`,
  );
  if (sceneOutcome.results.length === 0) {
    lines.push('  (none configured)');
  } else {
    for (const scene of sceneOutcome.results) {
      if (scene.validation === null && scene.exists === true) {
        lines.push(`  [invalid] ${String(scene.path)} (validation unavailable)`);
      } else {
        lines.push(
          `  [${scene.valid === true ? 'valid' : 'invalid'}] ${String(scene.path)} (${String(scene.errors)} errors, ${String(scene.warnings)} warnings)`,
        );
      }
    }
  }
  lines.push(
    `Assets: ${String(assets.summary.files)} files (${String(assets.summary.valid)} valid, ${String(assets.summary.invalid)} invalid) from ${String(assets.summary.configuredPaths)} configured paths`,
  );
  if (assets.files.length === 0) {
    lines.push('  (none configured)');
  } else {
    for (const asset of assets.files) {
      lines.push(
        `  [${asset.valid ? 'valid' : 'invalid'}] ${asset.path} (${asset.kind}${asset.format !== null ? ` ${asset.format}` : ''}, ${String(asset.bytes)} bytes)`,
      );
    }
  }
  if (base.peers.checks.length > 0) {
    lines.push('Peers:');
    for (const peer of base.peers.checks) lines.push(`  ${formatPeerLine(peer)}`);
  }
  if (diagnostics.length > 0) {
    lines.push('Diagnostics:', formatDiagnostics(diagnostics));
  } else {
    lines.push('Diagnostics: none');
  }
  lines.push(
    `Summary: ${String(diagnosticSummary.errors)} errors, ${String(diagnosticSummary.warnings)} warnings.`,
  );
  return { data, diagnostics, human: `${lines.join('\n')}\n` };
}

function validateFilters(
  metadata: ApiMetadata | null,
  entry: string | null,
  kind: string | null,
): { readonly entryName: string | null; readonly entryLabel: string | null } {
  const allowedKinds = ['class', 'interface', 'type', 'function', 'const', 'enum'];
  if (kind !== null && !allowedKinds.includes(kind)) {
    throw new CliUsageError(
      'CLI_INVALID_ARGUMENT',
      `Unknown export kind "${kind}".`,
      `Use one of: ${allowedKinds.join(', ')}.`,
    );
  }
  if (entry === null) return { entryName: null, entryLabel: null };
  if (metadata === null) return { entryName: null, entryLabel: entry };
  for (const entryPoint of metadata.entryPoints) {
    const specifier =
      entryPoint.subpath === '.'
        ? 'nexus3d'
        : `nexus3d/${entryPoint.subpath.replace(/^\.\//, '')}`;
    if (entry === entryPoint.name || entry === entryPoint.subpath || entry === specifier) {
      return { entryName: entryPoint.name, entryLabel: entry };
    }
  }
  throw new CliUsageError(
    'CLI_INVALID_ARGUMENT',
    `Unknown entry point "${entry}".`,
    `Use one of: ${metadata.entryPoints.map((entryPoint) => entryPoint.name).join(', ')} (or their subpaths).`,
  );
}

/** Runs `inspect api`. */
export function runInspectApi(ctx: CommandContext, options: InspectApiOptions): CommandOutcome {
  const packageLoaded = loadPackageFile(ctx.projectRoot);
  const resolution = resolveProjectEngine(ctx.projectRoot, packageLoaded.packageJson);
  const usingOwnEngine = resolution.engine === null;
  const engine = resolution.engine ?? loadOwnEngine(ctx.ownRoot);
  const diagnostics = usingOwnEngine ? [...engine.diagnostics] : [...resolution.diagnostics];
  const metadata = engine.metadata;
  const filters = validateFilters(metadata, options.entry, options.kind);
  if (metadata === null) {
    const data = {
      engine: engineData(engine),
      package: null,
      compatibility: null,
      dependencies: null,
      entryPoints: [],
      filters: { entry: options.entry, kind: options.kind, search: options.search },
      summary: { totalExports: 0, matchedExports: 0, byKind: {}, byEntryPoint: {} },
      capabilities: null,
      exports: [],
    };
    const human = `${formatDiagnostics(diagnostics)}\n`;
    return { data, diagnostics, human };
  }
  const search = options.search === null ? null : options.search.trim();
  const lowerSearch = search === null ? null : search.toLowerCase();
  const matched = metadata.exports.filter((entry) => {
    if (filters.entryName !== null && entry.entryPoint !== filters.entryName) return false;
    if (options.kind !== null && entry.kind !== options.kind) return false;
    if (lowerSearch !== null && lowerSearch.length > 0) {
      const haystack = `${entry.name}\n${entry.summary}`.toLowerCase();
      if (!haystack.includes(lowerSearch)) return false;
    }
    return true;
  });
  const byKind: Record<string, number> = {};
  const byEntryPoint: Record<string, number> = {};
  for (const entry of matched) {
    byKind[entry.kind] = (byKind[entry.kind] ?? 0) + 1;
    byEntryPoint[entry.entryPoint] = (byEntryPoint[entry.entryPoint] ?? 0) + 1;
  }
  const capabilities = apiCapabilitySummary(metadata);
  const data = {
    engine: engineData(engine),
    package: metadata.package,
    compatibility: metadata.compatibility,
    dependencies: metadata.dependencies,
    entryPoints: metadata.entryPoints,
    filters: {
      entry: filters.entryName ?? options.entry,
      kind: options.kind,
      search,
    },
    summary: {
      totalExports: metadata.exports.length,
      matchedExports: matched.length,
      byKind,
      byEntryPoint,
    },
    capabilities,
    exports: matched,
  };
  const lines: string[] = [
    `Nexus3D API - ${metadata.package.name}@${metadata.package.version} (metadata schema ${metadata.schemaVersion})`,
    `Engine: ${engine.displayRoot} (${engine.source})`,
    `Backends: ${metadata.compatibility.renderingBackends.join(', ')}; module format: ${metadata.compatibility.moduleFormat}; Node.js: ${metadata.compatibility.node ?? 'unspecified'}`,
    `Entry points: ${metadata.entryPoints.map((entryPoint) => `${entryPoint.name} (${String(entryPoint.exportCount)} exports, source ${entryPoint.source})`).join('; ')}`,
    `Required peers: ${Object.entries(metadata.compatibility.peerDependencies).map(([name, range]) => `${name} ${range}`).join(', ') || 'none'}`,
    `Optional peers: ${Object.entries(metadata.compatibility.optionalPeerDependencies).map(([name, range]) => `${name} ${range}`).join(', ') || 'none'}`,
    'Capabilities:',
    `  material models: ${capabilities.materialTypes.join(', ')}`,
    `  material presets (${String(capabilities.materialPresets.length)}): ${capabilities.materialPresets.join(', ')}`,
    `  custom material types: ${capabilities.customMaterialTypes.join(', ')}`,
    `  lighting presets: ${capabilities.lightingPresets.map((preset) => preset.id).join(', ')}`,
    `  environment presets: ${capabilities.environmentPresets.join(', ')}`,
    `  procedural textures: ${capabilities.proceduralTextureTypes.join(', ')} (max ${String(capabilities.maxProceduralTextureSize)} px)`,
    `  texture wraps: ${capabilities.textureWrapModes.join(', ')}`,
    `  quality presets: ${capabilities.qualityPresets.join(', ')}`,
  ];
  const filterParts: string[] = [];
  if (filters.entryLabel !== null) filterParts.push(`entry=${filters.entryLabel}`);
  if (options.kind !== null) filterParts.push(`kind=${options.kind}`);
  if (search !== null && search.length > 0) filterParts.push(`search=${search}`);
  lines.push(
    `Filters: ${filterParts.length > 0 ? filterParts.join(', ') : 'none'}; matched ${String(matched.length)} of ${String(metadata.exports.length)} exports`,
  );
  lines.push('Exports:');
  if (matched.length === 0) {
    lines.push('  No exports match the filters.');
  } else {
    for (const entryPoint of metadata.entryPoints) {
      const entries = matched.filter((entry) => entry.entryPoint === entryPoint.name);
      if (entries.length === 0) continue;
      lines.push(`  Entry point ${entryPoint.name} (${String(entries.length)}):`);
      for (const entry of entries) {
        lines.push(...formatApiExportLines(entry, options.detailed));
      }
    }
  }
  if (diagnostics.length > 0) {
    lines.push('Diagnostics:', formatDiagnostics(diagnostics));
  }
  return { data, diagnostics, human: `${lines.join('\n')}\n` };
}

/** Runs `inspect scene <file>`. */
export async function runInspectScene(ctx: CommandContext, file: string): Promise<CommandOutcome> {
  const read = readSceneText(ctx.projectRoot, file, ctx.readStdin);
  if (!read.ok) {
    const data = { file: read.label, valid: false, inspection: null, validation: null };
    return {
      data,
      diagnostics: read.diagnostics,
      human: `${formatDiagnostics(read.diagnostics)}\n`,
    };
  }
  let validated: ValidatedSceneText;
  try {
    validated = await validateSceneText(read.raw);
  } catch (error) {
    if (error instanceof SceneValidatorUnavailableError) {
      const entry = sceneValidatorDiagnostic(error);
      return {
        data: { file: read.label, valid: false, inspection: null, validation: null },
        diagnostics: [entry],
        human: `${formatDiagnostics([entry])}\n`,
      };
    }
    throw error;
  }
  const diagnostics = sceneDiagnostics(read.label, validated.report.issues);
  const inspection = validated.document === null ? null : inspectSceneDocument(validated.document);
  const data = {
    file: read.label,
    valid: validated.report.valid,
    inspection,
    validation: validated.report,
  };
  const human =
    inspection === null
      ? `Scene ${read.label} [unparsed]\n${diagnostics.length > 0 ? `${formatDiagnostics(diagnostics)}\n` : ''}`
      : formatSceneInspection(read.label, inspection, validated.report, diagnostics);
  return { data, diagnostics, human };
}

/** Runs `validate scene <file>`. */
export async function runValidateScene(ctx: CommandContext, file: string): Promise<CommandOutcome> {
  const read = readSceneText(ctx.projectRoot, file, ctx.readStdin);
  if (!read.ok) {
    const data = { file: read.label, valid: false, validation: null };
    return {
      data,
      diagnostics: read.diagnostics,
      human: `${formatDiagnostics(read.diagnostics)}\n`,
    };
  }
  let validated: ValidatedSceneText;
  try {
    validated = await validateSceneText(read.raw);
  } catch (error) {
    if (error instanceof SceneValidatorUnavailableError) {
      const entry = sceneValidatorDiagnostic(error);
      return {
        data: { file: read.label, valid: false, validation: null },
        diagnostics: [entry],
        human: `${formatDiagnostics([entry])}\n`,
      };
    }
    throw error;
  }
  const diagnostics = sceneDiagnostics(read.label, validated.report.issues);
  const report = validated.report;
  const data = { file: read.label, valid: report.valid, validation: report };
  const lines: string[] = [];
  if (report.valid) {
    lines.push(
      `Scene ${read.label} is valid${report.warnings.length > 0 ? ` (${String(report.warnings.length)} warnings)` : ''}.`,
    );
  } else {
    lines.push(
      `Scene ${read.label} is invalid: ${String(report.errors.length)} errors, ${String(report.warnings.length)} warnings.`,
    );
  }
  if (diagnostics.length > 0) lines.push(formatDiagnostics(diagnostics));
  return { data, diagnostics, human: `${lines.join('\n')}\n` };
}

function generatedDisplayPath(projectRoot: string, absolutePath: string): string {
  const rel = relative(projectRoot, absolutePath);
  if (rel.length === 0) return '.';
  if (rel.startsWith('..') || resolve(projectRoot, rel) !== absolutePath) {
    return absolutePath.split(sep).join('/');
  }
  return rel.split(sep).join('/');
}

/** Runs `generate scene <file>`. */
export async function runGenerateScene(
  ctx: CommandContext,
  options: GenerateSceneOptions,
): Promise<CommandOutcome> {
  if (!(SCENE_TEMPLATES as readonly string[]).includes(options.template)) {
    throw new CliUsageError(
      'CLI_INVALID_ARGUMENT',
      `Unknown scene template "${options.template}".`,
      `Use one of: ${SCENE_TEMPLATES.join(', ')}.`,
    );
  }
  const template = options.template as SceneTemplateName;
  const name = options.name === null ? 'Nexus3D Scene' : options.name.trim();
  if (name.length === 0) {
    throw new CliUsageError('CLI_INVALID_ARGUMENT', 'Scene name must not be empty.', 'Pass --name <name>.');
  }
  const document = createSceneTemplate(template, name);
  const content = serializeSceneDocument(document);
  let check: ValidatedSceneText;
  try {
    check = await validateSceneText(content);
  } catch (error) {
    if (error instanceof SceneValidatorUnavailableError) {
      const entry = sceneValidatorDiagnostic(error);
      return {
        data: { template, name, file: null, written: false, document },
        diagnostics: [entry],
        human: `${formatDiagnostics([entry])}\n`,
      };
    }
    throw error;
  }
  if (!check.report.valid) {
    const entry = diagnostic(
      'CLI_UNEXPECTED_ERROR',
      `Generated scene template failed validation: ${check.report.errors[0]?.message ?? 'unknown error'}`,
      { hint: 'This is a CLI bug; report the scene template and Nexus3D version.' },
    );
    return {
      data: { template, name, file: null, written: false, document },
      diagnostics: [entry],
      human: `${formatDiagnostics([entry])}\n`,
    };
  }
  if (options.stdout || options.file === '-') {
    return {
      data: { template, name, file: null, written: false, document },
      diagnostics: [],
      human: content,
      rawStdout: content,
    };
  }
  const absolute = resolve(ctx.projectRoot, options.file);
  const displayPath = generatedDisplayPath(ctx.projectRoot, absolute);
  if (existsSync(absolute) && !options.force) {
    const entry = diagnostic('CLI_FILE_EXISTS', `File "${displayPath}" already exists.`, {
      file: displayPath,
      hint: 'Use --force to overwrite the file or choose another path.',
    });
    return {
      data: { template, name, file: displayPath, written: false, document },
      diagnostics: [entry],
      human: `${formatDiagnostics([entry])}\n`,
    };
  }
  try {
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, content, 'utf8');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const entry = diagnostic('CLI_IO_ERROR', `Cannot write scene file: ${message}`, {
      file: displayPath,
      hint: 'Check directory permissions and the target path.',
    });
    return {
      data: { template, name, file: displayPath, written: false, document },
      diagnostics: [entry],
      human: `${formatDiagnostics([entry])}\n`,
    };
  }
  return {
    data: { template, name, file: displayPath, written: true, document },
    diagnostics: [],
    human: `Generated scene "${name}" with template "${template}" at ${displayPath}.\n`,
  };
}

/** Runs `build`. */
export function runBuild(ctx: CommandContext, dryRun: boolean): CommandOutcome {
  const packageLoaded = loadPackageFile(ctx.projectRoot);
  const configLoaded = loadProjectConfig(ctx.projectRoot);
  const preflight: CliDiagnostic[] = [...packageLoaded.diagnostics, ...configLoaded.diagnostics];
  if (hasDiagnosticErrors(preflight)) {
    return {
      data: {
        command: null,
        source: null,
        cwd: ctx.projectRoot,
        dryRun,
        executed: false,
        exitCode: null,
        stdout: '',
        stderr: '',
      },
      diagnostics: preflight,
      human: `${formatDiagnostics(preflight)}\n`,
    };
  }
  const configured = configLoaded.config.build;
  const packageBuild = packageLoaded.packageJson?.scripts?.build;
  const command = configured !== null ? configured.command : packageBuild !== undefined ? 'npm run build' : null;
  const source = configured !== null ? 'config' : packageBuild !== undefined ? 'package-script' : null;
  if (command === null || source === null) {
    const entry = diagnostic('CLI_BUILD_NOT_CONFIGURED', 'No build command is configured.', {
      file: CONFIG_FILE_NAME,
      hint: 'Add "build": { "command": "npm run build" } to nexus3d.config.json or add a "build" script to package.json.',
    });
    return {
      data: {
        command: null,
        source: null,
        cwd: ctx.projectRoot,
        dryRun,
        executed: false,
        exitCode: null,
        stdout: '',
        stderr: '',
      },
      diagnostics: [entry],
      human: `${formatDiagnostics([entry])}\n`,
    };
  }
  if (dryRun) {
    const data = {
      command,
      source,
      cwd: ctx.projectRoot,
      dryRun: true,
      executed: false,
      exitCode: null,
      stdout: '',
      stderr: '',
    };
    return {
      data,
      diagnostics: [],
      human: `Would run: ${command} (cwd: ${ctx.projectRoot})\n`,
    };
  }
  const result = spawnSync(command, {
    cwd: ctx.projectRoot,
    shell: true,
    encoding: 'utf8',
    env: ctx.env,
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
  });
  const stdout = typeof result.stdout === 'string' ? result.stdout : '';
  const stderr = typeof result.stderr === 'string' ? result.stderr : '';
  const exitCode = result.status ?? 1;
  const diagnostics: CliDiagnostic[] = [];
  if (result.error !== undefined) {
    diagnostics.push(
      diagnostic('CLI_BUILD_FAILED', `Build command could not start: ${result.error.message}`, {
        hint: 'Check the configured build command and available tools.',
      }),
    );
  } else if (exitCode !== 0) {
    diagnostics.push(
      diagnostic('CLI_BUILD_FAILED', `Build command failed with exit code ${String(exitCode)}.`, {
        hint: 'Fix the build output above, then run "nexus3d build" again.',
      }),
    );
  }
  const data = {
    command,
    source,
    cwd: ctx.projectRoot,
    dryRun: false,
    executed: true,
    exitCode,
    stdout,
    stderr,
  };
  const lines: string[] = [`> ${command}`];
  if (stdout.length > 0) lines.push(stdout.replace(/\n$/, ''));
  if (stderr.length > 0) lines.push(stderr.replace(/\n$/, ''));
  if (diagnostics.length > 0) lines.push(formatDiagnostics(diagnostics));
  lines.push(exitCode === 0 ? 'Build succeeded.' : `Build failed with exit code ${String(exitCode)}.`);
  return {
    data,
    diagnostics,
    human: `${lines.join('\n')}\n`,
    ...(exitCode !== 0 ? { exitCode: 1 } : {}),
  };
}
