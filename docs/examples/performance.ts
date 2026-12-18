import type {
  AdaptiveQualityOptions,
  AdaptiveQualityState,
  BatchLodLevel,
  DynamicResolutionOptions,
  DynamicResolutionState,
  LodLevel,
  LodManagerApi,
  LodOptions,
  LodState,
  Nexus,
  NexusLod,
  NexusPool,
  NexusScene,
  PerformanceAction,
  PerformanceAnalysisOptions,
  PerformanceAnalysisReport,
  PerformanceAnalysisSummary,
  PerformanceApi,
  PerformanceBottleneck,
  PerformanceBottleneckCode,
  PerformanceBottleneckSeverity,
  PerformanceBudgetOptions,
  PerformanceBudgetState,
  PerformanceBudgetStatus,
  PerformanceBudgetValues,
  PerformanceBudgetViolations,
  PerformanceCounters,
  PerformanceEvidenceValue,
  PerformanceFrameStats,
  PerformanceGpuTimingSnapshot,
  PerformanceMemoryState,
  PerformanceMetric,
  PerformanceMetricKind,
  PerformanceMonitorFrame,
  PerformanceMonitorMemory,
  PerformanceMonitorOptions,
  PerformanceMonitorRendering,
  PerformanceMonitorScene,
  PerformanceMonitorSnapshot,
  PerformanceOptions,
  PerformanceState,
  PerformanceSuggestion,
  PerformanceSuggestionCode,
  PerformanceSuggestionPriority,
  PerformanceThresholds,
  PerformanceThresholdsState,
  PerformanceWarmUpState,
  PoolManagerApi,
  PoolManagerSnapshot,
  PoolOptions,
  PoolSnapshot,
  WarmUpOptions,
  WarmUpReport,
} from 'nexus3d';

