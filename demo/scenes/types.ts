import type {
  EffectName,
  NexusCamera,
  NexusScene,
  PipelineOptions,
  QualityPreset,
  Vec3,
  WeatherType,
} from '../../src/index.js';

/** Scene identifiers of the final showcase. */
export type ShowcaseSceneId = 'interior' | 'landscape' | 'bay' | 'gallery';

/** Quality tiers supported by every showcase scene. */
export type ShowcaseQuality = QualityPreset;

/** Post-processing toggles offered by the showcase control panel. */
export type ShowcaseEffectId = Extract<
  EffectName,
  'ao' | 'ssr' | 'gi' | 'fog' | 'bloom' | 'dof' | 'colorGrading' | 'antiAliasing'
>;

/** Enabled state of every showcase effect toggle. */
export type ShowcaseEffects = Record<ShowcaseEffectId, boolean>;

/** Ordered effect identifiers shown in the control panel. */
export const SHOWCASE_EFFECT_IDS: readonly ShowcaseEffectId[] = [
  'ao',
  'ssr',
  'gi',
  'fog',
  'bloom',
  'dof',
  'colorGrading',
  'antiAliasing',
];

/** One fixed camera framing offered by a scene. */
export interface CameraPreset {
  /** Stable preset id used by the UI, URL and test handle. */
  readonly id: string;
  /** Short button label. */
  readonly label: string;
  /** Camera position in world units. */
  readonly position: Vec3;
  /** Point the camera looks at. */
  readonly lookAt: Vec3;
  /** Vertical field of view in degrees. */
  readonly fov: number;
}

/** Radius and elevation limits for free orbit and zoom. */
export interface OrbitLimits {
  /** Smallest camera distance from the orbit target. */
  readonly minRadius: number;
  /** Largest camera distance from the orbit target. */
  readonly maxRadius: number;
  /** Lowest camera elevation in radians. */
  readonly minElevation: number;
  /** Highest camera elevation in radians. */
  readonly maxElevation: number;
}

/** Extra controls a scene adds to the control panel. */
export type ShowcaseExtraControl = 'landscape';

/** Per-scene state that is not part of the shared quality, camera or effect controls. */
export interface ShowcaseExtras {
  /** Time of day in hours for the landscape scene. */
  timeOfDay?: number;
  /** Weather state for the landscape scene. */
  weather?: WeatherType;
}

/** Context passed to a scene on every live frame and capture step. */
export interface SceneUpdateContext {
  /** True while the fixed capture mode is active. */
  readonly capture: boolean;
}

/** Snapshot of one built scene returned by `ShowcaseHandle.snapshot()`. */
export interface ShowcaseSceneSnapshot {
  /** Scene id. */
  readonly id: ShowcaseSceneId;
  /** Current quality tier. */
  readonly quality: ShowcaseQuality;
  /** Plane objects, lights and assets placed by the scene. */
  readonly objects: number;
  /** Live asset instances. */
  readonly assets: number;
  /** Lights in the scene. */
  readonly lights: number;
  /** Last rendered triangle count. */
  readonly triangles: number;
  /** Last rendered draw call count. */
  readonly drawCalls: number;
  /** Scene-specific values such as world tier, weather or time of day. */
  readonly extras: Readonly<Record<string, unknown>>;
}

/** One complete showcase scene with shared controls wired through the runtime. */
export interface ShowcaseSceneRuntime {
  /** Scene identifier. */
  readonly id: ShowcaseSceneId;
  /** Short title shown in the header. */
  readonly title: string;
  /** Small label above the title. */
  readonly eyebrow: string;
  /** One-paragraph scene description shown in the panel. */
  readonly description: string;
  /** Active engine scene. */
  readonly scene: NexusScene;
  /** Camera of the scene. */
  readonly camera: NexusCamera;
  /** Fixed camera framings. */
  readonly presets: readonly CameraPreset[];
  /** Preset used when the scene opens and when capture starts. */
  readonly defaultPreset: string;
  /** Effects enabled when the scene opens. */
  readonly defaultEffects: ShowcaseEffects;
  /** Extra control group shown for this scene, or null. */
  readonly extraControl: ShowcaseExtraControl | null;
  /** Orbit and zoom limits for this scene. */
  readonly orbitLimits: OrbitLimits;
  /** Applies a quality tier to scene-level detail and shadows. */
  setQuality(quality: ShowcaseQuality): void;
  /** Returns scene-specific control values. */
  extras(): ShowcaseExtras;
  /** Applies a landscape time-of-day value, when supported. */
  setTimeOfDay?(hours: number): void;
  /** Applies a landscape weather state, when supported. */
  setWeather?(type: WeatherType, transitionSeconds?: number): void;
  /** Returns pipeline options with all showcase effects set for the scene. */
  pipelineOptions(effects: ShowcaseEffects, quality: ShowcaseQuality): PipelineOptions;
  /** Advances scene animation in live mode. */
  update(deltaSeconds: number, elapsed: number, context: SceneUpdateContext): void;
  /** Freezes animation and disables time-based particles for capture. */
  prepareCapture(): void;
  /** Restores live animation and particles after capture. */
  prepareLive(): void;
  /** Returns scene statistics for the HUD and tests. */
  snapshot(): ShowcaseSceneSnapshot;
  /** Releases asset instances, scene resources and any owned world. */
  dispose(): void;
}
