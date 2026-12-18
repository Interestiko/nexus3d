import { isNexusError } from '../src/index.js';
import { createNexus } from '../src/index.js';
import type {
  AssetManagerSnapshot,
  AssetStats,
  Nexus,
  NexusAsset,
  NexusAssetInstance,
  NexusCamera,
  NexusLight,
  NexusObject,
  NexusScene,
} from '../src/index.js';

type ExhibitKey = 'animated' | 'external' | 'ktx2' | 'draco';
type ViewKey = 'overview' | ExhibitKey;
type ToastTone = 'info' | 'success' | 'error';
type ShowcaseState = 'loading' | 'ready' | 'error' | 'disposed';

interface ExhibitConfig {
  readonly key: ExhibitKey;
  readonly title: string;
  readonly url: string;
  readonly accent: string;
  readonly x: number;
  readonly z: number;
  readonly y: number;
  readonly baseRotation: number;
  readonly scale: number;
  readonly rotates: boolean;
  readonly hoverPhase: number;
}

interface Exhibit {
  readonly config: ExhibitConfig;
  readonly asset: NexusAsset;
  readonly instance: NexusAssetInstance;
}

interface Clone {
  readonly config: ExhibitConfig;
  readonly instance: NexusAssetInstance;
  readonly radius: number;
  readonly phase: number;
  readonly baseY: number;
}

interface CameraGoal {
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly fov: number;
}

interface DecorSatellite {
  readonly object: NexusObject;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly phase: number;
}

interface ShowcaseHandle {
  readonly nexus: Nexus;
  readonly ready: boolean;
  readonly disposed: boolean;
  readonly state: ShowcaseState;
  selectExhibit(view: ViewKey): void;
  reload(): Promise<void>;
  addInstance(): void;
  clearExtras(): void;
  testBroken(): Promise<void>;
  setBloom(enabled: boolean): void;
  dispose(): Promise<void>;
}

declare global {
  interface Window {
    __nexusShowcase?: ShowcaseHandle;
  }
}

const EXHIBITS: readonly ExhibitConfig[] = [
  {
    key: 'animated',
    title: 'Animated',
    url: '/fixtures/valid/animated.glb',
    accent: '#ff9a62',
    x: -3.15,
    z: 0.3,
    y: 0.36,
    baseRotation: 18,
    scale: 1.3,
    rotates: false,
    hoverPhase: 0,
  },
  {
    key: 'external',
    title: 'External',
    url: '/fixtures/valid/scene.gltf',
    accent: '#ffd166',
    x: -1.05,
    z: 0.02,
    y: 0.36,
    baseRotation: -22,
    scale: 1.3,
    rotates: false,
    hoverPhase: 1.7,
  },
  {
    key: 'ktx2',
    title: 'Compressed',
    url: '/fixtures/valid/compressed.gltf',
    accent: '#b78cff',
    x: 1.0,
    z: 0.02,
    y: 0.385,
    baseRotation: 10,
    scale: 1.35,
    rotates: true,
    hoverPhase: 3.1,
  },
  {
    key: 'draco',
    title: 'Draco',
    url: '/fixtures/valid/draco.glb',
    accent: '#5ec8ff',
    x: 3.25,
    z: 0.3,
    y: 0.385,
    baseRotation: -20,
    scale: 1.35,
    rotates: true,
    hoverPhase: 4.6,
  },
];

const OVERVIEW_BASE = {
  position: [0, 2.95, 11.0],
  target: [0, 0.84, 0.1],
  fov: 36,
} as const;
const OVERVIEW_HALF_WIDTH = 4.55;

const FOCUS_VIEWS: Record<ExhibitKey, CameraGoal> = {
  animated: { position: [-4.95, 2.35, 8.4], target: [-3.15, 0.78, 0.3], fov: 34 },
  external: { position: [-2.8, 2.3, 8.25], target: [-1.05, 0.76, 0.02], fov: 34 },
  ktx2: { position: [3.1, 2.25, 9.4], target: [1.0, 0.2, 0.02], fov: 34 },
  draco: { position: [5.25, 2.25, 9.5], target: [3.25, 0.2, 0.3], fov: 34 },
};

function overviewGoal(aspect: number): CameraGoal {
  const halfFovTan = Math.tan((OVERVIEW_BASE.fov * Math.PI) / 360);
  const safeAspect = Math.max(aspect, 0.25);
  const distance = Math.max(
    OVERVIEW_BASE.position[2],
    OVERVIEW_HALF_WIDTH / (halfFovTan * safeAspect),
  );
  const stretch = distance / OVERVIEW_BASE.position[2];
  return {
    position: [0, OVERVIEW_BASE.position[1] * stretch, distance],
    target: [OVERVIEW_BASE.target[0], OVERVIEW_BASE.target[1], OVERVIEW_BASE.target[2]],
    fov: OVERVIEW_BASE.fov,
  };
}

