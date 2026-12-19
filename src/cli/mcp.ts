import { createInterface } from 'node:readline';
import type { CommandContext, CommandOutcome } from './commands.js';
import { McpResourceNotFoundError, McpResourceUnavailableError, MCP_RESOURCES, readMcpResource } from './mcp-resources.js';
import { MCP_TOOL_DEFINITIONS, getMcpToolHandler } from './mcp-tools.js';
import { MCP_LATEST_PROTOCOL_VERSION, MCP_PROTOCOL_VERSIONS, McpToolError } from './mcp-types.js';
import type { McpJsonRpcResponse, McpRequestId, McpServerContext } from './mcp-types.js';

export { MCP_LATEST_PROTOCOL_VERSION, MCP_PROTOCOL_VERSIONS } from './mcp-types.js';

/** Options for `nexus3d mcp`. */
export interface McpCommandOptions {
  /** List server details, tools, and resources instead of serving. */
  readonly list: boolean;
}

/** Instructions returned to clients during `initialize`. */
export const MCP_INSTRUCTIONS =
  'Nexus3D scene and engine MCP server. Use nexus3d_get_capabilities and nexus3d_get_api to learn the API, nexus3d_validate_scene to check scene documents, nexus3d_get_diagnostics for error codes, and nexus3d_apply_scene_changes to modify scene JSON safely. File paths are relative to the project root. Scene changes are previews unless write is true.';

/** Validates `nexus3d mcp` flags. */
export function parseMcpOptions(flags: Readonly<Record<string, string | boolean>>): McpCommandOptions {
  return { list: flags.list === true };
}

/** Server context derived from a CLI command context. */
export function mcpServerContextFromCommand(ctx: CommandContext): McpServerContext {
  return {
    projectRoot: ctx.projectRoot,
    ownRoot: ctx.ownRoot,
    ownVersion: ctx.ownVersion,
    env: ctx.env,
  };
}

/** Runs `nexus3d mcp --list` with the normal CLI outcome path. */
export function runMcpList(ctx: CommandContext): CommandOutcome {
  const data = {
    server: {
      name: 'nexus3d',
      version: ctx.ownVersion,
      transport: 'stdio',
      framing: 'newline-delimited JSON-RPC 2.0',
      protocolVersions: [...MCP_PROTOCOL_VERSIONS],
      latestProtocolVersion: MCP_LATEST_PROTOCOL_VERSION,
      projectRoot: ctx.projectRoot,
      instructions: MCP_INSTRUCTIONS,
    },
    tools: MCP_TOOL_DEFINITIONS,
    resources: MCP_RESOURCES,
  };
  const lines: string[] = [
    `Nexus3D MCP server - nexus3d ${ctx.ownVersion} (${data.server.transport}, ${data.server.framing})`,
    `Protocol versions: ${MCP_PROTOCOL_VERSIONS.join(', ')} (latest: ${MCP_LATEST_PROTOCOL_VERSION})`,
    `Project root: ${ctx.projectRoot}`,
    `Tools (${String(MCP_TOOL_DEFINITIONS.length)}):`,
    ...MCP_TOOL_DEFINITIONS.map((tool) => `  ${tool.name}: ${tool.title}`),
    `Resources (${String(MCP_RESOURCES.length)}):`,
    ...MCP_RESOURCES.map((resource) => `  ${resource.uri}: ${resource.title} (${resource.mimeType})`),
    'Run "nexus3d mcp [--project <dir>]" to serve MCP over stdio. The server reads one JSON-RPC message per line from stdin and writes one response per line to stdout.',
  ];
  return { data, diagnostics: [], human: `${lines.join('\n')}\n` };
}

class McpProtocolError extends Error {
  readonly rpcCode: number;
  readonly data?: unknown;

  constructor(rpcCode: number, message: string, data?: unknown) {
    super(message);
    this.name = 'McpProtocolError';
    this.rpcCode = rpcCode;
    if (data !== undefined) this.data = data;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function errorResponse(id: McpRequestId, code: number, message: string, data?: unknown): McpJsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    error: {
      code,
      message,
      ...(data !== undefined ? { data } : {}),
    },
  };
}

function successResponse(id: McpRequestId, result: unknown): McpJsonRpcResponse {
  return { jsonrpc: '2.0', id, result };
}

function requireParamsObject(params: unknown, method: string): Record<string, unknown> {
  if (!isRecord(params)) {
    throw new McpProtocolError(-32602, `Invalid params for ${method}: params must be an object.`, { path: 'params' });
  }
  return params;
}

function initializeResult(params: unknown, context: McpServerContext): Record<string, unknown> {
  if (params !== undefined && !isRecord(params)) {
    throw new McpProtocolError(-32602, 'Invalid params for initialize: params must be an object.', { path: 'params' });
  }
  const requested = isRecord(params) && typeof params.protocolVersion === 'string' ? params.protocolVersion : null;
  const selected =
    requested !== null && (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
      ? requested
      : MCP_LATEST_PROTOCOL_VERSION;
  return {
    protocolVersion: selected,
    capabilities: {
      tools: { listChanged: false },
      resources: { subscribe: false, listChanged: false },
    },
    serverInfo: { name: 'nexus3d', title: 'Nexus3D', version: context.ownVersion },
    instructions: MCP_INSTRUCTIONS,
  };
}

function toolCallResult(payload: Record<string, unknown>): Record<string, unknown> {
  const isError = payload.ok === false;
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    ...(isError ? { isError: true } : {}),
  };
}

function toolErrorPayload(error: McpToolError): Record<string, unknown> {
  const errorObject: Record<string, unknown> = { code: error.code, message: error.message };
  if (error.path !== undefined) errorObject.path = error.path;
  if (error.hint !== undefined) errorObject.hint = error.hint;
  return { ...(error.details ?? {}), ok: false, error: errorObject };
}