export async function configurePerformance(nx: Nexus, scene: NexusScene): Promise<WarmUpReport> {
  const performance: PerformanceApi = nx.performance;
  const budget: PerformanceBudgetOptions = {
    frameMs: 16.67,
    drawCalls: 400,
    triangles: 500000,
    memoryBytes: 256 * 1024 * 1024,
  };
  const adaptive: AdaptiveQualityOptions = {
    enabled: true,
    targetFrameMs: 16.67,
    minQuality: 'low',
    maxQuality: 'high',
    hysteresis: 0.1,
    downshiftFrames: 30,
    upshiftFrames: 90,
    cooldownFrames: 30,
  };
  const dynamicResolution: DynamicResolutionOptions = {
    enabled: true,
    targetFrameMs: 16.67,
    minScale: 0.5,
    maxScale: 1,
    step: 0.05,
    hysteresis: 0.1,
    downshiftFrames: 20,
    upshiftFrames: 60,
    cooldownFrames: 20,
  };
  const options: PerformanceOptions = { budget, adaptive, dynamicResolution };
  performance.configure(options);

  const action: PerformanceAction = 'none';
  console.log(action);
  nx.on('budget', (payload) => {
    const actual: PerformanceBudgetValues = payload.actual;
    const limits: PerformanceBudgetState = payload.budget;
    const violations: PerformanceBudgetViolations = payload.violations;
    console.log(payload.frame, actual.frameMs, limits.frameMs, violations.frameMs, payload.action);
  });
  nx.on('qualitychange', (payload) => {
    console.log(
      payload.action,
      payload.previousQuality,
      payload.quality,
      payload.previousScale,
      payload.scale,
      payload.pixelRatio,
    );
  });

  const poolOptions: PoolOptions<{ x: number; y: number; z: number }> = {
    name: 'vectors',
    create: () => ({ x: 0, y: 0, z: 0 }),
    reset: (item) => {
      item.x = 0;
      item.y = 0;
      item.z = 0;
    },
    maxSize: 256,
    initialSize: 16,
    itemBytes: 24,
  };
  const pools: PoolManagerApi = performance.pools;
  const pool: NexusPool<{ x: number; y: number; z: number }> = pools.create(poolOptions);
  const item = pool.acquire();
  item.x = 3;
  pool.release(item);
  const poolSnapshot: PoolSnapshot = pool.snapshot();
  const poolManagerSnapshot: PoolManagerSnapshot = pools.snapshot();
  console.log(
    pool.id,
    pool.name,
    pool.maxSize,
    pool.available,
    pool.inUse,
    pool.created,
    pool.acquired,
    pool.released,
    pool.reused,
    pool.dropped,
    pool.trimmed,
    pool.bytes,
    pool.disposed,
  );
  console.log(
    poolSnapshot.available,
    poolManagerSnapshot.pools,
    pools.list().length,
    pools.trimAll(),
  );

  const near = scene.objects.add({ geometry: { type: 'sphere', widthSegments: 24, heightSegments: 12 } });
  const far = scene.objects.add({ geometry: { type: 'box' } });
  const levels: LodLevel[] = [
    { distance: 12, object: near },
    { distance: 30, object: far },
  ];
  const lodOptions: LodOptions = {
    name: 'Tree',
    levels,
    distanceScale: 1,
    hysteresis: 0.1,
    enabled: true,
  };
  const lods: LodManagerApi = scene.lods;
  const lod: NexusLod = lods.add(lodOptions);
  lod.setDistanceScale(1.2).setEnabled(true);
  const lodState: LodState = lod.snapshot();
  console.log(
    lod.id,
    lod.name,
    lod.levelCount,
    lod.activeLevel,
    lod.enabled,
    lodState.lastDistance,
    lods.list().length,
    lods.snapshot().length,
  );
  lod.dispose();

  const world = nx.worlds.create(scene, { streaming: { enabled: false } });
  const batchLod: BatchLodLevel = {
    distance: 40,
    parts: [{ geometry: 'box', position: [0, 0, 0] }],
  };
  const batch = world.batching.add({
    name: 'LOD batch',
    parts: [
      { geometry: 'box', position: [-1, 0, 0] },
      { geometry: 'box', position: [1, 0, 0] },
    ],
    lod: [batchLod],
  });
  console.log(batch.levelCount, batch.activeLevel, world.batching.snapshot().lodBatches);
  batch.dispose();
  world.dispose();

  const warmUpOptions: WarmUpOptions = { frames: 2, materials: true, pipeline: true, scene };
  const report: WarmUpReport = await performance.warmUp(warmUpOptions);
  console.log(
    report.backend,
    report.frames,
    report.durationMs,
    report.materials?.compiled,
    report.programsBefore,
    report.programsAfter,
    report.programsAdded,
    report.geometries,
    report.textures,
    report.renderTargets,
    report.totalBytes,
  );

  const state: PerformanceState = performance.snapshot();
  const budgetStatus: PerformanceBudgetStatus = state.budget;
  const adaptiveState: AdaptiveQualityState = state.adaptive;
  const dynamicState: DynamicResolutionState = state.dynamicResolution;
  const frame: PerformanceFrameStats = state.frame;
  const memory: PerformanceMemoryState = state.memory;
  const warmUp: PerformanceWarmUpState = state.warmUp;
  const counters: PerformanceCounters = state.counters;
  console.log(
    budgetStatus.withinBudget,
    budgetStatus.actual.frameMs,
    budgetStatus.budget.frameMs,
    adaptiveState.enabled,
    adaptiveState.quality,
    adaptiveState.qualityChanges,
    adaptiveState.lastAction,
    dynamicState.scale,
    dynamicState.effectivePixelRatio,
    dynamicState.resolutionChanges,
    frame.samples,
    frame.averageMs,
    frame.minMs,
    frame.maxMs,
    frame.p95Ms,
    frame.emaMs,
    frame.fps,
    memory.usedBytes,
    memory.limitBytes,
    memory.overBudget,
    memory.rendererBytes,
    memory.cacheBytes,
    memory.poolBytes,
    memory.trims,
    memory.freedBytes,
    warmUp.runs,
    warmUp.lastDurationMs,
    warmUp.lastProgramsAdded,
    warmUp.lastFrames,
    counters.frames,
    counters.budgetViolations,
    counters.qualityChanges,
    counters.resolutionChanges,
    counters.memoryTrims,
    counters.warmUps,
  );
  const monitorOptions: PerformanceMonitorOptions = { scene };
  const monitor: PerformanceMonitorSnapshot = performance.monitor(monitorOptions);
  const monitorFrame: PerformanceMonitorFrame = monitor.frame;
  const monitorScene: PerformanceMonitorScene = monitor.scene;
  const monitorRendering: PerformanceMonitorRendering = monitor.rendering;
  const monitorMemory: PerformanceMonitorMemory = monitor.memory;
  const gpuTiming: PerformanceGpuTimingSnapshot = monitor.gpuTiming;
  const metric: PerformanceMetric = monitorFrame.averageMs;
  const metricKind: PerformanceMetricKind = metric.kind;
  console.log(
    monitor.backend,
    monitorFrame.samples,
    metric.value,
    metric.unit,
    metric.source,
    metricKind,
    monitorScene.sceneId,
    monitorScene.objects.value,
    monitorRendering.drawCalls.value,
    monitorRendering.quality,
    monitorRendering.enabledEffects.length,
    monitorRendering.fallbackEffects.length,
    monitorMemory.totalBytes.value,
    monitorMemory.textureBytes.kind,
    monitorMemory.geometryBytes.kind,
    gpuTiming.requested,
    gpuTiming.available,
    gpuTiming.reason,
  );

  const thresholds: PerformanceThresholds = {
    frameMs: 16.67,
    drawCalls: 400,
    triangles: 500000,
    shadowLights: 2,
    shadowMapPixels: 4194304,
    effects: 4,
    largeTextureSize: 2048,
    memoryBytes: 256 * 1024 * 1024,
    unbatchedObjects: 12,
    singleUseMaterials: 8,
  };
  const analysisOptions: PerformanceAnalysisOptions = { scene, thresholds };
  const analysis: PerformanceAnalysisReport = performance.analyze(analysisOptions);
  const resolvedThresholds: PerformanceThresholdsState = analysis.thresholds;
  const summary: PerformanceAnalysisSummary = analysis.summary;
  const bottleneck: PerformanceBottleneck | undefined = analysis.bottlenecks[0];
  const bottleneckCode: PerformanceBottleneckCode = 'excessive-draw-calls';
  const severity: PerformanceBottleneckSeverity = 'warning';
  const evidence: PerformanceEvidenceValue = 201;
  const suggestion: PerformanceSuggestion | undefined = analysis.suggestions[0];
  const suggestionCode: PerformanceSuggestionCode = 'use-instancing';
  const priority: PerformanceSuggestionPriority = 'high';
  const gpuSample: PerformanceGpuTimingSnapshot = await performance.sampleGpuTiming();
  console.log(
    analysis.backend,
    analysis.quality,
    analysis.sceneId,
    analysis.metrics.frame.samples,
    resolvedThresholds.drawCalls,
    summary.bottlenecks,
    summary.suggestions,
    summary.highestSeverity,
    summary.measuredMetrics,
    summary.estimatedMetrics,
    summary.unavailableMetrics,
    bottleneck?.code,
    bottleneck?.severity,
    bottleneck?.evidence,
    bottleneckCode,
    severity,
    evidence,
    suggestion?.code,
    suggestion?.priority,
    suggestion?.automatic,
    suggestionCode,
    priority,
    gpuSample.available,
  );
  console.log(performance.trimMemory());
  performance.resetStats();
  return report;
}
