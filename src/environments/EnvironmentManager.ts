import { Euler, Group, Quaternion, Vector3 } from 'three';
import { NexusError, toNexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import {
  assertRecord,
  invalid,
  readBoolean,
  readEnum,
  readNumber,
  readOptionalString,
  readVec3,
} from '../core/readers.js';
import type { Vec3 } from '../core/types.js';
import type { ModelingManager } from '../modeling/ModelingManager.js';
import type {
  ModelMaterialPalette,
  ModelPreset,
  NexusModel,
  NexusModelInstance,
  QualityProfile,
} from '../modeling/types.js';
import type { Scene } from '../scene/Scene.js';
import type { NexusLight, NexusScene } from '../scene/types.js';
import { buildEnvironmentShell, ENVIRONMENT_THEMES } from './shell.js';
import type {
  EnvironmentBuildOptions,
  EnvironmentManagerApi,
  EnvironmentPresetInfo,
  EnvironmentStats,
  InteriorPreset,
  NexusEnvironment,
  ResolvedEnvironmentBuild,
} from './types.js';

/** @internal Dependencies for the environment manager. */
export interface EnvironmentManagerOptions {
  readonly isEngineDisposed: () => boolean;
  readonly resolveScene: (scene: NexusScene) => Scene;
  readonly modeling: ModelingManager;
}

const INTERIOR_PRESETS: readonly InteriorPreset[] = [
  'room',
  'laboratory',
  'industrial',
  'corridor',
  'office',
  'server-room',
  'underground',
  'medical',
];

const PRESET_INFO: Record<InteriorPreset, EnvironmentPresetInfo> = {
  room: {
    preset: 'room',
    name: 'Living room',
    description: 'Warm paneled interior with tiled floor, paneled walls, dining furniture, shelving, storage, and a paneled door.',
    tags: ['interior', 'room', 'furniture', 'residential'],
    defaultSize: [5, 3, 6],
  },
  laboratory: {
    preset: 'laboratory',
    name: 'Research laboratory',
    description: 'Clean laboratory with lab bench and sink, machine, control console, glassware, cable tray, and ventilation.',
    tags: ['interior', 'laboratory', 'science', 'equipment'],
    defaultSize: [7, 3.2, 7],
  },
  industrial: {
    preset: 'industrial',
    name: 'Industrial hall',
    description: 'Large hall with steel wall panels, tiled concrete floor, overhead pipes, machinery, workbench, rack, and crates.',
    tags: ['interior', 'industrial', 'factory', 'machinery'],
    defaultSize: [10, 5, 12],
  },
  corridor: {
    preset: 'corridor',
    name: 'Service corridor',
    description: 'Narrow paneled corridor with side doors, pipe runs, ceiling lights, wall vents, and worn floor tiles.',
    tags: ['interior', 'corridor', 'transition', 'doors'],
    defaultSize: [2.6, 2.8, 12],
  },
  office: {
    preset: 'office',
    name: 'Office',
    description: 'Office interior with desk and chair, shelving, storage, console, tiled floor, and door.',
    tags: ['interior', 'office', 'furniture', 'workplace'],
    defaultSize: [6, 3, 7],
  },
  'server-room': {
    preset: 'server-room',
    name: 'Server room',
    description: 'Cooling and compute room with server racks, raised tiles, cooling machine, console, and overhead cable trays.',
    tags: ['interior', 'server', 'electronics', 'infrastructure'],
    defaultSize: [6, 3.2, 8],
  },
  underground: {
    preset: 'underground',
    name: 'Underground facility',
    description: 'Heavy stone facility with exposed pipe manifold, machinery, rack, workbench, crates, and warm work lights.',
    tags: ['interior', 'underground', 'bunker', 'facility'],
    defaultSize: [8, 3.4, 10],
  },
  medical: {
    preset: 'medical',
    name: 'Medical room',
    description: 'Bright clinical room with laboratory bench and sink, supply drawers, shelving, console, and clean tiled floor.',
    tags: ['interior', 'medical', 'clinic', 'laboratory'],
    defaultSize: [6, 3, 7],
  },
};

interface PropPlan {
  readonly preset: ModelPreset;
  readonly variant?: string;
  readonly position: Vec3;
  readonly rotationY?: number;
  readonly scale?: number;
}

function propLayout(preset: InteriorPreset, w: number, d: number): PropPlan[] {
  const back = -d / 2;
  switch (preset) {
    case 'room':
      return [
        { preset: 'table', variant: 'farmhouse', position: [0, 0, 0.5] },
        { preset: 'chair', variant: 'dining', position: [-0.8, 0, -0.08], rotationY: 90 },
        { preset: 'chair', variant: 'dining', position: [0.8, 0, -0.08], rotationY: -90 },
        { preset: 'shelf', variant: 'braced', position: [-w / 2 + 0.5, 0, back + 0.42] },
        { preset: 'cabinet', variant: 'double', position: [w / 2 - 0.62, 0, back + 0.42] },
        { preset: 'crate', variant: 'light', position: [w / 2 - 0.48, 0, d / 2 - 0.62], rotationY: -20, scale: 0.72 },
      ];
    case 'laboratory':
      return [
        { preset: 'lab-bench', variant: 'sink', position: [-w * 0.12, 0, back + 0.6] },
        { preset: 'machine', variant: 'cabinet', position: [w * 0.3, 0, back + 0.78] },
        { preset: 'console', variant: 'science', position: [-w * 0.24, 0, d * 0.18] },
        { preset: 'shelf', variant: 'open', position: [-w / 2 + 0.42, 0, -0.35], rotationY: 90 },
        { preset: 'crate', variant: 'reinforced', position: [w * 0.27, 0, d * 0.26], rotationY: 12, scale: 0.82 },
        { preset: 'server-rack', variant: 'compute', position: [w / 2 - 0.62, 0, -d * 0.04], rotationY: -90 },
      ];
    case 'industrial':
      return [
        { preset: 'machine', variant: 'cabinet', position: [-w * 0.28, 0, -d * 0.22], rotationY: 15 },
        { preset: 'machine', variant: 'tower', position: [w * 0.24, 0, -d * 0.28], rotationY: -12 },
        { preset: 'pipe-run', variant: 'manifold', position: [-w * 0.11, 0, back + 0.55] },
        { preset: 'workbench', variant: 'pegboard', position: [-w / 2 + 0.95, 0, d * 0.12], rotationY: 90 },
        { preset: 'server-rack', variant: 'network', position: [w / 2 - 0.72, 0, -d * 0.02], rotationY: -90 },
        { preset: 'crate', variant: 'reinforced', position: [-w * 0.12, 0, d * 0.24], rotationY: 16 },
        { preset: 'crate', variant: 'reinforced', position: [-w * 0.02, 0, d * 0.3], rotationY: -14, scale: 0.7 },
        { preset: 'crate', variant: 'light', position: [-w * 0.12, 0.6, d * 0.24], rotationY: -8, scale: 0.62 },
      ];
    case 'corridor':
      return [
        { preset: 'crate', variant: 'light', position: [w / 2 - 0.42, 0, d * 0.24], rotationY: -12, scale: 0.66 },
        { preset: 'crate', variant: 'light', position: [-w / 2 + 0.38, 0, d * 0.32], rotationY: 22, scale: 0.5 },
      ];
    case 'office':
      return [
        { preset: 'desk', variant: 'executive', position: [-w * 0.24, 0, back + 1.05] },
        { preset: 'chair', variant: 'armchair', position: [-w * 0.24, 0, back + 1.95], rotationY: 180 },
        { preset: 'shelf', variant: 'braced', position: [w / 2 - 0.72, 0, back + 0.4] },
        { preset: 'cabinet', variant: 'drawers', position: [w / 2 - 0.38, 0, d * 0.12], rotationY: -90 },
        { preset: 'server-rack', variant: 'network', position: [-w / 2 + 0.6, 0, d * 0.14], rotationY: 90 },
        { preset: 'crate', variant: 'light', position: [w * 0.18, 0, d * 0.26], rotationY: 18, scale: 0.7 },
      ];
    case 'server-room':
      return [
        { preset: 'server-rack', variant: 'compute', position: [-1.0, 0, back + 0.62] },
        { preset: 'server-rack', variant: 'network', position: [-0.08, 0, back + 0.62] },
        { preset: 'server-rack', variant: 'compute', position: [0.84, 0, back + 0.62] },
        { preset: 'machine', variant: 'tower', position: [w / 2 - 0.78, 0, -d * 0.08], rotationY: -90, scale: 0.88 },
        { preset: 'console', variant: 'science', position: [-w * 0.18, 0, d * 0.2] },
        { preset: 'crate', variant: 'reinforced', position: [w / 2 - 0.56, 0, d * 0.32], rotationY: 28, scale: 0.65 },
      ];
    case 'underground':
      return [
        { preset: 'pipe-run', variant: 'manifold', position: [-w * 0.24, 0, back + 0.55] },
        { preset: 'machine', variant: 'cabinet', position: [-w * 0.27, 0, -d * 0.04], rotationY: 18 },
        { preset: 'server-rack', variant: 'compute', position: [w / 2 - 0.68, 0, back + 0.58] },
        { preset: 'workbench', variant: 'flat', position: [w * 0.1, 0, d * 0.22] },
        { preset: 'crate', variant: 'reinforced', position: [-w * 0.3, 0, d * 0.26], rotationY: 22 },
        { preset: 'crate', variant: 'light', position: [-w * 0.22, 0, d * 0.31], rotationY: -30, scale: 0.75 },
        { preset: 'crate', variant: 'light', position: [-w * 0.3, 0.6, d * 0.26], rotationY: 6, scale: 0.6 },
      ];
    case 'medical':
      return [
        { preset: 'lab-bench', variant: 'sink', position: [0.3, 0, back + 0.6] },
        { preset: 'cabinet', variant: 'drawers', position: [w / 2 - 0.72, 0, back + 0.4] },
        { preset: 'shelf', variant: 'open', position: [-w / 2 + 0.42, 0, -0.15], rotationY: 90 },
        { preset: 'console', variant: 'science', position: [w * 0.18, 0, d * 0.2] },
        { preset: 'crate', variant: 'reinforced', position: [-w * 0.26, 0, d * 0.26], rotationY: 15, scale: 0.68 },
        { preset: 'chair', variant: 'dining', position: [0.6, 0, back + 1.55] },
      ];
  }
}

function readPlacement(
  record: Record<string, unknown>,
  path: string,
): { position: Vec3; rotation: Vec3 } {
  return {
    position: readVec3(record.position, `${path}.position`, [0, 0, 0]),
    rotation: readVec3(record.rotation, `${path}.rotation`, [0, 0, 0]),
  };
}

function localToWorld(local: Vec3, position: Vec3, rotation: Vec3): Vec3 {
  const quaternion = new Quaternion().setFromEuler(
    new Euler(
      (rotation[0] * Math.PI) / 180,
      (rotation[1] * Math.PI) / 180,
      (rotation[2] * Math.PI) / 180,
      'XYZ',
    ),
  );
  const vector = new Vector3(local[0], local[1], local[2]).applyQuaternion(quaternion);
  return [vector.x + position[0], vector.y + position[1], vector.z + position[2]];
}

class EnvironmentHandle implements NexusEnvironment {
  readonly id: string;
  readonly name: string;
  readonly preset: InteriorPreset;
  readonly sceneId: string;
  readonly object: Group;
  readonly stats: EnvironmentStats;
  readonly attachmentKind = 'runtime' as const;
  private readonly scene: Scene;
  private readonly instances: NexusModelInstance[];
  private readonly templates: NexusModel[];
  private readonly lights: Array<{ light: NexusLight; baseIntensity: number }>;
  private readonly hemisphere: { light: NexusLight; baseIntensity: number } | null;
  private readonly onDispose: (environment: EnvironmentHandle) => void;
  private lightingEnabledFlag: boolean;
  private disposedFlag = false;

  constructor(input: {
    id: string;
    name: string;
    preset: InteriorPreset;
    scene: Scene;
    object: Group;
    stats: EnvironmentStats;
    instances: NexusModelInstance[];
    templates: NexusModel[];
    lights: Array<{ light: NexusLight; baseIntensity: number }>;
    hemisphere: { light: NexusLight; baseIntensity: number } | null;
    onDispose: (environment: EnvironmentHandle) => void;
  }) {
    this.id = input.id;
    this.name = input.name;
    this.preset = input.preset;
    this.scene = input.scene;
    this.sceneId = input.scene.id;
    this.object = input.object;
    this.object.name = input.name;
    this.stats = input.stats;
    this.instances = input.instances;
    this.templates = input.templates;
    this.lights = input.lights;
    this.hemisphere = input.hemisphere;
    this.onDispose = input.onDispose;
    this.lightingEnabledFlag = input.lights.length > 0 || input.hemisphere !== null;
  }

  get lightingEnabled(): boolean {
    return this.lightingEnabledFlag;
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  setLightingEnabled(enabled: boolean): this {
    this.assertAlive();
    if (this.lights.length === 0 && this.hemisphere === null) return this;
    this.lightingEnabledFlag = enabled === true;
    const factor = this.lightingEnabledFlag ? 1 : 0;
    for (const entry of this.lights) entry.light.setIntensity(entry.baseIntensity * factor);
    if (this.hemisphere !== null) {
      this.hemisphere.light.setIntensity(this.hemisphere.baseIntensity * factor);
    }
    return this;
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    const errors: unknown[] = [];
    for (const instance of this.instances) {
      try {
        instance.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    for (const entry of this.lights) {
      try {
        entry.light.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    if (this.hemisphere !== null) {
      try {
        this.hemisphere.light.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    for (const template of this.templates) {
      try {
        template.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    try {
      this.scene.detachRuntimeResource(this);
    } catch (error) {
      errors.push(error);
    }
    this.object.removeFromParent();
    this.object.clear();
    this.onDispose(this);
    if (errors.length > 0) {
      throw toNexusError(errors[0], 'RESOURCE_DISPOSE_FAILED', `Environment "${this.name}" could not be disposed cleanly.`, {
        hint: 'Check the scene and light state.',
      });
    }
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This environment is disposed.', {
        hint: 'Build a new environment with nx.environments.build().',
      });
    }
    if (this.scene.disposed) {
      throw new NexusError('SCENE_DISPOSED', 'The scene of this environment is disposed.', {
        hint: 'Build environments in a live scene.',
      });
    }
  }
}

/** Builds modular, detailed interiors and owns their props and lights. */
export class EnvironmentManager implements EnvironmentManagerApi {
  private readonly isEngineDisposed: () => boolean;
  private readonly resolveScene: (scene: NexusScene) => Scene;
  private readonly modeling: ModelingManager;
  private readonly environments = new Set<EnvironmentHandle>();
  private disposedFlag = false;

  constructor(options: EnvironmentManagerOptions) {
    this.isEngineDisposed = options.isEngineDisposed;
    this.resolveScene = options.resolveScene;
    this.modeling = options.modeling;
  }

  build(options: EnvironmentBuildOptions): NexusEnvironment {
    this.assertAlive();
    const record = assertRecord(options, 'environment');
    const scene = this.resolveSceneRecord(record.scene);
    const preset = readEnum<InteriorPreset>(record.preset, 'environment.preset', INTERIOR_PRESETS, 'room');
    const info = PRESET_INFO[preset];
    const defaults = info.defaultSize;
    const width = readNumber(record.width, 'environment.width', {
      fallback: defaults[0],
      min: 1.5,
      max: 60,
    });
    const height = readNumber(record.height, 'environment.height', {
      fallback: defaults[1],
      min: 2,
      max: 15,
    });
    const depth = readNumber(record.depth, 'environment.depth', {
      fallback: defaults[2],
      min: 1.5,
      max: 60,
    });
    const quality = readEnum<QualityProfile>(
      record.quality,
      'environment.quality',
      ['standard', 'high', 'ultra', 'cinematic'],
      'high',
    );
    const resolved: ResolvedEnvironmentBuild = {
      width,
      height,
      depth,
      quality,
      detail: readNumber(record.detail, 'environment.detail', { fallback: 1, min: 0.5, max: 2 }),
      seed: readNumber(record.seed, 'environment.seed', {
        fallback: 1,
        min: 0,
        max: 2147483647,
        integer: true,
      }),
      lighting: readBoolean(record.lighting, 'environment.lighting', true),
      props: readBoolean(record.props, 'environment.props', true),
    };
    const placement = readPlacement(record, 'environment');
    const name = readOptionalString(record.name, 'environment.name') ?? `${preset}-${createId('env')}`;
    const palette = record.palette === undefined ? undefined : readPalette(record.palette, 'environment.palette');
    const id = createId('environment');
    const templates: NexusModel[] = [];
    const instances: NexusModelInstance[] = [];
    const lights: Array<{ light: NexusLight; baseIntensity: number }> = [];
    let hemisphere: { light: NexusLight; baseIntensity: number } | null = null;
    const root = new Group();
    root.name = name;
    root.position.set(placement.position[0], placement.position[1], placement.position[2]);
    root.rotation.set(
      (placement.rotation[0] * Math.PI) / 180,
      (placement.rotation[1] * Math.PI) / 180,
      (placement.rotation[2] * Math.PI) / 180,
    );

    let handle: EnvironmentHandle | null = null;
    try {
      const shellBuilder = this.modeling.create({
        name: `${name}:shell`,
        quality,
        palette: palette ?? {},
      });
      const shellInfo = buildEnvironmentShell(shellBuilder, preset, resolved);
      const shellTemplate = shellBuilder.build();
      templates.push(shellTemplate);
      const shellInstance = shellTemplate.instantiate({
        scene,
        name: `${name}:shell`,
        position: [0, 0, 0],
      });
      instances.push(shellInstance);
      root.add(shellInstance.object);
      let triangles = shellTemplate.stats.triangles;
      const propTemplates = new Map<string, NexusModel>();
      let propCount = 0;
      let doorCount = 0;
      const placeProp = (plan: PropPlan): void => {
        const key = `${plan.preset}|${plan.variant ?? ''}`;
        let template = propTemplates.get(key);
        if (template === undefined) {
          template = this.modeling.build(plan.preset, {
            name: `${name}:${plan.preset}${plan.variant !== undefined ? `-${plan.variant}` : ''}`,
            quality,
            ...(plan.variant !== undefined ? { variant: plan.variant } : {}),
            ...(palette !== undefined ? { palette } : {}),
          });
          propTemplates.set(key, template);
          templates.push(template);
        }
        const instance = template.instantiate({
          scene,
          name: `${name}:${plan.preset}`,
          position: plan.position,
          rotation: [0, plan.rotationY ?? 0, 0],
          scale: plan.scale ?? 1,
        });
        instances.push(instance);
        root.add(instance.object);
        triangles += template.stats.triangles;
      };
      if (resolved.props) {
        // Doors are structural; they are placed even when decor props are disabled.
        for (const door of shellInfo.doors) {
          const key = `door|${door.variant}`;
          let template = propTemplates.get(key);
          if (template === undefined) {
            template = this.modeling.build('door', {
              name: `${name}:door-${door.variant}`,
              variant: door.variant,
              quality,
              ...(palette !== undefined ? { palette } : {}),
            });
            propTemplates.set(key, template);
            templates.push(template);
          }
          const instance = template.instantiate({
            scene,
            name: `${name}:door`,
            position: door.position,
            rotation: [0, door.rotationY, 0],
            scale: door.scale ?? 1,
          });
          instances.push(instance);
          root.add(instance.object);
          triangles += template.stats.triangles;
          doorCount += 1;
        }
        for (const plan of propLayout(preset, width, depth)) {
          placeProp(plan);
          propCount += 1;
        }
      } else {
        // Still place doors so doors do not leave empty holes in the wall panels.
        for (const door of shellInfo.doors) {
          const key = `door|${door.variant}`;
          let template = propTemplates.get(key);
          if (template === undefined) {
            template = this.modeling.build('door', {
              name: `${name}:door-${door.variant}`,
              variant: door.variant,
              quality,
              ...(palette !== undefined ? { palette } : {}),
            });
            propTemplates.set(key, template);
            templates.push(template);
          }
          const instance = template.instantiate({
            scene,
            name: `${name}:door`,
            position: door.position,
            rotation: [0, door.rotationY, 0],
            scale: door.scale ?? 1,
          });
          instances.push(instance);
          root.add(instance.object);
          triangles += template.stats.triangles;
          doorCount += 1;
        }
      }

      const theme = ENVIRONMENT_THEMES[preset];
      if (resolved.lighting) {
        hemisphere = {
          light: scene.lights.add({
            type: 'hemisphere',
            name: `${name}:ambient`,
            skyColor: theme.lightColor,
            groundColor: '#1c1712',
            intensity: 0.45,
          }),
          baseIntensity: 0.45,
        };
        const maxLights = Math.min(shellInfo.fixtures.length, width > 8 ? 5 : 4);
        const stride = Math.max(1, Math.floor(shellInfo.fixtures.length / maxLights));
        for (let index = 0; index < shellInfo.fixtures.length && lights.length < maxLights; index += stride) {
          const fixture = shellInfo.fixtures[index] as Vec3;
          const world = localToWorld(fixture, placement.position, placement.rotation);
          const intensity = theme.lightIntensity;
          lights.push({
            light: scene.lights.add({
              type: 'point',
              name: `${name}:light-${lights.length + 1}`,
              color: theme.lightColor,
              position: world,
              intensity,
              distance: Math.max(width, height, depth) * 1.9,
              decay: 2,
              castShadow: false,
            }),
            baseIntensity: intensity,
          });
        }
      }

      const stats: EnvironmentStats = {
        walls: shellInfo.walls,
        panels: shellInfo.panels,
        floorTiles: shellInfo.floorTiles,
        lightFixtures: shellInfo.fixtures.length,
        props: propCount,
        lights: lights.length + (hemisphere !== null ? 1 : 0),
        triangles,
        templates: templates.length,
        doors: doorCount,
      };
      handle = new EnvironmentHandle({
        id,
        name,
        preset,
        scene,
        object: root,
        stats,
        instances,
        templates,
        lights,
        hemisphere,
        onDispose: (environment) => {
          this.environments.delete(environment);
        },
      });
      scene.attachRuntimeResource(handle);
      this.environments.add(handle);
      return handle;
    } catch (error) {
      if (handle !== null) {
        try {
          handle.dispose();
        } catch {
          // The original failure is more useful.
        }
      } else {
        for (const instance of instances) {
          try {
            instance.dispose();
          } catch {
            // Ignore cleanup errors after a failed build.
          }
        }
        for (const entry of lights) {
          try {
            entry.light.dispose();
          } catch {
            // Ignore cleanup errors after a failed build.
          }
        }
        if (hemisphere !== null) {
          try {
            hemisphere.light.dispose();
          } catch {
            // Ignore cleanup errors after a failed build.
          }
        }
        for (const template of templates) {
          try {
            template.dispose();
          } catch {
            // Ignore cleanup errors after a failed build.
          }
        }
        root.removeFromParent();
        root.clear();
      }
      throw error;
    }
  }

  presets(): readonly EnvironmentPresetInfo[] {
    return INTERIOR_PRESETS.map((preset) => PRESET_INFO[preset]);
  }

  list(): readonly NexusEnvironment[] {
    return [...this.environments];
  }

  /** @internal Disposes all environments and reports failures. */
  disposeAll(): NexusError[] {
    if (this.disposedFlag) return [];
    this.disposedFlag = true;
    const errors: NexusError[] = [];
    for (const environment of [...this.environments]) {
      try {
        environment.dispose();
      } catch (error) {
        errors.push(
          toNexusError(error, 'RESOURCE_DISPOSE_FAILED', 'An environment could not be disposed.', {
            hint: 'Check the scene and light state.',
          }),
        );
      }
    }
    this.environments.clear();
    return errors;
  }

  private resolveSceneRecord(value: unknown): Scene {
    if (value === null || typeof value !== 'object') {
      throw invalid(
        'environment.scene',
        'environment.scene must be a scene handle from nx.scenes.create().',
        'Pass a scene returned by nx.scenes.create().',
      );
    }
    const scene = this.resolveScene(value as NexusScene);
    if (scene.disposed) {
      throw new NexusError('SCENE_DISPOSED', 'This scene is disposed.', {
        hint: 'Create a new scene with nx.scenes.create().',
      });
    }
    return scene;
  }

  private assertAlive(): void {
    if (this.isEngineDisposed() || this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
  }
}

function readPalette(value: unknown, path: string): ModelMaterialPalette {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw invalid(path, `${path} must be an object keyed by material slot.`, 'Pass palette slot overrides.');
  }
  return value as ModelMaterialPalette;
}
