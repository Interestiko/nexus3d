import type { Backend } from '../core/types.js';
import type { EffectName, PipelineState } from '../pipeline/types.js';
import type { SceneInspection } from '../scene/document.js';
import type { GeometryOptions } from '../scene/types.js';
import type { NexusTexture } from '../textures/types.js';
import type {
  PerformanceAnalysisReport,
  PerformanceAnalysisSummary,
  PerformanceBottleneck,
  PerformanceBottleneckSeverity,
  PerformanceGpuTimingSnapshot,
  PerformanceMetric,
  PerformanceMonitorSnapshot,
  PerformanceState,
  PerformanceSuggestion,
  PerformanceSuggestionCode,
  PerformanceSuggestionPriority,
  PerformanceThresholdsState,
} from './types.js';

/** Renderer counters used to build monitoring metrics. */
export interface PerformanceRendererSnapshot {
  drawCalls: number;
  triangles: number;
  programs: number;
  geometries: number;
  textures: number;
  renderTargets: number;
  totalBytes: number;
}

/** CPU frame wall-time statistics used to build monitoring metrics. */
export interface PerformanceCpuSnapshot {
  samples: number;
  lastMs: number;
  averageMs: number;
}

/** Culling state of one world attached to the selected scene. */
export interface PerformanceWorldCullingState {
  readonly worldId: string;
  readonly worldName: string;
  readonly frustum: boolean;
  readonly occlusion: boolean;
  readonly totalSectors: number;
  readonly loadedSectors: number;
  readonly visibleSectors: number;
  readonly frustumCulledSectors: number;
  readonly occlusionCulledSectors: number;
}

/** Scene state selected for monitoring. */
export interface PerformanceSceneState {
  readonly sceneId: string;
  readonly sceneName: string;
  readonly inspection: SceneInspection;
}

/** Inputs for `buildPerformanceMonitorSnapshot()`. */
export interface PerformanceMonitorInput {
  backend: Backend;
  state: PerformanceState;
  renderer: PerformanceRendererSnapshot;
  cpu: PerformanceCpuSnapshot;
  gpuTiming: PerformanceGpuTimingSnapshot;
  pipeline: PipelineState;
  scene: PerformanceSceneState | null;
  textures: readonly NexusTexture[];
}

/** Inputs for `analyzePerformance()`. */
export interface PerformanceAnalysisInput {
  metrics: PerformanceMonitorSnapshot;
  pipeline: PipelineState;
  shadowsEnabled: boolean;
  adaptiveEnabled: boolean;
  dynamicResolutionEnabled: boolean;
  scene: PerformanceSceneState | null;
  worldCulling: readonly PerformanceWorldCullingState[];
  textures: readonly NexusTexture[];
  thresholds: PerformanceThresholdsState;
}

interface SuggestionDefinition {
  readonly priority: PerformanceSuggestionPriority;
  readonly title: string;
  readonly detail: string;
  readonly apis: readonly string[];
}

