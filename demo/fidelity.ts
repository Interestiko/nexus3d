import { Box3 } from 'three';
import { createNexus } from '../src/index.js';
import type {
  Backend,
  CharacterState,
  DecalOptions,
  EnvironmentStats,
  LayeredMaterialOptions,
  ModelStats,
  Nexus,
  NexusCamera,
  NexusCharacter,
  NexusDecal,
  NexusEnvironment,
  NexusMaterial,
  NexusModel,
  NexusModelInstance,
  NexusModelBuilder,
  NexusScene,
  NexusStats,
  QualityProfile,
  SurfaceLayerType,
  SurfaceType,
  Vec3,
} from '../src/index.js';

/** Showcase modes available in the high-fidelity showcase. */
export type FidelityMode = 'furniture' | 'machine' | 'creature' | 'environment' | 'materials';

/** Camera view definition used by a showcase mode. */
export interface FidelityView {
  /** View identifier. */
  readonly id: string;
  /** Button label. */
  readonly label: string;
  /** Camera position in scene space. */
  readonly position: Vec3;
  /** Camera look-at target in scene space. */
  readonly target: Vec3;
  /** Vertical field of view in degrees. */
  readonly fov: number;
}

/** Furniture mode details. */
export interface FidelityFurnitureDetails {
  /** Quality profile used to build the desk. */
  quality: QualityProfile;
  /** Desk triangle count. */
  deskTriangles: number;
  /** Desk vertex count. */
  deskVertices: number;
  /** Desk draw-call meshes after material merging. */
  deskMeshes: number;
  /** Desk source parts before merging. */
  deskParts: number;
  /** Number of generated desk fasteners. */
  deskFasteners: number;
  /** Armchair triangle count. */
  chairTriangles: number;
  /** Projected decals placed on the desk. */
  decalCount: number;
}

/** Machine mode details. */
export interface FidelityMachineDetails {
  /** Quality profile used to build the machine preset. */
  quality: QualityProfile;
  /** Flywheel angle in degrees, normalized to 0 to 360. */
  wheelDegrees: number;
  /** Connecting rod angle in degrees. */
  rodDegrees: number;
  /** Slider center X in scene space. */
  sliderX: number;
  /** True while the crank is paused. */
  paused: boolean;
  /** Machine preset triangle count. */
  machineTriangles: number;
  /** Number of animated mechanism instances. */
  movingParts: number;
  /** Projected decals placed on the machine. */
  decalCount: number;
}

/** Creature mode details. */
export interface FidelityCreatureDetails {
  /** Creature preset identifier. */
  preset: string;
  /** Manual target state or active patrol state. */
  state: string;
  /** Active base clip reported by the animator. */
  clip: CharacterState | null;
  /** Skeleton bone count. */
  bones: number;
  /** Skeleton joint count. */
  joints: number;
  /** Available animation clips. */
  clips: number;
  /** Skinned triangle count. */
  triangles: number;
  /** Skinned mesh part count. */
  skinnedMeshes: number;
  /** True while the creature follows the patrol path. */
  patrol: boolean;
  /** True while head look-at is active. */
  lookAt: boolean;
  /** Creature root position in scene space. */
  position: Vec3;
  /** Creature root Y rotation in degrees. */
  rotationY: number;
}

/** Environment mode details. */
export interface FidelityEnvironmentDetails {
  /** Quality profile used for the environment. */
  quality: QualityProfile;
  /** Environment preset identifier. */
  preset: string;
  /** Construction statistics. */
  stats: EnvironmentStats;
  /** True while environment-owned lights are on. */
  lightingEnabled: boolean;
  /** Projected decals placed in the room. */
  decalCount: number;
}

/** Material laboratory sample description. */
export interface FidelityMaterialSample {
  /** Sample identifier. */
  id: string;
  /** Display label. */
  label: string;
  /** Generated surface family. */
  surface: SurfaceType;
  /** Overlay layer types baked into the surface maps. */
  layers: SurfaceLayerType[];
  /** Swatch geometry description. */
  shape: string;
  /** Built material type. */
  materialType: string;
}

/** Material laboratory details. */
export interface FidelityMaterialsDetails {
  /** Sample descriptions in grid order. */
  samples: FidelityMaterialSample[];
  /** Live material handles owned by the engine. */
  materialCount: number;
}

/** Mode-specific snapshot details. */
export interface FidelityDetails {
  /** Furniture mode details, when active. */
  furniture?: FidelityFurnitureDetails;
  /** Machine mode details, when active. */
  machine?: FidelityMachineDetails;
  /** Creature mode details, when active. */
  creature?: FidelityCreatureDetails;
  /** Environment mode details, when active. */
  environment?: FidelityEnvironmentDetails;
  /** Materials mode details, when active. */
  materials?: FidelityMaterialsDetails;
}

/** Complete read-only snapshot returned by `window.__nexusFidelity.snapshot()`. */
export interface FidelitySnapshot {
  /** Selected graphics backend. */
  readonly backend: Backend;
  /** True after the initial scene is ready. */
  readonly ready: boolean;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Active showcase mode. */
  readonly mode: FidelityMode;
  /** Active camera view identifier. */
  readonly view: string;
  /** Active geometry quality profile. */
  readonly quality: QualityProfile;
  /** Recorded frame count. */
  readonly frames: number;
  /** Engine statistics. */
  readonly stats: NexusStats;
  /** Camera state. */
  readonly camera: {
    readonly position: Vec3;
    readonly target: Vec3;
    readonly fov: number;
  };
  /** Available camera views of the active mode. */
  readonly views: readonly string[];
  /** Mode-specific details. */
  readonly details: FidelityDetails;
  /** Resources composed by the active mode. */
  readonly active: Record<string, boolean>;
  /** Engine errors reported during the session. */
  readonly errors: readonly string[];
}

/** Test and automation handle exposed as `window.__nexusFidelity`. */
export interface FidelityHandle {
  /** Engine handle. */
  readonly nexus: Nexus;
  /** Selected graphics backend. */
  readonly backend: Backend;
  /** True after the initial scene is ready. */
  readonly ready: boolean;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Builds and activates a mode. */
  setMode(mode: FidelityMode, options?: { view?: string }): Promise<void>;
  /** Applies one camera view of the active mode. */
  setView(viewId: string): void;
  /** Changes the geometry quality profile and rebuilds the active mode. */
  setQuality(quality: QualityProfile): Promise<void>;
  /** Pauses or resumes the crank mechanism. */
  setMachinePaused(paused: boolean): void;
  /** Switches the creature clip and leaves the patrol path. */
  setCreatureState(state: CharacterState): void;
  /** Enables or disables creature patrol locomotion. */
  setCreaturePatrol(enabled: boolean): void;
  /** Advances animation and rendering by a deterministic number of seconds. */
  step(seconds: number): void;
  /** Returns a full snapshot. */
  snapshot(): FidelitySnapshot;
  /** Stops the loop and releases every engine resource. */
  dispose(): Promise<void>;
}

declare global {
  interface Window {
    __nexusFidelity?: FidelityHandle;
    __nexusFidelityError?: string;
  }
}

const MODES: readonly FidelityMode[] = [
  'furniture',
  'machine',
  'creature',
  'environment',
  'materials',
];
const QUALITIES: readonly QualityProfile[] = ['standard', 'high', 'ultra', 'cinematic'];
const PIPELINE_QUALITY: Record<QualityProfile, 'medium' | 'high' | 'ultra' | 'cinematic'> = {
  standard: 'medium',
  high: 'high',
  ultra: 'ultra',
  cinematic: 'cinematic',
};
const CREATURE_STATES: readonly CharacterState[] = [
  'idle',
  'walk',
  'run',
  'stalk',
  'lunge',
  'attack',
  'roar',
  'turn',
];
const CREATURE_UI_STATES: readonly CharacterState[] = [
  'idle',
  'walk',
  'run',
  'stalk',
  'lunge',
  'roar',
  'turn',
];

const MODE_INFO: Record<FidelityMode, { title: string; subtitle: string; note: string }> = {
  furniture: {
    title: 'Furniture close-up',
    subtitle: 'Executive desk and armchair at close inspection range',
    note: 'Preset desk with plank top, three-drawer pedestal, steel legs, cable grommet and layered wood, metal and fabric.',
  },
  machine: {
    title: 'Mechanical motion',
    subtitle: 'Industrial machine driven by a live crank-slider mechanism',
    note: 'Preset machine plus a custom crank wheel, connecting rod and slider animated every frame. Pause or step the crank.',
  },
  creature: {
    title: 'Original creature',
    subtitle: 'Hollow stalker with skinned clips, look-at and patrol locomotion',
    note: 'Procedural creature rig with secondary tail motion. Patrol turns and moves the creature; clip buttons switch states.',
  },
  environment: {
    title: 'Modular interior',
    subtitle: 'Research laboratory assembled from modular shell and props',
    note: 'Paneled walls, tiled floor, ceiling fixtures, vents, pipe runs, doors, lights and laboratory props.',
  },
  materials: {
    title: 'Material laboratory',
    subtitle: 'Twelve layered PBR surfaces under studio lighting',
    note: 'Procedural surfaces and overlays across metal, wood, concrete, glass, fabric, plastic, organic, rust, stone, water and soil.',
  },
};

const FURNITURE_VIEWS: readonly FidelityView[] = [
  { id: 'hero', label: 'Hero', position: [2.45, 1.5, 3.05], target: [0.0, 0.58, 0.22], fov: 42 },
  { id: 'tabletop', label: 'Desktop', position: [0.92, 1.02, 0.86], target: [0.18, 0.77, -0.02], fov: 34 },
  { id: 'drawers', label: 'Drawers', position: [-1.42, 0.62, 1.55], target: [-0.5, 0.44, 0.34], fov: 34 },
  { id: 'joinery', label: 'Joinery', position: [1.32, 0.56, 1.16], target: [0.54, 0.62, 0.16], fov: 36 },
];

