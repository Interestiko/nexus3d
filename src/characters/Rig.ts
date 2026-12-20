import { Bone, Euler, Quaternion, Vector3 } from 'three';
import type { Group } from 'three';
import { NexusError } from '../core/errors.js';
import {
  assertRecord,
  invalid,
  readBoolean,
  readEnum,
  readNumber,
  readOptionalEnum,
  readOptionalString,
  readString,
  readVec3,
} from '../core/readers.js';
import type { Vec3 } from '../core/types.js';
import {
  addRot,
  createPoseFrame,
  type ClipLibrary,
  type ClipSpec,
  type PoseFrame,
  type RestPose,
} from './clips.js';
import type { FootTarget, SecondaryChain } from './modelTypes.js';
import type {
  CharacterAnimatorSnapshot,
  CharacterLoopMode,
  CharacterLookAtOptions,
  CharacterPlayOptions,
  CharacterState,
  CharacterStateDefinition,
  CharacterStateMachineOptions,
  CharacterTransitionDefinition,
  NexusRig,
  NexusRigAnimator,
  RigIkTarget,
  RigSnapshot,
} from './types.js';

const ALL_STATES: readonly CharacterState[] = [
  'idle',
  'walk',
  'run',
  'turn',
  'reach',
  'attack',
  'hit',
  'fall',
  'stalk',
  'lunge',
  'roar',
];

const LOOP_MODES: readonly CharacterLoopMode[] = ['once', 'repeat', 'pingpong'];

interface ActionState {
  readonly spec: ClipSpec;
  time: number;
  speed: number;
  readonly loop: CharacterLoopMode;
  weight: number;
  finished: boolean;
  direction: 1 | -1;
}

interface AdditiveState {
  readonly spec: ClipSpec;
  time: number;
  speed: number;
  readonly loop: CharacterLoopMode;
  weight: number;
  finished: boolean;
  direction: 1 | -1;
}

interface ResolvedTransition extends CharacterTransitionDefinition {
  readonly durationSeconds: number;
}

interface ResolvedMachine {
  readonly initial: CharacterState;
  readonly states: Partial<Record<CharacterState, Required<CharacterStateDefinition>>>;
  readonly transitions: readonly ResolvedTransition[];
}

interface ResolvedLookAt {
  readonly joint: string;
  readonly target: Vec3;
  readonly weight: number;
  readonly maxAngle: number;
}

