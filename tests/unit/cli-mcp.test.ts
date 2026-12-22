import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PassThrough, Writable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { handleMcpLine, handleMcpMessage, serveMcp } from '../../src/cli/mcp.js';
import type { McpServerContext } from '../../src/cli/mcp-types.js';
import { runCli } from '../../src/cli/run.js';
import { createSceneTemplate } from '../../src/cli/scene.js';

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

interface RpcError {
  readonly code: number;
  readonly message: string;
  readonly data?: unknown;
}

interface RpcResponse {
  readonly jsonrpc: string;
  readonly id: number | string | null;
  readonly result?: unknown;
  readonly error?: RpcError;
}

interface ToolResult {
  readonly content: readonly { readonly type: string; readonly text: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
}

interface ToolCall {
  readonly response: RpcResponse;
  readonly payload: Record<string, unknown>;
  readonly isError: boolean;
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

function tempRoot(options: { readonly workspaceEngine?: boolean } = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'nexus3d-cli-mcp-'));
  roots.push(root);
  if (options.workspaceEngine === true) {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'nexus3d', version: CLI_VERSION, type: 'module' }));
    writeFileSync(join(root, 'nexus3d-api.json'), readFileSync(resolve(ROOT, 'nexus3d-api.json')));
    mkdirSync(join(root, 'dist', 'physics'), { recursive: true });
    for (const file of ['dist/index.js', 'dist/index.d.ts', 'dist/physics.js', 'dist/physics/index.d.ts']) {
      writeFileSync(join(root, file), '');
    }
    return root;
  }
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({ name: 'mcp-test-app', version: '1.0.0', type: 'module' }),
  );
  return root;
}

