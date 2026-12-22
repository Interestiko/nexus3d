import {
  AdditiveAnimationBlendMode,
  AnimationMixer,
  AnimationUtils,
  Bone,
  LoopOnce,
  LoopPingPong,
  LoopRepeat,
  MathUtils,
  Quaternion,
  Vector3,
} from 'three';
import type { AnimationAction, AnimationClip, Group, Mesh, Object3D } from 'three';
import { NexusError } from '../core/errors.js';
import {
  assertRecord,
  invalid,
  readBoolean,
  readNumber,
  readOptionalEnum,
  readOptionalString,
  readVec3,
} from '../core/readers.js';
import type { Vec3 } from '../core/types.js';
import type { AssetInstance } from '../assets/AssetInstance.js';
import type { AssetMorphTargetInfo } from '../assets/types.js';
import type { Scene } from '../scene/Scene.js';
import type {
  CharacterLoopMode,
  CharacterLookAtOptions,
  ImportedAnimationEvent,
  ImportedAnimationEventCallback,
  ImportedBlendTreeOptions,
  ImportedCharacterSnapshot,
  ImportedCharacterStateMachineOptions,
  ImportedCharacterStats,
  ImportedClipPlayOptions,
  ImportedFootPlacementOptions,
  ImportedSecondaryMotionOptions,
  NexusImportedCharacter,
  RigIkTarget,
} from './types.js';

const LOOP_MODES: readonly CharacterLoopMode[] = ['once', 'repeat', 'pingpong'];
const X_AXIS = new Vector3(1, 0, 0);
const Z_AXIS = new Vector3(0, 0, 1);
const SWAY_KEYWORDS = ['hair', 'cape', 'cloth', 'tail', 'skirt', 'ear', 'cable', 'chain', 'plume', 'tentacle', 'feather', 'scarf'];

/** Splits a bone name into lowercase tokens on separators, camelCase, and acronym boundaries. */
function swayNameTokens(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter((token) => token.length > 0)
    .map((token) => token.toLowerCase());
}

/** True when a whole bone-name token matches a secondary-motion keyword. */
function isSwayBoneName(name: string): boolean {
  const tokens = swayNameTokens(name);
  return SWAY_KEYWORDS.some((keyword) => tokens.includes(keyword));
}

interface SwayState {
  angleX: number;
  angleZ: number;
  velocityX: number;
  velocityZ: number;
}

interface ResolvedBlendEntry {
  readonly clip: AnimationClip;
  readonly clipName: string;
  readonly threshold: number;
  readonly action: AnimationAction;
  readonly duration: number;
}

interface ResolvedBlendTree {
  readonly parameter: string;
  readonly value: number;
  readonly speed: number;
  readonly entries: readonly ResolvedBlendEntry[];
}

interface ResolvedFootPlacement {
  readonly enabled: boolean;
  readonly feet: readonly Bone[];
  readonly footNames: readonly string[];
  readonly groundHeight: number;
  readonly maxStep: number;
  readonly weight: number;
}

interface ResolvedSwayChain {
  readonly baseName: string;
  readonly bones: readonly Bone[];
  readonly restQuaternions: readonly Quaternion[];
  readonly stiffness: number;
  readonly damping: number;
  readonly maxAngleRad: number;
  readonly weight: number;
  readonly state: SwayState;
  readonly anchor: Vector3;
  initialized: boolean;
}

interface ResolvedSecondaryMotion {
  readonly enabled: boolean;
  readonly intensity: number;
  readonly gravityDeg: number;
  readonly chains: readonly ResolvedSwayChain[];
}

interface SwayChainSpec {
  readonly bone: Bone;
  readonly chainLength: number;
  readonly stiffness: number;
  readonly damping: number;
  readonly maxAngle: number;
  readonly weight: number;
}
const THREE_LOOPS = {
  once: LoopOnce,
  repeat: LoopRepeat,
  pingpong: LoopPingPong,
} as const;

interface ResolvedClipPlayOptions {
  readonly loop: CharacterLoopMode | undefined;
  readonly speed: number;
  readonly weight: number;
  readonly fadeSeconds: number;
  readonly additive: boolean;
}

interface LayerState {
  readonly action: AnimationAction;
  readonly clip: AnimationClip;
  readonly additive: boolean;
  readonly speed: number;
  readonly weight: number;
  readonly clipName: string;
  readonly loop: CharacterLoopMode;
}

interface PendingActionCleanup {
  readonly action: AnimationAction;
  readonly clip: AnimationClip;
  remaining: number;
}

interface ResolvedImportedState {
  readonly clip: string;
  readonly loop: CharacterLoopMode;
  readonly speed: number;
}

interface ResolvedImportedTransition {
  readonly from: string;
  readonly to: string;
  readonly trigger?: string;
  readonly durationSeconds: number;
}

interface ResolvedImportedMachine {
  readonly initial: string;
  readonly states: Readonly<Record<string, ResolvedImportedState>>;
  readonly transitions: readonly ResolvedImportedTransition[];
}

interface ResolvedImportedLookAt {
  readonly bone: Bone;
  readonly target: Vec3;
  readonly weight: number;
  readonly maxAngle: number;
}

interface ResolvedImportedIk {
  readonly tip: Bone;
  readonly target: Vec3;
  readonly pole?: Vec3;
  readonly weight: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function rotateBoneWorld(rootObject: Group, bone: Bone, worldDelta: Quaternion): void {
  rootObject.updateMatrixWorld(true);
  const currentWorld = bone.getWorldQuaternion(new Quaternion());
  const targetWorld = worldDelta.clone().multiply(currentWorld);
  const parent = bone.parent;
  if (parent !== null) {
    const parentWorld = parent.getWorldQuaternion(new Quaternion());
    bone.quaternion.copy(parentWorld.invert().multiply(targetWorld));
  } else {
    bone.quaternion.copy(targetWorld);
  }
  rootObject.updateMatrixWorld(true);
}

function readClipSelector(value: unknown, path: string): string | number {
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0) {
      throw invalid(path, `${path} must be a non-negative clip index or a clip name.`, 'Use a clip name or index.');
    }
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) return value;
  throw invalid(path, `${path} must be a non-empty clip name or a non-negative clip index.`, 'Use a clip name or index.');
}

function validateClipPlayOptions(value: unknown, path: string): ResolvedClipPlayOptions {
  const record = value === undefined ? {} : assertRecord(value, path);
  return {
    loop: readOptionalEnum<CharacterLoopMode>(record.loop, `${path}.loop`, LOOP_MODES),
    speed: readNumber(record.speed, `${path}.speed`, { fallback: 1, min: 0, max: 100 }),
    weight: readNumber(record.weight, `${path}.weight`, { fallback: 1, min: 0, max: 1 }),
    fadeSeconds: readNumber(record.fadeSeconds, `${path}.fadeSeconds`, { fallback: 0.2, min: 0, max: 10 }),
    additive: readBoolean(record.additive, `${path}.additive`, false),
  };
}

/** @internal Concrete imported character workflow over a skinned asset instance. */
export class ImportedCharacter implements NexusImportedCharacter {
  readonly id: string;
  readonly name: string;
  readonly assetId: string;
  readonly object: Group;
  readonly stats: ImportedCharacterStats;
  readonly clipNames: readonly string[];
  readonly attachmentKind = 'asset' as const;

