import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const ROOT = process.cwd();
const CLI = resolve(ROOT, 'dist', 'cli.js');

interface BenchmarkEnvelope {
  readonly command: string;
  readonly ok: boolean;
  readonly exitCode: number;
  readonly diagnostics: readonly { code: string; severity: string; message: string }[];
  readonly data: {
    backend: 'webgpu' | 'webgl2';
    requestedBackend: string;
    gpuTimingRequested: boolean;
    browser: { name: string; version: string };
    environment: {
      userAgent: string;
      cores: number;
      devicePixelRatio: number;
      viewport: { width: number; height: number };
    };
    frames: number;
    warmup: number;
    scenarios: {
      name: string;
      title: string;
      description: string;
      report: {
        backend: string;
        quality: string;
        sceneId: string;
        bottlenecks: {
          code: string;
          severity: string;
          summary: string;
          detail: string;
          evidence: Record<string, unknown>;
          suggestionCodes: readonly string[];
        }[];
        suggestions: {
          code: string;
          priority: string;
          title: string;
          detail: string;
          apis: readonly string[];
          automatic: boolean;
        }[];
        summary: {
          bottlenecks: number;
          suggestions: number;
          warnings: number;
          critical: number;
          highestSeverity: string | null;
          measuredMetrics: number;
          estimatedMetrics: number;
          unavailableMetrics: number;
        };
        thresholds: Record<string, number>;
        metrics: {
          backend: string;
          frame: {
            samples: number;
            fps: { value: number | null; kind: string };
            averageMs: { value: number | null; kind: string; unit: string; source: string };
            cpuAverageMs: { value: number | null; kind: string };
            gpuMs: { value: number | null; kind: string; source: string };
          };
          scene: {
            sceneId: string | null;
            objects: { value: number | null; kind: string };
            shadowLights: { value: number | null; kind: string };
          };
          rendering: {
            drawCalls: { value: number | null; kind: string };
            triangles: { value: number | null; kind: string };
            quality: string;
            enabledEffects: readonly string[];
          };
          memory: {
            rendererBytes: { value: number | null; kind: string };
            textureBytes: { value: number | null; kind: string };
            geometryBytes: { value: number | null; kind: string };
            totalBytes: { value: number | null; kind: string };
          };
          gpuTiming: {
            requested: boolean;
            available: boolean;
            lastMs: number | null;
            samples: number;
            source: string;
            reason: string;
          };
        };
      };
    }[];
    summary: { scenarios: number; bottlenecks: number; suggestions: number; critical: number; warnings: number };
  };
}

function runCli(args: readonly string[], timeout = 120_000): {
  status: number | null;
  stdout: string;
  stderr: string;
} {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout,
  });
  if (result.error) throw result.error;
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function parseEnvelope(stdout: string): BenchmarkEnvelope {
  return JSON.parse(stdout) as BenchmarkEnvelope;
}

