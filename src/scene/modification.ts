import type { HemisphereLight } from 'three';
import { NexusError, isNexusError } from '../core/errors.js';
import {
  assertRecord,
  invalid,
  readBoolean,
  readColor,
  readNumber,
  readString,
  readVec3,
} from '../core/readers.js';
import { resolveToneMappingOptions } from '../core/toneMapping.js';
import type { ColorInput, ToneMappingState, Vec3 } from '../core/types.js';
import { resolveEnvironmentOptions } from '../environment/validation.js';
import type { ResolvedEnvironmentOptions } from '../environment/validation.js';
import { isMaterialHandle } from '../materials/MaterialHandle.js';
import type { MaterialLibrary } from '../materials/MaterialLibrary.js';
import { materialOptionsFromResolved, validateMaterialOptions } from '../materials/validation.js';
import type { ResolvedMaterialOptions } from '../materials/validation.js';
import type { MaterialOptions, NexusMaterial } from '../materials/types.js';
import { updatePipelineOptions } from '../pipeline/validation.js';
import type { PipelineOptions, ResolvedPipelineOptions } from '../pipeline/types.js';
import type { NexusCamera, NexusObject } from './types.js';
import type { CameraHandle } from './CameraHandle.js';
import type { LightHandle } from './LightHandle.js';
import type { Scene } from './Scene.js';
import type { SceneObject } from './SceneObject.js';
import { currentEnvironmentBase, toEnvironmentOptions } from './serialization.js';
import type {
  SceneCameraUpdate,
  SceneChanges,
  SceneDuplicatedObject,
  SceneLightUpdate,
  SceneModificationReport,
  SceneObjectDuplicate,
  SceneObjectMaterialReplacement,
  SceneObjectUpdate,
} from './document.js';
import type { GeometryOptions, LightOptions, LightType, ObjectOptions } from './types.js';
import { validateLightOptions, validateObjectMaterial, validateObjectOptions } from './validation.js';

const LIGHT_UPDATE_FIELDS = [
  'color',
  'skyColor',
  'groundColor',
  'position',
  'target',
  'distance',
  'decay',
  'angle',
  'penumbra',
] as const;

const LIGHT_TYPE_FIELDS: Readonly<Record<LightType, readonly string[]>> = {
  ambient: ['intensity', 'color'],
  hemisphere: ['intensity', 'skyColor', 'groundColor'],
  directional: ['intensity', 'color', 'position', 'target'],
  point: ['intensity', 'color', 'position', 'distance', 'decay'],
  spot: ['intensity', 'color', 'position', 'target', 'distance', 'decay', 'angle', 'penumbra'],
};

function rebasePath(path: string, from: string, to: string): string {
  if (path === from) return to;
  if (path.startsWith(`${from}.`)) return `${to}${path.slice(from.length)}`;
  return path;
}

function withRebasedErrors<T>(from: string, to: string, action: () => T): T {
  try {
    return action();
  } catch (error) {
    if (isNexusError(error) && error.path !== undefined) {
      const path = rebasePath(error.path, from, to);
      if (path !== error.path) {
        throw new NexusError(error.code, error.message, {
          path,
          ...(error.hint !== undefined ? { hint: error.hint } : {}),
          ...(error.cause !== undefined ? { cause: error.cause } : {}),
        });
      }
    }
    throw error;
  }
}

function optionalArray<T>(value: unknown, path: string): readonly T[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw invalid(path, `${path} must be an array.`, 'Pass an array.');
  }
  return value as T[];
}

function readOptionalBoolean(value: unknown, path: string): boolean | undefined {
  if (value === undefined) return undefined;
  return readBoolean(value, path, false);
}

function readOptionalScale(value: unknown, path: string): Vec3 | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'number') {
    const uniform = readNumber(value, path, { min: 0.0001 });
    return [uniform, uniform, uniform];
  }
  const scale = readVec3(value, path);
  if (scale[0] <= 0 || scale[1] <= 0 || scale[2] <= 0) {
    throw invalid(path, `${path} must contain positive numbers.`, 'Use values greater than zero.');
  }
  return scale;
}

