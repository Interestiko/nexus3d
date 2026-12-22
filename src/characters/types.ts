import type { Group } from 'three';
import type { AssetMorphTargetInfo, NexusAsset } from '../assets/types.js';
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

/** Options for `nx.characters.importAsset()`. */
export interface ImportedCharacterOptions {
  /** Scene that owns the imported character. */
  scene: NexusScene;
  /** Loaded glTF/GLB asset handle with at least one skinned mesh. */
  asset: NexusAsset;
  /** Optional display name. */
  name?: string;
  /** Initial placement and shadow options. */
  placement?: CharacterPlacement;
  /** Optional bone name used to accumulate root motion deltas. */
  rootMotionBone?: string;
  /** Clip name or index to play on creation. Defaults to the first clip when clips exist. */
  animation?: string | number;
}

/** Options for playing a clip or layer on an imported character. */
export interface ImportedClipPlayOptions {
  /** Playback loop mode. Defaults to `'repeat'`. */
  loop?: CharacterLoopMode;
  /** Playback speed multiplier. Range 0 to 100. Default: 1. */
  speed?: number;
  /** Blend weight. Range 0 to 1. Default: 1. */
  weight?: number;
  /** Crossfade duration from the previous clip in seconds. Range 0 to 10. Default: 0.2. */
  fadeSeconds?: number;
  /** Play the clip as an additive overlay. Default: false. */
  additive?: boolean;
}

/** One threshold entry of a one-dimensional imported character blend tree. */
export interface ImportedBlendTreeEntry {
  /** Clip name from the imported asset. */
  clip: string;
  /** Parameter threshold for this clip. Entries must use strictly ascending thresholds. */
  threshold: number;
}

/** Options for `setBlendTree()` on an imported character. */
export interface ImportedBlendTreeOptions {
  /** Name of the scalar blend parameter. Default: `'speed'`. */
  parameter?: string;
  /** Initial parameter value. Range -1000 to 1000. Default: 0. */
  value?: number;
  /** Ordered threshold entries. Clips blend linearly between adjacent thresholds with synchronized normalized time. */
  entries: readonly ImportedBlendTreeEntry[];
  /** Playback speed multiplier. Range 0 to 100. Default: 1. */
  speed?: number;
}

/** Read-only snapshot of an active imported character blend tree. */
export interface ImportedBlendTreeSnapshot {
  /** Blend parameter name. */
  readonly parameter: string;
  /** Current parameter value. */
  readonly value: number;
  /** Configured threshold entries. */
  readonly entries: readonly ImportedBlendTreeEntry[];
  /** Current clip weights keyed by clip name. */
  readonly weights: Readonly<Record<string, number>>;
}

/** One animation event bound to a normalized clip phase. */
export interface ImportedAnimationEvent {
  /** Clip name from the imported asset. */
  readonly clip: string;
  /** Event name delivered to listeners. */
  readonly name: string;
  /** Normalized clip phase in the closed range 0 to 1. */
  readonly normalizedTime: number;
  /** Optional payload value. */
  readonly payload?: string;
}

/** Listener called when clip playback crosses an animation event phase. */
export type ImportedAnimationEventCallback = (event: ImportedAnimationEvent) => void;

/** Options for foot placement on an imported character. */
export interface ImportedFootPlacementOptions {
  /** Enable foot placement. Default: true. */
  enabled?: boolean;
  /** Explicit foot or ankle bone names. When omitted, bones whose names contain `foot` or `ankle` are used. */
  feet?: readonly string[];
  /** Ground height in character-local units. Range -1000 to 1000. Default: 0. */
  groundHeight?: number;
  /** Maximum lift applied to each foot in character-local units. Range 0 to 5. Default: 0.5. */
  maxStep?: number;
  /** Blend weight. Range 0 to 1. Default: 1. */
  weight?: number;
}

