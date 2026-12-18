import type { NexusAssetInstance } from '../assets/types.js';
import type { Vec3 } from '../core/types.js';
import type { NexusObject } from '../scene/types.js';

/** Object properties that a procedural animation track can drive. */
export type AnimationProperty = 'position' | 'rotation' | 'scale' | 'visible';

/** Playback loop modes. */
export type AnimationLoopMode = 'once' | 'repeat' | 'pingpong';

/** Interpolation between two keyframes. */
export type AnimationEasing = 'linear' | 'step' | 'easeIn' | 'easeOut' | 'easeInOut';

/** A scene object or asset instance that a procedural track can animate. */
export type AnimationTarget = NexusObject | NexusAssetInstance;

/** One keyframe of a procedural track. */
export interface AnimationKeyframe {
  /** Time in seconds. Keys must be in increasing time order. */
  time: number;
  /** `[x, y, z]` for position, scale, and rotation (degrees); a boolean for visible. */
  value: Vec3 | boolean;
  /** Interpolation from this key to the next key. Default: `'linear'`. */
  easing?: AnimationEasing;
}

/** One procedural track that drives a property of a target. */
export interface AnimationTrackOptions {
  /** Target object or asset instance. */
  target: AnimationTarget;
  /** Object property that the track drives. */
  property: AnimationProperty;
  /** Keyframes in increasing time order. */
  keys: readonly AnimationKeyframe[];
}

/** A named event that fires when the playhead crosses its time. */
export interface AnimationEventDefinition {
  /** Event name. */
  name: string;
  /** Time in seconds from the start of the clip. */
  time: number;
  /** Optional data delivered with the event. */
  payload?: unknown;
}

/** Options for `nx.animations.createClip()`. */
export interface AnimationClipOptions {
  /** Clip name. Defaults to a generated id. */
  name?: string;
  /** Clip length in seconds. Defaults to the last key or event time. */
  duration?: number;
  /** Procedural tracks. Tracks need a target object. */
  tracks?: readonly AnimationTrackOptions[];
  /** Generic events fired during playback. */
  events?: readonly AnimationEventDefinition[];
  /** Default loop mode for players. Default: `'repeat'`. */
  loop?: AnimationLoopMode;
}

/** A procedural animation clip handle. */
export interface NexusAnimationClip {
  /** Unique id. */
  readonly id: string;
  /** Clip name. */
  readonly name: string;
  /** Clip duration in seconds. */
  readonly duration: number;
  /** Number of procedural tracks. */
  readonly trackCount: number;
  /** Names of clip events. */
  readonly eventNames: readonly string[];
  /** Default loop mode for players. */
  readonly defaultLoop: AnimationLoopMode;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Disposes the clip and stops players that use it. */
  dispose(): void;
}

/** Options for `player.play()` and `player.crossFadeTo()`. */
export interface AnimationPlayOptions {
  /** Playback loop mode. Defaults to the clip loop mode. */
  loop?: AnimationLoopMode;
  /** Time multiplier. Range 0 to 100. Default: 1. */
  speed?: number;
  /** Blend weight. Range 0 to 1. Default: 1. */
  weight?: number;
  /** Fade-in time in seconds. Default: 0. */
  fadeIn?: number;
  /** Restart the clip when it is already selected. Default: true. */
  restart?: boolean;
}

/** Options for `player.crossFadeTo()`. */
export interface AnimationCrossFadeOptions {
  /** Loop mode for the new clip. */
  loop?: AnimationLoopMode;
  /** Time multiplier from 0 to 100. Default: 1. */
  speed?: number;
  /** Blend weight from 0 to 1. Default: 1. */
  weight?: number;
}

/** Options for `nx.animations.createPlayer()`. */
export interface AnimationPlayerOptions {
  /** Asset instance whose glTF clips this player controls. */
  target?: NexusAssetInstance;
  /** Player name. Defaults to a generated id. */
  name?: string;
}

/** Payload for the `event` player event. */
export interface AnimationEventPayload {
  /** Name of the clip that fired the event. */
  readonly clip: string;
  /** Event name. */
  readonly name: string;
  /** Event time in seconds. */
  readonly time: number;
  /** Optional event payload. */
  readonly payload?: unknown;
}

/** Payload for the `finished` player event. */
export interface AnimationFinishedPayload {
  /** Name of the finished clip. */
  readonly clip: string;
}

/** Payload for the `loop` player event. */
export interface AnimationLoopPayload {
  /** Name of the looping clip. */
  readonly clip: string;
  /** Number of completed loops. */
  readonly count: number;
}

