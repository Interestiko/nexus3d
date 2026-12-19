import type { CliDiagnostic } from './diagnostics.js';
import type {
  QaBackend,
  QaBackendCapabilities,
  QaCompareThresholds,
  QaHarnessEnvironment,
  QaHarnessTestResult,
  QaSelectedBackend,
  QaSuiteName,
  QaWarning,
} from './qa-types.js';
import { QA_SUITE_NAMES, QA_VISUAL_HEIGHT, QA_VISUAL_WIDTH } from './qa-types.js';
import { formatDiagnostics } from './diagnostics.js';
import { QA_COMPARE_THRESHOLDS } from './qa-compare.js';

/** One test result stored in the automated QA report. */
export interface QaReportTest extends QaHarnessTestResult {
  /** Backend selected for the run. */
  readonly backend: QaSelectedBackend;
}

/** Counts for one QA suite. */
export interface QaSuiteSummary {
  /** Total tests in the suite. */
  readonly total: number;
  /** Passed tests. */
  readonly passed: number;
  /** Failed tests. */
  readonly failed: number;
  /** Skipped tests. */
  readonly skipped: number;
}

/** Summary counts of one QA report. */
export interface QaReportSummary {
  /** Total tests in the report. */
  readonly total: number;
  /** Passed tests. */
  readonly passed: number;
  /** Failed tests. */
  readonly failed: number;
  /** Skipped tests. */
  readonly skipped: number;
  /** Warnings collected from tests and the browser. */
  readonly warnings: number;
  /** Counts for each suite that ran, in suite order. */
  readonly suites: Readonly<Partial<Record<QaSuiteName, QaSuiteSummary>>>;
}

/** One aggregated warning stored in the QA report. */
export interface QaReportWarning extends QaWarning {
  /** Test id that produced the warning, or null for browser-level warnings. */
  readonly test: string | null;
}

/** Backend information stored in the QA report. */
export interface QaReportBackend {
  /** Backend requested with `--backend`. */
  readonly requested: QaBackend;
  /** Backend selected by the engine, or null when no browser run started. */
  readonly selected: QaSelectedBackend | null;
  /** WebGPU fallback reason for the selected backend, or null. */
  readonly fallbackReason: string | null;
  /** True when the WebGPU API exists in the browser, or null when no browser run started. */
  readonly webgpuAvailable: boolean | null;
  /** True when a WebGL2 context could be created, or null when no browser run started. */
  readonly webgl2Available: boolean | null;
  /** Capability snapshot of the selected backend, or null. */
  readonly capabilities: QaBackendCapabilities | null;
}

/** Reference directory information stored in the QA report. */
export interface QaReportReferences {
  /** Reference directory path, relative to the project root when possible. */
  readonly directory: string;
  /** True when any reference files were written by this run. */
  readonly updated: boolean;
  /** Paths written by this run, relative to the references directory with forward slashes. */
  readonly updatedFiles: readonly string[];
  /** Visual comparison thresholds for the current run. */
  readonly thresholds: QaCompareThresholds;
}

/** Environment information stored in the QA report. */
export interface QaReportEnvironment {
  /** Node.js version from `process.version`. */
  readonly node: string;
  /** Node.js platform from `process.platform`. */
  readonly platform: string;
  /** Node.js architecture from `process.arch`. */
  readonly arch: string;
  /** Browser environment recorded by the harness, or null when no browser run started. */
  readonly browser: QaHarnessEnvironment | null;
}

/** Structured automated QA report written to disk and returned as CLI `data`. */
export interface QaReportData {
  /** Report schema version. */
  readonly schemaVersion: '1.0';
  /** Tool name. */
  readonly tool: 'nexus3d';
  /** Running Nexus3D package version. */
  readonly toolVersion: string;
  /** ISO 8601 timestamp when the run started. */
  readonly generatedAt: string;
  /** Run duration in milliseconds. */
  readonly durationMs: number;
  /** Backend requested with `--backend`. */
  readonly requestedBackend: QaBackend;
  /** Suites requested for the run. */
  readonly requestedSuites: readonly QaSuiteName[];
  /** Backend selection and capability information. */
  readonly backend: QaReportBackend;
  /** Browser product and version, or null when no browser run started. */
  readonly browser: { readonly name: string; readonly version: string } | null;
  /** Node.js and browser environment. */
  readonly environment: QaReportEnvironment;
  /** Reference directory and update information. */
  readonly references: QaReportReferences;
  /** Report file path, relative to the project root with forward slashes. */
  readonly reportFile: string;
  /** Test results in execution order. */
  readonly tests: readonly QaReportTest[];
  /** Summary counts. */
  readonly summary: QaReportSummary;
  /** Aggregated warnings from tests and the browser. */
  readonly warnings: readonly QaReportWarning[];
  /** Sorted unique engine error and diagnostic codes observed by tests. */
  readonly errorCodes: readonly string[];
  /** CLI diagnostics produced by the run. */
  readonly diagnostics: readonly CliDiagnostic[];
  /** Visual frame size in pixels. */
  readonly visual: { readonly width: number; readonly height: number };
}