interface ResolvedIk {
  readonly joint: string;
  readonly target: Vec3;
  readonly pole?: Vec3;
  readonly weight: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smooth(value: number): number {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function blendFrames(
  from: PoseFrame,
  to: PoseFrame,
  t: number,
  rest: RestPose,
): PoseFrame {
  const frame = createPoseFrame();
  const quatJoints = new Set<string>([...from.quats.keys(), ...to.quats.keys()]);
  for (const joint of quatJoints) {
    const restQuat = rest.quats.get(joint);
    const a = from.quats.get(joint) ?? restQuat;
    const b = to.quats.get(joint) ?? restQuat;
    if (a !== undefined && b !== undefined) {
      frame.quats.set(joint, a.clone().slerp(b, t));
    }
  }
  const positionJoints = new Set<string>([...from.positions.keys(), ...to.positions.keys()]);
  for (const joint of positionJoints) {
    const restPosition = rest.positions.get(joint);
    const a = from.positions.get(joint) ?? restPosition;
    const b = to.positions.get(joint) ?? restPosition;
    if (a !== undefined && b !== undefined) {
      frame.positions.set(joint, a.clone().lerp(b, t));
    }
  }
  return frame;
}

/** @internal Public rig implementation over a Three.js bone hierarchy. */
export class RigImpl implements NexusRig {
  readonly jointNames: readonly string[];
  readonly rootObject: Group;
  readonly bones: readonly Bone[];
  readonly rest: RestPose;
  private readonly boneByName: ReadonlyMap<string, Bone>;

  constructor(rootObject: Group, bones: readonly Bone[]) {
    this.rootObject = rootObject;
    this.bones = bones;
    this.jointNames = Object.freeze(bones.map((bone) => bone.name));
    const byName = new Map<string, Bone>();
    const restQuats = new Map<string, Quaternion>();
    const restPositions = new Map<string, Vector3>();
    const restScales = new Map<string, Vector3>();
    for (const bone of bones) {
      byName.set(bone.name, bone);
      restQuats.set(bone.name, bone.quaternion.clone());
      restPositions.set(bone.name, bone.position.clone());
      restScales.set(bone.name, bone.scale.clone());
    }
    this.boneByName = byName;
    this.rest = {
      quats: restQuats,
      positions: restPositions,
      scales: restScales,
    };
  }

  getJointPosition(joint: string): Vec3 {
    const bone = this.requireJoint(joint, 'rig.joint');
    this.rootObject.updateMatrixWorld(true);
    const world = bone.getWorldPosition(new Vector3());
    const local = this.rootObject.worldToLocal(world);
    return [local.x, local.y, local.z];
  }

  setJointRotation(joint: string, x: number, y: number, z: number): this {
    const bone = this.requireJoint(joint, 'rig.joint');
    const rx = readNumber(x, 'rig.rotation.x');
    const ry = readNumber(y, 'rig.rotation.y');
    const rz = readNumber(z, 'rig.rotation.z');
    const restQ = this.rest.quats.get(joint) ?? new Quaternion();
    const delta = new Quaternion().setFromEuler(
      new Euler((rx * Math.PI) / 180, (ry * Math.PI) / 180, (rz * Math.PI) / 180, 'XYZ'),
    );
    bone.quaternion.copy(restQ).multiply(delta);
    this.rootObject.updateMatrixWorld(true);
    return this;
  }

  resetPose(): this {
    for (const bone of this.bones) {
      const restQ = this.rest.quats.get(bone.name);
      const restP = this.rest.positions.get(bone.name);
      const restS = this.rest.scales.get(bone.name);
      if (restQ !== undefined) bone.quaternion.copy(restQ);
      if (restP !== undefined) bone.position.copy(restP);
      if (restS !== undefined) bone.scale.copy(restS);
    }
    this.rootObject.updateMatrixWorld(true);
    return this;
  }

  snapshot(): RigSnapshot {
    const rootBone = this.bones[0];
    const position = rootBone?.position ?? new Vector3();
    const rotation = new Euler().setFromQuaternion(
      rootBone?.quaternion ?? new Quaternion(),
      'XYZ',
    );
    return {
      jointCount: this.bones.length,
      rootPosition: [position.x, position.y, position.z],
      rootRotation: [
        (rotation.x * 180) / Math.PI,
        (rotation.y * 180) / Math.PI,
        (rotation.z * 180) / Math.PI,
      ],
    };
  }

  /** @internal Finds one bone by name. */
  findBone(name: string): Bone | undefined {
    return this.boneByName.get(name);
  }

  /** @internal Returns a bone or throws INVALID_OPTION with the joint list. */
  requireJoint(joint: string, path: string): Bone {
    const bone = this.boneByName.get(joint);
    if (bone === undefined) {
      throw invalid(
        path,
        `${path} must name a joint of this character (received "${String(joint)}").`,
        `Use one of: ${this.jointNames.join(', ')}.`,
      );
    }
    return bone;
  }

  /** @internal Checks that a joint exists and returns its name. */
  requireJointName(joint: unknown, path: string): string {
    if (typeof joint !== 'string' || joint.length === 0) {
      throw invalid(
        path,
        `${path} must be a non-empty joint name.`,
        `Use one of: ${this.jointNames.join(', ')}.`,
      );
    }
    this.requireJoint(joint, path);
    return joint;
  }
}

function validateStateMachine(
  options: CharacterStateMachineOptions,
  path: string,
  clips: ReadonlyMap<CharacterState, ClipSpec>,
): ResolvedMachine {
  const record = assertRecord(options, path);
  const initial = readEnum<CharacterState>(record.initial, `${path}.initial`, ALL_STATES, 'idle');
  const statesRecord = assertRecord(record.states, `${path}.states`);
  const states: Partial<Record<CharacterState, Required<CharacterStateDefinition>>> = {};
  for (const [key, raw] of Object.entries(statesRecord)) {
    if (!ALL_STATES.includes(key as CharacterState)) {
      throw invalid(
        `${path}.states.${key}`,
        `${path}.states has unknown state "${key}".`,
        `Use state names from: ${ALL_STATES.join(', ')}.`,
      );
    }
    const stateKey = key as CharacterState;
    const stateRecord = assertRecord(raw, `${path}.states.${key}`);
    const clip = readEnum<CharacterState>(
      stateRecord.clip,
      `${path}.states.${key}.clip`,
      ALL_STATES,
      'idle',
    );
    if (!clips.has(clip)) {
      throw invalid(
        `${path}.states.${key}.clip`,
        `Clip "${clip}" is not available on this character.`,
        `Use one of: ${[...clips.keys()].join(', ')}.`,
      );
    }
    const loop =
      readOptionalEnum<CharacterLoopMode>(
        stateRecord.loop,
        `${path}.states.${key}.loop`,
        LOOP_MODES,
      ) ??
      clips.get(clip)?.loop ??
      'repeat';
    const speed = readNumber(stateRecord.speed, `${path}.states.${key}.speed`, {
      fallback: 1,
      min: 0,
      max: 100,
    });
    states[stateKey] = { clip, loop, speed };
  }
  if (states[initial] === undefined) {
    throw invalid(
      `${path}.initial`,
      `${path}.initial state "${initial}" has no definition in states.`,
      'Add a state definition for the initial state.',
    );
  }
  if (!Array.isArray(record.transitions)) {
    throw invalid(
      `${path}.transitions`,
      `${path}.transitions must be an array.`,
      'Pass an array of transition definitions.',
    );
  }
  const transitions: ResolvedTransition[] = [];
  (record.transitions as unknown[]).forEach((raw, index) => {
    const transitionRecord = assertRecord(raw, `${path}.transitions[${index}]`);
    const fromRaw = transitionRecord.from;
    let from: CharacterState | '*';
    if (fromRaw === '*') {
      from = '*';
    } else {
      from = readEnum<CharacterState>(
        fromRaw,
        `${path}.transitions[${index}].from`,
        ALL_STATES,
        'idle',
      );
    }
    const to = readEnum<CharacterState>(
      transitionRecord.to,
      `${path}.transitions[${index}].to`,
      ALL_STATES,
      'idle',
    );
    if (states[to] === undefined) {
      throw invalid(
        `${path}.transitions[${index}].to`,
        `${path}.transitions[${index}].to state "${to}" has no definition in states.`,
        'Add a state definition for every transition target.',
      );
    }
    const trigger = readOptionalString(
      transitionRecord.trigger,
      `${path}.transitions[${index}].trigger`,
    );
    const durationSeconds = readNumber(
      transitionRecord.durationSeconds,
      `${path}.transitions[${index}].durationSeconds`,
      { fallback: 0.2, min: 0, max: 10 },
    );
    transitions.push({
      from,
      to,
      ...(trigger !== undefined ? { trigger } : {}),
      durationSeconds,
    });
  });
  return {
    initial,
    states,
    transitions,
  };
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

/** @internal Skeletal animation controller for a generated character. */
export class RigAnimatorImpl implements NexusRigAnimator {
  private readonly rig: RigImpl;
  private readonly clips: ReadonlyMap<CharacterState, ClipSpec>;
  private readonly defaultState: CharacterState;
  private readonly secondaryChains: readonly SecondaryChain[];
  private readonly footTargets: readonly FootTarget[];
  private readonly availableList: string;
  private current: ActionState | null = null;
  private previous: ActionState | null = null;
  private transitionDuration = 0;
  private transitionElapsed = 0;
  private additive: AdditiveState | null = null;
  private machine: ResolvedMachine | null = null;
  private machineState: CharacterState | null = null;
  private lookAt: ResolvedLookAt | null = null;
  private ikTargets: readonly ResolvedIk[] = [];
  private groundHeight: number | null = null;
  private readonly rootMotion = new Vector3();
  private pausedFlag = false;
  private lastSpeed = 1;
  private disposedFlag = false;

  constructor(
    rig: RigImpl,
    library: ClipLibrary,
    secondaryChains: readonly SecondaryChain[],
    footTargets: readonly FootTarget[],
  ) {
    this.rig = rig;
    this.clips = library.clips;
    this.defaultState = library.defaultState;
    this.secondaryChains = secondaryChains;
    this.footTargets = footTargets;
    this.availableList = [...library.clips.keys()].join(', ');
  }

  play(state: CharacterState, options?: CharacterPlayOptions): this {
    this.assertAlive();
    const record = options === undefined ? {} : assertRecord(options, 'character.play');
    const loop = readOptionalEnum<CharacterLoopMode>(
      record.loop,
      'character.play.loop',
      LOOP_MODES,
    );
    const speed = readNumber(record.speed, 'character.play.speed', {
      fallback: 1,
      min: 0,
      max: 100,
    });
    const weight = readNumber(record.weight, 'character.play.weight', {
      fallback: 1,
      min: 0,
      max: 1,
    });
    const fadeSeconds = readNumber(record.fadeSeconds, 'character.play.fadeSeconds', {
      fallback: 0.2,
      min: 0,
      max: 10,
    });
    const additive = readBoolean(record.additive, 'character.play.additive', false);
    const resolvedState = this.requireState(state, 'character.play');
    const spec = this.clips.get(resolvedState);
    if (spec === undefined) {
      throw invalid(
        'character.play',
        `Clip "${String(state)}" is not available.`,
        `Use one of: ${this.availableList}.`,
      );
    }
    if (additive) {
      this.additive = {
        spec,
        time: 0,
        speed,
        loop: loop ?? spec.loop,
        weight,
        finished: false,
        direction: 1,
      };
      this.applyPose();
      return this;
    }
    this.startClip(resolvedState, spec, {
      loop: loop ?? spec.loop,
      speed,
      weight,
      fadeSeconds,
    });
    if (this.machine !== null) {
      this.machineState = this.machine.states[resolvedState] !== undefined ? resolvedState : null;
    }
    return this;
  }

  setState(state: CharacterState): this {
    this.assertAlive();
    const resolved = this.requireState(state, 'character.state');
    if (this.machine === null) {
      return this.play(resolved);
    }
    const definition = this.machine.states[resolved];
    if (definition === undefined) {
      throw invalid(
        'character.state',
        `State "${resolved}" is not defined in the active state machine.`,
        `Use one of: ${Object.keys(this.machine.states).join(', ')}.`,
      );
    }
    const from = this.machineState;
    const transition =
      this.machine.transitions.find(
        (entry) => entry.from === from && entry.to === resolved,
      ) ??
      this.machine.transitions.find(
        (entry) => entry.from === '*' && entry.to === resolved,
      );
    const spec = this.clips.get(definition.clip);
    if (spec === undefined) {
      throw invalid(
        'character.state',
        `Clip "${definition.clip}" is not available.`,
        `Use one of: ${this.availableList}.`,
      );
    }
    this.machineState = resolved;
    this.startClip(resolved, spec, {
      loop: definition.loop,
      speed: definition.speed,
      weight: 1,
      fadeSeconds: this.current === null ? 0 : transition?.durationSeconds ?? 0.2,
    });
    return this;
  }

  setStateMachine(options: CharacterStateMachineOptions): this {
    this.assertAlive();
    const resolved = validateStateMachine(options, 'character.stateMachine', this.clips);
    this.machine = resolved;
    this.machineState = resolved.initial;
    const definition = resolved.states[resolved.initial];
    if (definition !== undefined) {
      const spec = this.clips.get(definition.clip);
      if (spec !== undefined) {
        this.startClip(resolved.initial, spec, {
          loop: definition.loop,
          speed: definition.speed,
          weight: 1,
          fadeSeconds: this.current === null ? 0 : 0.2,
        });
      }
    }
    return this;
  }

  trigger(trigger: string): string | null {
    this.assertAlive();
    const name = readString(trigger, 'character.trigger');
    if (this.machine === null || this.machineState === null) return null;
    const from = this.machineState;
    const exact = this.machine.transitions.find(
      (entry) => entry.from === from && entry.trigger === name,
    );
    const wildcard = this.machine.transitions.find(
      (entry) => entry.from === '*' && entry.trigger === name,
    );
    const transition = exact ?? wildcard;
    if (transition === undefined) return null;
    const definition = this.machine.states[transition.to];
    if (definition === undefined) return null;
    const spec = this.clips.get(definition.clip);
    if (spec === undefined) return null;
    this.machineState = transition.to;
    this.startClip(transition.to, spec, {
      loop: definition.loop,
      speed: definition.speed,
      weight: 1,
      fadeSeconds: this.current === null ? 0 : transition.durationSeconds,
    });
    return transition.to;
  }

  setAdditive(state: CharacterState | null, weight = 1): this {
    this.assertAlive();
    if (state === null) {
      this.additive = null;
      this.applyPose();
      return this;
    }
    const resolved = this.requireState(state, 'character.additive');
    const influence = readNumber(weight, 'character.additive.weight', {
      fallback: 1,
      min: 0,
      max: 1,
    });
    const spec = this.clips.get(resolved);
    if (spec === undefined) {
      throw invalid(
        'character.additive',
        `Clip "${String(state)}" is not available.`,
        `Use one of: ${this.availableList}.`,
      );
    }
    this.additive = {
      spec,
      time: 0,
      speed: 1,
      loop: spec.loop,
      weight: influence,
      finished: false,
      direction: 1,
    };
    this.applyPose();
    return this;
  }

  setLookAt(target: Vec3 | null, options?: CharacterLookAtOptions): this {
    this.assertAlive();
    const record = options === undefined ? {} : assertRecord(options, 'character.lookAt');
    const targetValue = target ?? record.target;
    if (targetValue === null || targetValue === undefined) {
      this.lookAt = null;
      this.applyPose();
      return this;
    }
    const jointName = readOptionalString(record.joint, 'character.lookAt.joint') ?? 'head';
    const joint = this.rig.requireJointName(jointName, 'character.lookAt.joint');
    const resolvedTarget = readVec3(targetValue, 'character.lookAt.target');
    const weight = readNumber(record.weight, 'character.lookAt.weight', {
      fallback: 1,
      min: 0,
      max: 1,
    });
    const maxAngle = readNumber(record.maxAngle, 'character.lookAt.maxAngle', {
      fallback: 55,
      min: 0,
      max: 180,
    });
    this.lookAt = { joint, target: resolvedTarget, weight, maxAngle };
    this.applyPose();
    return this;
  }

  setIk(targets: readonly RigIkTarget[]): this {
    this.assertAlive();
    if (!Array.isArray(targets)) {
      throw invalid(
        'character.ik',
        'character.ik must be an array of IK targets.',
        'Pass an array of { joint, target, pole?, weight? } entries.',
      );
    }
    const resolved: ResolvedIk[] = [];
    (targets as readonly RigIkTarget[]).forEach((raw, index) => {
      const path = `character.ik[${index}]`;
      const record = assertRecord(raw, path);
      const joint = this.rig.requireJointName(record.joint, `${path}.joint`);
      const bone = this.rig.requireJoint(joint, `${path}.joint`);
      if (
        !(bone.parent instanceof Bone) ||
        !(bone.parent.parent instanceof Bone) ||
        !(bone.parent.parent.parent instanceof Bone)
      ) {
        throw invalid(
          `${path}.joint`,
          `${path}.joint must be a limb or appendage tip joint below a body bone.`,
          'Use a tip joint such as hand.L, hand.R, foot.L, foot.R, or a creature leg tip.',
        );
      }
      const target = readVec3(record.target, `${path}.target`);
      const pole =
        record.pole === undefined ? undefined : readVec3(record.pole, `${path}.pole`);
      const weight = readNumber(record.weight, `${path}.weight`, {
        fallback: 1,
        min: 0,
        max: 1,
      });
      resolved.push({
        joint,
        target,
        ...(pole !== undefined ? { pole } : {}),
        weight,
      });
    });
    this.ikTargets = resolved;
    this.applyPose();
    return this;
  }

  setGroundHeight(height: number | null): this {
    this.assertAlive();
    if (height === null) {
      this.groundHeight = null;
      this.applyPose();
      return this;
    }
    this.groundHeight = readNumber(height, 'character.groundHeight', {
      min: -1000,
      max: 1000,
    });
    this.applyPose();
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
    const resolved = readNumber(speed, 'character.speed', { min: 0, max: 100 });
    this.lastSpeed = resolved;
    if (this.current !== null) this.current.speed = resolved;
    if (this.additive !== null) this.additive.speed = resolved;
    return this;
  }

  update(deltaSeconds: number): this {
    this.assertAlive();
    const delta = readNumber(deltaSeconds, 'character.update.deltaSeconds', {
      min: 0,
      max: 100,
    });
    if (!this.pausedFlag && delta > 0) {
      if (this.previous !== null) {
        advanceAction(this.previous, delta);
        this.transitionElapsed += delta;
        if (
          this.transitionDuration <= 0 ||
          this.transitionElapsed >= this.transitionDuration
        ) {
          this.previous = null;
        }
      }
      if (this.current !== null) {
        const action = this.current;
        let effectiveDelta = delta * action.speed;
        if (action.loop === 'once' && action.finished) {
          effectiveDelta = 0;
        } else if (action.loop === 'once' && action.spec.duration > 0) {
          effectiveDelta = Math.min(
            effectiveDelta,
            Math.max(0, action.spec.duration - action.time),
          );
        }
        if (effectiveDelta > 0) {
          const speed = action.spec.rootSpeed(this.normalizedTime(action));
          if (speed > 0) {
            this.rootMotion.z += speed * effectiveDelta;
          }
        }
        advanceAction(action, delta);
      }
      if (this.additive !== null) {
        advanceAction(this.additive, delta);
        if (this.additive.finished && this.additive.loop === 'once') {
          this.additive = null;
        }
      }
    }
    this.applyPose();
    return this;
  }

  snapshot(): CharacterAnimatorSnapshot {
    const progress =
      this.previous !== null && this.transitionDuration > 0
        ? clamp(this.transitionElapsed / this.transitionDuration, 0, 1)
        : 1;
    return {
      clip: this.current?.spec.state ?? null,
      time: this.current?.time ?? 0,
      speed: this.current?.speed ?? this.lastSpeed,
      paused: this.pausedFlag,
      additive: this.additive?.spec.state ?? null,
      additiveWeight: this.additive?.weight ?? 0,
      transitionProgress: progress,
      machineState: this.machineState,
      hasLookAt: this.lookAt !== null,
      ikTargets: this.ikTargets.length,
      rootMotion: [this.rootMotion.x, this.rootMotion.y, this.rootMotion.z],
      disposed: this.disposedFlag,
    };
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    this.current = null;
    this.previous = null;
    this.additive = null;
    this.machine = null;
    this.machineState = null;
    this.lookAt = null;
    this.ikTargets = [];
    this.groundHeight = null;
    this.rootMotion.set(0, 0, 0);
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This character animator is disposed.', {
        hint: 'Create a new character with nx.characters.createCharacter() or createCreature().',
      });
    }
  }