const SUGGESTION_DEFINITIONS: Readonly<Record<PerformanceSuggestionCode, SuggestionDefinition>> = {
  'enable-adaptive-quality': {
    priority: 'high',
    title: 'Enable adaptive quality',
    detail:
      'Enable adaptive quality so repeated slow frames lower the pipeline quality preset instead of staying above the frame target.',
    apis: ['nx.performance.configure'],
  },
  'enable-dynamic-resolution': {
    priority: 'high',
    title: 'Enable dynamic resolution',
    detail:
      'Enable dynamic resolution so render scale can drop when average frame time exceeds the target and recover when frames are fast again.',
    apis: ['nx.performance.configure'],
  },
  'reduce-quality': {
    priority: 'medium',
    title: 'Use a lower pipeline quality preset',
    detail:
      'Configure a lower pipeline quality preset to reduce internal render scale, shadow resolution, and post-effect work. Compare the result with nx.pipeline.measureCost().',
    apis: ['nx.pipeline.configure', 'nx.pipeline.measureCost'],
  },
  'reduce-post-effects': {
    priority: 'medium',
    title: 'Disable optional post effects',
    detail:
      'Disable post effects that are not needed for this scene. Screen-space GI, SSR, DOF, and AO have the highest per-frame cost.',
    apis: ['nx.pipeline.configure'],
  },
  'use-effect-fallback': {
    priority: 'medium',
    title: 'Use effect fallback paths',
    detail:
      'Request fallback implementations for enabled effects where the full path is not required. Fallback paths use fewer passes and simpler shaders.',
    apis: ['nx.pipeline.configure'],
  },
  'use-instancing': {
    priority: 'high',
    title: 'Draw repeated objects with instancing',
    detail:
      'Replace repeated visible objects that share geometry and material with world instancing to collapse their draw calls.',
    apis: ['nx.worlds.create', 'world.instancing.add'],
  },
  'use-batching': {
    priority: 'medium',
    title: 'Merge static repeated objects with batching',
    detail:
      'Merge static repeated objects that share geometry and material with world batching when per-object transforms are not needed.',
    apis: ['nx.worlds.create', 'world.batching.add'],
  },
  'enable-lod': {
    priority: 'medium',
    title: 'Enable LOD groups',
    detail:
      'Enable distance-based LOD switching for configured LOD groups, or add LOD groups for distant high-detail objects.',
    apis: ['scene.lods.add', 'lod.setEnabled'],
  },
  'enable-culling': {
    priority: 'medium',
    title: 'Enable world sector culling',
    detail:
      'Turn on frustum and occlusion culling with world.sectors.setCulling() so loaded sectors outside the camera view or behind registered occluders are not rendered. Add occluders with world.sectors.addOccluder() to hide sectors behind large blockers.',
    apis: ['world.sectors.setCulling', 'world.sectors.addOccluder'],
  },
  'reduce-geometry-detail': {
    priority: 'medium',
    title: 'Use lighter geometry for distant objects',
    detail:
      'Lower segment counts or add far LOD levels with fewer triangles. Keep the highest detail only where the camera can see it.',
    apis: ['scene.objects.add', 'scene.lods.add'],
  },
  'reduce-shadow-casters': {
    priority: 'high',
    title: 'Reduce shadow-casting lights',
    detail:
      'Turn off castShadow on lights that do not need dynamic shadows, or create the engine with shadows disabled when the scene can use baked or unlit lighting.',
    apis: ['scene.lights.add', 'createNexus'],
  },
  'reduce-shadow-map-size': {
    priority: 'medium',
    title: 'Reduce shadow-map resolution',
    detail:
      'Use smaller shadowMapSize values on shadow-casting lights, and turn off castShadow on objects whose shadows are not visible.',
    apis: ['scene.lights.add', 'scene.objects.add'],
  },
  'reduce-texture-size': {
    priority: 'medium',
    title: 'Use smaller textures',
    detail:
      'Use smaller source images or lower texture dimensions. Texture memory scales with width times height, so halving both axes uses one quarter of the memory.',
    apis: ['nx.textures.create', 'nx.textures.load'],
  },
  'reuse-materials': {
    priority: 'medium',
    title: 'Reuse materials',
    detail:
      'Share material handles between objects that use the same settings instead of creating one material per object. Shared materials also reduce shader variants and draw-call state changes.',
    apis: ['nx.materials.create', 'scene.objects.add'],
  },
  'trim-resource-caches': {
    priority: 'medium',
    title: 'Trim resource caches',
    detail:
      'Trim asset caches and pool free lists to release memory that is no longer needed.',
    apis: ['nx.performance.trimMemory'],
  },
  'release-unused-resources': {
    priority: 'medium',
    title: 'Release unused resources',
    detail:
      'Dispose scene objects, textures, and custom materials that are no longer used so their GPU memory is released.',
    apis: ['scene.objects.remove', 'texture.dispose', 'nx.materials.disposeCustom'],
  },
  'measure-effect-cost': {
    priority: 'low',
    title: 'Measure effect cost before changing settings',
    detail:
      'Measure each pipeline effect and its fallback path to find which effects actually cost time in this scene before disabling them.',
    apis: ['nx.pipeline.measureCost'],
  },
};

const FALLBACK_EFFECTS: readonly Exclude<EffectName, 'particles'>[] = [
  'ao',
  'ssr',
  'gi',
  'contactShadows',
  'fog',
  'bloom',
  'dof',
  'colorGrading',
  'antiAliasing',
];

const VERTEX_BYTES = 32;
const INDEX_BYTES = 2;
const BYTES_PER_PIXEL_RGBA8 = 4;
const MIPMAP_FACTOR = 4 / 3;

function measured(value: number, unit: PerformanceMetric['unit'], source: string): PerformanceMetric {
  return { value, kind: 'measured', unit, source };
}

function estimated(value: number, unit: PerformanceMetric['unit'], source: string): PerformanceMetric {
  return { value, kind: 'estimated', unit, source };
}