/** Input fields used to build one QA report. */
export interface QaReportBuildInput {
  /** Running Nexus3D package version. */
  readonly toolVersion: string;
  /** ISO 8601 timestamp when the run started. */
  readonly generatedAt: string;
  /** Run duration in milliseconds. */
  readonly durationMs: number;
  /** Backend requested with `--backend`. */
  readonly requestedBackend: QaBackend;
  /** Suites requested for the run. */
  readonly requestedSuites: readonly QaSuiteName[];
  /** Backend selection and capability information. */
  readonly backend: QaReportBackend;
  /** Browser product and version, or null. */
  readonly browser: { readonly name: string; readonly version: string } | null;
  /** Browser environment recorded by the harness, or null. */
  readonly browserEnvironment: QaHarnessEnvironment | null;
  /** Reference directory path relative to the project root. */
  readonly referencesDirectory: string;
  /** Paths written by this run, relative to the references directory. */
  readonly updatedReferenceFiles: readonly string[];
  /** Report file path relative to the project root. */
  readonly reportFile: string;
  /** Test results in execution order. */
  readonly tests: readonly QaReportTest[];
  /** Browser-level warnings. */
  readonly browserWarnings?: readonly QaWarning[];
  /** CLI diagnostics produced by the run. */
  readonly diagnostics: readonly CliDiagnostic[];
}

/** Counts tests by status and suite and counts test warnings. */
export function summarizeQaTests(tests: readonly QaHarnessTestResult[]): QaReportSummary {
  const suites: Partial<Record<QaSuiteName, { total: number; passed: number; failed: number; skipped: number }>> = {};
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  let warnings = 0;
  for (const suiteName of QA_SUITE_NAMES) {
    if (!tests.some((test) => test.suite === suiteName)) continue;
    suites[suiteName] = { total: 0, passed: 0, failed: 0, skipped: 0 };
  }
  for (const test of tests) {
    const suite = suites[test.suite] ?? { total: 0, passed: 0, failed: 0, skipped: 0 };
    suite.total += 1;
    if (test.status === 'passed') {
      suite.passed += 1;
      passed += 1;
    } else if (test.status === 'failed') {
      suite.failed += 1;
      failed += 1;
    } else {
      suite.skipped += 1;
      skipped += 1;
    }
    suites[test.suite] = suite;
    warnings += test.warnings.length;
  }
  return { total: tests.length, passed, failed, skipped, warnings, suites };
}

/** Aggregates test warnings and browser-level warnings in test order. */
export function collectQaReportWarnings(
  tests: readonly QaHarnessTestResult[],
  browserWarnings: readonly QaWarning[] = [],
): readonly QaReportWarning[] {
  const warnings: QaReportWarning[] = [];
  for (const test of tests) {
    for (const warning of test.warnings) {
      warnings.push({ code: warning.code, message: warning.message, test: test.id });
    }
  }
  for (const warning of browserWarnings) {
    warnings.push({ code: warning.code, message: warning.message, test: null });
  }
  return warnings;
}

/** Returns sorted unique error and diagnostic codes reported by tests. */
export function collectQaErrorCodes(tests: readonly QaHarnessTestResult[]): readonly string[] {
  const codes = new Set<string>();
  for (const test of tests) {
    for (const code of test.errorCodes) codes.add(code);
  }
  return [...codes].sort();
}

/** Builds a structured QA report from test results and run metadata. */
export function buildQaReport(input: QaReportBuildInput): QaReportData {
  const browserWarnings = input.browserWarnings ?? [];
  const summary = summarizeQaTests(input.tests);
  return {
    schemaVersion: '1.0',
    tool: 'nexus3d',
    toolVersion: input.toolVersion,
    generatedAt: input.generatedAt,
    durationMs: input.durationMs,
    requestedBackend: input.requestedBackend,
    requestedSuites: [...input.requestedSuites],
    backend: input.backend,
    browser: input.browser,
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      browser: input.browserEnvironment,
    },
    references: {
      directory: input.referencesDirectory,
      updated: input.updatedReferenceFiles.length > 0,
      updatedFiles: [...input.updatedReferenceFiles],
      thresholds: QA_COMPARE_THRESHOLDS,
    },
    reportFile: input.reportFile,
    tests: input.tests,
    summary: { ...summary, warnings: summary.warnings + browserWarnings.length },
    warnings: collectQaReportWarnings(input.tests, browserWarnings),
    errorCodes: collectQaErrorCodes(input.tests),
    diagnostics: input.diagnostics,
    visual: { width: QA_VISUAL_WIDTH, height: QA_VISUAL_HEIGHT },
  };
}