  private readonly scene: Scene;
  private readonly instance: AssetInstance;
  private readonly rootObject: Group;
  private readonly nativeRoot: Object3D;
  private readonly mixer: AnimationMixer;
  private readonly bonesByName = new Map<string, Bone>();
  private readonly bonesByLowerName = new Map<string, Bone>();
  private readonly layers = new Map<string, LayerState>();
  private readonly pendingCleanup: PendingActionCleanup[] = [];
  private readonly additiveCache = new Map<string, AnimationClip>();
  private readonly rootMotion = new Vector3();
  private readonly onDispose: (handle: ImportedCharacter) => void;
  private readonly isEngineDisposed: () => boolean;
  private readonly removeSceneListener: () => void;
  private baseAction: AnimationAction | null = null;
  private baseClip: AnimationClip | null = null;
  private baseClipName: string | null = null;
  private baseSpeed = 1;
  private baseLoop: CharacterLoopMode = 'repeat';
  private blendTree: ResolvedBlendTree | null = null;
  private animationEvents: readonly ImportedAnimationEvent[] = [];
  private animationEventListener: ImportedAnimationEventCallback | null = null;
  private readonly previousEventPhases = new Map<string, number>();
  private footPlacement: ResolvedFootPlacement | null = null;
  private secondaryMotion: ResolvedSecondaryMotion | null = null;
  private playbackSpeed = 1;
  private pausedFlag = false;
  private machine: ResolvedImportedMachine | null = null;
  private machineState: string | null = null;
  private lookAt: ResolvedImportedLookAt | null = null;
  private ikTargets: readonly ResolvedImportedIk[] = [];
  private rootMotionBone: Bone | null = null;
  private rootMotionBoneName: string | null = null;
  private previousRootPosition: Vector3 | null = null;
  private disposedFlag = false;

