import { AnimationMixer, LoopOnce, LoopPingPong, LoopRepeat, MathUtils } from 'three';
import type { AnimationAction, AnimationClip as ThreeAnimationClip, Object3D } from 'three';
import type { NexusAssetInstance } from '../assets/types.js';
import { EventEmitter } from '../core/events.js';
import { NexusError } from '../core/errors.js';
import { assertRecord, invalid, readNumber } from '../core/readers.js';
import type { Vec3 } from '../core/types.js';
import { AnimationClip } from './AnimationClip.js';
import type {
  AnimationClipChangePayload,
  AnimationCrossFadeOptions,
  AnimationEasing,
  AnimationEventPayload,
  AnimationFinishedPayload,
  AnimationLoopMode,
  AnimationLoopPayload,
  AnimationPlayOptions,
  AnimationPlayerEventMap,
  AnimationPlayerSnapshot,
  AnimationProperty,
  AnimationTarget,
  NexusAnimationClip,
  NexusAnimationPlayer,
} from './types.js';
import {
  validateAnimationCrossFadeOptions,
  validateAnimationPlayOptions,
  validateAnimationStep,
  validateAssetClipSelector,
  validateClipHandle,
  validateProceduralClipSelector,
} from './validation.js';
import type { ResolvedEvent, ResolvedTrack } from './validation.js';

const LOOP_MODES = {
  once: LoopOnce,
  repeat: LoopRepeat,
  pingpong: LoopPingPong,
} as const;

type PoseValue = Vec3 | boolean;

interface ProceduralAction {
  readonly kind: 'procedural';
  readonly clip: AnimationClip;
  time: number;
  speed: number;
  loop: AnimationLoopMode;
  weight: number;
  targetWeight: number;
  fadeRate: number;
  playing: boolean;
  direction: 1 | -1;
  finished: boolean;
  loopCount: number;
  stopping: boolean;
}

interface AssetAction {
  readonly kind: 'asset';
  readonly clipName: string;
  readonly clipIndex: number;
  readonly clip: ThreeAnimationClip;
  readonly action: AnimationAction;
  speed: number;
  loop: AnimationLoopMode;
  weight: number;
  targetWeight: number;
  fadeRate: number;
  finished: boolean;
  loopCount: number;
  stopping: boolean;
}

type PlayerAction = ProceduralAction | AssetAction;

interface AnimationAssetTarget extends NexusAssetInstance {
  readonly animationRoot: Object3D;
  resolveNativeAnimationClip(
    selector: string | number,
  ): { clip: ThreeAnimationClip; name: string; index: number } | null;
}

type ResolvedPlayback =
  | {
      readonly kind: 'procedural';
      readonly clip: AnimationClip;
      readonly name: string;
      readonly duration: number;
      readonly loop: AnimationLoopMode;
    }
  | {
      readonly kind: 'asset';
      readonly clip: ThreeAnimationClip;
      readonly name: string;
      readonly index: number;
      readonly duration: number;
      readonly loop: AnimationLoopMode;
    };

interface Contribution {
  weight: number;
  value: PoseValue;
}

function isObject3DLike(value: unknown): value is Object3D {
  return (
    value !== null &&
    typeof value === 'object' &&
    (value as { isObject3D?: unknown }).isObject3D === true
  );
}

function getTargetObject(target: AnimationTarget): Object3D | null {
  if ((target as { disposed?: unknown }).disposed === true) return null;
  const candidate = target as unknown as { mesh?: unknown; object?: unknown };
  if (isObject3DLike(candidate.mesh)) return candidate.mesh;
  if (isObject3DLike(candidate.object)) return candidate.object;
  return null;
}

function readNativeProperty(object: Object3D, property: AnimationProperty): PoseValue {
  switch (property) {
    case 'position':
      return [object.position.x, object.position.y, object.position.z];
    case 'rotation':
      return [
        MathUtils.radToDeg(object.rotation.x),
        MathUtils.radToDeg(object.rotation.y),
        MathUtils.radToDeg(object.rotation.z),
      ];
    case 'scale':
      return [object.scale.x, object.scale.y, object.scale.z];
    case 'visible':
      return object.visible;
  }
}