function formatYesNo(value: boolean | null): string {
  if (value === null) return 'unavailable';
  return value ? 'yes' : 'no';
}

/** Formats a QA report as human-readable text without a trailing newline. */
export function formatQaReportHuman(report: QaReportData): string {
  const lines: string[] = [`Nexus3D QA - nexus3d ${report.toolVersion}`];
  if (report.backend.selected === null) {
    lines.push(
      `Backend: unavailable (requested ${report.backend.requested}); WebGPU available: ${formatYesNo(report.backend.webgpuAvailable)}; WebGL2 available: ${formatYesNo(report.backend.webgl2Available)}`,
    );
  } else {
    const fallback =
      report.backend.fallbackReason !== null ? report.backend.fallbackReason : 'none';
    lines.push(
      `Backend: ${report.backend.selected} (requested ${report.backend.requested}); WebGPU available: ${formatYesNo(report.backend.webgpuAvailable)}; WebGL2 available: ${formatYesNo(report.backend.webgl2Available)}; fallback: ${fallback}`,
    );
  }
  const browser = report.environment.browser;
  if (report.browser === null || browser === null) {
    lines.push('Browser: unavailable');
  } else {
    lines.push(
      `Browser: ${report.browser.name} ${report.browser.version} (${String(browser.viewport.width)}x${String(browser.viewport.height)}, ${String(browser.cores)} logical cores)`,
    );
  }
  lines.push(`Environment: Node.js ${report.environment.node} (${report.environment.platform} ${report.environment.arch})`);
  lines.push(
    `References: ${report.references.directory} (${report.references.updated ? `updated ${String(report.references.updatedFiles.length)} files` : 'not updated'})`,
  );
  lines.push(
    `Suites: ${report.requestedSuites.join(', ')}; visual frame ${String(report.visual.width)}x${String(report.visual.height)}`,
  );
  lines.push('Tests:');
  if (report.tests.length === 0) {
    lines.push('  No tests ran.');
  } else {
    for (const test of report.tests) {
      const marker = test.status === 'passed' ? 'PASS' : test.status === 'failed' ? 'FAIL' : 'SKIP';
      const message = test.message !== undefined ? ` - ${test.message}` : '';
      lines.push(`  [${marker}] ${test.id}: ${test.name} (${String(Math.round(test.durationMs))} ms)${message}`);
      if (test.hint !== undefined) lines.push(`    hint: ${test.hint}`);
      if (test.visual?.metrics !== undefined && test.visual.metrics !== null) {
        const metrics = test.visual.metrics;
        lines.push(
          `    visual: changed ${(metrics.changedRatio * 100).toFixed(2)}% of pixels, mean difference ${metrics.meanDifference.toFixed(3)}, max channel difference ${String(metrics.maxChannelDifference)}`,
        );
      }
    }
  }
  const suiteParts = Object.entries(report.summary.suites).map(([name, counts]) => {
    const suite = counts as QaSuiteSummary;
    return `${name} ${String(suite.passed)}/${String(suite.total)} passed`;
  });
  lines.push(
    `Summary: ${String(report.summary.total)} tests: ${String(report.summary.passed)} passed, ${String(report.summary.failed)} failed, ${String(report.summary.skipped)} skipped; ${String(report.summary.warnings)} warnings; error codes: ${report.errorCodes.length > 0 ? report.errorCodes.join(', ') : 'none'}`,
  );
  if (suiteParts.length > 0) lines.push(`Suites covered: ${suiteParts.join('; ')}`);
  lines.push(`Report file: ${report.reportFile}`);
  if (report.warnings.length > 0) {
    lines.push('Warnings:');
    for (const warning of report.warnings) {
      lines.push(`  [${warning.code}] ${warning.message}${warning.test !== null ? ` (${warning.test})` : ''}`);
    }
  }
  if (report.diagnostics.length > 0) {
    lines.push('Diagnostics:', formatDiagnostics(report.diagnostics));
  }
  return lines.join('\n');
}