/** Read-only snapshot of imported character foot placement. */
export interface ImportedFootPlacementSnapshot {
  /** True when foot placement is active. */
  readonly enabled: boolean;
  /** Foot bone names used for grounding. */
  readonly feet: readonly string[];
  /** Ground height in character-local units. */
  readonly groundHeight: number;
  /** Maximum lift in character-local units. */
  readonly maxStep: number;
  /** Blend weight. */
  readonly weight: number;
}

/** One procedural spring bone chain definition. */
export interface ImportedSecondaryMotionChain {
  /** Bone name at the chain base. */
  bone: string;
  /** Number of child bones down the chain to sway. Range 1 to 8. Default: 2. */
  chainLength?: number;
  /** Spring stiffness from 0 to 1. Default: 0.35. */
  stiffness?: number;
  /** Spring damping from 0 to 1. Default: 0.2. */
  damping?: number;
  /** Maximum sway angle in degrees. Range 0 to 90. Default: 20. */
  maxAngle?: number;
  /** Sway influence scale from 0 to 1. Default: 1. */
  weight?: number;
}

/** Options for `setSecondaryMotion()` on an imported character. */
export interface ImportedSecondaryMotionOptions {
  /** Enable procedural secondary motion. Default: true. */
  enabled?: boolean;
  /** Explicit bone chains. When omitted, bones whose names contain hair, cape, cloth, tail, skirt, ear, cable, chain, plume, tentacle, feather, or scarf start chains automatically. */
  chains?: readonly ImportedSecondaryMotionChain[];
  /** Global stiffness multiplier from 0 to 1. Default: 1. */
  stiffness?: number;
  /** Global damping multiplier from 0 to 1. Default: 1. */
  damping?: number;
  /** Global motion scale from 0 to 5. Default: 1. */
  intensity?: number;
  /** Gravity droop in degrees at the chain tip. Range 0 to 45. Default: 6. */
  gravity?: number;
}

/** Read-only snapshot of one secondary motion chain. */
export interface ImportedSecondaryMotionChainSnapshot {
  /** Bone name at the chain base. */
  readonly bone: string;
  /** Bone names in the swaying chain, base first. */
  readonly bones: readonly string[];
  /** Current sway angle around the local X axis in degrees. */
  readonly angleX: number;
  /** Current sway angle around the local Z axis in degrees. */
  readonly angleZ: number;
  /** Maximum sway angle in degrees. */
  readonly maxAngle: number;
  /** Sway influence scale. */
  readonly weight: number;
  /** Effective stiffness. */
  readonly stiffness: number;
  /** Effective damping. */
  readonly damping: number;
}

/** Read-only snapshot of imported character secondary motion. */
export interface ImportedSecondaryMotionSnapshot {
  /** True when secondary motion is active. */
  readonly enabled: boolean;
  /** Global motion scale. */
  readonly intensity: number;
  /** Gravity droop in degrees. */
  readonly gravity: number;
  /** Active sway chains. */
  readonly chains: readonly ImportedSecondaryMotionChainSnapshot[];
}

/** One state of an imported character animation state machine. */
export interface ImportedCharacterStateDefinition {
  /** Clip name from the imported asset. */
  clip: string;
  /** Loop behavior. Default: `'repeat'`. */
  loop?: CharacterLoopMode;
  /** Playback speed multiplier. Range 0 to 100. Default: 1. */
  speed?: number;
}

/** One transition of an imported character animation state machine. */
export interface ImportedCharacterTransitionDefinition {
  /** Source state name, or `'*'` to match every state. */
  from: string | '*';
  /** Destination state name. */
  to: string;
  /** Optional trigger name used by `trigger()`. */
  trigger?: string;
  /** Crossfade duration in seconds. Range 0 to 10. Default: 0.2. */
  durationSeconds?: number;
}

