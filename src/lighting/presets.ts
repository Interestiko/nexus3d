import { NexusError } from '../core/errors.js';
import { assertRecord, invalid, readBoolean } from '../core/readers.js';
import type { EnvironmentOptions } from '../environment/types.js';
import type { LightOptions, NexusScene } from '../scene/types.js';

/** Built-in lighting preset names. */
export type LightingPresetName = 'studio' | 'daylight' | 'sunset' | 'night';

/** One reusable lighting preset made of environment lighting and supported light options. */
export interface LightingPresetInfo {
  /** Preset identifier. */
  readonly id: LightingPresetName;
  /** Short display name. */
  readonly name: string;
  /** One-sentence description of the intended lighting setup. */
  readonly description: string;
  /** Environment lighting settings to pass to `scene.setEnvironment()`. */
  readonly environment: EnvironmentOptions;
  /** Light options to add with `scene.lights.add()`. */
  readonly lights: readonly LightOptions[];
  /** Lowercase search tags. */
  readonly tags: readonly string[];
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

const LIGHTING_PRESET_DEFINITIONS: readonly LightingPresetInfo[] = [
  {
    id: 'studio',
    name: 'Studio',
    description: 'Soft three-point product lighting with a gentle studio environment.',
    environment: { preset: 'studio', intensity: 0.8 },
    lights: [
      {
        type: 'directional',
        name: 'Key light',
        color: '#ffffff',
        intensity: 2,
        position: [4, 6, 4],
        castShadow: true,
        shadowMapSize: 1024,
        shadowCameraSize: 12,
        shadowFar: 40,
        shadowRadius: 4,
      },
      {
        type: 'directional',
        name: 'Fill light',
        color: '#cfe1ff',
        intensity: 0.8,
        position: [-5, 3, 2],
      },
      {
        type: 'directional',
        name: 'Rim light',
        color: '#ffffff',
        intensity: 1.2,
        position: [0, 4, -5],
      },
    ],
    tags: ['studio', 'product', 'soft', 'three-point'],
  },
  {
    id: 'daylight',
    name: 'Daylight',
    description: 'Bright neutral sun with sky fill and broad soft shadows.',
    environment: { preset: 'neutral', intensity: 1 },
    lights: [
      {
        type: 'directional',
        name: 'Sun',
        color: '#fff4e0',
        intensity: 3,
        position: [8, 12, 6],
        castShadow: true,
        shadowMapSize: 2048,
        shadowCameraSize: 20,
        shadowFar: 60,
        shadowRadius: 2,
      },
      {
        type: 'hemisphere',
        name: 'Sky fill',
        skyColor: '#bfd8ff',
        groundColor: '#6b5a47',
        intensity: 0.6,
      },
    ],
    tags: ['day', 'sun', 'outdoor', 'bright'],
  },
  {
    id: 'sunset',
    name: 'Sunset',
    description: 'Low warm orange sun with soft violet ambient fill.',
    environment: { preset: 'sunset', intensity: 1 },
    lights: [
      {
        type: 'directional',
        name: 'Low sun',
        color: '#ffb070',
        intensity: 2.4,
        position: [-8, 5, -4],
        castShadow: true,
        shadowMapSize: 2048,
        shadowCameraSize: 20,
        shadowFar: 60,
        shadowRadius: 3,
      },
      {
        type: 'ambient',
        name: 'Evening fill',
        color: '#5a4a6a',
        intensity: 0.25,
      },
    ],
    tags: ['sunset', 'warm', 'evening', 'outdoor'],
  },
  {
    id: 'night',
    name: 'Night',
    description: 'Cool dim moonlight with low blue ambient fill.',
    environment: { preset: 'night', intensity: 0.8 },
    lights: [
      {
        type: 'directional',
        name: 'Moon',
        color: '#9fb8ff',
        intensity: 0.8,
        position: [5, 10, -6],
        castShadow: true,
        shadowMapSize: 1024,
        shadowCameraSize: 15,
        shadowFar: 50,
        shadowRadius: 2,
      },
      {
        type: 'ambient',
        name: 'Night fill',
        color: '#334466',
        intensity: 0.15,
      },
    ],
    tags: ['night', 'moon', 'cool', 'dark'],
  },
];

/** Built-in lighting presets. The catalog and all nested objects are frozen. Each preset uses only supported light types and environment presets. */
export const LIGHTING_PRESETS: readonly LightingPresetInfo[] = deepFreeze(
  LIGHTING_PRESET_DEFINITIONS,
);

/** Returns one frozen built-in lighting preset by name. */
export function getLightingPreset(preset: LightingPresetName): LightingPresetInfo {
  const found = LIGHTING_PRESETS.find((entry) => entry.id === preset);
  if (found === undefined) {
    throw invalid(
      'lighting.preset',
      'lighting.preset must be studio, daylight, sunset, or night.',
      'Use a preset returned by LIGHTING_PRESETS.',
    );
  }
  return found;
}

/** Options for `applyLightingPreset()`. */
export interface LightingPresetApplyOptions {
  /** Remove existing scene lights before adding the preset lights. Default: false. */
  replaceLights?: boolean;
  /** Apply the preset environment settings to the scene. Default: true. */
  environment?: boolean;
}

/** Result returned by `applyLightingPreset()`. */
export interface LightingPresetApplyReport {
  /** Applied preset identifier. */
  readonly preset: LightingPresetName;
  /** Number of lights added to the scene. */
  readonly lightsAdded: number;
  /** Names of the added lights in creation order. */
  readonly lightNames: readonly string[];
  /** True when the preset environment settings were applied. */
  readonly environmentApplied: boolean;
}

/**
 * Applies a lighting preset to a scene handle by adding its lights and optionally setting the environment.
 * Existing lights stay unless `replaceLights` is true. The scene keeps ownership of every added light.
 */
export function applyLightingPreset(
  scene: NexusScene,
  preset: LightingPresetName,
  options: LightingPresetApplyOptions = {},
): LightingPresetApplyReport {
  if (scene === null || typeof scene !== 'object' || typeof (scene as { lights?: unknown }).lights !== 'object') {
    throw invalid(
      'lighting.scene',
      'lighting.scene must be a scene handle from nx.scenes.create().',
      'Pass a live scene handle.',
    );
  }
  if (scene.disposed) {
    throw new NexusError('SCENE_DISPOSED', 'This scene is disposed.', {
      path: 'lighting.scene',
      hint: 'Apply lighting presets to a live scene.',
    });
  }
  const presetInfo = getLightingPreset(preset);
  const record = assertRecord(options, 'lighting.options');
  const replaceLights = readBoolean(record.replaceLights, 'lighting.options.replaceLights', false);
  const applyEnvironment = readBoolean(record.environment, 'lighting.options.environment', true);
  if (replaceLights) {
    for (const light of scene.lights.list()) light.dispose();
  }
  const lightNames: string[] = [];
  for (const light of presetInfo.lights) {
    lightNames.push(scene.lights.add(light).name);
  }
  if (applyEnvironment) scene.setEnvironment({ ...presetInfo.environment });
  return {
    preset: presetInfo.id,
    lightsAdded: lightNames.length,
    lightNames,
    environmentApplied: applyEnvironment,
  };
}