  private requireState(state: unknown, path: string): CharacterState {
    if (typeof state !== 'string' || !this.clips.has(state as CharacterState)) {
      throw invalid(
        path,
        `${path} must be an available animation state (received "${String(state)}").`,
        `Use one of: ${this.availableList}.`,
      );
    }
    return state as CharacterState;
  }

  private startClip(
    state: CharacterState,
    spec: ClipSpec,
    options: {
      readonly loop: CharacterLoopMode;
      readonly speed: number;
      readonly weight: number;
      readonly fadeSeconds: number;
    },
  ): void {
    const outgoing = this.current;
    if (outgoing !== null && options.fadeSeconds > 0) {
      this.previous = outgoing;
      this.transitionDuration = options.fadeSeconds;
      this.transitionElapsed = 0;
    } else {
      this.previous = null;
      this.transitionDuration = 0;
      this.transitionElapsed = 0;
    }
    this.current = {
      spec,
      time: 0,
      speed: options.speed,
      loop: options.loop,
      weight: options.weight,
      finished: false,
      direction: 1,
    };
    this.lastSpeed = options.speed;
    void state;
    this.applyPose();
  }

  private normalizedTime(action: ActionState | AdditiveState): number {
    const duration = action.spec.duration;
    if (duration <= 0) return 0;
    return clamp(action.time / duration, 0, 1);
  }

