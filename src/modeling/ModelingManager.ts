import { Group, MathUtils, Mesh, type Object3D } from 'three';
import { NexusError, toNexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import {
  assertRecord,
  invalid,
  readBoolean,
  readNumber,
  readOptionalString,
  readVec3,
} from '../core/readers.js';
import type { Vec3 } from '../core/types.js';
import type { MaterialHandle } from '../materials/MaterialHandle.js';
import { isMaterialHandle } from '../materials/MaterialHandle.js';
import type { MaterialLibrary } from '../materials/MaterialLibrary.js';
import type { LayeredMaterialOptions } from '../materials/layered.js';
import type { MaterialOptions, NexusMaterial } from '../materials/types.js';
import { validateMaterialOptions } from '../materials/validation.js';
import type { Scene } from '../scene/Scene.js';
import type { NexusScene } from '../scene/types.js';
import { createModelBuilder, MATERIAL_KEYS, readQuality } from './ModelBuilder.js';
import type { BuiltModelOutput, ModelBuilderHost } from './ModelBuilder.js';
import { PRESET_BUILDERS, PRESET_INFO } from './presets.js';
import type {
  ModelBuilderOptions,
  ModelInstanceOptions,
  ModelMaterialKey,
  ModelMaterialPalette,
  ModelPreset,
  ModelPresetInfo,
  ModelPresetOptions,
  ModelingApi,
  NexusModel,
  NexusModelBuilder,
  NexusModelInstance,
  QualityProfile,
} from './types.js';

const PRESET_NAMES = Object.keys(PRESET_INFO) as ModelPreset[];

/** @internal Dependencies for the modeling manager. */
export interface ModelingManagerOptions {
  readonly isEngineDisposed: () => boolean;
  readonly resolveScene: (scene: NexusScene) => Scene;
  readonly materials: MaterialLibrary;
}

class ModelInstanceHandle implements NexusModelInstance {
  readonly id: string;
  readonly name: string;
  readonly modelId: string;
  readonly sceneId: string;
  readonly object: Group;
  readonly attachmentKind = 'runtime' as const;
  private disposedFlag = false;
  private readonly scene: Scene;
  private readonly template: ModelHandle;

  constructor(input: {
    id: string;
    name: string;
    modelId: string;
    scene: Scene;
    root: Group;
    template: ModelHandle;
    options: ModelInstanceOptions;
  }) {
    this.id = input.id;
    this.name = input.name;
    this.modelId = input.modelId;
    this.scene = input.scene;
    this.sceneId = input.scene.id;
    this.object = input.root;
    this.object.name = input.name;
    this.template = input.template;
    const placement = readInstancePlacement(input.options);
    this.object.position.set(placement.position[0], placement.position[1], placement.position[2]);
    this.object.rotation.set(
      MathUtils.degToRad(placement.rotation[0]),
      MathUtils.degToRad(placement.rotation[1]),
      MathUtils.degToRad(placement.rotation[2]),
    );
    this.object.scale.set(placement.scale[0], placement.scale[1], placement.scale[2]);
    this.object.visible = placement.visible;
    this.object.traverse((child: Object3D) => {
      if ((child as Mesh).isMesh === true) {
        child.castShadow = placement.castShadow;
        child.receiveShadow = placement.receiveShadow;
      }
    });
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  setPosition(x: number, y: number, z: number): this {
    this.assertAlive();
    this.object.position.set(
      readNumber(x, 'instance.position.x'),
      readNumber(y, 'instance.position.y'),
      readNumber(z, 'instance.position.z'),
    );
    return this;
  }

  setRotation(x: number, y: number, z: number): this {
    this.assertAlive();
    const rx = readNumber(x, 'instance.rotation.x');
    const ry = readNumber(y, 'instance.rotation.y');
    const rz = readNumber(z, 'instance.rotation.z');
    this.object.rotation.set(
      MathUtils.degToRad(rx),
      MathUtils.degToRad(ry),
      MathUtils.degToRad(rz),
    );
    return this;
  }

  setScale(x: number, y: number, z: number): this {
    this.assertAlive();
    const sx = readNumber(x, 'instance.scale.x', { min: 0.0001 });
    const sy = readNumber(y, 'instance.scale.y', { min: 0.0001 });
    const sz = readNumber(z, 'instance.scale.z', { min: 0.0001 });
    this.object.scale.set(sx, sy, sz);
    return this;
  }

  setVisible(visible: boolean): this {
    this.assertAlive();
    this.object.visible = visible === true;
    return this;
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    const errors: unknown[] = [];
    try {
      this.scene.detachRuntimeResource(this);
    } catch (error) {
      errors.push(error);
    }
    this.object.removeFromParent();
    this.object.clear();
    this.template.forgetInstance(this);
    if (this.template.releasesWithInstances() && !this.template.disposed) {
      try {
        this.template.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length > 0) {
      throw toNexusError(errors[0], 'RESOURCE_DISPOSE_FAILED', `Model instance "${this.name}" could not be detached cleanly.`, {
        hint: 'Check the scene state.',
      });
    }
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This model instance is disposed.', {
        hint: 'Instantiate the model again with model.instantiate().',
      });
    }
    if (this.scene.disposed) {
      throw new NexusError('SCENE_DISPOSED', 'The scene of this model instance is disposed.', {
        hint: 'Instantiate the model in a live scene.',
      });
    }
  }
}

