/** MCP protocol versions supported by the Nexus3D stdio server, newest first. */
export const MCP_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;

/** One supported MCP protocol version. */
export type McpProtocolVersion = (typeof MCP_PROTOCOL_VERSIONS)[number];

/** Latest MCP protocol version used when a client requests an unknown version. */
export const MCP_LATEST_PROTOCOL_VERSION: McpProtocolVersion = '2025-06-18';

/** JSON-RPC request identifier accepted by MCP. */
export type McpRequestId = string | number | null;

/** One JSON-RPC error object. */
export interface McpJsonRpcError {
  /** JSON-RPC error code. */
  readonly code: number;
  /** Short error description. */
  readonly message: string;
  /** Optional structured error details. */
  readonly data?: unknown;
}

/** One JSON-RPC response or notification sent to the MCP client. */
export interface McpJsonRpcResponse {
  /** JSON-RPC version marker. */
  readonly jsonrpc: '2.0';
  /** Request id, or null for parse and invalid-request errors. */
  readonly id: McpRequestId;
  /** Result for a successful request. */
  readonly result?: unknown;
  /** Error for a failed request. */
  readonly error?: McpJsonRpcError;
}

/** Tool behavior hints shown to MCP clients. */
export interface McpToolAnnotations {
  /** Human-readable tool title. */
  readonly title?: string;
  /** True when the tool changes no project or scene state. */
  readonly readOnlyHint?: boolean;
  /** True when the tool can modify or remove existing files or scene content. */
  readonly destructiveHint?: boolean;
  /** True when repeated calls with the same arguments make no further change. */
  readonly idempotentHint?: boolean;
  /** True when the tool interacts with external systems beyond the local project. */
  readonly openWorldHint?: boolean;
}

/** One tool advertised by `tools/list`. */
export interface McpToolDefinition {
  /** Stable tool name used by `tools/call`. */
  readonly name: string;
  /** Short display title. */
  readonly title: string;
  /** Description of what the tool does and when to use it. */
  readonly description: string;
  /** JSON Schema of the tool arguments object. */
  readonly inputSchema: Readonly<Record<string, unknown>>;
  /** Behavior hints for clients. */
  readonly annotations: McpToolAnnotations;
}

/** One resource advertised by `resources/list`. */
export interface McpResourceDefinition {
  /** Stable resource URI. */
  readonly uri: string;
  /** Programmatic resource name. */
  readonly name: string;
  /** Short display title. */
  readonly title: string;
  /** Description of the resource content. */
  readonly description: string;
  /** MIME type of the resource text. */
  readonly mimeType: string;
}

/** One text content block in a tool result. */
export interface McpTextContent {
  /** Content type marker. */
  readonly type: 'text';
  /** UTF-8 text payload. */
  readonly text: string;
}

/** Result of `tools/call`: JSON text plus the same structured payload. */
export interface McpToolCallResult {
  /** Text content blocks. */
  readonly content: readonly McpTextContent[];
  /** Machine-readable payload matching the text block. */
  readonly structuredContent?: Readonly<Record<string, unknown>>;
  /** True when the tool call failed. */
  readonly isError?: boolean;
}

/** One text resource returned by `resources/read`. */
export interface McpResourceContent {
  /** Resource URI that was read. */
  readonly uri: string;
  /** MIME type of the text. */
  readonly mimeType: string;
  /** UTF-8 resource text. */
  readonly text: string;
}

/** Runtime context shared by MCP tool and resource handlers. */
export interface McpServerContext {
  /** Absolute project root that bounds file reads and writes. */
  readonly projectRoot: string;
  /** Absolute root of the running Nexus3D CLI package. */
  readonly ownRoot: string;
  /** Version of the running Nexus3D CLI package. */
  readonly ownVersion: string;
  /** Environment passed to child commands such as the benchmark browser. */
  readonly env: NodeJS.ProcessEnv;
}

/** Options for one MCP tool error returned in a tool result. */
export interface McpToolErrorOptions {
  /** Argument or field path that failed. */
  readonly path?: string;
  /** Suggested fix. */
  readonly hint?: string;
  /** Extra fields merged into the structured error payload. */
  readonly details?: Readonly<Record<string, unknown>>;
}

/**
 * Error raised by an MCP tool handler for invalid arguments or a failed tool
 * operation. The MCP server converts it into a tool result with `isError: true`.
 */
export class McpToolError extends Error {
  /** Stable machine-readable error code. */
  readonly code: string;
  /** Argument or field path that failed, when known. */
  readonly path?: string;
  /** Suggested fix, when known. */
  readonly hint?: string;
  /** Extra structured fields merged into the error payload. */
  readonly details?: Readonly<Record<string, unknown>>;

  constructor(code: string, message: string, options: McpToolErrorOptions = {}) {
    super(message);
    this.name = 'McpToolError';
    this.code = code;
    if (options.path !== undefined) this.path = options.path;
    if (options.hint !== undefined) this.hint = options.hint;
    if (options.details !== undefined) this.details = options.details;
  }
}
