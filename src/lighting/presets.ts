import { invalid } from '../core/readers.js';
import type { EnvironmentOptions } from '../environment/types.js';
import type { LightOptions } from '../scene/types.js';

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
