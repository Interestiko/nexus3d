import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import {
  BROWSER_VIEWPORT,
  launchChromium,
  loadChromium,
  missingThreeFile,
  resolveThreeRoot,
  startHarnessServer,
} from './browser-host.js';
import type { Browser, BrowserContext, HarnessServer } from './browser-host.js';
import type { CommandContext, CommandOutcome } from './commands.js';
import { CliUsageError, diagnostic } from './diagnostics.js';
import type { CliDiagnostic } from './diagnostics.js';
import { QA_COMPARE_THRESHOLDS } from './qa-compare.js';
import { buildQaReport, formatQaReportHuman } from './qa-report.js';
import type { QaReportBackend, QaReportData, QaReportTest } from './qa-report.js';
import { loadOwnEngine, loadPackageFile, resolveProjectEngine } from './project.js';
import {
  QA_BACKENDS,
  QA_SUITE_NAMES,
  QA_SUITES,
  QA_TEST_DEFINITIONS,
  QA_VISUAL_CASES,
  QA_VISUAL_HEIGHT,
  QA_VISUAL_WIDTH,
} from './qa-types.js';
import type {
  QaBackend,
  QaHarnessResult,
  QaHarnessRunOptions,
  QaSuiteName,
  QaSuiteSelection,
  QaVisualCapture,
  QaWarning,
} from './qa-types.js';

/** Options for `nexus3d qa`. */
export interface QaCommandOptions {
  /** Suite name or `all`. */
  readonly suite: QaSuiteSelection;
  /** Requested backend. */
  readonly backend: QaBackend;
  /** Reference directory relative to the project root, or null for the engine default. */
  readonly references: string | null;
  /** Write new reference images instead of comparing. */
  readonly updateReferences: boolean;
  /** Report file path relative to the project root. */
  readonly report: string;
  /** List suites and tests and exit. */
  readonly list: boolean;
}

const DEFAULT_REPORT = 'qa-report.json';
const QA_HARNESS_FILE = 'qa-harness.js';
const REFERENCES_URL_PREFIX = '/references/';

function flagString(flags: Readonly<Record<string, string | boolean>>, name: string): string | null {
  const value = flags[name];
  return typeof value === 'string' ? value : null;
}

/** Validates `nexus3d qa` flags. Throws `CliUsageError` for invalid values. */
export function parseQaOptions(flags: Readonly<Record<string, string | boolean>>): QaCommandOptions {
  const suite = flagString(flags, 'suite') ?? 'all';
  const validSuites: readonly string[] = ['all', ...QA_SUITE_NAMES];
  if (!validSuites.includes(suite)) {
    throw new CliUsageError(
      'CLI_INVALID_ARGUMENT',
      `Unknown QA suite "${suite}".`,
      `Use one of: ${validSuites.join(', ')}.`,
    );
  }
  const backendRaw = flagString(flags, 'backend') ?? 'auto';
  if (!(QA_BACKENDS as readonly string[]).includes(backendRaw)) {
    throw new CliUsageError(
      'CLI_INVALID_ARGUMENT',
      `Unknown QA backend "${backendRaw}".`,
      `Use one of: ${QA_BACKENDS.join(', ')}.`,
    );
  }
  const report = flagString(flags, 'report') ?? DEFAULT_REPORT;
  if (report.trim().length === 0) {
    throw new CliUsageError('CLI_INVALID_ARGUMENT', 'Option "--report" must not be empty.', 'Pass --report <file>.');
  }
  return {
    suite: suite as QaSuiteSelection,
    backend: backendRaw as QaBackend,
    references: flagString(flags, 'references'),
    updateReferences: flags['update-references'] === true,
    report,
    list: flags.list === true,
  };
}

function displayPath(projectRoot: string, target: string): string {
  const rel = relative(projectRoot, target);
  if (rel.length === 0) return '.';
  return rel.split(sep).join('/');
}

