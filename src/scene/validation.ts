import {
  assertRecord,
  invalid,
  readBoolean,
  readColor,
  readNumber,
  readOptionalString,
  readVec3,
} from '../core/validation.js';
import type { ColorInput, Vec3 } from '../core/types.js';
import {
  resolveEnvironmentOptions,
  type ResolvedEnvironmentOptions,
} from '../environment/validation.js';
import { isMaterialHandle } from '../materials/MaterialHandle.js';
import { validateMaterialOptions } from '../materials/validation.js';
import type { ResolvedMaterialOptions } from '../materials/validation.js';
import type { MaterialOptions, NexusMaterial } from '../materials/types.js';
import type {
  CameraOptions,
  LightOptions,
  LightType,
  ObjectOptions,
  SceneOptions,
} from './types.js';

export { validateMaterialOptions } from '../materials/validation.js';
export type { ResolvedMaterialOptions } from '../materials/validation.js';

export interface ResolvedBoxGeometry {
  type: 'box';
  width: number;
  height: number;
  depth: number;
}

export interface ResolvedSphereGeometry {
  type: 'sphere';
  radius: number;
  widthSegments: number;
  heightSegments: number;
}

export interface ResolvedPlaneGeometry {
  type: 'plane';
  width: number;
  height: number;
  widthSegments: number;
  heightSegments: number;
}

export type ResolvedGeometryOptions =
  | ResolvedBoxGeometry
  | ResolvedSphereGeometry
  | ResolvedPlaneGeometry;

export interface ResolvedObjectOptions {
  name?: string;
  geometry: ResolvedGeometryOptions;
  material: ResolvedMaterialOptions | NexusMaterial;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  castShadow: boolean;
  receiveShadow: boolean;
  visible: boolean;
}

export interface ResolvedCameraOptions {
  name?: string;
  fov: number;
  near: number;
  far: number;
  position: Vec3;
  lookAt: Vec3;
}

export interface ResolvedSceneOptions {
  name?: string;
  background?: ColorInput | null;
  environment?: ResolvedEnvironmentOptions;
}

interface ResolvedLightBase {
  name?: string;
  intensity: number;
}

export interface ResolvedAmbientLightOptions extends ResolvedLightBase {
  type: 'ambient';
  color: ColorInput;
}

export interface ResolvedHemisphereLightOptions extends ResolvedLightBase {
  type: 'hemisphere';
  skyColor: ColorInput;
  groundColor: ColorInput;
}

export interface ResolvedDirectionalLightOptions extends ResolvedLightBase {
  type: 'directional';
  color: ColorInput;
  position: Vec3;
  target: Vec3;
  castShadow: boolean;
  shadowMapSize: number;
  shadowCameraSize: number;
  shadowNear: number;
  shadowFar: number;
  shadowBias: number;
  shadowNormalBias: number;
  shadowRadius: number;
}

export interface ResolvedPointLightOptions extends ResolvedLightBase {
  type: 'point';
  color: ColorInput;
  position: Vec3;
  distance: number;
  decay: number;
  castShadow: boolean;
  shadowMapSize: number;
  shadowBias: number;
  shadowNormalBias: number;
  shadowRadius: number;
}

export interface ResolvedSpotLightOptions extends ResolvedLightBase {
  type: 'spot';
  color: ColorInput;
  position: Vec3;
  target: Vec3;
  angle: number;
  penumbra: number;
  distance: number;
  decay: number;
  castShadow: boolean;
  shadowMapSize: number;
  shadowNear: number;
  shadowFar: number;
  shadowBias: number;
  shadowNormalBias: number;
  shadowRadius: number;
}

export type ResolvedLightOptions =
  | ResolvedAmbientLightOptions
  | ResolvedHemisphereLightOptions
  | ResolvedDirectionalLightOptions
  | ResolvedPointLightOptions
  | ResolvedSpotLightOptions;

function readPositiveVec3(value: unknown, path: string, fallback: Vec3): Vec3 {
  const vector = readVec3(value, path, fallback);
  if (vector[0] <= 0 || vector[1] <= 0 || vector[2] <= 0) {
    throw invalid(path, `${path} must contain positive numbers.`, 'Use values greater than zero.');
  }
  return vector;
}

function readShadowMapSize(value: unknown, path: string): number {
  return readNumber(value, path, { fallback: 1024, min: 64, max: 4096, integer: true });
}

function readShadowBias(value: unknown, path: string): number {
  return readNumber(value, path, { fallback: -0.0005, min: -0.01, max: 0.01 });
}

function readShadowNormalBias(value: unknown, path: string): number {
  return readNumber(value, path, { fallback: 0.02, min: 0, max: 1 });
}

function readShadowRadius(value: unknown, path: string): number {
  return readNumber(value, path, { fallback: 1, min: 0, max: 16 });
}

