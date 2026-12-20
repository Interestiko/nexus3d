import { MathUtils } from 'three';
import type { Group, SkinnedMesh } from 'three';
import { NexusError, toNexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import {
  assertRecord,
  invalid,
  readBoolean,
  readColor,
  readEnum,
  readNumber,
  readOptionalString,
  readVec3,
} from '../core/readers.js';
import type { ColorInput, Vec3 } from '../core/types.js';
import type { AssetInstance } from '../assets/AssetInstance.js';
import type { NexusAsset, NexusAssetInstance } from '../assets/types.js';
import type { MaterialLibrary } from '../materials/MaterialLibrary.js';
import type { SceneAttachment } from '../scene/Scene.js';
import type { Scene } from '../scene/Scene.js';
import type { NexusScene } from '../scene/types.js';
import {
  createCharacterPalette,
  createCreaturePalette,
} from './CharacterMaterials.js';
import { buildCreature } from './CreatureBuilder.js';
import { buildHumanoid } from './HumanoidBuilder.js';
import { buildClipLibrary } from './clips.js';
import type { BuiltCharacterModel } from './modelTypes.js';
import { RigAnimatorImpl, RigImpl } from './Rig.js';
import { ImportedCharacter } from './ImportedCharacter.js';
import type {
  ImportedCharacterOptions,
  NexusImportedCharacter,
  CharacterBuild,
  CharacterKind,
  CharacterManagerApi,
  CharacterManagerSnapshot,
  CharacterOptions,
  CharacterPlayOptions,
  CharacterPreset,
  CharacterSnapshot,
  CharacterState,
  CharacterStateMachineOptions,
  CharacterStats,
  CreatureOptions,
  CreaturePreset,
  NexusCharacter,
  NexusRig,
  NexusRigAnimator,
  RigIkTarget,
  CharacterLookAtOptions,
} from './types.js';

const CHARACTER_PRESETS: readonly CharacterPreset[] = ['scout', 'sentinel'];
const CREATURE_PRESETS: readonly CreaturePreset[] = ['hollow-stalker', 'mire-crawler'];
const CHARACTER_BUILDS: readonly CharacterBuild[] = ['slim', 'athletic', 'heavy'];

interface ResolvedPlacement {
  readonly position: Vec3;
  readonly rotation: Vec3;
  readonly scale: Vec3;
  readonly visible: boolean;
  readonly castShadow: boolean;
  readonly receiveShadow: boolean;
}

function resolvePlacement(value: unknown, path: string): ResolvedPlacement {
  if (value === undefined) {
    return {
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      visible: true,
      castShadow: true,
      receiveShadow: true,
    };
  }
  const record = assertRecord(value, path);
  const position = readVec3(record.position, `${path}.position`, [0, 0, 0]);
  const rotation = readVec3(record.rotation, `${path}.rotation`, [0, 0, 0]);
  let scale: Vec3;
  if (record.scale === undefined) {
    scale = [1, 1, 1];
  } else if (typeof record.scale === 'number') {
    const uniform = readNumber(record.scale, `${path}.scale`, { min: 0.0001 });
    scale = [uniform, uniform, uniform];
  } else if (Array.isArray(record.scale) && record.scale.length === 3) {
    scale = [
      readNumber(record.scale[0], `${path}.scale.x`, { min: 0.0001 }),
      readNumber(record.scale[1], `${path}.scale.y`, { min: 0.0001 }),
      readNumber(record.scale[2], `${path}.scale.z`, { min: 0.0001 }),
    ];
  } else {
    throw invalid(
      `${path}.scale`,
      `${path}.scale must be a positive number or [x, y, z].`,
      'Pass a positive number or three positive numbers.',
    );
  }
  return {
    position,
    rotation,
    scale,
    visible: readBoolean(record.visible, `${path}.visible`, true),
    castShadow: readBoolean(record.castShadow, `${path}.castShadow`, true),
    receiveShadow: readBoolean(record.receiveShadow, `${path}.receiveShadow`, true),
  };
}

function computeStats(
  meshes: readonly SkinnedMesh[],
  built: BuiltCharacterModel,
  clips: number,
): CharacterStats {
  let vertices = 0;
  let triangles = 0;
  const materials = new Set<unknown>();
  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute('position');
    vertices += position?.count ?? 0;
    const index = mesh.geometry.index;
    triangles += Math.floor((index !== null ? index.count : position?.count ?? 0) / 3);
    if (Array.isArray(mesh.material)) {
      for (const material of mesh.material) materials.add(material);
    } else {
      materials.add(mesh.material);
    }
  }
  return Object.freeze({
    height: built.height,
    bones: built.rig.bones.length,
    skinnedMeshes: meshes.length,
    vertices,
    triangles,
    materials: materials.size,
    clips,
    textured: built.hasTexturedMaterial,
  });
}

