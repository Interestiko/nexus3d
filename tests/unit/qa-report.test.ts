import { describe, expect, it } from 'vitest';
import { QA_COMPARE_THRESHOLDS } from '../../src/cli/qa-compare.js';
import { buildQaReport, collectQaErrorCodes, formatQaReportHuman, summarizeQaTests } from '../../src/cli/qa-report.js';
import type { QaReportBuildInput, QaReportTest } from '../../src/cli/qa-report.js';
import type { QaVisualResult } from '../../src/cli/qa-types.js';
import { QA_VISUAL_HEIGHT, QA_VISUAL_WIDTH } from '../../src/cli/qa-types.js';
import type { CliDiagnostic } from '../../src/cli/diagnostics.js';

function visual(updated: boolean, metrics: boolean): QaVisualResult {
  return {
    caseName: 'lighting',
    file: 'lighting.png',
    backend: 'webgl2',
    width: QA_VISUAL_WIDTH,
    height: QA_VISUAL_HEIGHT,
    updateRequested: updated,
    reference: updated ? 'webgl2/lighting.png' : 'webgl2/lighting.png',
    referenceLoaded: !updated,
    updated,
    metrics: metrics
      ? { changedPixels: 0, totalPixels: 172800, changedRatio: 0, meanDifference: 0, maxChannelDifference: 0 }
      : null,
    thresholds: QA_COMPARE_THRESHOLDS,
  };
}

const TESTS: readonly QaReportTest[] = [
  {
    id: 'rendering/initializes-renderer',
    suite: 'rendering',
    name: 'Initializes renderer',
    status: 'passed',
    durationMs: 12.4,
    backend: 'webgl2',
    errorCodes: ['DISPOSED', 'TEXTURE_LOAD_FAILED'],
    warnings: [{ code: 'BACKEND_FALLBACK', message: 'WebGPU fell back to WebGL2.' }],
    details: { backend: 'webgl2' },
  },
  {
    id: 'visual/lighting',
    suite: 'visual',
    name: 'Lighting',
    status: 'failed',
    durationMs: 44,
    backend: 'webgl2',
    message: 'Visual regression for "lighting" on webgl2: changed pixel ratio 9.00% exceeds 3.00%.',
    hint: 'Run with --update-references if the change is expected.',
    errorCodes: ['MATERIAL_UNSUPPORTED'],
    warnings: [{ code: 'reference-missing', message: 'example warning' }],
    visual: visual(false, true),
  },
  {
    id: 'visual/shadows',
    suite: 'visual',
    name: 'Shadows',
    status: 'skipped',
    durationMs: 3,
    backend: 'webgl2',
    message: 'No reference image for "shadows" on webgl2.',
    errorCodes: [],
    warnings: [{ code: 'reference-missing', message: 'No reference image for "shadows" on webgl2: webgl2/shadows.png is missing.' }],
    visual: visual(false, false),
  },
];

const DIAGNOSTICS: readonly CliDiagnostic[] = [
  { code: 'CLI_QA_REFERENCE_MISSING', severity: 'warning', category: 'qa', message: 'Missing reference.' },
  { code: 'CLI_QA_FAILED', severity: 'error', category: 'qa', message: 'One test failed.' },
];

function input(overrides: Partial<QaReportBuildInput> = {}): QaReportBuildInput {
  return {
    toolVersion: '1.2.3',
    generatedAt: '2026-12-19T10:00:00.000Z',
    durationMs: 1500,
    requestedBackend: 'auto',
    requestedSuites: ['rendering', 'visual'],
    backend: {
      requested: 'auto',
      selected: 'webgl2',
      fallbackReason: 'WebGPU is not available.',
      webgpuAvailable: false,
      webgl2Available: true,
      capabilities: null,
    },
    browser: { name: 'Chromium', version: '158.0.0.0' },
    browserEnvironment: {
      userAgent: 'Test Browser',
      cores: 8,
      devicePixelRatio: 1,
      viewport: { width: 960, height: 600 },
    },
    referencesDirectory: 'qa/references',
    updatedReferenceFiles: ['webgl2/lighting.png', 'webgl2/manifest.json'],
    reportFile: 'qa-report.json',
    tests: TESTS,
    browserWarnings: [{ code: 'browser-console-error', message: 'Example console error.' }],
    diagnostics: DIAGNOSTICS,
    ...overrides,
  };
}