function unavailable(unit: PerformanceMetric['unit'], source: string): PerformanceMetric {
  return { value: null, kind: 'unavailable', unit, source };
}

function fallbackEffects(pipeline: PipelineState): readonly Exclude<EffectName, 'particles'>[] {
  return FALLBACK_EFFECTS.filter((name) => pipeline[name].fallbackActive);
}

function geometryBufferBytes(geometry: GeometryOptions): number {
  if (geometry.type === 'box') {
    return 24 * VERTEX_BYTES + 36 * INDEX_BYTES;
  }
  if (geometry.type === 'sphere') {
    const widthSegments = geometry.widthSegments ?? 32;
    const heightSegments = geometry.heightSegments ?? 16;
    const vertices = (widthSegments + 1) * (heightSegments + 1);
    const indices = widthSegments * heightSegments * 6;
    return vertices * VERTEX_BYTES + indices * INDEX_BYTES;
  }
  const widthSegments = geometry.widthSegments ?? 1;
  const heightSegments = geometry.heightSegments ?? 1;
  const vertices = (widthSegments + 1) * (heightSegments + 1);
  const indices = widthSegments * heightSegments * 6;
  return vertices * VERTEX_BYTES + indices * INDEX_BYTES;
}

function estimateGeometryBytes(inspection: SceneInspection): number {
  let total = 0;
  for (const object of inspection.objects) {
    total += geometryBufferBytes(object.geometry);
  }
  return total;
}

function estimateTextureBytes(textures: readonly NexusTexture[]): number {
  let total = 0;
  for (const texture of textures) {
    if (texture.disposed) continue;
    total += texture.width * texture.height * BYTES_PER_PIXEL_RGBA8 * MIPMAP_FACTOR;
  }
  return Math.round(total);
}

