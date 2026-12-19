import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const ROOT = process.cwd();
const CLI = resolve(ROOT, 'dist', 'cli.js');
const PACKAGE_VERSION = (JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')) as { version: string }).version;

interface RpcError {
  readonly code: number;
  readonly message: string;
  readonly data?: unknown;
}

interface RpcResponse {
  readonly jsonrpc: string;
  readonly id: number | null;
  readonly result?: unknown;
  readonly error?: RpcError;
}

interface ToolResult {
  readonly content: readonly { readonly type: string; readonly text: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function asArray(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function records(value: unknown): Record<string, unknown>[] {
  return asArray(value).filter((entry): entry is Record<string, unknown> => entry !== null && typeof entry === 'object' && !Array.isArray(entry));
}

test('mcp server spawns over stdio, writes a validated scene, previews changes, and runs a real benchmark', () => {
  test.setTimeout(300_000);
  expect(existsSync(CLI), `Build the CLI first: ${CLI} is missing.`).toBe(true);
  const projectDir = mkdtempSync(join(tmpdir(), 'nexus3d-phase-g-'));
  try {
    writeFileSync(
      join(projectDir, 'package.json'),
      JSON.stringify({ name: 'phase-g-mcp-project', version: '1.0.0', private: true, type: 'module' }),
    );

    const requests = [
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'phase-g-test', version: '1.0.0' } },
      },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'nexus3d_generate_scene_template',
          arguments: { template: 'lit', name: 'Phase G Scene', file: 'scenes/phase-g.json', write: true },
        },
      },
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'nexus3d_apply_scene_changes',
          arguments: {
            file: 'scenes/phase-g.json',
            write: true,
            changes: {
              name: 'Phase G Updated',
              background: '#0b1220',
              lights: { update: [{ id: 'light-1', intensity: 1.25 }] },
              objects: {
                duplicate: [{ id: 'object-2', newId: 'object-4', name: 'Copied Cube', position: [2, 0.8, 0] }],
              },
            },
          },
        },
      },
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'nexus3d_validate_scene', arguments: { file: 'scenes/phase-g.json' } },
      },
      {
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: { name: 'nexus3d_inspect_scene', arguments: { file: 'scenes/phase-g.json' } },
      },
      {
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: {
          name: 'nexus3d_apply_scene_changes',
          arguments: { file: 'scenes/phase-g.json', changes: { objects: { remove: ['object-4'] } } },
        },
      },
      { jsonrpc: '2.0', id: 8, method: 'resources/read', params: { uri: 'nexus3d://docs/shaders' } },
      {
        jsonrpc: '2.0',
        id: 9,
        method: 'tools/call',
        params: {
          name: 'nexus3d_get_performance',
          arguments: { scenario: 'baseline', frames: 3, warmup: 1, backend: 'webgl2', gpuTiming: false },
        },
      },
      {
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: { name: 'nexus3d_get_performance', arguments: { frames: 0 } },
      },
    ];

    const run = spawnSync(process.execPath, [CLI, 'mcp', '--project', projectDir], {
      cwd: projectDir,
      encoding: 'utf8',
      input: `${requests.map((request) => JSON.stringify(request)).join('\n')}\n`,
      timeout: 280_000,
      maxBuffer: 32 * 1024 * 1024,
    });
    if (run.error) throw run.error;
    expect(run.status, `${run.stdout ?? ''}\n${run.stderr ?? ''}`).toBe(0);
    expect((run.stderr ?? '').trim()).toBe('');

    const lines = (run.stdout ?? '').split(/\r?\n/u).filter((line) => line.trim().length > 0);
    expect(lines).toHaveLength(10);
    const responses = new Map<number, RpcResponse>();
    for (const line of lines) {
      let message: RpcResponse;
      try {
        message = JSON.parse(line) as RpcResponse;
      } catch (error) {
        throw new Error(`MCP stdout contained a non-JSON line (${String(error)}): ${line}`);
      }
      expect(message.jsonrpc).toBe('2.0');
      expect(typeof message.id).toBe('number');
      if (typeof message.id === 'number') responses.set(message.id, message);
    }

    const initialized = responses.get(1);
    expect(initialized?.error).toBeUndefined();
    const initResult = asRecord(initialized?.result);
    expect(initResult.protocolVersion).toBe('2025-06-18');
    expect(initResult.serverInfo).toMatchObject({ name: 'nexus3d', version: PACKAGE_VERSION });
    expect(asRecord(initResult.capabilities)).toEqual({
      tools: { listChanged: false },
      resources: { subscribe: false, listChanged: false },
    });

    const toolList = asRecord(responses.get(2)?.result);
    expect(records(toolList.tools)).toHaveLength(9);

    const toolResult = (id: number): ToolResult => {
      const response = responses.get(id);
      expect(response?.error, `response ${String(id)}`).toBeUndefined();
      return response?.result as ToolResult;
    };

    const generated = toolResult(3);
    expect(generated.isError).not.toBe(true);
    expect(generated.structuredContent).toMatchObject({
      ok: true,
      template: 'lit',
      name: 'Phase G Scene',
      file: 'scenes/phase-g.json',
      written: true,
      validation: { valid: true },
    });
    expect(existsSync(join(projectDir, 'scenes', 'phase-g.json'))).toBe(true);

    const applied = toolResult(4);
    expect(applied.isError).not.toBe(true);
    const appliedPayload = applied.structuredContent ?? {};
    expect(appliedPayload).toMatchObject({
      ok: true,
      applied: true,
      written: true,
      file: 'scenes/phase-g.json',
      source: { kind: 'file', file: 'scenes/phase-g.json' },
      report: {
        nameChanged: true,
        backgroundChanged: true,
        lights: { added: [], updated: ['light-1'], removed: [] },
        objects: { added: [], updated: [], replacedMaterial: [], removed: [] },
      },
    });
    expect(asRecord(asArray(asRecord(asRecord(appliedPayload.report).objects).duplicated)[0])).toEqual({
      sourceId: 'object-2',
      objectId: 'object-4',
      name: 'Copied Cube',
    });
    expect(asRecord(appliedPayload.validation)).toMatchObject({ valid: true });
    const appliedDocument = asRecord(appliedPayload.document);
    expect(appliedDocument.name).toBe('Phase G Updated');
    expect(records(appliedDocument.objects)).toHaveLength(4);
    expect(records(appliedDocument.lights).find((light) => light.id === 'light-1')?.intensity).toBe(1.25);

    const validated = toolResult(5);
    expect(validated.isError).not.toBe(true);
    expect(validated.structuredContent).toMatchObject({ ok: true, valid: true, source: { kind: 'file', file: 'scenes/phase-g.json' } });
    expect(asRecord(validated.structuredContent?.validation)).toMatchObject({ valid: true, errors: [] });

    const inspected = toolResult(6);
    expect(inspected.isError).not.toBe(true);
    expect(inspected.structuredContent).toMatchObject({ ok: true, valid: true });
    expect(asRecord(inspected.structuredContent?.inspection)).toMatchObject({
      name: 'Phase G Updated',
      counts: { objects: 4, lights: 2, cameras: 1 },
    });

    const preview = toolResult(7);
    expect(preview.isError).not.toBe(true);
    expect(preview.structuredContent).toMatchObject({
      ok: true,
      stage: 'done',
      applied: true,
      written: false,
      file: null,
      report: { objects: { removed: ['object-4'] } },
    });
    expect(records(asRecord(preview.structuredContent?.document).objects)).toHaveLength(3);
    const onDisk = JSON.parse(readFileSync(join(projectDir, 'scenes', 'phase-g.json'), 'utf8')) as Record<string, unknown>;
    expect(onDisk.name).toBe('Phase G Updated');
    expect(records(onDisk.objects)).toHaveLength(4);
    expect(records(onDisk.objects).find((object) => object.id === 'object-4')).toMatchObject({ name: 'Copied Cube', position: [2, 0.8, 0] });
    expect(records(onDisk.lights).find((light) => light.id === 'light-1')?.intensity).toBe(1.25);

    const shaderDoc = responses.get(8);
    expect(shaderDoc?.error).toBeUndefined();
    const shaderContents = asArray(asRecord(shaderDoc?.result).contents);
    expect(shaderContents).toHaveLength(1);
    expect(asRecord(shaderContents[0]).uri).toBe('nexus3d://docs/shaders');
    expect(String(asRecord(shaderContents[0]).text)).toContain('# Nexus3D Shaders');

    const performance = toolResult(9);
    expect(performance.isError, JSON.stringify(performance.structuredContent ?? null)).not.toBe(true);
    const performancePayload = performance.structuredContent ?? {};
    expect(performancePayload).toMatchObject({
      ok: true,
      mode: 'benchmark',
      backend: 'webgl2',
      requestedBackend: 'webgl2',
      gpuTimingRequested: false,
      frames: 3,
      warmup: 1,
      browser: { name: 'Chromium' },
      summary: { scenarios: 1 },
    });
    const scenarios = records(performancePayload.scenarios);
    expect(scenarios).toHaveLength(1);
    expect(scenarios[0]).toMatchObject({ name: 'baseline', title: expect.any(String) });
    const report = asRecord(scenarios[0]?.report);
    expect(report.backend).toBe('webgl2');
    const metrics = asRecord(report.metrics);
    expect(asRecord(metrics.frame).samples).toBeGreaterThanOrEqual(1);
    expect(Number(asRecord(asRecord(metrics.frame).fps).value)).toBeGreaterThan(0);
    expect(Array.isArray(report.bottlenecks)).toBe(true);
    expect(Array.isArray(report.suggestions)).toBe(true);
    expect(asRecord(performancePayload.summary).bottlenecks).toBe(asRecord(report.summary).bottlenecks);
    expect(asArray(performancePayload.diagnostics)).toEqual([]);

    const badPerformance = toolResult(10);
    expect(badPerformance.isError).toBe(true);
    expect(asRecord(badPerformance.structuredContent?.error)).toMatchObject({ code: 'invalid-arguments', path: 'frames' });
  } finally {
    rmSync(projectDir, { recursive: true, force: true });
  }
});
