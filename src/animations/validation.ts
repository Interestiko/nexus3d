import type { NexusAssetInstance } from '../assets/types.js';
import { NexusError } from '../core/errors.js';
import {
  assertRecord,
  invalid,
  readEnum,
  readNumber,
  readOptionalString,
  readString,
  readVec3,
} from '../core/readers.js';
import type { Vec3 } from '../core/types.js';
import type {
  AnimationClipOptions,
  AnimationEasing,
  AnimationEventDefinition,
  AnimationKeyframe,
  AnimationLoopMode,
  AnimationProperty,
  AnimationTarget,
  AnimationTrackOptions,
} from './types.js';

export const ANIMATION_PROPERTIES: readonly AnimationProperty[] = [
  'position',
  'rotation',
  'scale',
  'visible',
];
export const ANIMATION_LOOP_MODES: readonly AnimationLoopMode[] = ['once', 'repeat', 'pingpong'];
export const ANIMATION_EASINGS: readonly AnimationEasing[] = [
  'linear',
  'step',
  'easeIn',
  'easeOut',
  'easeInOut',
];

export interface ResolvedKeyframe {
  readonly time: number;
  readonly value: Vec3 | boolean;
  readonly easing: AnimationEasing;
}

export interface ResolvedTrack {
  readonly target: AnimationTarget;
  readonly property: AnimationProperty;
  readonly keys: readonly ResolvedKeyframe[];
}

export interface ResolvedEvent {
  readonly name: string;
  readonly time: number;
  readonly payload?: unknown;
}

export interface ResolvedClipOptions {
  readonly name: string | undefined;
  readonly duration: number;
  readonly tracks: readonly ResolvedTrack[];
  readonly events: readonly ResolvedEvent[];
  readonly loop: AnimationLoopMode;
}

export interface ResolvedPlayOptions {
  readonly loop: AnimationLoopMode | undefined;
  readonly speed: number | undefined;
  readonly weight: number;
  readonly fadeIn: number;
  readonly restart: boolean;
}

export interface ResolvedCrossFadeOptions {
  readonly loop: AnimationLoopMode | undefined;
  readonly speed: number | undefined;
  readonly weight: number;
}

export interface ResolvedPlayerOptions {
  readonly target: NexusAssetInstance | undefined;
  readonly name: string | undefined;
}

function isObject3DLike(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === 'object' &&
    (value as { isObject3D?: unknown }).isObject3D === true
  );
}

/** Returns true when the value looks like a scene object or asset instance handle. */
export function isAnimationTarget(value: unknown): value is AnimationTarget {
  if (value === null || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return isObject3DLike(record.mesh) || isObject3DLike(record.object);
}

function assertTargetAlive(target: AnimationTarget, path: string): void {
  if ((target as { disposed?: unknown }).disposed === true) {
    throw new NexusError('DISPOSED', 'The animation target is disposed.', {
      path,
      hint: 'Create a new object or asset instance before animating it.',
    });
  }
}

function readKeyframeValue(
  value: unknown,
  property: AnimationProperty,
  path: string,
): Vec3 | boolean {
  if (property === 'visible') {
    if (typeof value !== 'boolean') {
      throw invalid(path, `${path} must be true or false.`, 'Pass a boolean value.');
    }
    return value;
  }
  return readVec3(value, path);
}

function validateTrack(
  value: unknown,
  path: string,
  seen: Map<AnimationTarget, Set<AnimationProperty>>,
): ResolvedTrack {
  const record = assertRecord(value, path);
  if (!isAnimationTarget(record.target)) {
    throw invalid(
      `${path}.target`,
      `${path}.target must be a scene object or asset instance.`,
      'Pass a handle from scene.objects.add() or asset.instantiate().',
    );
  }
  const target = record.target;
  assertTargetAlive(target, `${path}.target`);
  const property = readEnum<AnimationProperty>(
    record.property,
    `${path}.property`,
    ANIMATION_PROPERTIES,
    'position',
  );
  if (record.property === undefined) {
    throw invalid(
      `${path}.property`,
      `${path}.property is required.`,
      `Use one of: ${ANIMATION_PROPERTIES.join(', ')}.`,
    );
  }
  let properties = seen.get(target);
  if (properties === undefined) {
    properties = new Set();
    seen.set(target, properties);
  }
  if (properties.has(property)) {
    throw invalid(
      `${path}.property`,
      `A track for "${property}" on the same target already exists.`,
      'Combine the keys into one track per target and property.',
    );
  }
  properties.add(property);

  if (!Array.isArray(record.keys) || record.keys.length === 0) {
    throw invalid(
      `${path}.keys`,
      `${path}.keys must be a non-empty array.`,
      'Pass at least one keyframe.',
    );
  }
  const keys: ResolvedKeyframe[] = [];
  let previousTime = -Infinity;
  for (let index = 0; index < record.keys.length; index += 1) {
    const keyPath = `${path}.keys[${index}]`;
    const keyRecord = assertRecord(record.keys[index], keyPath);
    const time = readNumber(keyRecord.time, `${keyPath}.time`, { min: 0 });
    if (time <= previousTime) {
      throw invalid(
        `${keyPath}.time`,
        `${keyPath}.time must be greater than the previous key time.`,
        'Sort the keys by increasing time.',
      );
    }
    previousTime = time;
    const easing = readEnum<AnimationEasing>(
      keyRecord.easing,
      `${keyPath}.easing`,
      ANIMATION_EASINGS,
      'linear',
    );
    keys.push({
      time,
      value: readKeyframeValue(keyRecord.value, property, `${keyPath}.value`),
      easing,
    });
  }
  return { target, property, keys };
}

function validateEvents(value: unknown, path: string): ResolvedEvent[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw invalid(path, `${path} must be an array.`, 'Pass an array of event definitions.');
  }
  const events: ResolvedEvent[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const eventPath = `${path}[${index}]`;
    const record = assertRecord(value[index], eventPath);
    const name = readString(record.name, `${eventPath}.name`);
    const time = readNumber(record.time, `${eventPath}.time`, { min: 0 });
    events.push({
      name,
      time,
      ...(record.payload !== undefined ? { payload: record.payload } : {}),
    });
  }
  events.sort((a, b) => a.time - b.time);
  return events;
}

