import type { Group } from 'three';
import type { ColorInput, Vec3 } from '../core/types.js';
import type { NexusScene } from '../scene/types.js';

/** Kind of procedurally generated articulated character. */
export type CharacterKind = 'character' | 'creature';

/** Built-in original creature presets. */
export type CreaturePreset = 'hollow-stalker' | 'mire-crawler';

/** Built-in humanoid character presets. */
export type CharacterPreset = 'scout' | 'sentinel';

/** Body build variants for procedural humanoid characters. */
export type CharacterBuild = 'slim' | 'athletic' | 'heavy';

/** Static geometry and rig facts for one generated character. */
export interface CharacterStats {
  /** Nominal character height in local units. */
  readonly height: number;
  /** Number of bones in the skeleton. */
  readonly bones: number;
  /** Number of skinned mesh parts. */
  readonly skinnedMeshes: number;
  /** Total skinned vertex count across all parts. */
  readonly vertices: number;
  /** Total skinned triangle count across all parts. */
  readonly triangles: number;
  /** Number of distinct materials used by the character. */
  readonly materials: number;
  /** Number of available skeletal animation clips. */
  readonly clips: number;
  /** True when at least one character material is textured. */
  readonly textured: boolean;
}

/** Initial placement and shadow options for a character or creature. */
export interface CharacterPlacement {
  /** Local position of the character root. Default: `[0, 0, 0]`. */
  position?: Vec3;
  /** Root rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
  /** Uniform or per-axis positive root scale. Default: 1. */
  scale?: Vec3 | number;
  /** Initial visibility. Default: true. */
  visible?: boolean;
  /** Cast shadows on every skinned mesh. Default: true. */
  castShadow?: boolean;
  /** Receive shadows on every skinned mesh. Default: true. */
  receiveShadow?: boolean;
}

/** Options for `nx.characters.createCharacter()`. */
export interface CharacterOptions {
  /** Scene that owns the generated character. */
  scene: NexusScene;
  /** Optional display name. Defaults to a generated id. */
  name?: string;
  /** Built-in humanoid preset. Default: `'scout'`. */
  preset?: CharacterPreset;
  /** Nominal height in local units. Range 1.2 to 2.6. Default: 1.8. */
  height?: number;
  /** Body build variant. Default: `'athletic'`. */
  build?: CharacterBuild;
  /** Deterministic variation seed. Integer 0 to 2147483647. Default: 1. */
  seed?: number;
  /** Skin tone. Default: `'#c48f72'`. */
  skinColor?: ColorInput;
  /** Primary clothing and armor accent color. Default: `'#34495e'`. */
  accentColor?: ColorInput;
  /** Initial placement and shadow options. */
  placement?: CharacterPlacement;
}

/** Options for `nx.characters.createCreature()`. */
export interface CreatureOptions {
  /** Scene that owns the generated creature. */
  scene: NexusScene;
  /** Optional display name. Defaults to a generated id. */
  name?: string;
  /** Original creature preset. Default: `'hollow-stalker'`. */
  preset?: CreaturePreset;
  /** Deterministic variation seed. Integer 0 to 2147483647. Default: 1. */
  seed?: number;
  /** Primary body and hide color. Default: `'#3f4a3d'`. */
  bodyColor?: ColorInput;
  /** Translucent membrane, fin, and inner tissue color. Default: `'#7a3438'`. */
  membraneColor?: ColorInput;
  /** Eye and sensory-pit glow color. Default: `'#ff9d4d'`. */
  eyeColor?: ColorInput;
  /** Initial placement and shadow options. */
  placement?: CharacterPlacement;
}

/** Target for a two-bone IK chain. */
export interface RigIkTarget {
  /** Limb tip joint, such as `hand.L`, `foot.L`, or a creature foot joint. */
  joint: string;
  /** Target position in character-local coordinates. */
  target: Vec3;
  /** Pole direction vector in character-local coordinates. */
  pole?: Vec3;
  /** Blend weight. Range 0 to 1. Default: 1. */
  weight?: number;
}

/** Options for procedural head or neck look-at behavior. */
export interface CharacterLookAtOptions {
  /** Joint that aims at the target. Default: `'head'`. */
  joint?: string;
  /** Optional target in character-local coordinates, used when the target argument of setLookAt() is null. A non-null first argument takes precedence. */
  target?: Vec3;
  /** Blend weight. Range 0 to 1. Default: 1. */
  weight?: number;
  /** Maximum turn angle in degrees. Range 0 to 180. Default: 55. */
  maxAngle?: number;
}