/** Builds the public monitoring snapshot from engine state. Read-only. */
export function buildPerformanceMonitorSnapshot(input: PerformanceMonitorInput): PerformanceMonitorSnapshot {
  const { state, renderer, cpu, gpuTiming, pipeline, scene, textures } = input;
  const frameSource = 'Nexus.renderFrame frame timing';
  const framesAvailable = state.frame.samples > 0;
  const frame = {
    samples: state.frame.samples,
    fps: framesAvailable
      ? measured(state.frame.fps, 'fps', frameSource)
      : unavailable('fps', 'No rendered frame samples. Render a frame first.'),
    averageMs: framesAvailable
      ? measured(state.frame.averageMs, 'ms', frameSource)
      : unavailable('ms', 'No rendered frame samples. Render a frame first.'),
    minMs: framesAvailable
      ? measured(state.frame.minMs, 'ms', frameSource)
      : unavailable('ms', 'No rendered frame samples. Render a frame first.'),
    maxMs: framesAvailable
      ? measured(state.frame.maxMs, 'ms', frameSource)
      : unavailable('ms', 'No rendered frame samples. Render a frame first.'),
    p95Ms: framesAvailable
      ? measured(state.frame.p95Ms, 'ms', frameSource)
      : unavailable('ms', 'No rendered frame samples. Render a frame first.'),
    emaMs: framesAvailable
      ? measured(state.frame.emaMs, 'ms', frameSource)
      : unavailable('ms', 'No rendered frame samples. Render a frame first.'),
    cpuLastMs:
      cpu.samples > 0
        ? measured(cpu.lastMs, 'ms', 'Wall-clock time of Nexus.renderFrame on the CPU')
        : unavailable('ms', 'No rendered frame samples. Render a frame first.'),
    cpuAverageMs:
      cpu.samples > 0
        ? measured(cpu.averageMs, 'ms', 'Wall-clock time of Nexus.renderFrame on the CPU')
        : unavailable('ms', 'No rendered frame samples. Render a frame first.'),
    gpuMs: gpuTiming.available && gpuTiming.lastMs !== null && gpuTiming.source !== 'none'
      ? measured(gpuTiming.lastMs, 'ms', `Resolved GPU timestamp query (${gpuTiming.source})`)
      : unavailable('ms', gpuTiming.reason),
  };

  const sceneSource = 'Selected scene inspection';
  const noScene = 'No selected scene. Pass a scene or activate one.';
  const inspection = scene === null ? null : scene.inspection;
  const sceneMetrics = {
    sceneId: scene === null ? null : scene.sceneId,
    sceneName: scene === null ? null : scene.sceneName,
    objects: inspection === null
      ? unavailable('count', noScene)
      : measured(inspection.objects.length, 'count', sceneSource),
    visibleObjects: inspection === null
      ? unavailable('count', noScene)
      : measured(inspection.objects.filter((object) => object.visible).length, 'count', sceneSource),
    shadowCastingObjects: inspection === null
      ? unavailable('count', noScene)
      : measured(inspection.objects.filter((object) => object.castShadow).length, 'count', sceneSource),
    instances: inspection === null
      ? unavailable('count', noScene)
      : measured(inspection.instances.length, 'count', sceneSource),
    lights: inspection === null
      ? unavailable('count', noScene)
      : measured(inspection.lights.length, 'count', sceneSource),
    shadowLights: inspection === null
      ? unavailable('count', noScene)
      : measured(
          inspection.lights.filter((light) => light.castShadow === true).length,
          'count',
          sceneSource,
        ),
    lodGroups: inspection === null
      ? unavailable('count', noScene)
      : measured(inspection.lods.length, 'count', sceneSource),
    particles: inspection === null
      ? unavailable('count', noScene)
      : measured(inspection.particles.length, 'count', sceneSource),
  };

  const rendererSource = 'Three.js renderer.info for the last rendered frame, including scene, shadow, and effect passes';
  const rendering = {
    drawCalls: measured(renderer.drawCalls, 'count', rendererSource),
    triangles: measured(renderer.triangles, 'count', rendererSource),
    geometries: measured(renderer.geometries, 'count', rendererSource),
    textures: measured(renderer.textures, 'count', rendererSource),
    programs: measured(renderer.programs, 'count', rendererSource),
    renderTargets: measured(renderer.renderTargets, 'count', rendererSource),
    quality: pipeline.quality,
    enabledEffects: pipeline.effects.slice(),
    fallbackEffects: fallbackEffects(pipeline),
  };

  const memory = {
    rendererBytes: estimated(
      state.memory.rendererBytes,
      'bytes',
      'Three.js renderer.info.memory.total estimate',
    ),
    textureBytes: estimated(
      estimateTextureBytes(textures),
      'bytes',
      'Live nx.textures dimensions only (excludes asset textures and render targets): width * height * 4 bytes (RGBA8) * 4/3 mipmap factor',
    ),
    geometryBytes: inspection === null
      ? unavailable(
          'bytes',
          'No selected scene. Geometry memory is estimated from built-in geometry buffers in a selected scene.',
        )
      : estimated(
          estimateGeometryBytes(inspection),
          'bytes',
          'Built-in geometry vertex and index buffers of selected scene objects (32 bytes per vertex, 2 bytes per index)',
        ),
    assetCacheBytes: measured(state.memory.cacheBytes, 'bytes', 'Asset download cache'),
    poolBytes: estimated(
      state.memory.poolBytes,
      'bytes',
      'Pool free-list size multiplied by configured itemBytes',
    ),
    totalBytes: estimated(
      state.memory.usedBytes,
      'bytes',
      'Renderer memory estimate plus asset cache plus pool bytes',
    ),
  };

  return {
    backend: input.backend,
    frame,
    scene: sceneMetrics,
    rendering,
    memory,
    gpuTiming,
  };
}

function collectMetrics(metrics: PerformanceMonitorSnapshot): PerformanceMetric[] {
  return [
    metrics.frame.fps,
    metrics.frame.averageMs,
    metrics.frame.minMs,
    metrics.frame.maxMs,
    metrics.frame.p95Ms,
    metrics.frame.emaMs,
    metrics.frame.cpuLastMs,
    metrics.frame.cpuAverageMs,
    metrics.frame.gpuMs,
    metrics.scene.objects,
    metrics.scene.visibleObjects,
    metrics.scene.shadowCastingObjects,
    metrics.scene.instances,
    metrics.scene.lights,
    metrics.scene.shadowLights,
    metrics.scene.lodGroups,
    metrics.scene.particles,
    metrics.rendering.drawCalls,
    metrics.rendering.triangles,
    metrics.rendering.geometries,
    metrics.rendering.textures,
    metrics.rendering.programs,
    metrics.rendering.renderTargets,
    metrics.memory.rendererBytes,
    metrics.memory.textureBytes,
    metrics.memory.geometryBytes,
    metrics.memory.assetCacheBytes,
    metrics.memory.poolBytes,
    metrics.memory.totalBytes,
  ];
}