  private evaluateAction(action: ActionState | AdditiveState): PoseFrame {
    const frame = createPoseFrame();
    action.spec.evaluate(this.normalizedTime(action), frame, this.rig.rest);
    return frame;
  }

  private applyPose(): void {
    const rest = this.rig.rest;
    let frame = createPoseFrame();
    let currentFrame: PoseFrame | null = null;
    if (this.current !== null) {
      currentFrame = this.evaluateAction(this.current);
      frame = currentFrame;
    }
    if (this.previous !== null && this.transitionDuration > 0) {
      const progress = clamp(this.transitionElapsed / this.transitionDuration, 0, 1);
      const previousFrame = this.evaluateAction(this.previous);
      frame = blendFrames(previousFrame, frame, smooth(progress), rest);
      currentFrame = null;
    }
    const weight = this.current?.weight ?? 1;
    if (weight < 1 && currentFrame !== null) {
      frame = blendFrames(createPoseFrame(), frame, clamp(weight, 0, 1), rest);
    }

    if (this.additive !== null) {
      const additiveFrame = this.evaluateAction(this.additive);
      const additiveWeight = clamp(this.additive.weight, 0, 1);
      for (const [joint, additiveQuat] of additiveFrame.quats) {
        const restQuat = rest.quats.get(joint);
        if (restQuat === undefined) continue;
        const delta = restQuat.clone().invert().multiply(additiveQuat);
        const scaledDelta = new Quaternion().slerp(delta, additiveWeight);
        const base = frame.quats.get(joint) ?? restQuat;
        frame.quats.set(joint, base.clone().multiply(scaledDelta));
      }
      for (const [joint, additivePosition] of additiveFrame.positions) {
        const restPosition = rest.positions.get(joint);
        if (restPosition === undefined) continue;
        const delta = additivePosition.clone().sub(restPosition).multiplyScalar(additiveWeight);
        const base = frame.positions.get(joint) ?? restPosition;
        frame.positions.set(joint, base.clone().add(delta));
      }
    }

    if (this.secondaryChains.length > 0) {
      const state = this.current?.spec.state ?? this.defaultState;
      const movement =
        state === 'walk' || state === 'run' || state === 'stalk' || state === 'lunge'
          ? 1.15
          : state === 'idle'
            ? 0.82
            : state === 'hit' || state === 'fall'
              ? 0.45
              : 1;
      const time =
        (this.current?.time ?? 0) + (this.additive?.time ?? 0) * 0.25;
      for (const chain of this.secondaryChains) {
        const count = chain.joints.length;
        chain.joints.forEach((joint, jointIndex) => {
          const phase = time * chain.speed - jointIndex * 0.68 + chain.phase;
          const taper = 0.65 + 0.35 * (count > 1 ? jointIndex / (count - 1) : 1);
          const angle = chain.amplitudeDeg * taper * movement * Math.sin(phase);
          if (!rest.quats.has(joint)) return;
          addRot(
            frame,
            rest,
            joint,
            chain.axis === 'x' ? angle : 0,
            chain.axis === 'y' ? angle : 0,
            chain.axis === 'z' ? angle : 0,
          );
        });
      }
    }

    for (const bone of this.rig.bones) {
      const restQ = rest.quats.get(bone.name);
      const restP = rest.positions.get(bone.name);
      const restS = rest.scales.get(bone.name);
      const nextQ = frame.quats.get(bone.name) ?? restQ;
      const nextP = frame.positions.get(bone.name) ?? restP;
      if (nextQ !== undefined) bone.quaternion.copy(nextQ);
      if (nextP !== undefined) bone.position.copy(nextP);
      if (restS !== undefined) bone.scale.copy(restS);
    }
    this.rig.rootObject.updateMatrixWorld(true);

    if (this.groundHeight !== null) this.applyGrounding();

    if (this.lookAt !== null) this.applyLookAt();

    for (const target of this.ikTargets) this.solveTwoBone(target);

    this.rig.rootObject.updateMatrixWorld(true);
  }