/** @internal Concrete character handle attached to a scene. */
class CharacterHandle implements NexusCharacter, SceneAttachment {
  readonly id: string;
  readonly kind: CharacterKind;
  readonly preset: string;
  readonly object: Group;
  readonly rig: NexusRig;
  readonly animator: NexusRigAnimator;
  readonly stats: CharacterStats;
  readonly attachmentKind = 'runtime' as const;
  private readonly animatorImpl: RigAnimatorImpl;
  private readonly meshes: readonly SkinnedMesh[];
  private readonly skeleton: BuiltCharacterModel['skeleton'];
  private readonly scene: Scene;
  private readonly nameValue: string;
  private readonly onDispose: (handle: CharacterHandle) => void;
  private readonly isEngineDisposedCallback: () => boolean;
  private disposedFlag = false;

  constructor(options: {
    readonly id: string;
    readonly name: string;
    readonly kind: CharacterKind;
    readonly preset: string;
    readonly built: BuiltCharacterModel;
    readonly animator: RigAnimatorImpl;
    readonly rig: RigImpl;
    readonly scene: Scene;
    readonly placement: ResolvedPlacement;
    readonly stats: CharacterStats;
    readonly onDispose: (handle: CharacterHandle) => void;
    readonly isEngineDisposed: () => boolean;
  }) {
    this.id = options.id;
    this.nameValue = options.name;
    this.kind = options.kind;
    this.preset = options.preset;
    this.object = options.built.object;
    this.object.name = options.name;
    this.object.userData.nexusId = options.id;
    this.meshes = options.built.meshes;
    this.skeleton = options.built.skeleton;
    this.animatorImpl = options.animator;
    this.rig = options.rig;
    this.animator = options.animator;
    this.scene = options.scene;
    this.stats = options.stats;
    this.onDispose = options.onDispose;
    this.isEngineDisposedCallback = options.isEngineDisposed;
    for (const mesh of this.meshes) {
      mesh.castShadow = options.placement.castShadow;
      mesh.receiveShadow = options.placement.receiveShadow;
    }
    this.applyPlacement(options.placement);
  }

