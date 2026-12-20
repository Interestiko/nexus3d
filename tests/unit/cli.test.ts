import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runCli } from '../../src/cli/run.js';
import { createSceneTemplate, serializeSceneDocument } from '../../src/cli/scene.js';

const ROOT = process.cwd();
const CLI_VERSION = (JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')) as { version: string }).version;

interface TestDiagnostic {
  readonly code: string;
  readonly severity: string;
  readonly category: string;
  readonly message: string;
  readonly path?: string;
  readonly hint?: string;
  readonly file?: string;
  readonly line?: number;
  readonly column?: number;
}

interface TestEnvelope {
  readonly schemaVersion: string;
  readonly tool: string;
  readonly toolVersion: string;
  readonly command: string;
  readonly ok: boolean;
  readonly exitCode: number;
  readonly projectRoot: string | null;
  readonly summary: {
    readonly errors: number;
    readonly warnings: number;
    readonly info: number;
    readonly total: number;
  };
  readonly diagnostics: readonly TestDiagnostic[];
  readonly data: unknown;
}

interface RunResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly json: TestEnvelope | null;
}

const roots: string[] = [];

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop();
    if (root !== undefined) rmSync(root, { recursive: true, force: true });
  }
});

function tempRoot(prefix = 'nexus3d-cli-'): string {
  const root = mkdtempSync(join(tmpdir(), prefix));
  roots.push(root);
  return root;
}

