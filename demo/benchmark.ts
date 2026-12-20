import { createNexus } from '../src/index.js';
import type {
  Backend,
  CharacterLookAtOptions,
  LayeredMaterialOptions,
  ModelStats,
  Nexus,
  NexusAsset,
  NexusCamera,
  NexusCharacter,
  NexusEnvironment,
  NexusImportedCharacter,
  NexusScene,
  NexusStats,
  QualityPreset,
  SurfaceType,
  Vec3,
} from '../src/index.js';

/** Views available in the professional visual benchmark. */
export type BenchmarkViewId =
  | 'overview'
  | 'desk'
  | 'chair'
  | 'machine'
  | 'materials'
  | 'character'
  | 'creature'
  | 'laboratory';

/** One camera view of the benchmark strip. */
export interface BenchmarkView {
  /** View identifier. */
  readonly id: BenchmarkViewId;
  /** Button label. */
  readonly label: string;
  /** Camera position in scene space. */
  readonly position: Vec3;
  /** Camera look-at target in scene space. */
  readonly target: Vec3;
  /** Vertical field of view in degrees. */
  readonly fov: number;
}

/** One material sample shown in the material zone. */
export interface BenchmarkSampleInfo {
  /** Sample identifier. */
  readonly id: string;
  /** Display label. */
  readonly label: string;
  /** Surface family. */
  readonly surface: SurfaceType;
  /** Named surface variant. */
  readonly variant: string;
  /** Geometry shape used for the sample. */
  readonly shape: string;
}

/** Facts about the imported character shown in the benchmark. */
export interface BenchmarkCharacterInfo {
  /** Active base clip name. */
  readonly clip: string | null;
  /** Base clip playhead time in seconds. */
  readonly time: number;
  /** Number of skeleton bones. */
  readonly bones: number;
  /** Number of skinned meshes. */
  readonly skinnedMeshes: number;
  /** Skinned triangle count. */
  readonly triangles: number;
  /** Number of morph targets. */
  readonly morphTargets: number;
  /** Current morph target weights. */
  readonly morphWeights: readonly number[];
  /** Names of imported animation clips. */
  readonly clips: readonly string[];
}

/** Immutable snapshot of the benchmark state. */
export interface BenchmarkSnapshot {
  /** Active rendering backend. */
  readonly backend: Backend;
  /** True when the scene is built and rendering. */
  readonly ready: boolean;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Active view id. */
  readonly view: BenchmarkViewId;
  /** Active quality profile. */
  readonly quality: QualityPreset;
  /** Rendered frame count. */
  readonly frames: number;
  /** Engine render statistics. */
  readonly stats: NexusStats;
  /** Active camera pose. */
  readonly camera: { readonly position: Vec3; readonly target: Vec3; readonly fov: number };
  /** Available view ids. */
  readonly views: readonly BenchmarkViewId[];
  /** Zone facts and triangle counts. */
  readonly zones: {
    readonly deskTriangles: number;
    readonly deskMeshes: number;
    readonly deskParts: number;
    readonly chairTriangles: number;
    readonly machineTriangles: number;
    readonly sampleCount: number;
    readonly materialCount: number;
    readonly character: BenchmarkCharacterInfo;
    readonly creatureBones: number;
    readonly creatureJoints: number;
    readonly creatureClips: number;
    readonly creatureTriangles: number;
    readonly labTriangles: number;
    readonly labProps: number;
    readonly stageTriangles: number;
  };
  /** Material samples shown in the material zone. */
  readonly samples: readonly BenchmarkSampleInfo[];
  /** Quality profile facts reported by the engine. */
  readonly profiles: readonly {
    readonly profile: QualityPreset;
    readonly shadowMapSize: number;
    readonly textureScale: number;
    readonly lodDistanceScale: number;
    readonly animationInterval: number;
  }[];
  /** Errors collected during scene construction. */
  readonly errors: readonly string[];
}

/** Public handle exposed on `window.__nexusBenchmark`. */
export interface BenchmarkHandle {
  /** Active rendering backend. */
  readonly backend: Backend;
  /** True when the scene is built and rendering. */
  readonly ready: boolean;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Switches the active camera view. */
  setView(view: BenchmarkViewId): void;
  /** Applies one engine quality profile. */
  setQuality(quality: QualityPreset): void;
  /** Returns a copy of the benchmark state. */
  snapshot(): BenchmarkSnapshot;
  /** Stops rendering and releases all resources. */
  dispose(): Promise<void>;
}