  get name(): string {
    return this.nameValue;
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  setPosition(x: number, y: number, z: number): this {
    this.assertAlive();
    this.object.position.set(
      readNumber(x, 'character.position.x'),
      readNumber(y, 'character.position.y'),
      readNumber(z, 'character.position.z'),
    );
    this.object.updateMatrixWorld(true);
    return this;
  }

  setRotation(x: number, y: number, z: number): this {
    this.assertAlive();
    this.object.rotation.set(
      MathUtils.degToRad(readNumber(x, 'character.rotation.x')),
      MathUtils.degToRad(readNumber(y, 'character.rotation.y')),
      MathUtils.degToRad(readNumber(z, 'character.rotation.z')),
    );
    this.object.updateMatrixWorld(true);
    return this;
  }

  setScale(x: number, y: number, z: number): this {
    this.assertAlive();
    this.object.scale.set(
      readNumber(x, 'character.scale.x', { min: 0.0001 }),
      readNumber(y, 'character.scale.y', { min: 0.0001 }),
      readNumber(z, 'character.scale.z', { min: 0.0001 }),
    );
    this.object.updateMatrixWorld(true);
    return this;
  }

  setVisible(visible: boolean): this {
    this.assertAlive();
    if (typeof visible !== 'boolean') {
      throw invalid('character.visible', 'character.visible must be true or false.', 'Pass a boolean.');
    }
    this.object.visible = visible;
    return this;
  }

  play(state: CharacterState, options?: CharacterPlayOptions): this {
    this.assertAlive();
    this.animatorImpl.play(state, options);
    return this;
  }

  setStateMachine(options: CharacterStateMachineOptions): this {
    this.assertAlive();
    this.animatorImpl.setStateMachine(options);
    return this;
  }

  setState(state: CharacterState): this {
    this.assertAlive();
    this.animatorImpl.setState(state);
    return this;
  }

  setLookAt(target: Vec3 | null, options?: CharacterLookAtOptions): this {
    this.assertAlive();
    this.animatorImpl.setLookAt(target, options);
    return this;
  }

  setIk(targets: readonly RigIkTarget[]): this {
    this.assertAlive();
    this.animatorImpl.setIk(targets);
    return this;
  }

  setGroundHeight(height: number | null): this {
    this.assertAlive();
    this.animatorImpl.setGroundHeight(height);
    return this;
  }

  consumeRootMotion(): Vec3 {
    this.assertAlive();
    return this.animatorImpl.consumeRootMotion();
  }

  update(deltaSeconds: number): this {
    this.assertAlive();
    this.animatorImpl.update(deltaSeconds);
    return this;
  }

  snapshot(): CharacterSnapshot {
    return {
      id: this.id,
      name: this.nameValue,
      kind: this.kind,
      preset: this.preset,
      disposed: this.disposedFlag,
      stats: { ...this.stats },
      position: [this.object.position.x, this.object.position.y, this.object.position.z],
      visible: this.object.visible,
      rig: this.rig.snapshot(),
      animator: this.animator.snapshot(),
    };
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    const errors: unknown[] = [];
    try {
      this.animatorImpl.dispose();
    } catch (error) {
      errors.push(error);
    }
    try {
      this.scene.detachRuntimeResource(this);
    } catch (error) {
      errors.push(error);
    }
    for (const mesh of this.meshes) {
      try {
        mesh.geometry.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    try {
      this.skeleton.dispose();
    } catch (error) {
      errors.push(error);
    }
    this.onDispose(this);
    if (errors.length > 0) throw errors[0];
  }

  private applyPlacement(placement: ResolvedPlacement): void {
    this.object.position.set(placement.position[0], placement.position[1], placement.position[2]);
    this.object.rotation.set(
      MathUtils.degToRad(placement.rotation[0]),
      MathUtils.degToRad(placement.rotation[1]),
      MathUtils.degToRad(placement.rotation[2]),
    );
    this.object.scale.set(placement.scale[0], placement.scale[1], placement.scale[2]);
    this.object.visible = placement.visible;
    this.object.updateMatrixWorld(true);
  }

  private assertAlive(): void {
    if (this.scene.disposed) {
      throw new NexusError('SCENE_DISPOSED', 'This scene is disposed.', {
        hint: 'Create a new scene with nexus.scenes.create().',
      });
    }
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This character is disposed.', {
        hint: 'Create a new character with nx.characters.createCharacter() or createCreature().',
      });
    }
    if (this.isEngineDisposedCallback()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
  }
}

/** @internal Dependencies for the character manager. */
export interface CharacterManagerOptions {
  readonly isEngineDisposed: () => boolean;
  readonly resolveScene: (scene: NexusScene) => Scene;
  readonly materials: MaterialLibrary;
}

/** Owns generated skinned characters and creatures for one engine. */
export class CharacterManager implements CharacterManagerApi {
  private readonly isEngineDisposed: () => boolean;
  private readonly resolveScene: (scene: NexusScene) => Scene;
  private readonly materials: MaterialLibrary;
  private readonly characters = new Set<CharacterHandle>();
  private readonly imported = new Set<ImportedCharacter>();
  private disposedFlag = false;