  constructor(options: {
    readonly id: string;
    readonly name: string;
    readonly scene: Scene;
    readonly instance: AssetInstance;
    readonly rootMotionBone: string | null;
    readonly onDispose: (handle: ImportedCharacter) => void;
    readonly isEngineDisposed: () => boolean;
  }) {
    this.id = options.id;
    this.name = options.name;
    this.scene = options.scene;
    this.instance = options.instance;
    this.assetId = options.instance.assetId;
    this.object = options.instance.object;
    this.rootObject = options.instance.object;
    this.nativeRoot = options.instance.animationRoot;
    this.clipNames = options.instance.animationNames.slice();
    this.onDispose = options.onDispose;
    this.isEngineDisposed = options.isEngineDisposed;
    this.mixer = new AnimationMixer(this.nativeRoot);

    let bones = 0;
    let skinnedMeshes = 0;
    let vertices = 0;
    let triangles = 0;
    let morphTargets = 0;
    let uvSets = 0;
    let vertexColors = false;
    let tangents = false;
    const materials = new Set<unknown>();
    const boneObjects = new Map<string, Bone>();
    this.nativeRoot.traverse((object) => {
      const bone = object as Bone;
      if (bone.isBone === true) {
        boneObjects.set(bone.uuid, bone);
        if (!this.bonesByName.has(bone.name)) this.bonesByName.set(bone.name, bone);
        const lower = bone.name.toLowerCase();
        if (!this.bonesByLowerName.has(lower)) this.bonesByLowerName.set(lower, bone);
      }
      const mesh = object as Mesh;
      if (mesh.isMesh !== true) return;
      const geometry = mesh.geometry;
      const position = geometry?.getAttribute('position');
      vertices += position?.count ?? 0;
      triangles += Math.floor((geometry?.index !== null && geometry?.index !== undefined ? geometry.index.count : position?.count ?? 0) / 3);
      if (Array.isArray(mesh.material)) {
        for (const material of mesh.material) materials.add(material);
      } else if (mesh.material !== null && mesh.material !== undefined) {
        materials.add(mesh.material);
      }
      const skinned = mesh as Mesh & { isSkinnedMesh?: boolean; skeleton?: { bones: Bone[] } };
      if (skinned.isSkinnedMesh === true) {
        skinnedMeshes += 1;
        if (skinned.skeleton !== undefined) {
          for (const skeletonBone of skinned.skeleton.bones) {
            boneObjects.set(skeletonBone.uuid, skeletonBone);
            if (!this.bonesByName.has(skeletonBone.name)) this.bonesByName.set(skeletonBone.name, skeletonBone);
            const lower = skeletonBone.name.toLowerCase();
            if (!this.bonesByLowerName.has(lower)) this.bonesByLowerName.set(lower, skeletonBone);
          }
        }
      }
      if (geometry !== undefined && geometry !== null) {
        const names = Object.keys(geometry.attributes);
        uvSets = Math.max(uvSets, names.filter((entry) => entry === 'uv' || /^uv\d+$/.test(entry)).length);
        vertexColors = vertexColors || names.includes('color');
        tangents = tangents || names.includes('tangent');
        let meshMorphs = 0;
        for (const entry of Object.values(geometry.morphAttributes)) {
          if (Array.isArray(entry)) meshMorphs = Math.max(meshMorphs, entry.length);
        }
        const influences = (mesh as Mesh & { morphTargetInfluences?: number[] }).morphTargetInfluences;
        if (Array.isArray(influences)) meshMorphs = Math.max(meshMorphs, influences.length);
        morphTargets += meshMorphs;
      }
    });
    bones = boneObjects.size;
    this.stats = Object.freeze({
      bones,
      skinnedMeshes,
      vertices,
      triangles,
      materials: materials.size,
      clips: this.clipNames.length,
      morphTargets,
      uvSets,
      vertexColors,
      tangents,
    });

    this.rootMotionBone = options.rootMotionBone === null ? null : this.resolveBone(options.rootMotionBone, 'character.import.rootMotionBone');
    this.rootMotionBoneName = this.rootMotionBone?.name ?? null;
    this.rootObject.updateMatrixWorld(true);
    if (this.rootMotionBone !== null) {
      this.previousRootPosition = this.rootObject.worldToLocal(this.rootMotionBone.getWorldPosition(new Vector3()));
    }
    this.removeSceneListener = this.scene.addDisposeListener(() => {
      try {
        this.dispose();
      } catch {
        // Scene disposal continues with the remaining resources.
      }
    });
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  get morphTargets(): readonly AssetMorphTargetInfo[] {
    return this.instance.morphTargets;
  }

  setPosition(x: number, y: number, z: number): this {
    this.assertAlive();
    this.instance.setPosition(x, y, z);
    return this;
  }

  setRotation(x: number, y: number, z: number): this {
    this.assertAlive();
    this.instance.setRotation(x, y, z);
    return this;
  }

  setScale(x: number, y: number, z: number): this {
    this.assertAlive();
    this.instance.setScale(x, y, z);
    return this;
  }

  setVisible(visible: boolean): this {
    this.assertAlive();
    this.instance.setVisible(visible);
    return this;
  }

  setMorphTarget(mesh: string, target: string, weight: number): this {
    this.assertAlive();
    this.instance.setMorphTarget(mesh, target, weight);
    return this;
  }

  play(clip: string | number, options?: ImportedClipPlayOptions): this {
    this.assertAlive();
    const selector = readClipSelector(clip, 'character.import.play.clip');
    const resolved = validateClipPlayOptions(options, 'character.import.play');
    if (resolved.additive) {
      return this.setLayer('additive', selector, {
        additive: true,
        loop: resolved.loop ?? 'repeat',
        speed: resolved.speed,
        weight: resolved.weight,
        fadeSeconds: resolved.fadeSeconds,
      });
    }
    this.startBase(selector, resolved, 'character.import.play.clip');
    return this;
  }

  setLayer(name: string, clip: string | number | null, options?: ImportedClipPlayOptions): this {
    this.assertAlive();
    if (typeof name !== 'string' || name.trim().length === 0) {
      throw invalid('character.import.layer.name', 'character.import.layer.name must be a non-empty string.', 'Pass a layer name such as "breathing" or "additive".');
    }
    if (clip === null || clip === undefined) {
      const existing = this.layers.get(name);
      if (existing !== undefined) {
        this.releaseAction(existing.action, existing.clip);
        this.layers.delete(name);
        this.seedEventPhases();
      }
      return this;
    }
    const selector = readClipSelector(clip, 'character.import.layer.clip');
    const resolved = validateClipPlayOptions(options, 'character.import.layer');
    const clipInfo = this.resolveClip(selector, 'character.import.layer.clip');
    if (clipInfo.name === this.baseClipName) {
      throw invalid(
        'character.import.layer.clip',
        `Clip "${clipInfo.name}" is already used by the base layer.`,
        'Use another clip for named layers.',
      );
    }
    const additive = resolved.additive;
    const sourceClip = additive ? this.additiveClipFor(clipInfo.clip) : clipInfo.clip;
    const layerClip = sourceClip.clone();
    const action = this.mixer.clipAction(layerClip);
    if (additive) action.blendMode = AdditiveAnimationBlendMode;
    const loop = resolved.loop ?? 'repeat';
    const weight = resolved.weight;
    action.reset();
    action.setLoop(THREE_LOOPS[loop], loop === 'once' ? 1 : Infinity);
    action.clampWhenFinished = loop === 'once';
    action.setEffectiveTimeScale(resolved.speed * this.playbackSpeed);
    action.setEffectiveWeight(weight);
    action.enabled = true;
    action.play();
    const existing = this.layers.get(name);
    if (existing !== undefined) {
      if (resolved.fadeSeconds > 0 && !additive && !existing.additive) {
        existing.action.enabled = true;
        action.crossFadeFrom(existing.action, resolved.fadeSeconds, false);
        this.retireAction(existing.action, existing.clip, resolved.fadeSeconds);
      } else {
        this.releaseAction(existing.action, existing.clip);
        if (resolved.fadeSeconds > 0) action.fadeIn(resolved.fadeSeconds);
      }
    } else if (resolved.fadeSeconds > 0) {
      action.fadeIn(resolved.fadeSeconds);
    }
    this.layers.set(name, {
      action,
      clip: layerClip,
      additive,
      speed: resolved.speed,
      weight,
      clipName: clipInfo.name,
      loop,
    });
    this.seedEventPhases();
    return this;
  }

  setAdditive(clip: string | number | null, weight = 1): this {
    this.assertAlive();
    if (clip === null || clip === undefined) return this.setLayer('additive', null);
    const influence = readNumber(weight, 'character.import.additive.weight', { fallback: 1, min: 0, max: 1 });
    return this.setLayer('additive', clip, {
      additive: true,
      loop: 'repeat',
      speed: 1,
      weight: influence,
      fadeSeconds: 0,
    });
  }

  setStateMachine(options: ImportedCharacterStateMachineOptions): this {
    this.assertAlive();
    const record = assertRecord(options, 'character.import.stateMachine');
    const initial = readOptionalString(record.initial, 'character.import.stateMachine.initial');
    if (initial === undefined) {
      throw invalid('character.import.stateMachine.initial', 'character.import.stateMachine.initial must be a non-empty state name.', 'Pass one of the state names.');
    }
    const statesRecord = assertRecord(record.states, 'character.import.stateMachine.states');
    const stateNames = Object.keys(statesRecord);
    if (stateNames.length === 0) {
      throw invalid('character.import.stateMachine.states', 'character.import.stateMachine.states must define at least one state.', 'Map state names to clip definitions.');
    }
    const states: Record<string, ResolvedImportedState> = {};
    for (const stateName of stateNames) {
      const statePath = `character.import.stateMachine.states.${stateName}`;
      const definition = assertRecord(statesRecord[stateName], statePath);
      const clip = readOptionalString(definition.clip, `${statePath}.clip`);
      if (clip === undefined) {
        throw invalid(`${statePath}.clip`, `${statePath}.clip must be a non-empty clip name.`, `Use one of: ${this.clipNames.join(', ') || '(none)'}.`);
      }
      this.resolveClip(clip, `${statePath}.clip`);
      const loop = readOptionalEnum<CharacterLoopMode>(definition.loop, `${statePath}.loop`, LOOP_MODES) ?? 'repeat';
      const speed = readNumber(definition.speed, `${statePath}.speed`, { fallback: 1, min: 0, max: 100 });
      states[stateName] = { clip, loop, speed };
    }
    if (states[initial] === undefined) {
      throw invalid('character.import.stateMachine.initial', `Initial state "${initial}" is not defined in states.`, `Use one of: ${stateNames.join(', ')}.`);
    }
    const rawTransitions = record.transitions === undefined ? [] : record.transitions;
    if (!Array.isArray(rawTransitions)) {
      throw invalid('character.import.stateMachine.transitions', 'character.import.stateMachine.transitions must be an array.', 'Pass transition definitions.');
    }
    const transitions: ResolvedImportedTransition[] = [];
    rawTransitions.forEach((entry, index) => {
      const path = `character.import.stateMachine.transitions[${index}]`;
      const transition = assertRecord(entry, path);
      const from = readOptionalString(transition.from, `${path}.from`);
      const to = readOptionalString(transition.to, `${path}.to`);
      if (from === undefined) throw invalid(`${path}.from`, `${path}.from must be a state name or "*".`, 'Use a state name or "*" for wildcard transitions.');
      if (from !== '*' && states[from] === undefined) throw invalid(`${path}.from`, `${path}.from state "${from}" is not defined in states.`, 'Use a defined state name or "*".');
      if (to === undefined || states[to] === undefined) throw invalid(`${path}.to`, `${path}.to must be a defined state name.`, `Use one of: ${stateNames.join(', ')}.`);
      const trigger = readOptionalString(transition.trigger, `${path}.trigger`);
      const durationSeconds = readNumber(transition.durationSeconds, `${path}.durationSeconds`, { fallback: 0.2, min: 0, max: 10 });
      transitions.push({ from, to, ...(trigger !== undefined ? { trigger } : {}), durationSeconds });
    });
    this.machine = { initial, states, transitions };
    this.machineState = initial;
    const definition = states[initial] as ResolvedImportedState;
    this.startBase(definition.clip, { loop: definition.loop, speed: definition.speed, weight: 1, fadeSeconds: this.baseAction === null ? 0 : 0.2, additive: false }, 'character.import.stateMachine.initial');
    return this;
  }

  setState(state: string): this {
    this.assertAlive();
    if (typeof state !== 'string' || state.trim().length === 0) {
      throw invalid('character.import.state', 'character.import.state must be a non-empty state or clip name.', 'Use a state or clip name.');
    }
    if (this.machine === null) {
      this.startBase(state, { loop: undefined, speed: 1, weight: 1, fadeSeconds: 0.2, additive: false }, 'character.import.state');
      return this;
    }
    const definition = this.machine.states[state];
    if (definition === undefined) {
      throw invalid('character.import.state', `State "${state}" is not defined in the active state machine.`, `Use one of: ${Object.keys(this.machine.states).join(', ')}.`);
    }
    const transition =
      this.machine.transitions.find((entry) => entry.from === this.machineState && entry.to === state) ??
      this.machine.transitions.find((entry) => entry.from === '*' && entry.to === state);
    this.machineState = state;
    this.startBase(
      definition.clip,
      { loop: definition.loop, speed: definition.speed, weight: 1, fadeSeconds: this.baseAction === null ? 0 : transition?.durationSeconds ?? 0.2, additive: false },
      'character.import.state',
    );
    return this;
  }

  trigger(trigger: string): string | null {
    this.assertAlive();
    if (typeof trigger !== 'string' || trigger.trim().length === 0) {
      throw invalid('character.import.trigger', 'character.import.trigger must be a non-empty trigger name.', 'Pass a trigger name from the state machine.');
    }
    if (this.machine === null || this.machineState === null) return null;
    const transition =
      this.machine.transitions.find((entry) => entry.from === this.machineState && entry.trigger === trigger) ??
      this.machine.transitions.find((entry) => entry.from === '*' && entry.trigger === trigger);
    if (transition === undefined) return null;
    const definition = this.machine.states[transition.to];
    if (definition === undefined) return null;
    this.machineState = transition.to;
    this.startBase(
      definition.clip,
      { loop: definition.loop, speed: definition.speed, weight: 1, fadeSeconds: this.baseAction === null ? 0 : transition.durationSeconds, additive: false },
      'character.import.state',
    );
    return transition.to;
  }

  setBlendTree(options: ImportedBlendTreeOptions | null): this {
    this.assertAlive();
    if (options === null || options === undefined) {
      this.clearBlendTree();
      this.applyConstraints();
      return this;
    }
    const record = assertRecord(options, 'character.import.blendTree');
    const parameter = readOptionalString(record.parameter, 'character.import.blendTree.parameter') ?? 'speed';
    const value = readNumber(record.value, 'character.import.blendTree.value', { fallback: 0, min: -1000, max: 1000 });
    const speed = readNumber(record.speed, 'character.import.blendTree.speed', { fallback: 1, min: 0, max: 100 });
    if (!Array.isArray(record.entries) || record.entries.length === 0) {
      throw invalid(
        'character.import.blendTree.entries',
        'character.import.blendTree.entries must be a non-empty array.',
        'Pass ordered clip entries with ascending thresholds.',
      );
    }
    const resolvedEntries: { clip: AnimationClip; clipName: string; threshold: number }[] = [];
    const usedClips = new Set<string>();
    let previousThreshold = -Infinity;
    record.entries.forEach((entry, index) => {
      const path = `character.import.blendTree.entries[${index}]`;
      const entryRecord = assertRecord(entry, path);
      const clipName = readOptionalString(entryRecord.clip, `${path}.clip`);
      if (clipName === undefined) {
        throw invalid(`${path}.clip`, `${path}.clip must be a non-empty clip name.`, `Use one of: ${this.clipNames.join(', ') || '(none)'}.`);
      }
      const clipInfo = this.resolveClip(clipName, `${path}.clip`);
      const threshold = readNumber(entryRecord.threshold, `${path}.threshold`, { min: -1000, max: 1000 });
      if (threshold <= previousThreshold) {
        throw invalid(`${path}.threshold`, `${path}.threshold must be greater than the previous threshold.`, 'Sort entries by ascending threshold.');
      }
      if (usedClips.has(clipInfo.name)) {
        throw invalid(`${path}.clip`, `Clip "${clipInfo.name}" is listed more than once in the blend tree.`, 'Use each clip once.');
      }
      usedClips.add(clipInfo.name);
      resolvedEntries.push({ clip: clipInfo.clip.clone(), clipName: clipInfo.name, threshold });
      previousThreshold = threshold;
    });
    this.restoreSecondaryRest();
    this.mixer.update(0);
    this.clearBlendTree();
    if (this.baseAction !== null && this.baseClip !== null) {
      this.releaseAction(this.baseAction, this.baseClip);
    }
    this.baseAction = null;
    this.baseClip = null;
    this.baseClipName = null;
    this.baseSpeed = 1;
    this.machine = null;
    this.machineState = null;
    const entries: ResolvedBlendEntry[] = [];
    for (const entry of resolvedEntries) {
      const action = this.mixer.clipAction(entry.clip);
      action.reset();
      action.setLoop(LoopRepeat, Infinity);
      action.clampWhenFinished = false;
      action.setEffectiveTimeScale(speed * this.playbackSpeed);
      action.setEffectiveWeight(0);
      action.enabled = true;
      action.play();
      entries.push({
        clip: entry.clip,
        clipName: entry.clipName,
        threshold: entry.threshold,
        action,
        duration: Math.max(1e-4, entry.clip.duration),
      });
    }
    this.blendTree = { parameter, value, speed, entries };
    this.applyBlendWeights();
    this.syncBlendTimes();
    this.mixer.update(0);
    this.seedEventPhases();
    this.applyConstraints();
    return this;
  }

  setBlendParameter(value: number): this {
    this.assertAlive();
    if (this.blendTree === null) {
      throw invalid(
        'character.import.blendParameter',
        'No blend tree is active on this imported character.',
        'Call setBlendTree() before setBlendParameter().',
      );
    }
    const next = readNumber(value, 'character.import.blendParameter.value', { min: -1000, max: 1000 });
    this.blendTree = { ...this.blendTree, value: next };
    this.applyBlendWeights();
    this.syncBlendTimes();
    this.mixer.update(0);
    this.applyConstraints();
    return this;
  }

  setAnimationEvents(events: readonly ImportedAnimationEvent[]): this {
    this.assertAlive();
    if (!Array.isArray(events)) {
      throw invalid('character.import.animationEvents', 'character.import.animationEvents must be an array.', 'Pass clip event definitions.');
    }
    const resolved: ImportedAnimationEvent[] = [];
    events.forEach((entry, index) => {
      const path = `character.import.animationEvents[${index}]`;
      const record = assertRecord(entry, path);
      const clip = readOptionalString(record.clip, `${path}.clip`);
      if (clip === undefined) {
        throw invalid(`${path}.clip`, `${path}.clip must be a non-empty clip name.`, `Use one of: ${this.clipNames.join(', ') || '(none)'}.`);
      }
      this.resolveClip(clip, `${path}.clip`);
      const name = readOptionalString(record.name, `${path}.name`);
      if (name === undefined) {
        throw invalid(`${path}.name`, `${path}.name must be a non-empty event name.`, 'Pass a short event name such as "footstep".');
      }
      const normalizedTime = readNumber(record.normalizedTime, `${path}.normalizedTime`, { min: 0, max: 1 });
      const payload = readOptionalString(record.payload, `${path}.payload`);
      resolved.push({
        clip,
        name,
        normalizedTime,
        ...(payload !== undefined ? { payload } : {}),
      });
    });
    this.animationEvents = resolved;
    this.seedEventPhases();
    return this;
  }

  onAnimationEvent(callback: ImportedAnimationEventCallback | null): this {
    this.assertAlive();
    if (callback === null || callback === undefined) {
      this.animationEventListener = null;
      return this;
    }
    if (typeof callback !== 'function') {
      throw invalid('character.import.animationEvent', 'character.import.animationEvent must be a function or null.', 'Pass an event callback or null.');
    }
    this.animationEventListener = callback;
    this.seedEventPhases();
    return this;
  }

  setFootPlacement(options: ImportedFootPlacementOptions | null): this {
    this.assertAlive();
    if (options === null || options === undefined) {
      this.footPlacement = null;
      this.mixer.update(0);
      this.applyConstraints();
      return this;
    }
    const record = assertRecord(options, 'character.import.footPlacement');
    const enabled = readBoolean(record.enabled, 'character.import.footPlacement.enabled', true);
    const groundHeight = readNumber(record.groundHeight, 'character.import.footPlacement.groundHeight', { fallback: 0, min: -1000, max: 1000 });
    const maxStep = readNumber(record.maxStep, 'character.import.footPlacement.maxStep', { fallback: 0.5, min: 0, max: 5 });
    const weight = readNumber(record.weight, 'character.import.footPlacement.weight', { fallback: 1, min: 0, max: 1 });
    let feet: Bone[];
    if (record.feet === undefined) {
      feet = this.detectFootBones();
    } else {
      if (!Array.isArray(record.feet)) {
        throw invalid('character.import.footPlacement.feet', 'character.import.footPlacement.feet must be an array of bone names.', 'Pass foot or ankle bone names.');
      }
      if (record.feet.length > 8) {
        throw invalid('character.import.footPlacement.feet', 'character.import.footPlacement.feet can contain at most 8 bones.', 'Remove extra foot bones.');
      }
      feet = record.feet.map((name, index) => {
        const path = `character.import.footPlacement.feet[${index}]`;
        if (typeof name !== 'string' || name.trim().length === 0) {
          throw invalid(path, `${path} must be a non-empty bone name.`, 'Use a bone name from the imported skeleton.');
        }
        return this.resolveBone(name, path);
      });
    }
    this.footPlacement = { enabled, feet, footNames: feet.map((bone) => bone.name), groundHeight, maxStep, weight };
    this.mixer.update(0);
    this.applyConstraints();
    return this;
  }

  setSecondaryMotion(options: ImportedSecondaryMotionOptions | null): this {
    this.assertAlive();
    if (options === null || options === undefined) {
      this.restoreSecondaryRest();
      this.secondaryMotion = null;
      this.mixer.update(0);
      this.applyConstraints();
      return this;
    }
    const record = assertRecord(options, 'character.import.secondaryMotion');
    const enabled = readBoolean(record.enabled, 'character.import.secondaryMotion.enabled', true);
    const stiffnessScale = readNumber(record.stiffness, 'character.import.secondaryMotion.stiffness', { fallback: 1, min: 0, max: 1 });
    const dampingScale = readNumber(record.damping, 'character.import.secondaryMotion.damping', { fallback: 1, min: 0, max: 1 });
    const intensity = readNumber(record.intensity, 'character.import.secondaryMotion.intensity', { fallback: 1, min: 0, max: 5 });
    const gravityDeg = readNumber(record.gravity, 'character.import.secondaryMotion.gravity', { fallback: 6, min: 0, max: 45 });
    const specs: SwayChainSpec[] = [];
    if (record.chains === undefined) {
      specs.push(...this.autoSwayChainSpecs());
    } else {
      if (!Array.isArray(record.chains)) {
        throw invalid('character.import.secondaryMotion.chains', 'character.import.secondaryMotion.chains must be an array of chain definitions.', 'Pass chain definitions or omit chains.');
      }
      if (record.chains.length > 16) {
        throw invalid('character.import.secondaryMotion.chains', 'character.import.secondaryMotion.chains can contain at most 16 chains.', 'Remove extra chains.');
      }
      record.chains.forEach((entry, index) => {
        const path = `character.import.secondaryMotion.chains[${index}]`;
        const chainRecord = assertRecord(entry, path);
        const boneName = readOptionalString(chainRecord.bone, `${path}.bone`);
        if (boneName === undefined) {
          throw invalid(`${path}.bone`, `${path}.bone must be a non-empty bone name.`, 'Pass the base bone name of the chain.');
        }
        const bone = this.resolveBone(boneName, `${path}.bone`);
        const chainLength = readNumber(chainRecord.chainLength, `${path}.chainLength`, { fallback: 2, min: 1, max: 8, integer: true });
        const stiffness = readNumber(chainRecord.stiffness, `${path}.stiffness`, { fallback: 0.35, min: 0, max: 1 });
        const damping = readNumber(chainRecord.damping, `${path}.damping`, { fallback: 0.2, min: 0, max: 1 });
        const maxAngle = readNumber(chainRecord.maxAngle, `${path}.maxAngle`, { fallback: 20, min: 0, max: 90 });
        const weight = readNumber(chainRecord.weight, `${path}.weight`, { fallback: 1, min: 0, max: 1 });
        specs.push({ bone, chainLength, stiffness, damping, maxAngle, weight });
      });
    }
    this.restoreSecondaryRest();
    this.secondaryMotion = null;
    this.mixer.update(0);
    const chains: ResolvedSwayChain[] = [];
    for (const spec of specs.slice(0, 16)) {
      const bones: Bone[] = [spec.bone];
      let current: Object3D = spec.bone;
      while (bones.length <= spec.chainLength) {
        const next = current.children.find((child): child is Bone => child instanceof Bone);
        if (next === undefined) break;
        bones.push(next);
        current = next;
      }
      chains.push({
        baseName: spec.bone.name,
        bones,
        restQuaternions: bones.map((bone) => bone.quaternion.clone()),
        stiffness: clamp(spec.stiffness * stiffnessScale, 0, 1),
        damping: clamp(spec.damping * dampingScale, 0, 1),
        maxAngleRad: (spec.maxAngle * Math.PI) / 180,
        weight: spec.weight,
        state: { angleX: 0, angleZ: 0, velocityX: 0, velocityZ: 0 },
        anchor: new Vector3(),
        initialized: false,
      });
    }
    this.secondaryMotion = { enabled, intensity, gravityDeg, chains };
    this.rootObject.updateMatrixWorld(true);
    this.applyConstraints();
    return this;
  }

  setLookAt(target: Vec3 | null, options?: CharacterLookAtOptions): this {
    this.assertAlive();
    const record = options === undefined ? {} : assertRecord(options, 'character.import.lookAt');
    if (target === null) {
      this.lookAt = null;
      this.applyConstraints();
      return this;
    }
    const joint = readOptionalString(record.joint, 'character.import.lookAt.joint') ?? 'head';
    const bone = this.resolveBone(joint, 'character.import.lookAt.joint');
    const resolvedTarget = readVec3(target, 'character.import.lookAt.target');
    const weight = readNumber(record.weight, 'character.import.lookAt.weight', { fallback: 1, min: 0, max: 1 });
    const maxAngle = readNumber(record.maxAngle, 'character.import.lookAt.maxAngle', { fallback: 55, min: 0, max: 180 });
    this.lookAt = { bone, target: resolvedTarget, weight, maxAngle };
    this.applyConstraints();
    return this;
  }

  setIk(targets: readonly RigIkTarget[]): this {
    this.assertAlive();
    if (!Array.isArray(targets)) {
      throw invalid('character.import.ik', 'character.import.ik must be an array of IK targets.', 'Pass an array of two-bone IK targets.');
    }
    if (targets.length > 8) {
      throw invalid('character.import.ik', 'character.import.ik can contain at most 8 targets.', 'Remove extra IK targets.');
    }
    const resolved: ResolvedImportedIk[] = [];
    targets.forEach((entry, index) => {
      const path = `character.import.ik[${index}]`;
      const record = assertRecord(entry, path);
      const joint = readOptionalString(record.joint, `${path}.joint`);
      if (joint === undefined) throw invalid(`${path}.joint`, `${path}.joint must be a non-empty bone name.`, 'Pass the tip bone name of a two-bone chain.');
      const tip = this.resolveBone(joint, `${path}.joint`);
      const target = readVec3(record.target, `${path}.target`);
      const pole = record.pole === undefined ? undefined : readVec3(record.pole, `${path}.pole`);
      const weight = readNumber(record.weight, `${path}.weight`, { fallback: 1, min: 0, max: 1 });
      resolved.push({ tip, target, ...(pole !== undefined ? { pole } : {}), weight });
    });
    this.ikTargets = resolved;
    this.applyConstraints();
    return this;
  }

  setRootMotionBone(bone: string | null): this {
    this.assertAlive();
    if (bone === null) {
      this.rootMotionBone = null;
      this.rootMotionBoneName = null;
      this.previousRootPosition = null;
      return this;
    }
    const resolved = this.resolveBone(bone, 'character.import.rootMotionBone');
    this.rootMotionBone = resolved;
    this.rootMotionBoneName = resolved.name;
    this.rootObject.updateMatrixWorld(true);
    this.previousRootPosition = this.rootObject.worldToLocal(resolved.getWorldPosition(new Vector3()));
    return this;
  }

  consumeRootMotion(): Vec3 {
    this.assertAlive();
    const result: Vec3 = [this.rootMotion.x, this.rootMotion.y, this.rootMotion.z];
    this.rootMotion.set(0, 0, 0);
    return result;
  }

  pause(): this {
    this.assertAlive();
    this.pausedFlag = true;
    return this;
  }

  resume(): this {
    this.assertAlive();
    this.pausedFlag = false;
    return this;
  }

  setSpeed(speed: number): this {
    this.assertAlive();
    const value = readNumber(speed, 'character.import.speed', { min: 0, max: 100 });
    this.playbackSpeed = value;
    if (this.baseAction !== null) this.baseAction.setEffectiveTimeScale(this.baseSpeed * value);
    for (const layer of this.layers.values()) layer.action.setEffectiveTimeScale(layer.speed * value);
    if (this.blendTree !== null) {
      for (const entry of this.blendTree.entries) {
        entry.action.setEffectiveTimeScale(this.blendTree.speed * value);
      }
    }
    return this;
  }

  setTime(seconds: number): this {
    this.assertAlive();
    const value = readNumber(seconds, 'character.import.setTime.seconds', { min: 0, max: 3600 });
    if (this.baseAction !== null) {
      const duration = this.baseClip?.duration ?? 0;
      this.baseAction.time = duration > 0 ? Math.min(value, duration) : 0;
    }
    for (const layer of this.layers.values()) {
      const duration = layer.clip.duration;
      layer.action.time = duration > 0 ? Math.min(value, duration) : 0;
    }
    if (this.blendTree !== null) {
      const mix = this.blendMix(this.blendTree);
      const primary = mix.primary;
      const clamped = Math.min(value, primary.duration);
      primary.action.time = clamped;
      this.syncBlendTimes(clamped / primary.duration);
    }
    this.restoreSecondaryRest();
    this.mixer.update(0);
    this.applyConstraints();
    this.syncRootMotion();
    this.seedEventPhases();
    if (this.secondaryMotion !== null) {
      for (const chain of this.secondaryMotion.chains) {
        chain.initialized = false;
        chain.state.velocityX = 0;
        chain.state.velocityZ = 0;
      }
    }
    return this;
  }

  update(deltaSeconds: number): this {
    this.assertAlive();
    const delta = readNumber(deltaSeconds, 'character.import.update.deltaSeconds', { min: 0, max: 3600 });
    const secondary = this.secondaryMotion;
    if (!this.pausedFlag) {
      if (secondary !== null) this.restoreSecondaryRest();
      this.mixer.update(delta);
      this.flushCleanup(delta);
      this.syncBlendTimes();
      this.fireAnimationEvents();
    }
    this.applyConstraints();
    if (!this.pausedFlag && secondary !== null && secondary.enabled) this.applySecondaryMotion(delta, secondary);
    this.captureRootMotion();
    return this;
  }

  snapshot(): ImportedCharacterSnapshot {
    const layers: Record<string, { readonly clip: string | null; readonly weight: number; readonly additive: boolean }> = {};
    const additiveLayers: string[] = [];
    for (const [name, layer] of this.layers) {
      layers[name] = {
        clip: layer.clipName,
        weight: layer.action.getEffectiveWeight(),
        additive: layer.additive,
      };
      if (layer.additive) additiveLayers.push(name);
    }
    return {
      id: this.id,
      name: this.name,
      assetId: this.assetId,
      sceneId: this.scene.id,
      disposed: this.disposedFlag,
      stats: { ...this.stats },
      clip: this.baseClipName,
      time: this.baseAction?.time ?? 0,
      speed: this.playbackSpeed,
      paused: this.pausedFlag,
      additiveLayers,
      machineState: this.machineState,
      layers,
      hasLookAt: this.lookAt !== null,
      ikTargets: this.ikTargets.length,
      rootMotion: [this.rootMotion.x, this.rootMotion.y, this.rootMotion.z],
      rootMotionBone: this.rootMotionBoneName,
      morphTargets: this.instance.morphTargets,
      blendTree: this.blendTreeSnapshot(),
      animationEvents: this.animationEvents.map((event) => ({ ...event })),
      footPlacement:
        this.footPlacement === null
          ? null
          : {
              enabled: this.footPlacement.enabled,
              feet: this.footPlacement.footNames.slice(),
              groundHeight: this.footPlacement.groundHeight,
              maxStep: this.footPlacement.maxStep,
              weight: this.footPlacement.weight,
            },
      secondaryMotion:
        this.secondaryMotion === null
          ? null
          : {
              enabled: this.secondaryMotion.enabled,
              intensity: this.secondaryMotion.intensity,
              gravity: this.secondaryMotion.gravityDeg,
              chains: this.secondaryMotion.chains.map((chain) => ({
                bone: chain.baseName,
                bones: chain.bones.map((bone) => bone.name),
                angleX: MathUtils.radToDeg(chain.state.angleX),
                angleZ: MathUtils.radToDeg(chain.state.angleZ),
                maxAngle: MathUtils.radToDeg(chain.maxAngleRad),
                weight: chain.weight,
                stiffness: chain.stiffness,
                damping: chain.damping,
              })),
            },
      position: [this.object.position.x, this.object.position.y, this.object.position.z],
      rotation: [
        MathUtils.radToDeg(this.object.rotation.x),
        MathUtils.radToDeg(this.object.rotation.y),
        MathUtils.radToDeg(this.object.rotation.z),
      ],
      visible: this.object.visible,
    };
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    this.removeSceneListener();
    try {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.nativeRoot);
    } catch {
      // Mixer cleanup must not stop instance release.
    }
    this.baseAction = null;
    this.baseClip = null;
    this.blendTree = null;
    this.animationEvents = [];
    this.animationEventListener = null;
    this.previousEventPhases.clear();
    this.footPlacement = null;
    this.secondaryMotion = null;
    this.pendingCleanup.length = 0;
    this.layers.clear();
    this.additiveCache.clear();
    this.onDispose(this);
    if (!this.instance.disposed) {
      this.instance.dispose();
    }
  }

