import { AnimationMixer, Group, LoopOnce, LoopPingPong, LoopRepeat, MathUtils } from 'three';
import type { AnimationAction, AnimationClip, Mesh, Object3D } from 'three';
import { NexusError } from '../core/errors.js';
import { invalid, readNumber } from '../core/readers.js';
import type { NexusMaterial } from '../materials/types.js';
import type { Scene } from '../scene/Scene.js';
import type { AssetMorphTargetInfo, AssetStats, NexusAssetInstance } from './types.js';

interface MorphBinding {
  readonly mesh: Mesh;
  readonly meshName: string;
  readonly meshPath: string;
  readonly target: string;
  readonly index: number;
}

function collectMorphBindings(root: Object3D): MorphBinding[] {
  const bindings: MorphBinding[] = [];
  const visit = (object: Object3D, path: string): void => {
    const label = object.name.length > 0 ? object.name : object.type;
    const objectPath = `${path}/${label}`;
    const mesh = object as Mesh;
    if (mesh.isMesh === true) {
      const dictionary = (mesh as Mesh & { morphTargetDictionary?: Record<string, number> }).morphTargetDictionary;
      const influences = (mesh as Mesh & { morphTargetInfluences?: number[] }).morphTargetInfluences;
      if (Array.isArray(influences) && influences.length > 0) {
        const namesByIndex = new Map<number, string>();
        if (dictionary !== undefined && dictionary !== null) {
          for (const [name, index] of Object.entries(dictionary)) {
            if (typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < influences.length) {
              namesByIndex.set(index, name);
            }
          }
        }
        for (let index = 0; index < influences.length; index += 1) {
          bindings.push({
            mesh,
            meshName: label,
            meshPath: objectPath,
            target: namesByIndex.get(index) ?? String(index),
            index,
          });
        }
      }
    }
    for (const child of object.children) visit(child, objectPath);
  };
  visit(root, '');
  return bindings;
}
import {
  validateAnimationClipSelector,
  validateAnimationDelta,
  validateAssetAnimationOptions,
} from './validation.js';
import type { AssetTemplate } from './AssetTemplate.js';
import type { AssetFormat } from './types.js';

export interface AssetInstanceContext {
  onInstanceDisposed(instance: AssetInstance): void;
}

const LOOP_MODES = {
  repeat: LoopRepeat,
  once: LoopOnce,
  pingpong: LoopPingPong,
} as const;

/** One instantiated copy of an asset template in a scene. */
export class AssetInstance implements NexusAssetInstance {
  readonly id: string;
  readonly name: string;
  readonly assetId: string;
  readonly object: Group;
  readonly materials: readonly NexusMaterial[];
  /** @internal Attachment kind used by scene serialization and inspection. */
  readonly attachmentKind = 'asset' as const;
  private readonly castShadowFlag: boolean;
  private readonly receiveShadowFlag: boolean;
  private readonly template: AssetTemplate;
  private readonly scene: Scene;
  private readonly mixer: AnimationMixer;
  private readonly mixerRoot: Object3D;
  private readonly context: AssetInstanceContext;
  private readonly morphBindings: readonly MorphBinding[];
  private currentAction: AnimationAction | null = null;
  private activeClipName: string | null = null;
  private disposedFlag = false;

  constructor(
    id: string,
    name: string,
    template: AssetTemplate,
    object: Group,
    mixerRoot: Object3D,
    scene: Scene,
    context: AssetInstanceContext,
    castShadow = true,
    receiveShadow = true,
  ) {
    this.id = id;
    this.name = name;
    this.assetId = template.id;
    this.template = template;
    this.object = object;
    this.scene = scene;
    this.castShadowFlag = castShadow;
    this.receiveShadowFlag = receiveShadow;
    this.mixerRoot = mixerRoot;
    this.mixer = new AnimationMixer(mixerRoot);
    this.context = context;
    this.materials = template.materials;
    this.morphBindings = collectMorphBindings(mixerRoot);
  }

  get animationNames(): readonly string[] {
    return this.template.animationNames;
  }

  get morphTargets(): readonly AssetMorphTargetInfo[] {
    const result: AssetMorphTargetInfo[] = [];
    for (const binding of this.morphBindings) {
      const influences = (binding.mesh as Mesh & { morphTargetInfluences?: number[] }).morphTargetInfluences;
      result.push({
        mesh: binding.meshName,
        meshPath: binding.meshPath,
        target: binding.target,
        index: binding.index,
        weight: influences?.[binding.index] ?? 0,
      });
    }
    return result;
  }