const ZONE_Y = 0.006;
const DESK_X = 0;
const MACHINE_X = 5.6;
const MATERIALS_X = 11.2;
const CHARACTER_X = 16.6;
const CREATURE_X = 21.6;
const LAB_X = 27.8;

const VIEWS: readonly BenchmarkView[] = [
  { id: 'overview', label: 'Overview', position: [13.4, 5.0, 20.8], target: [13.4, 0.9, 0], fov: 46 },
  { id: 'desk', label: 'Desk', position: [2.45, 1.5, 3.05], target: [0.05, 0.58, 0.48], fov: 42 },
  { id: 'chair', label: 'Chair', position: [2.0, 1.18, 2.85], target: [0.34, 0.58, 1.28], fov: 36 },
  { id: 'machine', label: 'Machine', position: [MACHINE_X + 2.25, 1.62, 3.35], target: [MACHINE_X + 0.15, 0.84, 0.1], fov: 42 },
  { id: 'materials', label: 'Materials', position: [MATERIALS_X + 1.8, 1.68, 4.95], target: [MATERIALS_X + 0.76, 0.95, 0.02], fov: 42 },
  { id: 'character', label: 'Imported character', position: [CHARACTER_X + 1.35, 1.46, 3.05], target: [CHARACTER_X, 1.02, 0], fov: 36 },
  { id: 'creature', label: 'Creature', position: [CREATURE_X + 2.6, 1.55, 3.4], target: [CREATURE_X, 0.98, 0], fov: 42 },
  { id: 'laboratory', label: 'Laboratory', position: [LAB_X + 0.45, 1.78, 3.3], target: [LAB_X, 1.05, -1.6], fov: 64 },
];

const QUALITY_ORDER: readonly QualityPreset[] = ['low', 'medium', 'high', 'ultra', 'cinematic'];

interface SampleDefinition {
  readonly id: string;
  readonly label: string;
  readonly shape: 'sphere' | 'roundedBox' | 'cylinder' | 'torus';
  readonly options: LayeredMaterialOptions;
}

const SAMPLE_DEFINITIONS: readonly SampleDefinition[] = [
  {
    id: 'wood-walnut',
    label: 'Walnut wood',
    shape: 'sphere',
    options: { surface: 'wood', variant: 'walnut', seed: 5, repeat: [2, 2], layers: [{ type: 'wear', opacity: 0.16, threshold: 0.7 }] },
  },
  {
    id: 'wood-end-grain',
    label: 'Oak end grain',
    shape: 'cylinder',
    options: { surface: 'wood', variant: 'end-grain', seed: 8, repeat: [1.6, 1.6] },
  },
  {
    id: 'metal-brushed',
    label: 'Brushed steel',
    shape: 'torus',
    options: {
      surface: 'metal',
      variant: 'brushed',
      seed: 11,
      repeat: [2, 2],
      layers: [
        { type: 'scratches', opacity: 0.26, scale: 5 },
        { type: 'fingerprints', opacity: 0.2, scale: 3 },
      ],
    },
  },
  {
    id: 'metal-anodized',
    label: 'Anodized aluminium',
    shape: 'sphere',
    options: {
      surface: 'metal',
      variant: 'anodized',
      seed: 13,
      repeat: [2, 2],
      layers: [{ type: 'fingerprints', opacity: 0.18, scale: 3 }],
    },
  },
  {
    id: 'metal-painted',
    label: 'Painted steel',
    shape: 'roundedBox',
    options: {
      surface: 'metal',
      variant: 'painted',
      seed: 19,
      repeat: [2, 2],
      base: { color: '#3f6f9c' },
      layers: [{ type: 'paint-chips', color: '#b9b8b2', roughness: 0.4, metalness: 0.9, opacity: 0.65, threshold: 0.5, scale: 3 }],
    },
  },
  {
    id: 'metal-galvanized',
    label: 'Galvanized steel',
    shape: 'sphere',
    options: {
      surface: 'metal',
      variant: 'galvanized',
      seed: 23,
      repeat: [2, 2],
      layers: [{ type: 'oxidation', opacity: 0.2, threshold: 0.62, scale: 2 }],
    },
  },
  {
    id: 'concrete-cast',
    label: 'Cast concrete',
    shape: 'roundedBox',
    options: {
      surface: 'concrete',
      variant: 'cast',
      seed: 29,
      repeat: [2, 2],
      layers: [{ type: 'dirt', opacity: 0.16, scale: 2 }],
    },
  },
  {
    id: 'concrete-polished',
    label: 'Polished concrete',
    shape: 'cylinder',
    options: {
      surface: 'concrete',
      variant: 'polished',
      seed: 31,
      repeat: [2, 2],
      layers: [{ type: 'wear', opacity: 0.14, scale: 2 }],
    },
  },
  {
    id: 'stone-marble',
    label: 'Marble',
    shape: 'sphere',
    options: { surface: 'stone', variant: 'marble', seed: 37, repeat: [1.6, 1.6] },
  },
  {
    id: 'stone-slate',
    label: 'Slate',
    shape: 'roundedBox',
    options: { surface: 'stone', variant: 'slate', seed: 41, repeat: [2, 2] },
  },
  {
    id: 'fabric-linen',
    label: 'Linen fabric',
    shape: 'sphere',
    options: {
      surface: 'fabric',
      variant: 'linen',
      seed: 43,
      repeat: [3, 3],
      layers: [{ type: 'wear', opacity: 0.12, scale: 2 }],
    },
  },
  {
    id: 'fabric-leather',
    label: 'Leather',
    shape: 'sphere',
    options: {
      surface: 'fabric',
      variant: 'leather',
      seed: 47,
      repeat: [2, 2],
      layers: [{ type: 'wear', opacity: 0.2, threshold: 0.64 }],
    },
  },
  {
    id: 'organic-skin',
    label: 'Organic skin',
    shape: 'sphere',
    options: { surface: 'organic', variant: 'skin', seed: 53, repeat: [2, 2] },
  },
  {
    id: 'plastic-gloss',
    label: 'Gloss plastic',
    shape: 'torus',
    options: { surface: 'plastic', variant: 'gloss', seed: 59, repeat: [2, 2] },
  },
];

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element as T;
}