  private startBase(
    selector: string | number,
    options: ResolvedClipPlayOptions,
    path: string,
  ): void {
    const clipInfo = this.resolveClip(selector, path);
    this.clearBlendTree();
    const baseClip = clipInfo.clip.clone();
    const action = this.mixer.clipAction(baseClip);
    const loop = options.loop ?? 'repeat';
    const previous = this.baseAction;
    const previousClip = this.baseClip;
    this.baseSpeed = options.speed;
    action.reset();
    action.setLoop(THREE_LOOPS[loop], loop === 'once' ? 1 : Infinity);
    action.clampWhenFinished = loop === 'once';
    action.setEffectiveTimeScale(options.speed * this.playbackSpeed);
    action.setEffectiveWeight(options.weight);
    action.enabled = true;
    action.play();
    if (previous !== null && previousClip !== null) {
      if (options.fadeSeconds > 0) {
        previous.enabled = true;
        action.crossFadeFrom(previous, options.fadeSeconds, false);
        this.retireAction(previous, previousClip, options.fadeSeconds);
      } else {
        this.releaseAction(previous, previousClip);
      }
    }
    this.baseAction = action;
    this.baseClip = baseClip;
    this.baseClipName = clipInfo.name;
    this.baseLoop = loop;
    this.seedEventPhases();
  }