function findObject(scene: Scene, id: string): SceneObject | null {
  return scene.objects.listObjects().find((object) => object.id === id) ?? null;
}

function findLight(scene: Scene, id: string): LightHandle | null {
  return scene.lights.listHandles().find((light) => light.id === id) ?? null;
}

function findCamera(scene: Scene, id: string): CameraHandle | null {
  return scene.cameras.listHandles().find((camera) => camera.id === id) ?? null;
}

function preflightMaterial(
  input: ResolvedMaterialOptions | NexusMaterial,
  path: string,
  materials: MaterialLibrary | null,
): void {
  if (isMaterialHandle(input)) {
    if (input.disposed) {
      throw new NexusError('DISPOSED', `Material "${input.name}" is disposed.`, {
        path,
        hint: 'Create a new material with nexus.materials.create().',
      });
    }
    if (materials !== null) {
      materials.requireHandle(input, path);
    }
    return;
  }
  if (materials !== null) {
    materials.validateResolvedMaterial(input as ResolvedMaterialOptions, path);
  }
}

interface PlannedObjectUpdate {
  object: SceneObject;
  name?: string;
  position?: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
  visible?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

function planObjectUpdate(
  scene: Scene,
  entry: unknown,
  path: string,
  seen: Set<string>,
): PlannedObjectUpdate {
  const record = assertRecord(entry, path);
  const id = readString(record.id, `${path}.id`);
  if (seen.has(id)) {
    throw invalid(`${path}.id`, `Object "${id}" is updated more than once.`, 'Pass one update per object id.');
  }
  seen.add(id);
  const object = findObject(scene, id);
  if (object === null) {
    throw invalid(
      `${path}.id`,
      `Object "${id}" was not found in this scene.`,
      'Use an object id from scene.inspect() or scene.objects.list().',
    );
  }
  const name = record.name === undefined ? undefined : readString(record.name, `${path}.name`);
  const position = record.position === undefined ? undefined : readVec3(record.position, `${path}.position`);
  const rotation = record.rotation === undefined ? undefined : readVec3(record.rotation, `${path}.rotation`);
  const scale = readOptionalScale(record.scale, `${path}.scale`);
  const visible = readOptionalBoolean(record.visible, `${path}.visible`);
  const castShadow = readOptionalBoolean(record.castShadow, `${path}.castShadow`);
  const receiveShadow = readOptionalBoolean(record.receiveShadow, `${path}.receiveShadow`);
  return {
    object,
    ...(name !== undefined ? { name } : {}),
    ...(position !== undefined ? { position } : {}),
    ...(rotation !== undefined ? { rotation } : {}),
    ...(scale !== undefined ? { scale } : {}),
    ...(visible !== undefined ? { visible } : {}),
    ...(castShadow !== undefined ? { castShadow } : {}),
    ...(receiveShadow !== undefined ? { receiveShadow } : {}),
  };
}

interface PlannedLightUpdate {
  handle: LightHandle;
  intensity?: number;
  color?: ColorInput;
  skyColor?: ColorInput;
  groundColor?: ColorInput;
  position?: Vec3;
  target?: Vec3;
  distance?: number;
  decay?: number;
  angle?: number;
  penumbra?: number;
}

function planLightUpdate(entry: unknown, path: string, scene: Scene, seen: Set<string>): PlannedLightUpdate {
  const record = assertRecord(entry, path);
  const id = readString(record.id, `${path}.id`);
  if (seen.has(id)) {
    throw invalid(`${path}.id`, `Light "${id}" is updated more than once.`, 'Pass one update per light id.');
  }
  seen.add(id);
  const handle = findLight(scene, id);
  if (handle === null) {
    throw invalid(
      `${path}.id`,
      `Light "${id}" was not found in this scene.`,
      'Use a light id from scene.lights.list().',
    );
  }
  const allowed = LIGHT_TYPE_FIELDS[handle.type];
  for (const field of LIGHT_UPDATE_FIELDS) {
    if (record[field] !== undefined && !allowed.includes(field)) {
      throw invalid(
        `${path}.${field}`,
        `A ${handle.type} light has no ${field}.`,
        `Use only fields supported by ${handle.type} lights.`,
      );
    }
  }
  const plan: PlannedLightUpdate = { handle };
  if (record.intensity !== undefined) {
    plan.intensity = readNumber(record.intensity, `${path}.intensity`, { min: 0, max: 1000 });
  }
  if (record.color !== undefined) plan.color = readColor(record.color, `${path}.color`);
  if (record.skyColor !== undefined) plan.skyColor = readColor(record.skyColor, `${path}.skyColor`);
  if (record.groundColor !== undefined) {
    plan.groundColor = readColor(record.groundColor, `${path}.groundColor`);
  }
  if (record.position !== undefined) plan.position = readVec3(record.position, `${path}.position`);
  if (record.target !== undefined) plan.target = readVec3(record.target, `${path}.target`);
  if (record.distance !== undefined) {
    plan.distance = readNumber(record.distance, `${path}.distance`, { min: 0 });
  }
  if (record.decay !== undefined) {
    plan.decay = readNumber(record.decay, `${path}.decay`, { min: 0 });
  }
  if (record.angle !== undefined) {
    plan.angle = readNumber(record.angle, `${path}.angle`, { min: 1, max: 89 });
  }
  if (record.penumbra !== undefined) {
    plan.penumbra = readNumber(record.penumbra, `${path}.penumbra`, { min: 0, max: 1 });
  }
  return plan;
}

interface PlannedCameraUpdate {
  handle: CameraHandle;
  position?: Vec3;
  lookAt?: Vec3;
  fov?: number;
  near?: number;
  far?: number;
}

function planCameraUpdate(entry: unknown, path: string, scene: Scene, seen: Set<string>): PlannedCameraUpdate {
  const record = assertRecord(entry, path);
  const id = readString(record.id, `${path}.id`);
  if (seen.has(id)) {
    throw invalid(`${path}.id`, `Camera "${id}" is updated more than once.`, 'Pass one update per camera id.');
  }
  seen.add(id);
  const handle = findCamera(scene, id);
  if (handle === null) {
    throw invalid(
      `${path}.id`,
      `Camera "${id}" was not found in this scene.`,
      'Use a camera id from scene.cameras.list().',
    );
  }
  const native = handle.camera;
  const plan: PlannedCameraUpdate = { handle };
  if (record.position !== undefined) plan.position = readVec3(record.position, `${path}.position`);
  if (record.lookAt !== undefined) plan.lookAt = readVec3(record.lookAt, `${path}.lookAt`);
  if (record.fov !== undefined) plan.fov = readNumber(record.fov, `${path}.fov`, { min: 1, max: 179 });
  if (record.near !== undefined) plan.near = readNumber(record.near, `${path}.near`, { min: 0.001 });
  if (record.far !== undefined) plan.far = readNumber(record.far, `${path}.far`, { min: 0.002 });
  const finalNear = plan.near ?? native.near;
  const finalFar = plan.far ?? native.far;
  if (finalFar <= finalNear) {
    const field = plan.far !== undefined ? 'far' : 'near';
    throw invalid(
      `${path}.${field}`,
      'camera.far must be greater than camera.near.',
      'Increase far or decrease near.',
    );
  }
  return plan;
}

/** Applies validated partial changes to a live scene or throws without mutating it. */
export function applySceneChanges(scene: Scene, changes: SceneChanges): SceneModificationReport {
  const record = assertRecord(changes, 'changes');
  const library = scene.getMaterialLibrary();

  // Background.
  let backgroundPlan: ColorInput | null | undefined;
  if (record.background !== undefined) {
    backgroundPlan = record.background === null ? null : readColor(record.background, 'changes.background');
  }

  // Environment.
  let environmentPlan: ResolvedEnvironmentOptions | null | undefined;
  if (record.environment !== undefined) {
    if (record.environment === null) {
      environmentPlan = null;
    } else {
      environmentPlan = resolveEnvironmentOptions(
        record.environment,
        'changes.environment',
        currentEnvironmentBase(scene),
      );
      if (environmentPlan.texture !== null) {
        library?.assertTextureOwned(environmentPlan.texture, 'changes.environment.texture');
      }
    }
  }

  // Rendering.
  let toneMappingPlan: ToneMappingState | undefined;
  let pipelinePlan: ResolvedPipelineOptions | undefined;
  if (record.rendering !== undefined) {
    const rendering = assertRecord(record.rendering, 'changes.rendering') as Record<string, unknown>;
    const context = scene.getRuntimeContext();
    const wantsToneMapping = rendering.toneMapping !== undefined;
    const wantsPipeline = rendering.pipeline !== undefined;
    if ((wantsToneMapping || wantsPipeline) && context === null) {
      throw invalid(
        'changes.rendering',
        'changes.rendering needs a scene created by an engine.',
        'Create the scene with nx.scenes.create().',
      );
    }
    if (context !== null) {
      if (wantsToneMapping) {
        toneMappingPlan = resolveToneMappingOptions(
          rendering.toneMapping,
          'changes.rendering.toneMapping',
          context.getToneMapping(),
        );
      }
      if (wantsPipeline) {
        pipelinePlan = updatePipelineOptions(
          context.getPipeline(),
          rendering.pipeline,
          'changes.rendering.pipeline',
        );
      }
    }
  }

  // Cameras.
  let cameraUpdates: PlannedCameraUpdate[] = [];
  let activeCameraPlan: CameraHandle | undefined;
  if (record.cameras !== undefined) {
    const cameras = assertRecord(record.cameras, 'changes.cameras') as Record<string, unknown>;
    const seen = new Set<string>();
    const rawUpdates = optionalArray<SceneCameraUpdate>(cameras.update, 'changes.cameras.update');
    cameraUpdates = rawUpdates.map((entry, index) =>
      withRebasedErrors('camera', `changes.cameras.update[${index}]`, () =>
        planCameraUpdate(entry, `changes.cameras.update[${index}]`, scene, seen),
      ),
    );
    if (cameras.setActive !== undefined) {
      const id = readString(cameras.setActive, 'changes.cameras.setActive');
      const handle = findCamera(scene, id);
      if (handle === null) {
        throw invalid(
          'changes.cameras.setActive',
          `Camera "${id}" was not found in this scene.`,
          'Use a camera id from scene.cameras.list().',
        );
      }
      activeCameraPlan = handle;
    }
  }

  // Lights.
  const lightAdds: LightOptions[] = [];
  let lightUpdates: PlannedLightUpdate[] = [];
  let lightRemoves: LightHandle[] = [];
  if (record.lights !== undefined) {
    const lights = assertRecord(record.lights, 'changes.lights') as Record<string, unknown>;
    const rawAdds = optionalArray<LightOptions>(lights.add, 'changes.lights.add');
    rawAdds.forEach((entry, index) => {
      const path = `changes.lights.add[${index}]`;
      withRebasedErrors('light', path, () => validateLightOptions(entry));
      lightAdds.push(entry);
    });
    const seenUpdate = new Set<string>();
    const rawUpdates = optionalArray<SceneLightUpdate>(lights.update, 'changes.lights.update');
    lightUpdates = rawUpdates.map((entry, index) =>
      withRebasedErrors('light', `changes.lights.update[${index}]`, () =>
        planLightUpdate(entry, `changes.lights.update[${index}]`, scene, seenUpdate),
      ),
    );
    const seenRemove = new Set<string>();
    const rawRemoves = optionalArray<string>(lights.remove, 'changes.lights.remove');
    lightRemoves = rawRemoves.map((entry, index) => {
      const path = `changes.lights.remove[${index}]`;
      const id = readString(entry, path);
      if (seenRemove.has(id)) {
        throw invalid(path, `Light "${id}" is removed more than once.`, 'Pass one remove entry per light id.');
      }
      seenRemove.add(id);
      const handle = findLight(scene, id);
      if (handle === null) {
        throw invalid(
          path,
          `Light "${id}" was not found in this scene.`,
          'Use a light id from scene.lights.list().',
        );
      }
      return handle;
    });
  }

  // Objects.
  const objectAdds: ObjectOptions[] = [];
  let objectUpdates: PlannedObjectUpdate[] = [];
  const materialReplacements: { object: SceneObject; material: MaterialOptions | NexusMaterial }[] = [];
  const duplicates: {
    source: SceneObject;
    material: MaterialOptions | NexusMaterial;
    name?: string;
    position?: Vec3;
    rotation?: Vec3;
    scale?: Vec3;
  }[] = [];
  let objectRemoves: SceneObject[] = [];
  if (record.objects !== undefined) {
    const objects = assertRecord(record.objects, 'changes.objects') as Record<string, unknown>;
    const rawAdds = optionalArray<ObjectOptions>(objects.add, 'changes.objects.add');
    rawAdds.forEach((entry, index) => {
      const path = `changes.objects.add[${index}]`;
      const resolved = withRebasedErrors('object', path, () => validateObjectOptions(entry));
      preflightMaterial(resolved.material, `${path}.material`, library);
      objectAdds.push(entry);
    });
    const seenUpdate = new Set<string>();
    const rawUpdates = optionalArray<SceneObjectUpdate>(objects.update, 'changes.objects.update');
    objectUpdates = rawUpdates.map((entry, index) =>
      withRebasedErrors('object', `changes.objects.update[${index}]`, () =>
        planObjectUpdate(scene, entry, `changes.objects.update[${index}]`, seenUpdate),
      ),
    );
    const rawReplacements = optionalArray<SceneObjectMaterialReplacement>(
      objects.replaceMaterial,
      'changes.objects.replaceMaterial',
    );
    rawReplacements.forEach((entry, index) => {
      const path = `changes.objects.replaceMaterial[${index}]`;
      const raw = assertRecord(entry, path);
      const id = readString(raw.id, `${path}.id`);
      const object = findObject(scene, id);
      if (object === null) {
        throw invalid(
          `${path}.id`,
          `Object "${id}" was not found in this scene.`,
          'Use an object id from scene.inspect() or scene.objects.list().',
        );
      }
      if (raw.material === undefined) {
        throw invalid(
          `${path}.material`,
          `${path}.material is required.`,
          'Pass material options or a material handle.',
        );
      }
      const validated = validateObjectMaterial(raw.material as MaterialOptions | NexusMaterial, `${path}.material`);
      preflightMaterial(validated, `${path}.material`, library);
      materialReplacements.push({
        object,
        material: raw.material as MaterialOptions | NexusMaterial,
      });
    });
    const rawDuplicates = optionalArray<SceneObjectDuplicate>(objects.duplicate, 'changes.objects.duplicate');
    rawDuplicates.forEach((entry, index) => {
      const path = `changes.objects.duplicate[${index}]`;
      const raw = assertRecord(entry, path);
      const id = readString(raw.id, `${path}.id`);
      const source = findObject(scene, id);
      if (source === null) {
        throw invalid(
          `${path}.id`,
          `Object "${id}" was not found in this scene.`,
          'Use an object id from scene.inspect() or scene.objects.list().',
        );
      }
      const name = raw.name === undefined ? undefined : readString(raw.name, `${path}.name`);
      const position = raw.position === undefined ? undefined : readVec3(raw.position, `${path}.position`);
      const rotation = raw.rotation === undefined ? undefined : readVec3(raw.rotation, `${path}.rotation`);
      const scale = readOptionalScale(raw.scale, `${path}.scale`);
      const binding = source.getMaterialBinding();
      let material: MaterialOptions | NexusMaterial;
      if (binding.handle !== null) {
        preflightMaterial(binding.handle, `${path}.id`, library);
        material = binding.handle;
      } else if (binding.options !== null) {
        preflightMaterial(binding.options, `${path}.id`, library);
        material = materialOptionsFromResolved(binding.options);
        validateMaterialOptions(material, `${path}.id`);
      } else {
        throw invalid(
          `${path}.id`,
          `Object "${id}" has no material that can be duplicated.`,
          'Assign a material with setMaterial() before duplicating the object.',
        );
      }
      duplicates.push({
        source,
        material,
        ...(name !== undefined ? { name } : {}),
        ...(position !== undefined ? { position } : {}),
        ...(rotation !== undefined ? { rotation } : {}),
        ...(scale !== undefined ? { scale } : {}),
      });
    });
    const seenRemove = new Set<string>();
    const rawRemoves = optionalArray<string>(objects.remove, 'changes.objects.remove');
    objectRemoves = rawRemoves.map((entry, index) => {
      const path = `changes.objects.remove[${index}]`;
      const id = readString(entry, path);
      if (seenRemove.has(id)) {
        throw invalid(path, `Object "${id}" is removed more than once.`, 'Pass one remove entry per object id.');
      }
      seenRemove.add(id);
      const object = findObject(scene, id);
      if (object === null) {
        throw invalid(
          path,
          `Object "${id}" was not found in this scene.`,
          'Use an object id from scene.inspect() or scene.objects.list().',
        );
      }
      if (scene.lods.usesObject(object)) {
        throw invalid(
          path,
          `Object "${id}" is used by a LOD group.`,
          'Dispose the LOD group before removing the object.',
        );
      }
      return object;
    });
  }

  // All changes are validated; apply them now.
  if (backgroundPlan !== undefined) scene.setBackground(backgroundPlan);
  if (environmentPlan !== undefined) {
    scene.setEnvironment(environmentPlan === null ? null : toEnvironmentOptions(environmentPlan));
  }
  if (toneMappingPlan !== undefined || pipelinePlan !== undefined) {
    const context = scene.getRuntimeContext();
    if (context !== null) {
      if (toneMappingPlan !== undefined) {
        context.configureToneMapping({
          mode: toneMappingPlan.mode,
          exposure: toneMappingPlan.exposure,
        });
      }
      if (pipelinePlan !== undefined) context.configurePipeline(pipelinePlan as PipelineOptions);
    }
  }
  const updatedCameras: string[] = [];
  for (const update of cameraUpdates) {
    const native = update.handle.camera;
    let projectionChanged = false;
    if (update.position !== undefined) native.position.set(update.position[0], update.position[1], update.position[2]);
    if (update.lookAt !== undefined) native.lookAt(update.lookAt[0], update.lookAt[1], update.lookAt[2]);
    if (update.fov !== undefined) {
      native.fov = update.fov;
      projectionChanged = true;
    }
    if (update.near !== undefined) {
      native.near = update.near;
      projectionChanged = true;
    }
    if (update.far !== undefined) {
      native.far = update.far;
      projectionChanged = true;
    }
    if (projectionChanged) native.updateProjectionMatrix();
    updatedCameras.push(update.handle.id);
  }
  if (activeCameraPlan !== undefined) scene.cameras.setActive(activeCameraPlan as NexusCamera);

  const addedLights: string[] = [];
  for (const options of lightAdds) {
    addedLights.push(scene.lights.add(options).id);
  }
  const updatedLights: string[] = [];
  for (const update of lightUpdates) {
    const handle = update.handle;
    if (update.intensity !== undefined) handle.setIntensity(update.intensity);
    if (update.color !== undefined && handle.type !== 'hemisphere') handle.setColor(update.color);
    if (update.skyColor !== undefined && handle.type === 'hemisphere') handle.setColor(update.skyColor);
    if (update.groundColor !== undefined && handle.type === 'hemisphere') {
      (handle.light as HemisphereLight).groundColor.set(update.groundColor);
    }
    if (update.position !== undefined) {
      handle.setPosition(update.position[0], update.position[1], update.position[2]);
    }
    if (update.target !== undefined) {
      handle.setTarget(update.target[0], update.target[1], update.target[2]);
    }
    if (update.distance !== undefined) handle.setDistance(update.distance);
    if (update.decay !== undefined) handle.setDecay(update.decay);
    if (update.angle !== undefined) handle.setAngle(update.angle);
    if (update.penumbra !== undefined) handle.setPenumbra(update.penumbra);
    updatedLights.push(handle.id);
  }
  const removedLights: string[] = [];
  for (const handle of lightRemoves) {
    removedLights.push(handle.id);
    handle.dispose();
  }

  const addedObjects: string[] = [];
  for (const options of objectAdds) {
    addedObjects.push(scene.objects.add(options).id);
  }
  const updatedObjects: string[] = [];
  for (const update of objectUpdates) {
    const object = update.object;
    if (update.name !== undefined) object.setName(update.name);
    if (update.position !== undefined) object.setPosition(update.position[0], update.position[1], update.position[2]);
    if (update.rotation !== undefined) object.setRotation(update.rotation[0], update.rotation[1], update.rotation[2]);
    if (update.scale !== undefined) object.setScale(update.scale[0], update.scale[1], update.scale[2]);
    if (update.visible !== undefined) object.setVisible(update.visible);
    if (update.castShadow !== undefined) object.mesh.castShadow = update.castShadow;
    if (update.receiveShadow !== undefined) object.mesh.receiveShadow = update.receiveShadow;
    updatedObjects.push(object.id);
  }
  const replacedMaterials: string[] = [];
  for (const replacement of materialReplacements) {
    replacement.object.setMaterial(replacement.material);
    replacedMaterials.push(replacement.object.id);
  }
  const duplicated: SceneDuplicatedObject[] = [];
  for (const duplicate of duplicates) {
    const source = duplicate.source;
    const options: ObjectOptions = {
      name: duplicate.name ?? `${source.name} copy`,
      geometry: { ...source.geometryOptions } as GeometryOptions,
      material: duplicate.material,
      position: duplicate.position ?? [source.mesh.position.x, source.mesh.position.y, source.mesh.position.z],
      rotation:
        duplicate.rotation ?? [
          (source.mesh.rotation.x * 180) / Math.PI,
          (source.mesh.rotation.y * 180) / Math.PI,
          (source.mesh.rotation.z * 180) / Math.PI,
        ],
      scale: duplicate.scale ?? [source.mesh.scale.x, source.mesh.scale.y, source.mesh.scale.z],
      castShadow: source.mesh.castShadow,
      receiveShadow: source.mesh.receiveShadow,
      visible: source.mesh.visible,
    };
    const copy = scene.objects.add(options) as NexusObject;
    duplicated.push({ sourceId: source.id, objectId: copy.id, name: copy.name });
  }
  const removedObjects: string[] = [];
  for (const object of objectRemoves) {
    removedObjects.push(object.id);
    scene.objects.remove(object);
  }

  return {
    sceneId: scene.id,
    backgroundChanged: backgroundPlan !== undefined,
    environmentChanged: environmentPlan !== undefined,
    renderingChanged: toneMappingPlan !== undefined || pipelinePlan !== undefined,
    objects: {
      added: addedObjects,
      updated: updatedObjects,
      replacedMaterial: replacedMaterials,
      duplicated,
      removed: removedObjects,
    },
    lights: {
      added: addedLights,
      updated: updatedLights,
      removed: removedLights,
    },
    cameras: {
      updated: updatedCameras,
      activeCameraId: scene.cameras.active?.id ?? null,
    },
  };
}