function writeNativeProperty(object: Object3D, property: AnimationProperty, value: PoseValue): void {
  switch (property) {
    case 'position': {
      const vector = value as Vec3;
      object.position.set(vector[0], vector[1], vector[2]);
      return;
    }
    case 'rotation': {
      const vector = value as Vec3;
      object.rotation.set(
        MathUtils.degToRad(vector[0]),
        MathUtils.degToRad(vector[1]),
        MathUtils.degToRad(vector[2]),
      );
      return;
    }
    case 'scale': {
      const vector = value as Vec3;
      object.scale.set(vector[0], vector[1], vector[2]);
      return;
    }
    case 'visible':
      object.visible = value as boolean;
      return;
  }
}

function applyEasing(t: number, easing: AnimationEasing): number {
  switch (easing) {
    case 'linear':
      return t;
    case 'step':
      return 0;
    case 'easeIn':
      return t * t;
    case 'easeOut':
      return 1 - (1 - t) * (1 - t);
    case 'easeInOut':
      return t * t * (3 - 2 * t);
  }
}

function sampleTrack(track: ResolvedTrack, time: number): PoseValue {
  const keys = track.keys;
  const first = keys[0];
  if (first === undefined) return track.property === 'visible' ? true : [0, 0, 0];
  if (time <= first.time) return first.value;
  const last = keys[keys.length - 1];
  if (last === undefined || time >= last.time) return last?.value ?? first.value;

  let index = 0;
  while (index < keys.length - 1) {
    const next = keys[index + 1];
    if (next === undefined || next.time > time) break;
    index += 1;
  }
  const a = keys[index];
  const b = keys[index + 1];
  if (a === undefined || b === undefined) return first.value;
  if (track.property === 'visible') return a.value;
  const span = b.time - a.time;
  const raw = span <= 0 ? 1 : (time - a.time) / span;
  const t = applyEasing(raw, a.easing);
  if (a.easing === 'step') return a.value;
  const av = a.value as Vec3;
  const bv = b.value as Vec3;
  return [
    av[0] + (bv[0] - av[0]) * t,
    av[1] + (bv[1] - av[1]) * t,
    av[2] + (bv[2] - av[2]) * t,
  ];
}

function advanceWeight(action: PlayerAction, deltaSeconds: number): boolean {
  if (action.weight !== action.targetWeight) {
    const step = action.fadeRate * deltaSeconds;
    if (action.weight < action.targetWeight) {
      action.weight = Math.min(action.targetWeight, action.weight + step);
    } else {
      action.weight = Math.max(action.targetWeight, action.weight - step);
    }
  }
  return action.weight <= 0 && action.targetWeight <= 0;
}

/** Plays procedural clips and glTF clips with blending and generic events. */
export class AnimationPlayer implements NexusAnimationPlayer {
  readonly id: string;
  readonly name: string;
  readonly target: NexusAssetInstance | null;
  private readonly resolveProceduralClip: (selector: string | number) => AnimationClip | null;
  private readonly onDispose: (player: AnimationPlayer) => void;
  private readonly events = new EventEmitter<AnimationPlayerEventMap>();
  private readonly actions: PlayerAction[] = [];
  private readonly basePoses = new Map<AnimationTarget, Map<AnimationProperty, PoseValue>>();
  private readonly assetTarget: AnimationAssetTarget | null = null;
  private readonly mixer: AnimationMixer | null = null;
  private readonly mixerRoot: Object3D | null = null;
  private current: PlayerAction | null = null;
  private defaultSpeed = 1;
  private pausedFlag = false;
  private disposedFlag = false;

