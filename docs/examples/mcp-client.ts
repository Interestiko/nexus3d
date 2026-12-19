// Minimal typed stdio client for the Nexus3D MCP server (`nexus3d mcp`).
// The MCP transport is newline-delimited JSON-RPC 2.0, so this client needs
// only Node.js built-ins. Run with compiled JS after `npm run build:lib`:
//   node <compiled mcp-client.js> dist/cli.js path/to/project
import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

/** One JSON-RPC error returned by the server. */
export interface McpClientRpcError {
  readonly code: number;
  readonly message: string;
  readonly data?: unknown;
}

/** One JSON-RPC response message. */
export interface McpClientResponse {
  readonly jsonrpc: '2.0';
  readonly id: number | string | null;
  readonly result?: unknown;
  readonly error?: McpClientRpcError;
}

/** Result of `tools/call`. */
export interface McpClientToolResult {
  readonly content: readonly { readonly type: 'text'; readonly text: string }[];
  readonly structuredContent?: Readonly<Record<string, unknown>>;
  readonly isError?: boolean;
}

/** Result of `resources/read`. */
export interface McpClientResourceResult {
  readonly contents: readonly { readonly uri: string; readonly mimeType: string; readonly text: string }[];
}

/** Options for `McpStdioClient`. */
export interface McpClientOptions {
  /** Path to the built Nexus3D CLI file (dist/cli.js). */
  readonly cliPath: string;
  /** Project root passed to `--project`. */
  readonly projectDir: string;
  /** Environment for the child process. Default: `process.env`. */
  readonly env?: NodeJS.ProcessEnv;
}

interface PendingRequest {
  readonly resolve: (message: McpClientResponse) => void;
  readonly reject: (reason: Error) => void;
}

/**
 * Small MCP stdio client. It spawns `node <cliPath> mcp --project <projectDir>`,
 * sends one JSON-RPC line per request, and resolves responses by id.
 */
export class McpStdioClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<number, PendingRequest>();
  private nextId = 0;
  private stderrText = '';

  constructor(options: McpClientOptions) {
    this.child = spawn(process.execPath, [options.cliPath, 'mcp', '--project', options.projectDir], {
      cwd: options.projectDir,
      env: options.env ?? process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child.stderr.on('data', (chunk: Buffer) => {
      this.stderrText += chunk.toString('utf8');
    });
    const lines = createInterface({ input: this.child.stdout, crlfDelay: Infinity });
    lines.on('line', (line) => {
      this.handleLine(line);
    });
    this.child.on('exit', (code, signal) => {
      const detail = this.stderrText.trim();
      const error = new Error(
        `MCP server exited (code ${String(code)}, signal ${String(signal)})${detail.length > 0 ? `: ${detail}` : ''}`,
      );
      for (const waiter of this.pending.values()) waiter.reject(error);
      this.pending.clear();
    });
  }

  private handleLine(line: string): void {
    const trimmed = line.trim();
    if (trimmed.length === 0) return;
    let message: McpClientResponse;
    try {
      message = JSON.parse(trimmed) as McpClientResponse;
    } catch {
      return;
    }
    if (typeof message.id !== 'number') return;
    const waiter = this.pending.get(message.id);
    if (waiter === undefined) return;
    this.pending.delete(message.id);
    waiter.resolve(message);
  }

  /** Sends a request and resolves with its JSON-RPC `result`. */
  request(method: string, params?: Record<string, unknown>): Promise<unknown> {
    const id = this.nextId + 1;
    this.nextId = id;
    return new Promise<unknown>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (message) => {
          if (message.error !== undefined) {
            reject(new Error(`${method} failed (${String(message.error.code)}): ${message.error.message}`));
            return;
          }
          resolve(message.result);
        },
        reject,
      });
      const payload = { jsonrpc: '2.0', id, method, ...(params !== undefined ? { params } : {}) };
      this.child.stdin.write(`${JSON.stringify(payload)}\n`);
    });
  }

  /** Sends a notification (no id, no response). */
  notify(method: string, params?: Record<string, unknown>): void {
    const payload = { jsonrpc: '2.0', method, ...(params !== undefined ? { params } : {}) };
    this.child.stdin.write(`${JSON.stringify(payload)}\n`);
  }

  /** Performs the MCP handshake and returns the `initialize` result. */
  async initialize(): Promise<Record<string, unknown>> {
    const result = await this.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'nexus3d-mcp-example', version: '1.0.0' },
    });
    this.notify('notifications/initialized');
    return result as Record<string, unknown>;
  }

  /** Lists the server's tools. */
  async listTools(): Promise<readonly { readonly name: string; readonly title: string }[]> {
    const result = (await this.request('tools/list')) as {
      readonly tools: readonly { readonly name: string; readonly title: string }[];
    };
    return result.tools;
  }

  /** Calls one tool and returns its content, structured payload, and error flag. */
  async callTool(name: string, args: Record<string, unknown> = {}): Promise<McpClientToolResult> {
    const result = await this.request('tools/call', { name, arguments: args });
    return result as McpClientToolResult;
  }

  /** Reads one resource by URI. */
  async readResource(uri: string): Promise<McpClientResourceResult> {
    const result = await this.request('resources/read', { uri });
    return result as McpClientResourceResult;
  }

  /** Closes stdin and resolves when the server exits. */
  close(): Promise<void> {
    this.child.stdin.end();
    if (this.child.exitCode !== null) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.child.once('exit', () => {
        resolve();
      });
    });
  }

  /** Collected stderr text from the server process. */
  get standardError(): string {
    return this.stderrText;
  }
}

/**
 * Example flow: handshake, tool discovery, template generation, scene
 * validation, and a resource read. Does not write any project file.
 */
export async function runMcpClientExample(cliPath: string, projectDir: string): Promise<void> {
  const client = new McpStdioClient({ cliPath, projectDir });
  try {
    const initialized = await client.initialize();
    process.stdout.write(`Connected: ${JSON.stringify(initialized.serverInfo ?? null)}\n`);

    const tools = await client.listTools();
    process.stdout.write(`Tools: ${tools.map((tool) => tool.name).join(', ')}\n`);

    const generated = await client.callTool('nexus3d_generate_scene_template', {
      template: 'minimal',
      name: 'MCP Example Scene',
    });
    if (generated.isError === true) {
      process.stdout.write(`Template error: ${JSON.stringify(generated.structuredContent?.error ?? null)}\n`);
      return;
    }
    const document = generated.structuredContent?.document;

    const validation = await client.callTool('nexus3d_validate_scene', { document });
    const validationPayload = validation.structuredContent ?? {};
    process.stdout.write(`Scene valid: ${String(validationPayload.valid === true)}\n`);

    const schema = await client.readResource('nexus3d://docs/scene-schema');
    const schemaText = schema.contents[0]?.text ?? '{}';
    const schemaPayload = JSON.parse(schemaText) as { readonly changeOperations?: unknown };
    process.stdout.write(
      `Scene schema resource: ${String(schemaText.length)} characters, change operations: ${schemaPayload.changeOperations !== undefined ? 'present' : 'missing'}\n`,
    );
  } finally {
    await client.close();
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cliPath = process.argv[2] ?? 'dist/cli.js';
  const projectDir = process.argv[3] ?? process.cwd();
  runMcpClientExample(cliPath, projectDir).catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