  private applyGrounding(): void {
    const groundHeight = this.groundHeight;
    if (groundHeight === null || this.footTargets.length === 0) return;
    const rootObject = this.rig.rootObject;
    rootObject.updateMatrixWorld(true);
    let lowest = Number.POSITIVE_INFINITY;
    for (const target of this.footTargets) {
      const bone = this.rig.findBone(target.joint);
      if (bone === undefined) continue;
      const world = bone.getWorldPosition(new Vector3());
      const local = rootObject.worldToLocal(world);
      lowest = Math.min(lowest, local.y - target.restOffset);
    }
    if (!Number.isFinite(lowest)) return;
    const rootBone = this.rig.bones[0];
    if (rootBone === undefined) return;
    rootBone.position.y += groundHeight - lowest;
    rootObject.updateMatrixWorld(true);
  }

  private applyLookAt(): void {
    const config = this.lookAt;
    if (config === null) return;
    const bone = this.rig.findBone(config.joint);
    if (bone === undefined) return;
    const rootObject = this.rig.rootObject;
    rootObject.updateMatrixWorld(true);
    const targetWorld = rootObject.localToWorld(new Vector3(...config.target));
    const headWorldPosition = bone.getWorldPosition(new Vector3());
    const toTarget = targetWorld.clone().sub(headWorldPosition);
    if (toTarget.lengthSq() < 1e-8) return;
    toTarget.normalize();
    const worldQuat = bone.getWorldQuaternion(new Quaternion());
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
    let parent = bone.parent;
    while (parent instanceof Bone && ancestors.length < 2) {
      const lower = parent.name.toLowerCase();
      if (lower.includes('neck') || lower.includes('chest')) ancestors.push(parent);
      parent = parent.parent;
    }
    ancestors.reverse();
    const parts: { readonly bone: Bone; readonly fraction: number }[] = [];
    if (ancestors.length > 0) {
      const ancestorFraction = Math.min(0.22, 0.42 / ancestors.length);
      for (const ancestor of ancestors) {
        parts.push({ bone: ancestor, fraction: ancestorFraction });
      }
      parts.push({ bone, fraction: 1 - ancestorFraction * ancestors.length });
    } else {
      parts.push({ bone, fraction: 1 });
    }
    for (const part of parts) {
      const delta = new Quaternion().setFromAxisAngle(axis, limited * part.fraction);
      rotateBoneWorld(rootObject, part.bone, delta);
    }
  }