function focusGoal(view: ExhibitKey, aspect: number): CameraGoal {
  const base = FOCUS_VIEWS[view];
  const scale = aspect >= 1.5 ? 1 : Math.min(1.68, 1 + (1.5 - aspect) * 0.66);
  if (scale === 1) return base;
  const targetX = base.target[0];
  const targetY = base.target[1] - (scale - 1) * 0.28;
  const targetZ = base.target[2];
  return {
    position: [
      targetX + (base.position[0] - targetX) * scale,
      targetY + (base.position[1] - base.target[1]) * scale,
      targetZ + (base.position[2] - targetZ) * scale,
    ],
    target: [targetX, targetY, targetZ],
    fov: base.fov,
  };
}

const FLOOR_Y = -0.55;
const MAX_CLONES = 6;
const BROKEN_URL = '/fixtures/broken/truncated.glb';

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (element === null) throw new Error(`Missing showcase element: ${selector}`);
  return element;
}

function errorMessage(error: unknown): string {
  if (isNexusError(error)) {
    return error.hint ? `${error.message} ${error.hint}` : error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

function formatStats(stats: AssetStats, config: ExhibitConfig): string {
  const parts: string[] = [
    `${stats.triangles} tris`,
    `${stats.materials} mat${stats.materials === 1 ? '' : 's'}`,
  ];
  if (stats.compressedTextures > 0) parts.push('KTX2');
  if (stats.animations > 0) parts.push(`${stats.animations} clip${stats.animations === 1 ? '' : 's'}`);
  if (config.key === 'draco') parts.push('Draco');
  return parts.join(' · ');
}

function formatTelemetry(snapshot: AssetManagerSnapshot): string {
  const parts = [
    `Downloads ${snapshot.downloads}`,
    `Cache hits ${snapshot.cacheHits}`,
    `Parses ${snapshot.parses}`,
    `Cache ${snapshot.cacheEntries}`,
    `Instances ${snapshot.instances}`,
  ];
  if (snapshot.failed > 0) parts.push(`Failed ${snapshot.failed}`);
  return parts.join(' · ');
}

async function main(): Promise<void> {
  const canvas = required<HTMLCanvasElement>('#stage');
  const backendBadge = required<HTMLDivElement>('#backend-badge');
  const liveStats = required<HTMLDivElement>('#live-stats');
  const loader = required<HTMLElement>('#loader');
  const loaderLabel = required<HTMLSpanElement>('#loader-label');
  const loaderPercent = required<HTMLSpanElement>('#loader-percent');
  const loaderFill = required<HTMLDivElement>('#loader-fill');
  const toast = required<HTMLDivElement>('#toast');
  const toastTitle = required<HTMLParagraphElement>('#toast-title');
  const toastHint = required<HTMLParagraphElement>('#toast-hint');
  const toastDismiss = required<HTMLButtonElement>('#toast-dismiss');
  const telemetry = required<HTMLDivElement>('#telemetry');
  const fatal = required<HTMLDivElement>('#fatal');
  const fatalMessage = required<HTMLParagraphElement>('#fatal-message');
  const fatalReload = required<HTMLButtonElement>('#fatal-reload');
  const pauseButton = required<HTMLButtonElement>('#pause-button');
  const bloomButton = required<HTMLButtonElement>('#bloom-button');
  const reloadButton = required<HTMLButtonElement>('#reload-button');
  const cloneButton = required<HTMLButtonElement>('#clone-button');
  const clearClonesButton = required<HTMLButtonElement>('#clear-clones-button');
  const brokenButton = required<HTMLButtonElement>('#broken-button');

  const tabs: Record<ViewKey, HTMLButtonElement> = {
    overview: required<HTMLButtonElement>('#tab-overview'),
    animated: required<HTMLButtonElement>('#tab-animated'),
    external: required<HTMLButtonElement>('#tab-external'),
    ktx2: required<HTMLButtonElement>('#tab-ktx2'),
    draco: required<HTMLButtonElement>('#tab-draco'),
  };
  const tabMeta: Record<ExhibitKey, HTMLSpanElement> = {
    animated: required<HTMLSpanElement>('#meta-animated'),
    external: required<HTMLSpanElement>('#meta-external'),
    ktx2: required<HTMLSpanElement>('#meta-ktx2'),
    draco: required<HTMLSpanElement>('#meta-draco'),
  };
  const tabKeys = Object.keys(tabs) as ViewKey[];

  const params = new URLSearchParams(window.location.search);
  const backend = params.get('backend') === 'webgl2' ? 'webgl2' : 'auto';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  fatalReload.addEventListener('click', () => {
    window.location.reload();
  });

  let nexus: Nexus;
  try {
    nexus = await createNexus({
      canvas,
      backend,
      antialias: true,
      shadows: true,
      toneMapping: 'aces',
      exposure: 1.0,
      decoderPath: '/decoders',
      pipeline: {
        quality: 'high',
        bloom: { enabled: true, strength: 0.42, radius: 0.58, threshold: 0.8 },
        vignette: { enabled: true, strength: 0.24, softness: 0.45 },
        ao: { enabled: true, radius: 0.5, thickness: 1, intensity: 1.05, samples: 8 },
        ssr: { enabled: false, intensity: 1, maxDistance: 8, thickness: 0.5, quality: 0.5 },
        gi: { enabled: false, intensity: 1, radius: 4, thickness: 1, slices: 2, steps: 8 },
        fog: {
          enabled: true,
          density: 0.028,
          color: '#172238',
          scattering: 0.62,
          height: 0.45,
          falloff: 0.32,
          maxDistance: 70,
        },
        dof: { enabled: false, focusDistance: 6.5, focalLength: 2, bokehScale: 2 },
        colorGrading: {
          enabled: true,
          brightness: 1,
          contrast: 1.04,
          saturation: 1.06,
          temperature: 0.04,
          tint: 0,
        },
        antiAliasing: { enabled: true, mode: 'smaa' },
      },
    });
  } catch (error) {
    showFatal(fatal, fatalMessage, error);
    return;
  }

  let state: ShowcaseState = 'loading';
  let activeView: ViewKey = 'overview';
  let busy = false;
  let bloomEnabled = true;
  let toastTimer: number | undefined;
  let loaderTimer: number | undefined;
  let statsTimer: number | undefined;
  let telemetryTimer: number | undefined;
  let exhibits: Exhibit[] = [];
  let clones: Clone[] = [];
  const isDisposed = (): boolean => state === 'disposed' || nexus.disposed;
  const satellites: DecorSatellite[] = [];
  const pedestalObjects = new Map<ExhibitKey, NexusObject[]>();
  const lightLevels = new Map<ExhibitKey, number>();

  const scene: NexusScene = nexus.scenes.create({
    name: 'Asset Showcase',
    background: '#05070d',
    environment: { preset: 'studio', intensity: 0.55, rotation: 28 },
  });

  const initialGoal = overviewGoal(
    canvas.clientWidth > 0 && canvas.clientHeight > 0
      ? canvas.clientWidth / canvas.clientHeight
      : 16 / 9,
  );
  const camera: NexusCamera = scene.cameras.add({
    name: 'Showcase camera',
    fov: initialGoal.fov,
    near: 0.1,
    far: 100,
    position: [...initialGoal.position],
    lookAt: [...initialGoal.target],
  });

  scene.lights.add({
    type: 'hemisphere',
    name: 'Sky fill',
    skyColor: '#9bb7ff',
    groundColor: '#080b12',
    intensity: 0.42,
  });
  scene.lights.add({
    type: 'directional',
    name: 'Key light',
    color: '#fff0dc',
    intensity: 2.25,
    position: [4.5, 7.5, 5.5],
    target: [0, 0.7, 0],
    castShadow: true,
    shadowMapSize: 1024,
    shadowCameraSize: 11,
    shadowNear: 0.5,
    shadowFar: 30,
    shadowBias: -0.0005,
    shadowNormalBias: 0.02,
  });
  scene.lights.add({
    type: 'directional',
    name: 'Rim light',
    color: '#5e8dff',
    intensity: 1.25,
    position: [-5, 4.5, -4],
    target: [0, 1, -0.5],
  });

  const floorChecker = nexus.textures.create({
    type: 'checker',
    name: 'Showcase floor tiles',
    width: 512,
    height: 512,
    cells: 2,
    colorA: '#131b2b',
    colorB: '#080b13',
    repeat: [10, 10],
  });
  const floorNormal = nexus.textures.create({
    type: 'normal',
    name: 'Showcase floor grout',
    width: 256,
    height: 256,
    strength: 0.5,
    repeat: [4, 4],
  });
  const floorMaterial = nexus.materials.create({
    name: 'Showcase floor',
    map: floorChecker,
    normalMap: floorNormal,
    normalScale: [0.25, 0.25],
    roughness: 0.36,
    metalness: 0.42,
  });
  scene.objects.add({
    name: 'Floor',
    geometry: { type: 'plane', width: 40, height: 40 },
    material: floorMaterial,
    position: [0, FLOOR_Y, 0],
    rotation: [-90, 0, 0],
    castShadow: false,
    receiveShadow: true,
  });

  const monolithMaterial = nexus.materials.create({
    name: 'Monolith metal',
    color: '#141b2b',
    roughness: 0.28,
    metalness: 0.8,
  });
  const satelliteMaterial = nexus.materials.create({
    name: 'Satellite metal',
    color: '#1e2b45',
    roughness: 0.16,
    metalness: 0.92,
  });
  const backdropGlow = nexus.materials.create({
    name: 'Backdrop glow',
    preset: 'emissive',
    color: '#7ca8ff',
    emissive: '#7ca8ff',
    emissiveIntensity: 1.1,
    roughness: 0.4,
  });

  for (const side of [-1, 1] as const) {
    const x = side * 4.35;
    scene.objects.add({
      name: 'Monolith',
      geometry: { type: 'box', width: 0.28, height: 3.6, depth: 0.55 },
      material: monolithMaterial,
      position: [x, FLOOR_Y + 1.8, -2.1],
      rotation: [0, side * 18, 0],
      castShadow: true,
      receiveShadow: true,
    });
    scene.objects.add({
      name: 'Monolith glow line',
      geometry: { type: 'box', width: 0.05, height: 2.3, depth: 0.07 },
      material: backdropGlow,
      position: [x - side * 0.3, FLOOR_Y + 2.05, -1.72],
      rotation: [0, side * 18, 0],
      castShadow: false,
      receiveShadow: false,
    });
  }

  const satelliteConfigs = [
    { x: -3.55, y: 2.65, z: -1.6, r: 0.32, phase: 0.4 },
    { x: 3.6, y: 2.85, z: -1.75, r: 0.26, phase: 2.1 },
    { x: 0.15, y: 3.1, z: -2.4, r: 0.18, phase: 4.2 },
  ] as const;
  for (const satellite of satelliteConfigs) {
    const object = scene.objects.add({
      name: 'Floating satellite',
      geometry: { type: 'sphere', radius: satellite.r, widthSegments: 32, heightSegments: 20 },
      material: satelliteMaterial,
      position: [satellite.x, satellite.y, satellite.z],
      castShadow: true,
      receiveShadow: true,
    });
    satellites.push({
      object,
      x: satellite.x,
      y: satellite.y,
      z: satellite.z,
      phase: satellite.phase,
    });
  }

  const pedestalBaseMaterial = nexus.materials.create({
    name: 'Pedestal base',
    color: '#111827',
    roughness: 0.32,
    metalness: 0.78,
  });
  const pedestalCapMaterial = nexus.materials.create({
    name: 'Pedestal cap',
    color: '#1e2a40',
    roughness: 0.38,
    metalness: 0.55,
  });

  const exhibitLights = new Map<ExhibitKey, NexusLight>();
  for (const config of EXHIBITS) {
    const base = scene.objects.add({
      name: `${config.title} pedestal base`,
      geometry: { type: 'box', width: 1.36, height: 0.16, depth: 1.28 },
      material: pedestalBaseMaterial,
      position: [config.x, FLOOR_Y + 0.08, config.z],
      castShadow: true,
      receiveShadow: true,
    });
    const cap = scene.objects.add({
      name: `${config.title} pedestal cap`,
      geometry: { type: 'box', width: 1.14, height: 0.1, depth: 1.04 },
      material: pedestalCapMaterial,
      position: [config.x, FLOOR_Y + 0.21, config.z],
      castShadow: true,
      receiveShadow: true,
    });
    const accentMaterial = nexus.materials.create({
      name: `Accent ${config.key}`,
      preset: 'emissive',
      color: config.accent,
      emissive: config.accent,
      emissiveIntensity: 2.4,
      roughness: 0.4,
    });
    const strip = scene.objects.add({
      name: `${config.title} glow strip`,
      geometry: { type: 'box', width: 0.86, height: 0.035, depth: 0.035 },
      material: accentMaterial,
      position: [config.x, -0.335, config.z + 0.53],
      castShadow: false,
      receiveShadow: false,
    });
    pedestalObjects.set(config.key, [base, cap, strip]);
    const light = scene.lights.add({
      type: 'point',
      name: `${config.title} accent light`,
      color: config.accent,
      intensity: 1.15,
      position: [config.x, 0.7, config.z + 1.0],
      distance: 4.4,
      decay: 1.8,
    });
    exhibitLights.set(config.key, light);
    lightLevels.set(config.key, 1.15);
  }

  const dust = scene.particles.add({
    name: 'Dust motes',
    count: 150,
    position: [0, 0.45, -0.4],
    color: '#a7c8ff',
    size: 0.024,
    speed: 0.3,
    spread: 5,
    height: 2.4,
    opacity: 0.4,
    blending: 'additive',
  });
  if (reduceMotion) dust.setEnabled(false);

  const viewPosition: [number, number, number] = [...initialGoal.position];
  const viewTarget: [number, number, number] = [...initialGoal.target];
  const goalPosition: [number, number, number] = [...initialGoal.position];
  const goalTarget: [number, number, number] = [...initialGoal.target];
  let viewFov = initialGoal.fov;
  let goalFov = initialGoal.fov;

  function currentAspect(): number {
    if (canvas.clientWidth > 0 && canvas.clientHeight > 0) {
      return canvas.clientWidth / canvas.clientHeight;
    }
    return 16 / 9;
  }

  function getViewGoal(view: ViewKey): CameraGoal {
    const aspect = currentAspect();
    return view === 'overview' ? overviewGoal(aspect) : focusGoal(view, aspect);
  }

  function applyCamera(): void {
    camera.setPosition(viewPosition[0], viewPosition[1], viewPosition[2]);
    camera.lookAt(viewTarget[0], viewTarget[1], viewTarget[2]);
    camera.setFov(viewFov);
  }

  function setCameraGoal(view: ViewKey): void {
    const goal = getViewGoal(view);
    for (let index = 0; index < 3; index += 1) {
      goalPosition[index] = goal.position[index] ?? 0;
      goalTarget[index] = goal.target[index] ?? 0;
    }
    goalFov = goal.fov;
    if (reduceMotion || !nexus.running || nexus.disposed) {
      for (let index = 0; index < 3; index += 1) {
        viewPosition[index] = goalPosition[index] ?? 0;
        viewTarget[index] = goalTarget[index] ?? 0;
      }
      viewFov = goalFov;
      applyCamera();
    }
  }

  nexus.on('resize', () => {
    if (nexus.disposed) return;
    setCameraGoal(activeView);
    renderIfPaused();
  });

  backendBadge.textContent =
    nexus.backend === 'webgpu'
      ? 'WebGPU'
      : nexus.fallbackReason !== null
        ? 'WebGL2 · Fallback'
        : 'WebGL2';
  backendBadge.dataset.backend = nexus.backend;
  if (nexus.fallbackReason !== null) backendBadge.title = nexus.fallbackReason;

  function updateLoader(label: string | null, ratio: number): void {
    if (label !== null) loaderLabel.textContent = label;
    const clamped = Math.max(0, Math.min(1, ratio));
    loaderPercent.textContent = `${Math.round(clamped * 100)}%`;
    loaderFill.style.width = `${clamped * 100}%`;
  }

  function showLoader(label: string): void {
    if (loaderTimer !== undefined) window.clearTimeout(loaderTimer);
    loader.hidden = false;
    loader.classList.remove('is-hidden');
    updateLoader(label, 0);
  }

  function hideLoader(): void {
    loader.classList.add('is-hidden');
    if (loaderTimer !== undefined) window.clearTimeout(loaderTimer);
    loaderTimer = window.setTimeout(() => {
      if (loader.classList.contains('is-hidden')) loader.hidden = true;
    }, 320);
  }

  function showToast(title: string, hint: string | null, tone: ToastTone): void {
    if (toastTimer !== undefined) window.clearTimeout(toastTimer);
    toast.classList.remove('tone-info', 'tone-success', 'tone-error');
    toast.classList.add(`tone-${tone}`);
    toastTitle.textContent = title;
    toastHint.textContent = hint ?? '';
    toastHint.hidden = hint === null || hint.length === 0;
    toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    toast.setAttribute('aria-live', tone === 'error' ? 'assertive' : 'polite');
    toast.hidden = false;
    if (tone !== 'error') {
      toastTimer = window.setTimeout(() => {
        toast.hidden = true;
      }, 5200);
    }
  }

  function updateTelemetry(): void {
    if (nexus.disposed) {
      telemetry.textContent = 'Disposed';
      return;
    }
    telemetry.textContent = formatTelemetry(nexus.assets.snapshot());
  }

  function updateLiveStats(): void {
    if (nexus.disposed) {
      liveStats.textContent = 'Disposed';
      return;
    }
    const snapshot = nexus.stats.snapshot();
    const memory = (snapshot.memory.totalBytes / (1024 * 1024)).toFixed(1);
    liveStats.textContent = `${snapshot.fps.toFixed(0)} fps · ${snapshot.drawCalls} draws · ${snapshot.triangles} tris · ${memory} MB`;
  }

  function syncTabs(): void {
    for (const key of tabKeys) {
      const tab = tabs[key];
      const selected = activeView === key;
      tab.classList.toggle('is-active', selected);
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
  }

  function syncVisibility(): void {
    for (const exhibit of exhibits) {
      exhibit.instance.setVisible(activeView === 'overview' || exhibit.config.key === activeView);
    }
    for (const clone of clones) {
      clone.instance.setVisible(activeView === 'overview' || clone.config.key === activeView);
    }
    for (const config of EXHIBITS) {
      const visible = activeView === 'overview' || config.key === activeView;
      for (const object of pedestalObjects.get(config.key) ?? []) object.setVisible(visible);
    }
  }

  function syncControls(): void {
    const unavailable = nexus.disposed || busy || state !== 'ready';
    pauseButton.disabled = unavailable;
    bloomButton.disabled = unavailable;
    reloadButton.disabled = unavailable;
    brokenButton.disabled = unavailable;
    cloneButton.disabled = unavailable || clones.length >= MAX_CLONES;
    clearClonesButton.disabled = unavailable || clones.length === 0;
    for (const key of tabKeys) {
      tabs[key].disabled = unavailable;
    }
    bloomButton.setAttribute('aria-pressed', String(bloomEnabled));
    pauseButton.textContent = nexus.running ? 'Pause' : 'Resume';
    syncTabs();
  }

  function renderIfPaused(): void {
    if (!nexus.running && !nexus.disposed) {
      nexus.renderFrame(0);
      nexus.renderFrame(0);
    }
  }

  function selectExhibit(view: ViewKey): void {
    if (state !== 'ready' || busy || nexus.disposed) return;
    activeView = view;
    syncTabs();
    syncVisibility();
    setCameraGoal(view);
    renderIfPaused();
  }

  function disposeExhibits(): void {
    const current = exhibits;
    exhibits = [];
    for (const exhibit of current) {
      try {
        exhibit.instance.dispose();
      } catch {
        // Keep disposing the remaining exhibits.
      }
      try {
        exhibit.asset.dispose();
      } catch {
        // Keep disposing the remaining exhibits.
      }
    }
  }

  function clearExtras(): void {
    if (nexus.disposed) return;
    const current = clones;
    clones = [];
    for (const clone of current) {
      try {
        clone.instance.dispose();
      } catch {
        // Keep clearing the remaining clones.
      }
    }
    syncControls();
    updateTelemetry();
    renderIfPaused();
  }

  function addInstance(): void {
    if (state !== 'ready' || busy || nexus.disposed) return;
    if (clones.length >= MAX_CLONES) return;
    const key: ExhibitKey = activeView === 'overview' ? 'animated' : activeView;
    const source = exhibits.find((exhibit) => exhibit.config.key === key) ?? exhibits[0];
    if (source === undefined) return;
    const slot = clones.length;
    const radius = 1.18 + (slot % 2) * 0.22;
    const phase = (slot * Math.PI * 2) / 3 + 0.5;
    const baseY = source.config.y + 0.5 + (slot % 2) * 0.22;
    const scale = source.config.scale * 0.4;
    const instance = source.asset.instantiate({
      scene,
      name: `${source.config.title} instance ${slot + 1}`,
      position: [
        source.config.x + Math.cos(phase) * radius,
        baseY,
        source.config.z + Math.sin(phase) * radius * 0.62,
      ],
      rotation: [0, source.config.baseRotation + 24, 0],
      scale,
      castShadow: true,
      receiveShadow: true,
      autoplay: reduceMotion ? false : (source.asset.animationNames[0] ?? false),
    });
    clones.push({
      config: source.config,
      instance,
      radius,
      baseY,
      phase,
    });
    syncVisibility();
    syncControls();
    updateTelemetry();
    renderIfPaused();
  }

  function setBloom(enabled: boolean): void {
    if (nexus.disposed) return;
    bloomEnabled = enabled;
    nexus.pipeline.configure({ bloom: { enabled } });
    syncControls();
    renderIfPaused();
  }

  async function testBroken(): Promise<void> {
    if (state !== 'ready' || busy || nexus.disposed) return;
    busy = true;
    syncControls();
    try {
      const unexpected = await nexus.assets.load(BROKEN_URL);
      unexpected.dispose();
      showToast('Broken file loaded', 'This should not happen. Check the fixture.', 'error');
    } catch (error) {
      const code = isNexusError(error) ? error.code : 'ASSET_ERROR';
      showToast(`Rejected broken file · ${code}`, errorMessage(error), 'error');
    } finally {
      busy = false;
      syncControls();
      updateTelemetry();
    }
  }

  async function loadGallery(isReload: boolean): Promise<void> {
    if (busy) return;
    busy = true;
    syncControls();
    if (isReload) {
      clearExtras();
      disposeExhibits();
      showLoader('Reloading from cache…');
    }
    const beforeDownloads = nexus.assets.snapshot().downloads;
    const ratios = EXHIBITS.map(() => 0);
    try {
      const settled = await Promise.allSettled(
        EXHIBITS.map((config, index) =>
          nexus.assets.load(config.url, {
            onProgress: (progress) => {
              const value =
                progress.phase === 'done' ? 1 : Math.max(ratios[index] ?? 0, progress.ratio);
              ratios[index] = value;
              const average = ratios.reduce((sum, entry) => sum + entry, 0) / ratios.length;
              updateLoader(null, average);
            },
          }),
        ),
      );
      const assets: NexusAsset[] = [];
      let failure: unknown = null;
      for (const result of settled) {
        if (result.status === 'fulfilled') {
          assets.push(result.value);
        } else if (failure === null) {
          failure = result.reason;
        }
      }
      if (isDisposed()) {
        for (const asset of assets) {
          if (asset.disposed) continue;
          try {
            asset.dispose();
          } catch {
            // The engine already released the asset during disposal.
          }
        }
        return;
      }
      if (failure !== null) {
        for (const asset of assets) {
          if (asset.disposed) continue;
          try {
            asset.dispose();
          } catch {
            // Keep the original load failure.
          }
        }
        throw failure;
      }
      const next: Exhibit[] = [];
      for (let index = 0; index < EXHIBITS.length; index += 1) {
        const config = EXHIBITS[index];
        const asset = assets[index];
        if (config === undefined || asset === undefined) continue;
        const instance = asset.instantiate({
          scene,
          name: `Exhibit: ${config.title}`,
          position: [config.x, config.y, config.z],
          rotation: [0, config.baseRotation, 0],
          scale: config.scale,
          castShadow: true,
          receiveShadow: true,
          autoplay: reduceMotion ? false : (asset.animationNames[0] ?? false),
        });
        const meta = tabMeta[config.key];
        meta.textContent = formatStats(asset.stats, config);
        next.push({ config, asset, instance });
      }
      exhibits = next;
      syncVisibility();
      hideLoader();
      if (isReload) {
        const snapshot = nexus.assets.snapshot();
        const newDownloads = snapshot.downloads - beforeDownloads;
        showToast(
          newDownloads === 0 ? 'Reloaded from cache' : 'Assets reloaded',
          newDownloads === 0
            ? `${exhibits.length} assets parsed from cached bytes · 0 network downloads`
            : `${newDownloads} new download${newDownloads === 1 ? '' : 's'}`,
          newDownloads === 0 ? 'success' : 'info',
        );
      }
      updateTelemetry();
    } catch (error) {
      if (!isDisposed()) hideLoader();
      if (isReload) {
        if (!isDisposed()) showToast('Reload failed', errorMessage(error), 'error');
      } else if (!isDisposed()) {
        throw error;
      }
    } finally {
      busy = false;
      syncControls();
      updateTelemetry();
    }
  }

  async function disposeShowcase(): Promise<void> {
    if (nexus.disposed) return;
    if (statsTimer !== undefined) window.clearInterval(statsTimer);
    if (telemetryTimer !== undefined) window.clearInterval(telemetryTimer);
    if (loaderTimer !== undefined) window.clearTimeout(loaderTimer);
    if (toastTimer !== undefined) window.clearTimeout(toastTimer);
    clones = [];
    disposeExhibits();
    await nexus.dispose();
    state = 'disposed';
    document.body.dataset.state = 'disposed';
    loader.hidden = true;
    toast.hidden = true;
    fatal.hidden = true;
    telemetry.textContent = 'Disposed';
    liveStats.textContent = 'Disposed';
    bloomButton.setAttribute('aria-pressed', 'false');
    syncControls();
  }

  const handle: ShowcaseHandle = {
    nexus,
    get ready() {
      return state === 'ready';
    },
    get disposed() {
      return nexus.disposed;
    },
    get state() {
      return state;
    },
    selectExhibit,
    reload: () => loadGallery(true),
    addInstance,
    clearExtras,
    testBroken,
    setBloom,
    dispose: disposeShowcase,
  };
  window.__nexusShowcase = handle;

  pauseButton.addEventListener('click', () => {
    if (nexus.disposed) return;
    if (nexus.running) {
      nexus.stop();
    } else {
      nexus.start();
    }
    syncControls();
  });
  bloomButton.addEventListener('click', () => {
    setBloom(!bloomEnabled);
  });
  reloadButton.addEventListener('click', () => {
    void loadGallery(true);
  });
  cloneButton.addEventListener('click', () => {
    addInstance();
  });
  clearClonesButton.addEventListener('click', () => {
    clearExtras();
  });
  brokenButton.addEventListener('click', () => {
    void testBroken();
  });
  toastDismiss.addEventListener('click', () => {
    toast.hidden = true;
  });
  for (const key of tabKeys) {
    const tab = tabs[key];
    tab.addEventListener('click', () => {
      selectExhibit(key);
    });
    tab.addEventListener('keydown', (event) => {
      if (state !== 'ready' || busy || nexus.disposed) return;
      const currentIndex = tabKeys.indexOf(key);
      let nextIndex: number;
      switch (event.key) {
        case 'ArrowRight':
          nextIndex = (currentIndex + 1) % tabKeys.length;
          break;
        case 'ArrowLeft':
          nextIndex = (currentIndex - 1 + tabKeys.length) % tabKeys.length;
          break;
        case 'Home':
          nextIndex = 0;
          break;
        case 'End':
          nextIndex = tabKeys.length - 1;
          break;
        default:
          return;
      }
      event.preventDefault();
      const nextKey = tabKeys[nextIndex];
      if (nextKey === undefined) return;
      selectExhibit(nextKey);
      tabs[nextKey].focus();
    });
  }

  nexus.on('frame', ({ delta, elapsed }) => {
    if (nexus.disposed) return;
    const dt = Math.max(0, Math.min(delta, 0.25));
    const smoothing = reduceMotion ? 1 : 1 - Math.exp(-dt * 4.8);
    for (let index = 0; index < 3; index += 1) {
      const position = viewPosition[index] ?? 0;
      const target = viewTarget[index] ?? 0;
      viewPosition[index] = position + ((goalPosition[index] ?? 0) - position) * smoothing;
      viewTarget[index] = target + ((goalTarget[index] ?? 0) - target) * smoothing;
    }
    viewFov += (goalFov - viewFov) * smoothing;
    applyCamera();

    for (const exhibit of exhibits) {
      const config = exhibit.config;
      if (!reduceMotion) {
        const bob = Math.sin(elapsed * 1.15 + config.hoverPhase) * 0.028;
        exhibit.instance.setPosition(config.x, config.y + bob, config.z);
        const rotation = config.rotates
          ? config.baseRotation + elapsed * 16
          : config.baseRotation;
        exhibit.instance.setRotation(0, rotation, 0);
      }
      const light = exhibitLights.get(config.key);
      if (light !== undefined) {
        const target =
          activeView === 'overview' ? 1.15 : activeView === config.key ? 2.6 : 0.2;
        const current = lightLevels.get(config.key) ?? target;
        const next = current + (target - current) * smoothing;
        lightLevels.set(config.key, next);
        light.setIntensity(next);
      }
    }

    if (!reduceMotion) {
      for (const clone of clones) {
        const angle = elapsed * 0.55 + clone.phase;
        clone.instance.setPosition(
          clone.config.x + Math.cos(angle) * clone.radius,
          clone.baseY + Math.sin(elapsed * 1.7 + clone.phase) * 0.08,
          clone.config.z + Math.sin(angle) * clone.radius * 0.62,
        );
        clone.instance.setRotation(0, elapsed * 26 + clone.phase * 57, 0);
      }

      for (const satellite of satellites) {
        satellite.object.setPosition(
          satellite.x,
          satellite.y + Math.sin(elapsed * 0.65 + satellite.phase) * 0.12,
          satellite.z,
        );
        satellite.object.setRotation(0, elapsed * 11 + satellite.phase * 40, 0);
      }
    }
  });

  try {
    await loadGallery(false);
    if (isDisposed()) return;
    nexus.start();
    state = 'ready';
    document.body.dataset.state = 'ready';
    syncControls();
    updateLiveStats();
    hideLoader();
    statsTimer = window.setInterval(updateLiveStats, 250);
    telemetryTimer = window.setInterval(updateTelemetry, 500);
  } catch (error) {
    if (isDisposed()) return;
    state = 'error';
    document.body.dataset.state = 'error';
    hideLoader();
    syncControls();
    try {
      await nexus.dispose();
    } catch {
      // The fatal view stays available with a reload action.
    }
    showFatal(fatal, fatalMessage, error);
  }
}

function showFatal(
  fatal: HTMLDivElement,
  message: HTMLParagraphElement,
  error: unknown,
): void {
  fatal.hidden = false;
  message.textContent = errorMessage(error);
}

void main();