/** Skeletal animation state names supported across generated characters. */
export type CharacterState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'turn'
  | 'reach'
  | 'attack'
  | 'hit'
  | 'fall'
  | 'stalk'
  | 'lunge'
  | 'roar';

/** Loop behavior for a skeletal animation clip. */
export type CharacterLoopMode = 'once' | 'repeat' | 'pingpong';

/** Options for playing a skeletal clip. */
export interface CharacterPlayOptions {
  /** Playback loop mode. Defaults to the clip mode. */
  loop?: CharacterLoopMode;
  /** Playback speed multiplier. Range 0 to 100. Default: 1. */
  speed?: number;
  /** Influence weight blended with the rest pose. Range 0 to 1. Default: 1. */
  weight?: number;
  /** Crossfade duration from the current pose in seconds. Range 0 to 10. Default: 0.2. */
  fadeSeconds?: number;
  /** Play the clip as an additive overlay using speed, loop, and weight instead of as the base state. `fadeSeconds` does not apply to additive overlays. Default: false. */
  additive?: boolean;
}

/** One state of a character animation state machine. */
export interface CharacterStateDefinition {
  /** Animation clip to play for this state. */
  clip: CharacterState;
  /** Loop behavior for the state clip. Defaults to the clip mode. */
  loop?: CharacterLoopMode;
  /** Playback speed multiplier. Range 0 to 100. Default: 1. */
  speed?: number;
}

/** One transition of a character animation state machine. */
export interface CharacterTransitionDefinition {
  /** Source state, or `'*'` to match every state. */
  from: CharacterState | '*';
  /** Destination state. */
  to: CharacterState;
  /** Optional trigger name used by `trigger()`. */
  trigger?: string;
  /** Crossfade duration in seconds. Range 0 to 10. Default: 0.2. */
  durationSeconds?: number;
}

/** Options for `setStateMachine()` on a character animator. */
export interface CharacterStateMachineOptions {
  /** Initial state. It must have a definition in `states`. */
  initial: CharacterState;
  /** State definitions keyed by state name. */
  states: Partial<Record<CharacterState, CharacterStateDefinition>>;
  /** Allowed transitions and their trigger names. */
  transitions: readonly CharacterTransitionDefinition[];
}

/** Snapshot of the skeleton transforms. */
export interface RigSnapshot {
  /** Number of joints. */
  readonly jointCount: number;
  /** Local position of the root bone. */
  readonly rootPosition: Vec3;
  /** Root bone rotation in degrees. */
  readonly rootRotation: Vec3;
}

/** Snapshot of the skeletal animator. */
export interface CharacterAnimatorSnapshot {
  /** Current base clip, or null before the first play call. */
  readonly clip: CharacterState | null;
  /** Current playhead time in seconds. */
  readonly time: number;
  /** Current speed multiplier. */
  readonly speed: number;
  /** True while playback is paused. */
  readonly paused: boolean;
  /** Active additive overlay, or null. */
  readonly additive: CharacterState | null;
  /** Weight of the additive overlay. */
  readonly additiveWeight: number;
  /** Crossfade progress from 0 to 1. */
  readonly transitionProgress: number;
  /** Current state-machine state, or null when no machine is active. */
  readonly machineState: CharacterState | null;
  /** True while look-at is active. */
  readonly hasLookAt: boolean;
  /** Number of active IK targets. */
  readonly ikTargets: number;
  /** Accumulated root motion in character-local units since the last consume call. */
  readonly rootMotion: Vec3;
  /** True after disposal. */
  readonly disposed: boolean;
}

/** Complete read-only snapshot of one character. */
export interface CharacterSnapshot {
  /** Character id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Character or creature kind. */
  readonly kind: CharacterKind;
  /** Preset identifier. */
  readonly preset: string;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Geometry and rig facts. */
  readonly stats: CharacterStats;
  /** Root position in parent space. */
  readonly position: Vec3;
  /** Root visibility. */
  readonly visible: boolean;
  /** Skeleton snapshot. */
  readonly rig: RigSnapshot;
  /** Animator snapshot. */
  readonly animator: CharacterAnimatorSnapshot;
}

/** Public skeleton access for a generated character. */
export interface NexusRig {
  /** Ordered joint names of the skeleton. */
  readonly jointNames: readonly string[];
  /** Returns a joint position in character-local coordinates. */
  getJointPosition(joint: string): Vec3;
  /** Sets a joint rotation relative to its rest pose in degrees. */
  setJointRotation(joint: string, x: number, y: number, z: number): this;
  /** Restores every joint transform to the bind pose. */
  resetPose(): this;
  /** Returns a copy of the root joint state. */
  snapshot(): RigSnapshot;
}

