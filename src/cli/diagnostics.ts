import type { SceneValidationIssue } from '../scene/document.js';

/** Severity of a CLI diagnostic entry. */
export type CliDiagnosticSeverity = 'error' | 'warning' | 'info';

/** Category of a CLI diagnostic entry. */
export type CliDiagnosticCategory =
  | 'usage'
  | 'environment'
  | 'configuration'
  | 'project'
  | 'api'
  | 'scene'
  | 'asset'
  | 'build'
  | 'benchmark'
  | 'qa'
  | 'internal';

/** One automated diagnostic produced by the Nexus3D CLI. */
export interface CliDiagnostic {
  /** Stable machine-readable diagnostic code. */
  readonly code: string;
  /** Entry severity. */
  readonly severity: CliDiagnosticSeverity;
  /** Diagnostic category. */
  readonly category: CliDiagnosticCategory;
  /** One-line description of the finding. */
  readonly message: string;
  /** Configuration or document path of the finding, when known. */
  readonly path?: string;
  /** Suggested fix, when known. */
  readonly hint?: string;
  /** Source file path for file-specific findings, when known. */
  readonly file?: string;
  /** One-based line number for source findings, when known. */
  readonly line?: number;
  /** One-based column number for source findings, when known. */
  readonly column?: number;
}

interface DiagnosticDefinition {
  readonly severity: CliDiagnosticSeverity;
  readonly category: CliDiagnosticCategory;
}

const DIAGNOSTIC_DEFINITIONS = {
  CLI_INVALID_ARGUMENT: { severity: 'error', category: 'usage' },
  CLI_UNKNOWN_COMMAND: { severity: 'error', category: 'usage' },
  CLI_UNKNOWN_OPTION: { severity: 'error', category: 'usage' },
  CLI_MISSING_OPTION_VALUE: { severity: 'error', category: 'usage' },
  CLI_MISSING_ARGUMENT: { severity: 'error', category: 'usage' },
  CLI_PROJECT_NOT_FOUND: { severity: 'error', category: 'project' },
  CLI_PACKAGE_NOT_FOUND: { severity: 'error', category: 'project' },
  CLI_PACKAGE_INVALID: { severity: 'error', category: 'project' },
  CLI_CONFIG_INVALID: { severity: 'error', category: 'configuration' },
  CLI_CONFIG_FIELD: { severity: 'error', category: 'configuration' },
  CLI_ENGINE_NOT_FOUND: { severity: 'error', category: 'project' },
  CLI_ENGINE_INVALID: { severity: 'error', category: 'project' },
  CLI_ENGINE_BUILD_MISSING: { severity: 'warning', category: 'environment' },
  CLI_API_METADATA_MISSING: { severity: 'error', category: 'api' },
  CLI_API_METADATA_INVALID: { severity: 'error', category: 'api' },
  CLI_API_METADATA_VERSION: { severity: 'error', category: 'api' },
  CLI_API_UNKNOWN_EXPORT: { severity: 'error', category: 'api' },
  CLI_API_UNKNOWN_SUBPATH: { severity: 'error', category: 'api' },
  CLI_API_DEFAULT_IMPORT: { severity: 'error', category: 'api' },
  CLI_API_DEPRECATED: { severity: 'warning', category: 'api' },
  CLI_API_EXPERIMENTAL: { severity: 'warning', category: 'api' },
  CLI_PEER_MISSING: { severity: 'error', category: 'environment' },
  CLI_PEER_OPTIONAL_MISSING: { severity: 'error', category: 'environment' },
  CLI_PEER_RANGE: { severity: 'error', category: 'environment' },
  CLI_NODE_VERSION: { severity: 'error', category: 'environment' },
  CLI_SCENE_VALIDATOR_UNAVAILABLE: { severity: 'error', category: 'environment' },
  CLI_ENTRY_MISSING: { severity: 'error', category: 'project' },
  CLI_SOURCE_MISSING: { severity: 'error', category: 'project' },
  CLI_SOURCE_UNREADABLE: { severity: 'error', category: 'project' },
  CLI_SCENE_NOT_FOUND: { severity: 'error', category: 'scene' },
  CLI_SCENE_UNREADABLE: { severity: 'error', category: 'scene' },
  CLI_ASSET_MISSING: { severity: 'error', category: 'asset' },
  CLI_ASSET_UNSUPPORTED: { severity: 'error', category: 'asset' },
  CLI_ASSET_INVALID: { severity: 'error', category: 'asset' },
  CLI_ASSET_MISSING_RESOURCE: { severity: 'error', category: 'asset' },
  CLI_BUILD_NOT_CONFIGURED: { severity: 'error', category: 'configuration' },
  CLI_BUILD_FAILED: { severity: 'error', category: 'build' },
  CLI_BENCHMARK_UNAVAILABLE: { severity: 'error', category: 'environment' },
  CLI_BENCHMARK_FAILED: { severity: 'error', category: 'benchmark' },
  CLI_QA_UNAVAILABLE: { severity: 'error', category: 'environment' },
  CLI_QA_FAILED: { severity: 'error', category: 'qa' },
  CLI_QA_REFERENCE_MISSING: { severity: 'warning', category: 'qa' },
  CLI_QA_SKIPPED: { severity: 'warning', category: 'qa' },
  CLI_FILE_EXISTS: { severity: 'error', category: 'project' },
  CLI_IO_ERROR: { severity: 'error', category: 'project' },
  CLI_UNEXPECTED_ERROR: { severity: 'error', category: 'internal' },
} as const satisfies Record<string, DiagnosticDefinition>;

