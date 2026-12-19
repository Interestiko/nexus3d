import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { BENCHMARK_BACKENDS, BENCHMARK_DEFAULTS, BENCHMARK_LIMITS, BENCHMARK_SCENARIOS } from './benchmark-types.js';
import type {
  BenchmarkBackend,
  BenchmarkData,
  BenchmarkHarnessResult,
  BenchmarkRunOptions,
  BenchmarkScenarioName,
  BenchmarkScenarioResult,
  BenchmarkSummary,
} from './benchmark-types.js';
import {
  BROWSER_VIEWPORT,
  launchChromium,
  loadChromium,
  missingThreeFile,
  resolveThreeRoot,
  startHarnessServer,
} from './browser-host.js';
import type { Browser, BrowserContext, HarnessServer } from './browser-host.js';
import { CliUsageError, diagnostic, formatDiagnostics } from './diagnostics.js';
import type { CliDiagnostic } from './diagnostics.js';
import { loadOwnEngine, resolveProjectEngine, loadPackageFile } from './project.js';
import type { CommandContext, CommandOutcome } from './commands.js';
import type { PerformanceMonitorSnapshot } from '../performance/types.js';

/** Options for `nexus3d benchmark`. */
export interface BenchmarkCommandOptions {
  /** Scenario name or `all`. */
  readonly scenario: string;
  /** Measured frames per scenario. */
  readonly frames: number;
  /** Warm-up frames per scenario. */
  readonly warmup: number;
  /** Requested backend. */
  readonly backend: BenchmarkBackend;
  /** Request GPU timestamp queries. */
  readonly gpuTiming: boolean;
  /** List scenarios and exit. */
  readonly list: boolean;
}


function flagString(flags: Readonly<Record<string, string | boolean>>, name: string): string | null {
  const value = flags[name];
  return typeof value === 'string' ? value : null;
}

function parseIntegerOption(
  raw: string | null,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  if (raw === null) return fallback;
  if (!/^\d+$/u.test(raw)) {
    throw new CliUsageError(
      'CLI_INVALID_ARGUMENT',
      `Option "--${name}" must be an integer from ${String(min)} to ${String(max)}.`,
      `Pass --${name} <integer>.`,
    );
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new CliUsageError(
      'CLI_INVALID_ARGUMENT',
      `Option "--${name}" must be an integer from ${String(min)} to ${String(max)}.`,
      `Pass --${name} <integer>.`,
    );
  }
  return value;
}

/** Validates `nexus3d benchmark` flags. Throws `CliUsageError` for invalid values. */
export function parseBenchmarkOptions(
  flags: Readonly<Record<string, string | boolean>>,
): BenchmarkCommandOptions {
  const scenario = flagString(flags, 'scenario') ?? BENCHMARK_DEFAULTS.scenario;
  const scenarioNames = BENCHMARK_SCENARIOS.map((entry) => entry.name);
  if (scenario !== 'all' && !(scenarioNames as readonly string[]).includes(scenario)) {
    throw new CliUsageError(
      'CLI_INVALID_ARGUMENT',
      `Unknown benchmark scenario "${scenario}".`,
      `Use one of: all, ${scenarioNames.join(', ')}.`,
    );
  }
  const frames = parseIntegerOption(
    flagString(flags, 'frames'),
    'frames',
    BENCHMARK_DEFAULTS.frames,
    BENCHMARK_LIMITS.frames.min,
    BENCHMARK_LIMITS.frames.max,
  );
  const warmup = parseIntegerOption(
    flagString(flags, 'warmup'),
    'warmup',
    BENCHMARK_DEFAULTS.warmup,
    BENCHMARK_LIMITS.warmup.min,
    BENCHMARK_LIMITS.warmup.max,
  );
  const backendRaw = flagString(flags, 'backend') ?? BENCHMARK_DEFAULTS.backend;
  if (!(BENCHMARK_BACKENDS as readonly string[]).includes(backendRaw)) {
    throw new CliUsageError(
      'CLI_INVALID_ARGUMENT',
      `Unknown benchmark backend "${backendRaw}".`,
      `Use one of: ${BENCHMARK_BACKENDS.join(', ')}.`,
    );
  }
  return {
    scenario,
    frames,
    warmup,
    backend: backendRaw as BenchmarkBackend,
    gpuTiming: flags['gpu-timing'] === true,
    list: flags.list === true,
  };
}

