import { Color, MathUtils, Scene as ThreeScene } from 'three';
import type { Object3D, Texture } from 'three';
import { toColor } from '../core/color.js';
import { NexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import { ResourceRegistry } from '../core/resources.js';
import type { ColorInput } from '../core/types.js';
import { readColor } from '../core/validation.js';
import { createEnvironmentTexture } from '../environment/presets.js';
import type { EnvironmentOptions, EnvironmentState, EnvironmentPreset } from '../environment/types.js';
import { resolveEnvironmentOptions } from '../environment/validation.js';
import type { ResolvedEnvironmentOptions } from '../environment/validation.js';
import type { MaterialLibrary } from '../materials/MaterialLibrary.js';
import { ParticleManager } from '../particles/ParticleManager.js';
import type { TextureHandle } from '../textures/TextureHandle.js';
import { CameraManager } from './CameraManager.js';
import { LightManager } from './LightManager.js';
import { LodManager } from './LodManager.js';
import { ObjectManager } from './ObjectManager.js';
import type { SceneRuntimeContext } from './context.js';
import type {
  SceneChanges,
  SceneDocument,
  SceneInspection,
  SceneModificationReport,
  SceneValidationReport,
} from './document.js';
import { applySceneChanges } from './modification.js';
import { inspectScene, serializeScene, validateScene } from './serialization.js';
import type { NexusScene } from './types.js';
import type { ResolvedSceneOptions } from './validation.js';

/** @internal A disposable object that can be attached to a scene, such as an asset instance. */
export interface SceneAttachment {
  readonly name: string;
  readonly object: Object3D;
  /** @internal Attachment kind used by scene serialization and inspection. */
  readonly attachmentKind?: 'asset' | 'world' | 'runtime';
  dispose(): void;
}

interface SceneEnvironmentState {
  preset: EnvironmentPreset | null;
  texture: TextureHandle | null;
  intensity: number;
  rotation: number;
}

/** Owns one Three.js scene and its cameras, lights, environment, and objects. */
export class Scene implements NexusScene {
  readonly id: string;
  readonly name: string;
  readonly nativeScene: ThreeScene;
  readonly cameras: CameraManager;
  readonly lights: LightManager;
  readonly objects: ObjectManager;
  readonly particles: ParticleManager;
  readonly lods: LodManager;
  private readonly resources = new ResourceRegistry();
  private readonly disposeListeners = new Set<() => void>();
  private readonly attachments = new Set<SceneAttachment>();
  private readonly runtimeContext: SceneRuntimeContext | null;
  private environmentState: SceneEnvironmentState | null = null;
  private ownedEnvironmentTexture: Texture | null = null;
  private disposedFlag = false;
  private readonly onDispose: (scene: Scene) => void;
  private readonly materialLibrary: MaterialLibrary | null;

  constructor(
    options: ResolvedSceneOptions,
    aspect: number,
    onDispose: (scene: Scene) => void,
    materials: MaterialLibrary | null = null,
    context: SceneRuntimeContext | null = null,
  ) {
    this.id = createId('scene');
    this.name = options.name ?? this.id;
    this.onDispose = onDispose;
    this.materialLibrary = materials;
    this.runtimeContext = context;
    this.nativeScene = new ThreeScene();
    this.nativeScene.name = this.name;

    if (options.background === null) {
      this.nativeScene.background = null;
    } else if (options.background !== undefined) {
      this.nativeScene.background = toColor(options.background);
    } else {
      this.nativeScene.background = new Color('#0b0d12');
    }

    if (options.environment !== undefined) {
      this.applyEnvironment(options.environment);
    }

    this.cameras = new CameraManager(
      aspect,
      () => this.disposedFlag,
      (camera) => {
        this.resources.track(camera, camera.name);
      },
      (camera) => {
        this.resources.untrack(camera);
      },
    );
    this.lights = new LightManager(
      this.nativeScene,
      () => this.disposedFlag,
      (light) => {
        this.resources.track(light, light.name);
      },
      (light) => {
        this.resources.untrack(light);
      },
    );
    this.objects = new ObjectManager(
      this.nativeScene,
      () => this.disposedFlag,
      (object) => {
        this.resources.track(object, object.name);
      },
      (object) => {
        this.resources.untrack(object);
      },
      materials,
    );
    this.particles = new ParticleManager(
      this.nativeScene,
      () => this.disposedFlag,
      (particles) => {
        this.resources.track(particles, particles.name);
      },
      (particles) => {
        this.resources.untrack(particles);
      },
    );
    this.lods = new LodManager(this.objects, () => this.disposedFlag);
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  get resourceCount(): number {
    return this.resources.size;
  }

  get environment(): EnvironmentState | null {
    const state = this.environmentState;
    if (state === null) return null;
    return {
      preset: state.preset,
      textureId: state.texture?.id ?? null,
      intensity: state.intensity,
      rotation: state.rotation,
    };
  }

  /** @internal Returns the custom environment texture handle, if one is active. */
  get environmentTexture(): TextureHandle | null {
    return this.environmentState?.texture ?? null;
  }

  /** @internal Returns the engine services attached to this scene. */
  getRuntimeContext(): SceneRuntimeContext | null {
    return this.runtimeContext;
  }

  /** @internal Returns the material library attached to this scene. */
  getMaterialLibrary(): MaterialLibrary | null {
    return this.materialLibrary;
  }

  /** @internal Returns all tracked asset and world attachments. */
  listAttachments(): readonly SceneAttachment[] {
    return [...this.attachments];
  }

  /** @internal Registers a callback that runs before the scene resources are disposed. */
  addDisposeListener(listener: () => void): () => void {
    this.disposeListeners.add(listener);
    return () => {
      this.disposeListeners.delete(listener);
    };
  }

  setBackground(color: ColorInput | null): this {
    if (this.disposedFlag) {
      throw new NexusError('SCENE_DISPOSED', 'This scene is disposed.', {
        hint: 'Create a new scene with nexus.scenes.create().',
      });
    }
    this.nativeScene.background =
      color === null ? null : toColor(readColor(color, 'scene.background'));
    return this;
  }

  setEnvironment(options: EnvironmentOptions | null): this {
    if (this.disposedFlag) {
      throw new NexusError('SCENE_DISPOSED', 'This scene is disposed.', {
        hint: 'Create a new scene with nexus.scenes.create().',
      });
    }
    if (options === null) {
      this.clearEnvironment();
      return this;
    }
    const resolved = resolveEnvironmentOptions(
      options,
      'scene.environment',
      this.environmentState,
    );
    const current = this.environmentState;
    if (
      resolved.texture === null &&
      current !== null &&
      current.texture === null &&
      current.preset === resolved.preset &&
      this.ownedEnvironmentTexture !== null
    ) {
      current.intensity = resolved.intensity;
      current.rotation = resolved.rotation;
      this.nativeScene.environmentIntensity = resolved.intensity;
      this.nativeScene.environmentRotation.set(0, MathUtils.degToRad(resolved.rotation), 0);
      return this;
    }
    this.applyEnvironment(resolved);
    return this;
  }

  updateAspect(aspect: number): void {
    this.cameras.updateAspect(aspect);
  }

  /** @internal Updates LOD visibility for the active camera. */
  updateLods(): void {
    if (this.disposedFlag) return;
    const camera = this.getActiveNativeCamera();
    if (camera === null) return;
    this.lods.update(camera.position.x, camera.position.y, camera.position.z);
  }

  getActiveNativeCamera(): ReturnType<CameraManager['getActiveNativeCamera']> {
    return this.cameras.getActiveNativeCamera();
  }

  /** @internal Reports whether this scene belongs to the given material library. */
  isOwnedBy(materials: MaterialLibrary): boolean {
    return this.materialLibrary === materials;
  }

  /** @internal Adds an asset instance root to the scene graph and resource registry. */
  attachAssetInstance(instance: SceneAttachment): void {
    if (this.disposedFlag) {
      throw new NexusError('SCENE_DISPOSED', 'This scene is disposed.', {
        hint: 'Create a new scene with nexus.scenes.create().',
      });
    }
    this.nativeScene.add(instance.object);
    this.attachments.add(instance);
    this.resources.track(instance, instance.name);
  }

  /** @internal Removes an asset instance root and stops tracking it. */
  detachAssetInstance(instance: SceneAttachment): void {
    this.attachments.delete(instance);
    this.resources.untrack(instance);
    instance.object.removeFromParent();
  }

  /** @internal Adds a world-owned native object to the scene graph and resource registry. */
  attachWorldResource(resource: SceneAttachment): void {
    this.attachAssetInstance(resource);
  }

  /** @internal Removes a world-owned native object from the scene graph and resource registry. */
  detachWorldResource(resource: SceneAttachment): void {
    this.detachAssetInstance(resource);
  }

  /** @internal Adds a generated runtime resource to the scene graph and resource registry. */
  attachRuntimeResource(resource: SceneAttachment): void {
    this.attachAssetInstance(resource);
  }

  /** @internal Removes a generated runtime resource from the scene graph and resource registry. */
  detachRuntimeResource(resource: SceneAttachment): void {
    this.detachAssetInstance(resource);
  }

  serialize(): SceneDocument {
    this.assertAlive();
    return serializeScene(this);
  }

  inspect(): SceneInspection {
    return inspectScene(this);
  }

  validate(): SceneValidationReport {
    return validateScene(this);
  }

  apply(changes: SceneChanges): SceneModificationReport {
    this.assertAlive();
    return applySceneChanges(this, changes);
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('SCENE_DISPOSED', 'This scene is disposed.', {
        hint: 'Create a new scene with nexus.scenes.create().',
      });
    }
  }

  dispose(): void {
    if (this.disposedFlag) return;
    const listenerErrors: unknown[] = [];
    for (const listener of [...this.disposeListeners]) {
      try {
        listener();
      } catch (error) {
        listenerErrors.push(error);
      }
    }
    this.disposeListeners.clear();
    this.disposedFlag = true;

    this.clearEnvironment();
    this.lods.disposeAll();
    const report = this.resources.disposeAll();
    this.attachments.clear();
    this.cameras.clear();
    this.lights.clear();
    this.objects.clear();
    this.particles.clear();
    this.nativeScene.clear();
    this.nativeScene.background = null;
    (this.nativeScene as ThreeScene & { dispose?: () => void }).dispose?.();
    this.onDispose(this);

    if (listenerErrors.length > 0) {
      throw listenerErrors[0];
    }
    if (report.errors.length > 0) {
      throw report.errors[0];
    }
  }

  private applyEnvironment(resolved: ResolvedEnvironmentOptions): void {
    let nativeTexture: Texture;
    let owned: Texture | null = null;
    let preset: EnvironmentPreset | null = null;
    let texture: TextureHandle | null = null;

    if (resolved.texture !== null) {
      this.materialLibrary?.assertTextureOwned(resolved.texture, 'scene.environment.texture');
      nativeTexture = resolved.texture.getEnvironmentTexture();
      texture = resolved.texture;
    } else {
      const chosenPreset = resolved.preset ?? 'studio';
      nativeTexture = createEnvironmentTexture(chosenPreset);
      owned = nativeTexture;
      preset = chosenPreset;
    }

    const previousOwned = this.ownedEnvironmentTexture;
    this.ownedEnvironmentTexture = owned;
    this.environmentState = {
      preset,
      texture,
      intensity: resolved.intensity,
      rotation: resolved.rotation,
    };
    this.nativeScene.environment = nativeTexture;
    this.nativeScene.environmentIntensity = resolved.intensity;
    this.nativeScene.environmentRotation.set(0, MathUtils.degToRad(resolved.rotation), 0);
    if (previousOwned !== null && previousOwned !== nativeTexture) {
      previousOwned.dispose();
    }
  }

  private clearEnvironment(): void {
    this.nativeScene.environment = null;
    this.nativeScene.environmentIntensity = 1;
    this.nativeScene.environmentRotation.set(0, 0, 0);
    this.environmentState = null;
    const previousOwned = this.ownedEnvironmentTexture;
    this.ownedEnvironmentTexture = null;
    previousOwned?.dispose();
  }
}