function contextFor(root: string): McpServerContext {
  return { projectRoot: root, ownRoot: ROOT, ownVersion: CLI_VERSION, env: process.env };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function asArray(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function asStringArray(value: unknown): string[] {
  return asArray(value).filter((entry): entry is string => typeof entry === 'string');
}

async function rawInvoke(argv: readonly string[], cwd?: string): Promise<{ code: number; stdout: string; stderr: string; json: TestEnvelope | null }> {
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

async function send(
  context: McpServerContext,
  method: string,
  params: unknown,
  id: number | string = 1,
): Promise<RpcResponse> {
  const message = { jsonrpc: '2.0', id, method, ...(params !== undefined ? { params } : {}) };
  const response = await handleMcpMessage(message, context);
  expect(response).not.toBeNull();
  return response as RpcResponse;
}

async function callTool(
  context: McpServerContext,
  name: string,
  args: Record<string, unknown> = {},
  id = 1,
): Promise<ToolCall> {
  const response = await send(context, 'tools/call', { name, arguments: args }, id);
  if (response.error !== undefined) {
    return { response, payload: {}, isError: true };
  }
  const result = response.result as ToolResult;
  expect(result.content).toHaveLength(1);
  expect(result.content[0]?.type).toBe('text');
  const text = result.content[0]?.text ?? '{}';
  const payload = JSON.parse(text) as Record<string, unknown>;
  expect(result.structuredContent).toEqual(payload);
  return { response, payload, isError: result.isError === true };
}

describe('CLI mcp command', () => {
  it('lists server details, tools, and resources in human and JSON form', async () => {
    const root = tempRoot();
    const jsonResult = await rawInvoke(['mcp', '--list', '--json', '--project', root], root);
    expect(jsonResult.code).toBe(0);
    expect(jsonResult.stderr).toBe('');
    const envelope = jsonResult.json;
    expect(envelope).not.toBeNull();
    expect(envelope).toMatchObject({ schemaVersion: '1.0', tool: 'nexus3d', toolVersion: CLI_VERSION, command: 'mcp', ok: true, exitCode: 0 });
    expect(envelope?.diagnostics).toEqual([]);
    const data = envelope?.data ?? {};
    const server = asRecord(data.server);
    expect(server).toMatchObject({
      name: 'nexus3d',
      version: CLI_VERSION,
      transport: 'stdio',
      framing: 'newline-delimited JSON-RPC 2.0',
      latestProtocolVersion: '2025-06-18',
      projectRoot: root,
    });
    expect(server.protocolVersions).toEqual(['2025-06-18', '2025-03-26', '2024-11-05']);
    const tools = asArray(data.tools);
    expect(tools).toHaveLength(9);
    expect(tools.map((tool) => asRecord(tool).name)).toEqual([
      'nexus3d_get_api',
      'nexus3d_get_capabilities',
      'nexus3d_inspect_scene',
      'nexus3d_validate_scene',
      'nexus3d_get_diagnostics',
      'nexus3d_get_performance',
      'nexus3d_get_asset_registry',
      'nexus3d_generate_scene_template',
      'nexus3d_apply_scene_changes',
    ]);
    for (const tool of tools) {
      const record = asRecord(tool);
      expect(typeof record.title).toBe('string');
      expect(String(record.description).length).toBeGreaterThan(20);
      expect(asRecord(record.inputSchema).type).toBe('object');
      expect(asRecord(record.annotations).readOnlyHint).toBeTypeOf('boolean');
    }
    const resources = asArray(data.resources);
    expect(resources).toHaveLength(13);
    expect(resources.map((resource) => asRecord(resource).uri)).toEqual([
      'nexus3d://docs/api',
      'nexus3d://docs/guide',
      'nexus3d://catalog/materials',
      'nexus3d://docs/shaders',
      'nexus3d://docs/scene-schema',
      'nexus3d://docs/errors',
      'nexus3d://docs/mcp',
      'nexus3d://docs/cli',
      'nexus3d://docs/qa',
      'nexus3d://docs/limitations',
      'nexus3d://docs/performance',
      'nexus3d://docs/recipes',
      'nexus3d://docs/game-integration',
    ]);
    expect(asRecord(resources[2]).mimeType).toBe('application/json');
    expect(asRecord(resources[4]).mimeType).toBe('application/json');
    expect(asRecord(resources[0]).mimeType).toBe('text/markdown');

    const humanResult = await rawInvoke(['mcp', '--list', '--project', root], root);
    expect(humanResult.code).toBe(0);
    expect(humanResult.json).toBeNull();
    expect(humanResult.stdout).toContain(`Nexus3D MCP server - nexus3d ${CLI_VERSION} (stdio, newline-delimited JSON-RPC 2.0)`);
    expect(humanResult.stdout).toContain('Protocol versions: 2025-06-18, 2025-03-26, 2024-11-05 (latest: 2025-06-18)');
    expect(humanResult.stdout).toContain('Tools (9):');
    expect(humanResult.stdout).toContain('  nexus3d_apply_scene_changes: Apply safe scene changes');
    expect(humanResult.stdout).toContain('Resources (13):');
    expect(humanResult.stdout).toContain('  nexus3d://docs/scene-schema: Nexus3D scene document schema (application/json)');

    const help = await rawInvoke(['help', 'mcp'], root);
    expect(help.code).toBe(0);
    expect(help.stdout).toContain('Usage: nexus3d mcp [--list] [--json] [--project <dir>]');
    expect(help.stdout).toContain('nexus3d_apply_scene_changes');
  });

  it('reports usage errors for mcp with exit code 2', async () => {
    const root = tempRoot();
    const unknownOption = await rawInvoke(['mcp', '--bogus', '--json', '--project', root], root);
    expect(unknownOption.code).toBe(2);
    expect(unknownOption.json).toMatchObject({ ok: false, exitCode: 2, command: 'mcp' });
    expect(unknownOption.json?.diagnostics[0]?.code).toBe('CLI_UNKNOWN_OPTION');
    const extra = await rawInvoke(['mcp', 'extra', '--json', '--project', root], root);
    expect(extra.code).toBe(2);
    expect(extra.json?.diagnostics[0]?.code).toBe('CLI_INVALID_ARGUMENT');
    const missingProject = await rawInvoke(['mcp', '--list', '--json', '--project', join(root, 'missing')], root);
    expect(missingProject.code).toBe(1);
    expect(missingProject.json?.diagnostics[0]?.code).toBe('CLI_PROJECT_NOT_FOUND');
  });

  it('serves newline-delimited JSON-RPC over streams and exits 0 when stdin closes', async () => {
    const root = tempRoot();
    const context = contextFor(root);
    const document = createSceneTemplate('minimal', 'Stream Scene');
    const input = new PassThrough();
    const output = new PassThrough();
    let cliStdout = '';
    let cliStderr = '';
    let collected = '';
    output.setEncoding('utf8');
    output.on('data', (chunk: string) => {
      collected += chunk;
    });
    const run = runCli(['mcp', '--project', root], {
      cwd: root,
      stdout: (text) => {
        cliStdout += text;
      },
      stderr: (text) => {
        cliStderr += text;
      },
      mcpInput: input,
      mcpOutput: output,
    });
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })}\n`);
    input.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    input.write('\n');
    input.write('not json\n');
    input.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'nexus3d_validate_scene', arguments: { document } },
      })}\n`,
    );
    input.end();
    const code = await run;
    expect(code).toBe(0);
    expect(cliStdout).toBe('');
    expect(cliStderr).toBe('');
    const lines = collected.split('\n').filter((line) => line.trim().length > 0);
    expect(lines).toHaveLength(3);
    const responses = lines.map((line) => JSON.parse(line) as RpcResponse);
    expect(responses[0]?.id).toBe(1);
    expect(asRecord(responses[0]?.result).protocolVersion).toBe('2025-06-18');
    expect(responses[1]).toMatchObject({ jsonrpc: '2.0', id: null, error: { code: -32700 } });
    expect(responses[2]?.id).toBe(2);
    expect((responses[2]?.result as ToolResult).structuredContent?.valid).toBe(true);
    expect(await handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, context)).toBeNull();
    expect(await handleMcpMessage({ jsonrpc: '2.0', id: 5, method: 'notifications/cancelled' }, context)).toBeNull();
    expect(await handleMcpMessage({ jsonrpc: '2.0', method: 'ping' }, context)).toBeNull();
  });

  it('handles protocol negotiation, ping, notifications, and JSON-RPC errors', async () => {
    const root = tempRoot();
    const context = contextFor(root);

    const latest = await send(context, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1.0.0' } }, 1);
    expect(latest).toMatchObject({ jsonrpc: '2.0', id: 1 });
    const latestResult = asRecord(latest.result);
    expect(latestResult.protocolVersion).toBe('2025-06-18');
    expect(latestResult.serverInfo).toMatchObject({ name: 'nexus3d', title: 'Nexus3D', version: CLI_VERSION });
    expect(latestResult.capabilities).toEqual({
      tools: { listChanged: false },
      resources: { subscribe: false, listChanged: false },
    });
    expect(String(latestResult.instructions)).toContain('nexus3d_apply_scene_changes');

    const older = await send(context, 'initialize', { protocolVersion: '2024-11-05' }, 2);
    expect(asRecord(older.result).protocolVersion).toBe('2024-11-05');
    const unsupported = await send(context, 'initialize', { protocolVersion: '1999-01-01' }, 3);
    expect(asRecord(unsupported.result).protocolVersion).toBe('2025-06-18');
    const noParams = await send(context, 'initialize', undefined, 4);
    expect(asRecord(noParams.result).protocolVersion).toBe('2025-06-18');

    const ping = await send(context, 'ping', undefined, 'ping-1');
    expect(ping).toEqual({ jsonrpc: '2.0', id: 'ping-1', result: {} });

    const toolsList = await send(context, 'tools/list', undefined, 6);
    expect(asArray(asRecord(toolsList.result).tools)).toHaveLength(9);
    const resourcesList = await send(context, 'resources/list', undefined, 7);
    expect(asArray(asRecord(resourcesList.result).resources)).toHaveLength(13);
    const templates = await send(context, 'resources/templates/list', undefined, 8);
    expect(templates.result).toEqual({ resourceTemplates: [] });

    expect((await handleMcpMessage([], context))?.error?.code).toBe(-32600);
    expect((await handleMcpMessage('hello', context))?.error?.code).toBe(-32600);
    expect((await handleMcpMessage({ jsonrpc: '1.0', id: 1, method: 'ping' }, context))?.error?.code).toBe(-32600);
    expect((await handleMcpMessage({ jsonrpc: '2.0', id: 1 }, context))?.error?.code).toBe(-32600);
    expect((await handleMcpMessage({ jsonrpc: '2.0', id: true, method: 'ping' }, context))?.error?.code).toBe(-32600);
    const nullId = await handleMcpMessage({ jsonrpc: '2.0', id: null, method: 'ping' }, context);
    expect(nullId).toEqual({ jsonrpc: '2.0', id: null, result: {} });

    expect((await handleMcpLine('', context))).toBeNull();
    expect((await handleMcpLine('   ', context))).toBeNull();
    expect((await handleMcpLine('{oops', context))?.error?.code).toBe(-32700);
    expect((await handleMcpLine('[{"jsonrpc":"2.0","id":1,"method":"ping"}]', context))?.error?.code).toBe(-32600);

    const unknownMethod = await send(context, 'prompts/list', undefined, 9);
    expect(unknownMethod.error).toMatchObject({ code: -32601 });
    expect(String(unknownMethod.error?.message)).toContain('prompts/list');

    const unknownTool = await callTool(context, 'nexus3d_missing_tool');
    expect(unknownTool.response.error).toMatchObject({ code: -32602 });
    expect(String(unknownTool.response.error?.message)).toContain('Unknown tool');
    const badToolName = await send(context, 'tools/call', { name: 5 }, 10);
    expect(badToolName.error?.code).toBe(-32602);
    const badArguments = await send(context, 'tools/call', { name: 'nexus3d_get_capabilities', arguments: [] }, 11);
    expect(badArguments.error?.code).toBe(-32602);
    const badParams = await send(context, 'tools/call', [], 12);
    expect(badParams.error?.code).toBe(-32602);
    const badResourceParams = await send(context, 'resources/read', {}, 13);
    expect(badResourceParams.error?.code).toBe(-32602);
    const missingResource = await send(context, 'resources/read', { uri: 'nexus3d://docs/missing' }, 14);
    expect(missingResource.error).toMatchObject({ code: -32002 });
    expect(asRecord(missingResource.error?.data).uri).toBe('nexus3d://docs/missing');
    const initBadParams = await send(context, 'initialize', [], 15);
    expect(initBadParams.error?.code).toBe(-32602);
  });
});

