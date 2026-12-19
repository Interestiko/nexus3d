import { createNexus, diagnoseError, getLightingPreset, validateSceneDocument } from 'nexus3d';
import type {
  CapabilitiesSnapshot,
  Nexus,
  NexusScene,
  PerformanceAnalysisReport,
  PerformanceMonitorSnapshot,
  RegistrySnapshot,
  ResourceValidationReport,
  SceneChanges,
  SceneDocument,
  SceneInspection,
  SceneValidationReport,
  WarmUpReport,
} from 'nexus3d';

export interface AiWorkflowResult {
  readonly capabilities: CapabilitiesSnapshot;
  readonly diagnosticCode: string | null;
  readonly document: SceneDocument;
  readonly validation: SceneValidationReport;
  readonly inspection: SceneInspection;
  readonly registry: RegistrySnapshot;
  readonly resourceReport: ResourceValidationReport;
  readonly warmUp: WarmUpReport;
  readonly monitor: PerformanceMonitorSnapshot;
  readonly analysis: PerformanceAnalysisReport;
  readonly disposed: boolean;
}

export async function runAiWorkflow(canvas: HTMLCanvasElement | string): Promise<AiWorkflowResult> {
  const nx: Nexus = await createNexus({ canvas, backend: 'auto', gpuTiming: true });

  // 1. Discover runtime capabilities before building content.
  const capabilities: CapabilitiesSnapshot = nx.capabilities.snapshot();
  console.log(
    'Backend',
    nx.backend,
    'WebGPU',
    capabilities.backends.webgpu.status,
    'custom materials',
    capabilities.shaders.nodeMaterials.status,
    'restrictions',
    capabilities.restrictions.length,
  );

  // 2. Create a scene, then turn a real engine error into a structured diagnostic.
  const scene: NexusScene = nx.scenes.create({ name: 'AI workflow', background: '#0b1220' });
  let diagnosticCode: string | null = null;
  try {
    nx.renderFrame(0);
  } catch (error) {
    const diagnostic = diagnoseError(error, { backend: nx.backend });
    diagnosticCode = diagnostic.code;
    console.log(diagnostic.id, diagnostic.code, diagnostic.solutions[0]);
  }

  // 3. Build the scene from presets and validated materials.
  scene.cameras.add({ name: 'Main', fov: 45, position: [4, 3, 6], lookAt: [0, 1, 0] });
  const lighting = getLightingPreset('studio');
  scene.setEnvironment(lighting.environment);
  for (const light of lighting.lights) {
    scene.lights.add(light);
  }

  const texture = nx.textures.create({ type: 'checker', width: 64, height: 64, name: 'Checks' });
  const materialReport = nx.materials.validate({ preset: 'brushed-steel', map: texture });
  console.log('Material valid', materialReport.valid, 'presets', nx.materials.presets().length);

  const material = nx.materials.create({ name: 'Shell', map: texture, roughness: 0.4 });
  const cube = scene.objects.add({
    name: 'Cube',
    geometry: { type: 'box', width: 1.2, height: 1.2, depth: 1.2 },
    material,
    position: [0, 0.6, 0],
  });
  scene.objects.add({
    name: 'Floor',
    geometry: { type: 'plane', width: 12, height: 12 },
    material: { preset: 'rough-stone' },
    rotation: [-90, 0, 0],
    castShadow: false,
  });

  // 4. Serialize, validate, and change the live scene atomically.
  const document: SceneDocument = scene.serialize();
  const validation: SceneValidationReport = validateSceneDocument(document);
  const changes: SceneChanges = {
    background: '#111827',
    objects: {
      update: [{ id: cube.id, rotation: [0, 30, 0], position: [0.5, 0.6, 0] }],
    },
  };
  const modification = scene.apply(changes);
  console.log(
    'Valid',
    validation.valid,
    'changes',
    modification.backgroundChanged,
    modification.objects.updated.length,
  );

  // 5. Inspect the scene and check the live asset registry.
  const inspection: SceneInspection = scene.inspect();
  const registry: RegistrySnapshot = nx.registry.snapshot();
  const resourceReport: ResourceValidationReport = nx.registry.validate();
  console.log(
    'Objects',
    inspection.summary.objects,
    'registry entries',
    registry.counts.total,
    'resources valid',
    resourceReport.valid,
  );

  // 6. Warm up shaders, render a frame, and read performance data.
  const warmUp: WarmUpReport = await nx.performance.warmUp({ frames: 1, scene });
  nx.renderFrame(1 / 60);
  const monitor: PerformanceMonitorSnapshot = nx.performance.monitor({ scene });
  const analysis: PerformanceAnalysisReport = nx.performance.analyze({ scene });
  console.log(
    'First frame ms',
    warmUp.durationMs,
    'average ms',
    monitor.frame.averageMs.value,
    monitor.frame.averageMs.kind,
    'bottlenecks',
    analysis.summary.bottlenecks,
  );

  await nx.dispose();
  return {
    capabilities,
    diagnosticCode,
    document,
    validation,
    inspection,
    registry,
    resourceReport,
    warmUp,
    monitor,
    analysis,
    disposed: nx.disposed,
  };
}