  private resolveClip(
    selector: string | number,
    path: string,
  ): { readonly clip: AnimationClip; readonly name: string } {
    const resolved = this.instance.resolveNativeAnimationClip(selector);
    if (resolved === null) {
      throw invalid(
        path,
        `Animation clip "${String(selector)}" does not exist.`,
        `Use a clip name or index. Available clips: ${this.clipNames.join(', ') || '(none)'}.`,
      );
    }
    return resolved;
  }

  private additiveClipFor(clip: AnimationClip): AnimationClip {
    const key = clip.uuid.length > 0 ? clip.uuid : clip.name;
    const existing = this.additiveCache.get(key);
    if (existing !== undefined) return existing;
    const additive = AnimationUtils.makeClipAdditive(clip.clone(), 0);
    additive.name = `${clip.name || 'clip'}-additive`;
    this.additiveCache.set(key, additive);
    return additive;
  }

  private resolveBone(name: string, path: string): Bone {
    if (typeof name !== 'string' || name.trim().length === 0) {
      throw invalid(path, `${path} must be a non-empty bone name.`, 'Use a bone name from the imported skeleton.');
    }
    const exact = this.bonesByName.get(name);
    if (exact !== undefined) return exact;
    const lower = this.bonesByLowerName.get(name.toLowerCase());
    if (lower !== undefined) return lower;
    const names = [...this.bonesByName.keys()];
    throw invalid(
      path,
      `Bone "${name}" does not exist in the imported skeleton.`,
      `Use one of ${names.slice(0, 12).join(', ')}${names.length > 12 ? ', ...' : ''} or omit the option.`,
    );
  }