/** Payload for the `clip` player event. */
export interface AnimationClipChangePayload {
  /** New clip name, or null when stopped. */
  readonly clip: string | null;
  /** Previous clip name, or null. */
  readonly previous: string | null;
}

/** Events emitted by an animation player. */
export interface AnimationPlayerEventMap {
  /** Fired when the playhead crosses a clip event. */
  event: AnimationEventPayload;
  /** Fired when a one-shot clip finishes. */
  finished: AnimationFinishedPayload;
  /** Fired when a looping clip completes a loop. */
  loop: AnimationLoopPayload;
  /** Fired when the selected clip changes. */
  clip: AnimationClipChangePayload;
}

/** Current state returned by `player.snapshot()`. */
export interface AnimationPlayerSnapshot {
  /** Current clip name, or null when stopped. */
  readonly clip: string | null;
  /** Current playhead time in seconds. */
  readonly time: number;
  /** Current clip duration in seconds. */
  readonly duration: number;
  /** Current time multiplier. */
  readonly speed: number;
  /** Current blend weight. */
  readonly weight: number;
  /** True while playback is paused. */
  readonly paused: boolean;
  /** True while playing. */
  readonly playing: boolean;
  /** Number of active internal animation actions. */
  readonly actions: number;
  /** True after disposal. */
  readonly disposed: boolean;
}

/** A clip playback handle with blending and events. */
export interface NexusAnimationPlayer {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Asset instance target, or null for procedural-only playback. */
  readonly target: NexusAssetInstance | null;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Current clip name, or null when stopped. */
  readonly currentClip: string | null;
  /** Current playhead time in seconds. */
  readonly currentTime: number;
  /** Current clip duration in seconds. */
  readonly duration: number;
  /** True while playback is paused. */
  readonly paused: boolean;
  /** True while playing. */
  readonly playing: boolean;
  /** Starts a clip. A clip handle selects a procedural clip; a name or index selects a glTF clip on an asset target. */
  play(clip: NexusAnimationClip | string | number, options?: AnimationPlayOptions): this;
  /** Blends from the current playback to a new clip over the given time in seconds. */
  crossFadeTo(
    clip: NexusAnimationClip | string | number,
    durationSeconds?: number,
    options?: AnimationCrossFadeOptions,
  ): this;
  /** Stops playback. A positive `fadeOut` blends back to the base pose. */
  stop(options?: { fadeOut?: number }): this;
  /** Pauses playback and returns this player for chaining. */
  pause(): this;
  /** Resumes playback and returns this player for chaining. */
  resume(): this;
  /** Moves the playhead to a time in seconds. Does not fire events. */
  seek(time: number): this;
  /** Sets the playback speed multiplier and returns this player for chaining. */
  setSpeed(speed: number): this;
  /** Sets the blend weight and returns this player for chaining. */
  setWeight(weight: number): this;
  /** Advances the player by a time step in seconds. */
  update(deltaSeconds: number): this;
  /** Subscribes to a player event. Returns an unsubscribe function. */
  on<K extends keyof AnimationPlayerEventMap>(
    event: K,
    listener: (payload: AnimationPlayerEventMap[K]) => void,
  ): () => void;
  /** Removes one player event listener. */
  off<K extends keyof AnimationPlayerEventMap>(
    event: K,
    listener: (payload: AnimationPlayerEventMap[K]) => void,
  ): void;
  /** Returns a copy of the player state. */
  snapshot(): AnimationPlayerSnapshot;
  /** Stops playback and disposes the player. */
  dispose(): void;
}

/** Counters returned by `nx.animations.snapshot()`. */
export interface AnimationManagerSnapshot {
  /** Number of live clips. */
  readonly clips: number;
  /** Number of live players. */
  readonly players: number;
  /** Number of players that are playing. */
  readonly activePlayers: number;
}

/** The animation surface at `nx.animations`. */
export interface AnimationManagerApi {
  /** Creates a procedural animation clip. */
  createClip(options: AnimationClipOptions): NexusAnimationClip;
  /** Creates an animation player for procedural clips or an asset instance. */
  createPlayer(options?: AnimationPlayerOptions): NexusAnimationPlayer;
  /** Returns a copy of all animation clips. */
  listClips(): readonly NexusAnimationClip[];
  /** Returns a copy of all animation players. */
  listPlayers(): readonly NexusAnimationPlayer[];
  /** Returns a copy of the animation manager counters. */
  snapshot(): AnimationManagerSnapshot;
}