function severityFor(overrun: number): PerformanceBottleneckSeverity {
  return overrun > 2 ? 'critical' : 'warning';
}

function createSuggestion(code: PerformanceSuggestionCode): PerformanceSuggestion {
  const definition = SUGGESTION_DEFINITIONS[code];
  return {
    code,
    priority: definition.priority,
    title: definition.title,
    detail: definition.detail,
    apis: definition.apis.slice(),
    automatic: false,
  };
}

interface RepeatedGroup {
  readonly key: string;
  count: number;
  readonly ids: string[];
  readonly geometry: GeometryOptions;
  readonly materialId: string;
  readonly materialName: string;
}

function findRepeatedGroups(
  inspection: SceneInspection,
  limit: number,
): RepeatedGroup[] {
  const groups = new Map<string, RepeatedGroup>();
  for (const object of inspection.objects) {
    if (!object.visible || object.lodId !== null) continue;
    const key = `${JSON.stringify(object.geometry)}|${object.materialId}`;
    const existing = groups.get(key);
    if (existing === undefined) {
      groups.set(key, {
        key,
        count: 1,
        ids: [object.id],
        geometry: object.geometry,
        materialId: object.materialId,
        materialName: object.materialName,
      });
      continue;
    }
    existing.count += 1;
    existing.ids.push(object.id);
  }
  return [...groups.values()]
    .filter((group) => group.count >= limit)
    .sort((left, right) => right.count - left.count || left.key.localeCompare(right.key));
}

function materialNamesById(inspection: SceneInspection): Map<string, string> {
  const names = new Map<string, string>();
  for (const material of inspection.resources.materials) {
    names.set(material.id, material.name);
  }
  return names;
}

function visibleMaterialUsage(inspection: SceneInspection): Map<string, number> {
  const counts = new Map<string, number>();
  for (const object of inspection.objects) {
    if (!object.visible) continue;
    counts.set(object.materialId, (counts.get(object.materialId) ?? 0) + 1);
  }
  return counts;
}

function summarize(
  bottlenecks: readonly PerformanceBottleneck[],
  suggestions: readonly PerformanceSuggestion[],
  metrics: PerformanceMonitorSnapshot,
): PerformanceAnalysisSummary {
  let warnings = 0;
  let critical = 0;
  for (const bottleneck of bottlenecks) {
    if (bottleneck.severity === 'critical') critical += 1;
    else warnings += 1;
  }
  let measuredMetrics = 0;
  let estimatedMetrics = 0;
  let unavailableMetrics = 0;
  for (const metric of collectMetrics(metrics)) {
    if (metric.kind === 'measured') measuredMetrics += 1;
    else if (metric.kind === 'estimated') estimatedMetrics += 1;
    else unavailableMetrics += 1;
  }
  const highestSeverity: PerformanceBottleneckSeverity | null =
    critical > 0 ? 'critical' : warnings > 0 ? 'warning' : null;
  return {
    bottlenecks: bottlenecks.length,
    suggestions: suggestions.length,
    warnings,
    critical,
    highestSeverity,
    measuredMetrics,
    estimatedMetrics,
    unavailableMetrics,
  };
}