  private blendMix(tree: ResolvedBlendTree): { readonly primary: ResolvedBlendEntry; readonly secondary: ResolvedBlendEntry | null; readonly blend: number } {
    const entries = tree.entries;
    const first = entries[0] as ResolvedBlendEntry;
    const last = entries[entries.length - 1] as ResolvedBlendEntry;
    if (entries.length === 1 || tree.value <= first.threshold) return { primary: first, secondary: null, blend: 0 };
    if (tree.value >= last.threshold) return { primary: last, secondary: null, blend: 0 };
    for (let index = 0; index < entries.length - 1; index += 1) {
      const lower = entries[index] as ResolvedBlendEntry;
      const upper = entries[index + 1] as ResolvedBlendEntry;
      if (tree.value >= lower.threshold && tree.value < upper.threshold) {
        return { primary: lower, secondary: upper, blend: (tree.value - lower.threshold) / (upper.threshold - lower.threshold) };
      }
    }
    return { primary: last, secondary: null, blend: 0 };
  }

  private blendTreeSnapshot(): ImportedCharacterSnapshot['blendTree'] {
    const tree = this.blendTree;
    if (tree === null) return null;
    const mix = this.blendMix(tree);
    const weights: Record<string, number> = {};
    for (const entry of tree.entries) weights[entry.clipName] = 0;
    weights[mix.primary.clipName] = 1 - mix.blend;
    if (mix.secondary !== null) weights[mix.secondary.clipName] = mix.blend;
    return {
      parameter: tree.parameter,
      value: tree.value,
      entries: tree.entries.map((entry) => ({ clip: entry.clipName, threshold: entry.threshold })),
      weights,
    };
  }

