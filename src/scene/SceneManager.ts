import type { PerspectiveCamera, Scene as ThreeScene } from 'three';
import { NexusError, toNexusError } from '../core/errors.js';
import type { MaterialLibrary } from '../materials/MaterialLibrary.js';
import type { NexusParticles } from '../particles/types.js';
import type { SceneRuntimeContext } from './context.js';
import type {
  SceneDeserializeOptions,
  SceneDocument,
  SceneValidationReport,
  SceneValidateOptions,
} from './document.js';
import { Scene } from './Scene.js';
import {
  deserializeSceneDocument,
  resolveDeserializeOptions,
  validateSceneDocument,
} from './serialization.js';
import type { NexusScene, SceneManagerApi, SceneOptions } from './types.js';
import { validateSceneOptions } from './validation.js';

/** Owns the scenes of one engine. */
export class SceneManager implements SceneManagerApi {
  private readonly items: Scene[] = [];
  private readonly disposedScenes = new WeakSet<NexusScene>();
  private activeScene: Scene | null = null;
  private readonly getAspect: () => number;
  private readonly isDisposed: () => boolean;
  private readonly materials: MaterialLibrary | null;
  private readonly context: SceneRuntimeContext | null;

  constructor(
    getAspect: () => number,
    isDisposed: () => boolean,
    materials: MaterialLibrary | null = null,
    context: SceneRuntimeContext | null = null,
  ) {
    this.getAspect = getAspect;
    this.isDisposed = isDisposed;
    this.materials = materials;
    this.context = context;
  }

  create(options: SceneOptions = {}): NexusScene {
    if (this.isDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
    const resolved = validateSceneOptions(options);
    const scene = new Scene(
      resolved,
      this.getAspect(),
      (disposedScene) => {
        this.handleSceneDisposed(disposedScene);
      },
      this.materials,
      this.context,
    );
    this.items.push(scene);
    if (this.activeScene === null) this.activeScene = scene;
    return scene;
  }

  async deserialize(
    document: SceneDocument | string,
    options: SceneDeserializeOptions = {},
  ): Promise<NexusScene> {
    if (this.isDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
    const resolvedOptions = resolveDeserializeOptions(options);
    const scene = await deserializeSceneDocument(document, resolvedOptions, {
      getAspect: this.getAspect,
      materials: this.materials,
      context: this.context,
      createScene: (sceneOptions) =>
        new Scene(
          sceneOptions,
          this.getAspect(),
          (disposedScene) => {
            this.handleSceneDisposed(disposedScene);
          },
          this.materials,
          this.context,
        ),
    });
    if (this.isDisposed()) {
      const error = new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
      try {
        scene.dispose();
      } catch {
        // The disposal error is not more useful than the engine state.
      }
      throw error;
    }
    this.items.push(scene);
    if (resolvedOptions.activate) this.activeScene = scene;
    return scene;
  }

  validate(document: unknown, options: SceneValidateOptions = {}): SceneValidationReport {
    return validateSceneDocument(document, options);
  }

  get active(): NexusScene | null {
    return this.activeScene;
  }

  setActive(scene: NexusScene): void {
    if (this.isDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
    const found = this.items.find((item) => item === scene);
    if (found === undefined) {
      throw new NexusError('UNKNOWN_SCENE', 'The scene does not belong to this engine.', {
        hint: 'Use a scene returned by nexus.scenes.create().',
      });
    }
    this.activeScene = found;
  }

  list(): readonly NexusScene[] {
    return this.items.slice();
  }

  /** @internal Resolves a public scene handle to its owning scene object. */
  resolveScene(scene: NexusScene): Scene {
    if (this.disposedScenes.has(scene)) {
      throw new NexusError('SCENE_DISPOSED', 'This scene is disposed.', {
        hint: 'Create a new scene with nexus.scenes.create().',
      });
    }
    const found = this.items.find((item) => item === scene);
    if (found === undefined) {
      throw new NexusError('UNKNOWN_SCENE', 'The scene does not belong to this engine.', {
        hint: 'Use a scene returned by nexus.scenes.create().',
      });
    }
    return found;
  }

  remove(scene: NexusScene): void {
    if (this.isDisposed()) return;
    const found = this.items.find((item) => item === scene);
    if (found === undefined) return;
    found.dispose();
  }

  updateViewport(width: number, height: number): void {
    const aspect = height > 0 ? width / height : 1;
    for (const scene of this.items) {
      scene.updateAspect(aspect);
    }
  }

  getActiveNativeScene(): ThreeScene | null {
    return this.activeScene?.nativeScene ?? null;
  }

  /** @internal Updates LOD visibility for the active scene. */
  updateLods(): void {
    this.activeScene?.updateLods();
  }

  getActiveNativeCamera(): PerspectiveCamera | null {
    return this.activeScene?.getActiveNativeCamera() ?? null;
  }

  getActiveParticles(): readonly NexusParticles[] {
    return this.activeScene?.particles.list() ?? [];
  }

  disposeAll(): NexusError[] {
    const scenes = this.items.slice();
    this.items.length = 0;
    this.activeScene = null;
    const errors: NexusError[] = [];
    for (const scene of scenes) {
      try {
        scene.dispose();
      } catch (error) {
        errors.push(
          toNexusError(error, 'RESOURCE_DISPOSE_FAILED', 'A scene could not be disposed.', {
            hint: 'Check the scene resources for errors.',
          }),
        );
      }
    }
    return errors;
  }

  private handleSceneDisposed(scene: Scene): void {
    this.disposedScenes.add(scene);
    const index = this.items.indexOf(scene);
    if (index >= 0) this.items.splice(index, 1);
    if (this.activeScene === scene) {
      this.activeScene = this.items[0] ?? null;
    }
  }
}