describe('MCP server streams', () => {
  it('swallows output stream errors such as EPIPE', async () => {
    const root = tempRoot();
    const context = contextFor(root);
    const input = new PassThrough();
    let output: Writable | null = null;
    output = new Writable({
      write(_chunk, _encoding, callback) {
        callback();
        setImmediate(() => output?.destroy(new Error('EPIPE')));
      },
    });
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })}\n`);
    input.end();
    await expect(serveMcp(context, input, output)).resolves.toBeUndefined();
    await new Promise<void>((resolvePromise) => setImmediate(resolvePromise));
  });
});

describe('MCP tools', () => {
  it('nexus3d_get_api returns filtered API exports and reports invalid arguments', async () => {
    const root = tempRoot();
    const context = contextFor(root);
    const api = await callTool(context, 'nexus3d_get_api', { entry: 'nexus3d', search: 'createNexus' });
    expect(api.isError).toBe(false);
    expect(api.payload.ok).toBe(true);
    const exportsList = asArray(api.payload.exports);
    expect(exportsList.length).toBeGreaterThan(0);
    expect(exportsList.some((entry) => asRecord(entry).name === 'createNexus')).toBe(true);
    expect(exportsList.every((entry) => asRecord(entry).entryPoint === 'nexus3d')).toBe(true);
    expect(asRecord(api.payload.summary).matchedExports).toBe(exportsList.length);
    expect(exportsList.every((entry) => typeof asRecord(entry).summary === 'string')).toBe(true);
    expect(exportsList.map((entry) => asRecord(entry).name)).toContain('createNexus');

    const physics = await callTool(context, 'nexus3d_get_api', { entry: 'nexus3d/physics', kind: 'function', search: 'createPhysics' });
    expect(physics.isError).toBe(false);
    expect(asArray(physics.payload.exports).some((entry) => asRecord(entry).name === 'createPhysics')).toBe(true);

    const badKind = await callTool(context, 'nexus3d_get_api', { kind: 'widget' });
    expect(badKind.isError).toBe(true);
    expect(asRecord(badKind.payload.error)).toMatchObject({ code: 'invalid-arguments', path: 'kind' });
    expect(asRecord(badKind.payload.error).hint).toContain('class');
    const badEntry = await callTool(context, 'nexus3d_get_api', { entry: 'nexus3d/unknown' });
    expect(badEntry.isError).toBe(true);
    expect(asRecord(badEntry.payload.error).code).toBe('invalid-arguments');
    const unknownArg = await callTool(context, 'nexus3d_get_api', { colour: 'red' });
    expect(unknownArg.isError).toBe(true);
    expect(asRecord(unknownArg.payload.error)).toMatchObject({ code: 'invalid-arguments', path: 'colour' });
    const wrongType = await callTool(context, 'nexus3d_get_api', { search: 12 });
    expect(wrongType.isError).toBe(true);
    expect(asRecord(wrongType.payload.error).code).toBe('invalid-arguments');
  });

  it('nexus3d_get_capabilities returns static catalogs, shader rules, restrictions, and runtime availability', async () => {
    const root = tempRoot();
    const context = contextFor(root);
    const result = await callTool(context, 'nexus3d_get_capabilities');
    expect(result.isError).toBe(false);
    expect(result.payload.ok).toBe(true);
    const capabilities = asRecord(result.payload.capabilities);
    expect(asStringArray(capabilities.renderingBackends)).toEqual(['webgpu', 'webgl2']);
    expect(asStringArray(capabilities.materialTypes)).toEqual(['standard', 'physical', 'subsurface']);
    expect(asArray(capabilities.materialPresets)).toHaveLength(14);
    expect(asArray(capabilities.materialPresetCatalog)).toHaveLength(14);
    expect(asStringArray(capabilities.customMaterialTypes)).toContain('MeshStandardMaterial');
    const lightingPresets = asArray(capabilities.lightingPresets).map((entry) => asRecord(entry).id);
    expect(lightingPresets.length).toBeGreaterThan(0);
    expect(lightingPresets.every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
    expect(asStringArray(capabilities.environmentPresets)).toContain('studio');
    expect(asStringArray(capabilities.proceduralTextureTypes).length).toBeGreaterThan(0);
    expect(asStringArray(capabilities.qualityPresets)).toContain('high');
    expect(capabilities.maxProceduralTextureSize).toBe(1024);
    const rules = asRecord(result.payload.shaderRules);
    expect(asStringArray(rules.supportedCustomMaterialTypes)).toContain('MeshStandardMaterial');
    expect(String(rules.authoring)).toContain('TSL NodeMaterial');
    expect(String(rules.glsl)).toContain('MATERIAL_UNSUPPORTED');
    expect(String(rules.cache)).toContain('needsUpdate');
    expect(String(rules.warmUp)).toContain('nx.performance.warmUp');
    expect(Array.isArray(result.payload.restrictions)).toBe(true);
    expect(asArray(result.payload.restrictions).length).toBeGreaterThanOrEqual(3);
    expect(asRecord(result.payload.runtimeSnapshot)).toMatchObject({ available: false });
    expect(String(asRecord(result.payload.runtimeSnapshot).reason)).toContain('nx.capabilities.snapshot()');
    expect((await callTool(context, 'nexus3d_get_capabilities', { extra: true })).isError).toBe(true);
  });

  it('nexus3d_inspect_scene and nexus3d_validate_scene handle inline and file scenes', async () => {
    const root = tempRoot();
    const context = contextFor(root);
    mkdirSync(join(root, 'scenes'));
    const document = createSceneTemplate('minimal', 'Inspect Me');
    writeFileSync(join(root, 'scenes', 'main.json'), JSON.stringify(document, null, 2));
    writeFileSync(join(root, 'scenes', 'broken.json'), '{ not json');

    const inlineInspect = await callTool(context, 'nexus3d_inspect_scene', { document });
    expect(inlineInspect.isError).toBe(false);
    expect(inlineInspect.payload).toMatchObject({ ok: true, valid: true, source: { kind: 'inline' } });
    const inspection = asRecord(inlineInspect.payload.inspection);
    expect(inspection.name).toBe('Inspect Me');
    expect(asRecord(inspection.counts).objects).toBe(2);
    expect(asRecord(inspection.counts).lights).toBe(2);
    expect(asArray(inspection.dependencies).length).toBeGreaterThan(0);
    expect(asRecord(inlineInspect.payload.validation).valid).toBe(true);
    expect((await callTool(context, 'nexus3d_validate_scene', { document })).payload).toMatchObject({ ok: true, valid: true });

    const fileInspect = await callTool(context, 'nexus3d_inspect_scene', { file: 'scenes/main.json' });
    expect(fileInspect.isError).toBe(false);
    expect(fileInspect.payload).toMatchObject({ valid: true, source: { kind: 'file', file: 'scenes/main.json' } });
    expect(asRecord(fileInspect.payload.inspection).name).toBe('Inspect Me');

    const invalidDocument = { schemaVersion: 1, name: 'Bad' };
    const invalidInspect = await callTool(context, 'nexus3d_inspect_scene', { document: invalidDocument });
    expect(invalidInspect.isError).toBe(false);
    expect(invalidInspect.payload).toMatchObject({ ok: true, valid: false });
    expect(asArray(asRecord(invalidInspect.payload.validation).errors).length).toBeGreaterThan(0);
    expect(asRecord(invalidInspect.payload.inspection).name).toBe('Bad');
    const invalidValidate = await callTool(context, 'nexus3d_validate_scene', { document: invalidDocument });
    expect(invalidValidate.isError).toBe(false);
    expect(invalidValidate.payload).toMatchObject({ ok: true, valid: false });
    expect(asArray(asRecord(invalidValidate.payload.validation).issues).length).toBeGreaterThan(0);

    const broken = await callTool(context, 'nexus3d_validate_scene', { file: 'scenes/broken.json' });
    expect(broken.isError).toBe(false);
    expect(broken.payload.valid).toBe(false);
    expect(typeof broken.payload.parseError).toBe('string');
    const brokenInspect = await callTool(context, 'nexus3d_inspect_scene', { file: 'scenes/broken.json' });
    expect(brokenInspect.payload).toMatchObject({ valid: false, inspection: null });
    expect(typeof brokenInspect.payload.parseError).toBe('string');

    const both = await callTool(context, 'nexus3d_validate_scene', { document, file: 'scenes/main.json' });
    expect(both.isError).toBe(true);
    expect(asRecord(both.payload.error)).toMatchObject({ code: 'invalid-arguments' });
    const neither = await callTool(context, 'nexus3d_inspect_scene');
    expect(neither.isError).toBe(true);
    expect(asRecord(neither.payload.error).code).toBe('invalid-arguments');
    const missing = await callTool(context, 'nexus3d_validate_scene', { file: 'scenes/missing.json' });
    expect(missing.isError).toBe(true);
    expect(asRecord(missing.payload.error)).toMatchObject({ code: 'file-not-found', path: 'file' });
    const escape = await callTool(context, 'nexus3d_inspect_scene', { file: '../outside.json' });
    expect(escape.isError).toBe(true);
    expect(asRecord(escape.payload.error).code).toBe('invalid-path');
    const extraArg = await callTool(context, 'nexus3d_validate_scene', { document, inspect: true });
    expect(extraArg.isError).toBe(true);
    expect(asRecord(extraArg.payload.error).path).toBe('inspect');
  });

  it('nexus3d_get_diagnostics covers catalog, project, and scene scopes', async () => {
    const root = tempRoot();
    const context = contextFor(root);
    const catalog = await callTool(context, 'nexus3d_get_diagnostics', {});
    expect(catalog.isError).toBe(false);
    expect(catalog.payload).toMatchObject({ ok: true, scope: 'catalog' });
    expect(Number(catalog.payload.total)).toBeGreaterThanOrEqual(21);
    expect(catalog.payload.matched).toBe(catalog.payload.total);
    const entries = asArray(catalog.payload.entries);
    const invalidOption = entries.find((entry) => asRecord(entry).code === 'INVALID_OPTION');
    expect(invalidOption).toMatchObject({ id: 'NEXUS3D-1001', category: 'validation', severity: 'error' });
    expect(asArray(asRecord(invalidOption).solutions).length).toBeGreaterThan(0);
    expect(asArray(asRecord(entries.find((entry) => asRecord(entry).code === 'MATERIAL_UNSUPPORTED')).causes).length).toBeGreaterThan(0);

    const byCode = await callTool(context, 'nexus3d_get_diagnostics', { code: 'nexus3d-1001' });
    expect(byCode.payload.matched).toBe(1);
    expect(asRecord(asArray(byCode.payload.entries)[0]).code).toBe('INVALID_OPTION');
    const byId = await callTool(context, 'nexus3d_get_diagnostics', { code: 'NEXUS3D-W002' });
    expect(asArray(byId.payload.entries).map((entry) => asRecord(entry).code)).toEqual(['MATERIAL_UNSUPPORTED']);
    const search = await callTool(context, 'nexus3d_get_diagnostics', { search: 'shader', code: 'MATERIAL_UNSUPPORTED' });
    expect(search.payload.matched).toBe(1);
    const noMatch = await callTool(context, 'nexus3d_get_diagnostics', { code: 'NOT_A_CODE' });
    expect(noMatch.payload).toMatchObject({ ok: true, matched: 0 });
    expect(asArray(noMatch.payload.entries)).toEqual([]);

    const badScope = await callTool(context, 'nexus3d_get_diagnostics', { scope: 'galaxy' });
    expect(badScope.isError).toBe(true);
    expect(asRecord(badScope.payload.error)).toMatchObject({ code: 'invalid-arguments', path: 'scope' });
    const fileInCatalog = await callTool(context, 'nexus3d_get_diagnostics', { file: 'scene.json' });
    expect(fileInCatalog.isError).toBe(true);
    expect(asRecord(fileInCatalog.payload.error).path).toBe('file');

    const project = await callTool(context, 'nexus3d_get_diagnostics', { scope: 'project' });
    expect(project.isError).toBe(false);
    expect(project.payload).toMatchObject({ ok: true, scope: 'project', project: { root } });
    expect(asArray(asRecord(project.payload.doctor).checks).length).toBeGreaterThan(0);
    expect(asRecord(project.payload.validation).valid).toBe(false);
    const projectDiagnostics = asArray(project.payload.diagnostics).map((entry) => asRecord(entry));
    expect(projectDiagnostics.some((entry) => entry.code === 'CLI_ENGINE_NOT_FOUND')).toBe(true);
    expect(asRecord(project.payload.summary).errors).toBe(projectDiagnostics.filter((entry) => entry.severity === 'error').length);
    const filtered = await callTool(context, 'nexus3d_get_diagnostics', { scope: 'project', code: 'cli_engine_not_found' });
    const filteredDiagnostics = asArray(filtered.payload.diagnostics).map((entry) => asRecord(entry));
    expect(filteredDiagnostics.length).toBeGreaterThan(0);
    expect(filteredDiagnostics.every((entry) => entry.code === 'CLI_ENGINE_NOT_FOUND')).toBe(true);
    const projectWithFile = await callTool(context, 'nexus3d_get_diagnostics', { scope: 'project', document: {} });
    expect(projectWithFile.isError).toBe(true);

    const document = createSceneTemplate('minimal', 'Diagnostics');
    const validScene = await callTool(context, 'nexus3d_get_diagnostics', { scope: 'scene', document });
    expect(validScene.isError).toBe(false);
    expect(validScene.payload).toMatchObject({ ok: true, scope: 'scene', valid: true, diagnostics: [] });
    const invalidScene = await callTool(context, 'nexus3d_get_diagnostics', { scope: 'scene', document: { schemaVersion: 1 } });
    expect(invalidScene.isError).toBe(false);
    expect(invalidScene.payload.valid).toBe(false);
    const sceneDiagnostics = asArray(invalidScene.payload.diagnostics).map((entry) => asRecord(entry));
    expect(sceneDiagnostics.length).toBeGreaterThan(0);
    expect(sceneDiagnostics.every((entry) => typeof entry.code === 'string' && typeof entry.path === 'string')).toBe(true);
    const sceneFiltered = await callTool(context, 'nexus3d_get_diagnostics', { scope: 'scene', document: { schemaVersion: 1 }, code: 'invalid-field' });
    expect(asArray(sceneFiltered.payload.diagnostics).every((entry) => asRecord(entry).code === 'invalid-field')).toBe(true);
    expect(asRecord(sceneFiltered.payload.summary).total).toBe(asArray(sceneFiltered.payload.diagnostics).length);
    const sceneMissing = await callTool(context, 'nexus3d_get_diagnostics', { scope: 'scene', file: 'missing.json' });
    expect(sceneMissing.isError).toBe(true);
    expect(asRecord(sceneMissing.payload.error).code).toBe('file-not-found');
  });

  it('nexus3d_get_performance lists the catalog, validates arguments, and reports unavailable runs', async () => {
    const root = tempRoot();
    const context = contextFor(root);
    const catalog = await callTool(context, 'nexus3d_get_performance', { mode: 'catalog' });
    expect(catalog.isError).toBe(false);
    expect(catalog.payload).toMatchObject({ ok: true, mode: 'catalog' });
    const scenarios = asArray(catalog.payload.scenarios);
    expect(scenarios).toHaveLength(4);
    expect(scenarios.map((scenario) => asRecord(scenario).name)).toEqual(['baseline', 'draw-calls', 'shadows', 'shader-effects']);
    expect(catalog.payload.defaults).toEqual({ scenario: 'all', frames: 60, warmup: 10, backend: 'auto', gpuTiming: false });
    expect(asRecord(catalog.payload.limits)).toMatchObject({ frames: { min: 1, max: 600 }, warmup: { min: 0, max: 120 } });

    const invalidArgs: { readonly args: Record<string, unknown>; readonly path: string }[] = [
      { args: { mode: 'turbo' }, path: 'mode' },
      { args: { mode: 'catalog', frames: 5 }, path: 'frames' },
      { args: { scenario: 'particles' }, path: 'scenario' },
      { args: { frames: 0 }, path: 'frames' },
      { args: { frames: 601 }, path: 'frames' },
      { args: { frames: 1.5 }, path: 'frames' },
      { args: { frames: '30' }, path: 'frames' },
      { args: { warmup: -1 }, path: 'warmup' },
      { args: { warmup: 121 }, path: 'warmup' },
      { args: { backend: 'vulkan' }, path: 'backend' },
      { args: { gpuTiming: 'yes' }, path: 'gpuTiming' },
      { args: { quality: 'high' }, path: 'quality' },
    ];
    for (const entry of invalidArgs) {
      const result = await callTool(context, 'nexus3d_get_performance', entry.args);
      expect(result.isError, JSON.stringify(entry.args)).toBe(true);
      expect(asRecord(result.payload.error), JSON.stringify(entry.args)).toMatchObject({ code: 'invalid-arguments', path: entry.path });
    }

    // A workspace engine with metadata but no harness build makes the run unavailable without a browser.
    const workspaceRoot = tempRoot({ workspaceEngine: true });
    const unavailable = await callTool(contextFor(workspaceRoot), 'nexus3d_get_performance', {
      scenario: 'baseline',
      frames: 1,
      warmup: 0,
      backend: 'webgl2',
    });
    expect(unavailable.isError).toBe(true);
    expect(unavailable.response.result).toMatchObject({ isError: true });
    expect(unavailable.payload).toMatchObject({
      ok: false,
      mode: 'benchmark',
      requestedBackend: 'webgl2',
      gpuTimingRequested: false,
      frames: 1,
      warmup: 0,
      backend: null,
      browser: null,
      environment: null,
      scenarios: [],
    });
    expect(asRecord(unavailable.payload.error)).toMatchObject({ code: 'CLI_BENCHMARK_UNAVAILABLE' });
    expect(String(asRecord(unavailable.payload.error).hint).length).toBeGreaterThan(10);
    expect(asArray(unavailable.payload.diagnostics).some((entry) => asRecord(entry).code === 'CLI_BENCHMARK_UNAVAILABLE')).toBe(true);
  });

  it('nexus3d_get_asset_registry returns catalogs and validates configured assets', async () => {
    const root = tempRoot();
    const context = contextFor(root);
    const empty = await callTool(context, 'nexus3d_get_asset_registry');
    expect(empty.isError).toBe(false);
    expect(empty.payload.ok).toBe(true);
    const registry = asRecord(empty.payload.registry);
    expect(asArray(registry.materialPresets)).toHaveLength(14);
    expect(asStringArray(registry.geometryTypes)).toEqual(['box', 'sphere', 'plane']);
    expect(asStringArray(registry.assetFormats)).toEqual(['glb', 'gltf']);
    expect(asStringArray(registry.textureFileFormats)).toContain('png');
    expect(asStringArray(registry.supportedGltfExtensions)).toContain('KHR_draco_mesh_compression');
    expect(asStringArray(registry.registryAssetKinds)).toContain('shader');
    expect(registry.maxProceduralTextureSize).toBe(1024);
    expect(asRecord(empty.payload.project)).toMatchObject({ configFile: null, configured: [] });
    expect(asRecord(empty.payload.runtime)).toMatchObject({ available: false });
    expect((await callTool(context, 'nexus3d_get_asset_registry', { path: 'x' })).isError).toBe(true);

    writeFileSync(
      join(root, 'nexus3d.config.json'),
      JSON.stringify({ schemaVersion: '1.0', assets: ['assets'] }),
    );
    const missing = await callTool(context, 'nexus3d_get_asset_registry');
    expect(missing.isError).toBe(false);
    expect(missing.payload.ok).toBe(true);
    const project = asRecord(missing.payload.project);
    expect(asStringArray(project.configured)).toEqual(['assets']);
    expect(project.configFile).toBe('nexus3d.config.json');
    const diagnostics = asArray(missing.payload.diagnostics).map((entry) => asRecord(entry));
    expect(diagnostics.some((entry) => entry.code === 'CLI_ASSET_MISSING')).toBe(true);
  });

  it('nexus3d_generate_scene_template previews, writes, protects existing files, and validates paths', async () => {
    const root = tempRoot();
    const context = contextFor(root);
    const preview = await callTool(context, 'nexus3d_generate_scene_template');
    expect(preview.isError).toBe(false);
    expect(preview.payload).toMatchObject({
      ok: true,
      template: 'minimal',
      name: 'Nexus3D Scene',
      file: null,
      written: false,
      validation: { valid: true, errors: 0, warnings: 0 },
    });
    expect(asRecord(preview.payload.document).schemaVersion).toBe(1);
    expect(existsSync(join(root, 'scenes'))).toBe(false);

    const namedPreview = await callTool(context, 'nexus3d_generate_scene_template', { template: 'lit', name: 'Lit Preview', file: 'scenes/lit.json' });
    expect(namedPreview.isError).toBe(false);
    expect(namedPreview.payload).toMatchObject({ template: 'lit', name: 'Lit Preview', file: 'scenes/lit.json', written: false });
    expect(existsSync(join(root, 'scenes', 'lit.json'))).toBe(false);
    expect(asArray(asRecord(namedPreview.payload.document).objects)).toHaveLength(3);

    const written = await callTool(context, 'nexus3d_generate_scene_template', { template: 'lit', name: 'Written Scene', file: 'scenes/main.json', write: true });
    expect(written.isError).toBe(false);
    expect(written.payload).toMatchObject({ ok: true, file: 'scenes/main.json', written: true, validation: { valid: true } });
    const onDisk = JSON.parse(readFileSync(join(root, 'scenes', 'main.json'), 'utf8')) as Record<string, unknown>;
    expect(onDisk.name).toBe('Written Scene');
    expect(onDisk.schemaVersion).toBe(1);

    const blocked = await callTool(context, 'nexus3d_generate_scene_template', { name: 'Overwrite Attempt', file: 'scenes/main.json', write: true });
    expect(blocked.isError).toBe(true);
    expect(asRecord(blocked.payload.error)).toMatchObject({ code: 'file-exists', path: 'file' });
    expect((JSON.parse(readFileSync(join(root, 'scenes', 'main.json'), 'utf8')) as Record<string, unknown>).name).toBe('Written Scene');

    const forced = await callTool(context, 'nexus3d_generate_scene_template', { name: 'Forced Scene', file: 'scenes/main.json', write: true, force: true });
    expect(forced.isError).toBe(false);
    expect(forced.payload.written).toBe(true);
    expect((JSON.parse(readFileSync(join(root, 'scenes', 'main.json'), 'utf8')) as Record<string, unknown>).name).toBe('Forced Scene');

    mkdirSync(join(root, 'src'));
    writeFileSync(join(root, 'src', 'app.ts'), 'export const app = 1;\n');
    writeFileSync(join(root, 'notes.json'), '{"note":"keep"}\n');
    writeFileSync(join(root, 'nexus3d.config.json'), '{"keep":true}\n');
    const protectedBefore = new Map(
      ['src/app.ts', 'package.json', 'notes.json', 'nexus3d.config.json'].map((file) => [file, readFileSync(join(root, file), 'utf8')]),
    );
    const writeArgs: Record<string, unknown>[] = [
      { name: 'Bad', file: 'src/app.ts', write: true, force: true },
      { name: 'Bad', file: 'package.json', write: true, force: true },
      { name: 'Bad', file: 'nexus3d.config.json', write: true, force: true },
      { name: 'Bad', file: 'notes.json', write: true, force: true },
      { name: 'Bad', file: 'node_modules/pkg/scene.json', write: true },
      { name: 'Bad', file: 'scenes/new.txt', write: true },
    ];
    for (const args of writeArgs) {
      const result = await callTool(context, 'nexus3d_generate_scene_template', args);
      expect(result.isError, JSON.stringify(args)).toBe(true);
      expect(asRecord(result.payload.error), JSON.stringify(args)).toMatchObject({ code: 'protected-path', path: 'file' });
    }
    for (const [file, before] of protectedBefore) {
      expect(readFileSync(join(root, file), 'utf8'), file).toBe(before);
    }
    expect(existsSync(join(root, 'node_modules'))).toBe(false);
    expect(existsSync(join(root, 'scenes', 'new.txt'))).toBe(false);

    const cases: { readonly args: Record<string, unknown>; readonly code: string; readonly path?: string }[] = [
      { args: { template: 'fancy' }, code: 'invalid-arguments', path: 'template' },
      { args: { name: '   ' }, code: 'invalid-arguments', path: 'name' },
      { args: { write: true }, code: 'invalid-arguments', path: 'file' },
      { args: { force: true, file: 'scenes/x.json' }, code: 'invalid-arguments', path: 'force' },
      { args: { file: '../escape.json' }, code: 'invalid-path', path: 'file' },
      { args: { file: 'C:/escape.json' }, code: 'invalid-path', path: 'file' },
      { args: { extra: 1 }, code: 'invalid-arguments', path: 'extra' },
    ];
    for (const entry of cases) {
      const result = await callTool(context, 'nexus3d_generate_scene_template', entry.args);
      expect(result.isError, JSON.stringify(entry.args)).toBe(true);
      expect(asRecord(result.payload.error), JSON.stringify(entry.args)).toMatchObject({ code: entry.code, ...(entry.path !== undefined ? { path: entry.path } : {}) });
    }
    expect(existsSync(join(root, '..', 'escape.json'))).toBe(false);
  });

  it('nexus3d_apply_scene_changes previews by default and writes only validated results', async () => {
    const root = tempRoot();
    const context = contextFor(root);
    mkdirSync(join(root, 'scenes'));
    const template = createSceneTemplate('minimal', 'Apply Source');
    writeFileSync(join(root, 'scenes', 'main.json'), `${JSON.stringify(template, null, 2)}\n`);
    const originalText = readFileSync(join(root, 'scenes', 'main.json'), 'utf8');

    const changes = {
      name: 'Updated Scene',
      background: '#101010',
      environment: { preset: 'studio', intensity: 0.6 },
      rendering: { toneMapping: { exposure: 1.1 } },
      cameras: { update: [{ id: 'camera-1', fov: 42 }], setActive: 'camera-1' },
      lights: { add: [{ type: 'point', name: 'Accent', intensity: 2, position: [1, 2, 3], color: '#ffcc88' }], update: [{ id: 'light-1', intensity: 1.5 }] },
      objects: {
        add: [{ name: 'Crate', geometry: { type: 'box', width: 1, height: 1, depth: 1 }, materialId: 'material-2', position: [2, 0.5, 0] }],
        update: [{ id: 'object-2', rotation: [0, 45, 0] }],
        replaceMaterial: [{ id: 'object-1', materialId: 'material-2' }],
        duplicate: [{ id: 'object-2', name: 'Cube Copy', position: [-2, 0.75, 0] }],
      },
    };
    const preview = await callTool(context, 'nexus3d_apply_scene_changes', { file: 'scenes/main.json', changes });
    expect(preview.isError).toBe(false);
    expect(preview.payload).toMatchObject({
      ok: true,
      stage: 'done',
      applied: true,
      written: false,
      file: null,
      source: { kind: 'file', file: 'scenes/main.json' },
    });
    expect(readFileSync(join(root, 'scenes', 'main.json'), 'utf8')).toBe(originalText);
    const previewDocument = asRecord(preview.payload.document);
    expect(previewDocument.name).toBe('Updated Scene');
    expect(records(previewDocument.objects).length).toBe(4);
    expect(records(previewDocument.lights).length).toBe(3);
    const report = asRecord(preview.payload.report);
    expect(report).toMatchObject({
      nameChanged: true,
      backgroundChanged: true,
      environmentChanged: true,
      renderingChanged: true,
      cameras: { updated: ['camera-1'], activeCameraId: 'camera-1' },
      lights: { added: ['light-3'], updated: ['light-1'], removed: [] },
      objects: { added: ['object-3'], updated: ['object-2'], replacedMaterial: ['object-1'], removed: [] },
    });
    expect(asRecord(asArray(asRecord(report.objects).duplicated)[0])).toEqual({ sourceId: 'object-2', objectId: 'object-2-copy', name: 'Cube Copy' });
    expect(asRecord(preview.payload.validation).valid).toBe(true);
    expect(records(previewDocument.objects).find((object) => object.id === 'object-3')).toMatchObject({ name: 'Crate', position: [2, 0.5, 0] });
    expect(records(previewDocument.lights).find((light) => light.id === 'light-3')).toMatchObject({ intensity: 2, color: '#ffcc88' });

    const inlinePreview = await callTool(context, 'nexus3d_apply_scene_changes', { document: template, changes: { name: 'Inline Preview' } });
    expect(inlinePreview.isError).toBe(false);
    expect(inlinePreview.payload).toMatchObject({ ok: true, applied: true, written: false, file: null, source: { kind: 'inline' } });
    expect(template.name).toBe('Apply Source');

    const written = await callTool(context, 'nexus3d_apply_scene_changes', { file: 'scenes/main.json', changes, write: true });
    expect(written.isError).toBe(false);
    expect(written.payload).toMatchObject({ ok: true, applied: true, written: true, file: 'scenes/main.json' });
    const writtenDoc = JSON.parse(readFileSync(join(root, 'scenes', 'main.json'), 'utf8')) as Record<string, unknown>;
    expect(writtenDoc.name).toBe('Updated Scene');
    expect(records(writtenDoc.objects).length).toBe(4);
    expect(records(writtenDoc.lights).find((light) => light.id === 'light-1')?.intensity).toBe(1.5);

    const copyOut = await callTool(context, 'nexus3d_apply_scene_changes', {
      file: 'scenes/main.json',
      changes: { name: 'Copy Output', objects: { remove: ['object-2-copy'] } },
      output: 'out/copy.json',
      write: true,
    });
    expect(copyOut.isError).toBe(false);
    expect(copyOut.payload).toMatchObject({ ok: true, written: true, file: 'out/copy.json' });
    expect((JSON.parse(readFileSync(join(root, 'out', 'copy.json'), 'utf8')) as Record<string, unknown>).name).toBe('Copy Output');
    expect((JSON.parse(readFileSync(join(root, 'scenes', 'main.json'), 'utf8')) as Record<string, unknown>).name).toBe('Updated Scene');

    const inlineWrite = await callTool(context, 'nexus3d_apply_scene_changes', {
      document: template,
      changes: { name: 'Inline Written', lights: { remove: ['light-2'] } },
      output: 'out/inline.json',
      write: true,
    });
    expect(inlineWrite.isError).toBe(false);
    expect(inlineWrite.payload).toMatchObject({ ok: true, written: true, file: 'out/inline.json' });
    const inlineOnDisk = JSON.parse(readFileSync(join(root, 'out', 'inline.json'), 'utf8')) as Record<string, unknown>;
    expect(inlineOnDisk.name).toBe('Inline Written');
    expect(records(inlineOnDisk.lights).map((light) => light.id)).toEqual(['light-1']);

    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'src', 'app.ts'), 'export const app = 1;\n');
    writeFileSync(join(root, 'nexus3d.config.json'), '{"keep":true}\n');
    writeFileSync(join(root, 'scenes', 'existing-data.json'), '{"hello":"world"}\n');
    writeFileSync(join(root, 'scenes', 'existing-scene.json'), `${JSON.stringify(createSceneTemplate('minimal', 'Existing Scene'), null, 2)}\n`);
    const untouchedFiles = ['package.json', 'nexus3d.config.json', 'src/app.ts', 'scenes/existing-data.json', 'scenes/main.json'];
    const untouchedBefore = new Map(untouchedFiles.map((file) => [file, readFileSync(join(root, file), 'utf8')]));
    const protectedWrites: Record<string, unknown>[] = [
      { document: template, changes: { name: 'Bad' }, output: 'package.json', write: true },
      { document: template, changes: { name: 'Bad' }, output: 'nexus3d.config.json', write: true },
      { document: template, changes: { name: 'Bad' }, output: 'src/app.ts', write: true },
      { document: template, changes: { name: 'Bad' }, output: 'scenes/existing-data.json', write: true },
      { file: 'scenes/main.json', changes: { name: 'Bad' }, output: 'scenes/existing-data.json', write: true },
      { document: template, changes: { name: 'Bad' }, output: 'node_modules/x/scene.json', write: true },
      { document: template, changes: { name: 'Bad' }, output: 'scenes/new.txt', write: true },
    ];
    for (const args of protectedWrites) {
      const result = await callTool(context, 'nexus3d_apply_scene_changes', args);
      expect(result.isError, JSON.stringify(args)).toBe(true);
      expect(asRecord(result.payload.error), JSON.stringify(args)).toMatchObject({ code: 'protected-path', path: 'file' });
    }
    for (const file of untouchedFiles) {
      expect(readFileSync(join(root, file), 'utf8'), file).toBe(untouchedBefore.get(file));
    }
    expect(existsSync(join(root, 'node_modules'))).toBe(false);
    expect(existsSync(join(root, 'scenes', 'new.txt'))).toBe(false);

    const overwriteScene = await callTool(context, 'nexus3d_apply_scene_changes', {
      document: template,
      changes: { name: 'Overwritten Scene' },
      output: 'scenes/existing-scene.json',
      write: true,
    });
    expect(overwriteScene.isError).toBe(false);
    expect(overwriteScene.payload).toMatchObject({ ok: true, written: true, file: 'scenes/existing-scene.json' });
    expect((JSON.parse(readFileSync(join(root, 'scenes', 'existing-scene.json'), 'utf8')) as Record<string, unknown>).name).toBe('Overwritten Scene');

    const argumentCases: { readonly args: Record<string, unknown>; readonly code: string; readonly path?: string }[] = [
      { args: { file: 'scenes/main.json' }, code: 'invalid-arguments', path: 'changes' },
      { args: { file: 'scenes/main.json', document: template, changes: { name: 'x' } }, code: 'invalid-arguments' },
      { args: { changes: { name: 'x' } }, code: 'invalid-arguments' },
      { args: { document: template, changes: { name: 'x' }, write: true }, code: 'invalid-arguments', path: 'output' },
      { args: { document: template, changes: { name: 'x' }, output: 'out/x.json' }, code: 'invalid-arguments', path: 'output' },
      { args: { document: template, changes: { name: 'x' }, output: '../escape.json', write: true }, code: 'invalid-path', path: 'file' },
      { args: { document: template, changes: { name: 'x' }, output: 'scenes', write: true }, code: 'protected-path', path: 'file' },
      { args: { document: template, changes: { name: 'x' }, extra: true }, code: 'invalid-arguments', path: 'extra' },
    ];
    for (const entry of argumentCases) {
      const result = await callTool(context, 'nexus3d_apply_scene_changes', entry.args);
      expect(result.isError, JSON.stringify(entry.args)).toBe(true);
      expect(asRecord(result.payload.error), JSON.stringify(entry.args)).toMatchObject({ code: entry.code, ...(entry.path !== undefined ? { path: entry.path } : {}) });
    }
    expect(existsSync(join(root, '..', 'escape.json'))).toBe(false);

    const missingFile = await callTool(context, 'nexus3d_apply_scene_changes', { file: 'scenes/missing.json', changes: { name: 'x' } });
    expect(missingFile.isError).toBe(true);
    expect(asRecord(missingFile.payload.error).code).toBe('file-not-found');

    writeFileSync(join(root, 'scenes', 'broken.json'), '{ broken');
    const brokenSource = await callTool(context, 'nexus3d_apply_scene_changes', { file: 'scenes/broken.json', changes: { name: 'x' } });
    expect(brokenSource.isError).toBe(true);
    expect(brokenSource.payload).toMatchObject({ ok: false, stage: 'source-validation', applied: false, written: false, error: { code: 'invalid-scene' } });
    expect(String(asRecord(brokenSource.payload.error).message)).toContain('not valid JSON');

    const invalidSource = await callTool(context, 'nexus3d_apply_scene_changes', { document: { schemaVersion: 1 }, changes: { name: 'x' } });
    expect(invalidSource.isError).toBe(true);
    expect(invalidSource.payload).toMatchObject({ ok: false, stage: 'source-validation', applied: false, written: false, error: { code: 'invalid-scene' } });
    expect(asArray(invalidSource.payload.issues).length).toBeGreaterThan(0);
    expect(asRecord(invalidSource.payload.validation).valid).toBe(false);

    const invalidChanges = await callTool(context, 'nexus3d_apply_scene_changes', {
      document: template,
      changes: { objects: { add: [{ geometry: { type: 'box' }, materialId: 'material-404' }] } },
    });
    expect(invalidChanges.isError).toBe(true);
    expect(invalidChanges.payload).toMatchObject({
      ok: false,
      stage: 'changes',
      applied: false,
      written: false,
      error: { code: 'invalid-changes', path: 'changes.objects.add[0].materialId' },
    });
    expect(asRecord(asArray(invalidChanges.payload.issues)[0])).toMatchObject({ code: 'invalid-change', path: 'changes.objects.add[0].materialId' });

    const diskBeforeResultInvalid = readFileSync(join(root, 'scenes', 'main.json'), 'utf8');
    const resultInvalid = await callTool(context, 'nexus3d_apply_scene_changes', {
      file: 'scenes/main.json',
      changes: { objects: { add: [{ geometry: { type: 'cone', radius: 1 }, materialId: 'material-2' }] } },
      write: true,
    });
    expect(resultInvalid.isError).toBe(true);
    expect(resultInvalid.payload).toMatchObject({
      ok: false,
      stage: 'result-validation',
      applied: false,
      written: false,
      error: { code: 'invalid-result' },
    });
    expect(asArray(resultInvalid.payload.issues).some((issue) => asRecord(issue).code === 'invalid-field')).toBe(true);
    expect(readFileSync(join(root, 'scenes', 'main.json'), 'utf8')).toBe(diskBeforeResultInvalid);
    expect((JSON.parse(readFileSync(join(root, 'scenes', 'main.json'), 'utf8')) as Record<string, unknown>).name).toBe('Updated Scene');
  });
});

describe('MCP resources', () => {
  it('reads every documentation and generated resource', async () => {
    const root = tempRoot();
    const context = contextFor(root);
    const list = await send(context, 'resources/list', undefined, 1);
    const resources = asArray(asRecord(list.result).resources).map((resource) => asRecord(resource));
    expect(resources).toHaveLength(13);
    for (const resource of resources) {
      expect(typeof resource.uri).toBe('string');
      expect(typeof resource.name).toBe('string');
      expect(typeof resource.title).toBe('string');
      expect(String(resource.description).length).toBeGreaterThan(20);
      expect(['text/markdown', 'application/json']).toContain(resource.mimeType);
    }

    const expectedText: Readonly<Record<string, string>> = {
      'nexus3d://docs/api': 'for version 1.0.0',
      'nexus3d://docs/guide': '# Nexus3D AI Usage Guide',
      'nexus3d://docs/shaders': '# Nexus3D Shaders',
      'nexus3d://docs/errors': '# Nexus3D Error',
      'nexus3d://docs/mcp': '# Nexus3D MCP Server',
      'nexus3d://docs/cli': '# Nexus3D CLI',
      'nexus3d://docs/qa': 'Nexus3D',
      'nexus3d://docs/limitations': '# Nexus3D Known Limitations',
      'nexus3d://docs/performance': '# ',
      'nexus3d://docs/recipes': '# ',
      'nexus3d://docs/game-integration': '# ',
    };
    for (const [uri, needle] of Object.entries(expectedText)) {
      const response = await send(context, 'resources/read', { uri }, 2);
      expect(response.error, uri).toBeUndefined();
      const result = asRecord(response.result);
      const contents = asArray(result.contents);
      expect(contents, uri).toHaveLength(1);
      const content = asRecord(contents[0]);
      expect(content.uri).toBe(uri);
      expect(content.mimeType).toBe('text/markdown');
      const text = String(content.text);
      expect(text.length, uri).toBeGreaterThan(100);
      expect(text, uri).toContain(needle);
    }

    const materials = await send(context, 'resources/read', { uri: 'nexus3d://catalog/materials' }, 3);
    expect(materials.error).toBeUndefined();
    const materialsContent = asRecord(asArray(asRecord(materials.result).contents)[0]);
    expect(materialsContent.mimeType).toBe('application/json');
    const materialsPayload = JSON.parse(String(materialsContent.text)) as Record<string, unknown>;
    const materialsSummary = asRecord(materialsPayload);
    expect(materialsSummary.materialPresets).toHaveLength(14);
    expect(materialsSummary.materialTypes).toEqual(['standard', 'physical', 'subsurface']);
    expect(asStringArray(materialsSummary.customMaterialTypes)).toContain('MeshStandardMaterial');
    expect(asStringArray(materialsSummary.environmentPresets)).toContain('studio');
    expect(materialsSummary.maxProceduralTextureSize).toBe(1024);
    expect(asArray(materialsSummary.limits)).toHaveLength(2);
    expect(asRecord(materialsSummary.source).package).toBe('nexus3d');

    const schema = await send(context, 'resources/read', { uri: 'nexus3d://docs/scene-schema' }, 4);
    expect(schema.error).toBeUndefined();
    const schemaContent = asRecord(asArray(asRecord(schema.result).contents)[0]);
    expect(schemaContent.mimeType).toBe('application/json');
    const schemaPayload = JSON.parse(String(schemaContent.text)) as Record<string, unknown>;
    expect(schemaPayload.schemaVersion).toBe(1);
    expect(asStringArray(schemaPayload.requiredKeys)).toContain('schemaVersion');
    expect(asStringArray(schemaPayload.requiredKeys)).toContain('objects');
    expect(asStringArray(schemaPayload.materialTextureSlots)).toEqual([
      'map',
      'normalMap',
      'roughnessMap',
      'metalnessMap',
      'emissiveMap',
      'displacementMap',
      'aoMap',
      'alphaMap',
      'transmissionMap',
      'thicknessMap',
      'clearcoatMap',
      'clearcoatRoughnessMap',
      'clearcoatNormalMap',
      'sheenColorMap',
      'sheenRoughnessMap',
      'specularIntensityMap',
      'specularColorMap',
      'iridescenceMap',
      'iridescenceThicknessMap',
      'anisotropyMap',
      'bumpMap',
      'heightMap',
    ]);
    const lightTypeFields = asRecord(schemaPayload.lightTypeFields);
    expect(asStringArray(lightTypeFields.ambient)).toContain('intensity');
    expect(asStringArray(lightTypeFields.hemisphere)).toContain('skyColor');
    expect(asStringArray(lightTypeFields.directional)).toContain('shadowCameraSize');
    expect(asStringArray(lightTypeFields.point)).toContain('distance');
    expect(asStringArray(lightTypeFields.spot)).toContain('angle');
    expect(asStringArray(schemaPayload.issueCodes)).toContain('invalid-change');
    expect(asStringArray(schemaPayload.geometryTypes)).toEqual(['box', 'sphere', 'plane']);
    expect(asRecord(schemaPayload.defaults)).toMatchObject({
      object: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], castShadow: true, receiveShadow: true, visible: true },
      light: { intensity: 1 },
    });
    const templates = asRecord(schemaPayload.templates);
    expect(asRecord(templates.minimal).schemaVersion).toBe(1);
    expect(asRecord(templates.lit).schemaVersion).toBe(1);
    expect(records(asRecord(templates.lit).objects)).toHaveLength(3);
    const changeOperations = asRecord(schemaPayload.changeOperations);
    expect(asStringArray(changeOperations.topLevelFields)).toEqual(['name', 'background', 'environment', 'rendering', 'cameras', 'lights', 'objects']);
    expect(asStringArray(asRecord(changeOperations.objects).fields)).toEqual(['add', 'update', 'replaceMaterial', 'duplicate', 'remove']);
    expect(asArray(schemaPayload.apiTypes).length).toBeGreaterThan(0);
    expect(asRecord(schemaPayload.diagnosticCatalogSummary)).toMatchObject({ total: (await callTool(context, 'nexus3d_get_diagnostics', {})).payload.total });
    expect(asArray(schemaPayload.notes).length).toBeGreaterThan(0);
  });

  it('reports unavailable API metadata for generated resources instead of falling back', async () => {
    const root = tempRoot();
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'nexus3d', version: '1.0.0', type: 'module' }));
    const response = await send(contextFor(root), 'resources/read', { uri: 'nexus3d://catalog/materials' }, 1);
    expect(response.error).toBeDefined();
    expect(response.error?.code).toBe(-32603);
    expect(String(response.error?.message)).toContain('API metadata is not available');
  });

  it('reports missing resources and resource template list', async () => {
    const root = tempRoot();
    const context = contextFor(root);
    const notFound = await send(context, 'resources/read', { uri: 'nexus3d://docs/nope' }, 1);
    expect(notFound.error).toMatchObject({ code: -32002 });
    const emptyUri = await send(context, 'resources/read', { uri: '' }, 2);
    expect(emptyUri.error?.code).toBe(-32602);
    const numericUri = await send(context, 'resources/read', { uri: 5 }, 3);
    expect(numericUri.error?.code).toBe(-32602);
    const templates = await send(context, 'resources/templates/list', undefined, 4);
    expect(templates.result).toEqual({ resourceTemplates: [] });
  });
});

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((entry): entry is Record<string, unknown> => entry !== null && typeof entry === 'object' && !Array.isArray(entry)) : [];
}

