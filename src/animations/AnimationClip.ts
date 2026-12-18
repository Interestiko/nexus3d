import { createId } from '../core/ids.js';
import type { AnimationLoopMode, NexusAnimationClip } from './types.js';
import type { ResolvedEvent, ResolvedTrack } from './validation.js';

/** @internal A procedural animation clip with resolved tracks and events. */
export class AnimationClip implements NexusAnimationClip {
  readonly id: string;
  readonly name: string;
  readonly duration: number;
  readonly defaultLoop: AnimationLoopMode;
  private readonly resolvedTracks: readonly ResolvedTrack[];
  private readonly resolvedEvents: readonly ResolvedEvent[];
  private readonly eventNameList: readonly string[];
  private readonly onDispose: (clip: AnimationClip) => void;
  private disposedFlag = false;

  constructor(
    name: string | undefined,
    duration: number,
    tracks: readonly ResolvedTrack[],
    events: readonly ResolvedEvent[],
    loop: AnimationLoopMode,
    onDispose: (clip: AnimationClip) => void,
  ) {
    this.id = createId('clip');
    this.name = name ?? this.id;
    this.duration = duration;
    this.defaultLoop = loop;
    this.resolvedTracks = tracks;
    this.resolvedEvents = events;
    this.onDispose = onDispose;
    const names: string[] = [];
    const seen = new Set<string>();
    for (const event of events) {
      if (!seen.has(event.name)) {
        seen.add(event.name);
        names.push(event.name);
      }
    }
    this.eventNameList = Object.freeze(names);
  }

  get trackCount(): number {
    return this.resolvedTracks.length;
  }

  get eventNames(): readonly string[] {
    return this.eventNameList;
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  /** @internal Resolved procedural tracks. */
  get tracks(): readonly ResolvedTrack[] {
    return this.resolvedTracks;
  }

  /** @internal Resolved events sorted by time. */
  get events(): readonly ResolvedEvent[] {
    return this.resolvedEvents;
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    this.onDispose(this);
  }
}
