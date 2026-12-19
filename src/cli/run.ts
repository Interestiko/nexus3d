import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { COMMAND_OPTION_SPECS, commandLabelFromTokens, parseCommandOptions, splitGlobalOptions } from './args.js';
import { parseBenchmarkOptions, runBenchmark } from './benchmark.js';
import type { BenchmarkCommandOptions } from './benchmark.js';
import { parseQaOptions, runQa } from './qa.js';
import type { QaCommandOptions } from './qa.js';
import {
  runBuild,
  runDoctor,
  runGenerateScene,
  runInspectApi,
  runInspectProject,
  runInspectScene,
  runValidateProject,
  runValidateScene,
} from './commands.js';
import type { CommandContext, CommandOutcome, GenerateSceneOptions, InspectApiOptions } from './commands.js';
import { CliUsageError, diagnostic, formatDiagnostics, hasDiagnosticErrors, summarizeDiagnostics } from './diagnostics.js';
import type { CliDiagnostic } from './diagnostics.js';
import { commandHelp, generalHelp } from './help.js';
import { mcpServerContextFromCommand, parseMcpOptions, runMcpList, serveMcp } from './mcp.js';
import type { McpCommandOptions } from './mcp.js';
import { findOwnPackageRoot, readOwnPackage } from './project.js';

/** Injectable input/output used by `runCli` and tests. */
export interface CliIo {
  readonly cwd?: string;
  readonly stdout?: (text: string) => void;
  readonly stderr?: (text: string) => void;
  readonly stdinText?: string | (() => string);
  readonly env?: NodeJS.ProcessEnv;
  /** Input stream for `nexus3d mcp` serve mode. Default: `process.stdin`. */
  readonly mcpInput?: NodeJS.ReadableStream;
  /** Output stream for `nexus3d mcp` serve mode. Default: `process.stdout`. */
  readonly mcpOutput?: NodeJS.WritableStream;
}

/** Structured JSON envelope printed by `--json`. */
export interface CliEnvelope {
  readonly schemaVersion: '1.0';
  readonly tool: 'nexus3d';
  readonly toolVersion: string;
  readonly command: string;
  readonly ok: boolean;
  readonly exitCode: number;
  readonly projectRoot: string | null;
  readonly summary: {
    readonly errors: number;
    readonly warnings: number;
    readonly info: number;
    readonly total: number;
  };
  readonly diagnostics: readonly CliDiagnostic[];
  readonly data: unknown;
}

type Invocation =
  | { readonly kind: 'version' }
  | { readonly kind: 'doctor' }
  | { readonly kind: 'inspectProject' }
  | { readonly kind: 'inspectApi'; readonly options: InspectApiOptions }
  | { readonly kind: 'inspectScene'; readonly file: string }
  | { readonly kind: 'validateProject' }
  | { readonly kind: 'validateScene'; readonly file: string }
  | { readonly kind: 'build'; readonly dryRun: boolean }
  | { readonly kind: 'benchmark'; readonly options: BenchmarkCommandOptions }
  | { readonly kind: 'qa'; readonly options: QaCommandOptions }
  | { readonly kind: 'mcp'; readonly options: McpCommandOptions }
  | { readonly kind: 'generateScene'; readonly options: GenerateSceneOptions };

interface ResolvedInvocation {
  readonly command: string;
  readonly invocation: Invocation;
}

function requireNoPositionals(
  parsed: { readonly positionals: readonly string[] },
  commandLabel: string,
): void {
  const extra = parsed.positionals[0];
  if (extra !== undefined) {
    throw new CliUsageError(
      'CLI_INVALID_ARGUMENT',
      `Unexpected argument "${extra}" for "${commandLabel}".`,
      `Run "nexus3d help ${commandLabel}" for usage.`,
    );
  }
}

function requireSinglePositional(
  parsed: { readonly positionals: readonly string[] },
  commandLabel: string,
  what: string,
): string {
  const first = parsed.positionals[0];
  if (first === undefined) {
    throw new CliUsageError(
      'CLI_MISSING_ARGUMENT',
      `Missing ${what} for "${commandLabel}".`,
      `Run "nexus3d help ${commandLabel}" for usage.`,
    );
  }
  const extra = parsed.positionals[1];
  if (extra !== undefined) {
    throw new CliUsageError(
      'CLI_INVALID_ARGUMENT',
      `Unexpected argument "${extra}" for "${commandLabel}".`,
      `Run "nexus3d help ${commandLabel}" for usage.`,
    );
  }
  return first;
}