/** Public skeletal animation controller for a generated character. */
export interface NexusRigAnimator {
  /** Plays a clip, optionally crossfading from the current pose or adding it as an overlay. */
  play(state: CharacterState, options?: CharacterPlayOptions): this;
  /** Selects a state from the active state machine, or plays the clip directly when no machine is active. */
  setState(state: CharacterState): this;
  /** Installs a state machine with named states and trigger transitions. */
  setStateMachine(options: CharacterStateMachineOptions): this;
  /** Fires a named transition trigger and returns the destination state, or null when no transition matches. */
  trigger(trigger: string): string | null;
  /** Sets or clears a looping additive overlay. */
  setAdditive(state: CharacterState | null, weight?: number): this;
  /** Aims the head or another joint at a character-local target, or clears look-at with null. */
  setLookAt(target: Vec3 | null, options?: CharacterLookAtOptions): this;
  /** Replaces the active two-bone IK target list. */
  setIk(targets: readonly RigIkTarget[]): this;
  /** Sets a character-local ground height for foot grounding, or clears it with null. */
  setGroundHeight(height: number | null): this;
  /** Returns accumulated root motion in character-local units and resets the accumulator. */
  consumeRootMotion(): Vec3;
  /** Pauses clip time without clearing the pose. */
  pause(): this;
  /** Resumes clip time. */
  resume(): this;
  /** Sets the playback speed of the current and additive clips. */
  setSpeed(speed: number): this;
  /** Advances clip time, evaluates the pose, and applies grounding, look-at, and IK. */
  update(deltaSeconds: number): this;
  /** Returns a copy of the animator state. */
  snapshot(): CharacterAnimatorSnapshot;
  /** Stops playback and marks the animator disposed. */
  dispose(): void;
}

/** A generated skinned character or creature attached to a scene. */
export interface NexusCharacter {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Character or creature kind. */
  readonly kind: CharacterKind;
  /** Preset identifier. */
  readonly preset: string;
  /** Native root group. Its origin is at the character feet. */
  readonly object: Group;
  /** Skeleton controls. */
  readonly rig: NexusRig;
  /** Skeletal animation controls. */
  readonly animator: NexusRigAnimator;
  /** Geometry and rig facts. */
  readonly stats: CharacterStats;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Sets root position and returns this handle for chaining. */
  setPosition(x: number, y: number, z: number): this;
  /** Sets root rotation in degrees and returns this handle for chaining. */
  setRotation(x: number, y: number, z: number): this;
  /** Sets root scale and returns this handle for chaining. */
  setScale(x: number, y: number, z: number): this;
  /** Sets visibility and returns this handle for chaining. */
  setVisible(visible: boolean): this;
  /** Plays a skeletal clip. */
  play(state: CharacterState, options?: CharacterPlayOptions): this;
  /** Installs a skeletal state machine. */
  setStateMachine(options: CharacterStateMachineOptions): this;
  /** Selects a state in the active state machine or plays the clip directly. */
  setState(state: CharacterState): this;
  /** Aims the head toward a character-local target, or clears look-at with null. */
  setLookAt(target: Vec3 | null, options?: CharacterLookAtOptions): this;
  /** Sets two-bone IK targets in character-local coordinates. */
  setIk(targets: readonly RigIkTarget[]): this;
  /** Sets the character-local ground height for foot grounding. */
  setGroundHeight(height: number | null): this;
  /** Returns accumulated root motion and resets the accumulator. */
  consumeRootMotion(): Vec3;
  /** Advances animation, secondary motion, grounding, look-at, and IK. */
  update(deltaSeconds: number): this;
  /** Returns a copy of the character state. */
  snapshot(): CharacterSnapshot;
  /** Removes the character from its scene and releases its skinned geometry. */
  dispose(): void;
}

/** Counters returned by `nx.characters.snapshot()`. */
export interface CharacterManagerSnapshot {
  /** Number of live characters. */
  readonly characters: number;
  /** Number of characters with an active base clip. */
  readonly activeAnimations: number;
  /** Total bones across live characters. */
  readonly totalBones: number;
  /** Total triangles across live characters. */
  readonly totalTriangles: number;
}

/** The character and creature surface at `nx.characters`. */
export interface CharacterManagerApi {
  /** Builds a skinned humanoid character and attaches it to a scene. */
  createCharacter(options: CharacterOptions): NexusCharacter;
  /** Builds an original skinned creature and attaches it to a scene. */
  createCreature(options: CreatureOptions): NexusCharacter;
  /** Returns a copy of all live character handles. */
  list(): readonly NexusCharacter[];
  /** Returns character manager counters. */
  snapshot(): CharacterManagerSnapshot;
}
