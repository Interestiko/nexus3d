import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function hideWebGpu(page: Page): Promise<void> {
  await page.addInitScript(() => {
    try {
      Object.defineProperty(Navigator.prototype, 'gpu', {
        get: () => undefined,
        configurable: true,
      });
    } catch {
      // The instance override below is enough when the prototype is locked.
    }
    Object.defineProperty(navigator, 'gpu', {
      value: undefined,
      configurable: true,
    });
  });
}

async function openWorkflow(page: Page, forceWebgl2: boolean): Promise<string[]> {
  const errors = trackErrors(page);
  if (forceWebgl2) await hideWebGpu(page);
  await page.goto('/ai-workflow-fixture.html');
  await page.waitForFunction(
    () => window.__aiWorkflowFixture?.ready === true || window.__aiWorkflowFixture?.error != null,
    undefined,
    { timeout: 30_000 },
  );
  expect(await page.evaluate(() => window.__aiWorkflowFixture?.error ?? null)).toBeNull();
  return errors;
}

async function readSummary(page: Page) {
  return page.evaluate(() => {
    const result = window.__aiWorkflowFixture!.result!;
    return {
      backend: result.capabilities.backend,
      fallbackReason: result.capabilities.fallbackReason,
      webgpuStatus: result.capabilities.backends.webgpu.status,
      nodeMaterialsStatus: result.capabilities.shaders.nodeMaterials.status,
      diagnosticCode: result.diagnosticCode,
      document: {
        schemaVersion: result.document.schemaVersion,
        name: result.document.name,
        objects: result.document.objects.length,
        cameras: result.document.cameras.length,
        lights: result.document.lights.length,
      },
      validation: {
        valid: result.validation.valid,
        issues: result.validation.issues.length,
      },
      inspection: {
        name: result.inspection.name,
        objectCount: result.inspection.summary.objects,
        cameras: result.inspection.summary.cameras,
        lights: result.inspection.summary.lights,
        materials: result.inspection.summary.materials,
        textures: result.inspection.summary.textures,
        background: result.inspection.background,
        issues: result.inspection.issues.length,
        objects: result.inspection.objects.map((object) => ({
          name: object.name,
          position: object.position,
          rotation: object.rotation,
          materialName: object.materialName,
        })),
      },
      registry: {
        entries: result.registry.entries.length,
        valid: result.resourceReport.valid,
        errors: result.resourceReport.errors.length,
      },
      warmUp: {
        backend: result.warmUp.backend,
        frames: result.warmUp.frames,
        durationMs: result.warmUp.durationMs,
        programsBefore: result.warmUp.programsBefore,
        programsAfter: result.warmUp.programsAfter,
        programsAdded: result.warmUp.programsAdded,
        textures: result.warmUp.textures,
        geometries: result.warmUp.geometries,
      },
      monitor: {
        backend: result.monitor.backend,
        samples: result.monitor.frame.samples,
        averageValue: result.monitor.frame.averageMs.value,
        averageKind: result.monitor.frame.averageMs.kind,
        sceneObjects: result.monitor.scene.objects.value,
      },
      analysis: {
        backend: result.analysis.backend,
        bottlenecks: result.analysis.summary.bottlenecks,
        bottleneckList: result.analysis.bottlenecks.length,
        suggestions: result.analysis.summary.suggestions,
        suggestionList: result.analysis.suggestions.length,
        measuredMetrics: result.analysis.summary.measuredMetrics,
      },
      disposed: result.disposed,
    };
  });
}

type WorkflowSummary = Awaited<ReturnType<typeof readSummary>>;

function expectWorkflowResult(summary: WorkflowSummary, backend: 'webgpu' | 'webgl2'): void {
  expect(summary.backend).toBe(backend);
  expect(['supported', 'conditional', 'unsupported']).toContain(summary.webgpuStatus);
  expect(['supported', 'conditional', 'unsupported']).toContain(summary.nodeMaterialsStatus);
  expect(summary.diagnosticCode).toBe('NO_ACTIVE_CAMERA');

  expect(summary.document.schemaVersion).toBe(1);
  expect(summary.document.name).toBe('AI workflow');
  expect(summary.document.objects).toBe(2);
  expect(summary.document.cameras).toBe(1);
  expect(summary.document.lights).toBeGreaterThan(0);
  expect(summary.validation).toEqual({ valid: true, issues: 0 });

  expect(summary.inspection.name).toBe('AI workflow');
  expect(summary.inspection.objectCount).toBe(2);
  expect(summary.inspection.cameras).toBe(1);
  expect(summary.inspection.lights).toBeGreaterThan(0);
  expect(summary.inspection.materials).toBeGreaterThan(0);
  expect(summary.inspection.textures).toBeGreaterThan(0);
  expect(summary.inspection.background).toBe('#111827');
  expect(summary.inspection.issues).toBe(0);
  const cube = summary.inspection.objects.find((object) => object.name === 'Cube');
  expect(cube).toBeDefined();
  expect(cube?.position).toEqual([0.5, 0.6, 0]);
  expect(cube?.rotation).toEqual([0, 30, 0]);
  expect(cube?.materialName).toBe('Shell');
  const floor = summary.inspection.objects.find((object) => object.name === 'Floor');
  expect(floor).toBeDefined();
  expect(floor?.rotation).toEqual([-90, 0, 0]);

  expect(summary.registry.entries).toBeGreaterThan(0);
  expect(summary.registry.valid).toBe(true);
  expect(summary.registry.errors).toBe(0);

  expect(summary.warmUp.backend).toBe(backend);
  expect(summary.warmUp.frames).toBe(1);
  expect(summary.warmUp.durationMs).toBeGreaterThanOrEqual(0);
  expect(summary.warmUp.programsAdded).toBeGreaterThan(0);
  expect(summary.warmUp.programsAfter).toBe(
    summary.warmUp.programsBefore + summary.warmUp.programsAdded,
  );
  expect(summary.warmUp.textures).toBeGreaterThan(0);
  expect(summary.warmUp.geometries).toBeGreaterThan(0);

  expect(summary.monitor.backend).toBe(backend);
  expect(summary.monitor.samples).toBeGreaterThanOrEqual(1);
  expect(summary.monitor.averageValue).toEqual(expect.any(Number));
  expect(Number(summary.monitor.averageValue)).toBeGreaterThanOrEqual(0);
  expect(summary.monitor.averageKind).toBe('measured');
  expect(summary.monitor.sceneObjects).toBe(2);

  expect(summary.analysis.backend).toBe(backend);
  expect(summary.analysis.bottlenecks).toBe(summary.analysis.bottleneckList);
  expect(summary.analysis.suggestions).toBe(summary.analysis.suggestionList);
  expect(summary.analysis.measuredMetrics).toBeGreaterThan(0);
  expect(summary.disposed).toBe(true);
}

test('runs the documented AI workflow on WebGPU when available', async ({ page }) => {
  const errors = await openWorkflow(page, false);
  const summary = await readSummary(page);
  test.skip(summary.backend !== 'webgpu', 'WebGPU is not available in this browser.');
  expectWorkflowResult(summary, 'webgpu');
  expect(errors).toEqual([]);
});

test('runs the documented AI workflow on WebGL2 when WebGPU is unavailable', async ({ page }) => {
  const errors = await openWorkflow(page, true);
  const summary = await readSummary(page);
  expect(summary.fallbackReason).toContain('WebGPU');
  expectWorkflowResult(summary, 'webgl2');
  expect(errors).toEqual([]);
});