export function validateSceneOptions(options: SceneOptions = {}): ResolvedSceneOptions {
  const record = assertRecord(options, 'scene');
  let background: ColorInput | null | undefined;
  if (record.background === null) {
    background = null;
  } else if (record.background !== undefined) {
    background = readColor(record.background, 'scene.background');
  }

  const environment =
    record.environment === undefined
      ? undefined
      : resolveEnvironmentOptions(record.environment, 'scene.environment');

  return {
    name: readOptionalString(record.name, 'scene.name'),
    ...(background !== undefined ? { background } : {}),
    ...(environment !== undefined ? { environment } : {}),
  };
}

export function validateCameraOptions(options: CameraOptions = {}): ResolvedCameraOptions {
  const record = assertRecord(options, 'camera');
  const near = readNumber(record.near, 'camera.near', { fallback: 0.1, min: 0.001 });
  const far = readNumber(record.far, 'camera.far', { fallback: 1000, min: 0.002 });
  if (far <= near) {
    throw invalid('camera.far', 'camera.far must be greater than camera.near.', 'Increase far or decrease near.');
  }

  return {
    name: readOptionalString(record.name, 'camera.name'),
    fov: readNumber(record.fov, 'camera.fov', { fallback: 50, min: 1, max: 179 }),
    near,
    far,
    position: readVec3(record.position, 'camera.position', [0, 0, 5]),
    lookAt: readVec3(record.lookAt, 'camera.lookAt', [0, 0, 0]),
  };
}

export function validateGeometryOptions(value: unknown, path: string): ResolvedGeometryOptions {
  const record = assertRecord(value, path);
  const type = record.type;
  if (type !== 'box' && type !== 'sphere' && type !== 'plane') {
    throw invalid(`${path}.type`, `${path}.type must be "box", "sphere", or "plane".`, 'Choose a supported geometry.');
  }

  if (type === 'box') {
    return {
      type,
      width: readNumber(record.width, `${path}.width`, { fallback: 1, min: 0.0001 }),
      height: readNumber(record.height, `${path}.height`, { fallback: 1, min: 0.0001 }),
      depth: readNumber(record.depth, `${path}.depth`, { fallback: 1, min: 0.0001 }),
    };
  }

  if (type === 'sphere') {
    return {
      type,
      radius: readNumber(record.radius, `${path}.radius`, { fallback: 1, min: 0.0001 }),
      widthSegments: readNumber(record.widthSegments, `${path}.widthSegments`, {
        fallback: 32,
        min: 3,
        max: 256,
        integer: true,
      }),
      heightSegments: readNumber(record.heightSegments, `${path}.heightSegments`, {
        fallback: 16,
        min: 2,
        max: 256,
        integer: true,
      }),
    };
  }

  return {
    type,
    width: readNumber(record.width, `${path}.width`, { fallback: 1, min: 0.0001 }),
    height: readNumber(record.height, `${path}.height`, { fallback: 1, min: 0.0001 }),
    widthSegments: readNumber(record.widthSegments, `${path}.widthSegments`, {
      fallback: 1,
      min: 1,
      max: 256,
      integer: true,
    }),
    heightSegments: readNumber(record.heightSegments, `${path}.heightSegments`, {
      fallback: 1,
      min: 1,
      max: 256,
      integer: true,
    }),
  };
}

/** Validates options or a material handle for an object material slot. */
export function validateObjectMaterial(
  value: MaterialOptions | NexusMaterial | undefined,
  path = 'object.material',
): ResolvedMaterialOptions | NexusMaterial {
  if (value === undefined) return validateMaterialOptions({}, path);
  if (isMaterialHandle(value)) return value;
  if (
    value !== null &&
    typeof value === 'object' &&
    (value as { isMaterial?: unknown }).isMaterial === true
  ) {
    throw invalid(
      path,
      `${path} must be material options or a material handle.`,
      'Create a material with nx.materials.create() or nx.materials.createCustom() and pass the handle.',
    );
  }
  return validateMaterialOptions(value as MaterialOptions, path);
}

export function validateObjectOptions(options: ObjectOptions): ResolvedObjectOptions {
  const record = assertRecord(options, 'object');
  let scale: Vec3;
  if (record.scale === undefined) {
    scale = [1, 1, 1];
  } else if (typeof record.scale === 'number') {
    const uniform = readNumber(record.scale, 'object.scale', { min: 0.0001 });
    scale = [uniform, uniform, uniform];
  } else {
    scale = readPositiveVec3(record.scale, 'object.scale', [1, 1, 1]);
  }

  return {
    name: readOptionalString(record.name, 'object.name'),
    geometry: validateGeometryOptions(record.geometry, 'object.geometry'),
    material: validateObjectMaterial(
      record.material as MaterialOptions | NexusMaterial | undefined,
      'object.material',
    ),
    position: readVec3(record.position, 'object.position', [0, 0, 0]),
    rotation: readVec3(record.rotation, 'object.rotation', [0, 0, 0]),
    scale,
    castShadow: readBoolean(record.castShadow, 'object.castShadow', true),
    receiveShadow: readBoolean(record.receiveShadow, 'object.receiveShadow', true),
    visible: readBoolean(record.visible, 'object.visible', true),
  };
}