/** Options for `setStateMachine()` on an imported character. */
export interface ImportedCharacterStateMachineOptions {
  /** Initial state name. It must exist in `states`. */
  initial: string;
  /** State definitions keyed by state name. */
  states: Readonly<Record<string, ImportedCharacterStateDefinition>>;
  /** Allowed transitions and their trigger names. */
  transitions: readonly ImportedCharacterTransitionDefinition[];
}

/** Geometry, rig, and animation facts for one imported character. */
export interface ImportedCharacterStats {
  /** Number of unique skeleton bones. */
  readonly bones: number;
  /** Number of skinned meshes. */
  readonly skinnedMeshes: number;
  /** Total skinned vertex count. */
  readonly vertices: number;
  /** Total skinned triangle count. */
  readonly triangles: number;
  /** Number of distinct materials. */
  readonly materials: number;
  /** Number of animation clips. */
  readonly clips: number;
  /** Total morph targets across skinned and rigid meshes. */
  readonly morphTargets: number;
  /** Largest number of UV sets on any mesh. */
  readonly uvSets: number;
  /** True when any mesh has vertex colors. */
  readonly vertexColors: boolean;
  /** True when any mesh has tangents. */
  readonly tangents: boolean;
}

/** One active named layer of an imported character. */
export interface ImportedCharacterLayerSnapshot {
  /** Clip name playing on the layer, or null. */
  readonly clip: string | null;
  /** Current effective weight. */
  readonly weight: number;
  /** True when the layer uses additive blending. */
  readonly additive: boolean;
}

/** Complete read-only snapshot of one imported character. */
export interface ImportedCharacterSnapshot {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Source asset id. */
  readonly assetId: string;
  /** Scene id. */
  readonly sceneId: string;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Rig and animation facts. */
  readonly stats: ImportedCharacterStats;
  /** Current base clip name, or null. */
  readonly clip: string | null;
  /** Base clip playhead time in seconds. */
  readonly time: number;
  /** Global playback speed multiplier. */
  readonly speed: number;
  /** True while clip time is paused. */
  readonly paused: boolean;
  /** Names of active additive layers. */
  readonly additiveLayers: readonly string[];
  /** Current state-machine state, or null. */
  readonly machineState: string | null;
  /** Active named layers keyed by layer name. */
  readonly layers: Readonly<Record<string, ImportedCharacterLayerSnapshot>>;
  /** True while look-at is active. */
  readonly hasLookAt: boolean;
  /** Number of active IK targets. */
  readonly ikTargets: number;
  /** Accumulated root motion in character-local units since the last consume call. */
  readonly rootMotion: Vec3;
  /** Bone name used for root motion, or null. */
  readonly rootMotionBone: string | null;
  /** Morph targets and their current weights. */
  readonly morphTargets: readonly AssetMorphTargetInfo[];
  /** Active blend tree snapshot, or null. */
  readonly blendTree: ImportedBlendTreeSnapshot | null;
  /** Configured clip animation events. */
  readonly animationEvents: readonly ImportedAnimationEvent[];
  /** Foot placement snapshot, or null. */
  readonly footPlacement: ImportedFootPlacementSnapshot | null;
  /** Secondary motion snapshot, or null. */
  readonly secondaryMotion: ImportedSecondaryMotionSnapshot | null;
  /** Root position in scene space. */
  readonly position: Vec3;
  /** Root rotation in degrees. */
  readonly rotation: Vec3;
  /** Root visibility. */
  readonly visible: boolean;
}