  private applyBlendWeights(): void {
    if (this.blendTree === null) return;
    const mix = this.blendMix(this.blendTree);
    for (const entry of this.blendTree.entries) entry.action.setEffectiveWeight(0);
    mix.primary.action.setEffectiveWeight(1 - mix.blend);
    if (mix.secondary !== null) mix.secondary.action.setEffectiveWeight(mix.blend);
  }

  private syncBlendTimes(phaseOverride?: number): void {
    const tree = this.blendTree;
    if (tree === null) return;
    const mix = this.blendMix(tree);
    const primary = mix.primary;
    const phase =
      phaseOverride ??
      (((primary.action.time % primary.duration) + primary.duration) % primary.duration) / primary.duration;
    for (const entry of tree.entries) {
      if (entry === primary) continue;
      entry.action.time = clamp(phase, 0, 1) * entry.duration;
    }
  }

  private clearBlendTree(): void {
    if (this.blendTree === null) return;
    for (const entry of this.blendTree.entries) this.releaseAction(entry.action, entry.clip);
    this.blendTree = null;
  }

  private activeClipPhases(): Map<string, number> {
    const phases = new Map<string, number>();
    if (this.baseAction !== null && this.baseClip !== null && this.baseClipName !== null) {
      const duration = this.baseClip.duration;
      phases.set(this.baseClipName, duration > 0 ? clamp(this.baseAction.time / duration, 0, 1) : 0);
    }
    for (const layer of this.layers.values()) {
      const duration = layer.clip.duration;
      phases.set(layer.clipName, duration > 0 ? clamp(layer.action.time / duration, 0, 1) : 0);
    }
    if (this.blendTree !== null) {
      const mix = this.blendMix(this.blendTree);
      const primary = mix.primary;
      const phase = (((primary.action.time % primary.duration) + primary.duration) % primary.duration) / primary.duration;
      for (const entry of this.blendTree.entries) phases.set(entry.clipName, phase);
    }
    return phases;
  }

  private seedEventPhases(): void {
    this.previousEventPhases.clear();
    for (const [clipName, phase] of this.activeClipPhases()) this.previousEventPhases.set(clipName, phase);
  }

  private loopForClip(clipName: string): CharacterLoopMode {
    if (this.baseClipName === clipName) return this.baseLoop;
    for (const layer of this.layers.values()) {
      if (layer.clipName === clipName) return layer.loop;
    }
    return 'repeat';
  }

  private fireAnimationEvents(): void {
    const listener = this.animationEventListener;
    if (listener === null || this.animationEvents.length === 0) {
      this.seedEventPhases();
      return;
    }
    const current = this.activeClipPhases();
    const fired: ImportedAnimationEvent[] = [];
    for (const [clipName, phase] of current) {
      const previous = this.previousEventPhases.get(clipName);
      if (previous === undefined || Math.abs(phase - previous) < 1e-9) continue;
      const loop = this.loopForClip(clipName);
      for (const event of this.animationEvents) {
        if (event.clip !== clipName) continue;
        const t = event.normalizedTime;
        let crossed = false;
        if (phase > previous) crossed = t > previous && t <= phase;
        else if (loop === 'repeat') crossed = t > previous || t <= phase;
        if (crossed) fired.push(event);
      }
    }
    this.previousEventPhases.clear();
    for (const [clipName, phase] of current) this.previousEventPhases.set(clipName, phase);
    for (const event of fired) listener(event);
  }

  private detectFootBones(): Bone[] {
    const found: Bone[] = [];
    for (const [lower, bone] of this.bonesByLowerName) {
      if (lower.includes('foot') || lower.includes('ankle')) found.push(bone);
    }
    return found.sort((a, b) => a.name.localeCompare(b.name));
  }

  private applyFootPlacement(): void {
    const placement = this.footPlacement;
    if (placement === null || placement.feet.length === 0) return;
    this.rootObject.updateMatrixWorld(true);
    for (const foot of placement.feet) {
      const world = foot.getWorldPosition(new Vector3());
      const local = this.rootObject.worldToLocal(world);
      if (local.y >= placement.groundHeight) continue;
      const lift = Math.min(placement.maxStep, placement.groundHeight - local.y) * placement.weight;
      if (lift <= 1e-6) continue;
      this.solveTwoBone({ tip: foot, target: [local.x, local.y + lift, local.z], weight: 1 });
    }
  }

  private autoSwayChainSpecs(): SwayChainSpec[] {
    const specs: SwayChainSpec[] = [];
    for (const bone of this.bonesByLowerName.values()) {
      if (!isSwayBoneName(bone.name)) continue;
      const parent = bone.parent;
      if (parent instanceof Bone && isSwayBoneName(parent.name)) continue;
      specs.push({ bone, chainLength: 2, stiffness: 0.35, damping: 0.2, maxAngle: 20, weight: 1 });
      if (specs.length >= 16) break;
    }
    return specs;
  }

  private restoreSecondaryRest(): void {
    const motion = this.secondaryMotion;
    if (motion === null) return;
    for (const chain of motion.chains) {
      for (let index = 0; index < chain.bones.length; index += 1) {
        const bone = chain.bones[index] as Bone;
        const rest = chain.restQuaternions[index] as Quaternion;
        bone.quaternion.copy(rest);
      }
    }
  }

  private applySecondaryMotion(delta: number, motion: ResolvedSecondaryMotion): void {
    if (motion.chains.length === 0) return;
    this.rootObject.updateMatrixWorld(true);
    const dt = clamp(delta, 0, 0.1);
    for (const chain of motion.chains) {
      const baseBone = chain.bones[0] as Bone;
      const world = baseBone.getWorldPosition(new Vector3());
      if (!chain.initialized) {
        chain.anchor.copy(world);
        chain.initialized = true;
      }
      let velocityX = 0;
      let velocityZ = 0;
      if (dt > 1e-5) {
        velocityX = (world.x - chain.anchor.x) / dt;
        velocityZ = (world.z - chain.anchor.z) / dt;
      }
      chain.anchor.copy(world);
      const maxAngle = chain.maxAngleRad;
      const targetX = clamp(-velocityZ * 0.05 * motion.intensity, -maxAngle, maxAngle);
      const targetZ = clamp(velocityX * 0.05 * motion.intensity, -maxAngle, maxAngle);
      const omega = 4 + chain.stiffness * 16;
      const damping = Math.max(0.1, chain.damping) * 2 * omega * 1.5;
      const steps = dt > 1e-5 ? Math.max(1, Math.ceil(dt / (1 / 60))) : 0;
      const step = steps > 0 ? dt / steps : 0;
      for (let index = 0; index < steps; index += 1) {
        const accelX = (targetX - chain.state.angleX) * omega * omega - chain.state.velocityX * damping;
        const accelZ = (targetZ - chain.state.angleZ) * omega * omega - chain.state.velocityZ * damping;
        chain.state.velocityX += accelX * step;
        chain.state.velocityZ += accelZ * step;
        chain.state.angleX = clamp(chain.state.angleX + chain.state.velocityX * step, -maxAngle, maxAngle);
        chain.state.angleZ = clamp(chain.state.angleZ + chain.state.velocityZ * step, -maxAngle, maxAngle);
      }
      const gravityRad = (motion.gravityDeg * Math.PI) / 180;
      const count = chain.bones.length;
      for (let index = 0; index < count; index += 1) {
        const bone = chain.bones[index] as Bone;
        const fraction = ((index + 1) / count) * chain.weight;
        const rotX = (chain.state.angleX + gravityRad) * fraction;
        const rotZ = chain.state.angleZ * fraction;
        if (Math.abs(rotX) < 1e-7 && Math.abs(rotZ) < 1e-7) continue;
        const offset = new Quaternion().setFromAxisAngle(X_AXIS, rotX);
        offset.multiply(new Quaternion().setFromAxisAngle(Z_AXIS, rotZ));
        bone.quaternion.multiply(offset);
      }
    }
    this.rootObject.updateMatrixWorld(true);
  }

  private applyConstraints(): void {
    this.rootObject.updateMatrixWorld(true);
    if (this.footPlacement !== null && this.footPlacement.enabled) this.applyFootPlacement();
    if (this.lookAt !== null) this.applyLookAt(this.lookAt);
    for (const target of this.ikTargets) this.solveTwoBone(target);
    this.rootObject.updateMatrixWorld(true);
  }