function resolveInvocation(tokens: readonly string[]): ResolvedInvocation {
  const first = tokens[0];
  if (first === undefined) {
    throw new CliUsageError('CLI_MISSING_ARGUMENT', 'Missing command.', 'Run "nexus3d help" to list commands.');
  }
  switch (first) {
    case 'version': {
      const parsed = parseCommandOptions(tokens.slice(1), {}, 'version');
      requireNoPositionals(parsed, 'version');
      return { command: 'version', invocation: { kind: 'version' } };
    }
    case 'doctor': {
      const parsed = parseCommandOptions(tokens.slice(1), {}, 'doctor');
      requireNoPositionals(parsed, 'doctor');
      return { command: 'doctor', invocation: { kind: 'doctor' } };
    }
    case 'inspect': {
      const target = tokens[1];
      if (target === undefined || target === 'project') {
        const rest = target === 'project' ? tokens.slice(2) : tokens.slice(1);
        const parsed = parseCommandOptions(rest, {}, 'inspect project');
        requireNoPositionals(parsed, 'inspect project');
        return { command: 'inspect project', invocation: { kind: 'inspectProject' } };
      }
      if (target === 'api') {
        const parsed = parseCommandOptions(tokens.slice(2), COMMAND_OPTION_SPECS['inspect api'], 'inspect api');
        requireNoPositionals(parsed, 'inspect api');
        const options: InspectApiOptions = {
          entry: typeof parsed.flags.entry === 'string' ? parsed.flags.entry : null,
          kind: typeof parsed.flags.kind === 'string' ? parsed.flags.kind : null,
          search: typeof parsed.flags.search === 'string' ? parsed.flags.search : null,
          detailed: parsed.flags.detailed === true,
        };
        return { command: 'inspect api', invocation: { kind: 'inspectApi', options } };
      }
      if (target === 'scene') {
        const parsed = parseCommandOptions(tokens.slice(2), {}, 'inspect scene');
        const file = requireSinglePositional(parsed, 'inspect scene', 'scene file');
        return { command: 'inspect scene', invocation: { kind: 'inspectScene', file } };
      }
      if (target.startsWith('-')) {
        const parsed = parseCommandOptions(tokens.slice(1), {}, 'inspect project');
        requireNoPositionals(parsed, 'inspect project');
        return { command: 'inspect project', invocation: { kind: 'inspectProject' } };
      }
      throw new CliUsageError(
        'CLI_UNKNOWN_COMMAND',
        `Unknown inspect target "${target}".`,
        'Use "inspect", "inspect project", "inspect api", or "inspect scene <file>".',
      );
    }
    case 'validate': {
      const target = tokens[1];
      if (target === undefined || target === 'project') {
        const rest = target === 'project' ? tokens.slice(2) : tokens.slice(1);
        const parsed = parseCommandOptions(rest, {}, 'validate project');
        requireNoPositionals(parsed, 'validate project');
        return { command: 'validate project', invocation: { kind: 'validateProject' } };
      }
      if (target === 'scene') {
        const parsed = parseCommandOptions(tokens.slice(2), {}, 'validate scene');
        const file = requireSinglePositional(parsed, 'validate scene', 'scene file');
        return { command: 'validate scene', invocation: { kind: 'validateScene', file } };
      }
      if (target.startsWith('-')) {
        const parsed = parseCommandOptions(tokens.slice(1), {}, 'validate project');
        requireNoPositionals(parsed, 'validate project');
        return { command: 'validate project', invocation: { kind: 'validateProject' } };
      }
      throw new CliUsageError(
        'CLI_UNKNOWN_COMMAND',
        `Unknown validate target "${target}".`,
        'Use "validate", "validate project", or "validate scene <file>".',
      );
    }
    case 'build': {
      const parsed = parseCommandOptions(tokens.slice(1), COMMAND_OPTION_SPECS.build, 'build');
      requireNoPositionals(parsed, 'build');
      return { command: 'build', invocation: { kind: 'build', dryRun: parsed.flags['dry-run'] === true } };
    }
    case 'benchmark': {
      const parsed = parseCommandOptions(tokens.slice(1), COMMAND_OPTION_SPECS.benchmark, 'benchmark');
      requireNoPositionals(parsed, 'benchmark');
      return { command: 'benchmark', invocation: { kind: 'benchmark', options: parseBenchmarkOptions(parsed.flags) } };
    }
    case 'qa': {
      const parsed = parseCommandOptions(tokens.slice(1), COMMAND_OPTION_SPECS.qa, 'qa');
      requireNoPositionals(parsed, 'qa');
      return { command: 'qa', invocation: { kind: 'qa', options: parseQaOptions(parsed.flags) } };
    }
    case 'mcp': {
      const parsed = parseCommandOptions(tokens.slice(1), COMMAND_OPTION_SPECS.mcp, 'mcp');
      requireNoPositionals(parsed, 'mcp');
      return { command: 'mcp', invocation: { kind: 'mcp', options: parseMcpOptions(parsed.flags) } };
    }
    case 'generate': {
      const target = tokens[1];
      if (target === undefined) {
        throw new CliUsageError(
          'CLI_MISSING_ARGUMENT',
          'Missing generate target.',
          'Usage: nexus3d generate scene <file> [options].',
        );
      }
      if (target !== 'scene') {
        throw new CliUsageError(
          'CLI_UNKNOWN_COMMAND',
          `Unknown generate target "${target}".`,
          'Use "generate scene <file>".',
        );
      }
      const parsed = parseCommandOptions(tokens.slice(2), COMMAND_OPTION_SPECS['generate scene'], 'generate scene');
      const file = requireSinglePositional(parsed, 'generate scene', 'scene file');
      const options: GenerateSceneOptions = {
        file,
        template: typeof parsed.flags.template === 'string' ? parsed.flags.template : 'minimal',
        name: typeof parsed.flags.name === 'string' ? parsed.flags.name : null,
        force: parsed.flags.force === true,
        stdout: parsed.flags.stdout === true,
      };
      return { command: 'generate scene', invocation: { kind: 'generateScene', options } };
    }
    default:
      throw new CliUsageError(
        'CLI_UNKNOWN_COMMAND',
        `Unknown command "${first}".`,
        'Run "nexus3d help" to list commands.',
      );
  }
}