  constructor(options: CharacterManagerOptions) {
    this.isEngineDisposed = options.isEngineDisposed;
    this.resolveScene = options.resolveScene;
    this.materials = options.materials;
  }

  createCharacter(options: CharacterOptions): NexusCharacter {
    this.assertAlive();
    const record = assertRecord(options, 'character');
    const scene = this.resolveSceneRecord(record.scene, 'character.scene');
    const name = readOptionalString(record.name, 'character.name');
    const preset = readEnum<CharacterPreset>(
      record.preset,
      'character.preset',
      CHARACTER_PRESETS,
      'scout',
    );
    const height = readNumber(record.height, 'character.height', {
      fallback: 1.8,
      min: 1.2,
      max: 2.6,
    });
    const build = readEnum<CharacterBuild>(
      record.build,
      'character.build',
      CHARACTER_BUILDS,
      'athletic',
    );
    const seed = readNumber(record.seed, 'character.seed', {
      fallback: 1,
      min: 0,
      max: 2147483647,
      integer: true,
    });
    const skinColor: ColorInput = readColor(record.skinColor, 'character.skinColor', '#c48f72');
    const accentColor: ColorInput = readColor(record.accentColor, 'character.accentColor', '#34495e');
    const placement = resolvePlacement(record.placement, 'character.placement');

    const id = createId('character');
    const palette = createCharacterPalette(this.materials, id, { skinColor, accentColor });
    const built = buildHumanoid({
      preset,
      height,
      build,
      seed,
      prefix: id,
      palette,
    });
    const library = buildClipLibrary('humanoid', height / 1.8);
    return this.finishCreation({
      id,
      name: name ?? id,
      kind: 'character',
      preset,
      scene,
      built,
      library,
      placement,
    });
  }

  createCreature(options: CreatureOptions): NexusCharacter {
    this.assertAlive();
    const record = assertRecord(options, 'creature');
    const scene = this.resolveSceneRecord(record.scene, 'creature.scene');
    const name = readOptionalString(record.name, 'creature.name');
    const preset = readEnum<CreaturePreset>(
      record.preset,
      'creature.preset',
      CREATURE_PRESETS,
      'hollow-stalker',
    );
    const seed = readNumber(record.seed, 'creature.seed', {
      fallback: 1,
      min: 0,
      max: 2147483647,
      integer: true,
    });
    const bodyColor: ColorInput = readColor(record.bodyColor, 'creature.bodyColor', '#3f4a3d');
    const membraneColor: ColorInput = readColor(
      record.membraneColor,
      'creature.membraneColor',
      '#7a3438',
    );
    const eyeColor: ColorInput = readColor(record.eyeColor, 'creature.eyeColor', '#ff9d4d');
    const placement = resolvePlacement(record.placement, 'creature.placement');

    const id = createId('creature');
    const palette = createCreaturePalette(this.materials, id, {
      bodyColor,
      membraneColor,
      eyeColor,
    });
    const built = buildCreature({ preset, seed, prefix: id, palette });
    const archetype = preset === 'hollow-stalker' ? 'stalker' : 'crawler';
    const library = buildClipLibrary(archetype, 1);
    return this.finishCreation({
      id,
      name: name ?? id,
      kind: 'creature',
      preset,
      scene,
      built,
      library,
      placement,
    });
  }