const MACHINE_VIEWS: readonly FidelityView[] = [
  { id: 'hero', label: 'Hero', position: [2.15, 1.55, 3.25], target: [0.15, 0.82, 0.1], fov: 42 },
  { id: 'casing', label: 'Machine', position: [-1.35, 1.15, 2.35], target: [-0.5, 0.85, 0.15], fov: 38 },
  { id: 'mechanism', label: 'Crank', position: [1.55, 1.22, 1.68], target: [0.92, 0.98, 0.25], fov: 36 },
  { id: 'rear', label: 'Rear', position: [-2.1, 1.5, -2.5], target: [-0.5, 0.9, 0.0], fov: 40 },
];

const CREATURE_VIEWS: readonly FidelityView[] = [
  { id: 'hero', label: 'Hero', position: [2.7, 1.65, 3.5], target: [0, 1.15, 0], fov: 42 },
  { id: 'head', label: 'Head', position: [1.3, 2.32, 2.1], target: [0.02, 1.98, 0.1], fov: 36 },
  { id: 'side', label: 'Side', position: [3.25, 1.35, 0.6], target: [0, 1.15, 0], fov: 40 },
  { id: 'wide', label: 'Wide', position: [3.5, 2.15, 4.3], target: [0, 1.05, 0], fov: 44 },
];

const ENVIRONMENT_VIEWS: readonly FidelityView[] = [
  { id: 'wide', label: 'Wide', position: [0.45, 1.78, 3.3], target: [0.0, 1.05, -1.6], fov: 64 },
  { id: 'bench', label: 'Lab bench', position: [-0.05, 1.5, -0.65], target: [-0.84, 0.95, -2.9], fov: 48 },
  { id: 'machine', label: 'Machine', position: [0.85, 1.48, -0.55], target: [2.1, 0.98, -2.72], fov: 46 },
  { id: 'console', label: 'Console', position: [0.35, 1.55, 2.9], target: [-1.68, 0.95, 1.26], fov: 46 },
];

const MATERIAL_VIEWS: readonly FidelityView[] = [
  { id: 'all', label: 'All samples', position: [0, 2.55, 5.05], target: [0, 0.82, 0.0], fov: 40 },
  { id: 'metals', label: 'Metals & stone', position: [-0.4, 2.45, 1.5], target: [-0.4, 0.84, -1.0], fov: 42 },
  { id: 'mid', label: 'Wood & cloth', position: [0, 2.65, 2.75], target: [0, 0.84, 0.05], fov: 44 },
  { id: 'front', label: 'Glass & organic', position: [0, 2.05, 3.9], target: [0, 0.84, 1.05], fov: 44 },
];

const VIEW_MAP: Record<FidelityMode, readonly FidelityView[]> = {
  furniture: FURNITURE_VIEWS,
  machine: MACHINE_VIEWS,
  creature: CREATURE_VIEWS,
  environment: ENVIRONMENT_VIEWS,
  materials: MATERIAL_VIEWS,
};

interface MaterialSampleDefinition {
  readonly id: string;
  readonly label: string;
  readonly shape: 'sphere' | 'roundedBox' | 'cylinder' | 'torus';
  readonly shapeLabel: string;
  readonly options: LayeredMaterialOptions;
}

const MATERIAL_SAMPLES: readonly MaterialSampleDefinition[] = [
  {
    id: 'brushed-metal',
    label: 'Brushed metal',
    shape: 'sphere',
    shapeLabel: 'sphere',
    options: {
      surface: 'metal',
      seed: 11,
      repeat: [2, 2],
      base: { color: '#c7ccd4' },
      layers: [
        { type: 'scratches', opacity: 0.35, scale: 5 },
        { type: 'fingerprints', opacity: 0.32, scale: 3 },
      ],
    },
  },
  {
    id: 'painted-steel',
    label: 'Chipped paint steel',
    shape: 'roundedBox',
    shapeLabel: 'rounded block',
    options: {
      surface: 'metal',
      seed: 19,
      repeat: [2, 2],
      base: { color: '#3d6ea8' },
      layers: [
        { type: 'paint-chips', color: '#aaa9a3', roughness: 0.38, metalness: 0.9, opacity: 0.8, threshold: 0.48, scale: 3 },
        { type: 'oxidation', color: '#6e3b1f', opacity: 0.38, threshold: 0.54, scale: 3 },
      ],
    },
  },
  {
    id: 'rust',
    label: 'Rusted iron',
    shape: 'cylinder',
    shapeLabel: 'cylinder',
    options: {
      surface: 'rust',
      seed: 27,
      repeat: [2, 2],
      base: { color: '#b5653d' },
      layers: [
        { type: 'wear', color: '#5a5550', roughness: 0.4, metalness: 0.75, opacity: 0.3, scale: 2.5 },
        { type: 'oxidation', opacity: 0.32, threshold: 0.48, scale: 3 },
      ],
    },
  },
  {
    id: 'mossy-stone',
    label: 'Mossy stone',
    shape: 'torus',
    shapeLabel: 'torus',
    options: {
      surface: 'stone',
      seed: 33,
      repeat: [2, 2],
      base: { color: '#9a9a94' },
      layers: [
        { type: 'moss', color: '#4e6b3a', opacity: 0.65, threshold: 0.42, scale: 2.4 },
        { type: 'cracks', color: '#33322e', opacity: 0.5, threshold: 0.5, scale: 2.5 },
      ],
    },
  },
  {
    id: 'oak-wood',
    label: 'Worn oak',
    shape: 'sphere',
    shapeLabel: 'sphere',
    options: {
      surface: 'wood',
      seed: 41,
      repeat: [2, 2],
      base: { color: '#ffffff' },
      layers: [
        { type: 'wear', color: '#5a4028', opacity: 0.32, threshold: 0.5, scale: 2 },
        { type: 'scratches', opacity: 0.24, scale: 4 },
      ],
    },
  },
  {
    id: 'wet-concrete',
    label: 'Wet concrete',
    shape: 'roundedBox',
    shapeLabel: 'rounded block',
    options: {
      surface: 'concrete',
      seed: 47,
      repeat: [2, 2],
      base: { color: '#b7b5ae' },
      layers: [
        { type: 'wet', color: '#484d55', opacity: 0.55, threshold: 0.42, scale: 2 },
        { type: 'cracks', color: '#2c2e30', opacity: 0.5, threshold: 0.5, scale: 2.5 },
      ],
    },
  },
  {
    id: 'woven-fabric',
    label: 'Woven fabric',
    shape: 'cylinder',
    shapeLabel: 'cylinder',
    options: {
      surface: 'fabric',
      seed: 53,
      repeat: [2, 2],
      base: { color: '#a04f52' },
      layers: [{ type: 'dirt', color: '#3b2b28', opacity: 0.25, scale: 2 }],
    },
  },
  {
    id: 'coated-plastic',
    label: 'Coated plastic',
    shape: 'torus',
    shapeLabel: 'torus',
    options: {
      surface: 'plastic',
      seed: 59,
      repeat: [2, 2],
      base: { color: '#e3a13b' },
      layers: [
        { type: 'scratches', opacity: 0.22, scale: 4 },
        { type: 'fingerprints', opacity: 0.34, scale: 3 },
      ],
    },
  },
  {
    id: 'lab-glass',
    label: 'Lab glass',
    shape: 'sphere',
    shapeLabel: 'sphere',
    options: {
      surface: 'glass',
      seed: 61,
      repeat: [2, 2],
      base: { color: '#bfe2f2', roughness: 0.1, metalness: 0 },
      layers: [
        { type: 'dirt', opacity: 0.18, threshold: 0.55, scale: 2 },
        { type: 'fingerprints', opacity: 0.42, scale: 3 },
      ],
    },
  },
  {
    id: 'organic-hide',
    label: 'Organic hide',
    shape: 'roundedBox',
    shapeLabel: 'rounded block',
    options: {
      surface: 'organic',
      seed: 67,
      repeat: [2, 2],
      base: { color: '#8eab7d' },
      layers: [{ type: 'moss', color: '#4f6b3d', opacity: 0.35, threshold: 0.48, scale: 2 }],
    },
  },
  {
    id: 'water',
    label: 'Pooled water',
    shape: 'cylinder',
    shapeLabel: 'cylinder',
    options: {
      surface: 'water',
      seed: 71,
      repeat: [2, 2],
      base: { color: '#5f99b5' },
      layers: [],
    },
  },
  {
    id: 'dry-soil',
    label: 'Dry soil',
    shape: 'torus',
    shapeLabel: 'torus',
    options: {
      surface: 'dirt',
      seed: 79,
      repeat: [2, 2],
      base: { color: '#8a6b4e' },
      layers: [{ type: 'wear', color: '#4b4038', opacity: 0.25, scale: 2 }],
    },
  },
];

interface MachineRuntime {
  readonly machine: NexusModel;
  readonly wheel: NexusModelInstance;
  readonly rod: NexusModelInstance;
  readonly slider: NexusModelInstance;
  readonly machineStats: ModelStats;
  readonly decalCount: number;
}

interface CreatureRuntime {
  readonly creature: NexusCharacter;
  patrol: boolean;
  manualState: CharacterState;
  rotationY: number;
  oneShotRemaining: number;
}

interface EnvironmentRuntime {
  readonly environment: NexusEnvironment;
  readonly decalCount: number;
}

interface FurnitureRuntime {
  readonly desk: NexusModel;
  readonly deskStats: ModelStats;
  readonly chairStats: ModelStats;
  readonly decalCount: number;
}

interface MaterialsRuntime {
  readonly samples: FidelityMaterialSample[];
}

