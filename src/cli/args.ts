import { CliUsageError } from './diagnostics.js';

/** Specification of one command option. */
export interface CommandOptionSpec {
  readonly takesValue: boolean;
}

/** Option specifications shared by the global splitter and command parser. */
export const COMMAND_OPTION_SPECS = {
  'inspect api': {
    entry: { takesValue: true },
    kind: { takesValue: true },
    search: { takesValue: true },
    detailed: { takesValue: false },
  },
  build: {
    'dry-run': { takesValue: false },
  },
  'generate scene': {
    name: { takesValue: true },
    template: { takesValue: true },
    force: { takesValue: false },
    stdout: { takesValue: false },
  },
  benchmark: {
    scenario: { takesValue: true },
    frames: { takesValue: true },
    warmup: { takesValue: true },
    backend: { takesValue: true },
    'gpu-timing': { takesValue: false },
    list: { takesValue: false },
  },
  qa: {
    suite: { takesValue: true },
    backend: { takesValue: true },
    references: { takesValue: true },
    'update-references': { takesValue: false },
    report: { takesValue: true },
    list: { takesValue: false },
  },
  mcp: {
    list: { takesValue: false },
  },
} as const satisfies Readonly<Record<string, Readonly<Record<string, CommandOptionSpec>>>>;

function valueOptionNames(spec: Readonly<Record<string, CommandOptionSpec>>): string[] {
  return Object.keys(spec)
    .filter((name) => spec[name]?.takesValue === true)
    .map((name) => `--${name}`);
}

const COMMAND_VALUE_OPTIONS = new Set([
  ...valueOptionNames(COMMAND_OPTION_SPECS['inspect api']),
  ...valueOptionNames(COMMAND_OPTION_SPECS.build),
  ...valueOptionNames(COMMAND_OPTION_SPECS['generate scene']),
  ...valueOptionNames(COMMAND_OPTION_SPECS.benchmark),
  ...valueOptionNames(COMMAND_OPTION_SPECS.qa),
]);

/** Global options accepted by every command. */
export interface GlobalOptions {
  readonly json: boolean;
  readonly project: string | null;
  readonly help: boolean;
  readonly version: boolean;
}

/** Result of extracting global options from an argument list. */
export interface SplitGlobalResult {
  readonly global: GlobalOptions;
  readonly tokens: readonly string[];
  readonly error: CliUsageError | null;
}

/**
 * Extracts global options (`--json`, `--project`, `--help`, `--version`) from
 * anywhere in the argument list while preserving command tokens and values.
 */
export function splitGlobalOptions(argv: readonly string[]): SplitGlobalResult {
  let json = false;
  let project: string | null = null;
  let help = false;
  let version = false;
  let error: CliUsageError | null = null;
  const tokens: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] ?? '';
    if (token === '--') {
      tokens.push(...argv.slice(index));
      break;
    }
    if (token === '--json') {
      json = true;
      continue;
    }
    if (token === '-h' || token === '--help') {
      help = true;
      continue;
    }
    if (token === '-v' || token === '--version') {
      version = true;
      continue;
    }
    if (token === '--project') {
      const value = argv[index + 1];
      if (value === undefined || value.length === 0 || (value.startsWith('-') && value !== '-')) {
        error ??= new CliUsageError('CLI_MISSING_OPTION_VALUE', 'Option "--project" requires a value.', 'Pass --project <dir>.');
      } else {
        project = value;
        index += 1;
      }
      continue;
    }
    if (token.startsWith('--project=')) {
      const value = token.slice('--project='.length);
      if (value.length === 0) {
        error ??= new CliUsageError('CLI_MISSING_OPTION_VALUE', 'Option "--project" requires a value.', 'Pass --project <dir>.');
      } else {
        project = value;
      }
      continue;
    }
    if (COMMAND_VALUE_OPTIONS.has(token)) {
      tokens.push(token);
      const value = argv[index + 1];
      if (value !== undefined) {
        tokens.push(value);
        index += 1;
      }
      continue;
    }
    tokens.push(token);
  }
  return { global: { json, project, help, version }, tokens, error };
}

/** Parsed command options and positional arguments. */
export interface ParsedCommandOptions {
  readonly flags: Readonly<Record<string, string | boolean>>;
  readonly positionals: readonly string[];
}

/**
 * Parses command options for one command. Throws `CliUsageError` for unknown
 * options, missing values, and values given to flags.
 */
export function parseCommandOptions(
  tokens: readonly string[],
  spec: Readonly<Record<string, CommandOptionSpec>>,
  commandLabel: string,
): ParsedCommandOptions {
  const flags: Record<string, string | boolean> = {};
  const positionals: string[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] ?? '';
    if (token === '--') {
      positionals.push(...tokens.slice(index + 1));
      break;
    }
    if (token.startsWith('--')) {
      const equals = token.indexOf('=');
      const name = equals === -1 ? token.slice(2) : token.slice(2, equals);
      const inlineValue = equals === -1 ? undefined : token.slice(equals + 1);
      const optionSpec = spec[name];
      if (optionSpec === undefined) {
        throw new CliUsageError(
          'CLI_UNKNOWN_OPTION',
          `Unknown option "--${name}" for "${commandLabel}".`,
          `Run "nexus3d help ${commandLabel}" for usage.`,
        );
      }
      if (optionSpec.takesValue) {
        if (inlineValue !== undefined) {
          if (inlineValue.length === 0) {
            throw new CliUsageError(
              'CLI_MISSING_OPTION_VALUE',
              `Option "--${name}" requires a value.`,
              `Run "nexus3d help ${commandLabel}" for usage.`,
            );
          }
          flags[name] = inlineValue;
        } else {
          const value = tokens[index + 1];
          if (value === undefined || (value.startsWith('-') && value !== '-')) {
            throw new CliUsageError(
              'CLI_MISSING_OPTION_VALUE',
              `Option "--${name}" requires a value.`,
              `Run "nexus3d help ${commandLabel}" for usage.`,
            );
          }
          flags[name] = value;
          index += 1;
        }
      } else {
        if (inlineValue !== undefined) {
          throw new CliUsageError(
            'CLI_INVALID_ARGUMENT',
            `Option "--${name}" does not take a value.`,
            `Run "nexus3d help ${commandLabel}" for usage.`,
          );
        }
        flags[name] = true;
      }
      continue;
    }
    if (token.startsWith('-') && token !== '-') {
      throw new CliUsageError(
        'CLI_UNKNOWN_OPTION',
        `Unknown option "${token}" for "${commandLabel}".`,
        `Run "nexus3d help ${commandLabel}" for usage.`,
      );
    }
    positionals.push(token);
  }
  return { flags, positionals };
}

/** Best-effort command label derived from raw tokens, used for usage errors. */
export function commandLabelFromTokens(tokens: readonly string[]): string {
  const first = tokens[0];
  if (first === undefined) return 'unknown';
  if (first === 'inspect' || first === 'validate') {
    const second = tokens[1];
    if (second === undefined || second.startsWith('-')) return `${first} project`;
    return `${first} ${second}`;
  }
  if (first === 'generate') {
    const second = tokens[1];
    if (second === undefined || second.startsWith('-')) return 'generate';
    return `generate ${second}`;
  }
  return first;
}