function writeFile(root: string, relativePath: string, content: string | Buffer): void {
  const full = join(root, relativePath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function baseMetadata(): Record<string, unknown> {
  return {
    schemaVersion: '1.0',
    generatedFrom: ['src/index.ts', 'src/physics/index.ts'],
    package: { name: 'nexus3d', version: '1.0.0', type: 'module', license: 'UNLICENSED' },
    compatibility: {
      moduleFormat: 'esm',
      node: '>=20.19',
      renderingBackends: ['webgpu', 'webgl2'],
      backendFallback: 'webgl2',
      peerDependencies: { three: '>=0.187.0 <0.188.0' },
      optionalPeerDependencies: { '@dimforge/rapier3d-compat': '>=0.12.0 <0.13.0' },
    },
    dependencies: {
      required: ['three'],
      optional: ['@dimforge/rapier3d-compat'],
      types: { three: '0.187.0' },
    },
    entryPoints: [
      {
        name: 'nexus3d',
        subpath: '.',
        types: './dist/index.d.ts',
        import: './dist/index.js',
        source: 'src/index.ts',
        requiredDependencies: ['three'],
        optionalDependencies: [],
        renderingBackends: ['webgpu', 'webgl2'],
        exportCount: 4,
      },
      {
        name: 'nexus3d/physics',
        subpath: './physics',
        types: './dist/physics/index.d.ts',
        import: './dist/physics.js',
        source: 'src/physics/index.ts',
        requiredDependencies: ['three'],
        optionalDependencies: ['@dimforge/rapier3d-compat'],
        renderingBackends: ['webgpu', 'webgl2'],
        exportCount: 1,
      },
    ],
    deprecated: ['legacyHelper'],
    experimental: ['ExperimentalThing'],
    exports: [
      {
        name: 'createNexus',
        kind: 'function',
        entryPoint: 'nexus3d',
        summary: 'Creates a Nexus engine.',
        deprecated: false,
        experimental: false,
        source: 'src/index.ts',
        signatures: [
          {
            parameters: [{ name: 'options', type: 'NexusOptions', optional: true, rest: false }],
            returns: { type: 'Promise<Nexus>' },
          },
        ],
      },
      {
        name: 'Nexus',
        kind: 'class',
        entryPoint: 'nexus3d',
        summary: 'Root engine facade.',
        deprecated: false,
        experimental: false,
        source: 'src/index.ts',
        members: [
          {
            name: 'dispose',
            kind: 'method',
            summary: 'Disposes the engine.',
            signatures: [{ parameters: [], returns: { type: 'Promise<void>' } }],
          },
        ],
      },
      {
        name: 'legacyHelper',
        kind: 'function',
        entryPoint: 'nexus3d',
        summary: 'Legacy helper.',
        deprecated: true,
        experimental: false,
        source: 'src/index.ts',
        signatures: [{ parameters: [], returns: { type: 'void' } }],
      },
      {
        name: 'ExperimentalThing',
        kind: 'type',
        entryPoint: 'nexus3d',
        summary: 'Experimental type.',
        deprecated: false,
        experimental: true,
        source: 'src/index.ts',
        type: '{ value: string }',
      },
      {
        name: 'createPhysics',
        kind: 'function',
        entryPoint: 'nexus3d/physics',
        summary: 'Creates a physics world.',
        deprecated: false,
        experimental: false,
        source: 'src/physics/index.ts',
        signatures: [
          {
            parameters: [{ name: 'options', type: 'PhysicsOptions', optional: false, rest: false }],
            returns: { type: 'Promise<PhysicsWorldApi>' },
          },
        ],
      },
    ],
  };
}

interface FixtureOptions {
  readonly source?: string | null;
  readonly config?: unknown;
  readonly files?: Readonly<Record<string, string | Buffer>>;
  readonly threeVersion?: string | null;
  readonly rapierVersion?: string | null;
  readonly metadata?: unknown;
  readonly enginePackageJson?: unknown;
  readonly omitEngine?: boolean;
  readonly packageJson?: unknown;
}

function makeFixture(options: FixtureOptions = {}): string {
  const root = tempRoot();
  writeFile(
    root,
    'package.json',
    JSON.stringify(
      options.packageJson ?? {
        name: 'fixture-app',
        version: '1.0.0',
        private: true,
        type: 'module',
        dependencies: { nexus3d: '1.0.0', three: '0.187.0' },
      },
      null,
      2,
    ),
  );
  if (options.omitEngine !== true) {
    writeFile(
      root,
      'node_modules/nexus3d/package.json',
      JSON.stringify(
        options.enginePackageJson ?? {
          name: 'nexus3d',
          version: '1.0.0',
          type: 'module',
          exports: {
            '.': './dist/index.js',
            './physics': './dist/physics.js',
            './api.json': './nexus3d-api.json',
          },
        },
        null,
        2,
      ),
    );
    writeFile(root, 'node_modules/nexus3d/nexus3d-api.json', JSON.stringify(options.metadata ?? baseMetadata(), null, 2));
    writeFile(root, 'node_modules/nexus3d/dist/index.js', 'export {};\n');
    writeFile(root, 'node_modules/nexus3d/dist/index.d.ts', 'export {};\n');
    writeFile(root, 'node_modules/nexus3d/dist/physics.js', 'export {};\n');
    writeFile(root, 'node_modules/nexus3d/dist/physics/index.d.ts', 'export {};\n');
  }
  if (options.threeVersion !== null) {
    const version = options.threeVersion ?? '0.187.0';
    writeFile(root, 'node_modules/three/package.json', JSON.stringify({ name: 'three', version }));
  }
  if (typeof options.rapierVersion === 'string') {
    writeFile(
      root,
      'node_modules/@dimforge/rapier3d-compat/package.json',
      JSON.stringify({ name: '@dimforge/rapier3d-compat', version: options.rapierVersion }),
    );
  }
  if (options.source !== null) {
    writeFile(
      root,
      'src/main.ts',
      options.source ?? "import { createNexus } from 'nexus3d';\nvoid createNexus;\n",
    );
  }
  if (options.config !== undefined) {
    writeFile(root, 'nexus3d.config.json', JSON.stringify(options.config, null, 2));
  }
  for (const [relativePath, content] of Object.entries(options.files ?? {})) {
    writeFile(root, relativePath, content);
  }
  return root;
}

async function cli(
  args: readonly string[],
  options: {
    readonly cwd?: string;
    readonly stdinText?: string;
    readonly env?: NodeJS.ProcessEnv;
    readonly json?: boolean;
  } = {},
): Promise<RunResult> {
  let stdout = '';
  let stderr = '';
  const code = await runCli(args, {
    cwd: options.cwd ?? ROOT,
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
    stdinText: options.stdinText ?? '',
    ...(options.env !== undefined ? { env: options.env } : {}),
  });
  let parsed: TestEnvelope | null = null;
  if (options.json === true) parsed = JSON.parse(stdout) as TestEnvelope;
  return { code, stdout, stderr, json: parsed };
}

function mustJson(result: RunResult): TestEnvelope {
  if (result.json === null) {
    throw new Error(`Expected JSON output.\nstdout: ${result.stdout}\nstderr: ${result.stderr}`);
  }
  return result.json;
}

function dataRecord(envelope: TestEnvelope): Record<string, unknown> {
  if (envelope.data === null || typeof envelope.data !== 'object' || Array.isArray(envelope.data)) {
    throw new Error('Expected data to be an object.');
  }
  return envelope.data as Record<string, unknown>;
}

function checkList(envelope: TestEnvelope): { readonly id: string; readonly status: string; readonly code?: string; readonly detail: string }[] {
  return dataRecord(envelope).checks as { readonly id: string; readonly status: string; readonly code?: string; readonly detail: string }[];
}

function pngBytes(width = 2, height = 3): Buffer {
  const data = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data, 0);
  data.writeUInt32BE(13, 8);
  data.write('IHDR', 12, 'ascii');
  data.writeUInt32BE(width, 16);
  data.writeUInt32BE(height, 20);
  return data;
}

function makeGlb(json: Record<string, unknown>): Buffer {
  let jsonBytes = Buffer.from(JSON.stringify(json), 'utf8');
  const pad = (4 - (jsonBytes.length % 4)) % 4;
  jsonBytes = Buffer.concat([jsonBytes, Buffer.alloc(pad, 0x20)]);
  const total = 12 + 8 + jsonBytes.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const chunkHeader = Buffer.alloc(8);
  chunkHeader.writeUInt32LE(jsonBytes.length, 0);
  chunkHeader.writeUInt32LE(0x4e4f534a, 4);
  return Buffer.concat([header, chunkHeader, jsonBytes]);
}

describe('CLI help, version, and usage errors', () => {
  it('prints version text and a version JSON envelope', async () => {
    const text = await cli(['--version']);
    expect(text.code).toBe(0);
    expect(text.stdout).toBe(`nexus3d ${CLI_VERSION}\n`);
    expect(text.stderr).toBe('');

    const result = await cli(['version', '--json'], { json: true });
    expect(result.code).toBe(0);
    const envelope = mustJson(result);
    expect(envelope.schemaVersion).toBe('1.0');
    expect(envelope.tool).toBe('nexus3d');
    expect(envelope.toolVersion).toBe(CLI_VERSION);
    expect(envelope.command).toBe('version');
    expect(envelope.ok).toBe(true);
    expect(envelope.exitCode).toBe(0);
    expect(envelope.projectRoot).toBeNull();
    expect(dataRecord(envelope)).toEqual({ name: 'nexus3d', version: CLI_VERSION });
  });

  it('shows general and command help', async () => {
    const general = await cli(['--help']);
    expect(general.code).toBe(0);
    expect(general.stderr).toBe('');
    expect(general.stdout).toContain('Usage:');
    expect(general.stdout).toContain('doctor');
    expect(general.stdout).toContain('generate scene');

    const topic = await cli(['help', 'inspect', 'api']);
    expect(topic.code).toBe(0);
    expect(topic.stdout).toContain('Usage: nexus3d inspect api');
    expect(topic.stdout).toContain('--entry');
    expect(topic.stdout).toContain('--detailed');

    const flag = await cli(['inspect', 'api', '--help']);
    expect(flag.code).toBe(0);
    expect(flag.stdout).toContain('Usage: nexus3d inspect api');

    const helpJson = await cli(['help', 'validate', 'scene', '--json'], { json: true });
    expect(helpJson.code).toBe(0);
    const envelope = mustJson(helpJson);
    expect(envelope.command).toBe('help validate scene');
    expect(envelope.projectRoot).toBeNull();
    expect((dataRecord(envelope).text as string)).toContain('validate scene');

    const unknownTopic = await cli(['help', 'nonsense']);
    expect(unknownTopic.code).toBe(2);
    expect(unknownTopic.stdout).toBe('');
    expect(unknownTopic.stderr).toContain('CLI_UNKNOWN_COMMAND');
  });

  it('returns exit code 2 and CLI_UNKNOWN_COMMAND for unknown commands in both modes', async () => {
    const human = await cli(['unknown']);
    expect(human.code).toBe(2);
    expect(human.stdout).toBe('');
    expect(human.stderr).toContain('CLI_UNKNOWN_COMMAND');
    expect(human.stderr).toContain('Unknown command "unknown"');
    expect(human.stderr).toContain('hint:');

    const result = await cli(['unknown', '--json'], { json: true });
    expect(result.code).toBe(2);
    expect(result.stderr).toBe('');
    const envelope = mustJson(result);
    expect(envelope.command).toBe('unknown');
    expect(envelope.ok).toBe(false);
    expect(envelope.exitCode).toBe(2);
    expect(envelope.diagnostics).toHaveLength(1);
    expect(envelope.diagnostics[0]).toMatchObject({
      code: 'CLI_UNKNOWN_COMMAND',
      severity: 'error',
      category: 'usage',
    });
    expect(envelope.summary).toEqual({ errors: 1, warnings: 0, info: 0, total: 1 });
  });

  it('returns exit code 2 for unknown options, missing values, and missing arguments', async () => {
    const unknownOption = await cli(['doctor', '--verbose']);
    expect(unknownOption.code).toBe(2);
    expect(unknownOption.stderr).toContain('CLI_UNKNOWN_OPTION');
    expect(unknownOption.stdout).toBe('');

    const missingArgument = await cli(['inspect', 'scene']);
    expect(missingArgument.code).toBe(2);
    expect(missingArgument.stderr).toContain('CLI_MISSING_ARGUMENT');

    const missingValue = await cli(['generate', 'scene', 'out.json', '--template']);
    expect(missingValue.code).toBe(2);
    expect(missingValue.stderr).toContain('CLI_MISSING_OPTION_VALUE');

    const projectValue = await cli(['--project', '--json'], { json: true });
    expect(projectValue.code).toBe(2);
    const envelope = mustJson(projectValue);
    expect(envelope.diagnostics[0]?.code).toBe('CLI_MISSING_OPTION_VALUE');
    expect(envelope.ok).toBe(false);

    const flagWithValue = await cli(['doctor', '--json=true']);
    expect(flagWithValue.code).toBe(2);
    expect(flagWithValue.stderr).toContain('CLI_UNKNOWN_OPTION');
  });

  it('returns CLI_PROJECT_NOT_FOUND when --project points at a missing directory', async () => {
    const missingRoot = join(tempRoot(), 'missing-project');
    const human = await cli(['doctor', '--project', missingRoot]);
    expect(human.code).toBe(1);
    expect(human.stdout).toContain('CLI_PROJECT_NOT_FOUND');
    expect(human.stderr).toBe('');

    const result = await cli(['inspect', 'api', '--project', missingRoot, '--json'], { json: true });
    expect(result.code).toBe(1);
    const envelope = mustJson(result);
    expect(envelope.command).toBe('inspect api');
    expect(envelope.ok).toBe(false);
    expect(envelope.exitCode).toBe(1);
    expect(envelope.projectRoot).toBe(resolve(missingRoot));
    expect(envelope.diagnostics[0]?.code).toBe('CLI_PROJECT_NOT_FOUND');
  });
});

describe('CLI doctor and inspect', () => {
  it('passes doctor on the repository checkout', async () => {
    const result = await cli(['doctor', '--json'], { cwd: ROOT, json: true });
    expect(result.code).toBe(0);
    const envelope = mustJson(result);
    expect(envelope.ok).toBe(true);
    expect(envelope.command).toBe('doctor');
    expect(envelope.projectRoot).toBe(resolve(ROOT));
    expect(envelope.summary.errors).toBe(0);
    const checks = checkList(envelope);
    const status = (id: string): string | undefined => checks.find((check) => check.id === id)?.status;
    expect(status('node-version')).toBe('pass');
    expect(status('project-package')).toBe('pass');
    expect(status('engine-package')).toBe('pass');
    expect(status('api-metadata')).toBe('pass');
    expect(['pass', 'warn']).toContain(status('engine-build'));
    expect(['skip', 'pass']).toContain(status('config-file'));
    expect(status('peer-required-three')).toBe('pass');
    expect(status('build-command')).toBe('pass');
    const data = dataRecord(envelope);
    expect(data.environment).toMatchObject({ node: process.version });
    expect((data.project as { root: string }).root).toBe(resolve(ROOT));
    expect((data.tool as { name: string }).name).toBe('nexus3d');
  });

  it('reports fixable project and peer problems through doctor checks and diagnostics', async () => {
    const warningProject = makeFixture();
    const warnResult = await cli(['doctor', '--json', '--project', warningProject], { json: true });
    expect(warnResult.code).toBe(0);
    const warnEnvelope = mustJson(warnResult);
    expect(warnEnvelope.ok).toBe(true);
    expect(warnEnvelope.diagnostics.map((entry) => entry.code)).toContain('CLI_BUILD_NOT_CONFIGURED');
    expect(warnEnvelope.diagnostics.find((entry) => entry.code === 'CLI_BUILD_NOT_CONFIGURED')?.severity).toBe('warning');
    const warnChecks = checkList(warnEnvelope);
    expect(warnChecks.find((check) => check.id === 'config-file')?.status).toBe('skip');
    expect(warnChecks.find((check) => check.id === 'build-command')?.status).toBe('warn');

    const missingEngine = makeFixture({ omitEngine: true });
    const engineResult = await cli(['doctor', '--json', '--project', missingEngine], { json: true });
    expect(engineResult.code).toBe(1);
    const engineEnvelope = mustJson(engineResult);
    expect(engineEnvelope.diagnostics.map((entry) => entry.code)).toContain('CLI_ENGINE_NOT_FOUND');
    const engineChecks = checkList(engineEnvelope);
    expect(engineChecks.find((check) => check.id === 'engine-package')?.status).toBe('fail');
    expect(engineChecks.find((check) => check.id === 'api-metadata')?.status).toBe('skip');
    expect(engineChecks.find((check) => check.id === 'engine-build')?.status).toBe('skip');

    const missingThree = makeFixture({ threeVersion: null });
    const peerResult = await cli(['doctor', '--json', '--project', missingThree], { json: true });
    expect(peerResult.code).toBe(1);
    expect(mustJson(peerResult).diagnostics.map((entry) => entry.code)).toContain('CLI_PEER_MISSING');
  });

  it('reports Node.js range failures and optional physics peer combinations in doctor', async () => {
    const metadata = baseMetadata();
    const compatibility = metadata.compatibility as Record<string, unknown>;
    const oldNode = makeFixture({
      metadata: { ...metadata, compatibility: { ...compatibility, node: '>=99.0.0' } },
    });
    const nodeResult = await cli(['doctor', '--json', '--project', oldNode], { json: true });
    expect(nodeResult.code).toBe(1);
    const nodeEnvelope = mustJson(nodeResult);
    expect(nodeEnvelope.diagnostics.map((entry) => entry.code)).toContain('CLI_NODE_VERSION');
    expect(checkList(nodeEnvelope).find((check) => check.id === 'node-version')?.status).toBe('fail');

    const physicsSource = "import { createPhysics } from 'nexus3d/physics';\nvoid createPhysics;\n";
    const missingRapier = makeFixture({ source: physicsSource });
    const missingResult = await cli(['doctor', '--json', '--project', missingRapier], { json: true });
    expect(missingResult.code).toBe(1);
    const missingEnvelope = mustJson(missingResult);
    expect(missingEnvelope.diagnostics.map((entry) => entry.code)).toContain('CLI_PEER_OPTIONAL_MISSING');
    expect(checkList(missingEnvelope).find((check) => check.id === 'peer-optional-@dimforge/rapier3d-compat')?.status).toBe('fail');

    const wrongRapier = makeFixture({ source: physicsSource, rapierVersion: '0.11.0' });
    const wrongResult = await cli(['doctor', '--json', '--project', wrongRapier], { json: true });
    expect(wrongResult.code).toBe(1);
    expect(mustJson(wrongResult).diagnostics.map((entry) => entry.code)).toContain('CLI_PEER_RANGE');

    const unusedWrongRapier = makeFixture({ rapierVersion: '0.11.0' });
    const unusedResult = await cli(['doctor', '--json', '--project', unusedWrongRapier], { json: true });
    expect(unusedResult.code).toBe(0);
    const unusedEnvelope = mustJson(unusedResult);
    expect(unusedEnvelope.diagnostics.map((entry) => entry.code)).not.toContain('CLI_PEER_RANGE');
    expect(checkList(unusedEnvelope).find((check) => check.id === 'peer-optional-@dimforge/rapier3d-compat')?.status).toBe('skip');
  });

  it('inspects project configuration, engine, peers, and source imports', async () => {
    const root = makeFixture({
      source:
        "import { createNexus, Nexus } from 'nexus3d';\n" +
        "import { createPhysics } from 'nexus3d/physics';\n" +
        'void createNexus;\nvoid Nexus;\nvoid createPhysics;\n',
      rapierVersion: '0.12.0',
      config: {
        schemaVersion: '1.0',
        entry: 'src/main.ts',
        source: ['src'],
        scenes: ['scenes/main.json'],
        assets: ['assets'],
        build: { command: 'node -v' },
      },
    });
    const result = await cli(['inspect', '--json', '--project', root], { json: true });
    expect(result.code).toBe(0);
    const envelope = mustJson(result);
    expect(envelope.ok).toBe(true);
    expect(envelope.command).toBe('inspect project');
    const data = dataRecord(envelope);
    const project = data.project as { root: string; package: { name: string; version: string }; engine: { source: string; version: string }; configuration: { present: boolean; entry: string; scenes: string[]; build: { command: string } } };
    expect(project.root).toBe(resolve(root));
    expect(project.package.name).toBe('fixture-app');
    expect(project.engine.source).toBe('node_modules');
    expect(project.engine.version).toBe('1.0.0');
    expect(project.configuration.present).toBe(true);
    expect(project.configuration.entry).toBe('src/main.ts');
    expect(project.configuration.scenes).toEqual(['scenes/main.json']);
    expect(project.configuration.build.command).toBe('node -v');
    const source = data.source as { fileCount: number; importCount: number; modules: Record<string, number>; symbols: Record<string, number>; entryPointsUsed: string[]; imports: { file: string; line: number }[] };
    expect(source.fileCount).toBe(1);
    expect(source.importCount).toBe(2);
    expect(source.modules).toEqual({ nexus3d: 1, 'nexus3d/physics': 1 });
    expect(source.symbols).toEqual({ createNexus: 1, createPhysics: 1, Nexus: 1 });
    expect(source.entryPointsUsed).toEqual(['nexus3d', 'nexus3d/physics']);
    expect(source.imports[0]?.file).toBe('src/main.ts');
    expect(source.imports[0]?.line).toBe(1);
    expect((data.peers as { name: string; required: boolean }[]).map((peer) => `${peer.name}:${String(peer.required)}`)).toEqual(['three:true', '@dimforge/rapier3d-compat:false']);

    const human = await cli(['inspect', '--project', root]);
    expect(human.code).toBe(0);
    expect(human.stdout).toContain('Project: fixture-app@1.0.0');
    expect(human.stdout).toContain('Configuration: nexus3d.config.json (schema 1.0)');
    expect(human.stdout).toContain('Source: 1 files scanned; 2 nexus3d imports');
    expect(human.stdout).toContain('src/main.ts:1:1 nexus3d [createNexus, Nexus]');
  });

  it('inspects API metadata with filters, capabilities, and detailed output', async () => {
    const root = makeFixture();
    const all = await cli(['inspect', 'api', '--json', '--project', root], { json: true });
    expect(all.code).toBe(0);
    const envelope = mustJson(all);
    expect(envelope.ok).toBe(true);
    expect(envelope.command).toBe('inspect api');
    const data = dataRecord(envelope);
    expect(data.package).toEqual({ name: 'nexus3d', version: '1.0.0', type: 'module', license: 'UNLICENSED' });
    expect(data.summary).toEqual({
      totalExports: 5,
      matchedExports: 5,
      byKind: { function: 3, class: 1, type: 1 },
      byEntryPoint: { nexus3d: 4, 'nexus3d/physics': 1 },
    });
    const capabilities = data.capabilities as { materialPresets: string[]; lightingPresets: { id: string }[]; environmentPresets: string[]; proceduralTextureTypes: string[]; textureWrapModes: string[]; maxProceduralTextureSize: number; qualityPresets: string[] };
    expect(capabilities.materialPresets).toHaveLength(14);
    expect(capabilities.lightingPresets.map((preset) => preset.id)).toEqual(['studio', 'daylight', 'sunset', 'night']);
    expect(capabilities.environmentPresets).toEqual(['studio', 'neutral', 'sunset', 'night']);
    expect(capabilities.proceduralTextureTypes).toEqual(['checker', 'gradient', 'noise', 'normal']);
    expect(capabilities.textureWrapModes).toEqual(['repeat', 'clamp']);
    expect(capabilities.maxProceduralTextureSize).toBe(1024);
    expect(capabilities.qualityPresets).toEqual(['low', 'medium', 'high', 'ultra', 'cinematic']);

    const filtered = await cli(
      ['inspect', 'api', '--entry', 'nexus3d/physics', '--kind', 'function', '--search', 'physics', '--json', '--project', root],
      { json: true },
    );
    expect(filtered.code).toBe(0);
    const filteredEnvelope = mustJson(filtered);
    const filteredData = dataRecord(filteredEnvelope);
    expect(filteredData.filters).toEqual({ entry: 'nexus3d/physics', kind: 'function', search: 'physics' });
    expect((filteredData.exports as { name: string }[]).map((entry) => entry.name)).toEqual(['createPhysics']);
    expect(filteredData.summary).toMatchObject({ totalExports: 5, matchedExports: 1, byKind: { function: 1 }, byEntryPoint: { 'nexus3d/physics': 1 } });

    const detailed = await cli(['inspect', 'api', '--entry', 'nexus3d', '--kind', 'class', '--detailed', '--project', root]);
    expect(detailed.code).toBe(0);
    expect(detailed.stdout).toContain('class Nexus - Root engine facade.');
    expect(detailed.stdout).toContain('method dispose: (): Promise<void> - Disposes the engine.');
    expect(detailed.stdout).toContain('material presets (14)');

    const noMatch = await cli(['inspect', 'api', '--search', 'zzzzzz', '--json', '--project', root], { json: true });
    expect(noMatch.code).toBe(0);
    expect(dataRecord(mustJson(noMatch)).summary).toMatchObject({ matchedExports: 0 });
    const noMatchHuman = await cli(['inspect', 'api', '--search', 'zzzzzz', '--project', root]);
    expect(noMatchHuman.stdout).toContain('No exports match the filters.');

    const badKind = await cli(['inspect', 'api', '--kind', 'widget', '--project', root]);
    expect(badKind.code).toBe(2);
    expect(badKind.stderr).toContain('CLI_INVALID_ARGUMENT');
    const badEntry = await cli(['inspect', 'api', '--entry', 'missing', '--json', '--project', root], { json: true });
    expect(badEntry.code).toBe(2);
    expect(mustJson(badEntry).diagnostics[0]?.code).toBe('CLI_INVALID_ARGUMENT');
  });

  it('falls back to the CLI package API when the project has no engine install', async () => {
    const root = tempRoot();
    const result = await cli(['inspect', 'api', '--entry', 'nexus3d', '--search', 'createNexus', '--json', '--project', root], { json: true });
    expect(result.code).toBe(0);
    const envelope = mustJson(result);
    expect(envelope.ok).toBe(true);
    const data = dataRecord(envelope);
    expect((data.engine as { source: string }).source).toBe('cli');
    expect((data.summary as { totalExports: number }).totalExports).toBeGreaterThanOrEqual(300);
    expect((data.exports as { name: string }[]).some((entry) => entry.name === 'createNexus')).toBe(true);
    expect(envelope.diagnostics.every((entry) => entry.severity !== 'error')).toBe(true);
  });
});

describe('CLI scene inspection, validation, and generation', () => {
  it('inspects and validates a scene file in human and JSON modes', async () => {
    const root = tempRoot();
    const scenePath = 'scenes/test.json';
    writeFile(root, scenePath, serializeSceneDocument(createSceneTemplate('minimal', 'Inspect Test')));

    const inspectJson = await cli(['inspect', 'scene', scenePath, '--json'], { cwd: root, json: true });
    expect(inspectJson.code).toBe(0);
    const envelope = mustJson(inspectJson);
    expect(envelope.ok).toBe(true);
    expect(envelope.command).toBe('inspect scene');
    const data = dataRecord(envelope);
    expect(data.file).toBe(scenePath);
    expect(data.valid).toBe(true);
    const inspection = data.inspection as {
      name: string;
      activeCameraId: string;
      counts: { cameras: number; lights: number; objects: number; materials: number; lods: number; particles: number; instances: number; textures: number; assets: number };
      dependencies: { from: string; to: string; kind: string }[];
      cameras: { active: boolean; name: string }[];
    };
    expect(inspection.name).toBe('Inspect Test');
    expect(inspection.activeCameraId).toBe('camera-1');
    expect(inspection.counts).toMatchObject({ cameras: 1, lights: 2, objects: 2, materials: 2, lods: 0, particles: 0, instances: 0, textures: 0, assets: 0 });
    expect(inspection.cameras[0]).toMatchObject({ active: true, name: 'Main Camera' });
    expect(inspection.dependencies).toEqual([
      { from: 'object-1', to: 'material-1', kind: 'material' },
      { from: 'object-2', to: 'material-2', kind: 'material' },
    ]);

    const inspectHuman = await cli(['inspect', 'scene', scenePath], { cwd: root });
    expect(inspectHuman.code).toBe(0);
    expect(inspectHuman.stdout).toContain('Scene "Inspect Test" (scenes/test.json) [valid]');
    expect(inspectHuman.stdout).toContain('Dependencies (2):');
    expect(inspectHuman.stdout).toContain('object-1 -> material-1 [material]');
    expect(inspectHuman.stdout).toContain('Validation: valid (0 errors, 0 warnings)');

    const validate = await cli(['validate', 'scene', scenePath, '--json'], { cwd: root, json: true });
    expect(validate.code).toBe(0);
    const validateEnvelope = mustJson(validate);
    expect(validateEnvelope.command).toBe('validate scene');
    expect(validateEnvelope.data).toMatchObject({ file: scenePath, valid: true });
    expect(validateEnvelope.diagnostics).toEqual([]);
  });

  it('reports invalid scene documents and missing scene files with exit code 1', async () => {
    const root = tempRoot();
    writeFile(root, 'scenes/bad.json', JSON.stringify({ schemaVersion: 1, name: 'Bad' }));
    const invalid = await cli(['inspect', 'scene', 'scenes/bad.json', '--json'], { cwd: root, json: true });
    expect(invalid.code).toBe(1);
    const envelope = mustJson(invalid);
    expect(envelope.ok).toBe(false);
    expect(envelope.exitCode).toBe(1);
    expect(envelope.summary.errors).toBeGreaterThan(0);
    const data = dataRecord(envelope);
    expect(data.valid).toBe(false);
    expect(data.validation).toMatchObject({ valid: false });
    const codes = envelope.diagnostics.map((entry) => entry.code);
    expect(codes).toContain('invalid-field');
    expect(envelope.diagnostics.every((entry) => entry.category === 'scene' && entry.file === 'scenes/bad.json')).toBe(true);
    expect(envelope.diagnostics[0]).toMatchObject({ severity: 'error', category: 'scene', file: 'scenes/bad.json' });
    expect(envelope.diagnostics[0]?.code).toBe('invalid-field');

    const validateHuman = await cli(['validate', 'scene', 'scenes/bad.json'], { cwd: root });
    expect(validateHuman.code).toBe(1);
    expect(validateHuman.stdout).toContain('Scene scenes/bad.json is invalid:');
    expect(validateHuman.stdout).toContain('invalid-field');

    const missing = await cli(['validate', 'scene', 'scenes/missing.json', '--json'], { cwd: root, json: true });
    expect(missing.code).toBe(1);
    const missingEnvelope = mustJson(missing);
    expect(missingEnvelope.diagnostics[0]?.code).toBe('CLI_SCENE_NOT_FOUND');
    expect(dataRecord(missingEnvelope)).toMatchObject({ file: 'scenes/missing.json', valid: false, validation: null });
  });

  it('validates scene JSON from stdin with "-"', async () => {
    const root = tempRoot();
    const raw = serializeSceneDocument(createSceneTemplate('lit', 'Stdin Scene'));
    const valid = await cli(['validate', 'scene', '-', '--json'], { cwd: root, stdinText: raw, json: true });
    expect(valid.code).toBe(0);
    const envelope = mustJson(valid);
    expect(dataRecord(envelope)).toMatchObject({ file: '<stdin>', valid: true });
    expect(envelope.diagnostics).toEqual([]);

    const inspect = await cli(['inspect', 'scene', '-', '--json'], { cwd: root, stdinText: raw, json: true });
    expect(inspect.code).toBe(0);
    expect((dataRecord(mustJson(inspect)).inspection as { name: string }).name).toBe('Stdin Scene');

    const invalid = await cli(['validate', 'scene', '-'], { cwd: root, stdinText: '{not json' });
    expect(invalid.code).toBe(1);
    expect(invalid.stdout).toContain('Scene <stdin> is invalid');
  });

  it('generates both scene templates, protects existing files, and validates generated output', async () => {
    const root = tempRoot();
    const generated = await cli(
      ['generate', 'scene', 'scenes/out.json', '--name', 'My Scene', '--template', 'lit', '--json'],
      { cwd: root, json: true },
    );
    expect(generated.code).toBe(0);
    const envelope = mustJson(generated);
    expect(envelope.ok).toBe(true);
    expect(envelope.command).toBe('generate scene');
    const data = dataRecord(envelope);
    expect(data).toMatchObject({ template: 'lit', name: 'My Scene', file: 'scenes/out.json', written: true });
    const document = data.document as { schemaVersion: number; name: string; cameras: unknown[]; objects: unknown[] };
    expect(document.schemaVersion).toBe(1);
    expect(document.name).toBe('My Scene');
    expect(document.cameras).toHaveLength(1);
    expect(document.objects).toHaveLength(3);
    expect(existsSync(join(root, 'scenes/out.json'))).toBe(true);
    expect(JSON.parse(readFileSync(join(root, 'scenes/out.json'), 'utf8'))).toMatchObject({ schemaVersion: 1, name: 'My Scene' });

    const validated = await cli(['validate', 'scene', 'scenes/out.json', '--json'], { cwd: root, json: true });
    expect(validated.code).toBe(0);
    expect(dataRecord(mustJson(validated)).valid).toBe(true);

    const original = readFileSync(join(root, 'scenes/out.json'), 'utf8');
    const existing = await cli(['generate', 'scene', 'scenes/out.json'], { cwd: root });
    expect(existing.code).toBe(1);
    expect(existing.stdout).toContain('CLI_FILE_EXISTS');
    expect(existing.stdout).toContain('--force');
    expect(readFileSync(join(root, 'scenes/out.json'), 'utf8')).toBe(original);

    const forced = await cli(
      ['generate', 'scene', 'scenes/out.json', '--name', 'Replaced', '--template', 'minimal', '--force', '--json'],
      { cwd: root, json: true },
    );
    expect(forced.code).toBe(0);
    expect(dataRecord(mustJson(forced))).toMatchObject({ name: 'Replaced', template: 'minimal', written: true });
    expect(readFileSync(join(root, 'scenes/out.json'), 'utf8')).toContain('"name": "Replaced"');

    const stdout = await cli(['generate', 'scene', '-', '--template', 'minimal'], { cwd: root });
    expect(stdout.code).toBe(0);
    expect(stdout.stderr).toBe('');
    expect(JSON.parse(stdout.stdout)).toMatchObject({ schemaVersion: 1, name: 'Nexus3D Scene' });

    const stdoutJson = await cli(['generate', 'scene', '-', '--json'], { cwd: root, json: true });
    expect(stdoutJson.code).toBe(0);
    expect(dataRecord(mustJson(stdoutJson))).toMatchObject({ file: null, written: false, template: 'minimal' });

    const flagStdout = await cli(['generate', 'scene', 'not-written.json', '--stdout'], { cwd: root });
    expect(flagStdout.code).toBe(0);
    expect(JSON.parse(flagStdout.stdout)).toMatchObject({ schemaVersion: 1 });
    expect(existsSync(join(root, 'not-written.json'))).toBe(false);

    const badTemplate = await cli(['generate', 'scene', 'bad.json', '--template', 'fancy'], { cwd: root });
    expect(badTemplate.code).toBe(2);
    expect(badTemplate.stderr).toContain('CLI_INVALID_ARGUMENT');

    const emptyName = await cli(['generate', 'scene', 'empty.json', '--name', '   '], { cwd: root });
    expect(emptyName.code).toBe(2);
    expect(emptyName.stderr).toContain('CLI_INVALID_ARGUMENT');

    writeFile(root, 'blocked', 'not a directory');
    const ioFailure = await cli(['generate', 'scene', 'blocked/out.json', '--json'], { cwd: root, json: true });
    expect(ioFailure.code).toBe(1);
    const ioEnvelope = mustJson(ioFailure);
    expect(ioEnvelope.diagnostics[0]?.code).toBe('CLI_IO_ERROR');
    expect(dataRecord(ioEnvelope)).toMatchObject({ written: false, file: 'blocked/out.json' });
    expect(existsSync(join(root, 'blocked/out.json'))).toBe(false);
  });
});

describe('CLI project validation', () => {
  it('passes a valid project with configured scenes and assets', async () => {
    const root = makeFixture({
      config: {
        schemaVersion: '1.0',
        entry: 'src/main.ts',
        scenes: ['scenes/main.json'],
        assets: ['assets'],
      },
      files: {
        'scenes/main.json': serializeSceneDocument(createSceneTemplate('minimal', 'Valid Scene')),
        'assets/model.gltf': JSON.stringify({
          asset: { version: '2.0' },
          buffers: [{ uri: 'model.bin', byteLength: 4 }],
        }),
        'assets/model.bin': Buffer.from([1, 2, 3, 4]),
        'assets/texture.png': pngBytes(4, 5),
        'assets/binary.glb': makeGlb({ asset: { version: '2.0' }, meshes: [] }),
      },
    });
    const result = await cli(['validate', '--json', '--project', root], { json: true });
    expect(result.code).toBe(0);
    const envelope = mustJson(result);
    expect(envelope.ok).toBe(true);
    expect(envelope.command).toBe('validate project');
    expect(envelope.diagnostics).toEqual([]);
    const data = dataRecord(envelope);
    expect(data.valid).toBe(true);
    const scenes = data.scenes as { path: string; valid: boolean; errors: number; warnings: number; validation: { valid: boolean } }[];
    expect(scenes).toHaveLength(1);
    expect(scenes[0]).toMatchObject({ path: 'scenes/main.json', valid: true, errors: 0, warnings: 0 });
    const assets = data.assets as { files: { path: string; kind: string; valid: boolean }[]; summary: { files: number; models: number; textures: number; valid: number; invalid: number; bytes: number } };
    expect(assets.files.map((entry) => `${entry.path}:${entry.kind}:${String(entry.valid)}`)).toEqual([
      'assets/binary.glb:model:true',
      'assets/model.gltf:model:true',
      'assets/texture.png:texture:true',
    ]);
    expect(assets.summary).toMatchObject({ files: 3, models: 2, textures: 1, valid: 3, invalid: 0 });
    expect(assets.summary.bytes).toBeGreaterThan(0);

    const human = await cli(['validate', '--project', root]);
    expect(human.code).toBe(0);
    expect(human.stdout).toContain('Project validation: PASS');
    expect(human.stdout).toContain('Scenes: 1 checked (1 valid, 0 invalid)');
    expect(human.stdout).toContain('[valid] scenes/main.json (0 errors, 0 warnings)');
    expect(human.stdout).toContain('Assets: 3 files (3 valid, 0 invalid) from 1 configured paths');
    expect(human.stdout).toContain('Diagnostics: none');
  });

  it('reports import, export, subpath, default-import, deprecation, and physics peer problems', async () => {
    const root = makeFixture({
      source:
        "import DefaultThing from 'nexus3d';\n" +
        "import { createNexus, createNexsus, legacyHelper, ExperimentalThing } from 'nexus3d';\n" +
        "import { nope } from 'nexus3d/unknown';\n" +
        "import { createPhysics } from 'nexus3d/physics';\n" +
        'void DefaultThing; void createNexus; void createNexsus; void legacyHelper; void ExperimentalThing; void nope; void createPhysics;\n',
    });
    const result = await cli(['validate', '--json', '--project', root], { json: true });
    expect(result.code).toBe(1);
    const envelope = mustJson(result);
    expect(envelope.ok).toBe(false);
    expect(envelope.exitCode).toBe(1);
    const codes = envelope.diagnostics.map((entry) => entry.code);
    expect(codes).toContain('CLI_API_DEFAULT_IMPORT');
    expect(codes).toContain('CLI_API_UNKNOWN_EXPORT');
    expect(codes).toContain('CLI_API_UNKNOWN_SUBPATH');
    expect(codes).toContain('CLI_API_DEPRECATED');
    expect(codes).toContain('CLI_API_EXPERIMENTAL');
    expect(codes).toContain('CLI_PEER_OPTIONAL_MISSING');
    const unknownExport = envelope.diagnostics.find((entry) => entry.code === 'CLI_API_UNKNOWN_EXPORT');
    expect(unknownExport).toMatchObject({ severity: 'error', file: 'src/main.ts', line: 2 });
    expect(unknownExport?.message).toContain('createNexsus');
    expect(unknownExport?.hint).toContain('Did you mean "createNexus"?');
    const unknownSubpath = envelope.diagnostics.find((entry) => entry.code === 'CLI_API_UNKNOWN_SUBPATH');
    expect(unknownSubpath).toMatchObject({ severity: 'error', file: 'src/main.ts', line: 3 });
    expect(envelope.diagnostics.find((entry) => entry.code === 'CLI_API_DEPRECATED')?.severity).toBe('warning');
    expect(envelope.diagnostics.find((entry) => entry.code === 'CLI_API_EXPERIMENTAL')?.severity).toBe('warning');
    expect(envelope.diagnostics.find((entry) => entry.code === 'CLI_PEER_OPTIONAL_MISSING')?.severity).toBe('error');

    const wrongRange = makeFixture({
      source: "import { createPhysics } from 'nexus3d/physics';\nvoid createPhysics;\n",
      rapierVersion: '0.11.0',
    });
    const rangeResult = await cli(['validate', '--json', '--project', wrongRange], { json: true });
    expect(rangeResult.code).toBe(1);
    expect(mustJson(rangeResult).diagnostics.map((entry) => entry.code)).toContain('CLI_PEER_RANGE');
  });

  it('validates configuration structure, relative paths, missing configured paths, and malformed JSON', async () => {
    const invalidFields = makeFixture({
      config: { schemaVersion: '1.0', extra: true, entry: '../outside.ts' },
    });
    const result = await cli(['validate', '--json', '--project', invalidFields], { json: true });
    expect(result.code).toBe(1);
    const envelope = mustJson(result);
    const configDiagnostics = envelope.diagnostics.filter((entry) => entry.code === 'CLI_CONFIG_FIELD');
    expect(configDiagnostics).toHaveLength(2);
    expect(configDiagnostics.map((entry) => entry.path).sort()).toEqual(['entry', 'extra']);
    expect(configDiagnostics.find((entry) => entry.path === 'entry')?.message).toContain('stay inside the project root');

    const missingPaths = makeFixture({
      config: {
        schemaVersion: '1.0',
        source: ['missing-src'],
        scenes: ['scenes/missing.json'],
        assets: ['assets/missing.glb'],
      },
    });
    const missingResult = await cli(['validate', '--json', '--project', missingPaths], { json: true });
    expect(missingResult.code).toBe(1);
    const missingEnvelope = mustJson(missingResult);
    const missingCodes = missingEnvelope.diagnostics.map((entry) => entry.code);
    expect(missingCodes).toContain('CLI_SOURCE_MISSING');
    expect(missingCodes).toContain('CLI_SCENE_NOT_FOUND');
    expect(missingCodes).toContain('CLI_ASSET_MISSING');
    const missingData = dataRecord(missingEnvelope);
    expect((missingData.scenes as { exists: boolean; valid: boolean }[])[0]).toMatchObject({ exists: false, valid: false });
    expect((missingData.assets as { files: unknown[] }).files).toEqual([]);

    const malformed = makeFixture({ files: { 'nexus3d.config.json': '{ nope' } });
    const malformedResult = await cli(['validate', '--json', '--project', malformed], { json: true });
    expect(malformedResult.code).toBe(1);
    expect(mustJson(malformedResult).diagnostics[0]?.code).toBe('CLI_CONFIG_INVALID');

    const missingEntry = makeFixture({
      config: { schemaVersion: '1.0', entry: 'src/missing.ts' },
    });
    const missingEntryResult = await cli(['validate', '--json', '--project', missingEntry], { json: true });
    expect(missingEntryResult.code).toBe(1);
    expect(mustJson(missingEntryResult).diagnostics.map((entry) => entry.code)).toContain('CLI_ENTRY_MISSING');

    const badEntry = makeFixture({
      config: { schemaVersion: '1.0', entry: 'README.md' },
      files: { 'README.md': '# Not source\n' },
    });
    const badEntryResult = await cli(['validate', '--json', '--project', badEntry], { json: true });
    expect(badEntryResult.code).toBe(1);
    const badEntryEnvelope = mustJson(badEntryResult);
    const badEntryDiagnostic = badEntryEnvelope.diagnostics.find((entry) => entry.code === 'CLI_ENTRY_MISSING');
    expect(badEntryDiagnostic?.message).toContain('not a supported source file');

    const badSourceType = makeFixture({ config: { schemaVersion: '1.0', source: 'src' } });
    const badSourceResult = await cli(['validate', '--json', '--project', badSourceType], { json: true });
    expect(badSourceResult.code).toBe(1);
    const badSourceEnvelope = mustJson(badSourceResult);
    expect(badSourceEnvelope.diagnostics[0]).toMatchObject({ code: 'CLI_CONFIG_FIELD', path: 'source' });
    const badSourceInspect = await cli(['inspect', '--json', '--project', badSourceType], { json: true });
    expect(badSourceInspect.code).toBe(1);
    const badSourceData = dataRecord(mustJson(badSourceInspect));
    expect((badSourceData.project as { configuration: { source: unknown; sourceMode: string } }).configuration).toMatchObject({ source: null, sourceMode: 'default' });
    expect((badSourceData.source as { fileCount: number }).fileCount).toBe(1);
  });

  it('masks comments, strings, and regex literals and parses compact import syntax', async () => {
    const root = makeFixture({
      source:
        "import{createNexus}from'nexus3d';\n" +
        "export{Nexus}from'nexus3d';\n" +
        "const re = /require('nexus3d')/;\n" +
        'const text = "import { fake } from \'nexus3d\'";\n' +
        "// import { commentFake } from 'nexus3d';\n" +
        "/* require('nexus3d') */\n" +
        "const dyn = import('nexus3d');\n" +
        "const req = require('nexus3d');\n" +
        'void createNexus; void re; void text; void dyn; void req;\n',
    });
    const result = await cli(['validate', '--json', '--project', root], { json: true });
    expect(result.code).toBe(0);
    expect(mustJson(result).diagnostics).toEqual([]);
    const inspect = await cli(['inspect', '--json', '--project', root], { json: true });
    expect(inspect.code).toBe(0);
    const source = dataRecord(mustJson(inspect)).source as {
      importCount: number;
      imports: { names: string[]; typeOnly: boolean }[];
      symbols: Record<string, number>;
      entryPointsUsed: string[];
    };
    expect(source.importCount).toBe(4);
    expect(source.imports.map((entry) => entry.names)).toEqual([['createNexus'], ['Nexus'], [], []]);
    expect(source.symbols).toMatchObject({ createNexus: 1, Nexus: 1 });
    expect(source.entryPointsUsed).toEqual(['nexus3d']);

    const badReExport = makeFixture({ source: "export{badName}from'nexus3d';\n" });
    const badResult = await cli(['validate', '--json', '--project', badReExport], { json: true });
    expect(badResult.code).toBe(1);
    const badDiagnostic = mustJson(badResult).diagnostics.find((entry) => entry.code === 'CLI_API_UNKNOWN_EXPORT');
    expect(badDiagnostic?.message).toContain('badName');
    expect(badDiagnostic).toMatchObject({ file: 'src/main.ts', line: 1 });
  });

  it('reports project scene validation problems', async () => {
    const root = makeFixture({
      config: { schemaVersion: '1.0', scenes: ['scenes/bad.json'] },
      files: { 'scenes/bad.json': JSON.stringify({ schemaVersion: 1, name: 'Broken' }) },
    });
    const result = await cli(['validate', '--json', '--project', root], { json: true });
    expect(result.code).toBe(1);
    const envelope = mustJson(result);
    const data = dataRecord(envelope);
    expect(data.valid).toBe(false);
    expect((data.scenes as { valid: boolean; errors: number }[])[0]).toMatchObject({ valid: false });
    expect(envelope.diagnostics.some((entry) => entry.code === 'invalid-field' && entry.category === 'scene')).toBe(true);
    const human = await cli(['validate', '--project', root]);
    expect(human.code).toBe(1);
    expect(human.stdout).toContain('Project validation: FAIL');
    expect(human.stdout).toContain('[invalid] scenes/bad.json');
  });

  it('validates glTF, GLB, textures, and unsupported assets with detailed diagnostics', async () => {
    const root = makeFixture({
      config: { schemaVersion: '1.0', assets: ['assets', 'assets/notes.txt'] },
      files: {
        'assets/good/model.gltf': JSON.stringify({
          asset: { version: '2.0' },
          buffers: [{ uri: 'model.bin', byteLength: 4 }],
        }),
        'assets/good/model.bin': Buffer.from([1, 2, 3, 4]),
        'assets/good/tex.png': pngBytes(4, 5),
        'assets/good/ok.glb': makeGlb({ asset: { version: '2.0' }, meshes: [] }),
        'assets/bad/missing.gltf': JSON.stringify({
          asset: { version: '2.0' },
          buffers: [{ uri: 'nope.bin', byteLength: 4 }],
        }),
        'assets/bad/old.gltf': JSON.stringify({ asset: { version: '1.0' } }),
        'assets/bad/required.gltf': JSON.stringify({
          asset: { version: '2.0' },
          extensionsRequired: ['EXT_unknown_thing'],
        }),
        'assets/bad/mismatch.jpg': pngBytes(),
        'assets/bad/broken.glb': Buffer.from('not a glb'),
        'assets/bad/small.gltf': JSON.stringify({
          asset: { version: '2.0' },
          buffers: [{ uri: 'tiny.bin', byteLength: 8 }],
        }),
        'assets/bad/tiny.bin': Buffer.from([1, 2]),
        'assets/notes.txt': 'plain text',
      },
    });
    const result = await cli(['validate', '--json', '--project', root], { json: true });
    expect(result.code).toBe(1);
    const envelope = mustJson(result);
    const codes = envelope.diagnostics.map((entry) => entry.code);
    expect(codes).toContain('CLI_ASSET_INVALID');
    expect(codes).toContain('CLI_ASSET_UNSUPPORTED');
    expect(codes).toContain('CLI_ASSET_MISSING_RESOURCE');
    const missingResource = envelope.diagnostics.find((entry) => entry.code === 'CLI_ASSET_MISSING_RESOURCE');
    expect(missingResource?.file).toBe('assets/bad/missing.gltf');
    expect(missingResource?.path).toBe('buffers[0].uri');
    expect(envelope.diagnostics.some((entry) => entry.code === 'CLI_ASSET_INVALID' && entry.message.includes('does not match detected PNG'))).toBe(true);
    expect(envelope.diagnostics.some((entry) => entry.code === 'CLI_ASSET_INVALID' && entry.message.includes('smaller than declared byteLength'))).toBe(true);
    expect(envelope.diagnostics.some((entry) => entry.code === 'CLI_ASSET_UNSUPPORTED' && entry.message.includes('EXT_unknown_thing'))).toBe(true);
    expect(envelope.diagnostics.some((entry) => entry.code === 'CLI_ASSET_UNSUPPORTED' && entry.file === 'assets/notes.txt')).toBe(true);

    const data = dataRecord(envelope);
    const assets = data.assets as { files: { path: string; valid: boolean }[]; summary: { configuredPaths: number; files: number; models: number; textures: number; valid: number; invalid: number } };
    expect(assets.summary).toMatchObject({ configuredPaths: 2, files: 10, models: 7, textures: 2, valid: 3, invalid: 7 });
    expect(assets.files.find((entry) => entry.path === 'assets/good/tex.png')?.valid).toBe(true);
    expect(assets.files.find((entry) => entry.path === 'assets/good/ok.glb')?.valid).toBe(true);
    expect(assets.files.find((entry) => entry.path === 'assets/bad/mismatch.jpg')?.valid).toBe(false);
  });

  it('does not require the optional physics peer for type-only physics imports', async () => {
    const typeOnly = makeFixture({
      source:
        "import type { createPhysics } from 'nexus3d/physics';\n" +
        'export type CreatePhysics = typeof createPhysics;\n',
    });
    const typeResult = await cli(['validate', '--json', '--project', typeOnly], { json: true });
    expect(typeResult.code).toBe(0);
    expect(mustJson(typeResult).diagnostics).toEqual([]);
    const inspect = await cli(['inspect', '--json', '--project', typeOnly], { json: true });
    expect(inspect.code).toBe(0);
    const source = dataRecord(mustJson(inspect)).source as { imports: { typeOnly: boolean; entryPoint: string }[]; entryPointsUsed: string[] };
    expect(source.imports[0]).toMatchObject({ typeOnly: true, entryPoint: 'nexus3d/physics' });
    expect(source.entryPointsUsed).toEqual(['nexus3d/physics']);

    const inlineType = makeFixture({
      source:
        "import { type createPhysics } from 'nexus3d/physics';\n" +
        'export type CreatePhysics = typeof createPhysics;\n',
    });
    const inlineResult = await cli(['validate', '--json', '--project', inlineType], { json: true });
    expect(inlineResult.code).toBe(0);
    expect(mustJson(inlineResult).diagnostics).toEqual([]);
  });

  it('checks package and API metadata errors', async () => {
    const badPackage = tempRoot();
    writeFile(badPackage, 'package.json', '{ invalid');
    const packageResult = await cli(['validate', '--json', '--project', badPackage], { json: true });
    expect(packageResult.code).toBe(1);
    const packageEnvelope = mustJson(packageResult);
    expect(packageEnvelope.diagnostics.map((entry) => entry.code)).toContain('CLI_PACKAGE_INVALID');
    expect(packageEnvelope.diagnostics.map((entry) => entry.code)).toContain('CLI_ENGINE_NOT_FOUND');

    const badVersion = makeFixture({
      metadata: { ...baseMetadata(), package: { name: 'nexus3d', version: '9.9.9', type: 'module', license: 'UNLICENSED' } },
    });
    const versionResult = await cli(['validate', '--json', '--project', badVersion], { json: true });
    expect(versionResult.code).toBe(1);
    expect(mustJson(versionResult).diagnostics.map((entry) => entry.code)).toContain('CLI_API_METADATA_VERSION');

    const noMetadata = makeFixture({ files: {} });
    rmSync(join(noMetadata, 'node_modules/nexus3d/nexus3d-api.json'));
    const missingResult = await cli(['validate', '--json', '--project', noMetadata], { json: true });
    expect(missingResult.code).toBe(1);
    expect(mustJson(missingResult).diagnostics.map((entry) => entry.code)).toContain('CLI_API_METADATA_MISSING');
  });
});

describe('CLI build command', () => {
  it('prints the resolved command with --dry-run and runs a configured build command', async () => {
    const root = makeFixture({
      config: { schemaVersion: '1.0', build: { command: 'node -e "console.log(\'build-ok\')"' } },
    });
    const dryRun = await cli(['build', '--dry-run', '--json', '--project', root], { json: true });
    expect(dryRun.code).toBe(0);
    const dryEnvelope = mustJson(dryRun);
    expect(dryEnvelope.ok).toBe(true);
    expect(dryEnvelope.command).toBe('build');
    expect(dataRecord(dryEnvelope)).toMatchObject({
      command: 'node -e "console.log(\'build-ok\')"',
      source: 'config',
      cwd: resolve(root),
      dryRun: true,
      executed: false,
      exitCode: null,
      stdout: '',
      stderr: '',
    });
    const dryHuman = await cli(['build', '--dry-run', '--project', root]);
    expect(dryHuman.code).toBe(0);
    expect(dryHuman.stdout).toContain('Would run:');

    const runResult = await cli(['build', '--json', '--project', root], { json: true });
    expect(runResult.code).toBe(0);
    const runEnvelope = mustJson(runResult);
    expect(runEnvelope.ok).toBe(true);
    expect(runEnvelope.diagnostics).toEqual([]);
    const runData = dataRecord(runEnvelope);
    expect(runData).toMatchObject({ source: 'config', dryRun: false, executed: true, exitCode: 0 });
    expect(runData.stdout).toContain('build-ok');
    expect(runData.stderr).toBe('');

    const runHuman = await cli(['build', '--project', root]);
    expect(runHuman.code).toBe(0);
    expect(runHuman.stdout).toContain('build-ok');
    expect(runHuman.stdout).toContain('Build succeeded.');
  });

  it('uses the package build script when no build command is configured and reports failures', async () => {
    const scriptRoot = makeFixture({
      packageJson: {
        name: 'fixture-app',
        version: '1.0.0',
        private: true,
        type: 'module',
        scripts: { build: 'node -e "console.log(\'script-build\')"' },
        dependencies: { nexus3d: '1.0.0', three: '0.187.0' },
      },
    });
    const scriptResult = await cli(['build', '--json', '--project', scriptRoot], { json: true });
    expect(scriptResult.code).toBe(0);
    const scriptEnvelope = mustJson(scriptResult);
    const scriptData = dataRecord(scriptEnvelope);
    expect(scriptData).toMatchObject({ command: 'npm run build', source: 'package-script', executed: true, exitCode: 0 });
    expect(scriptData.stdout).toContain('script-build');

    const failing = makeFixture({
      config: { schemaVersion: '1.0', build: { command: 'node -e "process.exit(3)"' } },
    });
    const failResult = await cli(['build', '--json', '--project', failing], { json: true });
    expect(failResult.code).toBe(1);
    const failEnvelope = mustJson(failResult);
    expect(failEnvelope.ok).toBe(false);
    expect(failEnvelope.exitCode).toBe(1);
    expect(failEnvelope.diagnostics[0]?.code).toBe('CLI_BUILD_FAILED');
    const failData = dataRecord(failEnvelope);
    expect(failData).toMatchObject({ executed: true, exitCode: 3, dryRun: false });
    const failHuman = await cli(['build', '--project', failing]);
    expect(failHuman.code).toBe(1);
    expect(failHuman.stdout).toContain('Build failed with exit code 3.');
  });

  it('reports missing build configuration and invalid preflight files', async () => {
    const noBuild = makeFixture();
    const missing = await cli(['build', '--json', '--project', noBuild], { json: true });
    expect(missing.code).toBe(1);
    const missingEnvelope = mustJson(missing);
    expect(missingEnvelope.diagnostics[0]?.code).toBe('CLI_BUILD_NOT_CONFIGURED');
    expect(dataRecord(missingEnvelope)).toMatchObject({ command: null, source: null, executed: false, exitCode: null });

    const dryRunMissing = await cli(['build', '--dry-run', '--project', noBuild]);
    expect(dryRunMissing.code).toBe(1);
    expect(dryRunMissing.stdout).toContain('CLI_BUILD_NOT_CONFIGURED');

    const badConfig = makeFixture({
      files: { 'nexus3d.config.json': '{ broken' },
    });
    const invalid = await cli(['build', '--json', '--project', badConfig], { json: true });
    expect(invalid.code).toBe(1);
    const invalidEnvelope = mustJson(invalid);
    expect(invalidEnvelope.diagnostics[0]?.code).toBe('CLI_CONFIG_INVALID');
    expect(dataRecord(invalidEnvelope)).toMatchObject({ command: null, executed: false });

    const emptyRoot = tempRoot();
    const noPackage = await cli(['build', '--json', '--project', emptyRoot], { json: true });
    expect(noPackage.code).toBe(1);
    expect(mustJson(noPackage).diagnostics.map((entry) => entry.code)).toContain('CLI_PACKAGE_NOT_FOUND');
  });
});

describe('CLI documentation guards', () => {
  it('documents every CLI diagnostic code in docs/CLI.md', () => {
    const source = readFileSync(resolve(ROOT, 'src/cli/diagnostics.ts'), 'utf8');
    const definitions = source.match(/const DIAGNOSTIC_DEFINITIONS = \{([\s\S]*?)\n\} as const/)?.[1] ?? '';
    const codes = [...definitions.matchAll(/^\s+(CLI_[A-Z0-9_]+):/gm)].map((match) => match[1] ?? '');
    const doc = readFileSync(resolve(ROOT, 'docs/CLI.md'), 'utf8');
    const documented = new Set(
      [...doc.matchAll(/^\|\s*`(CLI_[A-Z0-9_]+)`\s*\|/gm)].map((match) => match[1] ?? ''),
    );
    expect(codes.length).toBeGreaterThan(35);
    expect(codes.filter((code) => !documented.has(code))).toEqual([]);
    expect([...documented].filter((code) => !codes.includes(code))).toEqual([]);
  });
});

describe('CLI JSON envelope contract', () => {
  it('uses a stable envelope shape and diagnostic fields in both output modes', async () => {
    const root = makeFixture({
      config: { schemaVersion: '1.0', scenes: ['scenes/bad.json'] },
      files: { 'scenes/bad.json': JSON.stringify({ schemaVersion: 1, name: 'Broken' }) },
    });
    const jsonResult = await cli(['validate', '--json', '--project', root], { json: true });
    expect(jsonResult.stderr).toBe('');
    const envelope = mustJson(jsonResult);
    expect(Object.keys(envelope)).toEqual([
      'schemaVersion',
      'tool',
      'toolVersion',
      'command',
      'ok',
      'exitCode',
      'projectRoot',
      'summary',
      'diagnostics',
      'data',
    ]);
    expect(envelope.schemaVersion).toBe('1.0');
    expect(envelope.tool).toBe('nexus3d');
    expect(envelope.toolVersion).toBe(CLI_VERSION);
    expect(envelope.command).toBe('validate project');
    expect(envelope.ok).toBe(false);
    expect(envelope.exitCode).toBe(1);
    expect(envelope.projectRoot).toBe(resolve(root));
    expect(envelope.summary.total).toBe(envelope.diagnostics.length);
    expect(envelope.summary.errors).toBeGreaterThan(0);
    expect(envelope.summary.errors + envelope.summary.warnings + envelope.summary.info).toBe(envelope.summary.total);
    for (const entry of envelope.diagnostics) {
      expect(typeof entry.code).toBe('string');
      expect(['error', 'warning', 'info']).toContain(entry.severity);
      expect(typeof entry.category).toBe('string');
      expect(typeof entry.message).toBe('string');
      expect(entry.message.length).toBeGreaterThan(0);
      if (entry.hint !== undefined) expect(typeof entry.hint).toBe('string');
    }
    expect(envelope.data).not.toBeNull();

    const humanResult = await cli(['validate', '--project', root]);
    expect(humanResult.code).toBe(1);
    expect(humanResult.stderr).toBe('');
    expect(humanResult.stdout).toContain('Project validation: FAIL');
    expect(humanResult.stdout).toContain('Diagnostics:');
    expect(() => JSON.parse(humanResult.stdout)).toThrow();
  });

  it('keeps --json output valid when usage errors are raised after command dispatch', async () => {
    const root = makeFixture();
    const result = await cli(
      ['inspect', 'api', '--kind', 'widget', '--json', '--project', root],
      { json: true },
    );
    expect(result.code).toBe(2);
    expect(result.stderr).toBe('');
    const envelope = mustJson(result);
    expect(envelope.command).toBe('inspect api');
    expect(envelope.ok).toBe(false);
    expect(envelope.exitCode).toBe(2);
    expect(envelope.projectRoot).toBe(resolve(root));
    expect(envelope.diagnostics[0]).toMatchObject({ code: 'CLI_INVALID_ARGUMENT', severity: 'error', category: 'usage' });
    expect(envelope.data).toBeNull();
  });
});
