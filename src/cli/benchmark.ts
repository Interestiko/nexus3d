import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, resolve, sep } from 'node:path';
import { BENCHMARK_BACKENDS, BENCHMARK_SCENARIOS } from './benchmark-types.js';
import type {
  BenchmarkBackend,
  BenchmarkData,
  BenchmarkHarnessResult,
  BenchmarkRunOptions,
  BenchmarkScenarioName,
  BenchmarkScenarioResult,
  BenchmarkSummary,
} from './benchmark-types.js';
import { CliUsageError, diagnostic, formatDiagnostics } from './diagnostics.js';
import type { CliDiagnostic } from './diagnostics.js';
import { loadOwnEngine, resolveProjectEngine, loadPackageFile } from './project.js';
import type { EngineInfo } from './project.js';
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

interface PlaywrightPage {
  goto(url: string, options?: { waitUntil?: 'load' | 'domcontentloaded' }): Promise<unknown>;
  waitForFunction(
    pageFunction: () => boolean,
    arg?: unknown,
    options?: { timeout?: number },
  ): Promise<unknown>;
  evaluate<T, A>(pageFunction: (arg: A) => T | Promise<T>, arg?: A): Promise<T>;
  on(event: 'pageerror', handler: (error: Error) => void): unknown;
  on(event: 'console', handler: (message: { type(): string; text(): string }) => void): unknown;
  close(): Promise<void>;
}

interface PlaywrightContext {
  newPage(): Promise<PlaywrightPage>;
  close(): Promise<void>;
}

interface PlaywrightBrowser {
  version(): string;
  newContext(options: { viewport: { width: number; height: number }; deviceScaleFactor: number }): Promise<PlaywrightContext>;
  close(): Promise<void>;
}

interface PlaywrightChromium {
  launch(options: { headless: boolean; channel?: string; args: string[] }): Promise<PlaywrightBrowser>;
}

interface BenchmarkServer {
  readonly url: string;
  close(): Promise<void>;
}

const DEFAULT_FRAMES = 60;
const DEFAULT_WARMUP = 10;
const MAX_FRAMES = 600;
const MAX_WARMUP = 120;
const VIEWPORT = { width: 960, height: 600 };
const THREE_RELATIVE_FILES = [
  'build/three.module.js',
  'build/three.core.js',
  'build/three.webgpu.js',
  'build/three.tsl.js',
];
const BROWSER_ARGS = [
  '--enable-unsafe-webgpu',
  '--enable-features=Vulkan',
  '--use-angle=d3d11',
  '--ignore-gpu-blocklist',
];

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
  const scenario = flagString(flags, 'scenario') ?? 'all';
  const scenarioNames = BENCHMARK_SCENARIOS.map((entry) => entry.name);
  if (scenario !== 'all' && !(scenarioNames as readonly string[]).includes(scenario)) {
    throw new CliUsageError(
      'CLI_INVALID_ARGUMENT',
      `Unknown benchmark scenario "${scenario}".`,
      `Use one of: all, ${scenarioNames.join(', ')}.`,
    );
  }
  const frames = parseIntegerOption(flagString(flags, 'frames'), 'frames', DEFAULT_FRAMES, 1, MAX_FRAMES);
  const warmup = parseIntegerOption(flagString(flags, 'warmup'), 'warmup', DEFAULT_WARMUP, 0, MAX_WARMUP);
  const backendRaw = flagString(flags, 'backend') ?? 'auto';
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
    defaults: {
      scenario: 'all',
      frames: DEFAULT_FRAMES,
      warmup: DEFAULT_WARMUP,
      backend: 'auto',
      gpuTiming: false,
    },
    limits: {
      frames: { min: 1, max: MAX_FRAMES },
      warmup: { min: 0, max: MAX_WARMUP },
      backends: [...BENCHMARK_BACKENDS],
    },
  };
  const lines = [
    'Nexus3D benchmark scenarios:',
    ...BENCHMARK_SCENARIOS.map((scenario) => `  ${scenario.name}: ${scenario.title} - ${scenario.description}`),
    `Defaults: scenario=all, frames=${String(DEFAULT_FRAMES)}, warmup=${String(DEFAULT_WARMUP)}, backend=auto, gpuTiming=false`,
  ];
  return { data, diagnostics: [], human: `${lines.join('\n')}\n` };
}

function safeJoin(root: string, relativePath: string): string | null {
  const target = resolve(root, relativePath);
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`;
  if (target !== root && !target.startsWith(prefix)) return null;
  return target;
}

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};

function importMapHtml(): string {
  const importMap = {
    imports: {
      nexus3d: '/engine/dist/index.js',
      three: '/three/build/three.module.js',
      'three/webgpu': '/three/build/three.webgpu.js',
      'three/tsl': '/three/build/three.tsl.js',
      'three/addons/': '/three/examples/jsm/',
    },
  };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Nexus3D benchmark harness</title>
<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0b1220}canvas{display:block;width:100vw;height:100vh}</style>
<script type="importmap">${JSON.stringify(importMap)}</script>
</head>
<body>
<canvas id="scene" width="${String(VIEWPORT.width)}" height="${String(VIEWPORT.height)}"></canvas>
<script type="module" src="/harness.js"></script>
</body>
</html>`;
}

