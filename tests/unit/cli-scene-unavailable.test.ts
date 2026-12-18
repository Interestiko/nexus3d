import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('three', () => {
  throw new Error("Cannot find package 'three' imported from test");
});

import { runCli } from '../../src/cli/run.js';
import { createSceneTemplate, serializeSceneDocument } from '../../src/cli/scene.js';
import { sceneValidatorDiagnostic } from '../../src/cli/scene.js';

interface TestEnvelope {
  readonly command: string;
  readonly ok: boolean;
  readonly exitCode: number;
  readonly diagnostics: { readonly code: string; readonly severity: string; readonly hint?: string }[];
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

function makeProject(): string {
  const root = mkdtempSync(join(tmpdir(), 'nexus3d-cli-scene-unavailable-'));
  roots.push(root);
  mkdirSync(join(root, 'scenes'), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'fixture-app', version: '1.0.0', type: 'module' }));
  writeFileSync(
    join(root, 'nexus3d.config.json'),
    JSON.stringify({ schemaVersion: '1.0', scenes: ['scenes/main.json'] }),
  );
  writeFileSync(
    join(root, 'scenes', 'main.json'),
    serializeSceneDocument(createSceneTemplate('minimal', 'Unavailable Validator')),
  );
  return root;
}

async function cli(args: readonly string[], cwd: string): Promise<RunResult> {
  let stdout = '';
  let stderr = '';
  const code = await runCli(args, {
    cwd,
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
    stdinText: '',
  });
  let json: TestEnvelope | null = null;
  if (args.includes('--json')) json = JSON.parse(stdout) as TestEnvelope;
  return { code, stdout, stderr, json };
}

function dataRecord(envelope: TestEnvelope): Record<string, unknown> {
  if (envelope.data === null || typeof envelope.data !== 'object' || Array.isArray(envelope.data)) {
    throw new Error('Expected data object.');
  }
  return envelope.data as Record<string, unknown>;
}

describe('CLI scene validation without the Three.js peer', () => {
  it('reports CLI_SCENE_VALIDATOR_UNAVAILABLE and keeps other project diagnostics', async () => {
    const root = makeProject();
    const result = await cli(['validate', '--json', '--project', root], root);
    expect(result.code).toBe(1);
    expect(result.stderr).toBe('');
    if (result.json === null) throw new Error('Expected JSON output.');
    const envelope = result.json;
    expect(envelope.ok).toBe(false);
    expect(envelope.exitCode).toBe(1);
    const codes = envelope.diagnostics.map((entry) => entry.code);
    expect(codes).toContain('CLI_SCENE_VALIDATOR_UNAVAILABLE');
    expect(codes).toContain('CLI_ENGINE_NOT_FOUND');
    expect(codes).not.toContain('CLI_UNEXPECTED_ERROR');
    const unavailable = envelope.diagnostics.find((entry) => entry.code === 'CLI_SCENE_VALIDATOR_UNAVAILABLE');
    expect(unavailable).toMatchObject({ severity: 'error', hint: expect.stringContaining('three') });
    const data = dataRecord(envelope);
    expect(data.valid).toBe(false);
    const scenes = data.scenes as { exists: boolean; valid: boolean; validation: unknown }[];
    expect(scenes).toHaveLength(1);
    expect(scenes[0]).toMatchObject({ exists: true, valid: false, validation: null });

    const human = await cli(['validate', '--project', root], root);
    expect(human.code).toBe(1);
    expect(human.stdout).toContain('CLI_SCENE_VALIDATOR_UNAVAILABLE');
    expect(human.stdout).toContain('validation unavailable');
    expect(human.stdout).toContain('CLI_ENGINE_NOT_FOUND');
  });

  it('reports the unavailable validator from validate scene, inspect scene, and generate scene', async () => {
    const root = makeProject();
    const validate = await cli(['validate', 'scene', 'scenes/main.json', '--json', '--project', root], root);
    expect(validate.code).toBe(1);
    if (validate.json === null) throw new Error('Expected JSON output.');
    expect(validate.json.diagnostics[0]?.code).toBe('CLI_SCENE_VALIDATOR_UNAVAILABLE');
    expect(dataRecord(validate.json)).toMatchObject({ file: 'scenes/main.json', valid: false, validation: null });

    const inspect = await cli(['inspect', 'scene', 'scenes/main.json', '--json', '--project', root], root);
    expect(inspect.code).toBe(1);
    if (inspect.json === null) throw new Error('Expected JSON output.');
    expect(inspect.json.diagnostics[0]?.code).toBe('CLI_SCENE_VALIDATOR_UNAVAILABLE');
    expect(dataRecord(inspect.json)).toMatchObject({ file: 'scenes/main.json', valid: false, inspection: null, validation: null });

    const generated = await cli(
      ['generate', 'scene', 'scenes/new.json', '--json', '--project', root],
      root,
    );
    expect(generated.code).toBe(1);
    if (generated.json === null) throw new Error('Expected JSON output.');
    expect(generated.json.diagnostics[0]?.code).toBe('CLI_SCENE_VALIDATOR_UNAVAILABLE');
    expect(dataRecord(generated.json)).toMatchObject({ file: null, written: false });
    expect(existsSync(join(root, 'scenes', 'new.json'))).toBe(false);
  });

  it('formats a scene validator load error as a diagnostic with an install hint', () => {
    const entry = sceneValidatorDiagnostic(new Error("Cannot find package 'three'"));
    expect(entry).toMatchObject({
      code: 'CLI_SCENE_VALIDATOR_UNAVAILABLE',
      severity: 'error',
      category: 'environment',
      file: 'package.json',
    });
    expect(entry.hint).toContain('three');
  });
});