function listOutcome(): CommandOutcome {
  const data = {
    suites: QA_SUITES.map((suite) => ({
      ...suite,
      tests: QA_TEST_DEFINITIONS.filter((test) => test.suite === suite.name).map((test) => ({
        id: test.id,
        name: test.name,
      })),
    })),
    visualCases: QA_VISUAL_CASES.map((visualCase) => ({ ...visualCase })),
    defaults: {
      suite: 'all',
      backend: 'auto',
      updateReferences: false,
      report: DEFAULT_REPORT,
    },
    limits: {
      backends: [...QA_BACKENDS],
      suites: ['all', ...QA_SUITE_NAMES],
      visual: {
        width: QA_VISUAL_WIDTH,
        height: QA_VISUAL_HEIGHT,
        thresholds: QA_COMPARE_THRESHOLDS,
      },
    },
  };
  const lines: string[] = ['Nexus3D QA suites:'];
  for (const suite of QA_SUITES) {
    const count = QA_TEST_DEFINITIONS.filter((test) => test.suite === suite.name).length;
    lines.push(`  ${suite.name}: ${suite.title} - ${String(count)} tests - ${suite.description}`);
  }
  lines.push(`Visual cases (${String(QA_VISUAL_WIDTH)}x${String(QA_VISUAL_HEIGHT)}):`);
  for (const visualCase of QA_VISUAL_CASES) {
    lines.push(`  ${visualCase.caseName}: ${visualCase.file} - ${visualCase.description}`);
  }
  lines.push(
    `Defaults: suite=all, backend=auto, references=engine qa/references, updateReferences=false, report=${DEFAULT_REPORT}`,
  );
  return { data, diagnostics: [], human: `${lines.join('\n')}\n` };
}

async function writeReportFile(file: string, report: QaReportData): Promise<CliDiagnostic | null> {
  try {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    return null;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return diagnostic('CLI_IO_ERROR', `Could not write the QA report to ${file}: ${message}`, {
      hint: 'Pass a writable path with --report <file>.',
    });
  }
}

interface ReferenceWriteResult {
  readonly files: readonly string[];
  readonly diagnostics: readonly CliDiagnostic[];
}

async function writeReferenceUpdates(
  referencesRoot: string,
  captures: readonly QaVisualCapture[],
): Promise<ReferenceWriteResult> {
  const files: string[] = [];
  const diagnostics: CliDiagnostic[] = [];
  const capturedCases = new Map<string, Set<string>>();
  for (const capture of captures) {
    const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/u.exec(capture.dataUrl);
    if (match?.[1] === undefined) {
      diagnostics.push(
        diagnostic('CLI_IO_ERROR', `Captured reference image for "${capture.caseName}" is not a PNG data URL.`, {
          hint: 'Run the visual suite again and report the issue if it repeats.',
        }),
      );
      continue;
    }
    const target = resolve(referencesRoot, capture.backend, capture.file);
    try {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, Buffer.from(match[1], 'base64'));
      files.push(`${capture.backend}/${capture.file}`);
      const cases = capturedCases.get(capture.backend) ?? new Set<string>();
      cases.add(capture.caseName);
      capturedCases.set(capture.backend, cases);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      diagnostics.push(
        diagnostic('CLI_IO_ERROR', `Could not write reference image ${capture.backend}/${capture.file}: ${message}`, {
          hint: 'Pass a writable directory with --references <dir>.',
        }),
      );
    }
  }
  for (const backend of [...capturedCases.keys()].sort()) {
    const caseNames = capturedCases.get(backend) ?? new Set<string>();
    const manifest = {
      schemaVersion: '1.0',
      backend,
      viewport: { width: QA_VISUAL_WIDTH, height: QA_VISUAL_HEIGHT },
      imageFormat: 'png',
      thresholds: QA_COMPARE_THRESHOLDS,
      cases: QA_VISUAL_CASES.filter((visualCase) => caseNames.has(visualCase.caseName)).map((visualCase) => ({
        caseName: visualCase.caseName,
        file: visualCase.file,
        width: QA_VISUAL_WIDTH,
        height: QA_VISUAL_HEIGHT,
        description: visualCase.description,
      })),
    };
    const target = resolve(referencesRoot, backend, 'manifest.json');
    try {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
      files.push(`${backend}/manifest.json`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      diagnostics.push(
        diagnostic('CLI_IO_ERROR', `Could not write reference manifest ${backend}/manifest.json: ${message}`, {
          hint: 'Pass a writable directory with --references <dir>.',
        }),
      );
    }
  }
  return { files, diagnostics };
}