/** A skinned character or creature built from an imported glTF/GLB asset with its own skeleton. */
export interface NexusImportedCharacter {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Source asset id. */
  readonly assetId: string;
  /** Native instance root group. */
  readonly object: Group;
  /** Rig and animation facts. */
  readonly stats: ImportedCharacterStats;
  /** Names of available animation clips. */
  readonly clipNames: readonly string[];
  /** Morph targets discovered on the imported meshes. */
  readonly morphTargets: readonly AssetMorphTargetInfo[];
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
  /** Sets one morph target influence weight from 0 to 1. */
  setMorphTarget(mesh: string, target: string, weight: number): this;
  /** Plays a base clip, optionally crossfading or adding it as an additive overlay. */
  play(clip: string | number, options?: ImportedClipPlayOptions): this;
  /** Sets, crossfades, or clears a named animation layer. Pass null to clear the layer. */
  setLayer(name: string, clip: string | number | null, options?: ImportedClipPlayOptions): this;
  /** Sets or clears the additive overlay layer. */
  setAdditive(clip: string | number | null, weight?: number): this;
  /** Installs a state machine over imported clips. */
  setStateMachine(options: ImportedCharacterStateMachineOptions): this;
  /** Selects a state-machine state, or plays a clip directly when no machine is active. */
  setState(state: string): this;
  /** Fires a named transition trigger and returns the destination state, or null. */
  trigger(trigger: string): string | null;
  /** Installs or clears a one-dimensional threshold blend tree driven by a scalar parameter. */
  setBlendTree(options: ImportedBlendTreeOptions | null): this;
  /** Sets the scalar blend parameter and updates blend weights and synchronized clip times. */
  setBlendParameter(value: number): this;
  /** Replaces clip animation events. Events fire when playback crosses their normalized phase during update(). */
  setAnimationEvents(events: readonly ImportedAnimationEvent[]): this;
  /** Registers an animation event listener, or clears it with null. */
  onAnimationEvent(callback: ImportedAnimationEventCallback | null): this;
  /** Enables, updates, or clears foot placement with two-bone leg IK on foot or ankle bones. */
  setFootPlacement(options: ImportedFootPlacementOptions | null): this;
  /** Enables, updates, or clears procedural spring sway chains. */
  setSecondaryMotion(options: ImportedSecondaryMotionOptions | null): this;
  /** Aims a bone at a character-local target, or clears look-at with null. */
  setLookAt(target: Vec3 | null, options?: CharacterLookAtOptions): this;
  /** Replaces the active two-bone IK target list. */
  setIk(targets: readonly RigIkTarget[]): this;
  /** Sets or clears the bone used to accumulate root motion deltas. */
  setRootMotionBone(bone: string | null): this;
  /** Returns accumulated root motion in character-local units and resets the accumulator. */
  consumeRootMotion(): Vec3;
  /** Pauses clip time without clearing the pose. */
  pause(): this;
  /** Resumes clip time. */
  resume(): this;
  /** Sets the playback speed multiplier for all clips and layers. */
  setSpeed(speed: number): this;
  /** Moves the current base clip to an absolute time in seconds and evaluates constraints. */
  setTime(seconds: number): this;
  /** Advances animation, applies look-at and IK, and captures root motion. */
  update(deltaSeconds: number): this;
  /** Returns a copy of the imported character state. */
  snapshot(): ImportedCharacterSnapshot;
  /** Stops playback and releases the underlying asset instance. */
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
  /** Number of live imported character handles. */
  readonly importedCharacters: number;
}

/** The character and creature surface at `nx.characters`. */
export interface CharacterManagerApi {
  /** Builds a skinned humanoid character and attaches it to a scene. */
  createCharacter(options: CharacterOptions): NexusCharacter;
  /** Builds an original skinned creature and attaches it to a scene. */
  createCreature(options: CreatureOptions): NexusCharacter;
  /** Wraps a loaded skinned glTF/GLB asset in the character workflow with its own skeleton, clips, layers, IK, look-at, and root motion. */
  importAsset(options: ImportedCharacterOptions): NexusImportedCharacter;
  /** Returns a copy of all live generated character handles. */
  list(): readonly NexusCharacter[];
  /** Returns a copy of all live imported character handles. */
  listImported(): readonly NexusImportedCharacter[];
  /** Returns character manager counters. */
  snapshot(): CharacterManagerSnapshot;
}