/** Detects bottlenecks and builds actionable suggestions from a monitoring snapshot. Read-only. */
export function analyzePerformance(input: PerformanceAnalysisInput): PerformanceAnalysisReport {
  const {
    metrics,
    pipeline,
    shadowsEnabled,
    adaptiveEnabled,
    dynamicResolutionEnabled,
    scene,
    worldCulling,
    textures,
    thresholds,
  } = input;
  const inspection = scene === null ? null : scene.inspection;
  const bottlenecks: PerformanceBottleneck[] = [];
  const push = (
    bottleneck: Omit<PerformanceBottleneck, 'severity'> & { severity: PerformanceBottleneckSeverity },
  ): void => {
    bottlenecks.push(bottleneck);
  };

  const frameAverage = metrics.frame.averageMs.value;
  if (
    metrics.frame.samples > 0 &&
    thresholds.frameMs > 0 &&
    frameAverage !== null &&
    frameAverage > thresholds.frameMs
  ) {
    const frameSuggestions: PerformanceSuggestionCode[] = [];
    if (!adaptiveEnabled) frameSuggestions.push('enable-adaptive-quality');
    if (!dynamicResolutionEnabled) frameSuggestions.push('enable-dynamic-resolution');
    frameSuggestions.push('measure-effect-cost');
    push({
      code: 'frame-time-high',
      severity: severityFor(frameAverage / thresholds.frameMs),
      summary: `Average frame time ${frameAverage.toFixed(2)} ms exceeds the ${thresholds.frameMs} ms target.`,
      detail:
        'Sustained frame times above the target reduce responsiveness. Compare CPU wall time, GPU time when enabled, draw calls, triangles, and effect state to find the limiting cost.',
      evidence: {
        averageMs: frameAverage,
        p95Ms: metrics.frame.p95Ms.value,
        maxMs: metrics.frame.maxMs.value,
        targetMs: thresholds.frameMs,
        cpuAverageMs: metrics.frame.cpuAverageMs.value,
        gpuMs: metrics.frame.gpuMs.value,
      },
      suggestionCodes: frameSuggestions,
    });
  }

  const drawCalls = metrics.rendering.drawCalls.value ?? 0;
  if (thresholds.drawCalls > 0 && drawCalls > thresholds.drawCalls) {
    push({
      code: 'excessive-draw-calls',
      severity: severityFor(drawCalls / thresholds.drawCalls),
      summary: `The last frame used ${drawCalls} draw calls, above the limit of ${thresholds.drawCalls}.`,
      detail:
        'Each visible object and shadow pass adds draw calls. Repeated meshes in one world can use instancing or batching to reduce CPU and validation overhead.',
      evidence: {
        drawCalls,
        limit: thresholds.drawCalls,
        objects: metrics.scene.objects.value,
        visibleObjects: metrics.scene.visibleObjects.value,
        shadowLights: metrics.scene.shadowLights.value,
      },
      suggestionCodes: ['use-instancing', 'use-batching'],
    });
  }

  const triangles = metrics.rendering.triangles.value ?? 0;
  if (thresholds.triangles > 0 && triangles > thresholds.triangles) {
    push({
      code: 'excessive-triangles',
      severity: severityFor(triangles / thresholds.triangles),
      summary: `The last frame rendered ${triangles} triangles, above the limit of ${thresholds.triangles}.`,
      detail:
        'Triangle count grows with segment counts and with objects that stay visible at a distance. Lower-detail far LOD levels and simpler geometry reduce vertex and raster work.',
      evidence: {
        triangles,
        limit: thresholds.triangles,
        objects: metrics.scene.objects.value,
        geometries: metrics.rendering.geometries.value,
      },
      suggestionCodes: ['enable-lod', 'reduce-geometry-detail'],
    });
  }

  if (inspection !== null && thresholds.unbatchedObjects > 0) {
    const repeated = findRepeatedGroups(inspection, thresholds.unbatchedObjects);
    const largest = repeated[0];
    if (largest !== undefined) {
      const totalRepeatedObjects = repeated.reduce((sum, group) => sum + group.count, 0);
      push({
        code: 'unbatched-repeated-objects',
        severity: 'warning',
        summary: `${largest.count} visible objects share geometry and material "${largest.materialName}" without instancing or batching.`,
        detail:
          'Repeated visible objects with the same geometry and material can be drawn with instancing or merged with batching in a Nexus world. LOD-managed objects are excluded from this check.',
        evidence: {
          groups: repeated.length,
          largestGroup: largest.count,
          totalRepeatedObjects,
          limit: thresholds.unbatchedObjects,
          geometryType: largest.geometry.type,
          materialName: largest.materialName,
          objectIds: largest.ids.slice(0, 12),
        },
        suggestionCodes: ['use-instancing', 'use-batching'],
      });
    }
  }

  if (inspection !== null) {
    const disabledLods = inspection.lods.filter((lod) => !lod.enabled);
    if (disabledLods.length > 0) {
      push({
        code: 'disabled-lod-groups',
        severity: 'warning',
        summary: `${disabledLods.length} LOD ${disabledLods.length === 1 ? 'group is' : 'groups are'} disabled.`,
        detail:
          'Disabled LOD groups keep their nearest detail level visible at every distance. Enable them when objects move away from the camera.',
        evidence: {
          disabledGroups: disabledLods.length,
          totalGroups: inspection.lods.length,
          groupNames: disabledLods.map((lod) => lod.name).slice(0, 12),
          groupIds: disabledLods.map((lod) => lod.id).slice(0, 12),
        },
        suggestionCodes: ['enable-lod'],
      });
    }
  }

  const disabledCulling = worldCulling.filter((world) => !world.frustum || !world.occlusion);
  if (disabledCulling.length > 0) {
    const frustumDisabled = disabledCulling.filter((world) => !world.frustum).length;
    const occlusionDisabled = disabledCulling.filter((world) => !world.occlusion).length;
    const loadedSectors = disabledCulling.reduce((sum, world) => sum + world.loadedSectors, 0);
    const visibleSectors = disabledCulling.reduce((sum, world) => sum + world.visibleSectors, 0);
    const modes: string[] = [];
    if (frustumDisabled > 0) modes.push('frustum');
    if (occlusionDisabled > 0) modes.push('occlusion');
    push({
      code: 'unnecessary-object-rendering',
      severity: 'warning',
      summary: `${disabledCulling.length} world ${disabledCulling.length === 1 ? 'runs' : 'run'} with ${modes.join(' and ')} culling disabled.`,
      detail:
        'Loaded world sectors outside the camera frustum or hidden behind registered occluders are still rendered when sector culling is disabled. Enable culling and register occluders to reduce unnecessary rendering.',
      evidence: {
        worlds: disabledCulling.length,
        worldNames: disabledCulling.map((world) => world.worldName).slice(0, 12),
        frustumCullingDisabled: frustumDisabled,
        occlusionCullingDisabled: occlusionDisabled,
        loadedSectors,
        visibleSectors,
        frustumCulledSectors: disabledCulling.reduce((sum, world) => sum + world.frustumCulledSectors, 0),
        occlusionCulledSectors: disabledCulling.reduce((sum, world) => sum + world.occlusionCulledSectors, 0),
      },
      suggestionCodes: ['enable-culling'],
    });
  }

  if (shadowsEnabled && inspection !== null) {
    const shadowLights = inspection.lights.filter(
      (light) => light.castShadow === true && (light.type === 'directional' || light.type === 'point' || light.type === 'spot'),
    );
    const shadowMapPixels = shadowLights.reduce((sum, light) => {
      const size = light.shadowMapSize ?? 1024;
      return sum + size * size;
    }, 0);
    const tooManyLights = thresholds.shadowLights > 0 && shadowLights.length > thresholds.shadowLights;
    const tooManyPixels =
      thresholds.shadowMapPixels > 0 && shadowMapPixels > thresholds.shadowMapPixels;
    if (tooManyLights || tooManyPixels) {
      const suggestionCodes: PerformanceSuggestionCode[] = [];
      if (tooManyLights) suggestionCodes.push('reduce-shadow-casters');
      suggestionCodes.push('reduce-shadow-map-size');
      push({
        code: 'excessive-shadow-rendering',
        severity: 'warning',
        summary:
          shadowLights.length > 0
            ? `${shadowLights.length} shadow-casting lights use ${shadowMapPixels} shadow-map pixels.`
            : 'Shadow rendering is configured above the enabled limit.',
        detail:
          'Every shadow-casting light renders its casters into shadow maps. Fewer shadow lights, smaller maps, and fewer casters reduce shadow-pass draw calls and fill cost.',
        evidence: {
          shadowLights: shadowLights.length,
          shadowLightLimit: thresholds.shadowLights,
          shadowMapPixels,
          shadowMapPixelLimit: thresholds.shadowMapPixels,
          shadowCastingObjects: metrics.scene.shadowCastingObjects.value ?? 0,
        },
        suggestionCodes,
      });
    }
  }

  const effects = pipeline.effects.slice();
  if (thresholds.effects > 0 && effects.length >= thresholds.effects) {
    const allFallbacksActive =
      effects.length > 0 && effects.every((name) => pipeline[name].fallbackActive);
    const shaderSuggestions: PerformanceSuggestionCode[] = ['measure-effect-cost'];
    if (!allFallbacksActive) shaderSuggestions.push('use-effect-fallback');
    if (pipeline.quality !== 'low') shaderSuggestions.push('reduce-quality');
    shaderSuggestions.push('reduce-post-effects');
    push({
      code: 'expensive-shader-configuration',
      severity: 'warning',
      summary: `${pipeline.quality[0]?.toUpperCase() ?? ''}${pipeline.quality.slice(1)} quality with ${effects.length} enabled effects can make fragment shaders expensive.`,
      detail:
        'Several enabled post effects at this quality preset increase shader work and render-target passes. Measure effect cost, use fallback paths, or lower quality before disabling effects blindly.',
      evidence: {
        quality: pipeline.quality,
        effectCount: effects.length,
        limit: thresholds.effects,
        enabledEffects: effects,
        fallbackEffects: fallbackEffects(pipeline),
        allFallbacksActive,
        renderScale: pipeline.renderScale,
      },
      suggestionCodes: shaderSuggestions,
    });
  }

  const largeTextureSize = thresholds.largeTextureSize;
  if (largeTextureSize > 0) {
    const largeTextures = textures
      .filter((texture) => !texture.disposed && Math.max(texture.width, texture.height) >= largeTextureSize)
      .sort(
        (left, right) =>
          Math.max(right.width, right.height) - Math.max(left.width, left.height) ||
          left.name.localeCompare(right.name) ||
          left.id.localeCompare(right.id),
      );
    if (largeTextures.length > 0) {
      const largestPixels = largeTextures.reduce(
        (max, texture) => Math.max(max, texture.width * texture.height),
        0,
      );
      push({
        code: 'large-textures',
        severity: 'warning',
        summary: `${largeTextures.length} live ${largeTextures.length === 1 ? 'texture has' : 'textures have'} a dimension of at least ${largeTextureSize} pixels.`,
        detail:
          'Large textures cost GPU memory and cache bandwidth. Use smaller source images or lower texture dimensions where fine detail is not visible.',
        evidence: {
          count: largeTextures.length,
          limit: largeTextureSize,
          largestPixels,
          textureNames: largeTextures.map((texture) => `${texture.name} ${texture.width}x${texture.height}`).slice(0, 12),
          textureIds: largeTextures.map((texture) => texture.id).slice(0, 12),
        },
        suggestionCodes: ['reduce-texture-size'],
      });
    }
  }

  const totalBytes = metrics.memory.totalBytes.value ?? 0;
  if (thresholds.memoryBytes > 0 && totalBytes > thresholds.memoryBytes) {
    push({
      code: 'excessive-resource-allocation',
      severity: severityFor(totalBytes / thresholds.memoryBytes),
      summary: `Estimated memory use ${totalBytes} bytes is above the limit of ${thresholds.memoryBytes} bytes.`,
      detail:
        'Total memory combines the renderer estimate, asset cache, and pool storage. Trim caches and release objects, textures, and materials that are no longer used; the memory values are estimates.',
      evidence: {
        totalBytes,
        limitBytes: thresholds.memoryBytes,
        rendererBytes: metrics.memory.rendererBytes.value,
        textureBytes: metrics.memory.textureBytes.value,
        geometryBytes: metrics.memory.geometryBytes.value,
        assetCacheBytes: metrics.memory.assetCacheBytes.value,
        poolBytes: metrics.memory.poolBytes.value,
        programs: metrics.rendering.programs.value,
        renderTargets: metrics.rendering.renderTargets.value,
      },
      suggestionCodes: ['trim-resource-caches', 'release-unused-resources'],
    });
  }

  if (inspection !== null && thresholds.singleUseMaterials > 0) {
    const usage = visibleMaterialUsage(inspection);
    const names = materialNamesById(inspection);
    const singleUseIds = [...usage.entries()]
      .filter(([, count]) => count === 1)
      .map(([id]) => id);
    if (singleUseIds.length >= thresholds.singleUseMaterials) {
      const materialNames = singleUseIds
        .map((id) => [...inspection.objects].find((object) => object.materialId === id)?.materialName ?? names.get(id) ?? id)
        .sort((left, right) => left.localeCompare(right));
      push({
        code: 'unnecessary-material-changes',
        severity: 'warning',
        summary: `${singleUseIds.length} visible objects use materials that no other visible object shares.`,
        detail:
          'Single-use materials add shader variants and state changes. Objects with matching settings can share one material handle.',
        evidence: {
          singleUseMaterials: singleUseIds.length,
          uniqueVisibleMaterials: usage.size,
          limit: thresholds.singleUseMaterials,
          materialNames: materialNames.slice(0, 12),
        },
        suggestionCodes: ['reuse-materials'],
      });
    }
  }

  const suggestionCodes: PerformanceSuggestionCode[] = [];
  for (const bottleneck of bottlenecks) {
    for (const code of bottleneck.suggestionCodes) {
      if (!suggestionCodes.includes(code)) suggestionCodes.push(code);
    }
  }
  const suggestions = suggestionCodes.map(createSuggestion);
  return {
    backend: metrics.backend,
    quality: pipeline.quality,
    sceneId: metrics.scene.sceneId,
    metrics,
    thresholds: { ...thresholds },
    bottlenecks,
    suggestions,
    summary: summarize(bottlenecks, suggestions, metrics),
  };
}