async function callMcpTool(name: string, args: Record<string, unknown>, context: McpServerContext): Promise<Record<string, unknown>> {
  const handler = getMcpToolHandler(name);
  if (handler === undefined) {
    throw new McpProtocolError(-32602, `Unknown tool "${name}".`, { tool: name, hint: 'Call tools/list to see available tools.' });
  }
  try {
    return await handler(context, args);
  } catch (error) {
    if (error instanceof McpToolError) return toolErrorPayload(error);
    if (error instanceof McpProtocolError) throw error;
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: { code: 'internal-error', message } };
  }
}

async function dispatchRequest(
  method: string,
  params: unknown,
  context: McpServerContext,
): Promise<unknown> {
  switch (method) {
    case 'initialize':
      return initializeResult(params, context);
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: MCP_TOOL_DEFINITIONS };
    case 'tools/call': {
      const paramsObject = requireParamsObject(params, 'tools/call');
      const name = paramsObject.name;
      if (typeof name !== 'string' || name.length === 0) {
        throw new McpProtocolError(-32602, 'Invalid params for tools/call: tool name must be a non-empty string.', {
          path: 'params.name',
        });
      }
      const rawArguments = paramsObject.arguments;
      if (rawArguments !== undefined && !isRecord(rawArguments)) {
        throw new McpProtocolError(-32602, 'Invalid params for tools/call: arguments must be a JSON object.', {
          path: 'params.arguments',
        });
      }
      const args = rawArguments ?? {};
      const payload = await callMcpTool(name, args, context);
      return toolCallResult(payload);
    }
    case 'resources/list':
      return { resources: MCP_RESOURCES };
    case 'resources/templates/list':
      return { resourceTemplates: [] };
    case 'resources/read': {
      const paramsObject = requireParamsObject(params, 'resources/read');
      const uri = paramsObject.uri;
      if (typeof uri !== 'string' || uri.length === 0) {
        throw new McpProtocolError(-32602, 'Invalid params for resources/read: uri must be a non-empty string.', {
          path: 'params.uri',
        });
      }
      try {
        const content = await readMcpResource(uri, context);
        return { contents: [content] };
      } catch (error) {
        if (error instanceof McpResourceNotFoundError) {
          throw new McpProtocolError(-32002, error.message, { uri });
        }
        if (error instanceof McpResourceUnavailableError) {
          throw new McpProtocolError(-32603, error.message, { uri });
        }
        throw error;
      }
    }
    default:
      throw new McpProtocolError(-32601, `Method not found: ${method}.`);
  }
}

/** Handles one parsed JSON-RPC message. Returns null for notifications. */
export async function handleMcpMessage(
  message: unknown,
  context: McpServerContext,
): Promise<McpJsonRpcResponse | null> {
  if (!isRecord(message)) {
    return errorResponse(null, -32600, 'Invalid Request', { details: 'Each message must be a JSON-RPC 2.0 request object.' });
  }
  const rawId = message.id;
  if (rawId !== undefined && rawId !== null && typeof rawId !== 'string' && typeof rawId !== 'number') {
    return errorResponse(null, -32600, 'Invalid Request', { details: 'Request id must be a string, a number, or null.' });
  }
  const id: McpRequestId = rawId === undefined ? null : (rawId as McpRequestId);
  const method = message.method;
  if (message.jsonrpc !== '2.0' || typeof method !== 'string' || method.length === 0) {
    return errorResponse(id, -32600, 'Invalid Request', {
      details: 'Expected a JSON-RPC 2.0 request with a non-empty method string.',
    });
  }
  if (rawId === undefined || method.startsWith('notifications/')) {
    // Notifications (including notifications/initialized and notifications/cancelled) get no response.
    return null;
  }
  try {
    return successResponse(id, await dispatchRequest(method, message.params, context));
  } catch (error) {
    if (error instanceof McpProtocolError) {
      return errorResponse(id, error.rpcCode, error.message, error.data);
    }
    const detail = error instanceof Error ? error.message : String(error);
    return errorResponse(id, -32603, 'Internal error', { details: detail });
  }
}

/** Parses and handles one newline-delimited JSON-RPC line. Empty lines return null. */
export async function handleMcpLine(
  line: string,
  context: McpServerContext,
): Promise<McpJsonRpcResponse | null> {
  const trimmed = line.trim();
  if (trimmed.length === 0) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed) as unknown;
  } catch {
    return errorResponse(null, -32700, 'Parse error', { details: 'Each line must contain one JSON-RPC message.' });
  }
  if (Array.isArray(parsed)) {
    return errorResponse(null, -32600, 'Invalid Request', {
      details: 'Batch requests are not supported; send one JSON-RPC message per line.',
    });
  }
  return await handleMcpMessage(parsed, context);
}

/**
 * Serves MCP over a byte stream pair: reads newline-delimited JSON-RPC requests
 * from `input`, handles them in order, and writes one JSON response line per
 * request to `output`. Resolves when `input` closes.
 */
export async function serveMcp(
  context: McpServerContext,
  input: NodeJS.ReadableStream,
  output: NodeJS.WritableStream,
): Promise<void> {
  // A client can close its end early; swallow stream errors such as EPIPE instead of crashing.
  const ignoreStreamError = (): void => {};
  output.on('error', ignoreStreamError);
  const lines = createInterface({ input, crlfDelay: Infinity });
  const write = (response: McpJsonRpcResponse): void => {
    try {
      output.write(`${JSON.stringify(response)}\n`);
    } catch {
      // The client closed its end of the stream; remaining lines are ignored.
    }
  };
  for await (const line of lines) {
    const response = await handleMcpLine(line, context);
    if (response !== null) write(response);
  }
}