  importAsset(options: ImportedCharacterOptions): NexusImportedCharacter {
    this.assertAlive();
    const record = assertRecord(options, 'character.import');
    const sceneHandle = record.scene;
    const scene = this.resolveSceneRecord(sceneHandle, 'character.import.scene');
    const assetValue = record.asset as Partial<NexusAsset> | null | undefined;
    if (
      assetValue === null ||
      assetValue === undefined ||
      typeof assetValue !== 'object' ||
      typeof assetValue.instantiate !== 'function' ||
      typeof assetValue.dispose !== 'function'
    ) {
      throw invalid(
        'character.import.asset',
        'character.import.asset must be a loaded glTF/GLB asset handle.',
        'Load a skinned asset with nx.assets.load() and pass it as asset.',
      );
    }
    if (assetValue.disposed === true) {
      throw invalid('character.import.asset', 'character.import.asset is disposed.', 'Load the asset again before importing it.');
    }
    const name = readOptionalString(record.name, 'character.import.name');
    const placement = resolvePlacement(record.placement, 'character.import.placement');
    const rootMotionBone = readOptionalString(record.rootMotionBone, 'character.import.rootMotionBone') ?? null;
    let initialClip: string | number | undefined;
    if (record.animation !== undefined) {
      if (typeof record.animation === 'number') {
        if (!Number.isInteger(record.animation) || record.animation < 0) {
          throw invalid('character.import.animation', 'character.import.animation must be a non-negative clip index or a clip name.', 'Use a clip name or index.');
        }
        initialClip = record.animation;
      } else if (typeof record.animation === 'string' && record.animation.trim().length > 0) {
        initialClip = record.animation;
      } else {
        throw invalid('character.import.animation', 'character.import.animation must be a non-negative clip index or a clip name.', 'Use a clip name or index.');
      }
    }
    const id = createId('character');
    const instance: NexusAssetInstance = assetValue.instantiate({
      scene: sceneHandle as NexusScene,
      ...(name !== undefined ? { name } : {}),
      position: placement.position,
      rotation: placement.rotation,
      scale: placement.scale,
      visible: placement.visible,
      castShadow: placement.castShadow,
      receiveShadow: placement.receiveShadow,
    });
    const internal = instance as unknown as Partial<AssetInstance> & {
      readonly resolveNativeAnimationClip?: unknown;
      readonly animationRoot?: unknown;
    };
    if (typeof internal.resolveNativeAnimationClip !== 'function' || internal.animationRoot === undefined) {
      if (!instance.disposed) instance.dispose();
      throw invalid('character.import.asset', 'character.import.asset is not a glTF asset instance.', 'Load the asset with nx.assets.load() on this engine.');
    }
    let handle: ImportedCharacter | null = null;
    try {
      handle = new ImportedCharacter({
        id,
        name: name ?? id,
        scene,
        instance: internal as AssetInstance,
        rootMotionBone,
        onDispose: (disposed) => {
          this.imported.delete(disposed);
        },
        isEngineDisposed: this.isEngineDisposed,
      });
      if (handle.stats.skinnedMeshes === 0) {
        handle.dispose();
        throw invalid(
          'character.import.asset',
          'character.import.asset has no skinned meshes.',
          'Pass a rigged glTF/GLB asset with a skin and skin weights, such as an exported character or creature.',
        );
      }
      if (initialClip !== undefined) {
        handle.play(initialClip, { fadeSeconds: 0 });
      } else if (handle.clipNames.length > 0) {
        handle.play(0, { fadeSeconds: 0 });
      }
      handle.update(0);
    } catch (error) {
      if (handle !== null && !handle.disposed) {
        try {
          handle.dispose();
        } catch {
          // Cleanup errors are not more useful than the original failure.
        }
      } else if (!instance.disposed) {
        try {
          instance.dispose();
        } catch {
          // Cleanup errors are not more useful than the original failure.
        }
      }
      throw error;
    }
    this.imported.add(handle);
    return handle;
  }

  list(): readonly NexusCharacter[] {
    return [...this.characters];
  }

  listImported(): readonly NexusImportedCharacter[] {
    return [...this.imported];
  }