export function validateLightOptions(options: LightOptions): ResolvedLightOptions {
  const record = assertRecord(options, 'light');
  const type = record.type;
  const allowed: readonly LightType[] = ['ambient', 'hemisphere', 'directional', 'point', 'spot'];
  if (typeof type !== 'string' || !allowed.includes(type as LightType)) {
    throw invalid('light.type', 'light.type must be ambient, hemisphere, directional, point, or spot.', 'Choose a supported light type.');
  }

  const base = {
    name: readOptionalString(record.name, 'light.name'),
    intensity: readNumber(record.intensity, 'light.intensity', { fallback: 1, min: 0, max: 1000 }),
  };

  if (type === 'ambient') {
    return {
      ...base,
      type,
      color: readColor(record.color, 'light.color', '#ffffff'),
    };
  }

  if (type === 'hemisphere') {
    return {
      ...base,
      type,
      skyColor: readColor(record.skyColor, 'light.skyColor', '#ffffff'),
      groundColor: readColor(record.groundColor, 'light.groundColor', '#444444'),
    };
  }

  if (type === 'directional') {
    const shadowNear = readNumber(record.shadowNear, 'light.shadowNear', { fallback: 0.1, min: 0.001 });
    const shadowFar = readNumber(record.shadowFar, 'light.shadowFar', { fallback: 50, min: 0.002 });
    if (shadowFar <= shadowNear) {
      throw invalid('light.shadowFar', 'light.shadowFar must be greater than light.shadowNear.', 'Increase shadowFar or decrease shadowNear.');
    }
    return {
      ...base,
      type,
      color: readColor(record.color, 'light.color', '#ffffff'),
      position: readVec3(record.position, 'light.position', [0, 5, 0]),
      target: readVec3(record.target, 'light.target', [0, 0, 0]),
      castShadow: readBoolean(record.castShadow, 'light.castShadow', false),
      shadowMapSize: readShadowMapSize(record.shadowMapSize, 'light.shadowMapSize'),
      shadowCameraSize: readNumber(record.shadowCameraSize, 'light.shadowCameraSize', {
        fallback: 10,
        min: 0.1,
      }),
      shadowNear,
      shadowFar,
      shadowBias: readShadowBias(record.shadowBias, 'light.shadowBias'),
      shadowNormalBias: readShadowNormalBias(record.shadowNormalBias, 'light.shadowNormalBias'),
      shadowRadius: readShadowRadius(record.shadowRadius, 'light.shadowRadius'),
    };
  }

  if (type === 'point') {
    return {
      ...base,
      type,
      color: readColor(record.color, 'light.color', '#ffffff'),
      position: readVec3(record.position, 'light.position', [0, 5, 0]),
      distance: readNumber(record.distance, 'light.distance', { fallback: 0, min: 0 }),
      decay: readNumber(record.decay, 'light.decay', { fallback: 2, min: 0 }),
      castShadow: readBoolean(record.castShadow, 'light.castShadow', false),
      shadowMapSize: readShadowMapSize(record.shadowMapSize, 'light.shadowMapSize'),
      shadowBias: readShadowBias(record.shadowBias, 'light.shadowBias'),
      shadowNormalBias: readShadowNormalBias(record.shadowNormalBias, 'light.shadowNormalBias'),
      shadowRadius: readShadowRadius(record.shadowRadius, 'light.shadowRadius'),
    };
  }

  const shadowNear = readNumber(record.shadowNear, 'light.shadowNear', { fallback: 0.1, min: 0.001 });
  const shadowFar = readNumber(record.shadowFar, 'light.shadowFar', { fallback: 50, min: 0.002 });
  if (shadowFar <= shadowNear) {
    throw invalid('light.shadowFar', 'light.shadowFar must be greater than light.shadowNear.', 'Increase shadowFar or decrease shadowNear.');
  }
  return {
    ...base,
    type: 'spot',
    color: readColor(record.color, 'light.color', '#ffffff'),
    position: readVec3(record.position, 'light.position', [0, 5, 0]),
    target: readVec3(record.target, 'light.target', [0, 0, 0]),
    angle: readNumber(record.angle, 'light.angle', { fallback: 45, min: 1, max: 89 }),
    penumbra: readNumber(record.penumbra, 'light.penumbra', { fallback: 0.2, min: 0, max: 1 }),
    distance: readNumber(record.distance, 'light.distance', { fallback: 0, min: 0 }),
    decay: readNumber(record.decay, 'light.decay', { fallback: 2, min: 0 }),
    castShadow: readBoolean(record.castShadow, 'light.castShadow', false),
    shadowMapSize: readShadowMapSize(record.shadowMapSize, 'light.shadowMapSize'),
    shadowNear,
    shadowFar,
    shadowBias: readShadowBias(record.shadowBias, 'light.shadowBias'),
    shadowNormalBias: readShadowNormalBias(record.shadowNormalBias, 'light.shadowNormalBias'),
    shadowRadius: readShadowRadius(record.shadowRadius, 'light.shadowRadius'),
  };
}