/**
 * Runs the Nexus3D CLI with the given arguments and returns the process exit code.
 * Writes human output or a JSON envelope through the injectable I/O functions.
 */
export async function runCli(argv: readonly string[], io: CliIo = {}): Promise<number> {
  const cwd = io.cwd ?? process.cwd();
  const writeOut = io.stdout ?? ((text: string) => { process.stdout.write(text); });
  const writeErr = io.stderr ?? ((text: string) => { process.stderr.write(text); });
  const env = io.env ?? process.env;
  const ownRoot = findOwnPackageRoot();
  const own = readOwnPackage(ownRoot);
  const readStdin = (): string => {
    if (typeof io.stdinText === 'string') return io.stdinText;
    if (typeof io.stdinText === 'function') return io.stdinText();
    return readFileSync(0, 'utf8');
  };

  const emit = (
    command: string,
    outcome: CommandOutcome,
    projectRoot: string | null,
    json: boolean,
    usageError = false,
  ): number => {
    const diagnostics = [...outcome.diagnostics];
    const summary = summarizeDiagnostics(diagnostics);
    const exitCode = usageError ? 2 : outcome.exitCode ?? (hasDiagnosticErrors(diagnostics) ? 1 : 0);
    const ok = exitCode === 0 && summary.errors === 0;
    if (json) {
      const envelope: CliEnvelope = {
        schemaVersion: '1.0',
        tool: 'nexus3d',
        toolVersion: own.version,
        command,
        ok,
        exitCode,
        projectRoot,
        summary,
        diagnostics,
        data: outcome.data ?? null,
      };
      writeOut(`${JSON.stringify(envelope, null, 2)}\n`);
    } else if (outcome.rawStdout !== undefined) {
      writeOut(outcome.rawStdout);
    } else {
      const text = outcome.human.length > 0 && !outcome.human.endsWith('\n') ? `${outcome.human}\n` : outcome.human;
      if (usageError) writeErr(text);
      else writeOut(text);
    }
    return exitCode;
  };

  const split = splitGlobalOptions(argv);
  const global = split.global;
  if (split.error !== null) {
    const entry = split.error.toDiagnostic();
    return emit(
      commandLabelFromTokens(split.tokens),
      { data: null, diagnostics: [entry], human: `${formatDiagnostics([entry])}\n` },
      null,
      global.json,
      true,
    );
  }
  const tokens = split.tokens;

  if (global.version) {
    return emit(
      'version',
      { data: { name: 'nexus3d', version: own.version }, diagnostics: [], human: `nexus3d ${own.version}\n` },
      null,
      global.json,
    );
  }
  if (global.help) {
    const help = commandHelp(tokens);
    if (help === null) {
      const topic = tokens.filter((token) => !token.startsWith('-')).join(' ');
      const entry = diagnostic('CLI_UNKNOWN_COMMAND', `Unknown help topic "${topic}".`, {
        hint: 'Run "nexus3d help" to list commands.',
      });
      return emit(
        commandLabelFromTokens(tokens),
        { data: null, diagnostics: [entry], human: `${formatDiagnostics([entry])}\n` },
        null,
        global.json,
        true,
      );
    }
    return emit(
      help.topic.length > 0 ? `help ${help.topic}` : 'help',
      { data: { topic: help.topic, text: help.text }, diagnostics: [], human: help.text },
      null,
      global.json,
    );
  }
  if (tokens.length === 0) {
    return emit(
      'help',
      { data: { topic: '', text: generalHelp() }, diagnostics: [], human: generalHelp() },
      null,
      global.json,
    );
  }
  if (tokens[0] === 'help') {
    const topicTokens = tokens.slice(1);
    const help = commandHelp(topicTokens);
    if (help === null) {
      const topic = topicTokens.filter((token) => !token.startsWith('-')).join(' ');
      const entry = diagnostic('CLI_UNKNOWN_COMMAND', `Unknown help topic "${topic}".`, {
        hint: 'Run "nexus3d help" to list commands.',
      });
      return emit(
        'help',
        { data: null, diagnostics: [entry], human: `${formatDiagnostics([entry])}\n` },
        null,
        global.json,
        true,
      );
    }
    return emit(
      help.topic.length > 0 ? `help ${help.topic}` : 'help',
      { data: { topic: help.topic, text: help.text }, diagnostics: [], human: help.text },
      null,
      global.json,
    );
  }

  let resolved: ResolvedInvocation;
  try {
    resolved = resolveInvocation(tokens);
  } catch (error) {
    if (error instanceof CliUsageError) {
      const entry = error.toDiagnostic();
      return emit(
        commandLabelFromTokens(tokens),
        { data: null, diagnostics: [entry], human: `${formatDiagnostics([entry])}\n` },
        null,
        global.json,
        true,
      );
    }
    throw error;
  }
  const { command, invocation } = resolved;
  if (invocation.kind === 'version') {
    return emit(
      'version',
      { data: { name: 'nexus3d', version: own.version }, diagnostics: [], human: `nexus3d ${own.version}\n` },
      null,
      global.json,
    );
  }

  const projectCandidate = global.project !== null ? resolve(cwd, global.project) : cwd;
  let projectOk = false;
  try {
    projectOk = existsSync(projectCandidate) && statSync(projectCandidate).isDirectory();
  } catch {
    projectOk = false;
  }
  if (!projectOk) {
    const entry = diagnostic(
      'CLI_PROJECT_NOT_FOUND',
      `Project directory "${projectCandidate}" does not exist or is not a directory.`,
      { hint: 'Pass an existing directory with --project <dir> or run the command inside a project.' },
    );
    return emit(
      command,
      { data: null, diagnostics: [entry], human: `${formatDiagnostics([entry])}\n` },
      projectCandidate,
      global.json,
    );
  }

  const ctx: CommandContext = {
    projectRoot: projectCandidate,
    ownRoot,
    ownVersion: own.version,
    json: global.json,
    readStdin,
    env,
  };
  try {
    let outcome: CommandOutcome;
    switch (invocation.kind) {
      case 'doctor':
        outcome = runDoctor(ctx);
        break;
      case 'inspectProject':
        outcome = runInspectProject(ctx);
        break;
      case 'inspectApi':
        outcome = runInspectApi(ctx, invocation.options);
        break;
      case 'inspectScene':
        outcome = await runInspectScene(ctx, invocation.file);
        break;
      case 'validateProject':
        outcome = await runValidateProject(ctx);
        break;
      case 'validateScene':
        outcome = await runValidateScene(ctx, invocation.file);
        break;
      case 'build':
        outcome = runBuild(ctx, invocation.dryRun);
        break;
      case 'benchmark':
        outcome = await runBenchmark(ctx, invocation.options);
        break;
      case 'qa':
        outcome = await runQa(ctx, invocation.options);
        break;
      case 'mcp': {
        if (invocation.options.list) {
          outcome = runMcpList(ctx);
          break;
        }
        try {
          await serveMcp(
            mcpServerContextFromCommand(ctx),
            io.mcpInput ?? process.stdin,
            io.mcpOutput ?? process.stdout,
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          writeErr(`nexus3d mcp: ${message}\n`);
          return 1;
        }
        return 0;
      }
      case 'generateScene':
        outcome = await runGenerateScene(ctx, invocation.options);
        break;
    }
    return emit(command, outcome, projectCandidate, global.json);
  } catch (error) {
    if (error instanceof CliUsageError) {
      const entry = error.toDiagnostic();
      return emit(
        command,
        { data: null, diagnostics: [entry], human: `${formatDiagnostics([entry])}\n` },
        projectCandidate,
        global.json,
        true,
      );
    }
    const message = error instanceof Error ? error.message : String(error);
    const entry = diagnostic('CLI_UNEXPECTED_ERROR', `Unexpected CLI error: ${message}`, {
      hint: 'Re-run with --json and report the error with the Nexus3D version.',
    });
    return emit(
      command,
      { data: null, diagnostics: [entry], human: `${formatDiagnostics([entry])}\n` },
      projectCandidate,
      global.json,
    );
  }
}