/** Validates and resolves `nx.animations.createClip()` options. */
export function validateAnimationClipOptions(
  value: unknown,
  path = 'animations.clip',
): ResolvedClipOptions {
  const record = assertRecord(value, path);
  const name = readOptionalString(record.name, `${path}.name`);
  if (name !== undefined && name.trim().length === 0) {
    throw invalid(`${path}.name`, `${path}.name must not be empty.`, 'Pass a non-empty name.');
  }
  const loop = readEnum<AnimationLoopMode>(
    record.loop,
    `${path}.loop`,
    ANIMATION_LOOP_MODES,
    'repeat',
  );

  let rawTracks: unknown[] = [];
  if (record.tracks !== undefined) {
    if (!Array.isArray(record.tracks)) {
      throw invalid(`${path}.tracks`, `${path}.tracks must be an array.`, 'Pass an array of tracks.');
    }
    rawTracks = record.tracks;
  }
  const seen = new Map<AnimationTarget, Set<AnimationProperty>>();
  const tracks: ResolvedTrack[] = [];
  for (let index = 0; index < rawTracks.length; index += 1) {
    tracks.push(validateTrack(rawTracks[index], `${path}.tracks[${index}]`, seen));
  }
  const events = validateEvents(record.events, `${path}.events`);

  let maxTime = 0;
  for (const track of tracks) {
    const last = track.keys[track.keys.length - 1];
    if (last !== undefined && last.time > maxTime) maxTime = last.time;
  }
  for (const event of events) {
    if (event.time > maxTime) maxTime = event.time;
  }

  let duration: number;
  if (record.duration !== undefined) {
    duration = readNumber(record.duration, `${path}.duration`, { min: 0.0001 });
    if (duration < maxTime) {
      throw invalid(
        `${path}.duration`,
        `${path}.duration (${duration}) is shorter than the last key or event (${maxTime}).`,
        'Use a duration that is at least the last key or event time.',
      );
    }
  } else {
    if (maxTime <= 0) {
      throw invalid(
        `${path}.duration`,
        `${path}.duration is required when the clip has no keys or events after time 0.`,
        'Pass a positive duration in seconds.',
      );
    }
    duration = maxTime;
  }

  return { name, duration, tracks, events, loop };
}

/** Validates `player.play()` options. */
export function validateAnimationPlayOptions(
  value: unknown,
  path = 'animations.player.play',
): ResolvedPlayOptions {
  if (value === undefined) {
    return { loop: undefined, speed: undefined, weight: 1, fadeIn: 0, restart: true };
  }
  const record = assertRecord(value, path);
  const loop =
    record.loop === undefined
      ? undefined
      : readEnum<AnimationLoopMode>(record.loop, `${path}.loop`, ANIMATION_LOOP_MODES, 'repeat');
  const speed =
    record.speed === undefined
      ? undefined
      : readNumber(record.speed, `${path}.speed`, { fallback: 1, min: 0, max: 100 });
  const weight = readNumber(record.weight, `${path}.weight`, { fallback: 1, min: 0, max: 1 });
  const fadeIn = readNumber(record.fadeIn, `${path}.fadeIn`, { fallback: 0, min: 0 });
  let restart = true;
  if (record.restart !== undefined) {
    if (typeof record.restart !== 'boolean') {
      throw invalid(`${path}.restart`, `${path}.restart must be true or false.`, 'Pass a boolean value.');
    }
    restart = record.restart;
  }
  return { loop, speed, weight, fadeIn, restart };
}

