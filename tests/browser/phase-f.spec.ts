import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { PNG } from 'pngjs';

const ROOT = process.cwd();
const CLI = resolve(ROOT, 'dist', 'cli.js');
const PACKAGE_VERSION = (JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')) as { version: string }).version;
const FRAME = { width: 480, height: 360 };
const THRESHOLDS = { pixelDifference: 12, maxChangedRatio: 0.03, maxMeanDifference: 3 };
const VISUAL_FILES = ['lighting.png', 'shadows.png', 'materials.png', 'colors.png', 'geometry.png', 'pipeline.png'];

interface Diagnostic {
  readonly code: string;
  readonly severity: string;
  readonly category: string;
  readonly message: string;
  readonly hint?: string;
}

interface Warning {
  readonly code: string;
  readonly message: string;
}

interface VisualMetrics {
  readonly changedPixels: number;
  readonly totalPixels: number;
  readonly changedRatio: number;
  readonly meanDifference: number;
  readonly maxChannelDifference: number;
}

interface TestVisual {
  readonly caseName: string;
  readonly file: string;
  readonly backend: string;
  readonly width: number;
  readonly height: number;
  readonly updateRequested: boolean;
  readonly reference: string | null;
  readonly referenceLoaded: boolean;
  readonly updated: boolean;
  readonly metrics: VisualMetrics | null;
  readonly thresholds: typeof THRESHOLDS;
}

interface QaTestResult {
  readonly id: string;
  readonly suite: string;
  readonly name: string;
  readonly status: string;
  readonly durationMs: number;
  readonly backend: string;
  readonly message?: string;
  readonly hint?: string;
  readonly errorCodes: readonly string[];
  readonly warnings: readonly Warning[];
  readonly visual?: TestVisual;
}

interface QaReportData {
  readonly schemaVersion: string;
  readonly tool: string;
  readonly toolVersion: string;
  readonly generatedAt: string;
  readonly durationMs: number;
  readonly requestedBackend: string;
  readonly requestedSuites: readonly string[];
  readonly backend: {
    readonly requested: string;
    readonly selected: string | null;
    readonly fallbackReason: string | null;
    readonly webgpuAvailable: boolean | null;
    readonly webgl2Available: boolean | null;
    readonly capabilities: {
      readonly deviceLimits: { readonly source: string; readonly limits: Record<string, number> };
      readonly backends: Record<string, unknown>;
      readonly effects: readonly unknown[];
    } | null;
  };
  readonly browser: { readonly name: string; readonly version: string } | null;
  readonly environment: {
    readonly node: string;
    readonly platform: string;
    readonly arch: string;
    readonly browser: {
      readonly userAgent: string;
      readonly cores: number;
      readonly devicePixelRatio: number;
      readonly viewport: { readonly width: number; readonly height: number };
    } | null;
  };
  readonly references: {
    readonly directory: string;
    readonly updated: boolean;
    readonly updatedFiles: readonly string[];
    readonly thresholds: typeof THRESHOLDS;
  };
  readonly reportFile: string;
  readonly tests: readonly QaTestResult[];
  readonly summary: {
    readonly total: number;
    readonly passed: number;
    readonly failed: number;
    readonly skipped: number;
    readonly warnings: number;
    readonly suites: Record<string, { readonly total: number; readonly passed: number; readonly failed: number; readonly skipped: number }>;
  };
  readonly warnings: readonly { readonly code: string; readonly message: string; readonly test: string | null }[];
  readonly errorCodes: readonly string[];
  readonly diagnostics: readonly Diagnostic[];
  readonly visual: { readonly width: number; readonly height: number };
}

interface Envelope {
  readonly schemaVersion: string;
  readonly tool: string;
  readonly toolVersion: string;
  readonly command: string;
  readonly ok: boolean;
  readonly exitCode: number;
  readonly projectRoot: string | null;
  readonly summary: { readonly errors: number; readonly warnings: number; readonly info: number; readonly total: number };
  readonly diagnostics: readonly Diagnostic[];
  readonly data: QaReportData;
}

function runQaRaw(args: readonly string[], timeout = 240_000): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [CLI, 'qa', ...args], { cwd: ROOT, encoding: 'utf8', timeout });
  if (result.error) throw result.error;
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function runQa(args: readonly string[], timeout = 240_000): { status: number | null; envelope: Envelope; stdout: string; stderr: string } {
  const raw = runQaRaw(args, timeout);
  let envelope: Envelope;
  try {
    envelope = JSON.parse(raw.stdout) as Envelope;
  } catch (error) {
    throw new Error(`nexus3d qa did not print valid JSON: ${String(error)}\nstdout: ${raw.stdout}\nstderr: ${raw.stderr}`);
  }
  return { ...raw, envelope };
}