function emptySummary(): BenchmarkSummary {
  return { scenarios: 0, bottlenecks: 0, suggestions: 0, critical: 0, warnings: 0 };
}

function summarizeScenarios(scenarios: readonly BenchmarkScenarioResult[]): BenchmarkSummary {
  let scenarioCount = 0;
  let bottlenecks = 0;
  let suggestions = 0;
  let critical = 0;
  let warnings = 0;
  for (const scenario of scenarios) {
    scenarioCount += 1;
    bottlenecks += scenario.report.summary.bottlenecks;
    suggestions += scenario.report.summary.suggestions;
    critical += scenario.report.summary.critical;
    warnings += scenario.report.summary.warnings;
  }
  return { scenarios: scenarioCount, bottlenecks, suggestions, critical, warnings };
}

function listOutcome(): CommandOutcome {
  const data = {
    scenarios: BENCHMARK_SCENARIOS.map((scenario) => ({ ...scenario })),
    defaults: { ...BENCHMARK_DEFAULTS },
    limits: {
      frames: { ...BENCHMARK_LIMITS.frames },
      warmup: { ...BENCHMARK_LIMITS.warmup },
      backends: [...BENCHMARK_BACKENDS],
    },
  };
  const lines = [
    'Nexus3D benchmark scenarios:',
    ...BENCHMARK_SCENARIOS.map((scenario) => `  ${scenario.name}: ${scenario.title} - ${scenario.description}`),
    `Defaults: scenario=${BENCHMARK_DEFAULTS.scenario}, frames=${String(BENCHMARK_DEFAULTS.frames)}, warmup=${String(BENCHMARK_DEFAULTS.warmup)}, backend=${BENCHMARK_DEFAULTS.backend}, gpuTiming=false`,
  ];
  return { data, diagnostics: [], human: `${lines.join('\n')}\n` };
}

function startServer(engineRoot: string, threeRoot: string): Promise<HarnessServer> {
  return startHarnessServer({
    engineRoot,
    threeRoot,
    harnessFile: 'benchmark-harness.js',
    title: 'Nexus3D benchmark harness',
    body: `<canvas id="scene" width="${String(BROWSER_VIEWPORT.width)}" height="${String(BROWSER_VIEWPORT.height)}"></canvas>`,
  });
}

function errorOutcome(
  base: Record<string, unknown>,
  code: 'CLI_BENCHMARK_UNAVAILABLE' | 'CLI_BENCHMARK_FAILED',
  message: string,
  hint: string,
  extraDiagnostics: readonly CliDiagnostic[] = [],
): CommandOutcome {
  const entry = diagnostic(code, message, { hint });
  const diagnostics = [...extraDiagnostics, entry];
  return {
    data: {
      ...base,
      backend: null,
      browser: null,
      environment: null,
      scenarios: [],
      summary: emptySummary(),
    },
    diagnostics,
    human: `${formatDiagnostics(diagnostics)}\n`,
  };
}

function unavailableOutcome(
  base: Record<string, unknown>,
  message: string,
  hint: string,
  extraDiagnostics: readonly CliDiagnostic[] = [],
): CommandOutcome {
  return errorOutcome(base, 'CLI_BENCHMARK_UNAVAILABLE', message, hint, extraDiagnostics);
}

function failedOutcome(
  base: Record<string, unknown>,
  message: string,
  hint: string,
): CommandOutcome {
  return errorOutcome(base, 'CLI_BENCHMARK_FAILED', message, hint);
}

function formatBytes(bytes: number | null): string {
  if (bytes === null) return 'unavailable';
  const mib = bytes / (1024 * 1024);
  return `${mib.toFixed(2)} MiB`;
}

function formatMetricValue(value: number | null, unit: string, digits = 2): string {
  if (value === null) return 'unavailable';
  return `${value.toFixed(digits)} ${unit}`;
}

function gpuLine(metrics: PerformanceMonitorSnapshot): string {
  const gpuMs = metrics.frame.gpuMs;
  if (gpuMs.kind === 'unavailable') {
    return `GPU: unavailable (${metrics.gpuTiming.reason})`;
  }
  return `GPU: ${formatMetricValue(gpuMs.value, 'ms', 3)} (${gpuMs.kind})`;
}