  snapshot(): CharacterManagerSnapshot {
    let activeAnimations = 0;
    let totalBones = 0;
    let totalTriangles = 0;
    for (const character of this.characters) {
      if (character.disposed) continue;
      if (character.animator.snapshot().clip !== null) activeAnimations += 1;
      totalBones += character.stats.bones;
      totalTriangles += character.stats.triangles;
    }
    for (const imported of this.imported) {
      if (imported.disposed) continue;
      if (imported.snapshot().clip !== null) activeAnimations += 1;
      totalBones += imported.stats.bones;
      totalTriangles += imported.stats.triangles;
    }
    return {
      characters: this.characters.size,
      importedCharacters: this.imported.size,
      activeAnimations,
      totalBones,
      totalTriangles,
    };
  }

  /** @internal Advances every live character. */
  update(deltaSeconds: number): void {
    if (this.disposedFlag || this.isEngineDisposed()) return;
    for (const character of [...this.characters]) {
      if (character.disposed) continue;
      try {
        character.update(deltaSeconds);
      } catch {
        // A character disposed during the update loop is skipped.
      }
    }
    for (const imported of [...this.imported]) {
      if (imported.disposed) continue;
      try {
        imported.update(deltaSeconds);
      } catch {
        // An imported character disposed during the update loop is skipped.
      }
    }
  }

  /** @internal Disposes all characters and reports failures. */
  disposeAll(): NexusError[] {
    if (this.disposedFlag) return [];
    this.disposedFlag = true;
    const errors: NexusError[] = [];
    for (const character of [...this.characters]) {
      try {
        character.dispose();
      } catch (error) {
        errors.push(
          toNexusError(error, 'RESOURCE_DISPOSE_FAILED', 'A character could not be disposed.', {
            hint: 'Check the character state for errors.',
          }),
        );
      }
    }
    this.characters.clear();
    for (const imported of [...this.imported]) {
      try {
        imported.dispose();
      } catch (error) {
        errors.push(
          toNexusError(error, 'RESOURCE_DISPOSE_FAILED', 'An imported character could not be disposed.', {
            hint: 'Check the imported character state for errors.',
          }),
        );
      }
    }
    this.imported.clear();
    return errors;
  }

  private finishCreation(input: {
    readonly id: string;
    readonly name: string;
    readonly kind: CharacterKind;
    readonly preset: string;
    readonly scene: Scene;
    readonly built: BuiltCharacterModel;
    readonly library: ReturnType<typeof buildClipLibrary>;
    readonly placement: ResolvedPlacement;
  }): NexusCharacter {
    const rig = new RigImpl(input.built.object, input.built.rig.bones);
    const animator = new RigAnimatorImpl(
      rig,
      input.library,
      input.built.secondaryChains,
      input.built.footTargets,
    );
    const stats = computeStats(input.built.meshes, input.built, input.library.clips.size);
    let handle: CharacterHandle | null = null;
    handle = new CharacterHandle({
      id: input.id,
      name: input.name,
      kind: input.kind,
      preset: input.preset,
      built: input.built,
      animator,
      rig,
      scene: input.scene,
      placement: input.placement,
      stats,
      onDispose: (disposed) => {
        this.characters.delete(disposed);
      },
      isEngineDisposed: this.isEngineDisposed,
    });
    this.characters.add(handle);
    try {
      input.scene.attachRuntimeResource(handle);
      const initial = input.library.clips.get(input.library.defaultState);
      if (initial !== undefined) {
        animator.play(input.library.defaultState, {
          loop: initial.loop,
          fadeSeconds: 0,
        });
      }
      handle.update(0);
    } catch (error) {
      try {
        handle.dispose();
      } catch {
        // Cleanup errors are not more useful than the original failure.
      }
      throw error;
    }
    return handle;
  }

  private resolveSceneRecord(value: unknown, path: string): Scene {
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

  private assertAlive(): void {
    if (this.isEngineDisposed() || this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
  }
}

