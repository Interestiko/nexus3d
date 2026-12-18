import { BoxGeometry, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { AnimationManager } from '../../src/animations/AnimationManager.js';
import type {
  AnimationEventPayload,
  AnimationLoopPayload,
  NexusAnimationClip,
  NexusObject,
} from '../../src/index.js';

function makeManager(): AnimationManager {
  return new AnimationManager({ isEngineDisposed: () => false });
}

function makeTarget(): { target: NexusObject; mesh: Mesh } {
  const mesh = new Mesh(new BoxGeometry(1, 1, 1));
  const target = {
    id: 'object-1',
    name: 'object-1',
    disposed: false,
    mesh,
  } as unknown as NexusObject;
  return { target, mesh };
}

describe('animation clips and playback', () => {
  it('samples procedural tracks, fires events, and finishes once clips', () => {
    const manager = makeManager();
    const { target, mesh } = makeTarget();
    const clip = manager.createClip({
      name: 'move',
      loop: 'once',
      tracks: [
        {
          target,
          property: 'position',
          keys: [
            { time: 0, value: [0, 0, 0] },
            { time: 1, value: [10, 0, 0] },
          ],
        },
      ],
      events: [
        { name: 'half', time: 0.5, payload: { step: 1 } },
        { name: 'end', time: 1 },
      ],
    });
    expect(clip.duration).toBe(1);
    expect(clip.trackCount).toBe(1);
    expect(clip.eventNames).toEqual(['half', 'end']);

    const player = manager.createPlayer();
    const events: AnimationEventPayload[] = [];
    const finished: string[] = [];
    const clips: Array<string | null> = [];
    player.on('event', (event) => events.push(event));
    player.on('finished', ({ clip: name }) => finished.push(name));
    player.on('clip', ({ clip: name }) => clips.push(name));

    player.play(clip);
    expect(player.currentClip).toBe('move');
    expect(player.playing).toBe(true);
    expect(clips).toEqual(['move']);

    player.update(0.25);
    expect(mesh.position.x).toBeCloseTo(2.5);
    expect(events).toEqual([]);

    player.update(0.25);
    expect(mesh.position.x).toBeCloseTo(5);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ clip: 'move', name: 'half', time: 0.5, payload: { step: 1 } });

    player.update(0.5);
    expect(mesh.position.x).toBeCloseTo(10);
    expect(events.map((event) => event.name)).toEqual(['half', 'end']);
    expect(finished).toEqual(['move']);
    expect(player.playing).toBe(false);
    expect(player.snapshot()).toMatchObject({
      clip: 'move',
      time: 1,
      duration: 1,
      playing: false,
      actions: 1,
    });

    player.dispose();
    expect(player.disposed).toBe(true);
    expect(manager.snapshot().players).toBe(0);
    expect(() => player.play(clip)).toThrowError(expect.objectContaining({ code: 'DISPOSED' }));
  });

  it('loops repeat clips and fires events on each pass', () => {
    const manager = makeManager();
    const { target, mesh } = makeTarget();
    const clip = manager.createClip({
      name: 'spin',
      duration: 1,
      tracks: [
        {
          target,
          property: 'position',
          keys: [
            { time: 0, value: [0, 0, 0] },
            { time: 1, value: [4, 0, 0] },
          ],
        },
      ],
      events: [
        { name: 'start', time: 0 },
        { name: 'mid', time: 0.5 },
      ],
    });
    const player = manager.createPlayer();
    const events: AnimationEventPayload[] = [];
    const loops: AnimationLoopPayload[] = [];
    player.on('event', (event) => events.push(event));
    player.on('loop', (loop) => loops.push(loop));
    player.play(clip);
    expect(events.map((event) => event.name)).toEqual(['start']);

    player.update(0.25);
    expect(mesh.position.x).toBeCloseTo(1);
    player.update(0.5);
    expect(mesh.position.x).toBeCloseTo(3);
    expect(events.map((event) => event.name)).toEqual(['start', 'mid']);
    player.update(0.5);
    expect(loops).toEqual([{ clip: 'spin', count: 1 }]);
    expect(player.currentTime).toBeCloseTo(0.25);
    expect(mesh.position.x).toBeCloseTo(1);
    expect(events.map((event) => event.name)).toEqual(['start', 'mid', 'start']);

    player.update(0.25);
    expect(events.map((event) => event.name)).toEqual(['start', 'mid', 'start', 'mid']);
    expect(loops).toHaveLength(1);
  });

  it('supports pingpong playback', () => {
    const manager = makeManager();
    const { target, mesh } = makeTarget();
    const clip = manager.createClip({
      name: 'ping',
      loop: 'pingpong',
      tracks: [
        {
          target,
          property: 'position',
          keys: [
            { time: 0, value: [0, 0, 0] },
            { time: 1, value: [2, 0, 0] },
          ],
        },
      ],
    });
    const player = manager.createPlayer();
    const loops: AnimationLoopPayload[] = [];
    player.on('loop', (loop) => loops.push(loop));
    player.play(clip);
    player.update(1.25);
    expect(player.currentTime).toBeCloseTo(0.75);
    expect(mesh.position.x).toBeCloseTo(1.5);
    expect(loops).toEqual([{ clip: 'ping', count: 1 }]);
    player.update(0.75);
    expect(player.currentTime).toBeCloseTo(0);
    expect(mesh.position.x).toBeCloseTo(0);
    expect(loops).toHaveLength(2);
    player.update(0.25);
    expect(player.currentTime).toBeCloseTo(0.25);
    expect(mesh.position.x).toBeCloseTo(0.5);
  });

  it('blends clips with crossFadeTo and fades in from the base pose', () => {
    const manager = makeManager();
    const { target, mesh } = makeTarget();
    mesh.position.set(5, 0, 0);
    const first = manager.createClip({
      name: 'first',
      duration: 1,
      tracks: [
        {
          target,
          property: 'position',
          keys: [
            { time: 0, value: [10, 0, 0] },
            { time: 1, value: [10, 0, 0] },
          ],
        },
      ],
    });
    const second = manager.createClip({
      name: 'second',
      duration: 1,
      tracks: [
        {
          target,
          property: 'position',
          keys: [{ time: 0, value: [100, 0, 0] }],
        },
      ],
    });
    const player = manager.createPlayer();
    player.play(first, { fadeIn: 1 });
    player.update(0.5);
    expect(mesh.position.x).toBeCloseTo(7.5);
    player.update(0.5);
    expect(mesh.position.x).toBeCloseTo(10);

    player.crossFadeTo(second, 0.5);
    expect(player.currentClip).toBe('second');
    player.update(0.25);
    // First clip is at 10 with weight 0.5, second is 100 with weight 0.5.
    expect(mesh.position.x).toBeCloseTo(55);
    expect(player.snapshot().actions).toBe(2);
    player.update(0.25);
    expect(mesh.position.x).toBeCloseTo(100);
    expect(player.snapshot().actions).toBe(1);

    player.stop({ fadeOut: 0.5 });
    expect(player.currentClip).toBeNull();
    player.update(0.25);
    expect(mesh.position.x).toBeCloseTo(52.5);
    player.update(0.25);
    expect(mesh.position.x).toBeCloseTo(5);
    expect(player.snapshot().actions).toBe(0);
  });

  it('supports pause, resume, seek, speed, and weight controls', () => {
    const manager = makeManager();
    const { target, mesh } = makeTarget();
    const clip = manager.createClip({
      name: 'linear',
      duration: 2,
      loop: 'once',
      tracks: [
        {
          target,
          property: 'position',
          keys: [
            { time: 0, value: [0, 0, 0] },
            { time: 2, value: [20, 0, 0] },
          ],
        },
      ],
    });
    const player = manager.createPlayer();
    player.play(clip);
    player.setSpeed(2);
    player.update(0.25);
    expect(mesh.position.x).toBeCloseTo(5);
    player.pause();
    expect(player.paused).toBe(true);
    expect(player.playing).toBe(false);
    player.update(1);
    expect(mesh.position.x).toBeCloseTo(5);
    player.resume();
    expect(player.playing).toBe(true);
    player.seek(1);
    expect(player.currentTime).toBe(1);
    expect(mesh.position.x).toBeCloseTo(10);
    player.setWeight(0.5);
    expect(mesh.position.x).toBeCloseTo(5);
    player.setWeight(1);
    expect(mesh.position.x).toBeCloseTo(10);
    player.update(0.5);
    expect(player.currentTime).toBeCloseTo(2);
    expect(mesh.position.x).toBeCloseTo(20);
  });

  it('animates rotation in degrees, scale, and visible with easing', () => {
    const manager = makeManager();
    const { target, mesh } = makeTarget();
    const clip = manager.createClip({
      name: 'props',
      duration: 1,
      loop: 'once',
      tracks: [
        {
          target,
          property: 'rotation',
          keys: [
            { time: 0, value: [0, 0, 0], easing: 'easeIn' },
            { time: 1, value: [90, 180, 0] },
          ],
        },
        {
          target,
          property: 'scale',
          keys: [
            { time: 0, value: [1, 1, 1], easing: 'step' },
            { time: 1, value: [2, 2, 2] },
          ],
        },
        {
          target,
          property: 'visible',
          keys: [
            { time: 0, value: true },
            { time: 0.5, value: false },
          ],
        },
      ],
    });
    const player = manager.createPlayer();
    player.play(clip);
    player.update(0.25);
    expect(mesh.rotation.x).toBeCloseTo((5.625 * Math.PI) / 180);
    expect(mesh.scale.x).toBeCloseTo(1);
    expect(mesh.visible).toBe(true);
    player.update(0.25);
    expect(mesh.rotation.x).toBeCloseTo((22.5 * Math.PI) / 180);
    expect(mesh.rotation.y).toBeCloseTo((45 * Math.PI) / 180);
    expect(mesh.visible).toBe(false);
    player.update(0.5);
    expect(mesh.scale.x).toBeCloseTo(2);
  });

  it('resolves procedural clips by name and index and validates options', () => {
    const manager = makeManager();
    const { target } = makeTarget();
    const clip = manager.createClip({
      name: 'named',
      duration: 1,
      tracks: [
        {
          target,
          property: 'position',
          keys: [{ time: 0, value: [0, 0, 0] }],
        },
      ],
    });
    const player = manager.createPlayer();
    player.play('named');
    expect(player.currentClip).toBe('named');
    player.play(0);
    expect(player.currentClip).toBe('named');
    expect(() => player.play('missing')).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION' }),
    );
    expect(() =>
      manager.createClip({
        name: 'bad',
        tracks: [
          {
            target,
            property: 'position',
            keys: [
              { time: 1, value: [0, 0, 0] },
              { time: 0.5, value: [1, 0, 0] },
            ],
          },
        ],
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_OPTION' }));
    expect(() =>
      manager.createClip({
        name: 'short',
        duration: 0.5,
        tracks: [
          {
            target,
            property: 'position',
            keys: [
              { time: 0, value: [0, 0, 0] },
              { time: 1, value: [1, 0, 0] },
            ],
          },
        ],
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_OPTION' }));
    expect(() =>
      manager.createClip({
        name: 'duplicate',
        tracks: [
          {
            target,
            property: 'position',
            keys: [{ time: 0, value: [0, 0, 0] }],
          },
          {
            target,
            property: 'position',
            keys: [{ time: 0, value: [1, 0, 0] }],
          },
        ],
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_OPTION' }));

    clip.dispose();
    expect(clip.disposed).toBe(true);
    expect(() => player.play(clip)).toThrowError(expect.objectContaining({ code: 'DISPOSED' }));
    expect(manager.snapshot()).toMatchObject({ clips: 0, players: 1 });
    const errors = manager.disposeAll();
    expect(errors).toEqual([]);
    expect(player.disposed).toBe(true);
    expect(manager.snapshot()).toEqual({ clips: 0, players: 0, activePlayers: 0 });
  });

  it('stops a player when its procedural clip is disposed', () => {
    const manager = makeManager();
    const { target, mesh } = makeTarget();
    const clip = manager.createClip({
      name: 'temp',
      duration: 1,
      tracks: [
        {
          target,
          property: 'position',
          keys: [{ time: 0, value: [3, 0, 0] }],
        },
      ],
    });
    const player = manager.createPlayer();
    player.play(clip);
    expect(mesh.position.x).toBeCloseTo(3);
    clip.dispose();
    expect(player.currentClip).toBeNull();
    expect(player.playing).toBe(false);
    expect(mesh.position.x).toBeCloseTo(0);
    player.update(0.1);
    expect(player.currentClip).toBeNull();
    expect(mesh.position.x).toBeCloseTo(0);
  });

  it('keeps the speed set before play as the default for later clips', () => {
    const manager = makeManager();
    const { target, mesh } = makeTarget();
    const clip = manager.createClip({
      name: 'fast',
      duration: 1,
      loop: 'once',
      tracks: [
        {
          target,
          property: 'position',
          keys: [
            { time: 0, value: [0, 0, 0] },
            { time: 1, value: [20, 0, 0] },
          ],
        },
      ],
    });
    const player = manager.createPlayer();
    player.setSpeed(2);
    player.play(clip);
    expect(player.snapshot().speed).toBe(2);
    player.update(0.25);
    expect(mesh.position.x).toBeCloseTo(10);
    player.stop();
    player.play(clip);
    expect(player.snapshot().speed).toBe(2);
    player.play(clip, { speed: 3 });
    expect(player.snapshot().speed).toBe(3);
    player.dispose();
  });
});

describe('animation manager integration', () => {
  it('tracks active players and disposes clips', () => {
    const manager = makeManager();
    const { target } = makeTarget();
    const clip: NexusAnimationClip = manager.createClip({
      name: 'idle',
      duration: 1,
      tracks: [
        {
          target,
          property: 'position',
          keys: [{ time: 0, value: [0, 0, 0] }],
        },
      ],
    });
    const player = manager.createPlayer({ name: 'hero' });
    expect(player.name).toBe('hero');
    expect(manager.snapshot()).toEqual({ clips: 1, players: 1, activePlayers: 0 });
    player.play(clip);
    expect(manager.snapshot().activePlayers).toBe(1);
    manager.update(0.1);
    expect(player.currentTime).toBeCloseTo(0.1);
    expect(manager.listClips()).toEqual([clip]);
    expect(manager.listPlayers()).toEqual([player]);
  });
});