function scenarioLines(result: BenchmarkScenarioResult): string[] {
  const report = result.report;
  const metrics = report.metrics;
  const lines: string[] = [
    `  [${result.name}] ${result.title} - ${result.description}`,
    `    Backend: ${report.backend}; quality: ${report.quality}; default frame target: ${report.thresholds.frameMs} ms`,
    `    Frame: average ${formatMetricValue(metrics.frame.averageMs.value, 'ms')} (${metrics.frame.averageMs.kind}), fps ${formatMetricValue(metrics.frame.fps.value, 'fps')} (${metrics.frame.fps.kind})`,
    `    Rendering: ${formatMetricValue(metrics.rendering.drawCalls.value, 'draw calls', 0)} (${metrics.rendering.drawCalls.kind}), ${formatMetricValue(metrics.rendering.triangles.value, 'triangles', 0)} (${metrics.rendering.triangles.kind})`,
    `    CPU: average ${formatMetricValue(metrics.frame.cpuAverageMs.value, 'ms')} (${metrics.frame.cpuAverageMs.kind}); ${gpuLine(metrics)}`,
    `    Memory: total ${formatBytes(metrics.memory.totalBytes.value)} (${metrics.memory.totalBytes.kind}); renderer ${formatBytes(metrics.memory.rendererBytes.value)} (${metrics.memory.rendererBytes.kind}); textures ${formatBytes(metrics.memory.textureBytes.value)} (${metrics.memory.textureBytes.kind}); geometry ${formatBytes(metrics.memory.geometryBytes.value)} (${metrics.memory.geometryBytes.kind})`,
  ];
  if (report.bottlenecks.length === 0) {
    lines.push('    Bottlenecks: none');
  } else {
    lines.push('    Bottlenecks:');
    for (const bottleneck of report.bottlenecks) {
      lines.push(`      - [${bottleneck.severity}] ${bottleneck.code}: ${bottleneck.summary}`);
    }
  }
  if (report.suggestions.length === 0) {
    lines.push('    Suggestions: none');
  } else {
    lines.push('    Suggestions:');
    for (const suggestion of report.suggestions) {
      lines.push(`      > [${suggestion.priority}] ${suggestion.code}: ${suggestion.title}`);
    }
  }
  return lines;
}

function humanReport(data: BenchmarkData): string {
  const lines: string[] = [
    'Nexus3D benchmark',
    `Backend: ${data.backend} (requested ${data.requestedBackend}); GPU timing: ${data.gpuTimingRequested ? 'requested' : 'off'}`,
    `Browser: ${data.browser.name} ${data.browser.version} (${String(data.environment.viewport.width)}x${String(data.environment.viewport.height)}, ${String(data.environment.cores)} logical cores)`,
    `Frames: ${String(data.frames)} measured, ${String(data.warmup)} warm-up`,
    'Scenarios:',
    ...data.scenarios.flatMap(scenarioLines),
    `Summary: ${String(data.summary.scenarios)} ${data.summary.scenarios === 1 ? 'scenario' : 'scenarios'}, ${String(data.summary.bottlenecks)} bottlenecks (${String(data.summary.critical)} critical, ${String(data.summary.warnings)} warnings), ${String(data.summary.suggestions)} suggestions`,
  ];
  return `${lines.join('\n')}\n`;
}