test('benchmark reports all scenarios, metrics, bottlenecks, and suggestions', () => {
  const run = runCli(['benchmark', '--frames', '3', '--warmup', '2', '--gpu-timing', '--json']);
  expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0);
  expect(run.stderr).toBe('');
  const envelope = parseEnvelope(run.stdout);
  expect(envelope.command).toBe('benchmark');
  expect(envelope.ok).toBe(true);
  expect(envelope.exitCode).toBe(0);
  expect(envelope.diagnostics).toEqual([]);

  const data = envelope.data;
  expect(['webgpu', 'webgl2']).toContain(data.backend);
  expect(data.requestedBackend).toBe('auto');
  expect(data.gpuTimingRequested).toBe(true);
  expect(data.frames).toBe(3);
  expect(data.warmup).toBe(2);
  expect(data.browser.name).toBe('Chromium');
  expect(data.browser.version.length).toBeGreaterThan(0);
  expect(data.environment.cores).toBeGreaterThanOrEqual(0);
  expect(data.environment.devicePixelRatio).toBe(1);
  expect(data.environment.viewport).toEqual({ width: 960, height: 600 });
  expect(data.scenarios.map((scenario) => scenario.name)).toEqual([
    'baseline',
    'draw-calls',
    'shadows',
    'shader-effects',
  ]);

  for (const scenario of data.scenarios) {
    const report = scenario.report;
    expect(report.backend).toBe(data.backend);
    expect(report.metrics.backend).toBe(data.backend);
    expect(report.sceneId.length).toBeGreaterThan(0);
    expect(report.metrics.scene.sceneId).toBe(report.sceneId);
    expect(report.metrics.frame.samples).toBe(3);
    expect(report.metrics.frame.averageMs.kind).toBe('measured');
    expect(report.metrics.frame.averageMs.value).not.toBeNull();
    expect(report.metrics.frame.averageMs.value ?? 0).toBeGreaterThan(0);
    expect(report.metrics.frame.averageMs.unit).toBe('ms');
    expect(report.metrics.frame.averageMs.source.length).toBeGreaterThan(0);
    expect(report.metrics.frame.fps.kind).toBe('measured');
    expect(report.metrics.frame.cpuAverageMs.kind).toBe('measured');
    expect(report.metrics.frame.cpuAverageMs.value ?? -1).toBeGreaterThanOrEqual(0);
    expect(report.metrics.scene.objects.kind).toBe('measured');
    expect(report.metrics.scene.objects.value ?? 0).toBeGreaterThan(0);
    expect(report.metrics.rendering.drawCalls.kind).toBe('measured');
    expect(report.metrics.rendering.drawCalls.value ?? 0).toBeGreaterThan(0);
    expect(report.metrics.rendering.triangles.kind).toBe('measured');
    expect(report.metrics.memory.rendererBytes.kind).toBe('estimated');
    expect(report.metrics.memory.textureBytes.kind).toBe('estimated');
    expect(report.metrics.memory.geometryBytes.kind).toBe('estimated');
    expect(report.metrics.memory.geometryBytes.value ?? 0).toBeGreaterThan(0);
    expect(report.metrics.memory.totalBytes.kind).toBe('estimated');
    expect(report.metrics.gpuTiming.requested).toBe(true);
    expect(report.metrics.gpuTiming.reason.length).toBeGreaterThan(0);
    if (report.metrics.gpuTiming.available) {
      expect(report.metrics.gpuTiming.source).toBe(
        data.backend === 'webgpu' ? 'webgpu-timestamp-query' : 'webgl2-timer-query',
      );
      expect(report.metrics.gpuTiming.samples).toBeGreaterThanOrEqual(1);
      expect(report.metrics.frame.gpuMs.kind).toBe('measured');
      expect(report.metrics.frame.gpuMs.value ?? -1).toBeGreaterThanOrEqual(0);
    } else {
      expect(report.metrics.gpuTiming.source).toBe('none');
      expect(report.metrics.frame.gpuMs.kind).toBe('unavailable');
      expect(report.metrics.frame.gpuMs.value).toBeNull();
    }

    for (const bottleneck of report.bottlenecks) {
      expect(['warning', 'critical']).toContain(bottleneck.severity);
      expect(bottleneck.summary.length).toBeGreaterThan(0);
      expect(bottleneck.detail.length).toBeGreaterThan(0);
      expect(Object.keys(bottleneck.evidence).length).toBeGreaterThan(0);
      expect(bottleneck.suggestionCodes.length).toBeGreaterThan(0);
      for (const code of bottleneck.suggestionCodes) {
        expect(report.suggestions.some((suggestion) => suggestion.code === code)).toBe(true);
      }
    }
    for (const suggestion of report.suggestions) {
      expect(['high', 'medium', 'low']).toContain(suggestion.priority);
      expect(suggestion.title.length).toBeGreaterThan(0);
      expect(suggestion.detail.length).toBeGreaterThan(0);
      expect(suggestion.apis.length).toBeGreaterThan(0);
      expect(suggestion.automatic).toBe(false);
    }
    expect(report.summary.bottlenecks).toBe(report.bottlenecks.length);
    expect(report.summary.suggestions).toBe(report.suggestions.length);
    expect(report.summary.critical + report.summary.warnings).toBe(report.bottlenecks.length);
    expect(report.summary.measuredMetrics + report.summary.estimatedMetrics + report.summary.unavailableMetrics).toBe(29);
  }

  const byName = new Map(data.scenarios.map((scenario) => [scenario.name, scenario.report]));
  const drawCalls = byName.get('draw-calls');
  expect(drawCalls).toBeDefined();
  expect(drawCalls?.bottlenecks.map((entry) => entry.code)).toContain('excessive-draw-calls');
  expect(drawCalls?.bottlenecks.map((entry) => entry.code)).toContain('unbatched-repeated-objects');
  expect(drawCalls?.suggestions.map((entry) => entry.code)).toContain('use-instancing');
  expect(drawCalls?.metrics.rendering.drawCalls.value ?? 0).toBeGreaterThan(200);

  const shadows = byName.get('shadows');
  expect(shadows).toBeDefined();
  const shadowFinding = shadows?.bottlenecks.find((entry) => entry.code === 'excessive-shadow-rendering');
  expect(shadowFinding?.evidence).toMatchObject({ shadowLights: 3, shadowMapPixels: 12_582_912 });
  expect(shadows?.suggestions.map((entry) => entry.code)).toEqual(
    expect.arrayContaining(['reduce-shadow-casters', 'reduce-shadow-map-size']),
  );

  const shaderEffects = byName.get('shader-effects');
  expect(shaderEffects).toBeDefined();
  expect(shaderEffects?.quality).toBe('high');
  expect(shaderEffects?.metrics.rendering.enabledEffects.length).toBeGreaterThanOrEqual(4);
  expect(shaderEffects?.bottlenecks.map((entry) => entry.code)).toContain('expensive-shader-configuration');
  expect(shaderEffects?.suggestions.map((entry) => entry.code)).toEqual(
    expect.arrayContaining(['measure-effect-cost', 'use-effect-fallback', 'reduce-quality', 'reduce-post-effects']),
  );
  expect(shaderEffects?.suggestions.every((suggestion) => suggestion.automatic === false)).toBe(true);

  expect(data.summary).toEqual({
    scenarios: data.scenarios.length,
    bottlenecks: data.scenarios.reduce((sum, scenario) => sum + scenario.report.summary.bottlenecks, 0),
    suggestions: data.scenarios.reduce((sum, scenario) => sum + scenario.report.summary.suggestions, 0),
    critical: data.scenarios.reduce((sum, scenario) => sum + scenario.report.summary.critical, 0),
    warnings: data.scenarios.reduce((sum, scenario) => sum + scenario.report.summary.warnings, 0),
  });
});

test('benchmark runs on WebGL2 with human output', () => {
  const run = runCli([
    'benchmark',
    '--backend',
    'webgl2',
    '--scenario',
    'draw-calls',
    '--frames',
    '2',
    '--warmup',
    '1',
  ]);
  expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0);
  expect(run.stderr).toBe('');
  expect(run.stdout).toContain('Nexus3D benchmark');
  expect(run.stdout).toContain('Backend: webgl2 (requested webgl2)');
  expect(run.stdout).toContain('[draw-calls] Draw-call stress');
  expect(run.stdout).toContain('excessive-draw-calls');
  expect(run.stdout).toContain('unbatched-repeated-objects');
  expect(run.stdout).toContain('Suggestions:');
  expect(run.stdout).toContain('GPU: unavailable (GPU timing is disabled.');
  expect(run.stdout).toContain('Summary: 1 scenario,');
  expect(() => JSON.parse(run.stdout)).toThrow();
});