function assertHumanPathsArePosix(data: QaReportData, reportFile: string, refsDirectory: string): void {
  expect(data.reportFile).not.toContain('\\');
  expect(data.reportFile.endsWith('/out/qa-report.json')).toBe(true);
  expect(data.references.directory).not.toContain('\\');
  expect(data.references.directory === refsDirectory || data.references.directory.endsWith('/refs')).toBe(true);
  expect(existsSync(reportFile)).toBe(true);
}

test('qa WebGL2 visual workflow updates references, detects regressions and missing frames, and writes structured reports', () => {
  test.setTimeout(420_000);
  const temp = mkdtempSync(join(tmpdir(), 'nexus3d-qa-webgl2-'));
  const refs = join(temp, 'refs');
  const reportFile = join(temp, 'out', 'qa-report.json');
  try {
    const updated = runQa([
      '--suite', 'visual', '--backend', 'webgl2', '--references', refs, '--update-references', '--report', reportFile, '--json',
    ]);
    expect(updated.status, updated.stderr).toBe(0);
    expect(updated.stderr).toBe('');
    expect(updated.envelope).toMatchObject({ schemaVersion: '1.0', tool: 'nexus3d', command: 'qa', ok: true, exitCode: 0 });
    expect(updated.envelope.toolVersion).toBe(PACKAGE_VERSION);
    expect(updated.envelope.diagnostics).toEqual([]);
    let data = updated.envelope.data;
    expect(data.schemaVersion).toBe('1.0');
    expect(data.tool).toBe('nexus3d');
    expect(data.toolVersion).toBe(PACKAGE_VERSION);
    expect(Number.isNaN(Date.parse(data.generatedAt))).toBe(false);
    expect(data.durationMs).toBeGreaterThan(0);
    expect(data.requestedBackend).toBe('webgl2');
    expect(data.requestedSuites).toEqual(['visual']);
    expect(data.visual).toEqual(FRAME);
    expect(data.backend).toMatchObject({
      requested: 'webgl2',
      selected: 'webgl2',
      fallbackReason: null,
      webgpuAvailable: true,
      webgl2Available: true,
    });
    expect(data.backend.capabilities?.deviceLimits.source).toBe('webgl2');
    expect(Object.keys(data.backend.capabilities?.deviceLimits.limits ?? {}).length).toBeGreaterThan(0);
    expect(data.backend.capabilities?.effects.length).toBeGreaterThan(0);
    expect(data.browser?.name).toBe('Chromium');
    expect(String(data.browser?.version).length).toBeGreaterThan(0);
    expect(data.environment.node).toBe(process.version);
    expect(data.environment.platform).toBe(process.platform);
    expect(data.environment.arch).toBe(process.arch);
    expect(data.environment.browser?.viewport).toEqual({ width: 960, height: 600 });
    expect(data.environment.browser?.devicePixelRatio).toBe(1);
    expect(data.environment.browser?.cores).toBeGreaterThan(0);
    expect(data.environment.browser?.userAgent.length).toBeGreaterThan(0);
    expect(data.references.directory).not.toContain('\\');
    expect(data.references.directory === refs || data.references.directory.endsWith('/refs')).toBe(true);
    expect(data.references.updated).toBe(true);
    expect(data.references.updatedFiles).toEqual([
      ...VISUAL_FILES.map((file) => `webgl2/${file}`),
      'webgl2/manifest.json',
    ]);
    expect(data.references.thresholds).toEqual(THRESHOLDS);
    expect(data.reportFile).not.toContain('\\');
    expect(data.reportFile.endsWith('/out/qa-report.json')).toBe(true);
    expect(data.references.updatedFiles.length).toBe(7);
    expect(data.tests).toHaveLength(6);
    expect(data.tests.map((entry) => entry.id)).toEqual(VISUAL_FILES.map((file) => `visual/${file.replace(/\.png$/u, '')}`));
    for (const entry of data.tests) {
      expect(entry.suite, entry.id).toBe('visual');
      expect(entry.status, entry.id).toBe('passed');
      expect(entry.backend, entry.id).toBe('webgl2');
      expect(entry.errorCodes, entry.id).toEqual([]);
      expect(entry.warnings, entry.id).toEqual([]);
      expect(entry.visual, entry.id).toMatchObject({
        backend: 'webgl2',
        width: 480,
        height: 360,
        updateRequested: true,
        referenceLoaded: false,
        updated: true,
        reference: `webgl2/${String(entry.visual?.file)}`,
        metrics: null,
        thresholds: THRESHOLDS,
      });
    }
    expect(data.summary).toEqual({
      total: 6,
      passed: 6,
      failed: 0,
      skipped: 0,
      warnings: 0,
      suites: { visual: { total: 6, passed: 6, failed: 0, skipped: 0 } },
    });
    expect(data.warnings).toEqual([]);
    expect(data.errorCodes).toEqual([]);
    expect(data.diagnostics).toEqual([]);
    const manifest = JSON.parse(readFileSync(join(refs, 'webgl2', 'manifest.json'), 'utf8')) as {
      schemaVersion: string;
      backend: string;
      viewport: { width: number; height: number };
      thresholds: typeof THRESHOLDS;
      cases: { caseName: string; file: string; width: number; height: number }[];
    };
    expect(manifest).toMatchObject({
      schemaVersion: '1.0',
      backend: 'webgl2',
      viewport: FRAME,
      thresholds: THRESHOLDS,
    });
    expect(manifest.cases.map((visualCase) => visualCase.file)).toEqual(VISUAL_FILES);
    expect(manifest.cases.every((visualCase) => visualCase.width === 480 && visualCase.height === 360)).toBe(true);
    for (const file of VISUAL_FILES) {
      const decoded = PNG.sync.read(readFileSync(join(refs, 'webgl2', file)));
      expect(decoded.width, file).toBe(480);
      expect(decoded.height, file).toBe(360);
    }
    expect(JSON.parse(readFileSync(reportFile, 'utf8'))).toEqual(data);

    const full = runQa(['--backend', 'webgl2', '--references', refs, '--report', reportFile, '--json']);
    expect(full.status, full.stderr).toBe(0);
    expect(full.envelope).toMatchObject({ ok: true, exitCode: 0 });
    expect(full.envelope.diagnostics).toEqual([]);
    data = full.envelope.data;
    expect(data.requestedBackend).toBe('webgl2');
    expect(data.requestedSuites).toEqual(['rendering', 'backend', 'shader', 'visual']);
    expect(data.tests).toHaveLength(27);
    expect(new Set(data.tests.map((entry) => entry.suite)).size).toBe(4);
    expect(data.summary).toEqual({
      total: 27,
      passed: 27,
      failed: 0,
      skipped: 0,
      warnings: data.warnings.length,
      suites: {
        rendering: { total: 12, passed: 12, failed: 0, skipped: 0 },
        backend: { total: 5, passed: 5, failed: 0, skipped: 0 },
        shader: { total: 4, passed: 4, failed: 0, skipped: 0 },
        visual: { total: 6, passed: 6, failed: 0, skipped: 0 },
      },
    });
    expect(data.warnings.length).toBeGreaterThan(0);
    const warningCodes = new Set(data.warnings.map((warning) => warning.code));
    expect(warningCodes.has('MATERIAL_UNSUPPORTED')).toBe(true);
    expect(warningCodes.has('BACKEND_FALLBACK')).toBe(true);
    for (const warning of data.warnings) {
      expect(warning.code.length).toBeGreaterThan(0);
      expect(warning.message.length).toBeGreaterThan(0);
      expect(warning.test === null || data.tests.some((entry) => entry.id === warning.test)).toBe(true);
    }
    expect([...data.errorCodes].sort()).toEqual([...data.errorCodes]);
    expect(new Set(data.errorCodes).size).toBe(data.errorCodes.length);
    for (const code of ['BACKEND_FALLBACK', 'DISPOSED', 'MATERIAL_UNSUPPORTED', 'TEXTURE_LOAD_FAILED']) {
      expect(data.errorCodes).toContain(code);
    }
    expect(data.references.updated).toBe(false);
    expect(data.references.updatedFiles).toEqual([]);
    for (const entry of data.tests) {
      expect(entry.status, entry.id).toBe('passed');
      expect(entry.backend, entry.id).toBe('webgl2');
      if (entry.suite === 'visual') {
        expect(entry.visual?.updateRequested, entry.id).toBe(false);
        expect(entry.visual?.updated, entry.id).toBe(false);
        expect(entry.visual?.referenceLoaded, entry.id).toBe(true);
        expect(entry.visual?.reference, entry.id).toBe(`webgl2/${String(entry.visual?.file)}`);
        expect(entry.visual?.metrics?.changedRatio, entry.id).toBeLessThanOrEqual(THRESHOLDS.maxChangedRatio);
        expect(entry.visual?.metrics?.meanDifference, entry.id).toBeLessThanOrEqual(THRESHOLDS.maxMeanDifference);
      }
    }
    expect(JSON.parse(readFileSync(reportFile, 'utf8'))).toEqual(data);

    const colorsReference = join(refs, 'webgl2', 'colors.png');
    const originalColors = readFileSync(colorsReference);
    const broken = new PNG({ width: 480, height: 360 });
    for (let index = 0; index < broken.data.length; index += 4) {
      broken.data[index] = 250;
      broken.data[index + 1] = 0;
      broken.data[index + 2] = 0;
      broken.data[index + 3] = 255;
    }
    writeFileSync(colorsReference, PNG.sync.write(broken));
    const failing = runQa(['--suite', 'visual', '--backend', 'webgl2', '--references', refs, '--report', reportFile, '--json']);
    expect(failing.status).toBe(1);
    expect(failing.envelope).toMatchObject({ ok: false, exitCode: 1 });
    expect(failing.envelope.summary.errors).toBeGreaterThan(0);
    data = failing.envelope.data;
    expect(data.summary).toMatchObject({ total: 6, passed: 5, failed: 1, skipped: 0 });
    const failedTest = data.tests.find((entry) => entry.id === 'visual/colors');
    expect(failedTest?.status).toBe('failed');
    expect(failedTest?.message).toContain('Visual regression');
    expect(failedTest?.hint).toContain('--update-references');
    expect(failedTest?.visual?.metrics?.changedRatio).toBeGreaterThan(THRESHOLDS.maxChangedRatio);
    expect(failedTest?.visual?.metrics?.maxChannelDifference).toBeGreaterThan(THRESHOLDS.pixelDifference);
    expect(failedTest?.warnings).toEqual([]);
    expect(data.errorCodes).toEqual([]);
    const failedDiagnostic = data.diagnostics.find((entry) => entry.code === 'CLI_QA_FAILED');
    expect(failedDiagnostic).toMatchObject({ severity: 'error', category: 'qa' });
    expect(failedDiagnostic?.message).toContain('1 of 6 tests failed (visual/colors)');
    expect(failedDiagnostic?.hint).toContain('--json');
    expect(data.diagnostics).toEqual(failing.envelope.diagnostics);
    expect(JSON.parse(readFileSync(reportFile, 'utf8'))).toEqual(data);

    writeFileSync(colorsReference, originalColors);
    unlinkSync(join(refs, 'webgl2', 'shadows.png'));
    const missing = runQa(['--suite', 'visual', '--backend', 'webgl2', '--references', refs, '--report', reportFile, '--json']);
    expect(missing.status, missing.stderr).toBe(0);
    expect(missing.envelope).toMatchObject({ ok: true, exitCode: 0 });
    expect(missing.envelope.summary).toMatchObject({ errors: 0, warnings: 1 });
    data = missing.envelope.data;
    expect(data.summary).toMatchObject({ total: 6, passed: 5, failed: 0, skipped: 1 });
    expect(data.summary.warnings).toBe(data.warnings.length);
    const skippedTest = data.tests.find((entry) => entry.id === 'visual/shadows');
    expect(skippedTest?.status).toBe('skipped');
    expect(skippedTest?.message).toContain('No reference image');
    expect(skippedTest?.hint).toContain('--update-references');
    expect(skippedTest?.visual?.updateRequested).toBe(false);
    expect(skippedTest?.visual?.updated).toBe(false);
    expect(skippedTest?.visual?.referenceLoaded).toBe(false);
    expect(skippedTest?.visual?.metrics).toBeNull();
    expect(skippedTest?.warnings).toHaveLength(1);
    expect(skippedTest?.warnings[0]?.code).toBe('reference-missing');
    expect(skippedTest?.warnings[0]?.message).toContain('webgl2/shadows.png');
    expect(data.errorCodes).toEqual([]);
    expect(data.warnings).toContainEqual({
      code: 'reference-missing',
      message: 'No reference image for "shadows" on webgl2: webgl2/shadows.png is missing.',
      test: 'visual/shadows',
    });
    expect(data.warnings.some((warning) => warning.test === null)).toBe(true);
    expect(data.diagnostics).toHaveLength(1);
    expect(data.diagnostics[0]).toMatchObject({ code: 'CLI_QA_REFERENCE_MISSING', severity: 'warning', category: 'qa' });
    expect(data.diagnostics[0]?.message).toContain('webgl2/shadows.png');
    expect(data.diagnostics[0]?.hint).toContain('--update-references');
    expect(JSON.parse(readFileSync(reportFile, 'utf8'))).toEqual(data);

    const restored = runQa([
      '--suite', 'visual', '--backend', 'webgl2', '--references', refs, '--update-references', '--report', reportFile, '--json',
    ]);
    expect(restored.status).toBe(0);
    expect(restored.envelope.data.references.updated).toBe(true);
    expect(restored.envelope.data.references.updatedFiles).toContain('webgl2/shadows.png');
    expect(restored.envelope.data.summary).toMatchObject({ total: 6, passed: 6, failed: 0, skipped: 0 });
    const restoredCompare = runQa(['--suite', 'visual', '--backend', 'webgl2', '--references', refs, '--report', reportFile, '--json']);
    expect(restoredCompare.status).toBe(0);
    expect(restoredCompare.envelope.data.summary).toMatchObject({ total: 6, passed: 6, failed: 0, skipped: 0, warnings: 0 });
    expect(restoredCompare.envelope.data.diagnostics).toEqual([]);
    assertHumanPathsArePosix(restoredCompare.envelope.data, reportFile, 'refs');

    const blockedParent = join(temp, 'blocked');
    writeFileSync(blockedParent, 'not a directory');
    const blocked = runQa([
      '--suite', 'visual', '--backend', 'webgl2', '--references', join(blockedParent, 'refs'),
      '--update-references', '--report', reportFile, '--json',
    ]);
    expect(blocked.status).toBe(1);
    expect(blocked.envelope).toMatchObject({ ok: false, exitCode: 1 });
    const blockedData = blocked.envelope.data;
    expect(blockedData.references.updated).toBe(false);
    expect(blockedData.references.updatedFiles).toEqual([]);
    expect(blockedData.summary).toMatchObject({ total: 6, passed: 0, failed: 6, skipped: 0 });
    for (const entry of blockedData.tests) {
      expect(entry.status, entry.id).toBe('failed');
      expect(entry.message, entry.id).toContain('could not be written');
      expect(entry.hint, entry.id).toContain('--references');
      expect(entry.visual?.updateRequested, entry.id).toBe(true);
      expect(entry.visual?.updated, entry.id).toBe(false);
      expect(entry.visual?.reference, entry.id).toBeNull();
      expect(entry.visual?.referenceLoaded, entry.id).toBe(false);
      expect(entry.visual?.metrics, entry.id).toBeNull();
    }
    expect(blockedData.diagnostics.filter((entry) => entry.code === 'CLI_IO_ERROR').length).toBeGreaterThan(0);
    const blockedFailure = blockedData.diagnostics.find((entry) => entry.code === 'CLI_QA_FAILED');
    expect(blockedFailure?.message).toContain('6 of 6 tests failed');
    expect(blockedData.diagnostics).toEqual(blocked.envelope.diagnostics);
    expect(JSON.parse(readFileSync(reportFile, 'utf8'))).toEqual(blockedData);

    const reportFailure = runQa(['--suite', 'visual', '--backend', 'webgl2', '--references', refs, '--report', temp, '--json']);
    expect(reportFailure.status).toBe(1);
    expect(reportFailure.envelope).toMatchObject({ ok: false, exitCode: 1 });
    const reportFailureData = reportFailure.envelope.data;
    expect(reportFailureData.tests).toHaveLength(6);
    expect(reportFailureData.summary).toMatchObject({ total: 6, passed: 6, failed: 0, skipped: 0 });
    const reportError = reportFailureData.diagnostics.find((entry) => entry.code === 'CLI_IO_ERROR');
    expect(reportError).toMatchObject({ severity: 'error', category: 'project' });
    expect(reportError?.message).toContain('Could not write the QA report');
    expect(reportError?.hint).toContain('--report');
    expect(reportFailureData.diagnostics).toEqual(reportFailure.envelope.diagnostics);
    expect(reportFailureData.diagnostics.some((entry) => entry.code === 'CLI_QA_FAILED')).toBe(false);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test('qa records requested WebGPU options when the harness is unavailable', () => {
  test.setTimeout(60_000);
  const temp = mkdtempSync(join(tmpdir(), 'nexus3d-qa-webgpu-option-'));
  const reportFile = join(temp, 'qa-report.json');
  try {
    writeFileSync(join(temp, 'package.json'), JSON.stringify({ name: 'nexus3d', version: '1.0.0', type: 'module' }));
    const result = runQa(['--suite', 'visual', '--backend', 'webgpu', '--report', reportFile, '--json', '--project', temp]);
    expect(result.status).toBe(1);
    expect(result.envelope).toMatchObject({ ok: false, exitCode: 1 });
    const data = result.envelope.data;
    expect(data.requestedBackend).toBe('webgpu');
    expect(data.requestedSuites).toEqual(['visual']);
    expect(data.backend).toEqual({
      requested: 'webgpu',
      selected: null,
      fallbackReason: null,
      webgpuAvailable: null,
      webgl2Available: null,
      capabilities: null,
    });
    expect(data.tests).toEqual([]);
    expect(data.diagnostics.some((entry) => entry.code === 'CLI_QA_UNAVAILABLE')).toBe(true);
    expect(result.envelope.diagnostics).toEqual(data.diagnostics);
    expect(JSON.parse(readFileSync(reportFile, 'utf8'))).toEqual(data);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test('qa runs all suites on WebGPU and compares against WebGPU reference frames when WebGPU is available', () => {
  test.setTimeout(420_000);
  const temp = mkdtempSync(join(tmpdir(), 'nexus3d-qa-webgpu-'));
  const refs = join(temp, 'refs');
  const reportFile = join(temp, 'out', 'qa-report.json');
  try {
    const updated = runQa([
      '--suite', 'visual', '--backend', 'webgpu', '--references', refs, '--update-references', '--report', reportFile, '--json',
    ]);
    if (updated.envelope.data.backend.selected !== 'webgpu') {
      test.skip(
        true,
        `WebGPU is not available in this browser; the engine selected ${String(updated.envelope.data.backend.selected)}.`,
      );
      return;
    }
    expect(updated.status, updated.stderr).toBe(0);
    expect(updated.envelope).toMatchObject({ ok: true, exitCode: 0 });
    expect(updated.envelope.data.backend).toMatchObject({
      requested: 'webgpu',
      selected: 'webgpu',
      fallbackReason: null,
      webgpuAvailable: true,
      webgl2Available: true,
    });
    expect(updated.envelope.data.references.updated).toBe(true);
    expect(updated.envelope.data.tests.every((entry) => entry.visual?.updated === true)).toBe(true);

    const full = runQa(['--backend', 'webgpu', '--references', refs, '--report', reportFile, '--json']);
    expect(full.status, full.stderr).toBe(0);
    expect(full.envelope).toMatchObject({ ok: true, exitCode: 0 });
    expect(full.envelope.diagnostics).toEqual([]);
    const data = full.envelope.data;
    expect(data.backend.selected).toBe('webgpu');
    expect(data.backend.capabilities?.deviceLimits.source).toBe('webgpu');
    expect(data.tests).toHaveLength(27);
    expect(data.summary).toEqual({
      total: 27,
      passed: 27,
      failed: 0,
      skipped: 0,
      warnings: data.warnings.length,
      suites: {
        rendering: { total: 12, passed: 12, failed: 0, skipped: 0 },
        backend: { total: 5, passed: 5, failed: 0, skipped: 0 },
        shader: { total: 4, passed: 4, failed: 0, skipped: 0 },
        visual: { total: 6, passed: 6, failed: 0, skipped: 0 },
      },
    });
    expect(data.references.updated).toBe(false);
    expect(data.references.updatedFiles).toEqual([]);
    for (const entry of data.tests) {
      expect(entry.status, entry.id).toBe('passed');
      expect(entry.backend, entry.id).toBe('webgpu');
      if (entry.suite === 'visual') {
        expect(entry.visual?.reference, entry.id).toBe(`webgpu/${String(entry.visual?.file)}`);
        expect(entry.visual?.referenceLoaded, entry.id).toBe(true);
        expect(entry.visual?.updated, entry.id).toBe(false);
        expect(entry.visual?.metrics?.changedRatio, entry.id).toBeLessThanOrEqual(THRESHOLDS.maxChangedRatio);
        expect(entry.visual?.metrics?.meanDifference, entry.id).toBeLessThanOrEqual(THRESHOLDS.maxMeanDifference);
      }
    }
    expect(new Set(data.warnings.map((warning) => warning.code)).has('MATERIAL_UNSUPPORTED')).toBe(true);
    for (const code of ['BACKEND_FALLBACK', 'MATERIAL_UNSUPPORTED']) {
      expect(data.errorCodes).toContain(code);
    }
    for (const file of VISUAL_FILES) {
      const decoded = PNG.sync.read(readFileSync(join(refs, 'webgpu', file)));
      expect(decoded.width, file).toBe(480);
      expect(decoded.height, file).toBe(360);
    }
    expect(JSON.parse(readFileSync(reportFile, 'utf8'))).toEqual(data);
    assertHumanPathsArePosix(data, reportFile, 'refs');
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test('qa visual suite matches the committed reference frames and prints a human report', () => {
  test.setTimeout(180_000);
  const temp = mkdtempSync(join(tmpdir(), 'nexus3d-qa-default-'));
  const reportFile = join(temp, 'qa-report.json');
  try {
    const result = runQa(['--suite', 'visual', '--report', reportFile, '--json']);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.envelope).toMatchObject({ ok: true, exitCode: 0 });
    expect(result.envelope.diagnostics).toEqual([]);
    const data = result.envelope.data;
    expect(data.requestedSuites).toEqual(['visual']);
    expect(data.references.directory).toBe('qa/references');
    expect(data.references.updated).toBe(false);
    expect(data.references.updatedFiles).toEqual([]);
    expect(data.references.thresholds).toEqual(THRESHOLDS);
    expect(data.backend.selected === 'webgpu' || data.backend.selected === 'webgl2').toBe(true);
    const selected = String(data.backend.selected);
    expect(data.environment.browser?.viewport).toEqual({ width: 960, height: 600 });
    expect(data.tests).toHaveLength(6);
    expect(data.summary).toEqual({
      total: 6,
      passed: 6,
      failed: 0,
      skipped: 0,
      warnings: 0,
      suites: { visual: { total: 6, passed: 6, failed: 0, skipped: 0 } },
    });
    expect(data.warnings).toEqual([]);
    expect(data.errorCodes).toEqual([]);
    for (const entry of data.tests) {
      expect(entry.status, entry.id).toBe('passed');
      expect(entry.backend, entry.id).toBe(selected);
      expect(entry.visual?.reference, entry.id).toBe(`${selected}/${String(entry.visual?.file)}`);
      expect(entry.visual?.referenceLoaded, entry.id).toBe(true);
      expect(entry.visual?.updated, entry.id).toBe(false);
      expect(entry.visual?.updateRequested, entry.id).toBe(false);
      expect(entry.visual?.metrics?.changedRatio, entry.id).toBeLessThanOrEqual(THRESHOLDS.maxChangedRatio);
      expect(entry.visual?.metrics?.meanDifference, entry.id).toBeLessThanOrEqual(THRESHOLDS.maxMeanDifference);
    }
    expect(JSON.parse(readFileSync(reportFile, 'utf8'))).toEqual(data);

    const human = runQaRaw(['--suite', 'visual', '--report', reportFile]);
    expect(human.status, human.stderr).toBe(0);
    expect(human.stderr).toBe('');
    expect(human.stdout).toContain(`Nexus3D QA - nexus3d ${PACKAGE_VERSION}`);
    expect(human.stdout).toContain(`Backend: ${selected} (requested auto)`);
    expect(human.stdout).toContain('WebGPU available:');
    expect(human.stdout).toContain('WebGL2 available:');
    expect(human.stdout).toContain('References: qa/references (not updated)');
    expect(human.stdout).toContain('Suites: visual; visual frame 480x360');
    expect(human.stdout).toContain('[PASS] visual/lighting: Lighting');
    expect(human.stdout).toContain('[PASS] visual/pipeline: Pipeline effects');
    expect(human.stdout).toMatch(/visual: changed \d+\.\d{2}% of pixels, mean difference \d+\.\d{3}, max channel difference \d+/u);
    expect(human.stdout).toContain('Summary: 6 tests: 6 passed, 0 failed, 0 skipped; 0 warnings; error codes: none');
    expect(human.stdout).toContain('Suites covered: visual 6/6 passed');
    expect(human.stdout).toContain('Report file: ');
    expect(human.stdout.endsWith('\n')).toBe(true);
    let parseFailed = false;
    try {
      JSON.parse(human.stdout);
    } catch {
      parseFailed = true;
    }
    expect(parseFailed).toBe(true);
    const rewritten = JSON.parse(readFileSync(reportFile, 'utf8')) as QaReportData;
    expect(rewritten.summary).toEqual(data.summary);
    expect(rewritten.tests.map((entry) => entry.id)).toEqual(data.tests.map((entry) => entry.id));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
