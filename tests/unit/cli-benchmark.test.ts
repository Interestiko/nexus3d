import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runCli } from '../../src/cli/run.js';

interface TestDiagnostic {
  readonly code: string;
  readonly severity: string;
  readonly category: string;
  readonly message: string;
  readonly hint?: string;
}

interface TestEnvelope {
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

const roots: string[] = [];

afterEach(() => {
  while (roots.length > 0) {
    const root = roots.pop();
    if (root !== undefined) rmSync(root, { recursive: true, force: true });
  }
});

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'nexus3d-cli-benchmark-'));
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

describe('CLI benchmark command', () => {
  it('lists scenarios without loading an engine or browser', async () => {
    const root = tempRoot();
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', version: '1.0.0' }));
    const result = await invoke(
      [
        'benchmark',
        '--list',
        '--scenario',
        'draw-calls',
        '--frames',
        '10',
        '--warmup',
        '2',
        '--backend',
        'webgl2',
        '--gpu-timing',
        '--json',
        '--project',
        root,
      ],
      root,
    );
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.json).not.toBeNull();
    const envelope = result.json as TestEnvelope;
    expect(envelope.command).toBe('benchmark');
    expect(envelope.ok).toBe(true);
    expect(envelope.exitCode).toBe(0);
    expect(envelope.diagnostics).toEqual([]);
    const data = envelope.data as {
      scenarios: { name: string; title: string; description: string }[];
      defaults: Record<string, unknown>;
      limits: { backends: string[]; frames: { min: number; max: number }; warmup: { min: number; max: number } };
    };
    expect(data.scenarios.map((scenario) => scenario.name)).toEqual([
      'baseline',
      'draw-calls',
      'shadows',
      'shader-effects',
    ]);
    expect(data.scenarios.every((scenario) => scenario.title.length > 0 && scenario.description.length > 0)).toBe(true);
    expect(data.defaults).toEqual({
      scenario: 'all',
      frames: 60,
      warmup: 10,
      backend: 'auto',
      gpuTiming: false,
    });
    expect(data.limits).toEqual({
      frames: { min: 1, max: 600 },
      warmup: { min: 0, max: 120 },
      backends: ['auto', 'webgpu', 'webgl2'],
    });

    const human = await invoke(['benchmark', '--list', '--project', root], root);
    expect(human.code).toBe(0);
    expect(human.json).toBeNull();
    expect(human.stdout).toContain('Nexus3D benchmark scenarios:');
    expect(human.stdout).toContain('draw-calls: Draw-call stress');
    expect(human.stdout).toContain('shader-effects: High-quality effects');
    expect(human.stderr).toBe('');
  });

  it('rejects invalid benchmark options with usage exit code 2', async () => {
    const root = tempRoot();
    const cases: { args: string[]; code: string }[] = [
      { args: ['benchmark', '--scenario', 'unknown', '--json', '--project', root], code: 'CLI_INVALID_ARGUMENT' },
      { args: ['benchmark', '--frames', '0', '--json', '--project', root], code: 'CLI_INVALID_ARGUMENT' },
      { args: ['benchmark', '--frames', '601', '--json', '--project', root], code: 'CLI_INVALID_ARGUMENT' },
      { args: ['benchmark', '--frames', '1.5', '--json', '--project', root], code: 'CLI_INVALID_ARGUMENT' },
      { args: ['benchmark', '--frames', 'abc', '--json', '--project', root], code: 'CLI_INVALID_ARGUMENT' },
      { args: ['benchmark', '--warmup', '121', '--json', '--project', root], code: 'CLI_INVALID_ARGUMENT' },
      { args: ['benchmark', '--warmup', '-1', '--json', '--project', root], code: 'CLI_MISSING_OPTION_VALUE' },
      { args: ['benchmark', '--backend', 'vulkan', '--json', '--project', root], code: 'CLI_INVALID_ARGUMENT' },
      { args: ['benchmark', 'extra', '--json', '--project', root], code: 'CLI_INVALID_ARGUMENT' },
      { args: ['benchmark', '--unknown', '--json', '--project', root], code: 'CLI_UNKNOWN_OPTION' },
    ];
    for (const entry of cases) {
      const result = await invoke(entry.args, root);
      expect(result.code, entry.args.join(' ')).toBe(2);
      expect(result.stderr).toBe('');
      expect(result.json?.ok).toBe(false);
      expect(result.json?.exitCode).toBe(2);
      expect(result.json?.command).toBe('benchmark');
      expect(result.json?.diagnostics[0]).toMatchObject({
        code: entry.code,
        severity: 'error',
        category: 'usage',
      });
      expect(result.json?.data).toBeNull();
    }
  });

  it('reports CLI_BENCHMARK_UNAVAILABLE when the engine harness build is missing', async () => {
    const root = tempRoot();
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ name: 'nexus3d', version: '1.0.0', type: 'module' }),
    );
    const result = await invoke(['benchmark', '--scenario', 'baseline', '--json', '--project', root], root);
    expect(result.code).toBe(1);
    expect(result.stderr).toBe('');
    const envelope = result.json as TestEnvelope;
    expect(envelope.command).toBe('benchmark');
    expect(envelope.ok).toBe(false);
    expect(envelope.exitCode).toBe(1);
    expect(envelope.projectRoot).toBe(resolve(root));
    const diagnostic = envelope.diagnostics.find((entry) => entry.code === 'CLI_BENCHMARK_UNAVAILABLE');
    expect(diagnostic).toMatchObject({
      severity: 'error',
      category: 'environment',
    });
    expect(diagnostic?.message).toContain('benchmark harness build is missing');
    expect(diagnostic?.hint).toContain('build:lib');
    expect(envelope.data).toMatchObject({
      requestedBackend: 'auto',
      gpuTimingRequested: false,
      frames: 60,
      warmup: 10,
      backend: null,
      browser: null,
      environment: null,
      scenarios: [],
      summary: { scenarios: 0, bottlenecks: 0, suggestions: 0, critical: 0, warnings: 0 },
    });

    const human = await invoke(['benchmark', '--scenario', 'baseline', '--project', root], root);
    expect(human.code).toBe(1);
    expect(human.stdout).toContain('CLI_BENCHMARK_UNAVAILABLE');
    expect(human.stderr).toBe('');
  });

  it('shows benchmark help in general and topic help', async () => {
    const general = await invoke(['help']);
    expect(general.code).toBe(0);
    expect(general.stdout).toContain('benchmark [options]');

    const topic = await invoke(['help', 'benchmark']);
    expect(topic.code).toBe(0);
    expect(topic.stdout).toContain('Usage: nexus3d benchmark');
    expect(topic.stdout).toContain('--scenario <name|all>');
    expect(topic.stdout).toContain('--frames <1..600>');
    expect(topic.stdout).toContain('--gpu-timing');
    expect(topic.stdout).toContain('CLI_BENCHMARK_UNAVAILABLE');
    expect(topic.stdout).toContain('CLI_BENCHMARK_FAILED');

    const alias = await invoke(['benchmark', '--help']);
    expect(alias.code).toBe(0);
    expect(alias.stdout).toContain('Usage: nexus3d benchmark');
  });
});