  setMorphTarget(mesh: string, target: string, weight: number): this {
    this.assertAlive();
    if (typeof mesh !== 'string' || mesh.length === 0) {
      throw invalid('asset.instance.morphTarget.mesh', 'asset.instance.morphTarget.mesh must be a non-empty mesh name or path.', 'Use a name from instance.morphTargets.');
    }
    if (typeof target !== 'string' || target.length === 0) {
      throw invalid('asset.instance.morphTarget.target', 'asset.instance.morphTarget.target must be a non-empty target name or index.', 'Use a target from instance.morphTargets.');
    }
    const value = readNumber(weight, 'asset.instance.morphTarget.weight', { min: 0, max: 1 });
    const binding = this.morphBindings.find(
      (entry) =>
        (entry.meshName === mesh || entry.meshPath === mesh) &&
        (entry.target === target || String(entry.index) === target),
    );
    if (binding === undefined) {
      throw invalid(
        'asset.instance.morphTarget',
        `Morph target "${target}" on mesh "${mesh}" does not exist.`,
        'Read instance.morphTargets for available mesh and target names.',
      );
    }
    const influences = (binding.mesh as Mesh & { morphTargetInfluences?: number[] }).morphTargetInfluences;
    if (!Array.isArray(influences)) {
      throw invalid('asset.instance.morphTarget', `Mesh "${mesh}" has no morph target influences.`, 'Use a mesh with morph targets.');
    }
    influences[binding.index] = value;
    return this;
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  get activeAnimation(): string | null {
    return this.activeClipName;
  }

  /** @internal Returns source template metadata for scene serialization. */
  get templateInfo(): {
    readonly id: string;
    readonly name: string;
    readonly url: string;
    readonly format: AssetFormat;
  } {
    return {
      id: this.template.id,
      name: this.template.name,
      url: this.template.url,
      format: this.template.format,
    };
  }

  /** @internal Returns template statistics for registry snapshots. */
  get templateStats(): AssetStats {
    return this.template.stats;
  }

  /** @internal Returns the id of the scene that owns this instance. */
  get sceneId(): string {
    return this.scene.id;
  }

  /** @internal Shadow casting flag applied when the instance was created. */
  get documentCastShadow(): boolean {
    return this.castShadowFlag;
  }

  /** @internal Shadow receiving flag applied when the instance was created. */
  get documentReceiveShadow(): boolean {
    return this.receiveShadowFlag;
  }

  setPosition(x: number, y: number, z: number): this {
    this.assertAlive();
    this.object.position.set(
      readNumber(x, 'asset.instance.position.x'),
      readNumber(y, 'asset.instance.position.y'),
      readNumber(z, 'asset.instance.position.z'),
    );
    return this;
  }

  setRotation(x: number, y: number, z: number): this {
    this.assertAlive();
    this.object.rotation.set(
      MathUtils.degToRad(readNumber(x, 'asset.instance.rotation.x')),
      MathUtils.degToRad(readNumber(y, 'asset.instance.rotation.y')),
      MathUtils.degToRad(readNumber(z, 'asset.instance.rotation.z')),
    );
    return this;
  }

  setScale(x: number, y: number, z: number): this {
    this.assertAlive();
    this.object.scale.set(
      readNumber(x, 'asset.instance.scale.x', { min: 0.0001 }),
      readNumber(y, 'asset.instance.scale.y', { min: 0.0001 }),
      readNumber(z, 'asset.instance.scale.z', { min: 0.0001 }),
    );
    return this;
  }

  setVisible(visible: boolean): this {
    this.assertAlive();
    if (typeof visible !== 'boolean') {
      throw invalid('asset.instance.visible', 'asset.instance.visible must be true or false.', 'Pass a boolean value.');
    }
    this.object.visible = visible;
    return this;
  }

  playAnimation(clip?: string | number, options?: unknown): this {
    this.assertAlive();
    const selector = validateAnimationClipSelector(clip);
    const resolved = validateAssetAnimationOptions(options);
    const clips = this.template.animations;
    let index: number;
    if (selector === undefined) {
      index = 0;
    } else if (typeof selector === 'number') {
      index = selector;
    } else {
      index = this.template.animationNames.indexOf(selector);
    }
    if (clips.length === 0) {
      throw invalid(
        'asset.animation.clip',
        'This asset has no animation clips.',
        'Load an asset with animations before calling playAnimation().',
      );
    }
    if (index < 0 || index >= clips.length) {
      throw invalid(
        'asset.animation.clip',
        `Animation clip "${String(clip)}" does not exist.`,
        `Use a clip name or index. Available clips: ${this.animationNames.join(', ') || '(none)'}.`,
      );
    }
    const animation = clips[index] as AnimationClip;
    const action = this.mixer.clipAction(animation);
    this.currentAction?.stop();
    action.reset();
    action.setLoop(LOOP_MODES[resolved.loop], resolved.loop === 'once' ? 1 : Infinity);
    action.clampWhenFinished = resolved.loop === 'once';
    action.timeScale = resolved.speed;
    action.play();
    this.currentAction = action;
    this.activeClipName = this.template.animationNames[index] ?? null;
    return this;
  }

  stopAnimation(): this {
    this.assertAlive();
    this.currentAction?.stop();
    this.currentAction = null;
    this.activeClipName = null;
    return this;
  }

  updateAnimation(deltaSeconds: number): this {
    this.assertAlive();
    const delta = validateAnimationDelta(deltaSeconds);
    this.mixer.update(delta);
    return this;
  }

  /** @internal Advances the mixer when an animation is selected. */
  advanceAnimation(deltaSeconds: number): void {
    if (this.disposedFlag || this.currentAction === null) return;
    this.mixer.update(deltaSeconds);
  }

  /** @internal Root object driven by glTF animation tracks. */
  get animationRoot(): Object3D {
    return this.mixerRoot;
  }

  /** @internal Resolves a native glTF clip by name or index for animation players. */
  resolveNativeAnimationClip(
    selector: string | number,
  ): { clip: AnimationClip; name: string; index: number } | null {
    const clips = this.template.animations;
    const index =
      typeof selector === 'number'
        ? selector
        : this.template.animationNames.indexOf(selector);
    if (index < 0 || index >= clips.length) return null;
    const clip = clips[index];
    if (clip === undefined) return null;
    return {
      clip,
      name: this.template.animationNames[index] ?? clip.name ?? `Animation ${index}`,
      index,
    };
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    try {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.mixerRoot);
    } catch {
      // Mixer cleanup must not stop scene detachment or resource release.
    }
    this.currentAction = null;
    this.activeClipName = null;
    this.scene.detachAssetInstance(this);
    this.context.onInstanceDisposed(this);
    const errors = this.template.releaseInstance();
    if (errors.length > 0) {
      throw errors[0];
    }
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This asset instance is disposed.', {
        hint: 'Instantiate the asset again with asset.instantiate().',
      });
    }
  }
}