function parseView(value: string | null): BenchmarkViewId | null {
  return VIEWS.some((view) => view.id === value) ? (value as BenchmarkViewId) : null;
}

function parseQuality(value: string | null): QualityPreset {
  return QUALITY_ORDER.includes(value as QualityPreset) ? (value as QualityPreset) : 'high';
}

async function main(): Promise<void> {
  const canvas = byId<HTMLCanvasElement>('benchmark-canvas');
  const loading = byId<HTMLDivElement>('loading');
  const badge = byId<HTMLDivElement>('backend-badge');
  const liveStats = byId<HTMLDivElement>('live-stats');
  const tagline = byId<HTMLParagraphElement>('view-tagline');
  const viewTabs = byId<HTMLElement>('view-tabs');
  const detailsList = byId<HTMLDListElement>('details-list');
  const qualityButtons = byId<HTMLDivElement>('quality-buttons');

  const params = new URLSearchParams(window.location.search);
  const backendParam = params.get('backend') === 'webgl2' ? 'webgl2' : 'auto';
  let viewId: BenchmarkViewId = parseView(params.get('view')) ?? 'overview';
  let quality: QualityPreset = parseQuality(params.get('quality'));
  let ready = false;
  let disposed = false;
  let frames = 0;
  const errors: string[] = [];

  const nexus: Nexus = await createNexus({
    canvas,
    backend: backendParam,
    pixelRatio: 1,
    antialias: true,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1.04,
  });
  badge.dataset['backend'] = nexus.backend;
  badge.textContent = nexus.backend === 'webgpu' ? 'WebGPU' : 'WebGL2';

  const scene: NexusScene = nexus.scenes.create({ name: 'Professional realism benchmark', background: '#070a10' });
  scene.setEnvironment({ preset: 'studio', intensity: 0.5 });

  const addDirectional = (
    name: string,
    color: string,
    intensity: number,
    position: Vec3,
    target: Vec3,
    castShadow: boolean,
    shadowSize = 22,
  ): void => {
    scene.lights.add({
      type: 'directional',
      name,
      color,
      intensity,
      position,
      target,
      castShadow,
      ...(castShadow
        ? {
            shadowMapSize: 2048,
            shadowCameraSize: shadowSize,
            shadowNear: 0.5,
            shadowFar: 46,
            shadowBias: -0.0005,
          }
        : {}),
    });
  };
  addDirectional('Benchmark key', '#fff1dc', 2.65, [16.5, 13.5, 11], [13.2, 0.4, 0], true, 23);
  addDirectional('Benchmark rim', '#9cc4ff', 1.25, [9, 5.5, -9], [13.2, 1, 0], false);
  const pointLights: readonly [string, Vec3, number, string][] = [
    ['Desk fill', [1.9, 2.25, 2.7], 15, '#ffd7ad'],
    ['Machine fill', [MACHINE_X + 1.9, 2.2, 2.6], 14, '#fff1dd'],
    ['Materials fill', [MATERIALS_X, 2.35, 2.9], 15, '#ffffff'],
    ['Character fill', [CHARACTER_X + 1.2, 2.2, 2.7], 12, '#cfe2ff'],
    ['Creature fill', [CREATURE_X + 1.4, 2.15, 2.9], 12, '#d7e6cf'],
  ];
  for (const [name, position, intensity, color] of pointLights) {
    scene.lights.add({ type: 'point', name, color, intensity, position, distance: 10, decay: 2 });
  }

  nexus.pipeline.configure({
    quality: quality === 'low' ? 'low' : quality === 'medium' ? 'medium' : 'high',
    ao: { enabled: true, radius: 0.55, thickness: 1, intensity: 0.75, samples: 12, resolutionScale: 0.5, fallback: false },
    bloom: { enabled: true, strength: 0.18, radius: 0.5, threshold: 0.9, fallback: false },
    colorGrading: { enabled: true, brightness: 1, contrast: 1.05, saturation: 1.04, temperature: 0.03, tint: 0, fallback: false },
    antiAliasing: { enabled: true, mode: 'smaa', fallback: false },
  });

  const layered = (options: LayeredMaterialOptions) => nexus.materials.createLayered(options);

  // Stage: one continuous industrial hall strip with a weathered concrete floor and board-formed back wall.
  const floorMaterial = layered({
    surface: 'concrete',
    variant: 'cast',
    name: 'Benchmark stage floor',
    seed: 5,
    repeat: [9, 2],
    base: { color: '#6c6c69' },
    layers: [{ type: 'wear', opacity: 0.2, scale: 3 }],
  });
  const wallMaterial = layered({
    surface: 'concrete',
    variant: 'cast',
    name: 'Benchmark stage wall',
    seed: 9,
    repeat: [7, 2],
    base: { color: '#626870' },
    layers: [{ type: 'dirt', opacity: 0.18, scale: 2 }],
  });
  const padMaterials: Record<string, ReturnType<typeof layered>> = {
    desk: layered({
      surface: 'wood',
      variant: 'oak',
      direction: 'horizontal',
      name: 'Desk zone pad',
      seed: 3,
      repeat: [3, 2],
      base: { color: '#6e655c' },
      layers: [{ type: 'wear', opacity: 0.26, scale: 2 }],
    }),
    machine: layered({
      surface: 'concrete',
      variant: 'polished',
      name: 'Machine zone pad',
      seed: 7,
      repeat: [4, 3],
    }),
    materials: layered({
      surface: 'stone',
      variant: 'slate',
      name: 'Material zone pad',
      seed: 13,
      repeat: [4, 3],
    }),
    character: layered({
      surface: 'concrete',
      variant: 'polished',
      name: 'Character zone pad',
      seed: 17,
      repeat: [4, 3],
      base: { color: '#8a8882' },
    }),
    creature: layered({
      surface: 'stone',
      variant: 'slate',
      name: 'Creature zone pad',
      seed: 19,
      repeat: [4, 3],
      base: { color: '#43474c' },
      layers: [{ type: 'moss', color: '#3f5735', opacity: 0.32, threshold: 0.48, scale: 2.2 }],
    }),
  };

  const groundMaterial = layered({
    surface: 'concrete',
    variant: 'cast',
    name: 'Benchmark hall floor',
    seed: 2,
    repeat: [16, 12],
    base: { color: '#34383d' },
  });
  const stageBuilder = nexus.modeling.create({ name: 'Benchmark stage', quality: 'high' });
  stageBuilder
    .add({
      shape: 'box',
      width: 90,
      height: 0.1,
      depth: 70,
      material: groundMaterial,
      position: [13.4, -0.21, 12],
      castShadow: false,
      receiveShadow: true,
    })
    .add({
      shape: 'roundedBox',
      width: 36,
      height: 0.14,
      depth: 6.6,
      radius: 0.03,
      segments: 2,
      material: floorMaterial,
      position: [13.4, -0.08, 0],
      castShadow: false,
      receiveShadow: true,
    })
    .add({
      shape: 'box',
      width: 37,
      height: 6.2,
      depth: 0.16,
      bevel: 0.02,
      bevelSegments: 2,
      material: wallMaterial,
      position: [13.4, 3.1, -3.32],
      castShadow: false,
      receiveShadow: true,
    });
  const pads: readonly [string, number][] = [
    ['desk', DESK_X],
    ['machine', MACHINE_X],
    ['materials', MATERIALS_X],
    ['character', CHARACTER_X],
    ['creature', CREATURE_X],
  ];
  for (const [key, x] of pads) {
    stageBuilder.add({
      shape: 'roundedBox',
      width: 4.6,
      height: 0.04,
      depth: 3.5,
      radius: 0.012,
      segments: 2,
      material: padMaterials[key]!,
      position: [x, -0.013, 0],
      castShadow: false,
      receiveShadow: true,
    });
  }
  const stageTemplate = stageBuilder.build();
  const stageTriangles = stageTemplate.stats.triangles;
  stageTemplate.instantiate({ scene, name: 'Benchmark stage' });

  // Zone 1: wooden desk and detailed chair.
  const deskTemplate = nexus.modeling.build('desk', { name: 'Benchmark desk', quality: 'high', seed: 5 });
  const deskStats: ModelStats = deskTemplate.stats;
  const deskInstance = deskTemplate.instantiate({ scene, name: 'Benchmark desk', position: [DESK_X, ZONE_Y, 0] });
  const chairTemplate = nexus.modeling.build('chair', { name: 'Benchmark chair', quality: 'high', variant: 'armchair', seed: 6 });
  const chairStats: ModelStats = chairTemplate.stats;
  chairTemplate.instantiate({
    scene,
    name: 'Benchmark chair',
    position: [DESK_X + 0.34, ZONE_Y, 1.3],
    rotation: [0, 192, 0],
  });

  // Zone 2: industrial machine.
  const machineTemplate = nexus.modeling.build('machine', { name: 'Benchmark machine', quality: 'high', seed: 4 });
  const machineStats: ModelStats = machineTemplate.stats;
  machineTemplate.instantiate({ scene, name: 'Benchmark machine', position: [MACHINE_X, ZONE_Y, 0] });

  // Zone 3: realistic material samples on plinths.
  const plinthMaterial = layered({
    surface: 'plastic',
    variant: 'matte',
    name: 'Sample plinth',
    seed: 31,
    repeat: [1, 1],
    base: { color: '#2f333a' },
  });
  const sampleBuilder = nexus.modeling.create({ name: 'Benchmark material samples', quality: 'high' });
  const samples: BenchmarkSampleInfo[] = [];
  SAMPLE_DEFINITIONS.forEach((definition, index) => {
    const row = Math.floor(index / 7);
    const column = index % 7;
    const x = MATERIALS_X + (column - 3) * 0.64;
    const z = row === 0 ? -0.66 : 0.58;
    const material = layered(definition.options);
    sampleBuilder.add({
      shape: 'cylinder',
      radiusTop: 0.21,
      radiusBottom: 0.235,
      height: 0.66,
      radialSegments: 28,
      material: plinthMaterial,
      position: [x, ZONE_Y + 0.33, z],
    });
    const centerY = ZONE_Y + 0.66 + 0.2;
    switch (definition.shape) {
      case 'sphere':
        sampleBuilder.add({
          shape: 'sphere',
          radius: 0.2,
          widthSegments: 40,
          heightSegments: 24,
          material,
          position: [x, centerY, z],
        });
        break;
      case 'roundedBox':
        sampleBuilder.add({
          shape: 'roundedBox',
          width: 0.34,
          height: 0.34,
          depth: 0.34,
          radius: 0.05,
          segments: 3,
          material,
          position: [x, centerY, z],
          rotation: [0, 24 + index * 7, 0],
        });
        break;
      case 'cylinder':
        sampleBuilder.add({
          shape: 'cylinder',
          radiusTop: 0.175,
          radiusBottom: 0.185,
          height: 0.4,
          radialSegments: 36,
          material,
          position: [x, centerY, z],
        });
        break;
      case 'torus':
        sampleBuilder.add({
          shape: 'torus',
          radius: 0.155,
          tube: 0.064,
          radialSegments: 18,
          tubularSegments: 40,
          material,
          position: [x, ZONE_Y + 0.66 + 0.17, z],
          rotation: [-24, 18 + index * 9, 0],
        });
        break;
    }
    samples.push({
      id: definition.id,
      label: definition.label,
      surface: definition.options.surface,
      variant: definition.options.variant ?? 'default',
      shape: definition.shape,
    });
  });
  const sampleTemplate = sampleBuilder.build();
  sampleTemplate.instantiate({ scene, name: 'Benchmark material samples' });

  // Zone 4: imported skinned technician GLB using the imported-character workflow.
  const characterAsset: NexusAsset = await nexus.assets.load('/showcase-assets/models/generated/benchmark-technician.glb');
  const technician: NexusImportedCharacter = nexus.characters.importAsset({
    scene,
    asset: characterAsset,
    name: 'Imported technician',
    placement: { position: [CHARACTER_X, ZONE_Y, 0], rotation: [0, -24, 0], castShadow: true },
    animation: 'Wave',
  });
  technician.play('Wave', { loop: 'once', fadeSeconds: 0 }).pause();
  technician.setTime(1.05);
  for (const target of technician.morphTargets) {
    if (target.target === 'browRaise') technician.setMorphTarget(target.mesh, target.target, 0.45);
    if (target.target === 'jawOpen') technician.setMorphTarget(target.mesh, target.target, 0.2);
  }

  // Zone 5: original skinned horror creature.
  const creature: NexusCharacter = nexus.characters.createCreature({
    scene,
    name: 'Benchmark hollow stalker',
    preset: 'hollow-stalker',
    seed: 4,
    bodyColor: '#2d3a32',
    membraneColor: '#331a1b',
    eyeColor: '#ffd166',
    placement: { position: [CREATURE_X, ZONE_Y, 0], rotation: [0, -26, 0] },
  });
  creature.play('walk', { fadeSeconds: 0.2 });
  const creatureStats = creature.stats;
  const creatureJointCount = creature.snapshot().rig.jointCount;

  // Zone 6: detailed industrial laboratory interior.
  const laboratory: NexusEnvironment = nexus.environments.build({
    scene,
    name: 'Benchmark laboratory',
    preset: 'laboratory',
    quality: 'high',
    detail: 1.2,
    seed: 11,
    lighting: true,
    props: true,
    position: [LAB_X, 0, 0],
  });
  const labStats = laboratory.stats;

  const camera: NexusCamera = scene.cameras.add({ name: 'Benchmark camera', fov: 50, near: 0.05, far: 120 });
  let activeView = VIEWS.find((view) => view.id === viewId) ?? VIEWS[0]!;
  let cameraPosition: Vec3 = [...activeView.position];
  let cameraTarget: Vec3 = [...activeView.target];
  let cameraFov = activeView.fov;

  const applyCamera = (): void => {
    camera.setFov(cameraFov);
    camera.setPosition(cameraPosition[0], cameraPosition[1], cameraPosition[2]);
    camera.lookAt(cameraTarget[0], cameraTarget[1], cameraTarget[2]);
  };
  applyCamera();

  const creatureLookAt = (clock: number): void => {
    const target: Vec3 = [CREATURE_X + Math.sin(clock * 0.75) * 1.2, 1.35, 3.0];
    const options: CharacterLookAtOptions = { joint: 'head', weight: 0.62, maxAngle: 36 };
    creature.setLookAt(target, options);
  };
  creatureLookAt(0);

  let animClock = 0;
  const offFrame = nexus.on('frame', (info) => {
    if (disposed) return;
    frames += 1;
    animClock += info.delta;
    if (!creature.disposed) {
      creature.consumeRootMotion();
      creatureLookAt(animClock);
    }
  });

  const updateChrome = (): void => {
    document.body.dataset['view'] = viewId;
    viewTabs.querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
      button.setAttribute('aria-pressed', button.dataset['view'] === viewId ? 'true' : 'false');
    });
    qualityButtons.querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
      button.setAttribute('aria-pressed', button.dataset['quality'] === quality ? 'true' : 'false');
    });
    const view = VIEWS.find((entry) => entry.id === viewId) ?? VIEWS[0]!;
    tagline.textContent = `${view.label} view · ${samples.length} material samples · imported GLB character · procedural creature · laboratory`;
  };

  const updateHud = (): void => {
    if (disposed) return;
    const snapshot = nexus.stats.snapshot();
    badge.dataset['backend'] = nexus.backend;
    badge.textContent = nexus.backend === 'webgpu' ? 'WebGPU' : 'WebGL2';
    liveStats.textContent = `${snapshot.fps.toFixed(0)} fps · ${snapshot.drawCalls} draws · ${(snapshot.triangles / 1000).toFixed(1)}k tris`;
  };

  const characterInfo = (): BenchmarkCharacterInfo => {
    const snap = technician.snapshot();
    return {
      clip: snap.clip,
      time: snap.time,
      bones: snap.stats.bones,
      skinnedMeshes: snap.stats.skinnedMeshes,
      triangles: snap.stats.triangles,
      morphTargets: snap.stats.morphTargets,
      morphWeights: snap.morphTargets.map((target) => target.weight),
      clips: technician.clipNames.slice(),
    };
  };

  const updateDetails = (): void => {
    if (disposed) return;
    const rows: [string, string][] = [];
    if (viewId === 'desk' || viewId === 'chair' || viewId === 'overview') {
      rows.push(
        ['Desk triangles', deskStats.triangles.toLocaleString('en-US')],
        ['Desk parts', `${deskStats.parts} → ${deskStats.meshes} meshes`],
        ['Desk fasteners', String(deskStats.fastenerCount)],
        ['Chair triangles', chairStats.triangles.toLocaleString('en-US')],
        ['Chair parts', `${chairStats.parts} → ${chairStats.meshes} meshes`],
      );
    }
    if (viewId === 'machine' || viewId === 'overview') {
      rows.push(
        ['Machine triangles', machineStats.triangles.toLocaleString('en-US')],
        ['Machine parts', String(machineStats.parts)],
        ['Machine fasteners', String(machineStats.fastenerCount)],
      );
    }
    if (viewId === 'materials' || viewId === 'overview') {
      rows.push(['Material samples', String(samples.length)], ['Map size', 'Generated per surface']);
      for (const sample of samples.slice(0, 6)) rows.push([sample.label, `${sample.surface}/${sample.variant}`]);
    }
    if (viewId === 'character' || viewId === 'overview') {
      const info = characterInfo();
      rows.push(
        ['Imported clip', `${info.clip ?? '—'} @ ${info.time.toFixed(2)} s`],
        ['Imported bones', String(info.bones)],
        ['Imported triangles', info.triangles.toLocaleString('en-US')],
        ['Morph targets', `${info.morphTargets} (${info.morphWeights.map((value) => value.toFixed(2)).join(', ')})`],
        ['Imported clips', info.clips.join(', ')],
      );
    }
    if (viewId === 'creature' || viewId === 'overview') {
      rows.push(
        ['Creature bones', `${creatureStats.bones} bones / ${creatureJointCount} joints`],
        ['Creature triangles', creatureStats.triangles.toLocaleString('en-US')],
        ['Creature clips', String(creatureStats.clips)],
      );
    }
    if (viewId === 'laboratory' || viewId === 'overview') {
      rows.push(
        ['Lab triangles', labStats.triangles.toLocaleString('en-US')],
        ['Lab props', String(labStats.props)],
        ['Lab lights', String(labStats.lights)],
      );
    }
    rows.push(['Quality', quality], ['Backend', nexus.backend === 'webgpu' ? 'WebGPU' : 'WebGL2']);
    detailsList.replaceChildren();
    for (const [label, value] of rows) {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      detailsList.append(dt, dd);
    }
  };

  const buildTabs = (): void => {
    for (const view of VIEWS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.role = 'tab';
      button.dataset['view'] = view.id;
      button.textContent = view.label;
      button.addEventListener('click', () => handle.setView(view.id));
      viewTabs.appendChild(button);
    }
    for (const preset of QUALITY_ORDER) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset['quality'] = preset;
      button.textContent = preset;
      button.addEventListener('click', () => handle.setQuality(preset));
      qualityButtons.appendChild(button);
    }
  };

  const snapshot = (): BenchmarkSnapshot => ({
    backend: nexus.backend,
    ready: ready && !disposed,
    disposed,
    view: viewId,
    quality,
    frames: nexus.stats.snapshot().frames,
    stats: nexus.stats.snapshot(),
    camera: { position: [...cameraPosition], target: [...cameraTarget], fov: cameraFov },
    views: VIEWS.map((view) => view.id),
    zones: {
      deskTriangles: deskStats.triangles,
      deskMeshes: deskStats.meshes,
      deskParts: deskStats.parts,
      chairTriangles: chairStats.triangles,
      machineTriangles: machineStats.triangles,
      sampleCount: samples.length,
      materialCount: nexus.materials.list().length,
      character: characterInfo(),
      creatureBones: creatureStats.bones,
      creatureJoints: creatureJointCount,
      creatureClips: creatureStats.clips,
      creatureTriangles: creatureStats.triangles,
      labTriangles: labStats.triangles,
      labProps: labStats.props,
      stageTriangles,
    },
    samples: samples.map((sample) => ({ ...sample })),
    profiles: nexus.quality.profiles().map((profile) => ({
      profile: profile.profile,
      shadowMapSize: profile.shadowMapSize,
      textureScale: profile.textureScale,
      lodDistanceScale: profile.lodDistanceScale,
      animationInterval: profile.animationInterval,
    })),
    errors: errors.slice(),
  });

  const dispose = async (): Promise<void> => {
    if (disposed) return;
    disposed = true;
    offFrame();
    try {
      technician.dispose();
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
    try {
      characterAsset.dispose();
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
    try {
      deskTemplate.dispose();
      chairTemplate.dispose();
      machineTemplate.dispose();
      stageTemplate.dispose();
      sampleTemplate.dispose();
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
    void deskInstance;
    try {
      await nexus.dispose();
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
    document.body.dataset['state'] = 'disposed';
  };

  const handle: BenchmarkHandle = {
    backend: nexus.backend,
    get ready() {
      return ready && !disposed;
    },
    get disposed() {
      return disposed;
    },
    setView(next: BenchmarkViewId): void {
      if (disposed) throw new Error('Benchmark is disposed.');
      const view = VIEWS.find((entry) => entry.id === next);
      if (view === undefined) throw new Error(`Unknown benchmark view "${String(next)}".`);
      viewId = next;
      activeView = view;
      cameraPosition = [...view.position];
      cameraTarget = [...view.target];
      cameraFov = view.fov;
      applyCamera();
      if (creature !== undefined && !creature.disposed) creatureLookAt(animClock);
      updateChrome();
      updateDetails();
      nexus.renderFrame(0);
    },
    setQuality(next: QualityPreset): void {
      if (disposed) throw new Error('Benchmark is disposed.');
      if (!QUALITY_ORDER.includes(next)) throw new Error(`Unknown quality profile "${String(next)}".`);
      const report = nexus.quality.applyProfile(next);
      quality = next;
      document.body.dataset['quality'] = quality;
      if (report.lightsUpdated === 0) errors.push('No shadow-casting lights were updated by the quality profile.');
      updateChrome();
      updateDetails();
    },
    snapshot,
    dispose,
  };

  buildTabs();
  nexus.quality.applyProfile(quality);
  document.body.dataset['quality'] = quality;
  updateChrome();
  updateDetails();
  updateHud();

  window.addEventListener('pagehide', () => {
    if (!disposed) void dispose();
  });

  const hudTimer = window.setInterval(() => {
    if (!disposed && ready) {
      updateHud();
      updateDetails();
    }
  }, 500);

  window.addEventListener('beforeunload', () => window.clearInterval(hudTimer));

  window.__nexusVisualBenchmark = handle;
  loading.hidden = true;
  document.body.dataset['state'] = 'ready';
  ready = true;
  updateHud();
  nexus.start();
}

declare global {
  interface Window {
    __nexusVisualBenchmark?: BenchmarkHandle;
    __nexusVisualBenchmarkError?: string;
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  window.__nexusVisualBenchmarkError = message;
  document.body.dataset['state'] = 'error';
  const loading = document.getElementById('loading');
  if (loading !== null) loading.hidden = true;
  const fatal = document.getElementById('fatal');
  if (fatal !== null) fatal.hidden = false;
  const fatalMessage = document.getElementById('fatal-message');
  if (fatalMessage !== null) fatalMessage.textContent = message;
  document.getElementById('fatal-reload')?.addEventListener('click', () => window.location.reload());
  console.error(error);
});
