import { createNexus } from '../src/index.js';
import type {
  Nexus,
  NexusCamera,
  NexusLod,
  NexusObject,
  NexusPool,
  NexusScene,
  PerformanceState,
} from '../src/index.js';

type BudgetFps = 30 | 60 | 120;

interface PerformanceDemoState {
  adaptive: boolean;
  dynamicResolution: boolean;
  budgetFps: BudgetFps;
  distance: number;
  heavy: boolean;
  effects: boolean;
}

export interface PerformanceDemoHandle {
  readonly nexus: Nexus;
  readonly scene: NexusScene;
  readonly ready: boolean;
  readonly disposed: boolean;
  readonly state: PerformanceDemoState;
  snapshot(): PerformanceState;
  setAdaptive(enabled?: boolean): void;
  setDynamicResolution(enabled?: boolean): void;
  setBudgetFps(fps: BudgetFps): void;
  setDistance(distance: number): void;
  setHeavy(enabled?: boolean): void;
  setEffects(enabled?: boolean): void;
  warmUp(): Promise<void>;
  trimMemory(): number;
  resetStats(): void;
  dispose(): Promise<void>;
}

declare global {
  interface Window {
    __nexusPerformanceDemo?: PerformanceDemoHandle;
    __nexusPerformanceDemoError?: string;
  }
}