/** Stable diagnostic codes produced by the CLI itself. */
export type CliDiagnosticCode = keyof typeof DIAGNOSTIC_DEFINITIONS;

/** Options accepted when creating a CLI diagnostic. */
export interface CliDiagnosticOptions {
  readonly severity?: CliDiagnosticSeverity;
  readonly category?: CliDiagnosticCategory;
  readonly path?: string;
  readonly hint?: string;
  readonly file?: string;
  readonly line?: number;
  readonly column?: number;
}

/** Creates a CLI diagnostic from the code catalog. */
export function diagnostic(
  code: CliDiagnosticCode,
  message: string,
  options: CliDiagnosticOptions = {},
): CliDiagnostic {
  const definition: DiagnosticDefinition = DIAGNOSTIC_DEFINITIONS[code];
  return {
    code,
    severity: options.severity ?? definition.severity,
    category: options.category ?? definition.category,
    message,
    ...(options.path !== undefined ? { path: options.path } : {}),
    ...(options.hint !== undefined ? { hint: options.hint } : {}),
    ...(options.file !== undefined ? { file: options.file } : {}),
    ...(options.line !== undefined ? { line: options.line } : {}),
    ...(options.column !== undefined ? { column: options.column } : {}),
  };
}

/** Converts one scene validation issue into a CLI diagnostic. */
export function sceneIssueDiagnostic(file: string, issue: SceneValidationIssue): CliDiagnostic {
  return {
    code: issue.code,
    severity: issue.severity,
    category: 'scene',
    message: issue.message,
    path: issue.path,
    ...(issue.hint !== undefined ? { hint: issue.hint } : {}),
    file,
  };
}

/** Counts diagnostics by severity. */
export function summarizeDiagnostics(diagnostics: readonly CliDiagnostic[]): {
  readonly errors: number;
  readonly warnings: number;
  readonly info: number;
  readonly total: number;
} {
  let errors = 0;
  let warnings = 0;
  let info = 0;
  for (const entry of diagnostics) {
    if (entry.severity === 'error') errors += 1;
    else if (entry.severity === 'warning') warnings += 1;
    else info += 1;
  }
  return { errors, warnings, info, total: diagnostics.length };
}

/** True when any diagnostic has error severity. */
export function hasDiagnosticErrors(diagnostics: readonly CliDiagnostic[]): boolean {
  return diagnostics.some((entry) => entry.severity === 'error');
}

function diagnosticLocation(entry: CliDiagnostic): string {
  const parts: string[] = [];
  if (entry.file !== undefined) {
    let filePart = entry.file;
    if (entry.line !== undefined) {
      filePart += `:${String(entry.line)}`;
      if (entry.column !== undefined) filePart += `:${String(entry.column)}`;
    }
    parts.push(filePart);
  }
  if (entry.path !== undefined) {
    parts.push(entry.file !== undefined ? `(${entry.path})` : entry.path);
  }
  return parts.join(' ');
}

/** Formats diagnostics as human-readable lines without a trailing newline. */
export function formatDiagnostics(diagnostics: readonly CliDiagnostic[]): string {
  return diagnostics
    .map((entry) => {
      const location = diagnosticLocation(entry);
      const head = `${entry.severity.toUpperCase()} [${entry.code}]${location.length > 0 ? ` ${location}` : ''}: ${entry.message}`;
      return entry.hint !== undefined ? `${head}\n  hint: ${entry.hint}` : head;
    })
    .join('\n');
}

/** Error thrown for invalid command-line usage. It maps to exit code 2. */
export class CliUsageError extends Error {
  readonly code: CliDiagnosticCode;
  readonly hint?: string;
  readonly path?: string;

  constructor(code: CliDiagnosticCode, message: string, hint?: string, path?: string) {
    super(message);
    this.name = 'CliUsageError';
    this.code = code;
    this.hint = hint;
    this.path = path;
  }

  toDiagnostic(): CliDiagnostic {
    return diagnostic(this.code, this.message, {
      ...(this.hint !== undefined ? { hint: this.hint } : {}),
      ...(this.path !== undefined ? { path: this.path } : {}),
    });
  }
}