  constructor(
    id: string,
    name: string | undefined,
    target: NexusAssetInstance | null,
    resolveProceduralClip: (selector: string | number) => AnimationClip | null,
    onDispose: (player: AnimationPlayer) => void,
  ) {
    this.id = id;
    this.name = name ?? id;
    this.target = target;
    this.resolveProceduralClip = resolveProceduralClip;
    this.onDispose = onDispose;
    if (target !== null) {
      const assetTarget = target as AnimationAssetTarget;
      this.assetTarget = assetTarget;
      this.mixerRoot = assetTarget.animationRoot;
      this.mixer = new AnimationMixer(assetTarget.animationRoot);
      this.mixer.addEventListener('finished', this.handleMixerFinished);
      this.mixer.addEventListener('loop', this.handleMixerLoop);
    }
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  /** @internal True when the asset target was disposed. */
  get targetDisposed(): boolean {
    return this.target !== null && this.target.disposed;
  }

  get currentClip(): string | null {
    const action = this.current;
    if (action === null) return null;
    return action.kind === 'procedural' ? action.clip.name : action.clipName;
  }

  get currentTime(): number {
    const action = this.current;
    if (action === null) return 0;
    return action.kind === 'procedural' ? action.time : action.action.time;
  }

  get duration(): number {
    const action = this.current;
    if (action === null) return 0;
    return action.kind === 'procedural' ? action.clip.duration : action.clip.duration;
  }

  get paused(): boolean {
    return this.pausedFlag;
  }

  get playing(): boolean {
    const action = this.current;
    if (action === null || this.pausedFlag || action.finished) return false;
    return action.kind === 'procedural' ? action.playing : true;
  }

  play(clip: NexusAnimationClip | string | number, options?: AnimationPlayOptions): this {
    this.assertAlive();
    const resolvedOptions = validateAnimationPlayOptions(options);
    const resolved = this.resolvePlayback(clip);
    const loop = resolvedOptions.loop ?? resolved.loop;
    const speed = resolvedOptions.speed ?? this.defaultSpeed;
    const previous = this.currentClip;
    if (
      !resolvedOptions.restart &&
      this.current !== null &&
      this.currentName() === resolved.name
    ) {
      return this;
    }
    this.clearActions(true);
    const action = this.createAction(
      resolved,
      loop,
      speed,
      resolvedOptions.weight,
      resolvedOptions.fadeIn,
    );
    this.actions.push(action);
    this.current = action;
    this.emitClipChange(resolved.name, previous);
    if (action.kind === 'procedural') {
      this.fireEventsAtZero(action);
      this.applyProceduralPose();
    }
    return this;
  }

  crossFadeTo(
    clip: NexusAnimationClip | string | number,
    durationSeconds = 0.3,
    options?: AnimationCrossFadeOptions,
  ): this {
    this.assertAlive();
    const duration = readNumber(durationSeconds, 'animations.player.crossFadeTo.duration', {
      min: 0,
    });
    const resolvedOptions = validateAnimationCrossFadeOptions(options);
    const resolved = this.resolvePlayback(clip);
    const loop = resolvedOptions.loop ?? resolved.loop;
    const speed = resolvedOptions.speed ?? this.defaultSpeed;
    if (
      resolved.kind === 'asset' &&
      this.current !== null &&
      this.current.kind === 'asset' &&
      this.current.clipIndex === resolved.index
    ) {
      // Three.js caches one AnimationAction per clip and root, so a self-crossfade
      // restarts the clip with the new options instead of blending two records.
      return this.play(clip, {
        loop,
        speed,
        weight: resolvedOptions.weight,
      });
    }
    if (duration === 0) {
      return this.play(clip, {
        loop,
        speed,
        weight: resolvedOptions.weight,
      });
    }
    if (this.actions.length === 0) {
      return this.play(clip, {
        loop,
        speed,
        weight: resolvedOptions.weight,
        fadeIn: duration,
      });
    }
    const previous = this.currentClip;
    for (const action of [...this.actions]) {
      if (action.weight <= 0) {
        this.removeAction(action);
        continue;
      }
      action.targetWeight = 0;
      action.fadeRate = action.weight / duration;
      action.stopping = true;
    }
    const action = this.createAction(
      resolved,
      loop,
      speed,
      resolvedOptions.weight,
      duration,
    );
    this.actions.push(action);
    this.current = action;
    this.emitClipChange(resolved.name, previous);
    if (action.kind === 'procedural') {
      this.fireEventsAtZero(action);
    }
    return this;
  }

  stop(options?: { fadeOut?: number }): this {
    this.assertAlive();
    let fadeOut = 0;
    if (options !== undefined) {
      const record = assertRecord(options, 'animations.player.stop');
      fadeOut = readNumber(record.fadeOut, 'animations.player.stop.fadeOut', {
        fallback: 0,
        min: 0,
      });
    }
    const previous = this.currentClip;
    const hadActions = this.actions.length > 0;
    if (fadeOut > 0) {
      if (!hadActions) return this;
      this.pausedFlag = false;
      for (const action of [...this.actions]) {
        if (action.weight <= 0) {
          this.removeAction(action);
          continue;
        }
        action.targetWeight = 0;
        action.fadeRate = action.weight / fadeOut;
        action.stopping = true;
        if (action.kind === 'asset' && !action.finished) {
          action.action.paused = false;
        }
      }
      this.current = null;
      if (previous !== null) this.emitClipChange(null, previous);
      return this;
    }
    this.clearActions(true);
    if (hadActions) this.emitClipChange(null, previous);
    return this;
  }

  pause(): this {
    this.assertAlive();
    if (this.pausedFlag) return this;
    this.pausedFlag = true;
    for (const action of this.actions) {
      if (action.kind === 'asset') action.action.paused = true;
    }
    return this;
  }

  resume(): this {
    this.assertAlive();
    if (!this.pausedFlag) return this;
    this.pausedFlag = false;
    for (const action of this.actions) {
      if (action.kind === 'asset' && !action.finished) action.action.paused = false;
    }
    return this;
  }

  seek(time: number): this {
    this.assertAlive();
    const targetTime = readNumber(time, 'animations.player.seek', { min: 0 });
    const action = this.current;
    if (action === null) {
      throw invalid(
        'animations.player.seek',
        'animations.player.seek requires an active clip.',
        'Call play() before seek().',
      );
    }
    if (action.kind === 'procedural') {
      const clamped = Math.min(targetTime, action.clip.duration);
      action.time = clamped;
      action.direction = 1;
      action.finished = action.loop === 'once' && clamped >= action.clip.duration;
      action.playing = !action.finished;
      this.applyProceduralPose();
      return this;
    }
    const clamped = Math.min(targetTime, action.clip.duration);
    action.action.reset();
    action.action.play();
    action.action.time = clamped;
    action.action.paused = false;
    action.action.timeScale = action.speed;
    action.action.setEffectiveWeight(action.weight);
    action.finished = false;
    this.mixer?.update(0);
    return this;
  }

  setSpeed(speed: number): this {
    this.assertAlive();
    const value = readNumber(speed, 'animations.player.speed', { min: 0, max: 100 });
    this.defaultSpeed = value;
    const action = this.current;
    if (action !== null) {
      action.speed = value;
      if (action.kind === 'asset') action.action.timeScale = value;
    }
    return this;
  }

  setWeight(weight: number): this {
    this.assertAlive();
    const value = readNumber(weight, 'animations.player.weight', { min: 0, max: 1 });
    const action = this.current;
    if (action !== null) {
      action.weight = value;
      action.targetWeight = value;
      action.fadeRate = 0;
      if (action.kind === 'asset') {
        action.action.setEffectiveWeight(value);
      } else {
        this.applyProceduralPose();
      }
    }
    return this;
  }

  update(deltaSeconds: number): this {
    this.assertAlive();
    const delta = validateAnimationStep(deltaSeconds);
    this.dropDisposedActions();
    if (this.pausedFlag) {
      this.applyProceduralPose();
      return this;
    }
    if (delta === 0) {
      this.applyProceduralPose();
      if (this.mixer !== null && this.actions.some((action) => action.kind === 'asset')) {
        this.mixer.update(0);
      }
      return this;
    }

    for (const action of [...this.actions]) {
      const remove = advanceWeight(action, delta);
      if (remove) {
        this.removeAction(action);
        if (this.current === action) {
          this.current = null;
          this.emitClipChange(null, action.kind === 'procedural' ? action.clip.name : action.clipName);
        }
        continue;
      }
      if (action.kind === 'asset') {
        action.action.setEffectiveWeight(action.weight);
      }
    }

    for (const action of [...this.actions]) {
      if (action.kind === 'procedural') {
        this.advanceProcedural(action, delta);
      }
    }

    if (this.mixer !== null && this.actions.some((action) => action.kind === 'asset')) {
      this.mixer.update(delta);
    }

    this.applyProceduralPose();
    return this;
  }

  on<K extends keyof AnimationPlayerEventMap>(
    event: K,
    listener: (payload: AnimationPlayerEventMap[K]) => void,
  ): () => void {
    return this.events.on(event, listener);
  }

  off<K extends keyof AnimationPlayerEventMap>(
    event: K,
    listener: (payload: AnimationPlayerEventMap[K]) => void,
  ): void {
    this.events.off(event, listener);
  }

  snapshot(): AnimationPlayerSnapshot {
    return {
      clip: this.currentClip,
      time: this.currentTime,
      duration: this.duration,
      speed: this.current?.speed ?? this.defaultSpeed,
      weight: this.current?.weight ?? 0,
      paused: this.pausedFlag,
      playing: this.playing,
      actions: this.actions.length,
      disposed: this.disposedFlag,
    };
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    this.clearActions(true);
    if (this.mixer !== null) {
      this.mixer.removeEventListener('finished', this.handleMixerFinished);
      this.mixer.removeEventListener('loop', this.handleMixerLoop);
      try {
        this.mixer.stopAllAction();
        if (this.mixerRoot !== null) this.mixer.uncacheRoot(this.mixerRoot);
      } catch {
        // Mixer cleanup must not stop player disposal.
      }
    }
    this.events.removeAll();
    this.onDispose(this);
  }

  private readonly handleMixerFinished = (event: {
    action: AnimationAction;
    direction: number;
  }): void => {
    const record = this.findAssetAction(event.action);
    if (record === undefined || record.finished) return;
    record.finished = true;
    const payload: AnimationFinishedPayload = { clip: record.clipName };
    this.events.emit('finished', payload);
  };

  private readonly handleMixerLoop = (event: {
    action: AnimationAction;
    loopDelta: number;
  }): void => {
    const record = this.findAssetAction(event.action);
    if (record === undefined) return;
    record.loopCount += 1;
    const payload: AnimationLoopPayload = { clip: record.clipName, count: record.loopCount };
    this.events.emit('loop', payload);
  };

  private findAssetAction(action: AnimationAction): AssetAction | undefined {
    if (this.current !== null && this.current.kind === 'asset' && this.current.action === action) {
      return this.current;
    }
    for (const record of this.actions) {
      if (record.kind === 'asset' && record.action === action) return record;
    }
    return undefined;
  }

  private currentName(): string | null {
    const action = this.current;
    if (action === null) return null;
    return action.kind === 'procedural' ? action.clip.name : action.clipName;
  }

  private resolvePlayback(clip: NexusAnimationClip | string | number): ResolvedPlayback {
    if (typeof clip === 'string' || typeof clip === 'number') {
      if (this.target !== null && this.assetTarget !== null) {
        const selector = validateAssetClipSelector(clip);
        const resolved = this.assetTarget.resolveNativeAnimationClip(selector);
        if (resolved === null) {
          throw invalid(
            'animations.player.clip',
            `Animation clip "${String(clip)}" does not exist on this asset.`,
            `Use a clip name or index. Available clips: ${this.target.animationNames.join(', ') || '(none)'}.`,
          );
        }
        return {
          kind: 'asset',
          clip: resolved.clip,
          name: resolved.name,
          index: resolved.index,
          duration: resolved.clip.duration,
          loop: 'repeat',
        };
      }
      const selector = validateProceduralClipSelector(clip);
      const procedural = this.resolveProceduralClip(selector);
      if (procedural === null) {
        throw invalid(
          'animations.player.clip',
          `Animation clip "${String(clip)}" does not exist.`,
          'Pass a clip from nx.animations.createClip() or a valid clip name.',
        );
      }
      return {
        kind: 'procedural',
        clip: procedural,
        name: procedural.name,
        duration: procedural.duration,
        loop: procedural.defaultLoop,
      };
    }
    validateClipHandle(clip);
    if (!(clip instanceof AnimationClip)) {
      throw invalid(
        'animations.player.clip',
        'The animation clip handle is not a procedural clip.',
        'Pass a clip from nx.animations.createClip().',
      );
    }
    if (clip.disposed) {
      throw new NexusError('DISPOSED', `Animation clip "${clip.name}" is disposed.`, {
        path: 'animations.player.clip',
        hint: 'Create a new clip with nx.animations.createClip().',
      });
    }
    return {
      kind: 'procedural',
      clip,
      name: clip.name,
      duration: clip.duration,
      loop: clip.defaultLoop,
    };
  }

  private createAction(
    resolved: ResolvedPlayback,
    loop: AnimationLoopMode,
    speed: number,
    weight: number,
    fadeIn: number,
  ): PlayerAction {
    const initialWeight = fadeIn > 0 ? 0 : weight;
    const fadeRate = fadeIn > 0 ? weight / fadeIn : 0;
    if (resolved.kind === 'procedural') {
      this.captureBasePoses(resolved.clip);
      return {
        kind: 'procedural',
        clip: resolved.clip,
        time: 0,
        speed,
        loop,
        weight: initialWeight,
        targetWeight: weight,
        fadeRate,
        playing: true,
        direction: 1,
        finished: false,
        loopCount: 0,
        stopping: false,
      };
    }
    const target = this.target;
    const mixer = this.mixer;
    if (target === null || mixer === null) {
      throw invalid(
        'animations.player.clip',
        'animations.player.clip requires an asset instance target.',
        'Create the player with nx.animations.createPlayer({ target: instance }).',
      );
    }
    target.stopAnimation();
    const action = mixer.clipAction(resolved.clip);
    action.reset();
    action.setLoop(LOOP_MODES[loop], loop === 'once' ? 1 : Infinity);
    action.clampWhenFinished = loop === 'once';
    action.timeScale = speed;
    action.setEffectiveWeight(initialWeight);
    action.play();
    return {
      kind: 'asset',
      clipName: resolved.name,
      clipIndex: resolved.index,
      clip: resolved.clip,
      action,
      speed,
      loop,
      weight: initialWeight,
      targetWeight: weight,
      fadeRate,
      finished: false,
      loopCount: 0,
      stopping: false,
    };
  }

  private removeAction(action: PlayerAction): void {
    const index = this.actions.indexOf(action);
    if (index >= 0) this.actions.splice(index, 1);
    if (action.kind === 'asset') {
      const stillUsed = this.actions.some(
        (other) => other !== action && other.kind === 'asset' && other.action === action.action,
      );
      if (!stillUsed) {
        try {
          action.action.stop();
        } catch {
          // Stopping a removed action must not stop cleanup.
        }
      }
    }
  }

  private clearActions(restoreBase: boolean): void {
    for (const action of [...this.actions]) {
      this.removeAction(action);
    }
    this.actions.length = 0;
    this.current = null;
    if (restoreBase) this.restoreBasePoses();
  }

  /** @internal Drops disposed procedural clips and restores their base poses. */
  handleClipDisposed(): void {
    if (this.disposedFlag) return;
    this.dropDisposedActions();
    this.applyProceduralPose();
  }

  private dropDisposedActions(): void {
    for (const action of [...this.actions]) {
      if (action.kind === 'procedural' && action.clip.disposed) {
        const wasCurrent = this.current === action;
        this.removeAction(action);
        if (wasCurrent) {
          this.current = null;
          this.emitClipChange(null, action.clip.name);
        }
      }
    }
  }

  private captureBasePoses(clip: AnimationClip): void {
    for (const track of clip.tracks) {
      let map = this.basePoses.get(track.target);
      if (map === undefined) {
        map = new Map();
        this.basePoses.set(track.target, map);
      }
      if (map.has(track.property)) continue;
      const object = getTargetObject(track.target);
      if (object === null) continue;
      map.set(track.property, readNativeProperty(object, track.property));
    }
  }

  private restoreBasePoses(): void {
    for (const [target, map] of this.basePoses) {
      const object = getTargetObject(target);
      if (object === null) continue;
      for (const [property, value] of map) {
        writeNativeProperty(object, property, value);
      }
    }
    this.basePoses.clear();
  }

  private applyProceduralPose(): void {
    const contributions = new Map<AnimationTarget, Map<AnimationProperty, Contribution[]>>();
    let proceduralActions = 0;
    for (const action of this.actions) {
      if (action.kind !== 'procedural') continue;
      proceduralActions += 1;
      if (action.weight <= 0) continue;
      for (const track of action.clip.tracks) {
        let properties = contributions.get(track.target);
        if (properties === undefined) {
          properties = new Map();
          contributions.set(track.target, properties);
        }
        let list = properties.get(track.property);
        if (list === undefined) {
          list = [];
          properties.set(track.property, list);
        }
        list.push({ weight: action.weight, value: sampleTrack(track, action.time) });
      }
    }

    if (proceduralActions === 0) {
      if (this.basePoses.size > 0) this.restoreBasePoses();
      return;
    }

    const targets = new Set<AnimationTarget>();
    for (const target of this.basePoses.keys()) targets.add(target);
    for (const target of contributions.keys()) targets.add(target);

    for (const target of targets) {
      const object = getTargetObject(target);
      if (object === null) continue;
      const baseMap = this.basePoses.get(target);
      const contributionMap = contributions.get(target);
      const properties = new Set<AnimationProperty>();
      if (baseMap !== undefined) {
        for (const property of baseMap.keys()) properties.add(property);
      }
      if (contributionMap !== undefined) {
        for (const property of contributionMap.keys()) properties.add(property);
      }
      for (const property of properties) {
        const baseValue = baseMap?.get(property);
        const list = contributionMap?.get(property);
        if (list === undefined || list.length === 0) {
          if (baseValue !== undefined) writeNativeProperty(object, property, baseValue);
          continue;
        }
        let sumWeights = 0;
        for (const entry of list) sumWeights += entry.weight;
        const baseWeight = baseValue !== undefined ? Math.max(0, 1 - sumWeights) : 0;
        const total = sumWeights + baseWeight;
        if (total <= 0) {
          if (baseValue !== undefined) writeNativeProperty(object, property, baseValue);
          continue;
        }
        if (property === 'visible') {
          let bestWeight = baseWeight;
          let bestValue: PoseValue | undefined = baseValue;
          for (const entry of list) {
            if (entry.weight > bestWeight) {
              bestWeight = entry.weight;
              bestValue = entry.value;
            }
          }
          if (bestValue !== undefined) writeNativeProperty(object, property, bestValue);
          continue;
        }
        const result: [number, number, number] = [0, 0, 0];
        if (baseValue !== undefined && baseWeight > 0) {
          const baseVector = baseValue as Vec3;
          result[0] += baseVector[0] * baseWeight;
          result[1] += baseVector[1] * baseWeight;
          result[2] += baseVector[2] * baseWeight;
        }
        for (const entry of list) {
          const vector = entry.value as Vec3;
          result[0] += vector[0] * entry.weight;
          result[1] += vector[1] * entry.weight;
          result[2] += vector[2] * entry.weight;
        }
        result[0] /= total;
        result[1] /= total;
        result[2] /= total;
        writeNativeProperty(object, property, result);
      }
    }
  }

  private advanceProcedural(action: ProceduralAction, deltaSeconds: number): void {
    if (!action.playing || action.speed === 0) return;
    const duration = action.clip.duration;
    let remaining = deltaSeconds * action.speed;
    let guard = 0;
    while (remaining > 0 && guard < 1000) {
      guard += 1;
      if (action.loop === 'once') {
        const next = action.time + remaining;
        if (next >= duration) {
          this.fireEventsForward(action, action.time, duration);
          action.time = duration;
          remaining = 0;
          if (!action.finished) {
            action.finished = true;
            action.playing = false;
            const payload: AnimationFinishedPayload = { clip: action.clip.name };
            this.events.emit('finished', payload);
          }
        } else {
          this.fireEventsForward(action, action.time, next);
          action.time = next;
          remaining = 0;
        }
      } else if (action.loop === 'repeat') {
        const next = action.time + remaining;
        if (next >= duration) {
          this.fireEventsForward(action, action.time, duration);
          action.loopCount += 1;
          const payload: AnimationLoopPayload = { clip: action.clip.name, count: action.loopCount };
          this.events.emit('loop', payload);
          remaining = next - duration;
          action.time = 0;
          this.fireEventsAtZero(action);
        } else {
          this.fireEventsForward(action, action.time, next);
          action.time = next;
          remaining = 0;
        }
      } else {
        const next = action.time + remaining * action.direction;
        if (action.direction === 1) {
          if (next >= duration) {
            this.fireEventsForward(action, action.time, duration);
            remaining -= duration - action.time;
            action.time = duration;
            action.direction = -1;
            action.loopCount += 1;
            const payload: AnimationLoopPayload = { clip: action.clip.name, count: action.loopCount };
            this.events.emit('loop', payload);
          } else {
            this.fireEventsForward(action, action.time, next);
            action.time = next;
            remaining = 0;
          }
        } else if (next <= 0) {
          remaining -= action.time;
          action.time = 0;
          action.direction = 1;
          action.loopCount += 1;
          const payload: AnimationLoopPayload = { clip: action.clip.name, count: action.loopCount };
          this.events.emit('loop', payload);
          this.fireEventsAtZero(action);
        } else {
          action.time = next;
          remaining = 0;
        }
      }
    }
    if (guard >= 1000 && duration > 0) {
      action.time = action.time % duration;
      if (action.time < 0) action.time = 0;
    }
  }

  private fireEventsForward(action: ProceduralAction, from: number, to: number): void {
    if (to <= from) return;
    for (const event of action.clip.events) {
      if (event.time > from && event.time <= to) {
        this.emitClipEvent(action, event);
      }
    }
  }

  private fireEventsAtZero(action: ProceduralAction): void {
    for (const event of action.clip.events) {
      if (event.time === 0) this.emitClipEvent(action, event);
    }
  }

  private emitClipEvent(action: ProceduralAction, event: ResolvedEvent): void {
    const payload: AnimationEventPayload = {
      clip: action.clip.name,
      name: event.name,
      time: event.time,
      ...(event.payload !== undefined ? { payload: event.payload } : {}),
    };
    this.events.emit('event', payload);
  }

  private emitClipChange(clip: string | null, previous: string | null): void {
    const payload: AnimationClipChangePayload = { clip, previous };
    this.events.emit('clip', payload);
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This animation player is disposed.', {
        hint: 'Create a new player with nx.animations.createPlayer().',
      });
    }
    if (this.targetDisposed) {
      throw new NexusError('DISPOSED', 'The animation target is disposed.', {
        hint: 'Create a new player for a live asset instance.',
      });
    }
  }
}