const BUDGET_FPS: readonly BudgetFps[] = [30, 60, 120];

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element as T;
}

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function main(): Promise<void> {
  const canvas = byId<HTMLCanvasElement>('stage');
  const params = new URLSearchParams(window.location.search);
  const backend = params.get('backend') === 'webgl2' ? 'webgl2' : 'auto';
  const state: PerformanceDemoState = {
    adaptive: false,
    dynamicResolution: false,
    budgetFps: 60,
    distance: 14,
    heavy: false,
    effects: false,
  };

  byId<HTMLButtonElement>('fatal-reload').addEventListener('click', () => window.location.reload());

  const nexus = await createNexus({
    canvas,
    backend,
    antialias: true,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1.05,
  });
  const scene = nexus.scenes.create({
    name: 'Nexus3D performance lab',
    background: '#0b1220',
    environment: { preset: 'studio', intensity: 0.8 },
  });
  const camera: NexusCamera = scene.cameras.add({
    position: [0, 4, state.distance],
    lookAt: [0, 1, 0],
    fov: 50,
    near: 0.1,
    far: 500,
  });
  scene.lights.add({
    type: 'directional',
    intensity: 2.4,
    position: [6, 10, 6],
    castShadow: true,
  });
  scene.lights.add({ type: 'hemisphere', intensity: 0.5 });

  const groundMaterial = nexus.materials.create({
    name: 'Lab ground',
    color: '#1b2433',
    roughness: 0.9,
    metalness: 0.05,
  });
  scene.objects.add({
    name: 'Ground',
    geometry: { type: 'plane', width: 60, height: 60 },
    material: groundMaterial,
    rotation: [-90, 0, 0],
    castShadow: false,
  });

  const boxMaterial = nexus.materials.create({
    name: 'Lab boxes',
    color: '#ffaa66',
    roughness: 0.7,
    metalness: 0.1,
  });
  const baseBoxes: NexusObject[] = [];
  for (let index = 0; index < 120; index += 1) {
    const column = index % 12;
    const row = Math.floor(index / 12);
    baseBoxes.push(
      scene.objects.add({
        name: `Box ${index}`,
        geometry: { type: 'box', width: 0.8, height: 0.8, depth: 0.8 },
        material: boxMaterial,
        position: [-6.6 + column * 1.2, 0.4, -4 + row * 1.2],
        castShadow: true,
      }),
    );
  }

  const heavyBoxes: NexusObject[] = [];
  const setHeavy = (enabled: boolean): void => {
    state.heavy = enabled;
    if (enabled && heavyBoxes.length === 0) {
      for (let index = 0; index < 240; index += 1) {
        const column = index % 20;
        const row = Math.floor(index / 20);
        heavyBoxes.push(
          scene.objects.add({
            name: `Heavy box ${index}`,
            geometry: { type: 'box', width: 0.8, height: 0.8, depth: 0.8 },
            material: boxMaterial,
            position: [-11.4 + column * 1.2, 0.4, -14 + row * 1.2],
            castShadow: true,
          }),
        );
      }
    }
    for (const object of heavyBoxes) object.setVisible(enabled);
    byId<HTMLButtonElement>('toggle-heavy').setAttribute('aria-pressed', String(enabled));
  };

  const lodNear = scene.objects.add({
    name: 'LOD near',
    geometry: { type: 'sphere', radius: 1.1, widthSegments: 32, heightSegments: 16 },
    material: { name: 'LOD near material', color: '#66c7a5', roughness: 0.4 },
    position: [0, 1.1, 0],
  });
  const lodMid = scene.objects.add({
    name: 'LOD mid',
    geometry: { type: 'sphere', radius: 1.1, widthSegments: 12, heightSegments: 6 },
    material: { name: 'LOD mid material', color: '#66c7a5', roughness: 0.4 },
    position: [0, 1.1, 0],
  });
  const lodFar = scene.objects.add({
    name: 'LOD far',
    geometry: { type: 'box', width: 1.7, height: 1.7, depth: 1.7 },
    material: { name: 'LOD far material', color: '#66c7a5', roughness: 0.4 },
    position: [0, 1.1, 0],
  });
  const lod: NexusLod = scene.lods.add({
    name: 'Lab LOD',
    levels: [
      { distance: 10, object: lodNear },
      { distance: 20, object: lodMid },
      { distance: 30, object: lodFar },
    ],
  });

  const pool: NexusPool<{ value: number }> = nexus.performance.pools.create({
    name: 'lab-pool',
    create: () => ({ value: 0 }),
    reset: (item) => {
      item.value = 0;
    },
    maxSize: 128,
    initialSize: 32,
    itemBytes: 64,
  });

  const budgetMs = (): number => 1000 / state.budgetFps;
  nexus.performance.configure({
    budget: { frameMs: budgetMs() },
    adaptive: {
      enabled: false,
      targetFrameMs: budgetMs(),
      minQuality: 'low',
      maxQuality: 'high',
      downshiftFrames: 20,
      upshiftFrames: 60,
      cooldownFrames: 20,
    },
    dynamicResolution: {
      enabled: false,
      targetFrameMs: budgetMs(),
      minScale: 0.5,
      maxScale: 1,
      step: 0.1,
      downshiftFrames: 12,
      upshiftFrames: 40,
      cooldownFrames: 12,
    },
  });

  const statusLine = byId<HTMLParagraphElement>('action-status');
  let pinnedStatus = false;
  const setStatus = (message: string): void => {
    pinnedStatus = false;
    statusLine.textContent = message;
  };
  const setCompletedStatus = (message: string): void => {
    pinnedStatus = true;
    statusLine.textContent = message;
  };

  const setAdaptive = (enabled?: boolean): void => {
    state.adaptive = enabled ?? !state.adaptive;
    nexus.performance.configure({
      adaptive: { enabled: state.adaptive, targetFrameMs: budgetMs() },
    });
    byId<HTMLButtonElement>('toggle-adaptive').setAttribute('aria-pressed', String(state.adaptive));
    setStatus(state.adaptive ? 'Adaptive quality on' : 'Adaptive quality off');
  };

  const setDynamicResolution = (enabled?: boolean): void => {
    state.dynamicResolution = enabled ?? !state.dynamicResolution;
    nexus.performance.configure({
      dynamicResolution: { enabled: state.dynamicResolution, targetFrameMs: budgetMs() },
    });
    byId<HTMLButtonElement>('toggle-dynamic').setAttribute('aria-pressed', String(state.dynamicResolution));
    setStatus(state.dynamicResolution ? 'Dynamic resolution on' : 'Dynamic resolution off');
  };

  const setBudgetFps = (fps: BudgetFps): void => {
    state.budgetFps = fps;
    nexus.performance.configure({
      budget: { frameMs: budgetMs() },
      adaptive: { targetFrameMs: budgetMs() },
      dynamicResolution: { targetFrameMs: budgetMs() },
    });
    for (const button of document.querySelectorAll<HTMLButtonElement>('#budget-buttons .seg-btn')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset['fps']) === fps));
    }
    setStatus(`Frame budget ${fps} fps`);
  };

  const setDistance = (distance: number): void => {
    state.distance = Math.min(40, Math.max(4, distance));
    camera.setPosition(0, 4, state.distance);
    camera.lookAt(0, 1, 0);
    byId<HTMLInputElement>('distance-slider').value = String(state.distance);
    byId<HTMLOutputElement>('distance-value').textContent = String(state.distance);
  };

  const setEffects = (enabled: boolean): void => {
    state.effects = enabled;
    nexus.pipeline.configure({
      bloom: enabled,
      ao: enabled,
      fog: enabled,
      colorGrading: enabled,
      antiAliasing: enabled,
    });
    byId<HTMLButtonElement>('toggle-effects').setAttribute('aria-pressed', String(enabled));
    setStatus(enabled ? 'Pipeline effects on' : 'Pipeline effects off');
  };

  const warmUp = async (): Promise<void> => {
    setStatus('Warming up shaders…');
    const report = await nexus.performance.warmUp({ frames: 2 });
    setCompletedStatus(
      `Warm-up: ${report.programsAdded} programs added, ${report.durationMs.toFixed(1)} ms, ${report.frames} frames`,
    );
  };

  const trimMemory = (): number => {
    const freed = nexus.performance.trimMemory();
    setCompletedStatus(`Trimmed ${formatBytes(freed)}`);
    return freed;
  };

  const resetStats = (): void => {
    nexus.performance.resetStats();
    setCompletedStatus('Statistics reset');
  };

  byId<HTMLButtonElement>('toggle-adaptive').addEventListener('click', () => setAdaptive());
  byId<HTMLButtonElement>('toggle-dynamic').addEventListener('click', () => setDynamicResolution());
  byId<HTMLButtonElement>('toggle-heavy').addEventListener('click', () => setHeavy(!state.heavy));
  byId<HTMLButtonElement>('toggle-effects').addEventListener('click', () => setEffects(!state.effects));
  byId<HTMLButtonElement>('action-warmup').addEventListener('click', () => {
    void warmUp().catch((error: unknown) => {
      setStatus(error instanceof Error ? error.message : String(error));
    });
  });
  byId<HTMLButtonElement>('action-trim').addEventListener('click', () => {
    trimMemory();
  });
  byId<HTMLButtonElement>('action-reset').addEventListener('click', () => {
    resetStats();
  });
  for (const button of document.querySelectorAll<HTMLButtonElement>('#budget-buttons .seg-btn')) {
    button.addEventListener('click', () => {
      const fps = Number(button.dataset['fps']);
      if (BUDGET_FPS.includes(fps as BudgetFps)) setBudgetFps(fps as BudgetFps);
    });
  }
  byId<HTMLInputElement>('distance-slider').addEventListener('input', (event) => {
    const target = event.currentTarget as HTMLInputElement;
    setDistance(Number(target.value));
  });

  nexus.on('budget', (payload) => {
    const exceeded = Object.entries(payload.violations)
      .filter(([, value]) => value)
      .map(([key]) => key);
    if (exceeded.length > 0 && !pinnedStatus) setStatus(`Budget exceeded: ${exceeded.join(', ')}`);
  });
  nexus.on('qualitychange', (payload) => {
    setStatus(`Quality change: ${payload.action} · ${payload.quality} · scale ${payload.scale.toFixed(2)}`);
  });

  const backendBadge = byId<HTMLDivElement>('backend-badge');
  backendBadge.dataset['backend'] = nexus.backend;
  backendBadge.textContent = nexus.backend === 'webgpu' ? 'WebGPU' : 'WebGL2';
  const liveStats = byId<HTMLDivElement>('live-stats');
  const mFrame = byId<HTMLElement>('m-frame');
  const mQuality = byId<HTMLElement>('m-quality');
  const mScale = byId<HTMLElement>('m-scale');
  const mDraw = byId<HTMLElement>('m-draw');
  const mMemory = byId<HTMLElement>('m-memory');
  const mViolations = byId<HTMLElement>('m-violations');
  const mChanges = byId<HTMLElement>('m-changes');
  const mLod = byId<HTMLElement>('m-lod');
  const mPool = byId<HTMLElement>('m-pool');
  const mWarmup = byId<HTMLElement>('m-warmup');

  let frameCount = 0;
  const updateHud = (): void => {
    const snapshot = nexus.performance.snapshot();
    const lodState = lod.snapshot();
    const { frame, adaptive, dynamicResolution, budget, memory, counters, warmUp: warmUpState } = snapshot;
    mFrame.textContent = `${frame.fps.toFixed(0)} fps · ${frame.averageMs.toFixed(2)} ms`;
    mQuality.textContent = adaptive.quality;
    mScale.textContent = `${dynamicResolution.scale.toFixed(2)}× · ${dynamicResolution.effectivePixelRatio.toFixed(2)} px`;
    mDraw.textContent = `${formatNumber(budget.actual.drawCalls)} / ${formatNumber(budget.actual.triangles)}`;
    mMemory.textContent = `${formatBytes(memory.usedBytes)} (${formatBytes(memory.rendererBytes)} GPU · ${formatBytes(memory.cacheBytes)} cache · ${formatBytes(memory.poolBytes)} pool)`;
    mViolations.textContent = formatNumber(counters.budgetViolations);
    mChanges.textContent = `${counters.qualityChanges} / ${counters.resolutionChanges}`;
    mLod.textContent =
      lodState.activeLevel < 0 ? 'off' : `${lodState.activeLevel + 1} / ${lodState.levelCount}`;
    mPool.textContent = `${formatBytes(pool.snapshot().bytes)} · ${pool.available} free`;
    mWarmup.textContent = `${warmUpState.runs} · ${warmUpState.lastDurationMs.toFixed(1)} ms`;
    liveStats.textContent = `${frame.fps.toFixed(0)} fps · ${adaptive.quality} · ${dynamicResolution.scale.toFixed(2)}×`;
  };

  nexus.on('frame', () => {
    frameCount += 1;
    if (frameCount % 10 === 0) updateHud();
  });

  let disposed = false;
  const handle: PerformanceDemoHandle = {
    nexus,
    scene,
    ready: true,
    get disposed() {
      return disposed;
    },
    state,
    snapshot: () => nexus.performance.snapshot(),
    setAdaptive,
    setDynamicResolution,
    setBudgetFps,
    setDistance,
    setHeavy,
    setEffects,
    warmUp,
    trimMemory,
    resetStats,
    async dispose() {
      if (disposed) return;
      disposed = true;
      nexus.stop();
      await nexus.dispose();
    },
  };
  window.__nexusPerformanceDemo = handle;

  nexus.start();
  document.body.dataset['state'] = 'ready';
  updateHud();
}

void main().catch((error: unknown) => {
  window.__nexusPerformanceDemoError = error instanceof Error ? error.message : String(error);
  const fatal = document.getElementById('fatal');
  const message = document.getElementById('fatal-message');
  if (fatal !== null) fatal.hidden = false;
  if (message !== null) message.textContent = error instanceof Error ? error.message : String(error);
  document.body.dataset['state'] = 'error';
  console.error(error);
});
