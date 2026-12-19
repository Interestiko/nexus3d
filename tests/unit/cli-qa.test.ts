import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CliUsageError } from '../../src/cli/diagnostics.js';
import { parseQaOptions } from '../../src/cli/qa.js';
import { runCli } from '../../src/cli/run.js';

interface TestDiagnostic {
  readonly code: string;
  readonly severity: string;
  readonly category: string;
  readonly message: string;
  readonly hint?: string;
}

interface TestEnvelope {
  readonly schemaVersion: string;
  readonly tool: string;
  readonly toolVersion: string;
  readonly command: string;
  readonly ok: boolean;
  readonly exitCode: number;
  readonly projectRoot: string | null;
  readonly summary: { readonly errors: number; readonly warnings: number; readonly info: number; readonly total: number };
  readonly diagnostics: readonly TestDiagnostic[];
  readonly data: Record<string, unknown> | null;
}

interface RunResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly json: TestEnvelope | null;
}

const ROOT = process.cwd();
const CLI_VERSION = (JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')) as { version: string }).version;
const roots: string[] = [];

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop();
    if (root !== undefined) rmSync(root, { recursive: true, force: true });
  }
});

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'nexus3d-cli-qa-'));
  roots.push(root);
  return root;
}

async function invoke(argv: readonly string[], cwd?: string): Promise<RunResult> {
  let stdout = '';
  let stderr = '';
  const code = await runCli(argv, {
    ...(cwd !== undefined ? { cwd } : {}),
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
  });
  let json: TestEnvelope | null = null;
  try {
    json = JSON.parse(stdout) as TestEnvelope;
  } catch {
    json = null;
  }
  return { code, stdout, stderr, json };
}

describe('CLI QA options', () => {
  it('uses defaults and parses every option', () => {
    expect(parseQaOptions({})).toEqual({
      suite: 'all',
      backend: 'auto',
      references: null,
      updateReferences: false,
      report: 'qa-report.json',
      list: false,
    });
    expect(
      parseQaOptions({
        suite: 'visual',
        backend: 'webgl2',
        references: 'custom/refs',
        'update-references': true,
        report: 'reports/qa.json',
        list: true,
      }),
    ).toEqual({
      suite: 'visual',
      backend: 'webgl2',
      references: 'custom/refs',
      updateReferences: true,
      report: 'reports/qa.json',
      list: true,
    });
  });

  it('rejects invalid suite, backend, and empty report values', () => {
    const cases: { flags: Record<string, string | boolean>; pattern: RegExp }[] = [
      { flags: { suite: 'network' }, pattern: /Unknown QA suite "network"/ },
      { flags: { backend: 'vulkan' }, pattern: /Unknown QA backend "vulkan"/ },
      { flags: { report: '   ' }, pattern: /must not be empty/ },
    ];
    for (const entry of cases) {
      expect(() => parseQaOptions(entry.flags)).toThrow(CliUsageError);
      expect(() => parseQaOptions(entry.flags)).toThrow(entry.pattern);
    }
  });
});