  private solveTwoBone(target: ResolvedIk): void {
    const tip = this.rig.findBone(target.joint);
    if (tip === undefined || !(tip.parent instanceof Bone)) return;
    const mid = tip.parent;
    if (!(mid.parent instanceof Bone)) return;
    const upper = mid.parent;
    const rootObject = this.rig.rootObject;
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
    const direction =
      distance > 1e-6 ? toTarget.clone().multiplyScalar(1 / distance) : new Vector3(0, 0, 1);
    const reachable = clamp(
      distance,
      Math.abs(upperLength - lowerLength) + 1e-4,
      upperLength + lowerLength - 1e-4,
    );
    const cosAngle = clamp(
      (upperLength * upperLength + reachable * reachable - lowerLength * lowerLength) /
        (2 * upperLength * reachable),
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
    let bend = poleVector
      .clone()
      .sub(direction.clone().multiplyScalar(poleVector.dot(direction)));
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
}

function advanceAction(action: ActionState | AdditiveState, delta: number): void {
  if (action.speed <= 0) return;
  const duration = action.spec.duration;
  if (action.loop === 'once') {
    if (action.finished) return;
    action.time += delta * action.speed;
    if (action.time >= duration) {
      action.time = duration;
      action.finished = true;
    }
    return;
  }
  if (action.loop === 'repeat') {
    if (duration <= 0) {
      action.time = 0;
      return;
    }
    const advanced = action.time + delta * action.speed;
    action.time = ((advanced % duration) + duration) % duration;
    return;
  }
  if (duration <= 0) {
    action.time = 0;
    return;
  }
  let remaining = delta * action.speed;
  let time = action.time;
  let direction = action.direction;
  let guard = 0;
  while (remaining > 1e-9 && guard < 1000) {
    const limit = direction > 0 ? duration - time : time;
    if (remaining < limit) {
      time += direction * remaining;
      remaining = 0;
    } else {
      remaining -= Math.max(0, limit);
      time = direction > 0 ? duration : 0;
      direction = direction > 0 ? -1 : 1;
    }
    guard += 1;
  }
  action.time = clamp(time, 0, duration);
  action.direction = direction;
}