const MACHINE_MECHANISM = {
  centerX: 1.04,
  centerY: 1.02,
  centerZ: 0.252,
  wheelRadius: 0.19,
  pinRadius: 0.14,
  rodLength: 0.46,
  rodZ: 0.3,
  sliderZ: 0.285,
  sliderY: 1.02,
} as const;

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element as T;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function radToDeg(radians: number): number {
  return (radians * 180) / Math.PI;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function parseMode(value: string | null): FidelityMode {
  return MODES.includes(value as FidelityMode) ? (value as FidelityMode) : 'furniture';
}

function parseQuality(value: string | null): QualityProfile {
  return QUALITIES.includes(value as QualityProfile) ? (value as QualityProfile) : 'high';
}

function specSubtract(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function specAdd(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function setPressed(button: HTMLElement, pressed: boolean): void {
  button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
}

async function main(): Promise<void> {
  const canvas = byId<HTMLCanvasElement>('stage');
  const loading = byId<HTMLDivElement>('loading');
  const badge = byId<HTMLDivElement>('backend-badge');
  const liveStats = byId<HTMLDivElement>('live-stats');
  const sceneTitle = byId<HTMLHeadingElement>('scene-title');
  const sceneTagline = byId<HTMLParagraphElement>('scene-tagline');
  const viewButtons = byId<HTMLDivElement>('view-buttons');
  const viewNote = byId<HTMLParagraphElement>('view-note');
  const extraSection = byId<HTMLElement>('extra-section');
  const extraTitle = byId<HTMLHeadingElement>('extra-title');
  const extraControls = byId<HTMLDivElement>('extra-controls');
  const qualitySection = byId<HTMLElement>('quality-section');
  const detailsTitle = byId<HTMLHeadingElement>('details-title');
  const detailsList = byId<HTMLDListElement>('details-list');
  const parameterString = window.location.search;
  const params = new URLSearchParams(parameterString);
  const backendParam = params.get('backend') === 'webgl2' ? 'webgl2' : 'auto';
  const requestedView = params.get('view');
  const requestedMode = parseMode(params.get('mode'));

  const errors: string[] = [];
  const setLoading = (visible: boolean, message = 'Building high-fidelity scene…'): void => {
    loading.textContent = message;
    loading.hidden = !visible;
  };
  setLoading(true);

  const nexus: Nexus = await createNexus({
    canvas,
    backend: backendParam,
    pixelRatio: 1,
    antialias: true,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1.06,
  });

  badge.dataset['backend'] = nexus.backend;
  badge.textContent = nexus.backend === 'webgpu' ? 'WebGPU' : 'WebGL2';

  let mode: FidelityMode = requestedMode;
  let viewId = '';
  let quality: QualityProfile = parseQuality(params.get('quality'));
  let ready = false;
  let disposed = false;
  let activeScene: NexusScene | null = null;
  let activeCamera: NexusCamera | null = null;
  let activeViews: readonly FidelityView[] = [];
  let cleanups: (() => void)[] = [];
  let furnitureRuntime: FurnitureRuntime | null = null;
  let machineRuntime: MachineRuntime | null = null;
  let creatureRuntime: CreatureRuntime | null = null;
  let environmentRuntime: EnvironmentRuntime | null = null;
  let materialsRuntime: MaterialsRuntime | null = null;
  let activeDecals: NexusDecal[] = [];

  let viewTarget: Vec3 = [0, 1, 0];
  let cameraOffset: Vec3 = [0, 1, 4];
  let cameraFov = 42;
  let actualTarget: Vec3 = [0, 1, 0];

  let machineAngle = 0;
  let machinePaused = false;
  let patrolTime = 0;
  let animClock = 0;
  let manualStep = false;
  let uiClock = 0;
  let chain: Promise<void> = Promise.resolve();

  const applyCamera = (): void => {
    if (activeCamera === null) return;
    let target: Vec3 = [viewTarget[0], viewTarget[1], viewTarget[2]];
    if (mode === 'creature' && creatureRuntime !== null && creatureRuntime.patrol) {
      const position = creatureRuntime.creature.snapshot().position;
      target = [
        viewTarget[0] + position[0],
        viewTarget[1] + position[1],
        viewTarget[2] + position[2],
      ];
    }
    actualTarget = target;
    const position = specAdd(target, cameraOffset);
    activeCamera.setFov(cameraFov);
    activeCamera.setPosition(position[0], position[1], position[2]);
    activeCamera.lookAt(target[0], target[1], target[2]);
  };

  const updateMachine = (): void => {
    if (machineRuntime === null) return;
    const m = MACHINE_MECHANISM;
    const theta = machineAngle;
    const sin = Math.sin(theta);
    const cos = Math.cos(theta);
    const pinX = m.centerX + m.pinRadius * cos;
    const pinY = m.centerY + m.pinRadius * sin;
    const horizontal = Math.sqrt(m.rodLength * m.rodLength - m.pinRadius * m.pinRadius * sin * sin);
    const sliderX = pinX - horizontal;
    const rodAngle = Math.atan2(pinY - m.centerY, pinX - sliderX);
    machineRuntime.wheel.setRotation(0, 0, radToDeg(theta));
    machineRuntime.rod
      .setPosition((pinX + sliderX) / 2, (pinY + m.centerY) / 2, m.rodZ)
      .setRotation(0, 0, radToDeg(rodAngle));
    machineRuntime.slider.setPosition(sliderX, m.sliderY, m.sliderZ);
  };

  const tickInternal = (delta: number): void => {
    if (machineRuntime !== null && !machinePaused && delta > 0) {
      machineAngle = (machineAngle + delta * 1.55) % (Math.PI * 2);
      updateMachine();
    }
    if (creatureRuntime !== null) {
      const runtime = creatureRuntime;
      animClock += delta;
      if (runtime.patrol) {
        patrolTime += delta;
        const angle = patrolTime * 0.52;
        const radius = 1.12;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        const yDeg = radToDeg(-angle);
        runtime.creature.setPosition(x, 0, z);
        runtime.creature.setRotation(0, yDeg, 0);
        runtime.rotationY = yDeg;
        runtime.creature.consumeRootMotion();
        runtime.creature.setLookAt([Math.sin(animClock * 0.75) * 1.5, 1.35, 2.8], {
          joint: 'head',
          weight: 0.65,
          maxAngle: 38,
        });
        applyCamera();
      } else {
        if (runtime.oneShotRemaining > 0 && delta > 0) {
          runtime.oneShotRemaining -= delta;
          if (runtime.oneShotRemaining <= 0) {
            runtime.oneShotRemaining = 0;
            runtime.manualState = 'idle';
            runtime.creature.play('idle', { fadeSeconds: 0.3 });
            renderExtraControls();
          }
        }
        runtime.creature.setLookAt([Math.sin(animClock * 0.75) * 1.5, 1.35, 2.8], {
          joint: 'head',
          weight: 0.65,
          maxAngle: 38,
        });
      }
    }
  };

  const disposeActive = (): void => {
    const pending = cleanups;
    cleanups = [];
    for (const decal of activeDecals) {
      try {
        decal.dispose();
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }
    activeDecals = [];
    machineRuntime = null;
    creatureRuntime = null;
    environmentRuntime = null;
    furnitureRuntime = null;
    materialsRuntime = null;
    for (const cleanup of pending) {
      try {
        cleanup();
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }
    if (activeScene !== null) {
      try {
        nexus.scenes.remove(activeScene);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }
    activeScene = null;
    activeCamera = null;
    activeViews = [];
  };

  const addStageSurface = (
    nx: Nexus,
    options: LayeredMaterialOptions,
  ): NexusMaterial => nx.materials.createLayered(options);

  const addDirectional = (
    scene: NexusScene,
    options: {
      name: string;
      color: string;
      intensity: number;
      position: Vec3;
      target: Vec3;
      castShadow: boolean;
      shadowSize?: number;
    },
  ): void => {
    scene.lights.add({
      type: 'directional',
      name: options.name,
      color: options.color,
      intensity: options.intensity,
      position: options.position,
      target: options.target,
      castShadow: options.castShadow,
      ...(options.castShadow
        ? {
            shadowMapSize: 1024,
            shadowCameraSize: options.shadowSize ?? 5.5,
            shadowNear: 0.1,
            shadowFar: 24,
            shadowBias: -0.0006,
          }
        : {}),
    });
  };

  const addWarmFill = (scene: NexusScene, position: Vec3, intensity: number, color = '#ffc48a'): void => {
    scene.lights.add({
      type: 'point',
      name: 'Warm fill',
      color,
      intensity,
      position,
      distance: 11,
      decay: 2,
    });
  };

  const addDecal = (scene: NexusScene, options: Omit<DecalOptions, 'scene'>): NexusDecal => {
    const decal = nexus.decals.add({ scene, ...options });
    activeDecals.push(decal);
    return decal;
  };

  const configurePipeline = (): void => {
    nexus.pipeline.configure({
      quality: PIPELINE_QUALITY[quality],
      ao: { enabled: true, radius: 0.55, thickness: 1, intensity: 0.78, samples: 12, resolutionScale: 0.5, fallback: false },
      bloom: { enabled: true, strength: 0.22, radius: 0.5, threshold: 0.88, fallback: false },
      colorGrading: { enabled: true, brightness: 1, contrast: 1.06, saturation: 1.05, temperature: 0.04, tint: 0, fallback: false },
      antiAliasing: { enabled: true, mode: 'smaa', fallback: false },
    });
  };

  const buildFurniture = (scene: NexusScene): void => {
    const stageFloor = addStageSurface(nexus, {
      name: 'Furniture studio floor',
      surface: 'stone',
      seed: 7,
      size: 256,
      repeat: [4, 4],
      base: { color: '#6f6b63' },
      layers: [{ type: 'wear', color: '#3a3631', opacity: 0.24, scale: 2 }],
    });
    const stageWall = addStageSurface(nexus, {
      name: 'Furniture studio wall',
      surface: 'concrete',
      seed: 9,
      size: 256,
      repeat: [2, 2],
      base: { color: '#7d7a73' },
      layers: [{ type: 'dirt', opacity: 0.2, scale: 2 }],
    });
    const stageBuilder = nexus.modeling.create({ name: 'Furniture stage', quality: 'high' });
    stageBuilder
      .add({
        shape: 'roundedBox',
        width: 11,
        height: 0.12,
        depth: 11,
        radius: 0.02,
        segments: 2,
        material: stageFloor,
        position: [0, -0.06, 0],
      })
      .add({
        shape: 'box',
        width: 11,
        height: 5.4,
        depth: 0.16,
        bevel: 0.02,
        bevelSegments: 2,
        material: stageWall,
        position: [0, 2.7, -2.65],
      })
      .add({
        shape: 'roundedBox',
        width: 11,
        height: 0.14,
        depth: 0.1,
        radius: 0.02,
        segments: 2,
        material: 'dark',
        position: [0, 0.07, -2.54],
      });
    const stage = stageBuilder.build();
    stage.instantiate({ scene, name: 'Furniture stage', castShadow: false, receiveShadow: true });
    cleanups.push(() => stage.dispose());

    const desk = nexus.modeling.build('desk', {
      name: 'Executive desk',
      variant: 'executive',
      quality,
      detail: 1.15,
      seed: 3,
    });
    const deskInstance = desk.instantiate({ scene, name: 'Executive desk' });
    const chair = nexus.modeling.build('chair', {
      name: 'Armchair',
      variant: 'armchair',
      quality,
      seed: 5,
    });
    chair.instantiate({
      scene,
      name: 'Armchair',
      position: [0.34, 0, 1.3],
      rotation: [0, 192, 0],
    });
    // Projected decals: a maker plate on the front apron, wear marks on the desktop, and an ink stamp on a drawer.
    const deskBounds = new Box3().setFromObject(deskInstance.object);
    const deskWidth = deskBounds.max.x - deskBounds.min.x;
    const deskHeight = deskBounds.max.y;
    const deskFront = deskBounds.max.z;
    const furnitureDecals = [
      addDecal(scene, {
        target: deskInstance,
        design: 'label',
        text: 'NEXUS DESIGN',
        name: 'Desk maker plate',
        position: [deskBounds.max.x - deskWidth * 0.2, deskHeight - 0.108, deskFront],
        normal: [0, 0, 1],
        size: [0.3, 0.075],
        depth: 0.2,
        offset: 0.002,
        opacity: 1,
        roughness: 0.5,
        metalness: 0.05,
        resolution: 256,
        seed: 3,
      }),
      addDecal(scene, {
        target: deskInstance,
        design: 'scratch',
        name: 'Desktop wear',
        position: [deskBounds.max.x - deskWidth * 0.14, deskHeight + 0.03, deskFront - 0.24],
        normal: [0, 1, 0],
        rotation: 24,
        size: [0.4, 0.3],
        depth: 0.1,
        offset: 0.0008,
        color: '#d8c3a0',
        opacity: 0.5,
        roughness: 0.8,
        resolution: 256,
        seed: 5,
      }),
    ];
    furnitureRuntime = {
      desk,
      deskStats: desk.stats,
      chairStats: chair.stats,
      decalCount: furnitureDecals.length,
    };
    cleanups.push(() => chair.dispose(), () => desk.dispose());
  };

  const buildMachine = (scene: NexusScene): void => {
    const stageFloor = addStageSurface(nexus, {
      name: 'Machine studio floor',
      surface: 'concrete',
      seed: 13,
      size: 256,
      repeat: [5, 5],
      base: { color: '#3f434a' },
      layers: [
        { type: 'wear', opacity: 0.25, scale: 2 },
        { type: 'scratches', opacity: 0.18, scale: 5 },
      ],
    });
    const stageBuilder = nexus.modeling.create({ name: 'Machine stage', quality: 'high' });
    stageBuilder.add({
      shape: 'roundedBox',
      width: 16,
      height: 0.14,
      depth: 16,
      radius: 0.03,
      segments: 2,
      material: stageFloor,
      position: [0, -0.07, 0],
    });
    const stage = stageBuilder.build();
    stage.instantiate({ scene, name: 'Machine stage', castShadow: false, receiveShadow: true });
    cleanups.push(() => stage.dispose());

    const mechanismPalette = {
      metal: addStageSurface(nexus, {
        name: 'Showcase brushed steel',
        surface: 'metal',
        seed: 203,
        size: 256,
        repeat: [1, 1],
        normalStrength: 0.5,
        base: { color: '#c3c9d1', metalness: 0.95 },
        layers: [{ type: 'scratches', opacity: 0.14, threshold: 0.68, scale: 3 }],
      }),
      dark: addStageSurface(nexus, {
        name: 'Showcase gunmetal',
        surface: 'metal',
        seed: 209,
        size: 256,
        repeat: [1, 1],
        normalStrength: 0.5,
        base: { color: '#2f343b', metalness: 0.88 },
        layers: [{ type: 'dirt', opacity: 0.22, threshold: 0.6 }],
      }),
      accent: addStageSurface(nexus, {
        name: 'Showcase brass',
        surface: 'metal',
        seed: 211,
        size: 256,
        repeat: [1, 1],
        normalStrength: 0.45,
        base: { color: '#c99c52', metalness: 1 },
      }),
    };
    const machine = nexus.modeling.build('machine', {
      name: 'Industrial machine',
      variant: 'cabinet',
      quality,
      seed: 7,
      palette: mechanismPalette,
    });
    const machineInstance = machine.instantiate({ scene, name: 'Industrial machine', position: [-0.55, 0, -0.05] });

    const frameBuilder = nexus.modeling.create({ name: 'Crank frame', quality: 'high', palette: mechanismPalette });
    frameBuilder
      .add({
        shape: 'roundedBox',
        width: 1.2,
        height: 0.18,
        depth: 0.56,
        radius: 0.025,
        segments: 2,
        material: 'dark',
        position: [0.845, 0.09, 0.05],
      })
      .add({
        shape: 'roundedBox',
        width: 1.15,
        height: 1.45,
        depth: 0.08,
        radius: 0.02,
        segments: 2,
        material: 'dark',
        position: [0.845, 0.905, 0.16],
      })
      .panel({
        center: [0.845, 0.905, 0.205],
        size: [1.05, 1.34, 0.025],
        bevel: 0.01,
        material: 'metal',
        inset: true,
        fasteners: true,
        fastenerMaterial: 'accent',
      })
      .add({
        shape: 'box',
        width: 0.7,
        height: 0.03,
        depth: 0.02,
        bevel: 0.006,
        bevelSegments: 2,
        material: 'metal',
        position: [0.64, 1.115, 0.218],
      })
      .add({
        shape: 'box',
        width: 0.7,
        height: 0.03,
        depth: 0.02,
        bevel: 0.006,
        bevelSegments: 2,
        material: 'metal',
        position: [0.64, 0.925, 0.218],
      })
      .fasteners({
        kind: 'bolt',
        positions: [
          [0.3, 0.11, 0.331],
          [0.845, 0.11, 0.331],
          [1.39, 0.11, 0.331],
        ],
        normal: [0, 0, 1],
        radius: 0.016,
        height: 0.012,
        material: 'accent',
      });
    const frame = frameBuilder.build();
    frame.instantiate({ scene, name: 'Crank frame' });
    cleanups.push(() => frame.dispose());

    const wheelBuilder = nexus.modeling.create({ name: 'Flywheel', quality: 'high', palette: mechanismPalette });
    wheelBuilder
      .add({
        shape: 'torus',
        radius: 0.19,
        tube: 0.028,
        radialSegments: 14,
        tubularSegments: 40,
        material: 'metal',
      })
      .add({
        shape: 'torus',
        radius: 0.105,
        tube: 0.018,
        radialSegments: 12,
        tubularSegments: 32,
        material: 'dark',
      })
      .add({
        shape: 'cylinder',
        radiusTop: 0.055,
        radiusBottom: 0.055,
        height: 0.075,
        radialSegments: 24,
        material: 'accent',
        rotation: [90, 0, 0],
      });
    for (let index = 0; index < 4; index += 1) {
      wheelBuilder.add({
        shape: 'box',
        width: 0.36,
        height: 0.032,
        depth: 0.03,
        bevel: 0.006,
        bevelSegments: 2,
        material: 'metal',
        rotation: [0, 0, index * 45],
      });
    }
    wheelBuilder.add({
      shape: 'cylinder',
      radiusTop: 0.024,
      radiusBottom: 0.024,
      height: 0.075,
      radialSegments: 16,
      material: 'accent',
      position: [MACHINE_MECHANISM.pinRadius, 0, 0.03],
      rotation: [90, 0, 0],
    });
    const wheelTemplate = wheelBuilder.build();

    const rodBuilder = nexus.modeling.create({ name: 'Connecting rod', quality: 'high', palette: mechanismPalette });
    rodBuilder
      .add({
        shape: 'box',
        width: MACHINE_MECHANISM.rodLength,
        height: 0.032,
        depth: 0.026,
        bevel: 0.007,
        bevelSegments: 2,
        material: 'metal',
      })
      .add({
        shape: 'box',
        width: 0.12,
        height: 0.02,
        depth: 0.034,
        bevel: 0.004,
        bevelSegments: 1,
        material: 'dark',
        position: [0.04, 0, 0.001],
      });
    for (const side of [-1, 1]) {
      rodBuilder.add({
        shape: 'cylinder',
        radiusTop: 0.034,
        radiusBottom: 0.034,
        height: 0.044,
        radialSegments: 18,
        material: 'accent',
        position: [(side * MACHINE_MECHANISM.rodLength) / 2, 0, 0],
        rotation: [90, 0, 0],
      });
    }
    const rodTemplate = rodBuilder.build();

    const sliderBuilder = nexus.modeling.create({ name: 'Crank slider', quality: 'high', palette: mechanismPalette });
    sliderBuilder
      .add({
        shape: 'roundedBox',
        width: 0.19,
        height: 0.17,
        depth: 0.11,
        radius: 0.02,
        segments: 2,
        material: 'accent',
      })
      .add({
        shape: 'roundedBox',
        width: 0.13,
        height: 0.11,
        depth: 0.028,
        radius: 0.01,
        segments: 2,
        material: 'dark',
        position: [0, 0, 0.052],
      })
      .add({
        shape: 'box',
        width: 0.155,
        height: 0.022,
        depth: 0.03,
        bevel: 0.004,
        bevelSegments: 1,
        material: 'metal',
        position: [0, 0.068, 0.05],
      });
    const sliderTemplate = sliderBuilder.build();

    const m = MACHINE_MECHANISM;
    const wheel = wheelTemplate.instantiate({
      scene,
      name: 'Flywheel',
      position: [m.centerX, m.centerY, m.centerZ],
    });
    const rod = rodTemplate.instantiate({ scene, name: 'Connecting rod', position: [0.6, m.centerY, m.rodZ] });
    const slider = sliderTemplate.instantiate({ scene, name: 'Crank slider', position: [0.6, m.sliderY, m.sliderZ] });
    // Projected decals: warning sign on the door, data plate on the housing, rust bloom near the lower door edge.
    const machineBounds = new Box3().setFromObject(machineInstance.object);
    const machineWidth = machineBounds.max.x - machineBounds.min.x;
    const machineHeight = machineBounds.max.y - machineBounds.min.y;
    const machineFront = machineBounds.max.z;
    const machineDecals = [
      addDecal(scene, {
        target: machineInstance,
        design: 'warning',
        name: 'Door warning sign',
        position: [machineBounds.min.x + machineWidth * 0.29, machineBounds.min.y + machineHeight * 0.42, machineFront],
        normal: [0, 0, 1],
        size: [0.19, 0.19],
        depth: 0.2,
        offset: 0.002,
        opacity: 0.96,
        roughness: 0.55,
        resolution: 256,
        seed: 4,
      }),
      addDecal(scene, {
        target: machineInstance,
        design: 'label',
        text: 'PRESS UNIT',
        name: 'Machine data plate',
        position: [machineBounds.max.x - machineWidth * 0.22, machineBounds.min.y + machineHeight * 0.68, machineFront],
        normal: [0, 0, 1],
        size: [0.28, 0.1],
        depth: 0.2,
        offset: 0.002,
        opacity: 1,
        roughness: 0.55,
        metalness: 0.05,
        resolution: 256,
        seed: 8,
      }),
      addDecal(scene, {
        target: machineInstance,
        design: 'rust',
        name: 'Door rust bloom',
        position: [machineBounds.min.x + machineWidth * 0.22, machineBounds.min.y + machineHeight * 0.3, machineFront],
        normal: [0, 0, 1],
        size: [0.3, 0.22],
        depth: 0.2,
        offset: 0.002,
        color: '#7d3f1c',
        opacity: 0.62,
        roughness: 0.85,
        seed: 6,
      }),
    ];
    machineAngle = 0;
    machineRuntime = {
      machine,
      wheel,
      rod,
      slider,
      machineStats: machine.stats,
      decalCount: machineDecals.length,
    };
    cleanups.push(
      () => sliderTemplate.dispose(),
      () => rodTemplate.dispose(),
      () => wheelTemplate.dispose(),
      () => machine.dispose(),
    );
    updateMachine();
  };

  const buildCreature = (scene: NexusScene): void => {
    const floor = addStageSurface(nexus, {
      name: 'Creature stage floor',
      surface: 'stone',
      seed: 21,
      size: 256,
      repeat: [4, 4],
      base: { color: '#4b4f56' },
      layers: [
        { type: 'moss', color: '#3f5735', opacity: 0.35, threshold: 0.48, scale: 2.2 },
        { type: 'wear', opacity: 0.22, scale: 3 },
      ],
    });
    const wall = addStageSurface(nexus, {
      name: 'Creature stage wall',
      surface: 'concrete',
      seed: 23,
      size: 192,
      repeat: [2, 1],
      base: { color: '#3d444e' },
      layers: [{ type: 'dirt', opacity: 0.3, scale: 2 }],
    });
    const stageBuilder = nexus.modeling.create({ name: 'Creature stage', quality: 'high' });
    stageBuilder
      .add({
        shape: 'roundedBox',
        width: 14,
        height: 0.14,
        depth: 14,
        radius: 0.03,
        segments: 2,
        material: floor,
        position: [0, -0.07, 0],
      })
      .add({
        shape: 'box',
        width: 14,
        height: 6.4,
        depth: 0.16,
        bevel: 0.02,
        bevelSegments: 2,
        material: wall,
        position: [0, 3.2, -3.3],
      })
      .add({
        shape: 'roundedBox',
        width: 14,
        height: 0.16,
        depth: 0.12,
        radius: 0.02,
        segments: 2,
        material: 'dark',
        position: [0, 0.08, -3.18],
      });
    const stage = stageBuilder.build();
    stage.instantiate({ scene, name: 'Creature stage', castShadow: false, receiveShadow: true });
    cleanups.push(() => stage.dispose());

    const creature = nexus.characters.createCreature({
      scene,
      name: 'Hollow stalker',
      preset: 'hollow-stalker',
      seed: 4,
      bodyColor: '#3f4a3d',
      membraneColor: '#4a2226',
      eyeColor: '#ffd166',
    });
    creatureRuntime = {
      creature,
      patrol: true,
      manualState: 'walk',
      rotationY: 0,
      oneShotRemaining: 0,
    };
    patrolTime = 0;
    animClock = 0;
    creature.play('walk', { fadeSeconds: 0.2 });
    cleanups.push(() => creature.dispose());
  };

  const buildEnvironment = (scene: NexusScene): void => {
    const environment = nexus.environments.build({
      scene,
      name: 'Research laboratory',
      preset: 'laboratory',
      quality,
      detail: 1.2,
      seed: 11,
      lighting: true,
      props: true,
    });
    // Projected decals: wall signage above the bench and wear marks on the floor.
    const environmentBounds = new Box3().setFromObject(environment.object);
    const wallProjectionZ = environmentBounds.min.z + 0.36;
    const environmentDecals = [
      addDecal(scene, {
        target: environment,
        design: 'warning',
        name: 'Wall hazard sign',
        position: [0.5, 2.12, wallProjectionZ],
        normal: [0, 0, 1],
        size: [0.32, 0.32],
        depth: 0.6,
        offset: 0.002,
        opacity: 0.96,
        roughness: 0.75,
        metalness: 0,
        resolution: 256,
        seed: 2,
      }),
      addDecal(scene, {
        target: environment,
        design: 'label',
        text: 'LAB 02 - SECTOR 7',
        name: 'Laboratory wall plate',
        position: [0.5, 1.78, wallProjectionZ],
        normal: [0, 0, 1],
        size: [0.56, 0.15],
        depth: 0.6,
        offset: 0.002,
        opacity: 0.94,
        roughness: 0.7,
        metalness: 0.05,
        resolution: 256,
        seed: 9,
      }),
      addDecal(scene, {
        target: environment,
        design: 'stain',
        name: 'Floor spill',
        position: [0.05, 0.035, -0.45],
        normal: [0, 1, 0],
        rotation: 18,
        size: [0.8, 0.55],
        depth: 0.08,
        offset: 0.002,
        color: '#23272b',
        opacity: 0.62,
        roughness: 0.35,
        seed: 12,
      }),
      addDecal(scene, {
        target: environment,
        design: 'scratch',
        name: 'Floor scuff marks',
        position: [0.95, 0.035, -0.75],
        normal: [0, 1, 0],
        rotation: -38,
        size: [0.68, 0.5],
        depth: 0.08,
        offset: 0.002,
        color: '#c8c2b6',
        opacity: 0.5,
        roughness: 0.6,
        resolution: 256,
        seed: 14,
      }),
    ];
    environmentRuntime = { environment, decalCount: environmentDecals.length };
    cleanups.push(() => environment.dispose());
    addDirectional(scene, {
      name: 'Laboratory ceiling fill',
      color: '#e6efff',
      intensity: 1.05,
      position: [1.4, 2.85, 2.4],
      target: [0, 0.8, -1.8],
      castShadow: false,
    });
  };

  const buildMaterials = (scene: NexusScene): void => {
    const stageFloor = addStageSurface(nexus, {
      name: 'Material stage floor',
      surface: 'concrete',
      seed: 29,
      size: 256,
      repeat: [4, 4],
      base: { color: '#3c4047' },
      layers: [{ type: 'wear', opacity: 0.24, scale: 2 }],
    });
    const stageWall = addStageSurface(nexus, {
      name: 'Material stage wall',
      surface: 'concrete',
      seed: 31,
      size: 192,
      repeat: [2, 1],
      base: { color: '#464c56' },
      layers: [{ type: 'dirt', opacity: 0.26, scale: 2 }],
    });
    const pedestalMat = addStageSurface(nexus, {
      name: 'Pedestal stone',
      surface: 'stone',
      seed: 37,
      size: 192,
      repeat: [1, 1],
      base: { color: '#2e333b' },
      layers: [{ type: 'wear', opacity: 0.2, scale: 2 }],
    });
    const trimMat = addStageSurface(nexus, {
      name: 'Pedestal trim',
      surface: 'metal',
      seed: 39,
      size: 192,
      repeat: [1, 1],
      base: { color: '#9da4ae' },
      layers: [{ type: 'scratches', opacity: 0.25, scale: 4 }],
    });

    const samples: FidelityMaterialSample[] = [];
    const builder: NexusModelBuilder = nexus.modeling.create({ name: 'Material laboratory', quality: 'high' });
    builder
      .add({
        shape: 'roundedBox',
        width: 14,
        height: 0.14,
        depth: 12,
        radius: 0.03,
        segments: 2,
        material: stageFloor,
        position: [0, -0.07, 0],
      })
      .add({
        shape: 'box',
        width: 14,
        height: 5.4,
        depth: 0.16,
        bevel: 0.02,
        bevelSegments: 2,
        material: stageWall,
        position: [0, 2.7, -2.5],
      });

    MATERIAL_SAMPLES.forEach((sample, index) => {
      const column = index % 4;
      const row = Math.floor(index / 4);
      const x = -1.65 + column * 1.1;
      const z = -0.95 + row * 1.0;
      builder
        .add({
          shape: 'roundedBox',
          width: 0.76,
          height: 0.58,
          depth: 0.76,
          radius: 0.035,
          segments: 2,
          material: pedestalMat,
          position: [x, 0.29, z],
        })
        .add({
          shape: 'roundedBox',
          width: 0.64,
          height: 0.035,
          depth: 0.64,
          radius: 0.015,
          segments: 2,
          material: trimMat,
          position: [x, 0.5975, z],
        });
      const material = nexus.materials.createLayered({
        ...sample.options,
        name: sample.label,
        size: 256,
      });
      const spin = 12 + index * 13;
      switch (sample.shape) {
        case 'sphere':
          builder.add({
            shape: 'sphere',
            radius: 0.27,
            widthSegments: 40,
            heightSegments: 28,
            material,
            position: [x, 0.895, z],
          });
          break;
        case 'roundedBox':
          builder.add({
            shape: 'roundedBox',
            width: 0.5,
            height: 0.5,
            depth: 0.5,
            radius: 0.065,
            segments: 3,
            material,
            position: [x, 0.87, z],
            rotation: [0, spin, 0],
          });
          break;
        case 'cylinder':
          builder.add({
            shape: 'cylinder',
            radiusTop: 0.215,
            radiusBottom: 0.235,
            height: 0.48,
            radialSegments: 40,
            material,
            position: [x, 0.86, z],
            rotation: [0, spin, 0],
          });
          break;
        case 'torus':
          builder.add({
            shape: 'torus',
            radius: 0.21,
            tube: 0.085,
            radialSegments: 18,
            tubularSegments: 48,
            material,
            position: [x, 0.915, z],
            rotation: [-28, spin, 0],
          });
          break;
      }
      samples.push({
        id: sample.id,
        label: sample.label,
        surface: sample.options.surface,
        layers: (sample.options.layers ?? []).map((layer) => layer.type),
        shape: sample.shapeLabel,
        materialType: material.type,
      });
    });
    const laboratory = builder.build();
    laboratory.instantiate({ scene, name: 'Material laboratory' });
    cleanups.push(() => laboratory.dispose());
    materialsRuntime = { samples };
  };

  const applyModePipeline = (): void => {
    configurePipeline();
  };

  const rebuild = (pendingView?: string | null): void => {
    disposeActive();
    materialStateReset();
    const info = MODE_INFO[mode];
    sceneTitle.textContent = info.title;
    sceneTagline.textContent = info.subtitle;
    viewNote.textContent = info.note;

    const scene = nexus.scenes.create({
      name: `Fidelity ${mode}`,
      background: '#070a0f',
    });
    activeScene = scene;
    activeViews = VIEW_MAP[mode];
    const defaultView =
      pendingView !== null && pendingView !== undefined && activeViews.some((view) => view.id === pendingView)
        ? pendingView
        : activeViews[0]!.id;
    viewId = defaultView;
    const firstSpec = activeViews.find((view) => view.id === defaultView) ?? activeViews[0]!;
    const camera = scene.cameras.add({
      name: 'Inspect camera',
      fov: firstSpec.fov,
      near: 0.05,
      far: 90,
      position: firstSpec.position,
      lookAt: firstSpec.target,
    });
    activeCamera = camera;
    viewTarget = [firstSpec.target[0], firstSpec.target[1], firstSpec.target[2]];
    cameraOffset = specSubtract(firstSpec.position, firstSpec.target);
    cameraFov = firstSpec.fov;
    actualTarget = [...viewTarget];

    switch (mode) {
      case 'furniture':
        scene.setEnvironment({ preset: 'studio', intensity: 0.58 });
        buildFurniture(scene);
        addDirectional(scene, {
          name: 'Furniture key',
          color: '#fff1dc',
          intensity: 2.9,
          position: [3.1, 4.6, 3.9],
          target: [0, 0.55, 0],
          castShadow: true,
          shadowSize: 5.5,
        });
        addWarmFill(scene, [-2.2, 1.8, 2.2], 12);
        addDirectional(scene, {
          name: 'Furniture rim',
          color: '#a8c8ff',
          intensity: 1.35,
          position: [-2.5, 3.0, -2.2],
          target: [0, 0.7, 0],
          castShadow: false,
        });
        break;
      case 'machine':
        scene.setEnvironment({ preset: 'studio', intensity: 0.52 });
        buildMachine(scene);
        addDirectional(scene, {
          name: 'Machine key',
          color: '#f2f5ff',
          intensity: 2.9,
          position: [3.2, 4.8, 4.2],
          target: [0, 0.8, 0],
          castShadow: true,
          shadowSize: 6,
        });
        addWarmFill(scene, [-2.8, 2.0, 2.4], 16, '#ffb678');
        addDirectional(scene, {
          name: 'Machine rim',
          color: '#7fb2ff',
          intensity: 1.5,
          position: [-3, 3, -3],
          target: [0, 1, 0],
          castShadow: false,
        });
        break;
      case 'creature':
        scene.setEnvironment({ preset: 'studio', intensity: 0.2 });
        buildCreature(scene);
        addDirectional(scene, {
          name: 'Creature key',
          color: '#fff0dd',
          intensity: 0.9,
          position: [2.8, 4.6, 3.4],
          target: [0, 1.2, 0],
          castShadow: true,
          shadowSize: 5.5,
        });
        addDirectional(scene, {
          name: 'Creature rim',
          color: '#ff9d6a',
          intensity: 0.55,
          position: [-2.8, 2.8, -2.4],
          target: [0, 1.3, 0],
          castShadow: false,
        });
        addWarmFill(scene, [2.2, 1.4, 2.6], 2.2, '#7fb6ff');
        break;
      case 'environment':
        scene.setEnvironment({ preset: 'studio', intensity: 0.36 });
        buildEnvironment(scene);
        break;
      case 'materials':
        scene.setEnvironment({ preset: 'studio', intensity: 0.7 });
        buildMaterials(scene);
        addDirectional(scene, {
          name: 'Material key',
          color: '#fff2e0',
          intensity: 2.9,
          position: [3.5, 5.2, 4.2],
          target: [0, 0.8, 0],
          castShadow: true,
          shadowSize: 6.5,
        });
        addWarmFill(scene, [-3.2, 2.3, 1.6], 18, '#8fc4ff');
        addWarmFill(scene, [0.2, 1.6, 3.9], 9, '#ffd6b0');
        addDirectional(scene, {
          name: 'Material rim',
          color: '#ffd0a0',
          intensity: 1.4,
          position: [-2.4, 3.1, -2.2],
          target: [0, 0.9, 0],
          castShadow: false,
        });
        break;
    }
    applyModePipeline();
    renderViewButtons();
    renderExtraControls();
    updateModeChrome();
    applyCamera();
    if (mode === 'creature') tickInternal(0);
    updateMachine();
    nexus.resize();
    nexus.renderFrame(0);
    nexus.renderFrame(0);
  };

  // Resets mode-scoped animation clocks and inputs before building a new scene.
  const materialStateReset = (): void => {
    machineAngle = 0;
    machinePaused = false;
    patrolTime = 0;
    animClock = 0;
  };

  const renderViewButtons = (): void => {
    viewButtons.replaceChildren();
    for (const view of activeViews) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'toggle-btn';
      button.dataset['view'] = view.id;
      button.textContent = view.label;
      setPressed(button, view.id === viewId);
      viewButtons.appendChild(button);
    }
  };

  const currentCreatureState = (): CharacterState | null => {
    if (creatureRuntime === null) return null;
    return creatureRuntime.creature.snapshot().animator.clip ?? creatureRuntime.manualState;
  };

  const renderExtraControls = (): void => {
    extraControls.replaceChildren();
    if (mode === 'furniture' || mode === 'materials') {
      extraSection.hidden = true;
      return;
    }
    extraSection.hidden = false;
    if (mode === 'machine') {
      extraTitle.textContent = 'Crank motion';
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.id = 'toggle-machine';
      toggle.className = 'action-btn accent';
      toggle.setAttribute('aria-pressed', machinePaused ? 'true' : 'false');
      toggle.textContent = machinePaused ? 'Resume crank' : 'Pause crank';
      extraControls.appendChild(toggle);
      const stepButton = document.createElement('button');
      stepButton.type = 'button';
      stepButton.id = 'step-machine';
      stepButton.className = 'action-btn';
      stepButton.textContent = 'Step crank 0.25 s';
      extraControls.appendChild(stepButton);
      return;
    }
    if (mode === 'creature') {
      extraTitle.textContent = 'Creature state';
      const active = currentCreatureState();
      for (const stateName of CREATURE_UI_STATES) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'toggle-btn';
        button.dataset['creatureState'] = stateName;
        button.textContent = capitalize(stateName);
        setPressed(button, creatureRuntime !== null && !creatureRuntime.patrol && active === stateName);
        extraControls.appendChild(button);
      }
      const patrol = document.createElement('button');
      patrol.type = 'button';
      patrol.id = 'toggle-patrol';
      patrol.className = 'action-btn accent';
      patrol.setAttribute('aria-pressed', creatureRuntime?.patrol === true ? 'true' : 'false');
      patrol.textContent = creatureRuntime?.patrol === true ? 'Patrol path: on' : 'Patrol path: off';
      extraControls.appendChild(patrol);
      return;
    }
    extraTitle.textContent = 'Lighting';
    const lighting = document.createElement('button');
    lighting.type = 'button';
    lighting.id = 'toggle-env-lighting';
    lighting.className = 'action-btn accent';
    const enabled = environmentRuntime?.environment.lightingEnabled === true;
    lighting.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    lighting.textContent = enabled ? 'Environment lights: on' : 'Environment lights: off';
    extraControls.appendChild(lighting);
  };

  const updateModeChrome = (): void => {
    document.body.dataset['mode'] = mode;
    document.querySelectorAll<HTMLButtonElement>('#mode-tabs .mode-tab').forEach((button) => {
      const selected = button.dataset['mode'] === mode;
      button.setAttribute('aria-selected', selected ? 'true' : 'false');
      button.tabIndex = selected ? 0 : -1;
      if (selected) button.setAttribute('aria-pressed', 'true');
      else button.removeAttribute('aria-pressed');
    });
    const qualitySupported = mode === 'furniture' || mode === 'machine' || mode === 'environment';
    document.querySelectorAll<HTMLButtonElement>('#quality-buttons .seg-btn').forEach((button) => {
      setPressed(button, button.dataset['quality'] === quality);
      button.disabled = !qualitySupported;
      button.setAttribute('aria-disabled', qualitySupported ? 'false' : 'true');
    });
    qualitySection.hidden = !qualitySupported;
    qualitySection.dataset['supported'] = qualitySupported ? 'true' : 'false';
  };

  const buildDetails = (): FidelityDetails => {
    const details: FidelityDetails = {};
    if (mode === 'furniture' && furnitureRuntime !== null) {
      details.furniture = {
        quality,
        deskTriangles: furnitureRuntime.deskStats.triangles,
        deskVertices: furnitureRuntime.deskStats.vertices,
        deskMeshes: furnitureRuntime.deskStats.meshes,
        deskParts: furnitureRuntime.deskStats.parts,
        deskFasteners: furnitureRuntime.deskStats.fastenerCount,
        chairTriangles: furnitureRuntime.chairStats.triangles,
        decalCount: furnitureRuntime.decalCount,
      };
    }
    if (mode === 'machine' && machineRuntime !== null) {
      const m = MACHINE_MECHANISM;
      const theta = machineAngle;
      const sin = Math.sin(theta);
      const cos = Math.cos(theta);
      const pinX = m.centerX + m.pinRadius * cos;
      const pinY = m.centerY + m.pinRadius * sin;
      const horizontal = Math.sqrt(m.rodLength * m.rodLength - m.pinRadius * m.pinRadius * sin * sin);
      const sliderX = pinX - horizontal;
      const rodAngle = Math.atan2(pinY - m.centerY, pinX - sliderX);
      details.machine = {
        quality,
        wheelDegrees: ((radToDeg(theta) % 360) + 360) % 360,
        rodDegrees: radToDeg(rodAngle),
        sliderX,
        paused: machinePaused,
        machineTriangles: machineRuntime.machineStats.triangles,
        movingParts: 3,
        decalCount: machineRuntime.decalCount,
      };
    }
    if (mode === 'creature' && creatureRuntime !== null) {
      const snapshot = creatureRuntime.creature.snapshot();
      details.creature = {
        preset: snapshot.preset,
        state: creatureRuntime.patrol ? 'walk' : creatureRuntime.manualState,
        clip: snapshot.animator.clip,
        bones: snapshot.stats.bones,
        joints: snapshot.rig.jointCount,
        clips: snapshot.stats.clips,
        triangles: snapshot.stats.triangles,
        skinnedMeshes: snapshot.stats.skinnedMeshes,
        patrol: creatureRuntime.patrol,
        lookAt: snapshot.animator.hasLookAt,
        position: [...snapshot.position],
        rotationY: creatureRuntime.rotationY,
      };
    }
    if (mode === 'environment' && environmentRuntime !== null) {
      details.environment = {
        quality,
        preset: environmentRuntime.environment.preset,
        stats: environmentRuntime.environment.stats,
        lightingEnabled: environmentRuntime.environment.lightingEnabled,
        decalCount: environmentRuntime.decalCount,
      };
    }
    if (mode === 'materials' && materialsRuntime !== null) {
      details.materials = {
        samples: materialsRuntime.samples.map((sample) => ({
          ...sample,
          layers: [...sample.layers],
        })),
        materialCount: nexus.materials.list().length,
      };
    }
    return details;
  };

  const snapshot = (): FidelitySnapshot => {
    const stats = nexus.stats.snapshot();
    const cameraPosition = specAdd(actualTarget, cameraOffset);
    return {
      backend: nexus.backend,
      ready: ready && !disposed,
      disposed,
      mode,
      view: viewId,
      quality,
      frames: stats.frames,
      stats,
      camera: {
        position: [cameraPosition[0], cameraPosition[1], cameraPosition[2]],
        target: [actualTarget[0], actualTarget[1], actualTarget[2]],
        fov: cameraFov,
      },
      views: activeViews.map((view) => view.id),
      details: buildDetails(),
      active: {
        furniture: furnitureRuntime !== null,
        machine: machineRuntime !== null,
        creature: creatureRuntime !== null,
        environment: environmentRuntime !== null,
        materials: materialsRuntime !== null,
      },
      errors: errors.slice(),
    };
  };

  const updateDetailsCard = (): void => {
    if (disposed) return;
    const current = buildDetails();
    const rows: [string, string][] = [];
    if (current.furniture !== undefined) {
      detailsTitle.textContent = 'Desk construction';
      rows.push(
        ['Quality', current.furniture.quality],
        ['Desk triangles', current.furniture.deskTriangles.toLocaleString('en-US')],
        ['Desk parts', `${current.furniture.deskParts} → ${current.furniture.deskMeshes} meshes`],
        ['Fasteners', String(current.furniture.deskFasteners)],
        ['Armchair triangles', current.furniture.chairTriangles.toLocaleString('en-US')],
        ['Decals', String(current.furniture.decalCount)],
      );
    } else if (current.machine !== undefined) {
      detailsTitle.textContent = 'Crank mechanism';
      rows.push(
        ['Quality', current.machine.quality],
        ['Machine triangles', current.machine.machineTriangles.toLocaleString('en-US')],
        ['Moving parts', String(current.machine.movingParts)],
        ['Decals', String(current.machine.decalCount)],
        ['Flywheel', `${current.machine.wheelDegrees.toFixed(1)}°`],
        ['Connecting rod', `${current.machine.rodDegrees.toFixed(1)}°`],
        ['Slider X', `${current.machine.sliderX.toFixed(3)} m`],
        ['Crank', current.machine.paused ? 'paused' : 'running'],
      );
    } else if (current.creature !== undefined) {
      detailsTitle.textContent = 'Creature rig';
      rows.push(
        ['Preset', current.creature.preset],
        ['State / clip', `${current.creature.state} · ${current.creature.clip ?? '—'}`],
        ['Bones / joints', `${current.creature.bones} / ${current.creature.joints}`],
        ['Clips', String(current.creature.clips)],
        ['Skinned triangles', current.creature.triangles.toLocaleString('en-US')],
        ['Head look-at', current.creature.lookAt ? 'active' : 'off'],
        ['Patrol', current.creature.patrol ? 'walking circle' : 'stationary'],
      );
    } else if (current.environment !== undefined) {
      detailsTitle.textContent = 'Environment build';
      const s = current.environment.stats;
      rows.push(
        ['Preset', current.environment.preset],
        ['Quality', current.environment.quality],
        ['Walls / panels', `${s.walls} / ${s.panels}`],
        ['Floor tiles', String(s.floorTiles)],
        ['Props / doors', `${s.props} / ${s.doors}`],
        ['Fixtures / lights', `${s.lightFixtures} / ${s.lights}`],
        ['Triangles', s.triangles.toLocaleString('en-US')],
        ['Env lights', current.environment.lightingEnabled ? 'on' : 'off'],
        ['Decals', String(current.environment.decalCount)],
      );
    } else if (current.materials !== undefined) {
      detailsTitle.textContent = 'Surface samples';
      rows.push(
        ['Samples', String(current.materials.samples.length)],
        ['Engine materials', String(current.materials.materialCount)],
        ['Maps per sample', '5 (color, normal, roughness, metalness, AO)'],
        ['Map size', '256 px'],
        ['Overlays', 'wear, rust, dirt, scratches, wet, paint-chips, moss, cracks, fingerprints, oxidation'],
      );
    }
    detailsTitle.textContent = detailsTitle.textContent || 'Scene details';
    detailsList.replaceChildren();
    for (const [label, value] of rows) {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      detailsList.append(dt, dd);
    }
  };

  const updateHud = (): void => {
    if (disposed) return;
    const stats = nexus.stats.snapshot();
    const backendName = nexus.backend === 'webgpu' ? 'WebGPU' : 'WebGL2';
    liveStats.textContent = `${backendName} · ${stats.fps.toFixed(0)} fps · ${stats.drawCalls} calls · ${stats.triangles.toLocaleString('en-US')} tris`;
  };

  const setViewInternal = (id: string): void => {
    const spec = activeViews.find((view) => view.id === id);
    if (spec === undefined) throw new Error(`Unknown view: ${id}`);
    viewId = id;
    viewTarget = [spec.target[0], spec.target[1], spec.target[2]];
    cameraOffset = specSubtract(spec.position, spec.target);
    cameraFov = spec.fov;
    applyCamera();
    if (mode === 'creature') tickInternal(0);
    renderViewButtons();
    updateDetailsCard();
  };

  const setMachinePaused = (paused: boolean): void => {
    if (machineRuntime === null) return;
    machinePaused = paused === true;
    renderExtraControls();
    updateDetailsCard();
  };

  const setCreaturePatrol = (enabled: boolean): void => {
    if (creatureRuntime === null) return;
    const runtime = creatureRuntime;
    const next = enabled === true;
    if (next === runtime.patrol) return;
    runtime.patrol = next;
    if (next) {
      runtime.manualState = 'walk';
      runtime.oneShotRemaining = 0;
      runtime.creature.play('walk', { fadeSeconds: 0.3 });
    } else {
      runtime.manualState = 'idle';
      runtime.oneShotRemaining = 0;
      runtime.rotationY = 0;
      runtime.creature.setPosition(0, 0, 0);
      runtime.creature.setRotation(0, 0, 0);
      runtime.creature.consumeRootMotion();
      runtime.creature.play('idle', { fadeSeconds: 0.3 });
    }
    applyCamera();
    renderExtraControls();
    updateDetailsCard();
  };

  const setCreatureState = (stateName: CharacterState): void => {
    if (creatureRuntime === null) throw new Error('Creature mode is not active.');
    if (!CREATURE_STATES.includes(stateName)) throw new Error(`Unsupported creature state: ${stateName}`);
    const runtime = creatureRuntime;
    runtime.patrol = false;
    runtime.manualState = stateName;
    runtime.rotationY = 0;
    runtime.oneShotRemaining =
      stateName === 'lunge' ? 1.15 : stateName === 'roar' ? 1.5 : stateName === 'attack' ? 0.9 : 0;
    runtime.creature.setPosition(0, 0, 0);
    runtime.creature.setRotation(0, 0, 0);
    runtime.creature.consumeRootMotion();
    runtime.creature.play(stateName, { fadeSeconds: 0.28 });
    applyCamera();
    renderExtraControls();
    updateDetailsCard();
  };

  const step = (seconds: number): void => {
    if (disposed || activeScene === null) return;
    const total = clamp(Number.isFinite(seconds) ? seconds : 0, 0, 10);
    manualStep = true;
    try {
      let remaining = total;
      if (remaining <= 0) {
        tickInternal(0);
        nexus.renderFrame(0);
      }
      let guard = 0;
      while (remaining > 1e-6 && guard < 400) {
        const dt = Math.min(remaining, 1 / 30);
        tickInternal(dt);
        nexus.renderFrame(dt);
        remaining -= dt;
        guard += 1;
      }
    } finally {
      manualStep = false;
    }
    updateHud();
    updateDetailsCard();
  };

  const toggleEnvironmentLighting = (): void => {
    if (environmentRuntime === null) return;
    const environment = environmentRuntime.environment;
    environment.setLightingEnabled(!environment.lightingEnabled);
    renderExtraControls();
    updateDetailsCard();
  };

  const runQueue = (task: () => void): Promise<void> => {
    const run = chain.then(async () => {
      if (disposed) throw new Error('The showcase is disposed.');
      task();
    });
    chain = run.catch(() => undefined);
    return run;
  };

  const doDispose = async (): Promise<void> => {
    if (disposed) return;
    disposed = true;
    ready = false;
    window.clearInterval(hudTimer);
    nexus.stop();
    offFrame();
    disposeActive();
    await nexus.dispose();
  };

  const handle: FidelityHandle = {
    nexus,
    get backend() {
      return nexus.backend;
    },
    get ready() {
      return ready && !disposed;
    },
    get disposed() {
      return disposed;
    },
    setMode(targetMode, options) {
      if (!MODES.includes(targetMode)) return Promise.reject(new Error(`Unknown mode: ${String(targetMode)}`));
      return runQueue(() => {
        mode = targetMode;
        setLoading(true);
        try {
          rebuild(options?.view ?? null);
        } finally {
          setLoading(false);
        }
        ready = true;
        document.body.dataset['state'] = 'ready';
        updateHud();
        updateDetailsCard();
      });
    },
    setView(id) {
      if (activeViews.some((view) => view.id === id)) setViewInternal(id);
    },
    setQuality(nextQuality) {
      if (!QUALITIES.includes(nextQuality)) return Promise.reject(new Error(`Unknown quality: ${String(nextQuality)}`));
      if (mode === 'creature' || mode === 'materials') {
        return Promise.reject(new Error(`Geometry quality profiles are not available in ${mode} mode.`));
      }
      return runQueue(() => {
        quality = nextQuality;
        setLoading(true);
        try {
          rebuild(viewId);
        } finally {
          setLoading(false);
        }
        ready = true;
        document.body.dataset['state'] = 'ready';
        updateHud();
        updateDetailsCard();
      });
    },
    setMachinePaused(paused) {
      if (machineRuntime !== null) setMachinePaused(paused);
    },
    setCreatureState(stateName) {
      setCreatureState(stateName);
    },
    setCreaturePatrol(enabled) {
      setCreaturePatrol(enabled);
    },
    step,
    snapshot,
    dispose: doDispose,
  };

  const offFrame = nexus.on('frame', (info) => {
    if (disposed || manualStep) return;
    tickInternal(info.delta);
    uiClock += info.delta;
    if (uiClock >= 0.2) {
      uiClock = 0;
      updateHud();
      updateDetailsCard();
    }
  });

  window.addEventListener('pagehide', () => {
    if (!disposed) void doDispose();
  });

  const onExtraClick = (event: MouseEvent): void => {
    const target = (event.target as HTMLElement | null)?.closest('button');
    if (target === null || target === undefined) return;
    if (target.id === 'toggle-machine') {
      setMachinePaused(!machinePaused);
      return;
    }
    if (target.id === 'step-machine') {
      const previous = machinePaused;
      machinePaused = false;
      step(0.25);
      machinePaused = previous;
      renderExtraControls();
      return;
    }
    if (target.id === 'toggle-patrol') {
      setCreaturePatrol(creatureRuntime?.patrol !== true);
      return;
    }
    if (target.id === 'toggle-env-lighting') {
      toggleEnvironmentLighting();
      return;
    }
    const creatureState = target.dataset['creatureState'] as CharacterState | undefined;
    if (creatureState !== undefined) setCreatureState(creatureState);
  };
  extraControls.addEventListener('click', onExtraClick);

  const onViewClick = (event: MouseEvent): void => {
    const target = (event.target as HTMLElement | null)?.closest('button');
    const id = target?.dataset['view'];
    if (id !== undefined) setViewInternal(id);
  };
  viewButtons.addEventListener('click', onViewClick);

  const onModeClick = (event: MouseEvent): void => {
    const target = (event.target as HTMLElement | null)?.closest('button');
    const targetMode = target?.dataset['mode'] as FidelityMode | undefined;
    if (targetMode === undefined) return;
    if (targetMode === mode && ready) return;
    void handle.setMode(targetMode).catch((error: unknown) => {
      errors.push(error instanceof Error ? error.message : String(error));
    });
  };
  document.getElementById('mode-tabs')?.addEventListener('click', onModeClick);

  const onQualityClick = (event: MouseEvent): void => {
    if (qualitySection.dataset['supported'] === 'false') return;
    const target = (event.target as HTMLElement | null)?.closest('button');
    const nextQuality = target?.dataset['quality'] as QualityProfile | undefined;
    if (nextQuality === undefined || nextQuality === quality || target?.disabled === true) return;
    void handle.setQuality(nextQuality).catch((error: unknown) => {
      errors.push(error instanceof Error ? error.message : String(error));
    });
  };
  document.getElementById('quality-buttons')?.addEventListener('click', onQualityClick);

  let dragging = false;
  let dragPointer: number | null = null;
  let lastX = 0;
  let lastY = 0;
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    dragging = true;
    dragPointer = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can fail if the pointer was already released.
    }
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging || dragPointer !== event.pointerId) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    const radius = Math.hypot(cameraOffset[0], cameraOffset[1], cameraOffset[2]);
    if (radius < 1e-4) return;
    const yaw = Math.atan2(cameraOffset[0], cameraOffset[2]);
    const pitch = Math.asin(clamp(cameraOffset[1] / radius, -1, 1));
    const nextYaw = yaw - dx * 0.0055;
    const nextPitch = clamp(pitch + dy * 0.0045, -1.15, 1.42);
    cameraOffset = [
      radius * Math.cos(nextPitch) * Math.sin(nextYaw),
      radius * Math.sin(nextPitch),
      radius * Math.cos(nextPitch) * Math.cos(nextYaw),
    ];
    applyCamera();
  });
  const endDrag = (event: PointerEvent): void => {
    if (event.pointerId !== dragPointer) return;
    dragging = false;
    dragPointer = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      const radius = Math.hypot(cameraOffset[0], cameraOffset[1], cameraOffset[2]);
      if (radius < 1e-4) return;
      const nextRadius = clamp(radius * Math.exp(event.deltaY * 0.0011), 0.22, 15);
      const scale = nextRadius / radius;
      cameraOffset = [cameraOffset[0] * scale, cameraOffset[1] * scale, cameraOffset[2] * scale];
      applyCamera();
    },
    { passive: false },
  );

  const hudTimer = window.setInterval(() => {
    if (!disposed && ready) {
      updateHud();
      updateDetailsCard();
    }
  }, 350);

  window.__nexusFidelity = handle;
  await runQueue(() => {
    rebuild(requestedView);
  });
  ready = true;
  setLoading(false);
  document.body.dataset['state'] = 'ready';
  updateModeChrome();
  updateHud();
  updateDetailsCard();
  nexus.start();
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  window.__nexusFidelityError = message;
  document.body.dataset['state'] = 'error';
  const fatal = document.getElementById('fatal');
  const fatalMessage = document.getElementById('fatal-message');
  const loading = document.getElementById('loading');
  if (loading !== null) loading.hidden = true;
  if (fatal !== null) fatal.hidden = false;
  if (fatalMessage !== null) fatalMessage.textContent = message;
  document.getElementById('fatal-reload')?.addEventListener('click', () => window.location.reload());
  console.error(error);
});
