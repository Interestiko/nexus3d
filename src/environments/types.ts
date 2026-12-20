import type { ColorInput, Vec3 } from '../core/types.js';
import type { ModelMaterialKey, ModelMaterialPalette, ModelPreset, QualityProfile } from '../modeling/types.js';
import type { NexusScene } from '../scene/types.js';

/** Built-in interior environment presets. */
export type InteriorPreset =
  | 'room'
  | 'laboratory'
  | 'industrial'
  | 'corridor'
  | 'office'
  | 'server-room'
  | 'underground'
  | 'medical';

/** Descriptive catalog entry for one environment preset. */
export interface EnvironmentPresetInfo {
  /** Interior preset identifier. */
  readonly preset: InteriorPreset;
  /** Display name. */
  readonly name: string;
  /** Intended use. */
  readonly description: string;
  /** Lowercase search tags. */
  readonly tags: readonly string[];
  /** Default interior size in meters: width, height, depth. */
  readonly defaultSize: Vec3;
}

/** Static construction facts for one built environment. */
export interface EnvironmentStats {
  /** Wall count. */
  readonly walls: number;
  /** Wall panel count, including wainscot and upper panels. */
  readonly panels: number;
  /** Floor tile count. */
  readonly floorTiles: number;
  /** Recessed ceiling light fixture count. */
  readonly lightFixtures: number;
  /** Model prop instances placed in the environment. */
  readonly props: number;
  /** Real scene lights created for the environment. */
  readonly lights: number;
  /** Total triangles across the shell and all prop instances. */
  readonly triangles: number;
  /** Distinct source templates owned by the environment. */
  readonly templates: number;
  /** Doors placed in wall openings. */
  readonly doors: number;
}

/** Options for `nx.environments.build()`. */
export interface EnvironmentBuildOptions {
  /** Scene that owns the environment. */
  scene: NexusScene;
  /** Interior preset. Default: `'room'`. */
  preset?: InteriorPreset;
  /** Optional display name. */
  name?: string;
  /** Interior width along X in meters. Range 1.5 to 60. Defaults to the preset default. */
  width?: number;
  /** Interior height along Y in meters. Range 2 to 15. Defaults to the preset default. */
  height?: number;
  /** Interior depth along Z in meters. Range 1.5 to 60. Defaults to the preset default. */
  depth?: number;
  /** Geometry resolution profile. Default: `'high'`. */
  quality?: QualityProfile;
  /** Detail density multiplier from 0.5 to 2. Default: 1. */
  detail?: number;
  /** Deterministic variation seed. Integer 0 to 2147483647. Default: 1. */
  seed?: number;
  /** Place scene lights and ceiling fixtures. Default: true. */
  lighting?: boolean;
  /** Place furniture and equipment props. Default: true. */
  props?: boolean;
  /** Palette slot overrides forwarded to modeled shell and props. */
  palette?: ModelMaterialPalette;
  /** Root position of the environment. Default: `[0, 0, 0]`. */
  position?: Vec3;
  /** Root rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
}

/** Public handle for one built environment. */
export interface NexusEnvironment {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Interior preset used for construction. */
  readonly preset: InteriorPreset;
  /** Id of the owning scene. */
  readonly sceneId: string;
  /** Native root group. */
  readonly object: import('three').Group;
  /** Construction statistics. */
  readonly stats: EnvironmentStats;
  /** True while environment lights are enabled. */
  readonly lightingEnabled: boolean;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Enables or disables the environment-owned lights without removing them. */
  setLightingEnabled(enabled: boolean): this;
  /** Removes the environment, its props, its lights, and its templates. */
  dispose(): void;
}

/** The interior environment surface at `nx.environments`. */
export interface EnvironmentManagerApi {
  /** Builds a detailed modular interior. */
  build(options: EnvironmentBuildOptions): NexusEnvironment;
  /** Returns the environment preset catalog. */
  presets(): readonly EnvironmentPresetInfo[];
  /** Returns all live environments. */
  list(): readonly NexusEnvironment[];
}

/** Internal description of a door placed into a wall opening. */
export interface EnvironmentDoorAnchor {
  /** Door style variant. */
  readonly variant: 'panel' | 'fire-exit';
  /** Local position inside the environment root. */
  readonly position: Vec3;
  /** Local Y rotation in degrees. */
  readonly rotationY: number;
  /** Door scale multiplier. Default: 1. */
  readonly scale?: number;
}

/** Internal resolved build options. */
export interface ResolvedEnvironmentBuild {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly quality: QualityProfile;
  readonly detail: number;
  readonly seed: number;
  readonly lighting: boolean;
  readonly props: boolean;
}

/** Internal theme values used by the shell builder. */
export interface EnvironmentTheme {
  readonly wall: ModelMaterialKey;
  readonly lowerPanel: ModelMaterialKey;
  readonly upperPanel: ModelMaterialKey;
  readonly floorA: ModelMaterialKey;
  readonly floorB: ModelMaterialKey;
  readonly trim: ModelMaterialKey;
  readonly ceiling: ModelMaterialKey;
  readonly accent: ModelMaterialKey;
  readonly lightColor: ColorInput;
  readonly lightIntensity: number;
  readonly tileSize: number;
  readonly panelWidth: number;
  readonly ceilingRows: number;
  readonly ceilingColumns: number;
  readonly pipework: boolean;
}

/** Internal result of building the environment shell. */
export interface EnvironmentShellInfo {
  readonly doors: readonly EnvironmentDoorAnchor[];
  readonly fixtures: readonly Vec3[];
  readonly panels: number;
  readonly floorTiles: number;
  readonly walls: number;
}

/** Internal prop placement description. */
export interface EnvironmentPropPlacement {
  readonly preset: ModelPreset;
  readonly variant?: string;
  readonly position: Vec3;
  readonly rotationY?: number;
  readonly scale?: number;
  readonly name?: string;
}