describe('CLI qa command', () => {
  it('lists suites, tests, and visual cases without loading an engine or browser', async () => {
    const root = tempRoot();
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', version: '1.0.0' }));
    const result = await invoke(['qa', '--list', '--json', '--project', root], root);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.json).not.toBeNull();
    const envelope = result.json as TestEnvelope;
    expect(envelope.schemaVersion).toBe('1.0');
    expect(envelope.tool).toBe('nexus3d');
    expect(envelope.toolVersion).toBe(CLI_VERSION);
    expect(envelope.command).toBe('qa');
    expect(envelope.ok).toBe(true);
    expect(envelope.exitCode).toBe(0);
    expect(envelope.projectRoot).toBe(resolve(root));
    expect(envelope.diagnostics).toEqual([]);
    expect(envelope.summary).toEqual({ errors: 0, warnings: 0, info: 0, total: 0 });
    const data = envelope.data as {
      suites: { name: string; title: string; description: string; tests: { id: string; name: string }[] }[];
      visualCases: { caseName: string; file: string; description: string }[];
      defaults: Record<string, unknown>;
      limits: { backends: string[]; suites: string[]; visual: { width: number; height: number; thresholds: Record<string, number> } };
    };
    expect(data.suites.map((suite) => suite.name)).toEqual(['rendering', 'backend', 'shader', 'visual']);
    expect(data.suites.map((suite) => suite.tests.length)).toEqual([12, 5, 4, 6]);
    expect(data.suites.every((suite) => suite.title.length > 0 && suite.description.length > 0)).toBe(true);
    expect(data.suites.every((suite) => suite.tests.every((test) => test.id.startsWith(`${suite.name}/`) && test.name.length > 0))).toBe(true);
    expect(data.visualCases.map((visualCase) => visualCase.caseName)).toEqual([
      'lighting',
      'shadows',
      'materials',
      'colors',
      'geometry',
      'pipeline',
    ]);
    expect(data.visualCases.every((visualCase) => visualCase.file === `${visualCase.caseName}.png` && visualCase.description.length > 0)).toBe(true);
    expect(data.defaults).toEqual({
      suite: 'all',
      backend: 'auto',
      updateReferences: false,
      report: 'qa-report.json',
    });
    expect(data.limits.backends).toEqual(['auto', 'webgpu', 'webgl2']);
    expect(data.limits.suites).toEqual(['all', 'rendering', 'backend', 'shader', 'visual']);
    expect(data.limits.visual).toEqual({
      width: 480,
      height: 360,
      thresholds: { pixelDifference: 12, maxChangedRatio: 0.03, maxMeanDifference: 3 },
    });
    expect(existsSync(join(root, 'qa-report.json'))).toBe(false);

    const human = await invoke(['qa', '--list', '--project', root], root);
    expect(human.code).toBe(0);
    expect(human.json).toBeNull();
    expect(human.stdout).toContain('Nexus3D QA suites:');
    expect(human.stdout).toContain('rendering: Rendering tests - 12 tests');
    expect(human.stdout).toContain('backend: Backend tests - 5 tests');
    expect(human.stdout).toContain('shader: Shader tests - 4 tests');
    expect(human.stdout).toContain('visual: Visual regression tests - 6 tests');
    expect(human.stdout).toContain('Visual cases (480x360):');
    expect(human.stdout).toContain('lighting: lighting.png');
    expect(human.stdout).toContain('pipeline: pipeline.png');
    expect(human.stdout).toContain('Defaults: suite=all, backend=auto, references=engine qa/references, updateReferences=false, report=qa-report.json');
    expect(human.stderr).toBe('');
  });

  it('rejects invalid qa options with usage exit code 2', async () => {
    const root = tempRoot();
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', version: '1.0.0' }));
    const cases: { args: string[]; code: string }[] = [
      { args: ['qa', '--suite', 'network', '--json', '--project', root], code: 'CLI_INVALID_ARGUMENT' },
      { args: ['qa', '--backend', 'vulkan', '--json', '--project', root], code: 'CLI_INVALID_ARGUMENT' },
      { args: ['qa', '--json', '--project', root, '--suite'], code: 'CLI_MISSING_OPTION_VALUE' },
      { args: ['qa', '--json', '--project', root, '--report'], code: 'CLI_MISSING_OPTION_VALUE' },
      { args: ['qa', '--json', '--project', root, '--references'], code: 'CLI_MISSING_OPTION_VALUE' },
      { args: ['qa', '--update-references=true', '--json', '--project', root], code: 'CLI_INVALID_ARGUMENT' },
      { args: ['qa', 'extra', '--json', '--project', root], code: 'CLI_INVALID_ARGUMENT' },
      { args: ['qa', '--unknown', '--json', '--project', root], code: 'CLI_UNKNOWN_OPTION' },
    ];
    for (const entry of cases) {
      const result = await invoke(entry.args, root);
      expect(result.code, entry.args.join(' ')).toBe(2);
      expect(result.stderr, entry.args.join(' ')).toBe('');
      expect(result.json?.ok).toBe(false);
      expect(result.json?.exitCode).toBe(2);
      expect(result.json?.command).toBe('qa');
      expect(result.json?.diagnostics[0]).toMatchObject({
        code: entry.code,
        severity: 'error',
        category: 'usage',
      });
      expect(result.json?.data).toBeNull();
    }
    const human = await invoke(['qa', '--suite', 'network', '--project', root], root);
    expect(human.code).toBe(2);
    expect(human.stdout).toBe('');
    expect(human.stderr).toContain('CLI_INVALID_ARGUMENT');
    expect(human.stderr).toContain('Unknown QA suite "network"');
  });

  it('reports CLI_QA_UNAVAILABLE when the QA harness build is missing and still writes the report', async () => {
    const root = tempRoot();
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'nexus3d', version: '1.0.0', type: 'module' }));
    const result = await invoke(['qa', '--json', '--project', root], root);
    expect(result.code).toBe(1);
    expect(result.stderr).toBe('');
    const envelope = result.json as TestEnvelope;
    expect(envelope.command).toBe('qa');
    expect(envelope.ok).toBe(false);
    expect(envelope.exitCode).toBe(1);
    expect(envelope.projectRoot).toBe(resolve(root));
    expect(envelope.toolVersion).toBe(CLI_VERSION);
    const diagnostic = envelope.diagnostics.find((entry) => entry.code === 'CLI_QA_UNAVAILABLE');
    expect(diagnostic).toMatchObject({ severity: 'error', category: 'environment' });
    expect(diagnostic?.message).toContain('QA harness build is missing');
    expect(diagnostic?.hint).toContain('build:lib');
    expect(envelope.summary.errors).toBeGreaterThan(0);
    const data = envelope.data as {
      schemaVersion: string;
      tool: string;
      toolVersion: string;
      generatedAt: string;
      durationMs: number;
      requestedBackend: string;
      requestedSuites: string[];
      backend: Record<string, unknown>;
      browser: unknown;
      environment: { node: string; platform: string; arch: string; browser: unknown };
      references: { directory: string; updated: boolean; updatedFiles: string[]; thresholds: Record<string, number> };
      reportFile: string;
      tests: unknown[];
      summary: Record<string, unknown>;
      warnings: unknown[];
      errorCodes: unknown[];
      diagnostics: TestDiagnostic[];
      visual: { width: number; height: number };
    };
    expect(data.schemaVersion).toBe('1.0');
    expect(data.tool).toBe('nexus3d');
    expect(data.toolVersion).toBe(CLI_VERSION);
    expect(Number.isNaN(Date.parse(data.generatedAt))).toBe(false);
    expect(data.durationMs).toBeGreaterThanOrEqual(0);
    expect(data.requestedBackend).toBe('auto');
    expect(data.requestedSuites).toEqual(['rendering', 'backend', 'shader', 'visual']);
    expect(data.backend).toEqual({
      requested: 'auto',
      selected: null,
      fallbackReason: null,
      webgpuAvailable: null,
      webgl2Available: null,
      capabilities: null,
    });
    expect(data.browser).toBeNull();
    expect(data.environment.node).toBe(process.version);
    expect(data.environment.browser).toBeNull();
    expect(data.references).toEqual({
      directory: 'qa/references',
      updated: false,
      updatedFiles: [],
      thresholds: { pixelDifference: 12, maxChangedRatio: 0.03, maxMeanDifference: 3 },
    });
    expect(data.reportFile).toBe('qa-report.json');
    expect(data.tests).toEqual([]);
    expect(data.summary).toMatchObject({ total: 0, passed: 0, failed: 0, skipped: 0, warnings: 0 });
    expect(data.warnings).toEqual([]);
    expect(data.errorCodes).toEqual([]);
    expect(data.visual).toEqual({ width: 480, height: 360 });
    expect(data.diagnostics.some((entry) => entry.code === 'CLI_QA_UNAVAILABLE')).toBe(true);
    expect(data.diagnostics).toEqual(envelope.diagnostics);
    const reportFile = join(root, 'qa-report.json');
    expect(existsSync(reportFile)).toBe(true);
    expect(JSON.parse(readFileSync(reportFile, 'utf8'))).toEqual(envelope.data);

    const human = await invoke(['qa', '--project', root], root);
    expect(human.code).toBe(1);
    expect(human.stdout).toContain('Nexus3D QA - nexus3d');
    expect(human.stdout).toContain('Tests:\n  No tests ran.');
    expect(human.stdout).toContain('Report file: qa-report.json');
    expect(human.stdout).toContain('CLI_QA_UNAVAILABLE');
    expect(human.stderr).toBe('');
  });

  it('resolves custom references and report paths relative to the project root', async () => {
    const root = tempRoot();
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'nexus3d', version: '1.0.0', type: 'module' }));
    const result = await invoke(
      [
        'qa',
        '--suite',
        'visual',
        '--backend',
        'webgl2',
        '--references',
        'custom/refs',
        '--report',
        'reports/qa-result.json',
        '--json',
        '--project',
        root,
      ],
      root,
    );
    expect(result.code).toBe(1);
    const envelope = result.json as TestEnvelope;
    const data = envelope.data as {
      requestedSuites: string[];
      requestedBackend: string;
      references: { directory: string };
      reportFile: string;
    };
    expect(data.requestedSuites).toEqual(['visual']);
    expect(data.requestedBackend).toBe('webgl2');
    expect(data.references.directory).toBe('custom/refs');
    expect(data.reportFile).toBe('reports/qa-result.json');
    const reportFile = join(root, 'reports', 'qa-result.json');
    expect(existsSync(reportFile)).toBe(true);
    expect(JSON.parse(readFileSync(reportFile, 'utf8'))).toEqual(envelope.data);
    expect(envelope.diagnostics.some((entry) => entry.code === 'CLI_QA_UNAVAILABLE')).toBe(true);
  });

  it('shows qa help in general and topic help', async () => {
    const general = await invoke(['help']);
    expect(general.code).toBe(0);
    expect(general.stdout).toContain('qa [options]');
    expect(general.stdout).toContain('Run rendering, backend, shader, and visual regression tests');

    const topic = await invoke(['help', 'qa']);
    expect(topic.code).toBe(0);
    expect(topic.stdout).toContain('Usage: nexus3d qa');
    expect(topic.stdout).toContain('--suite <rendering|backend|shader|visual|all>');
    expect(topic.stdout).toContain('--backend <auto|webgpu|webgl2>');
    expect(topic.stdout).toContain('--references <dir>');
    expect(topic.stdout).toContain('--update-references');
    expect(topic.stdout).toContain('--report <file>');
    expect(topic.stdout).toContain('--list');
    expect(topic.stdout).toContain('CLI_QA_UNAVAILABLE');
    expect(topic.stdout).toContain('CLI_QA_FAILED');
    expect(topic.stdout).toContain('CLI_QA_REFERENCE_MISSING');

    const alias = await invoke(['qa', '--help']);
    expect(alias.code).toBe(0);
    expect(alias.stdout).toContain('Usage: nexus3d qa');
  });
});