describe('QA automated report', () => {
  it('summarizes tests by status and suite', () => {
    const summary = summarizeQaTests(TESTS);
    expect(summary).toEqual({
      total: 3,
      passed: 1,
      failed: 1,
      skipped: 1,
      warnings: 3,
      suites: {
        rendering: { total: 1, passed: 1, failed: 0, skipped: 0 },
        visual: { total: 2, passed: 0, failed: 1, skipped: 1 },
      },
    });
    expect(summarizeQaTests([])).toEqual({ total: 0, passed: 0, failed: 0, skipped: 0, warnings: 0, suites: {} });
  });

  it('collects sorted unique error codes', () => {
    expect(collectQaErrorCodes(TESTS)).toEqual(['DISPOSED', 'MATERIAL_UNSUPPORTED', 'TEXTURE_LOAD_FAILED']);
    expect(collectQaErrorCodes([])).toEqual([]);
  });

  it('builds the structured report with backend, environment, warnings, and error codes', () => {
    const report = buildQaReport(input());
    expect(report.schemaVersion).toBe('1.0');
    expect(report.tool).toBe('nexus3d');
    expect(report.toolVersion).toBe('1.2.3');
    expect(report.generatedAt).toBe('2026-12-19T10:00:00.000Z');
    expect(report.durationMs).toBe(1500);
    expect(report.requestedBackend).toBe('auto');
    expect(report.requestedSuites).toEqual(['rendering', 'visual']);
    expect(report.backend).toEqual({
      requested: 'auto',
      selected: 'webgl2',
      fallbackReason: 'WebGPU is not available.',
      webgpuAvailable: false,
      webgl2Available: true,
      capabilities: null,
    });
    expect(report.browser).toEqual({ name: 'Chromium', version: '158.0.0.0' });
    expect(report.environment.node).toBe(process.version);
    expect(report.environment.platform).toBe(process.platform);
    expect(report.environment.arch).toBe(process.arch);
    expect(report.environment.browser).toEqual({
      userAgent: 'Test Browser',
      cores: 8,
      devicePixelRatio: 1,
      viewport: { width: 960, height: 600 },
    });
    expect(report.references).toEqual({
      directory: 'qa/references',
      updated: true,
      updatedFiles: ['webgl2/lighting.png', 'webgl2/manifest.json'],
      thresholds: QA_COMPARE_THRESHOLDS,
    });
    expect(report.reportFile).toBe('qa-report.json');
    expect(report.visual).toEqual({ width: QA_VISUAL_WIDTH, height: QA_VISUAL_HEIGHT });
    expect(report.tests).toBe(TESTS);
    expect(report.summary).toEqual({
      total: 3,
      passed: 1,
      failed: 1,
      skipped: 1,
      warnings: 4,
      suites: {
        rendering: { total: 1, passed: 1, failed: 0, skipped: 0 },
        visual: { total: 2, passed: 0, failed: 1, skipped: 1 },
      },
    });
    expect(report.warnings).toEqual([
      { code: 'BACKEND_FALLBACK', message: 'WebGPU fell back to WebGL2.', test: 'rendering/initializes-renderer' },
      { code: 'reference-missing', message: 'example warning', test: 'visual/lighting' },
      {
        code: 'reference-missing',
        message: 'No reference image for "shadows" on webgl2: webgl2/shadows.png is missing.',
        test: 'visual/shadows',
      },
      { code: 'browser-console-error', message: 'Example console error.', test: null },
    ]);
    expect(report.errorCodes).toEqual(['DISPOSED', 'MATERIAL_UNSUPPORTED', 'TEXTURE_LOAD_FAILED']);
    expect(report.diagnostics).toBe(DIAGNOSTICS);
  });

  it('marks references as not updated when no files were written', () => {
    const report = buildQaReport(input({ updatedReferenceFiles: [] }));
    expect(report.references.updated).toBe(false);
    expect(report.references.updatedFiles).toEqual([]);
  });

  it('formats a human-readable report for a completed run', () => {
    const human = formatQaReportHuman(buildQaReport(input()));
    expect(human).toContain('Nexus3D QA - nexus3d 1.2.3');
    expect(human).toContain(
      'Backend: webgl2 (requested auto); WebGPU available: no; WebGL2 available: yes; fallback: WebGPU is not available.',
    );
    expect(human).toContain('Browser: Chromium 158.0.0.0 (960x600, 8 logical cores)');
    expect(human).toContain(`Environment: Node.js ${process.version}`);
    expect(human).toContain('References: qa/references (updated 2 files)');
    expect(human).toContain('Suites: rendering, visual; visual frame 480x360');
    expect(human).toContain('[PASS] rendering/initializes-renderer: Initializes renderer (12 ms)');
    expect(human).toContain('[FAIL] visual/lighting: Lighting (44 ms) - Visual regression');
    expect(human).toContain('    hint: Run with --update-references if the change is expected.');
    expect(human).toContain('    visual: changed 0.00% of pixels, mean difference 0.000, max channel difference 0');
    expect(human).toContain('[SKIP] visual/shadows: Shadows (3 ms) - No reference image for "shadows" on webgl2.');
    expect(human).toContain(
      'Summary: 3 tests: 1 passed, 1 failed, 1 skipped; 4 warnings; error codes: DISPOSED, MATERIAL_UNSUPPORTED, TEXTURE_LOAD_FAILED',
    );
    expect(human).toContain('Suites covered: rendering 1/1 passed; visual 0/2 passed');
    expect(human).toContain('Report file: qa-report.json');
    expect(human).toContain('Warnings:');
    expect(human).toContain('  [BACKEND_FALLBACK] WebGPU fell back to WebGL2. (rendering/initializes-renderer)');
    expect(human).toContain('  [browser-console-error] Example console error.');
    expect(human).toContain('Diagnostics:');
    expect(human).toContain('ERROR [CLI_QA_FAILED]');
    expect(human).not.toContain('No tests ran.');
    expect(() => JSON.parse(human)).toThrow();
  });

  it('formats an unavailable run with zero tests', () => {
    const report = buildQaReport(
      input({
        backend: {
          requested: 'auto',
          selected: null,
          fallbackReason: null,
          webgpuAvailable: null,
          webgl2Available: null,
          capabilities: null,
        },
        browser: null,
        browserEnvironment: null,
        updatedReferenceFiles: [],
        tests: [],
        browserWarnings: [],
        diagnostics: [{ code: 'CLI_QA_UNAVAILABLE', severity: 'error', category: 'environment', message: 'Harness missing.' }],
      }),
    );
    expect(report.summary).toEqual({ total: 0, passed: 0, failed: 0, skipped: 0, warnings: 0, suites: {} });
    expect(report.warnings).toEqual([]);
    expect(report.errorCodes).toEqual([]);
    const human = formatQaReportHuman(report);
    expect(human).toContain('Backend: unavailable (requested auto); WebGPU available: unavailable; WebGL2 available: unavailable');
    expect(human).toContain('Browser: unavailable');
    expect(human).toContain('References: qa/references (not updated)');
    expect(human).toContain('Tests:\n  No tests ran.');
    expect(human).toContain('Summary: 0 tests: 0 passed, 0 failed, 0 skipped; 0 warnings; error codes: none');
    expect(human).toContain('ERROR [CLI_QA_UNAVAILABLE]: Harness missing.');
  });
});