interface InstancePlacement {
  readonly position: Vec3;
  readonly rotation: Vec3;
  readonly scale: Vec3;
  readonly visible: boolean;
  readonly castShadow: boolean;
  readonly receiveShadow: boolean;
}

function readInstancePlacement(value: unknown): InstancePlacement {
  const record = value === undefined ? {} : assertRecord(value, 'model.instance');
  const position = readVec3(record.position, 'model.instance.position', [0, 0, 0]);
  const rotation = readVec3(record.rotation, 'model.instance.rotation', [0, 0, 0]);
  let scale: Vec3 = [1, 1, 1];
  if (record.scale !== undefined) {
    if (typeof record.scale === 'number') {
      const uniform = readNumber(record.scale, 'model.instance.scale', { min: 0.0001 });
      scale = [uniform, uniform, uniform];
    } else if (Array.isArray(record.scale) && record.scale.length === 3) {
      scale = [
        readNumber(record.scale[0], 'model.instance.scale.x', { min: 0.0001 }),
        readNumber(record.scale[1], 'model.instance.scale.y', { min: 0.0001 }),
        readNumber(record.scale[2], 'model.instance.scale.z', { min: 0.0001 }),
      ];
    } else {
      throw invalid('model.instance.scale', 'model.instance.scale must be a positive number or [x, y, z].', 'Pass a positive scale.');
    }
  }
  return {
    position,
    rotation,
    scale,
    visible: readBoolean(record.visible, 'model.instance.visible', true),
    castShadow: readBoolean(record.castShadow, 'model.instance.castShadow', true),
    receiveShadow: readBoolean(record.receiveShadow, 'model.instance.receiveShadow', true),
  };
}

class ModelHandle implements NexusModel {
  readonly id: string;
  readonly name: string;
  readonly preset: ModelPreset | null;
  readonly quality: QualityProfile;
  readonly stats: BuiltModelOutput['stats'];
  readonly bounds: BuiltModelOutput['stats']['bounds'];
  private readonly root: Group;
  private readonly geometries: readonly Mesh['geometry'][];
  private readonly instances = new Set<ModelInstanceHandle>();
  private readonly manager: ModelingManager;
  private ownsTemplateOnDispose = false;
  private disposedFlag = false;