/** Runs `nexus3d benchmark`. */
export async function runBenchmark(
  ctx: CommandContext,
  options: BenchmarkCommandOptions,
): Promise<CommandOutcome> {
  if (options.list) return listOutcome();
  const scenarioNames: readonly BenchmarkScenarioName[] =
    options.scenario === 'all'
      ? BENCHMARK_SCENARIOS.map((scenario) => scenario.name)
      : [options.scenario as BenchmarkScenarioName];
  const runOptions: BenchmarkRunOptions = {
    scenarios: scenarioNames,
    frames: options.frames,
    warmup: options.warmup,
    backend: options.backend,
    gpuTiming: options.gpuTiming,
  };
  const base = {
    requestedBackend: options.backend,
    gpuTimingRequested: options.gpuTiming,
    frames: options.frames,
    warmup: options.warmup,
  };

  const packageLoaded = loadPackageFile(ctx.projectRoot);
  const resolution = resolveProjectEngine(ctx.projectRoot, packageLoaded.packageJson);
  const usingOwnEngine = resolution.engine === null;
  const engine = resolution.engine ?? loadOwnEngine(ctx.ownRoot);
  const engineDiagnostics = usingOwnEngine ? engine.diagnostics : resolution.diagnostics;
  const indexFile = resolve(engine.root, 'dist', 'index.js');
  const harnessFile = resolve(engine.root, 'dist', 'benchmark-harness.js');
  if (!existsSync(indexFile) || !existsSync(harnessFile)) {
    return unavailableOutcome(
      base,
      `The Nexus3D benchmark harness build is missing in ${engine.displayRoot}.`,
      'Run "npm run build:lib" in the Nexus3D engine checkout, or reinstall the nexus3d package.',
      engineDiagnostics,
    );
  }

  const threeRoot = resolveThreeRoot(ctx, engine);
  if (threeRoot === null) {
    return unavailableOutcome(
      base,
      'Cannot find the three package needed by the benchmark harness.',
      'Install the three peer dependency with "npm install three".',
      engineDiagnostics,
    );
  }
  const missingThree = missingThreeFile(threeRoot);
  if (missingThree !== null) {
    return unavailableOutcome(
      base,
      `The installed three package is missing ${missingThree}.`,
      'Install a compatible three version (>=0.187.0 <0.188.0).',
      engineDiagnostics,
    );
  }

  const chromium = await loadChromium();
  if (chromium === null) {
    return unavailableOutcome(
      base,
      'Playwright is not installed, so the benchmark cannot launch a browser.',
      'Install @playwright/test or playwright in the project, run "npx playwright install chromium", or install Google Chrome.',
      engineDiagnostics,
    );
  }

  let server: HarnessServer;
  try {
    server = await startServer(engine.root, threeRoot);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return unavailableOutcome(
      base,
      `The local benchmark server could not start: ${message}`,
      'Check local loopback networking and try again.',
      engineDiagnostics,
    );
  }

  let browser: Browser | null = null;
  try {
    try {
      browser = await launchChromium(chromium);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return unavailableOutcome(
        base,
        `Could not launch Chrome or Playwright Chromium: ${message}`,
        'Install Google Chrome or run "npx playwright install chromium". Check that WebGL2 or WebGPU is available.',
        engineDiagnostics,
      );
    }

    let context: BrowserContext | null = null;
    try {
      context = await browser.newContext({
        viewport: { ...BROWSER_VIEWPORT },
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      const pageErrors: string[] = [];
      page.on('pageerror', (error) => {
        pageErrors.push(error.message);
      });
      page.on('console', (message) => {
        if (message.type() === 'error') pageErrors.push(message.text());
      });
      await page.goto(server.url, { waitUntil: 'load' });
      try {
        await page.waitForFunction(
          () => (window as { __nexusBenchmark?: unknown }).__nexusBenchmark !== undefined,
          null,
          { timeout: 30000 },
        );
      } catch {
        const detail = pageErrors.length > 0 ? ` ${pageErrors.join(' | ')}` : '';
        return failedOutcome(
          base,
          `The benchmark harness did not load.${detail}`,
          'Check the engine build and browser console output, then run the command again.',
        );
      }
      let result: BenchmarkHarnessResult;
      try {
        result = await page.evaluate(
          async (run: BenchmarkRunOptions) => {
            const api = (window as {
              __nexusBenchmark?: { run(options: BenchmarkRunOptions): Promise<BenchmarkHarnessResult> };
            }).__nexusBenchmark;
            if (api === undefined) throw new Error('Benchmark harness is not available.');
            return await api.run(run);
          },
          runOptions,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return failedOutcome(
          base,
          `Benchmark run failed: ${message}`,
          'Check the requested backend and browser GPU support, or run with --backend webgl2.',
        );
      }
      const data: BenchmarkData = {
        backend: result.backend,
        requestedBackend: result.requestedBackend,
        gpuTimingRequested: result.gpuTimingRequested,
        browser: { name: 'Chromium', version: browser.version() },
        environment: result.environment,
        frames: options.frames,
        warmup: options.warmup,
        scenarios: result.scenarios,
        summary: summarizeScenarios(result.scenarios),
      };
      return { data, diagnostics: [], human: humanReport(data) };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return failedOutcome(
        base,
        `Benchmark browser session failed: ${message}`,
        'Check that the browser can open local pages and create a WebGL2 or WebGPU canvas.',
      );
    } finally {
      if (context !== null) await context.close().catch(() => undefined);
    }
  } finally {
    if (browser !== null) await browser.close().catch(() => undefined);
    await server.close();
  }
}