/** Validates `player.crossFadeTo()` options. */
export function validateAnimationCrossFadeOptions(
  value: unknown,
  path = 'animations.player.crossFadeTo',
): ResolvedCrossFadeOptions {
  if (value === undefined) {
    return { loop: undefined, speed: undefined, weight: 1 };
  }
  const record = assertRecord(value, path);
  const loop =
    record.loop === undefined
      ? undefined
      : readEnum<AnimationLoopMode>(record.loop, `${path}.loop`, ANIMATION_LOOP_MODES, 'repeat');
  const speed =
    record.speed === undefined
      ? undefined
      : readNumber(record.speed, `${path}.speed`, { fallback: 1, min: 0, max: 100 });
  const weight = readNumber(record.weight, `${path}.weight`, { fallback: 1, min: 0, max: 1 });
  return { loop, speed, weight };
}

/** Validates `nx.animations.createPlayer()` options. */
export function validateAnimationPlayerOptions(
  value: unknown,
  path = 'animations.player',
): ResolvedPlayerOptions {
  if (value === undefined) return { target: undefined, name: undefined };
  const record = assertRecord(value, path);
  const name = readOptionalString(record.name, `${path}.name`);
  if (name !== undefined && name.trim().length === 0) {
    throw invalid(`${path}.name`, `${path}.name must not be empty.`, 'Pass a non-empty name.');
  }
  let target: NexusAssetInstance | undefined;
  if (record.target !== undefined) {
    const candidate = record.target;
    const isAssetInstance =
      candidate !== null &&
      typeof candidate === 'object' &&
      isObject3DLike((candidate as { object?: unknown }).object) &&
      Array.isArray((candidate as { animationNames?: unknown }).animationNames);
    if (!isAssetInstance) {
      throw invalid(
        `${path}.target`,
        `${path}.target must be an asset instance.`,
        'Pass a handle from asset.instantiate().',
      );
    }
    target = candidate as NexusAssetInstance;
    assertTargetAlive(target, `${path}.target`);
  }
  return { target, name };
}

/** Validates a clip selector for procedural playback. */
export function validateProceduralClipSelector(
  value: unknown,
  path = 'animations.player.clip',
): string | number {
  if (typeof value === 'string') {
    const name = readString(value, path);
    if (name.trim().length === 0) {
      throw invalid(path, `${path} must not be empty.`, 'Pass a clip handle, name, or index.');
    }
    return name;
  }
  if (typeof value === 'number') {
    return readNumber(value, path, { min: 0, integer: true });
  }
  throw invalid(
    path,
    `${path} must be a clip handle, name, or index.`,
    'Pass a clip from nx.animations.createClip(), a clip name, or a zero-based index.',
  );
}

/** Validates an asset clip selector. */
export function validateAssetClipSelector(
  value: unknown,
  path = 'animations.player.clip',
): string | number {
  if (typeof value === 'string') {
    const name = readString(value, path);
    if (name.trim().length === 0) {
      throw invalid(path, `${path} must not be empty.`, 'Pass a glTF clip name or index.');
    }
    return name;
  }
  if (typeof value === 'number') {
    return readNumber(value, path, { min: 0, integer: true });
  }
  throw invalid(
    path,
    `${path} must be a glTF clip name or index.`,
    'Pass a clip name or a zero-based index from instance.animationNames.',
  );
}

/** Validates a non-negative animation time step. */
export function validateAnimationStep(value: unknown, path = 'animations.player.delta'): number {
  return readNumber(value, path, { min: 0 });
}

/** Validates a clip handle passed to a player. */
export function validateClipHandle(
  value: unknown,
  path = 'animations.player.clip',
): asserts value is {
  readonly id: string;
  readonly name: string;
  readonly duration: number;
  readonly disposed: boolean;
  readonly defaultLoop: AnimationLoopMode;
} {
  if (
    value === null ||
    typeof value !== 'object' ||
    typeof (value as { id?: unknown }).id !== 'string' ||
    typeof (value as { duration?: unknown }).duration !== 'number' ||
    typeof (value as { disposed?: unknown }).disposed !== 'boolean' ||
    typeof (value as { dispose?: unknown }).dispose !== 'function'
  ) {
    throw invalid(
      path,
      `${path} must be an animation clip handle.`,
      'Pass a clip from nx.animations.createClip().',
    );
  }
}

export type { AnimationClipOptions, AnimationEventDefinition, AnimationKeyframe, AnimationTrackOptions };