  constructor(manager: ModelingManager, output: BuiltModelOutput) {
    this.manager = manager;
    this.id = createId('model');
    this.name = output.name;
    this.preset = output.preset;
    this.quality = output.quality;
    this.stats = output.stats;
    this.bounds = output.stats.bounds;
    this.root = new Group();
    this.root.name = output.name;
    const geometries: Mesh['geometry'][] = [];
    for (const item of output.meshes) {
      const mesh = new Mesh(item.geometry, item.handle.nativeMaterial);
      mesh.name = item.name;
      mesh.castShadow = item.castShadow;
      mesh.receiveShadow = item.receiveShadow;
      this.root.add(mesh);
      geometries.push(item.geometry);
    }
    this.geometries = geometries;
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  instantiate(options: ModelInstanceOptions): NexusModelInstance {
    this.assertAlive();
    const record = assertRecord(options, 'model.instance');
    const scene = this.manager.resolveSceneRecord(record.scene, 'model.instance.scene');
    const placement = readInstancePlacement(record);
    const name = readOptionalString(record.name, 'model.instance.name') ?? this.name;
    const root = this.root.clone(true);
    const instance = new ModelInstanceHandle({
      id: createId('model-instance'),
      name,
      modelId: this.id,
      scene,
      root,
      template: this,
      options: { ...options, ...placement },
    });
    this.instances.add(instance);
    try {
      scene.attachRuntimeResource(instance);
    } catch (error) {
      this.instances.delete(instance);
      instance.dispose();
      throw error;
    }
    return instance;
  }

  /** @internal Removes a disposed instance from this template. */
  forgetInstance(instance: ModelInstanceHandle): void {
    this.instances.delete(instance);
  }

  /** @internal Makes instances release this template when the last one is disposed. */
  setTemplateOwnershipByInstances(): void {
    this.ownsTemplateOnDispose = true;
  }

  /** @internal Reports whether instances release this template on disposal. */
  releasesWithInstances(): boolean {
    return this.ownsTemplateOnDispose;
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    const errors: unknown[] = [];
    for (const instance of [...this.instances]) {
      try {
        instance.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    this.instances.clear();
    for (const geometry of this.geometries) {
      try {
        geometry.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    this.root.clear();
    this.manager.forgetModel(this);
    if (errors.length > 0) {
      throw toNexusError(errors[0], 'RESOURCE_DISPOSE_FAILED', `Model "${this.name}" could not be disposed cleanly.`, {
        hint: 'Check the scene and model state.',
      });
    }
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', `Model "${this.name}" is disposed.`, {
        hint: 'Build or instantiate a live model.',
      });
    }
  }
}

/** Owns procedural model templates, palette materials, and engine instances. */
export class ModelingManager implements ModelingApi {
  private readonly isEngineDisposed: () => boolean;
  private readonly resolveScene: (scene: NexusScene) => Scene;
  private readonly materials: MaterialLibrary;
  private readonly models = new Set<ModelHandle>();
  private readonly palette = new Map<ModelMaterialKey, MaterialHandle>();
  private disposedFlag = false;

  constructor(options: ModelingManagerOptions) {
    this.isEngineDisposed = options.isEngineDisposed;
    this.resolveScene = options.resolveScene;
    this.materials = options.materials;
  }

  create(options: ModelBuilderOptions = {}): NexusModelBuilder {
    this.assertAlive();
    const record = options === undefined ? {} : assertRecord(options, 'model');
    const name = readOptionalString(record.name, 'model.name');
    const quality = readQuality(record.quality, 'model.quality');
    const merge = readBoolean(record.merge, 'model.merge', true);
    const palette = record.palette === undefined ? undefined : this.readPalette(record.palette, 'model.palette');
    const host: ModelBuilderHost = {
      resolveMaterial: (reference, path) => this.resolveReference(reference, path, palette),
      createTemplate: (output) => this.createTemplate(output),
    };
    const { builder } = createModelBuilder(host, {
      ...(name !== undefined ? { name } : {}),
      quality,
      merge,
      preset: null,
    });
    return builder;
  }

  build(preset: ModelPreset, options: ModelPresetOptions = {}): NexusModel {
    this.assertAlive();
    if (typeof preset !== 'string' || !PRESET_NAMES.includes(preset as ModelPreset)) {
      throw invalid(
        'model.preset',
        `model.preset must be one of: ${PRESET_NAMES.join(', ')}.`,
        'Use a preset from nx.modeling.presets().',
      );
    }
    const record = options === undefined ? {} : assertRecord(options, 'model.options');
    const name = readOptionalString(record.name, 'model.options.name');
    const quality = readQuality(record.quality, 'model.options.quality');
    const palette = record.palette === undefined ? undefined : this.readPalette(record.palette, 'model.options.palette');
    const info = PRESET_INFO[preset as ModelPreset];
    const fallback = info.defaultSize;
    const width = readNumber(record.width, 'model.options.width', {
      fallback: fallback[0],
      min: 0.05,
      max: 50,
    });
    const height = readNumber(record.height, 'model.options.height', {
      fallback: fallback[1],
      min: 0.05,
      max: 50,
    });
    const depth = readNumber(record.depth, 'model.options.depth', {
      fallback: fallback[2],
      min: 0.05,
      max: 50,
    });
    let variant: string | undefined;
    if (record.variant !== undefined) {
      variant = readOptionalString(record.variant, 'model.options.variant');
      if (variant === undefined || (info.variants.length > 0 && !info.variants.includes(variant))) {
        throw invalid(
          'model.options.variant',
          `model.options.variant for "${preset}" must be one of: ${info.variants.join(', ')}.`,
          `Use one of: ${info.variants.join(', ')}.`,
        );
      }
    }
    const seed = readNumber(record.seed, 'model.options.seed', {
      fallback: 1,
      min: 0,
      max: 2147483647,
      integer: true,
    });
    const detail = readNumber(record.detail, 'model.options.detail', {
      fallback: 1,
      min: 0.25,
      max: 2,
    });
    const host: ModelBuilderHost = {
      resolveMaterial: (reference, path) => this.resolveReference(reference, path, palette),
      createTemplate: (output) => this.createTemplate(output),
    };
    const builderName = name ?? (variant === undefined ? `${preset}` : `${preset}-${variant}`);
    const { builder } = createModelBuilder(host, {
      name: builderName,
      quality,
      merge: true,
      preset,
    });
    const buildPreset = PRESET_BUILDERS[preset as ModelPreset];
    buildPreset(builder, {
      width,
      height,
      depth,
      quality,
      detail,
      seed,
      ...(variant !== undefined ? { variant } : {}),
    });
    return builder.build();
  }

  presets(): readonly ModelPresetInfo[] {
    return PRESET_NAMES.map((preset) => PRESET_INFO[preset]);
  }

  list(): readonly NexusModel[] {
    return [...this.models];
  }

  /** @internal Validates and resolves a scene handle for model placement. */
  resolveSceneRecord(value: unknown, path: string): Scene {
    if (value === null || typeof value !== 'object') {
      throw invalid(
        path,
        `${path} must be a scene handle from nx.scenes.create().`,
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

  /** @internal Removes a disposed template from the live list. */
  forgetModel(model: ModelHandle): void {
    this.models.delete(model);
  }

  /** @internal Transfers a template's lifetime to its instances for library builds. */
  releaseModelWithInstances(model: NexusModel): void {
    if (model instanceof ModelHandle) model.setTemplateOwnershipByInstances();
  }

  /** @internal Disposes all models and reports failures. */
  disposeAll(): NexusError[] {
    if (this.disposedFlag) return [];
    this.disposedFlag = true;
    const errors: NexusError[] = [];
    for (const model of [...this.models]) {
      try {
        model.dispose();
      } catch (error) {
        errors.push(
          toNexusError(error, 'RESOURCE_DISPOSE_FAILED', 'A model could not be disposed.', {
            hint: 'Check the model and scene state for errors.',
          }),
        );
      }
    }
    this.models.clear();
    this.palette.clear();
    return errors;
  }

  private createTemplate(output: BuiltModelOutput): ModelHandle {
    const model = new ModelHandle(this, output);
    this.models.add(model);
    return model;
  }

  private readPalette(value: unknown, path: string): ModelMaterialPalette {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      throw invalid(path, `${path} must be an object keyed by material slot.`, 'Pass palette slot overrides.');
    }
    const record = value as Record<string, unknown>;
    const palette: Record<string, MaterialOptions | NexusMaterial> = {};
    for (const [key, entry] of Object.entries(record)) {
      if (!MATERIAL_KEYS.includes(key as ModelMaterialKey)) {
        throw invalid(
          `${path}.${key}`,
          `${path}.${key} is not a material slot.`,
          `Use one of: ${MATERIAL_KEYS.join(', ')}.`,
        );
      }
      if (typeof entry === 'string' || entry === null || typeof entry !== 'object') {
        throw invalid(
          `${path}.${key}`,
          `${path}.${key} must be a material handle or material options.`,
          'Use nx.materials.create()/createLayered() or MaterialOptions.',
        );
      }
      palette[key] = entry as MaterialOptions | NexusMaterial;
    }
    return palette as ModelMaterialPalette;
  }

  private resolveReference(
    reference: unknown,
    path: string,
    overrides: ModelMaterialPalette | undefined,
  ): MaterialHandle {
    if (typeof reference === 'string') {
      if (!MATERIAL_KEYS.includes(reference as ModelMaterialKey)) {
        throw invalid(
          path,
          `${path} must be one of: ${MATERIAL_KEYS.join(', ')}.`,
          `Use one of: ${MATERIAL_KEYS.join(', ')}.`,
        );
      }
      const key = reference as ModelMaterialKey;
      const override = overrides?.[key];
      if (override !== undefined) {
        if (typeof override === 'string' || override === null || typeof override !== 'object') {
          throw invalid(
            `${path}.palette.${key}`,
            `Palette slot "${key}" must be a material handle or material options.`,
            'Use nx.materials.create()/createLayered() or MaterialOptions.',
          );
        }
        return this.resolveMaterialInput(override, `${path}.palette.${key}`);
      }
      return this.defaultMaterial(key);
    }
    return this.resolveMaterialInput(reference, path);
  }

  private resolveMaterialInput(reference: unknown, path: string): MaterialHandle {
    if (isMaterialHandle(reference)) {
      return this.materials.requireHandle(reference, path);
    }
    if (reference === null || typeof reference !== 'object' || Array.isArray(reference)) {
      throw invalid(
        path,
        `${path} must be a material slot name, material handle, or material options.`,
        'Use a palette key, nx.materials.create() result, or MaterialOptions.',
      );
    }
    const resolved = validateMaterialOptions(reference as MaterialOptions, path);
    return this.materials.createFromResolved(resolved, path);
  }

  private defaultMaterial(key: ModelMaterialKey): MaterialHandle {
    const existing = this.palette.get(key);
    if (existing !== undefined && !existing.disposed) return existing;
    let handle: MaterialHandle;
    const layered = (options: LayeredMaterialOptions): MaterialHandle =>
      this.materials.requireHandle(this.materials.createLayered(options), `model.palette.${key}`);
    switch (key) {
      case 'wood':
        handle = layered({
          surface: 'wood',
          name: 'Nexus oak',
          seed: 11,
          repeat: [2, 2],
          detail: 1.1,
          layers: [{ type: 'wear', opacity: 0.32, threshold: 0.68 }],
          base: { name: 'Nexus oak' },
        });
        break;
      case 'metal':
        handle = layered({
          surface: 'metal',
          name: 'Nexus brushed steel',
          seed: 23,
          repeat: [2, 2],
          layers: [{ type: 'scratches', opacity: 0.38, threshold: 0.62 }],
          base: { name: 'Nexus brushed steel', metalness: 0.96 },
        });
        break;
      case 'leather':
        handle = layered({
          surface: 'fabric',
          variant: 'leather',
          name: 'Nexus leather',
          seed: 73,
          repeat: [2, 2],
          layers: [{ type: 'wear', opacity: 0.22, threshold: 0.64 }],
          base: { name: 'Nexus leather' },
        });
        break;
      case 'dark':
        handle = layered({
          surface: 'metal',
          name: 'Nexus gunmetal',
          seed: 37,
          repeat: [2, 2],
          layers: [{ type: 'dirt', opacity: 0.34, threshold: 0.56 }],
          base: { name: 'Nexus gunmetal', color: '#4d535c', metalness: 0.86 },
        });
        break;
      case 'accent':
        handle = layered({
          surface: 'metal',
          name: 'Nexus brass',
          seed: 41,
          repeat: [2, 2],
          base: { name: 'Nexus brass', color: '#d0a25a', metalness: 1 },
        });
        break;
      case 'emissive':
        handle = this.materials.createFromResolved(
          validateMaterialOptions(
            {
              name: 'Nexus indicator',
              type: 'standard',
              color: '#0c2228',
              emissive: '#44d9ff',
              emissiveIntensity: 2.2,
              roughness: 0.25,
              metalness: 0,
            },
            'model.palette.emissive',
          ),
          'model.palette.emissive',
        );
        break;
      case 'glass':
        handle = this.materials.createFromResolved(
          validateMaterialOptions({ preset: 'glass', name: 'Nexus glass' }, 'model.palette.glass'),
          'model.palette.glass',
        );
        break;
      case 'fabric':
        handle = layered({
          surface: 'fabric',
          name: 'Nexus canvas',
          seed: 53,
          repeat: [3, 3],
          layers: [{ type: 'wear', opacity: 0.24, threshold: 0.62 }],
          base: { name: 'Nexus canvas', color: '#c6c0b6' },
        });
        break;
      case 'stone':
        handle = layered({
          surface: 'stone',
          name: 'Nexus stone',
          seed: 59,
          repeat: [2, 2],
          layers: [{ type: 'dirt', opacity: 0.28, threshold: 0.58 }],
          base: { name: 'Nexus stone' },
        });
        break;
      case 'plastic':
        handle = layered({
          surface: 'plastic',
          name: 'Nexus polymer',
          seed: 61,
          repeat: [2, 2],
          base: { name: 'Nexus polymer', color: '#aab1b8' },
        });
        break;
      case 'rust':
        handle = layered({
          surface: 'rust',
          name: 'Nexus rust',
          seed: 67,
          repeat: [2, 2],
          base: { name: 'Nexus rust' },
        });
        break;
      case 'organic':
        handle = layered({
          surface: 'organic',
          name: 'Nexus hide',
          seed: 71,
          repeat: [2, 2],
          layers: [{ type: 'dirt', opacity: 0.22, threshold: 0.6 }],
          base: { name: 'Nexus hide' },
        });
        break;
    }
    this.palette.set(key, handle);
    return handle;
  }

  private assertAlive(): void {
    if (this.isEngineDisposed() || this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
  }
}

export { PRESET_INFO, ModelHandle };