async function sendFile(
  request: IncomingMessage,
  response: ServerResponse,
  filePath: string | null,
  cache: 'no-store' | 'default' = 'no-store',
): Promise<void> {
  if (filePath === null) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
    return;
  }
  try {
    const data = await readFile(filePath);
    const type = MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
    response.writeHead(200, {
      'Content-Type': type,
      'Content-Length': String(data.byteLength),
      'Cache-Control': cache,
    });
    if (request.method === 'HEAD') response.end();
    else response.end(data);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  }
}

async function startServer(engineRoot: string, threeRoot: string): Promise<BenchmarkServer> {
  const distRoot = resolve(engineRoot, 'dist');
  const harnessPath = resolve(distRoot, 'benchmark-harness.js');
  const html = importMapHtml();
  const server: Server = createServer((request, response) => {
    void (async () => {
      try {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          response.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
          response.end('Method not allowed');
          return;
        }
        let pathname: string;
        try {
          pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname);
        } catch {
          response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
          response.end('Bad request');
          return;
        }
        if (pathname === '/' || pathname === '/index.html') {
          const data = Buffer.from(html, 'utf8');
          response.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': String(data.byteLength),
            'Cache-Control': 'no-store',
          });
          if (request.method === 'HEAD') response.end();
          else response.end(data);
          return;
        }
        if (pathname === '/harness.js') {
          await sendFile(request, response, harnessPath);
          return;
        }
        if (pathname.startsWith('/engine/dist/')) {
          const relativePath = pathname.slice('/engine/dist/'.length);
          await sendFile(request, response, safeJoin(distRoot, relativePath));
          return;
        }
        if (pathname.startsWith('/three/')) {
          const relativePath = pathname.slice('/three/'.length);
          await sendFile(request, response, safeJoin(threeRoot, relativePath), 'default');
          return;
        }
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Not found');
      } catch {
        if (!response.headersSent) response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Internal error');
      }
    })();
  });
  await new Promise<void>((resolvePromise, rejectPromise) => {
    server.once('error', rejectPromise);
    server.listen(0, '127.0.0.1', () => resolvePromise());
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    throw new Error('Benchmark server did not get a TCP port.');
  }
  return {
    url: `http://127.0.0.1:${String(address.port)}/`,
    close: () =>
      new Promise<void>((resolvePromise) => {
        server.close(() => resolvePromise());
      }),
  };
}

function resolveThreeRoot(ctx: CommandContext, engine: EngineInfo): string | null {
  const candidates = [
    resolve(ctx.projectRoot, 'node_modules', 'three'),
    resolve(engine.root, 'node_modules', 'three'),
    resolve(ctx.ownRoot, 'node_modules', 'three'),
  ];
  for (const candidate of candidates) {
    if (existsSync(resolve(candidate, 'package.json'))) return candidate;
  }
  for (const anchor of [ctx.projectRoot, engine.root, ctx.ownRoot]) {
    try {
      const requireFromAnchor = createRequire(resolve(anchor, 'package.json'));
      const resolved = requireFromAnchor.resolve('three');
      const buildDir = dirname(resolved);
      const candidate = buildDir.endsWith(`${sep}build`) ? dirname(buildDir) : buildDir;
      if (existsSync(resolve(candidate, 'package.json'))) return candidate;
    } catch {
      // Try the next anchor.
    }
  }
  return null;
}

async function loadChromium(): Promise<PlaywrightChromium | null> {
  for (const moduleName of ['@playwright/test', 'playwright']) {
    try {
      const loaded = (await import(/* @vite-ignore */ moduleName)) as {
        chromium?: PlaywrightChromium;
        default?: { chromium?: PlaywrightChromium };
      };
      const chromium = loaded.chromium ?? loaded.default?.chromium;
      if (chromium !== undefined && typeof chromium.launch === 'function') return chromium;
    } catch {
      // Try the next module name.
    }
  }
  return null;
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
  const missingThree = THREE_RELATIVE_FILES.find((file) => !existsSync(resolve(threeRoot, file)));
  if (missingThree !== undefined) {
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

  let server: BenchmarkServer;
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

  let browser: PlaywrightBrowser | null = null;
  try {
    try {
      browser = await chromium.launch({ channel: 'chrome', headless: true, args: BROWSER_ARGS });
    } catch {
      try {
        browser = await chromium.launch({ headless: true, args: BROWSER_ARGS });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return unavailableOutcome(
          base,
          `Could not launch Chrome or Playwright Chromium: ${message}`,
          'Install Google Chrome or run "npx playwright install chromium". Check that WebGL2 or WebGPU is available.',
          engineDiagnostics,
        );
      }
    }

    let context: PlaywrightContext | null = null;
    try {
      context = await browser.newContext({
        viewport: { ...VIEWPORT },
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