  private applyLookAt(config: ResolvedImportedLookAt): void {
    const rootObject = this.rootObject;
    const targetWorld = rootObject.localToWorld(new Vector3(...config.target));
    const headWorldPosition = config.bone.getWorldPosition(new Vector3());
    const toTarget = targetWorld.clone().sub(headWorldPosition);
    if (toTarget.lengthSq() < 1e-8) return;
    toTarget.normalize();
    const worldQuat = config.bone.getWorldQuaternion(new Quaternion());
    const forward = new Vector3(0, 0, 1).applyQuaternion(worldQuat).normalize();
    const dot = clamp(forward.dot(toTarget), -1, 1);
    const angle = Math.acos(dot);
    if (angle < 1e-4) return;
    const maxRadians = (config.maxAngle * Math.PI) / 180;
    const limited = Math.min(angle, maxRadians) * config.weight;
    if (limited <= 0) return;
    const axis = new Vector3().crossVectors(forward, toTarget);
    if (axis.lengthSq() < 1e-8) axis.set(0, 1, 0);
    axis.normalize();

    const ancestors: Bone[] = [];
    let parent = config.bone.parent;
    while (parent instanceof Bone && ancestors.length < 2) {
      const lower = parent.name.toLowerCase();
      if (lower.includes('neck') || lower.includes('chest')) ancestors.push(parent);
      parent = parent.parent;
    }
    ancestors.reverse();
    const parts: { readonly bone: Bone; readonly fraction: number }[] = [];
    if (ancestors.length > 0) {
      const ancestorFraction = Math.min(0.22, 0.42 / ancestors.length);
      for (const ancestor of ancestors) parts.push({ bone: ancestor, fraction: ancestorFraction });
      parts.push({ bone: config.bone, fraction: 1 - ancestorFraction * ancestors.length });
    } else {
      parts.push({ bone: config.bone, fraction: 1 });
    }
    for (const part of parts) {
      const delta = new Quaternion().setFromAxisAngle(axis, limited * part.fraction);
      rotateBoneWorld(rootObject, part.bone, delta);
    }
  }

  private solveTwoBone(target: ResolvedImportedIk): void {
    const tip = target.tip;
    if (!(tip.parent instanceof Bone)) return;
    const mid = tip.parent;
    if (!(mid.parent instanceof Bone)) return;
    const upper = mid.parent;
    const rootObject = this.rootObject;
    rootObject.updateMatrixWorld(true);

    const targetWorld = rootObject.localToWorld(new Vector3(...target.target));
    const rootWorldQuat = rootObject.getWorldQuaternion(new Quaternion());
    const start = upper.getWorldPosition(new Vector3());
    const midCurrent = mid.getWorldPosition(new Vector3());
    const tipCurrent = tip.getWorldPosition(new Vector3());
    const upperLength = start.distanceTo(midCurrent);
    const lowerLength = midCurrent.distanceTo(tipCurrent);
    if (upperLength < 1e-5 || lowerLength < 1e-5) return;

    const toTarget = targetWorld.clone().sub(start);
    const distance = toTarget.length();
    const direction = distance > 1e-6 ? toTarget.clone().multiplyScalar(1 / distance) : new Vector3(0, 0, 1);
    const reachable = clamp(distance, Math.abs(upperLength - lowerLength) + 1e-4, upperLength + lowerLength - 1e-4);
    const cosAngle = clamp(
      (upperLength * upperLength + reachable * reachable - lowerLength * lowerLength) / (2 * upperLength * reachable),
      -1,
      1,
    );
    const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

    let poleVector: Vector3;
    if (target.pole !== undefined) {
      poleVector = new Vector3(...target.pole).applyQuaternion(rootWorldQuat);
    } else {
      poleVector = midCurrent.clone().sub(start);
    }
    let bend = poleVector.clone().sub(direction.clone().multiplyScalar(poleVector.dot(direction)));
    if (bend.lengthSq() < 1e-6) {
      bend = new Vector3().crossVectors(direction, new Vector3(0, 1, 0));
      if (bend.lengthSq() < 1e-6) bend.set(1, 0, 0);
    }
    bend.normalize();
    const jointWorld = start
      .clone()
      .add(direction.clone().multiplyScalar(upperLength * cosAngle))
      .add(bend.clone().multiplyScalar(upperLength * sinAngle));

    const originalUpper = upper.quaternion.clone();
    const originalMid = mid.quaternion.clone();

    const upperCurrentDir = midCurrent.clone().sub(start).normalize();
    const upperDesiredDir = jointWorld.clone().sub(start).normalize();
    const upperDelta = new Quaternion().setFromUnitVectors(upperCurrentDir, upperDesiredDir);
    rotateBoneWorld(rootObject, upper, upperDelta);

    const midAfter = mid.getWorldPosition(new Vector3());
    const tipAfter = tip.getWorldPosition(new Vector3());
    const lowerCurrentDir = tipAfter.clone().sub(midAfter);
    const lowerDesiredDir = targetWorld.clone().sub(midAfter);
    if (lowerCurrentDir.lengthSq() > 1e-10 && lowerDesiredDir.lengthSq() > 1e-10) {
      lowerCurrentDir.normalize();
      lowerDesiredDir.normalize();
      const lowerDelta = new Quaternion().setFromUnitVectors(lowerCurrentDir, lowerDesiredDir);
      rotateBoneWorld(rootObject, mid, lowerDelta);
    }

    const solvedUpper = upper.quaternion.clone();
    const solvedMid = mid.quaternion.clone();
    const weight = clamp(target.weight, 0, 1);
    if (weight < 1) {
      upper.quaternion.copy(originalUpper).slerp(solvedUpper, weight);
      mid.quaternion.copy(originalMid).slerp(solvedMid, weight);
    }
    rootObject.updateMatrixWorld(true);
  }

  private releaseAction(action: AnimationAction, clip: AnimationClip): void {
    try {
      action.stop();
      this.mixer.uncacheClip(clip);
    } catch {
      // Retired actions must not stop playback changes.
    }
  }

  private retireAction(action: AnimationAction, clip: AnimationClip, fadeSeconds: number): void {
    if (fadeSeconds > 0) this.pendingCleanup.push({ action, clip, remaining: fadeSeconds });
    else this.releaseAction(action, clip);
  }

  private flushCleanup(deltaSeconds: number): void {
    for (let index = this.pendingCleanup.length - 1; index >= 0; index -= 1) {
      const pending = this.pendingCleanup[index] as PendingActionCleanup;
      pending.remaining -= deltaSeconds;
      if (pending.remaining <= 0) {
        this.pendingCleanup.splice(index, 1);
        this.releaseAction(pending.action, pending.clip);
      }
    }
  }

  private syncRootMotion(): void {
    const bone = this.rootMotionBone;
    if (bone === null) return;
    this.rootObject.updateMatrixWorld(true);
    const world = bone.getWorldPosition(new Vector3());
    this.previousRootPosition = this.rootObject.worldToLocal(world);
  }

  private captureRootMotion(): void {
    const bone = this.rootMotionBone;
    if (bone === null) return;
    this.rootObject.updateMatrixWorld(true);
    const world = bone.getWorldPosition(new Vector3());
    const local = this.rootObject.worldToLocal(world);
    const previous = this.previousRootPosition;
    if (previous !== null) {
      this.rootMotion.x += local.x - previous.x;
      this.rootMotion.y += local.y - previous.y;
      this.rootMotion.z += local.z - previous.z;
    }
    this.previousRootPosition = local;
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This imported character is disposed.', {
        hint: 'Import the asset again with nx.characters.importAsset().',
      });
    }
    if (this.isEngineDisposed() || this.instance.disposed) {
      throw new NexusError('DISPOSED', 'This imported character is disposed.', {
        hint: 'Import the asset again with nx.characters.importAsset().',
      });
    }
    if (this.scene.disposed) {
      throw new NexusError('SCENE_DISPOSED', 'This scene is disposed.', {
        hint: 'Create a new scene with nx.scenes.create().',
      });
    }
  }
}