function dedupeWarnings(warnings: readonly QaWarning[]): QaWarning[] {
  const seen = new Set<string>();
  const result: QaWarning[] = [];
  for (const warning of warnings) {
    const key = `${warning.code}\u0000${warning.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ code: warning.code, message: warning.message });
  }
  return result;
}

/** Runs `nexus3d qa`. */
export async function runQa(ctx: CommandContext, options: QaCommandOptions): Promise<CommandOutcome> {
  if (options.list) return listOutcome();
  const startedMs = Date.now();
  const generatedAt = new Date(startedMs).toISOString();
  const suites: QaSuiteName[] = options.suite === 'all' ? [...QA_SUITE_NAMES] : [options.suite];
  const reportFile = resolve(ctx.projectRoot, options.report);
  const reportDisplay = displayPath(ctx.projectRoot, reportFile);

  const packageLoaded = loadPackageFile(ctx.projectRoot);
  const resolution = resolveProjectEngine(ctx.projectRoot, packageLoaded.packageJson);
  const usingOwnEngine = resolution.engine === null;
  const engine = resolution.engine ?? loadOwnEngine(ctx.ownRoot);
  const engineDiagnostics = usingOwnEngine ? engine.diagnostics : resolution.diagnostics;
  const referencesRoot =
    options.references !== null
      ? resolve(ctx.projectRoot, options.references)
      : resolve(engine.root, 'qa', 'references');
  const referencesDirectory = displayPath(ctx.projectRoot, referencesRoot);

  interface FinalizeInput {
    readonly backend: QaReportBackend;
    readonly browser: { readonly name: string; readonly version: string } | null;
    readonly browserEnvironment: QaHarnessResult['environment'] | null;
    readonly tests: readonly QaReportTest[];
    readonly browserWarnings: readonly QaWarning[];
    readonly updatedFiles: readonly string[];
    readonly qaDiagnostics: readonly CliDiagnostic[];
  }

  const finalize = async (input: FinalizeInput): Promise<CommandOutcome> => {
    const reportDiagnostics = [...engineDiagnostics, ...input.qaDiagnostics];
    const report = buildQaReport({
      toolVersion: ctx.ownVersion,
      generatedAt,
      durationMs: Date.now() - startedMs,
      requestedBackend: options.backend,
      requestedSuites: suites,
      backend: input.backend,
      browser: input.browser,
      browserEnvironment: input.browserEnvironment,
      referencesDirectory,
      updatedReferenceFiles: input.updatedFiles,
      reportFile: reportDisplay,
      tests: input.tests,
      browserWarnings: input.browserWarnings,
      diagnostics: reportDiagnostics,
    });
    const writeError = await writeReportFile(reportFile, report);
    const diagnostics = writeError === null ? reportDiagnostics : [...reportDiagnostics, writeError];
    const finalReport: QaReportData = writeError === null ? report : { ...report, diagnostics };
    return {
      data: finalReport,
      diagnostics,
      human: `${formatQaReportHuman(finalReport)}\n`,
    };
  };

  const emptyBackend = (): QaReportBackend => ({
    requested: options.backend,
    selected: null,
    fallbackReason: null,
    webgpuAvailable: null,
    webgl2Available: null,
    capabilities: null,
  });
  const browserWarnings = (pageWarnings: readonly QaWarning[]): readonly QaWarning[] => dedupeWarnings(pageWarnings);

  const unavailable = async (
    message: string,
    hint: string,
    extra: readonly CliDiagnostic[] = [],
  ): Promise<CommandOutcome> => {
    const entry = diagnostic('CLI_QA_UNAVAILABLE', message, { hint });
    return finalize({
      backend: emptyBackend(),
      browser: null,
      browserEnvironment: null,
      tests: [],
      browserWarnings: [],
      updatedFiles: [],
      qaDiagnostics: [...extra, entry],
    });
  };
  const failure = async (
    message: string,
    hint: string,
    browserVersion: string | null,
    context: {
      readonly selected?: 'webgpu' | 'webgl2' | null;
      readonly tests?: readonly QaReportTest[];
      readonly browserEnvironment?: QaHarnessResult['environment'] | null;
      readonly pageWarnings?: readonly QaWarning[];
      readonly updatedFiles?: readonly string[];
      readonly extraDiagnostics?: readonly CliDiagnostic[];
      readonly backendInfo?: Partial<QaReportBackend>;
    } = {},
  ): Promise<CommandOutcome> => {
    const entry = diagnostic('CLI_QA_FAILED', message, { hint });
    const backendInfo: QaReportBackend = {
      ...emptyBackend(),
      ...(context.selected !== undefined && context.selected !== null ? { selected: context.selected } : {}),
      ...(context.backendInfo ?? {}),
    };
    return finalize({
      backend: backendInfo,
      browser: browserVersion !== null ? { name: 'Chromium', version: browserVersion } : null,
      browserEnvironment: context.browserEnvironment ?? null,
      tests: context.tests ?? [],
      browserWarnings: browserWarnings(context.pageWarnings ?? []),
      updatedFiles: context.updatedFiles ?? [],
      qaDiagnostics: [...(context.extraDiagnostics ?? []), entry],
    });
  };

  const indexFile = resolve(engine.root, 'dist', 'index.js');
  const harnessFile = resolve(engine.root, 'dist', QA_HARNESS_FILE);
  if (!existsSync(indexFile) || !existsSync(harnessFile)) {
    return unavailable(
      `The Nexus3D QA harness build is missing in ${engine.displayRoot}.`,
      'Run "npm run build:lib" in the Nexus3D engine checkout, or reinstall the nexus3d package.',
    );
  }
  const threeRoot = resolveThreeRoot(ctx, engine);
  if (threeRoot === null) {
    return unavailable(
      'Cannot find the three package needed by the QA harness.',
      'Install the three peer dependency with "npm install three".',
    );
  }
  const missingThree = missingThreeFile(threeRoot);
  if (missingThree !== null) {
    return unavailable(
      `The installed three package is missing ${missingThree}.`,
      'Install a compatible three version (>=0.187.0 <0.188.0).',
    );
  }
  const chromium = await loadChromium();
  if (chromium === null) {
    return unavailable(
      'Playwright is not installed, so the QA suite cannot launch a browser.',
      'Install @playwright/test or playwright in the project, run "npx playwright install chromium", or install Google Chrome.',
    );
  }
  let server: HarnessServer;
  try {
    server = await startHarnessServer({
      engineRoot: engine.root,
      threeRoot,
      harnessFile: QA_HARNESS_FILE,
      title: 'Nexus3D QA harness',
      body: '',
      referencesRoot,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return unavailable(
      `The local QA server could not start: ${message}`,
      'Check local loopback networking and try again.',
    );
  }

  let browser: Browser | null = null;
  try {
    try {
      browser = await launchChromium(chromium);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return unavailable(
        `Could not launch Chrome or Playwright Chromium: ${message}`,
        'Install Google Chrome or run "npx playwright install chromium". Check that WebGL2 or WebGPU is available.',
      );
    }
    let context: BrowserContext | null = null;
    try {
      context = await browser.newContext({ viewport: { ...BROWSER_VIEWPORT }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const pageWarnings: QaWarning[] = [];
      page.on('pageerror', (error) => {
        pageWarnings.push({ code: 'browser-page-error', message: error.message });
      });
      page.on('console', (message) => {
        if (message.type() === 'error') pageWarnings.push({ code: 'browser-console-error', message: message.text() });
      });
      await page.goto(server.url, { waitUntil: 'load' });
      try {
        await page.waitForFunction(
          () => (window as { __nexusQa?: unknown }).__nexusQa !== undefined,
          null,
          { timeout: 30000 },
        );
      } catch {
        const detail = pageWarnings.length > 0 ? ` ${pageWarnings.map((warning) => warning.message).join(' | ')}` : '';
        return await failure(
          `The QA harness did not load.${detail}`,
          'Check the engine build and browser console output, then run the command again.',
          browser.version(),
          { selected: null, pageWarnings },
        );
      }
      const runOptions: QaHarnessRunOptions = {
        suites,
        backend: options.backend,
        updateReferences: options.updateReferences,
        referencesBaseUrl: REFERENCES_URL_PREFIX,
      };
      let result: QaHarnessResult;
      try {
        result = await page.evaluate(async (run: QaHarnessRunOptions) => {
          const api = (
            window as {
              __nexusQa?: { run(options: QaHarnessRunOptions): Promise<QaHarnessResult> };
            }
          ).__nexusQa;
          if (api === undefined) throw new Error('QA harness is not available.');
          return await api.run(run);
        }, runOptions);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return await failure(
          `QA run failed: ${message}`,
          'Check the requested backend and browser GPU support, or run with --backend webgl2.',
          browser.version(),
          { selected: null, pageWarnings },
        );
      }

      let updatedFiles: readonly string[] = [];
      const ioDiagnostics: CliDiagnostic[] = [];
      if (options.updateReferences && result.captures.length > 0) {
        const written = await writeReferenceUpdates(referencesRoot, result.captures);
        updatedFiles = written.files;
        ioDiagnostics.push(...written.diagnostics);
      }

      const tests: QaReportTest[] = result.tests.map((test) => {
        const base: QaReportTest = { ...test, backend: result.backend };
        if (!options.updateReferences || test.visual === undefined || !test.visual.updated) return base;
        const referenceKey = `${test.visual.backend}/${test.visual.file}`;
        if (updatedFiles.includes(referenceKey)) return base;
        return {
          ...base,
          status: 'failed',
          message: `Reference image for "${test.visual.caseName}" on ${test.visual.backend} could not be written.`,
          hint: 'Pass a writable directory with --references <dir>, then run the command again.',
          visual: { ...test.visual, updated: false, reference: null },
        };
      });
      const qaDiagnostics: CliDiagnostic[] = [...ioDiagnostics];
      for (const test of tests) {
        if (test.status !== 'skipped') continue;
        const missingReference = test.warnings.filter((warning) => warning.code === 'reference-missing');
        if (missingReference.length > 0) {
          for (const warning of missingReference) {
            qaDiagnostics.push(
              diagnostic('CLI_QA_REFERENCE_MISSING', warning.message, {
                hint:
                  test.hint ??
                  `Run "nexus3d qa --suite visual --backend ${result.backend} --update-references" to create it.`,
              }),
            );
          }
        } else {
          qaDiagnostics.push(
            diagnostic(
              'CLI_QA_SKIPPED',
              `QA test "${test.id}" was skipped${test.message !== undefined ? `: ${test.message}` : '.'}`,
              {
                ...(test.hint !== undefined ? { hint: test.hint } : {}),
              },
            ),
          );
        }
      }
      const failedTests = tests.filter((test) => test.status === 'failed');
      if (failedTests.length > 0) {
        const failedIds = failedTests.map((test) => test.id).join(', ');
        const mismatch = options.backend === 'webgpu' && result.backend !== 'webgpu';
        const hint = mismatch
          ? `WebGPU was requested but the engine selected ${result.backend}. Run with --backend webgl2 or use a WebGPU-capable browser.`
          : 'Read the QA report for test messages and hints, or run with --json for the full structured result.';
        qaDiagnostics.push(
          diagnostic(
            'CLI_QA_FAILED',
            `Nexus3D QA failed: ${String(failedTests.length)} of ${String(tests.length)} tests failed (${failedIds}).`,
            { hint },
          ),
        );
      }
      return await finalize({
        backend: {
          requested: options.backend,
          selected: result.backend,
          fallbackReason: result.fallbackReason,
          webgpuAvailable: result.webgpuAvailable,
          webgl2Available: result.webgl2Available,
          capabilities: result.capabilities,
        },
        browser: { name: 'Chromium', version: browser.version() },
        browserEnvironment: result.environment,
        tests,
        browserWarnings: browserWarnings([...result.warnings, ...pageWarnings]),
        updatedFiles,
        qaDiagnostics,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return await failure(
        `QA browser session failed: ${message}`,
        'Check that the browser can open local pages and create a WebGL2 or WebGPU canvas.',
        browser.version(),
        { selected: null },
      );
    } finally {
      if (context !== null) await context.close().catch(() => undefined);
    }
  } finally {
    if (browser !== null) await browser.close().catch(() => undefined);
    await server.close();
  }
}

