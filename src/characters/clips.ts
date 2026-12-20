import { Euler, Quaternion, Vector3 } from 'three';
import type { CharacterState } from './types.js';

/** @internal Rest transforms needed to evaluate a clip. */
export interface RestPose {
  readonly quats: ReadonlyMap<string, Quaternion>;
  readonly positions: ReadonlyMap<string, Vector3>;
  readonly scales: ReadonlyMap<string, Vector3>;
}

/** @internal Mutable pose produced by one clip evaluation. */
export interface PoseFrame {
  readonly quats: Map<string, Quaternion>;
  readonly positions: Map<string, Vector3>;
}

/** @internal Evaluated clip definition. */
export interface ClipSpec {
  readonly state: CharacterState;
  readonly duration: number;
  readonly loop: 'once' | 'repeat' | 'pingpong';
  readonly evaluate: (u: number, frame: PoseFrame, rest: RestPose) => void;
  readonly rootSpeed: (u: number) => number;
}

/** @internal Clip table for one generated character archetype. */
export interface ClipLibrary {
  readonly clips: ReadonlyMap<CharacterState, ClipSpec>;
  readonly defaultState: CharacterState;
}

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

/** @internal Creates an empty pose frame. */
export function createPoseFrame(): PoseFrame {
  return { quats: new Map(), positions: new Map() };
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smooth(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function env(
  u: number,
  upStart: number,
  upEnd: number,
  downStart: number,
  downEnd: number,
): number {
  const up = smooth((u - upStart) / Math.max(1e-5, upEnd - upStart));
  const down = smooth((u - downStart) / Math.max(1e-5, downEnd - downStart));
  return up * (1 - down);
}

function setRot(
  frame: PoseFrame,
  rest: RestPose,
  joint: string,
  xDeg: number,
  yDeg: number,
  zDeg: number,
): void {
  const restQ = rest.quats.get(joint);
  if (restQ === undefined) return;
  if (!Number.isFinite(xDeg) || !Number.isFinite(yDeg) || !Number.isFinite(zDeg)) return;
  const delta = new Quaternion().setFromEuler(
    new Euler(xDeg * DEG, yDeg * DEG, zDeg * DEG, 'XYZ'),
  );
  frame.quats.set(joint, restQ.clone().multiply(delta));
}

/** @internal Adds a local rotation on top of a pose-frame rotation. */
export function addRot(
  frame: PoseFrame,
  rest: RestPose,
  joint: string,
  xDeg: number,
  yDeg: number,
  zDeg: number,
): void {
  const base = frame.quats.get(joint) ?? rest.quats.get(joint);
  if (base === undefined) return;
  const delta = new Quaternion().setFromEuler(
    new Euler(xDeg * DEG, yDeg * DEG, zDeg * DEG, 'XYZ'),
  );
  frame.quats.set(joint, base.clone().multiply(delta));
}

function setOffset(
  frame: PoseFrame,
  rest: RestPose,
  joint: string,
  x: number,
  y: number,
  z: number,
): void {
  const restPosition = rest.positions.get(joint);
  if (restPosition === undefined) return;
  const current = frame.positions.get(joint) ?? restPosition;
  frame.positions.set(joint, current.clone().add(new Vector3(x, y, z)));
}

function makeClip(
  state: CharacterState,
  duration: number,
  loop: 'once' | 'repeat' | 'pingpong',
  evaluate: ClipSpec['evaluate'],
  rootSpeed: ClipSpec['rootSpeed'] = () => 0,
): ClipSpec {
  return { state, duration, loop, evaluate, rootSpeed };
}

function constantSpeed(speed: number): ClipSpec['rootSpeed'] {
  return () => speed;
}

// ---------------------------------------------------------------------------
// Humanoid clips
// ---------------------------------------------------------------------------

function humanoidClips(motionScale: number): ClipLibrary {
  const clips = new Map<CharacterState, ClipSpec>();

  clips.set(
    'idle',
    makeClip('idle', 4.0, 'repeat', (u, frame, rest) => {
      const a = u * TAU;
      const breath = Math.sin(a);
      const sway = Math.sin(a + 0.7);
      setOffset(frame, rest, 'hips', 0.004 * sway, 0.005 * breath, 0);
      setRot(frame, rest, 'hips', 0.8 * breath, 2.2 * sway, 0.6 * sway);
      setRot(frame, rest, 'spine', 1.8 * breath, 1.6 * Math.sin(a + 0.4), 0.5 * sway);
      setRot(frame, rest, 'chest', -2.2 * breath, 1.2 * Math.sin(a + 0.9), 0);
      setRot(frame, rest, 'neck', -1.2 * breath, 2.8 * Math.sin(a + 1.1), 0);
      setRot(frame, rest, 'head', 0.8 * breath, 5.5 * Math.sin(a + 0.5), 1.2 * sway);
      setRot(frame, rest, 'jaw', 1.2 * Math.max(0, Math.sin(a * 2)), 0, 0);
      for (const [suffix, side] of [
        ['L', 1],
        ['R', -1],
      ] as const) {
        setRot(frame, rest, `upperArm.${suffix}`, 1.5 * breath, 0, side * (4 + 1.2 * breath));
        setRot(
          frame,
          rest,
          `forearm.${suffix}`,
          -8 + 2 * breath * side,
          side * 3,
          side * 1.5,
        );
        setRot(frame, rest, `hand.${suffix}`, -2 + 1.5 * Math.sin(a + side), 0, side * 2);
        setRot(frame, rest, `thigh.${suffix}`, 1.8 * sway * side, 0, side * 0.5);
        setRot(frame, rest, `shin.${suffix}`, 3.5 + 1.2 * breath, 0, 0);
        setRot(frame, rest, `foot.${suffix}`, -2.5 - 0.8 * breath, 0, 0);
      }
    }),
  );

  clips.set(
    'walk',
    makeClip(
      'walk',
      1.15,
      'repeat',
      (u, frame, rest) => {
        const a = u * TAU;
        const s = Math.sin(a);
        const c = Math.cos(a);
        setOffset(frame, rest, 'hips', 0.008 * c, 0.012 * Math.cos(2 * a), 0);
        setRot(frame, rest, 'hips', 2.5, -4.5 * s, 2.2 * s);
        setRot(frame, rest, 'spine', 3.4, 5.5 * s, -1.5 * s);
        setRot(frame, rest, 'chest', 2.2, -7.5 * s, -1.2 * s);
        setRot(frame, rest, 'neck', -2.4, 2.8 * s, 0);
        setRot(frame, rest, 'head', -1.5, 2.5 * s, 0.8 * c);
        for (const [suffix, side, phase] of [
          ['L', 1, 1],
          ['R', -1, -1],
        ] as const) {
          const forward = s * phase;
          const back = Math.max(0, -forward);
          setRot(frame, rest, `thigh.${suffix}`, -30 * forward, 0, side * 1.5);
          setRot(frame, rest, `shin.${suffix}`, 8 + 38 * back, 0, 0);
          setRot(frame, rest, `foot.${suffix}`, -6 - 9 * back, 0, 0);
          setRot(frame, rest, `toe.${suffix}`, 5 + 10 * Math.max(0, forward), 0, 0);
          setRot(frame, rest, `upperArm.${suffix}`, 27 * forward, 0, side * (6 + 1.5 * c));
          setRot(frame, rest, `forearm.${suffix}`, -22 - 8 * forward, side * 4, 0);
          setRot(frame, rest, `hand.${suffix}`, -4 + 4 * forward, 0, side * 2);
        }
      },
      constantSpeed(1.45 * motionScale),
    ),
  );

  clips.set(
    'run',
    makeClip(
      'run',
      0.72,
      'repeat',
      (u, frame, rest) => {
        const a = u * TAU;
        const s = Math.sin(a);
        const c = Math.cos(a);
        setOffset(frame, rest, 'hips', 0.012 * c, 0.028 * Math.cos(2 * a) - 0.015, 0);
        setRot(frame, rest, 'hips', 8 + 2 * c, -8 * s, 3 * s);
        setRot(frame, rest, 'spine', 10, 9.5 * s, -2 * s);
        setRot(frame, rest, 'chest', 5, -12.5 * s, -1.5 * s);
        setRot(frame, rest, 'neck', -8, 4 * s, 0);
        setRot(frame, rest, 'head', -6, 3.5 * s, 1 * c);
        setRot(frame, rest, 'jaw', 4 + 2 * Math.sin(a * 2), 0, 0);
        for (const [suffix, side, phase] of [
          ['L', 1, 1],
          ['R', -1, -1],
        ] as const) {
          const forward = s * phase;
          const back = Math.max(0, -forward);
          setRot(frame, rest, `thigh.${suffix}`, -52 * forward - 8, 0, side * 2);
          setRot(frame, rest, `shin.${suffix}`, 18 + 68 * back, 0, 0);
          setRot(frame, rest, `foot.${suffix}`, -12 - 14 * back, 0, 0);
          setRot(frame, rest, `toe.${suffix}`, 8 + 16 * Math.max(0, forward), 0, 0);
          setRot(frame, rest, `upperArm.${suffix}`, 50 * forward, 0, side * 8);
          setRot(frame, rest, `forearm.${suffix}`, -72 - 15 * forward, side * 5, 0);
          setRot(frame, rest, `hand.${suffix}`, -6 + 5 * forward, 0, side * 2);
        }
      },
      constantSpeed(3.8 * motionScale),
    ),
  );

  clips.set(
    'turn',
    makeClip('turn', 1.0, 'repeat', (u, frame, rest) => {
      const a = u * TAU;
      const s = Math.sin(a);
      const c = Math.cos(a);
      setOffset(frame, rest, 'hips', 0.025 * s, -0.012 * Math.abs(s), 0);
      setRot(frame, rest, 'hips', 0, 12 * s, 3.2 * s);
      setRot(frame, rest, 'spine', 1.5, 12 * s + 3 * c, -1.5 * s);
      setRot(frame, rest, 'chest', 1, 14 * Math.sin(a + 0.25), -1 * s);
      setRot(frame, rest, 'neck', -1, 8 * Math.sin(a + 0.4), 0);
      setRot(frame, rest, 'head', -1, 14 * Math.sin(a + 0.55), 1.5 * c);
      for (const [suffix, side, phase] of [
        ['L', 1, 1],
        ['R', -1, -1],
      ] as const) {
        const forward = s * phase;
        setRot(frame, rest, `thigh.${suffix}`, 13 * forward, 0, side * 1.5);
        setRot(frame, rest, `shin.${suffix}`, 9 + 12 * Math.max(0, -forward), 0, 0);
        setRot(frame, rest, `foot.${suffix}`, -4, side * 10 * s, 0);
        setRot(frame, rest, `upperArm.${suffix}`, 16 * forward, 0, side * (9 + 3 * s));
        setRot(frame, rest, `forearm.${suffix}`, -22 - 6 * forward, side * 4, 0);
      }
    }),
  );

  clips.set(
    'reach',
    makeClip('reach', 1.05, 'once', (u, frame, rest) => {
      const reach = env(u, 0.04, 0.4, 0.72, 0.98);
      const settle = env(u, 0.0, 0.18, 0.2, 0.5);
      setOffset(frame, rest, 'hips', -0.015 * reach, -0.01 * reach, 0.035 * reach);
      setRot(frame, rest, 'hips', 2 * reach, -6 * reach, -1.5 * reach);
      setRot(frame, rest, 'spine', 4 * reach - 3 * settle, -9 * reach, -2 * reach);
      setRot(frame, rest, 'chest', 3 * reach, -12 * reach, -1 * reach);
      setRot(frame, rest, 'neck', -2 * reach, 5 * reach, 0);
      setRot(frame, rest, 'head', -4 * reach, 7 * reach, 0);
      setRot(frame, rest, 'upperArm.R', -72 * reach, -14 * reach, -17 * reach);
      setRot(frame, rest, 'forearm.R', -24 + 16 * reach, 5 * reach, 0);
      setRot(frame, rest, 'hand.R', -10 * reach, 0, -6 * reach);
      setRot(frame, rest, 'upperArm.L', 24 * reach, 0, 12 + 7 * reach);
      setRot(frame, rest, 'forearm.L', -26 - 8 * reach, 4, 0);
      setRot(frame, rest, 'thigh.L', -8 * reach, 0, 1.5);
      setRot(frame, rest, 'thigh.R', 7 * reach, 0, -1.5);
      setRot(frame, rest, 'shin.L', 5 + 8 * reach, 0, 0);
      setRot(frame, rest, 'shin.R', 5 + 7 * reach, 0, 0);
      setRot(frame, rest, 'foot.L', -4 - 4 * reach, 0, 0);
      setRot(frame, rest, 'foot.R', -4 - 4 * reach, 0, 0);
      setRot(frame, rest, 'jaw', 2 + 3 * reach, 0, 0);
    }),
  );

  clips.set(
    'attack',
    makeClip('attack', 0.85, 'once', (u, frame, rest) => {
      const windup = env(u, 0.01, 0.28, 0.28, 0.46);
      const strike = env(u, 0.28, 0.44, 0.6, 0.94);
      setOffset(frame, rest, 'hips', 0.02 * windup - 0.035 * strike, -0.03 * strike, 0.05 * strike);
      setRot(frame, rest, 'hips', 3 * strike, 13 * windup - 17 * strike, 2 * strike);
      setRot(frame, rest, 'spine', -4 * windup + 12 * strike, 10 * windup - 21 * strike, 0);
      setRot(frame, rest, 'chest', -3 * windup + 6 * strike, 15 * windup - 27 * strike, 0);
      setRot(frame, rest, 'neck', -2 * windup + 3 * strike, -7 * windup + 15 * strike, 0);
      setRot(frame, rest, 'head', 2 * windup - 4 * strike, -6 * windup + 17 * strike, 0);
      setRot(frame, rest, 'jaw', 5 * windup + 8 * strike, 0, 0);
      setRot(
        frame,
        rest,
        'upperArm.R',
        30 * windup - 98 * strike,
        -28 * windup + 38 * strike,
        -24 * windup - 6 * strike,
      );
      setRot(frame, rest, 'forearm.R', -96 * windup - 12 * strike - 8, 0, 0);
      setRot(frame, rest, 'hand.R', -12 * windup - 16 * strike, 0, 0);
      setRot(frame, rest, 'upperArm.L', -28 * strike, 10 * strike, 12 + 8 * windup);
      setRot(frame, rest, 'forearm.L', -18 - 45 * strike, 4, 0);
      for (const [suffix, side, phase] of [
        ['L', 1, 1],
        ['R', -1, -1],
      ] as const) {
        setRot(frame, rest, `thigh.${suffix}`, (5 * windup - 16 * strike) * phase, 0, side * 2);
        setRot(frame, rest, `shin.${suffix}`, 8 + 9 * windup + 15 * strike, 0, 0);
        setRot(frame, rest, `foot.${suffix}`, -4 - 4 * strike, 0, 0);
      }
    }),
  );

  clips.set(
    'hit',
    makeClip('hit', 0.45, 'once', (u, frame, rest) => {
      const impact = env(u, 0, 0.08, 0.3, 1);
      setOffset(frame, rest, 'hips', 0.015 * impact, -0.02 * impact, -0.055 * impact);
      setRot(frame, rest, 'hips', -5 * impact, -10 * impact, -2 * impact);
      setRot(frame, rest, 'spine', -17 * impact, -12 * impact, -3 * impact);
      setRot(frame, rest, 'chest', -12 * impact, -6 * impact, 5 * impact);
      setRot(frame, rest, 'neck', 10 * impact, 4 * impact, 0);
      setRot(frame, rest, 'head', 15 * impact, 8 * impact, 2 * impact);
      setRot(frame, rest, 'jaw', 8 * impact, 0, 0);
      setRot(frame, rest, 'upperArm.L', 25 * impact, 0, 12 + 20 * impact);
      setRot(frame, rest, 'upperArm.R', 20 * impact, 0, -12 - 18 * impact);
      setRot(frame, rest, 'forearm.L', -10 - 32 * impact, 4, 0);
      setRot(frame, rest, 'forearm.R', -10 - 28 * impact, -4, 0);
      setRot(frame, rest, 'thigh.L', -10 * impact, 0, 1.5);
      setRot(frame, rest, 'thigh.R', 16 * impact, 0, -1.5);
      setRot(frame, rest, 'shin.L', 5 + 12 * impact, 0, 0);
      setRot(frame, rest, 'shin.R', 5 + 18 * impact, 0, 0);
      setRot(frame, rest, 'foot.L', -3 - 6 * impact, 0, 0);
      setRot(frame, rest, 'foot.R', -3 - 5 * impact, 0, 0);
    }),
  );

  clips.set(
    'fall',
    makeClip('fall', 1.0, 'once', (u, frame, rest) => {
      const crouch = smooth(u / 0.35);
      const collapse = smooth((u - 0.22) / 0.55);
      setOffset(frame, rest, 'hips', 0, -0.38 * collapse - 0.06 * crouch, -0.04 * collapse);
      setRot(frame, rest, 'hips', 14 * collapse, 6 * collapse, -5 * collapse);
      setRot(frame, rest, 'spine', 28 * collapse + 4 * crouch, 8 * collapse, -4 * collapse);
      setRot(frame, rest, 'chest', 22 * collapse, 5 * collapse, 0);
      setRot(frame, rest, 'neck', 10 * collapse, -4 * collapse, 0);
      setRot(frame, rest, 'head', 14 * collapse, -6 * collapse, 3 * collapse);
      setRot(frame, rest, 'jaw', 8 * collapse, 0, 0);
      setRot(frame, rest, 'upperArm.L', -58 * collapse, 0, 14 + 12 * collapse);
      setRot(frame, rest, 'upperArm.R', -72 * collapse, 0, -14 - 12 * collapse);
      setRot(frame, rest, 'forearm.L', -18 - 38 * collapse, 5, 0);
      setRot(frame, rest, 'forearm.R', -18 - 30 * collapse, -5, 0);
      setRot(frame, rest, 'hand.L', -12 * collapse, 0, 0);
      setRot(frame, rest, 'hand.R', -12 * collapse, 0, 0);
      setRot(frame, rest, 'thigh.L', -68 * collapse - 10 * crouch, 0, 5 * collapse + 1.5);
      setRot(frame, rest, 'thigh.R', -42 * collapse - 8 * crouch, 0, -5 * collapse - 1.5);
      setRot(frame, rest, 'shin.L', 8 + 100 * collapse + 20 * crouch, 0, 0);
      setRot(frame, rest, 'shin.R', 8 + 82 * collapse + 16 * crouch, 0, 0);
      setRot(frame, rest, 'foot.L', -4 - 24 * collapse, 0, 0);
      setRot(frame, rest, 'foot.R', -4 - 20 * collapse, 0, 0);
    }),
  );

  return { clips, defaultState: 'idle' };
}

// ---------------------------------------------------------------------------
// Creature clips: hollow stalker
// ---------------------------------------------------------------------------

function stalkerClips(motionScale: number): ClipLibrary {
  const clips = new Map<CharacterState, ClipSpec>();
  const tails = ['tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'tail6'];

  const setTail = (
    frame: PoseFrame,
    rest: RestPose,
    x: number,
    y: number,
    z: number,
  ): void => {
    tails.forEach((tail, index) => {
      const falloff = 1 - index * 0.09;
      setRot(frame, rest, tail, x * falloff, y * falloff, z * falloff);
    });
  };

  clips.set(
    'idle',
    makeClip('idle', 4.2, 'repeat', (u, frame, rest) => {
      const a = u * TAU;
      const breath = Math.sin(a);
      setOffset(frame, rest, 'hips', 0.008 * Math.sin(a + 0.6), 0.008 * breath, 0);
      setRot(frame, rest, 'hips', 0.8 * breath, 2 * Math.sin(a + 0.3), 1.5 * Math.sin(a + 1));
      setRot(frame, rest, 'spine', 2.2 * breath, 2.5 * Math.sin(a + 0.5), 1.5 * Math.sin(a + 0.8));
      setRot(frame, rest, 'chest', -2.8 * breath, 2 * Math.sin(a + 0.9), -1 * Math.sin(a + 0.8));
      setRot(frame, rest, 'neck1', -2 * breath, 4 * Math.sin(a + 1.1), 2 * Math.sin(a + 0.2));
      setRot(frame, rest, 'neck2', 1.5 * breath, 5 * Math.sin(a + 1.3), -1.5 * Math.sin(a + 0.4));
      setRot(frame, rest, 'head', -2.5 * breath, 8 * Math.sin(a) + 4 * Math.sin(2 * a + 0.6), 2 * Math.sin(a + 0.5));
      setRot(frame, rest, 'jaw', 2.5 + 2 * Math.sin(2 * a + 0.2), 0, 0);
      setRot(frame, rest, 'forelimb.L', 2 * breath, 0, 4 + 2 * Math.sin(a + 0.4));
      setRot(frame, rest, 'forearm.L', -6 + 2.5 * breath, 0, 0);
      setRot(frame, rest, 'hand.L', 1.5 * Math.sin(a + 0.8), 0, 2 * breath);
      setRot(frame, rest, 'forelimb.R', 1.5 * Math.sin(a + 0.7), 0, -3 - 1.5 * Math.sin(a + 0.5));
      setRot(frame, rest, 'forearm.R', -9 - 1.5 * breath, 0, 0);
      setRot(frame, rest, 'hand.R', -1.5 * breath, 0, 0);
      for (const [suffix, side] of [
        ['L', 1],
        ['R', -1],
      ] as const) {
        setRot(frame, rest, `thigh.${suffix}`, 1.2 * breath, 0, side * 1);
        setRot(frame, rest, `shin.${suffix}`, 3 + 1.5 * breath, 0, 0);
        setRot(frame, rest, `foot.${suffix}`, -2 - 0.8 * breath, 0, 0);
      }
      setTail(frame, rest, -4 + 2.5 * Math.sin(a + 0.2), 5 * Math.sin(a + 0.5), 0);
    }),
  );

  clips.set(
    'walk',
    makeClip(
      'walk',
      1.35,
      'repeat',
      (u, frame, rest) => {
        const a = u * TAU;
        const s = Math.sin(a);
        const c = Math.cos(a);
        setOffset(frame, rest, 'hips', 0.014 * c, 0.022 * Math.cos(2 * a), 0);
        setRot(frame, rest, 'hips', 7 + 1.5 * c, -5 * s, 4 * c);
        setRot(frame, rest, 'spine', 10, 5.5 * s, -2 * s);
        setRot(frame, rest, 'chest', 5, -7 * s, -1.5 * s);
        setRot(frame, rest, 'neck1', -4, 4 * s, 2 * c);
        setRot(frame, rest, 'neck2', -4, 3 * s, -1 * c);
        setRot(frame, rest, 'head', 3, 3.5 * s, 1.5 * Math.sin(2 * a));
        setRot(frame, rest, 'jaw', 3 + 2 * Math.abs(s), 0, 0);
        setRot(frame, rest, 'forelimb.L', 20 * s, 0, 4 + 4 * c);
        setRot(frame, rest, 'forearm.L', -30 + 8 * s, 0, 0);
        setRot(frame, rest, 'hand.L', -8 + 5 * s, 0, 2 * s);
        setRot(frame, rest, 'forelimb.R', -13 * s, 0, -3 - 3 * c);
        setRot(frame, rest, 'forearm.R', -19 - 6 * s, 0, 0);
        setRot(frame, rest, 'hand.R', -4 - 3 * s, 0, 0);
        for (const [suffix, side, phase] of [
          ['L', 1, 1],
          ['R', -1, -1],
        ] as const) {
          const forward = s * phase;
          const back = Math.max(0, -forward);
          setRot(frame, rest, `thigh.${suffix}`, -27 * forward - 3, 0, side * 1.5);
          setRot(frame, rest, `shin.${suffix}`, 12 + 30 * back, 0, 0);
          setRot(frame, rest, `foot.${suffix}`, -8 - 13 * back, 0, 0);
          setRot(frame, rest, `toe.${suffix}`, 5 + 13 * Math.max(0, forward), 0, 0);
        }
        setTail(frame, rest, -5, -7 * Math.sin(a - 0.5), 0);
      },
      constantSpeed(1.1 * motionScale),
    ),
  );

  clips.set(
    'run',
    makeClip(
      'run',
      0.82,
      'repeat',
      (u, frame, rest) => {
        const a = u * TAU;
        const s = Math.sin(a);
        const c = Math.cos(a);
        setOffset(frame, rest, 'hips', 0.02 * c, 0.05 * Math.cos(2 * a) - 0.03, 0);
        setRot(frame, rest, 'hips', 15 + 3 * c, -8 * s, 5 * c);
        setRot(frame, rest, 'spine', 20, 9 * s, -3 * s);
        setRot(frame, rest, 'chest', 8, -11 * s, -2 * s);
        setRot(frame, rest, 'neck1', -9, 5 * s, 3 * c);
        setRot(frame, rest, 'neck2', -10, 5 * s, -2 * c);
        setRot(frame, rest, 'head', 7, 4 * s, 2 * c);
        setRot(frame, rest, 'jaw', 8 + 4 * Math.sin(2 * a), 0, 0);
        setRot(frame, rest, 'forelimb.L', 42 * s, -4 * s, 5 + 7 * c);
        setRot(frame, rest, 'forearm.L', -42 + 13 * s, 0, 0);
        setRot(frame, rest, 'hand.L', -12 + 8 * s, 0, 3 * s);
        setRot(frame, rest, 'forelimb.R', -31 * s, 0, -4 - 5 * c);
        setRot(frame, rest, 'forearm.R', -30 - 10 * s, 0, 0);
        setRot(frame, rest, 'hand.R', -7 - 5 * s, 0, 0);
        for (const [suffix, side, phase] of [
          ['L', 1, 1],
          ['R', -1, -1],
        ] as const) {
          const forward = s * phase;
          const back = Math.max(0, -forward);
          setRot(frame, rest, `thigh.${suffix}`, -46 * forward - 5, 0, side * 2);
          setRot(frame, rest, `shin.${suffix}`, 18 + 52 * back, 0, 0);
          setRot(frame, rest, `foot.${suffix}`, -13 - 18 * back, 0, 0);
          setRot(frame, rest, `toe.${suffix}`, 8 + 18 * Math.max(0, forward), 0, 0);
        }
        setTail(frame, rest, -8 - 4 * s, -11 * Math.sin(a - 0.7), 0);
      },
      constantSpeed(3.4 * motionScale),
    ),
  );

  clips.set(
    'stalk',
    makeClip(
      'stalk',
      3.0,
      'repeat',
      (u, frame, rest) => {
        const a = u * TAU;
        const s = Math.sin(a);
        const c = Math.cos(a);
        setOffset(frame, rest, 'hips', 0.012 * c, -0.11 + 0.012 * Math.cos(2 * a), 0.02);
        setRot(frame, rest, 'hips', 18, -4 * s, 3 * c);
        setRot(frame, rest, 'spine', 25, 4.5 * s, -1.5 * s);
        setRot(frame, rest, 'chest', 11, -5 * s, -1 * s);
        setRot(frame, rest, 'neck1', -10, 4 * s, 1.5 * c);
        setRot(frame, rest, 'neck2', -8, 4 * s, -1 * c);
        setRot(frame, rest, 'head', -2 + 3 * Math.sin(a * 2), 10 * Math.sin(a + 0.7), 2 * Math.sin(a + 0.3));
        setRot(frame, rest, 'jaw', 4 + 2 * Math.sin(2 * a + 0.4), 0, 0);
        setRot(frame, rest, 'forelimb.L', -18 + 7 * s, 0, 5 + 2 * c);
        setRot(frame, rest, 'forearm.L', -36 + 5 * s, 0, 0);
        setRot(frame, rest, 'hand.L', -13 + 4 * s, 0, 2);
        setRot(frame, rest, 'forelimb.R', -15 - 5 * s, 0, -4 - 2 * c);
        setRot(frame, rest, 'forearm.R', -23 - 4 * s, 0, 0);
        setRot(frame, rest, 'hand.R', -7 - 3 * s, 0, 0);
        for (const [suffix, side, phase] of [
          ['L', 1, 1],
          ['R', -1, -1],
        ] as const) {
          const forward = s * phase;
          const back = Math.max(0, -forward);
          setRot(frame, rest, `thigh.${suffix}`, -20 * forward - 10, 0, side * 2);
          setRot(frame, rest, `shin.${suffix}`, 34 + 18 * back, 0, 0);
          setRot(frame, rest, `foot.${suffix}`, -20 - 8 * back, 0, 0);
          setRot(frame, rest, `toe.${suffix}`, 10 + 8 * Math.max(0, forward), 0, 0);
        }
        setTail(frame, rest, -10, -4 * Math.sin(a - 0.3), 0);
      },
      constantSpeed(0.6 * motionScale),
    ),
  );

  clips.set(
    'lunge',
    makeClip(
      'lunge',
      0.95,
      'once',
      (u, frame, rest) => {
        const anticipation = env(u, 0.01, 0.2, 0.2, 0.42);
        const launch = env(u, 0.25, 0.4, 0.62, 0.92);
        setOffset(
          frame,
          rest,
          'hips',
          0,
          -0.2 * anticipation - 0.06 * launch,
          0.08 * launch,
        );
        setRot(frame, rest, 'hips', 16 * anticipation + 8 * launch, 0, 0);
        setRot(frame, rest, 'spine', 26 * anticipation + 12 * launch, 0, 0);
        setRot(frame, rest, 'chest', 12 * anticipation + 3 * launch, 0, 0);
        setRot(frame, rest, 'neck1', -18 * anticipation - 22 * launch, 0, 0);
        setRot(frame, rest, 'neck2', -14 * anticipation - 18 * launch, 0, 0);
        setRot(frame, rest, 'head', 10 * anticipation + 14 * launch, 0, 0);
        setRot(frame, rest, 'jaw', 10 * anticipation + 24 * launch, 0, 0);
        setRot(frame, rest, 'forelimb.L', 42 * anticipation - 86 * launch, -8 * launch, 6);
        setRot(frame, rest, 'forearm.L', -55 * anticipation - 16 * launch, 0, 0);
        setRot(frame, rest, 'hand.L', -12 * anticipation - 16 * launch, 0, 0);
        setRot(frame, rest, 'forelimb.R', 25 * anticipation - 55 * launch, 0, -5);
        setRot(frame, rest, 'forearm.R', -32 * anticipation - 12 * launch, 0, 0);
        setRot(frame, rest, 'hand.R', -8 * anticipation - 9 * launch, 0, 0);
        for (const [suffix, side] of [
          ['L', 1],
          ['R', -1],
        ] as const) {
          setRot(frame, rest, `thigh.${suffix}`, -24 * anticipation - 34 * launch, 0, side * 2);
          setRot(frame, rest, `shin.${suffix}`, 46 * anticipation + 20 * launch, 0, 0);
          setRot(frame, rest, `foot.${suffix}`, -22 * anticipation + 8 * launch, 0, 0);
          setRot(frame, rest, `toe.${suffix}`, 10 * launch, 0, 0);
        }
        setTail(frame, rest, 18 * launch - 8 * anticipation, 0, 0);
      },
      (u) => 5.2 * motionScale * env(u, 0.25, 0.37, 0.62, 0.82),
    ),
  );

  clips.set(
    'attack',
    makeClip('attack', 0.9, 'once', (u, frame, rest) => {
      const windup = env(u, 0.01, 0.26, 0.26, 0.46);
      const strike = env(u, 0.26, 0.43, 0.6, 0.94);
      setOffset(frame, rest, 'hips', 0.025 * windup - 0.03 * strike, -0.05 * windup - 0.04 * strike, 0.04 * strike);
      setRot(frame, rest, 'hips', 8, -14 * windup + 18 * strike, 4 * windup - 3 * strike);
      setRot(frame, rest, 'spine', 12 + 4 * windup + 8 * strike, -12 * windup + 22 * strike, 0);
      setRot(frame, rest, 'chest', 6, -18 * windup + 28 * strike, 0);
      setRot(frame, rest, 'neck1', -6, 9 * windup - 13 * strike, 0);
      setRot(frame, rest, 'neck2', -5, 8 * windup - 11 * strike, 0);
      setRot(frame, rest, 'head', 4, 8 * windup - 12 * strike, 2 * windup);
      setRot(frame, rest, 'jaw', 8 * windup + 26 * strike, 0, 0);
      setRot(
        frame,
        rest,
        'forelimb.L',
        -60 - 55 * windup + 45 * strike,
        -24 * windup + 45 * strike,
        24 + 38 * windup - 48 * strike,
      );
      setRot(frame, rest, 'forearm.L', -66 * windup - 20 * strike, 0, 0);
      setRot(frame, rest, 'hand.L', -25 * windup - 25 * strike, 0, 0);
      setRot(frame, rest, 'forelimb.R', 18 * strike, 0, -6 - 10 * windup);
      setRot(frame, rest, 'forearm.R', -14 - 28 * strike, 0, 0);
      for (const [suffix, side, phase] of [
        ['L', 1, 1],
        ['R', -1, -1],
      ] as const) {
        setRot(frame, rest, `thigh.${suffix}`, (8 * windup - 15 * strike) * phase - 4, 0, side * 2);
        setRot(frame, rest, `shin.${suffix}`, 12 + 8 * windup + 16 * strike, 0, 0);
        setRot(frame, rest, `foot.${suffix}`, -7 - 5 * strike, 0, 0);
      }
      setTail(frame, rest, -8 - 10 * windup + 18 * strike, 8 * windup, 0);
    }),
  );

  clips.set(
    'roar',
    makeClip('roar', 1.5, 'once', (u, frame, rest) => {
      const rise = env(u, 0.02, 0.2, 0.72, 0.98);
      const tremble = Math.sin(u * Math.PI * 16) * rise * 1.3;
      setOffset(frame, rest, 'hips', 0, 0.06 * rise, -0.03 * rise);
      setOffset(frame, rest, 'chest', 0, 0.02 * rise, 0);
      setRot(frame, rest, 'hips', -8 * rise, tremble * 0.6, 0);
      setRot(frame, rest, 'spine', 6 - 17 * rise, tremble, 0);
      setRot(frame, rest, 'chest', -14 * rise, tremble * 0.8, 0);
      setRot(frame, rest, 'neck1', -21 * rise, 2 * tremble, 0);
      setRot(frame, rest, 'neck2', -23 * rise, 3 * tremble, 0);
      setRot(frame, rest, 'head', -17 * rise, 4 * tremble, 2.5 * tremble);
      setRot(frame, rest, 'jaw', 42 * rise + 4 * tremble, 0, 0);
      setRot(frame, rest, 'forelimb.L', 20 * rise, 0, 6 + 46 * rise);
      setRot(frame, rest, 'forearm.L', -8 - 34 * rise, 0, 0);
      setRot(frame, rest, 'hand.L', -20 * rise, 0, 4 * rise);
      setRot(frame, rest, 'forelimb.R', 16 * rise, 0, -5 - 40 * rise);
      setRot(frame, rest, 'forearm.R', -12 - 26 * rise, 0, 0);
      setRot(frame, rest, 'hand.R', -14 * rise, 0, -3 * rise);
      for (const [suffix, side] of [
        ['L', 1],
        ['R', -1],
      ] as const) {
        setRot(frame, rest, `thigh.${suffix}`, -5 * rise, 0, side * (1.5 + 8 * rise));
        setRot(frame, rest, `shin.${suffix}`, 8 + 8 * rise, 0, 0);
        setRot(frame, rest, `foot.${suffix}`, -5 - 3 * rise, 0, 0);
      }
      setTail(frame, rest, -6 + 14 * rise, 6 * Math.sin(u * Math.PI * 3) * rise, 0);
    }),
  );

  clips.set(
    'turn',
    makeClip('turn', 1.0, 'repeat', (u, frame, rest) => {
      const a = u * TAU;
      const s = Math.sin(a);
      const c = Math.cos(a);
      setOffset(frame, rest, 'hips', 0.03 * s, -0.02 * Math.abs(s), 0);
      setRot(frame, rest, 'hips', 4, 13 * s, 4 * s);
      setRot(frame, rest, 'spine', 10, 11 * s + 2 * c, -2 * s);
      setRot(frame, rest, 'chest', 5, 13 * Math.sin(a + 0.25), -1.5 * s);
      setRot(frame, rest, 'neck1', -3, 10 * Math.sin(a + 0.35), 1.5 * c);
      setRot(frame, rest, 'neck2', -2, 10 * Math.sin(a + 0.45), -1.5 * c);
      setRot(frame, rest, 'head', 2, 14 * Math.sin(a + 0.55), 2 * c);
      setRot(frame, rest, 'forelimb.L', 12 * s, 0, 5 + 6 * Math.sin(a + 0.2));
      setRot(frame, rest, 'forearm.L', -22 + 5 * s, 0, 0);
      setRot(frame, rest, 'forelimb.R', -10 * s, 0, -4 - 5 * Math.sin(a + 0.2));
      setRot(frame, rest, 'forearm.R', -16 - 4 * s, 0, 0);
      for (const [suffix, side, phase] of [
        ['L', 1, 1],
        ['R', -1, -1],
      ] as const) {
        const forward = s * phase;
        setRot(frame, rest, `thigh.${suffix}`, 13 * forward - 3, 0, side * 2);
        setRot(frame, rest, `shin.${suffix}`, 10 + 11 * Math.max(0, -forward), 0, 0);
        setRot(frame, rest, `foot.${suffix}`, -5, 0, 0);
        setRot(frame, rest, `toe.${suffix}`, 4 * s, 0, 0);
      }
      setTail(frame, rest, -6, -10 * s, 0);
    }),
  );

  clips.set(
    'hit',
    makeClip('hit', 0.5, 'once', (u, frame, rest) => {
      const impact = env(u, 0, 0.09, 0.32, 1);
      setOffset(frame, rest, 'hips', 0.015 * impact, -0.03 * impact, -0.07 * impact);
      setRot(frame, rest, 'hips', -8 * impact, -10 * impact, 4 * impact);
      setRot(frame, rest, 'spine', -16 * impact, -12 * impact, 5 * impact);
      setRot(frame, rest, 'chest', -11 * impact, -6 * impact, 0);
      setRot(frame, rest, 'neck1', 8 * impact, 5 * impact, -3 * impact);
      setRot(frame, rest, 'neck2', 8 * impact, 4 * impact, 3 * impact);
      setRot(frame, rest, 'head', 13 * impact, 7 * impact, 3 * impact);
      setRot(frame, rest, 'jaw', 15 * impact, 0, 0);
      setRot(frame, rest, 'forelimb.L', -10 * impact, 0, 6 + 24 * impact);
      setRot(frame, rest, 'forearm.L', -12 - 25 * impact, 0, 0);
      setRot(frame, rest, 'hand.L', -14 * impact, 0, 0);
      setRot(frame, rest, 'forelimb.R', -6 * impact, 0, -5 - 20 * impact);
      setRot(frame, rest, 'forearm.R', -12 - 18 * impact, 0, 0);
      setRot(frame, rest, 'hand.R', -9 * impact, 0, 0);
      for (const [suffix, side] of [
        ['L', 1],
        ['R', -1],
      ] as const) {
        setRot(frame, rest, `thigh.${suffix}`, -9 * impact, 0, side * 2);
        setRot(frame, rest, `shin.${suffix}`, 12 + 14 * impact, 0, 0);
        setRot(frame, rest, `foot.${suffix}`, -8 - 8 * impact, 0, 0);
      }
      setTail(frame, rest, -8 - 8 * impact, 10 * impact, 0);
    }),
  );

  clips.set(
    'fall',
    makeClip('fall', 1.1, 'once', (u, frame, rest) => {
      const crouch = smooth(u / 0.35);
      const collapse = smooth((u - 0.2) / 0.55);
      setOffset(frame, rest, 'hips', 0, -0.55 * collapse - 0.06 * crouch, -0.06 * collapse);
      setRot(frame, rest, 'hips', 20 * collapse, 8 * collapse, -8 * collapse);
      setRot(frame, rest, 'spine', 28 * collapse + 4 * crouch, 9 * collapse, -5 * collapse);
      setRot(frame, rest, 'chest', 18 * collapse, 5 * collapse, 0);
      setRot(frame, rest, 'neck1', 16 * collapse, -5 * collapse, 4 * collapse);
      setRot(frame, rest, 'neck2', 14 * collapse, -4 * collapse, -4 * collapse);
      setRot(frame, rest, 'head', 12 * collapse, -7 * collapse, 4 * collapse);
      setRot(frame, rest, 'jaw', 20 * collapse, 0, 0);
      setRot(frame, rest, 'forelimb.L', 22 * collapse, 0, 8 + 26 * collapse);
      setRot(frame, rest, 'forearm.L', -8 - 48 * collapse, 0, 0);
      setRot(frame, rest, 'hand.L', -10 * collapse, 0, 0);
      setRot(frame, rest, 'forelimb.R', 16 * collapse, 0, -7 - 22 * collapse);
      setRot(frame, rest, 'forearm.R', -10 - 36 * collapse, 0, 0);
      setRot(frame, rest, 'hand.R', -8 * collapse, 0, 0);
      for (const [suffix, side] of [
        ['L', 1],
        ['R', -1],
      ] as const) {
        setRot(frame, rest, `thigh.${suffix}`, -66 * collapse - 8 * crouch, 0, side * 7 * collapse + side * 1.5);
        setRot(frame, rest, `shin.${suffix}`, 10 + 105 * collapse + 16 * crouch, 0, 0);
        setRot(frame, rest, `foot.${suffix}`, -8 - 28 * collapse, 0, 0);
        setRot(frame, rest, `toe.${suffix}`, 10 + 15 * collapse, 0, 0);
      }
      setTail(frame, rest, -6 - 18 * collapse, 12 * collapse, 0);
    }),
  );

  return { clips, defaultState: 'idle' };
}

// ---------------------------------------------------------------------------
// Creature clips: mire crawler
// ---------------------------------------------------------------------------

type CrawlerLegName = 'legFront' | 'legMid' | 'legRear';

function crawlerClips(motionScale: number): ClipLibrary {
  const clips = new Map<CharacterState, ClipSpec>();
  const legs: readonly { readonly name: CrawlerLegName; readonly suffix: 'L' | 'R'; readonly side: 1 | -1; readonly phase: number }[] = [
    { name: 'legFront', suffix: 'L', side: 1, phase: 0 },
    { name: 'legMid', suffix: 'L', side: 1, phase: Math.PI },
    { name: 'legRear', suffix: 'L', side: 1, phase: 0 },
    { name: 'legFront', suffix: 'R', side: -1, phase: Math.PI },
    { name: 'legMid', suffix: 'R', side: -1, phase: 0 },
    { name: 'legRear', suffix: 'R', side: -1, phase: Math.PI },
  ];

  const setGait = (
    frame: PoseFrame,
    rest: RestPose,
    a: number,
    swingDeg: number,
    liftDeg: number,
    crouch = 0,
  ): void => {
    for (const leg of legs) {
      const phase = a + leg.phase;
      const swing = Math.sin(phase);
      const lift = Math.max(0, Math.cos(phase));
      const upper = `${leg.name}Upper.${leg.suffix}`;
      const lower = `${leg.name}Lower.${leg.suffix}`;
      const tip = `${leg.name}.${leg.suffix}`;
      setRot(
        frame,
        rest,
        upper,
        -leg.side * 3 + leg.side * crouch,
        -leg.side * swingDeg * swing,
        leg.side * (2 + liftDeg * lift + crouch),
      );
      setRot(frame, rest, lower, leg.side * 4, leg.side * 4 * swing, -leg.side * (5 + liftDeg * 0.55 * lift));
      setRot(frame, rest, tip, 0, leg.side * 5 * swing, -leg.side * (2 + 3 * lift));
    }
  };

  const setFeelerBase = (
    frame: PoseFrame,
    rest: RestPose,
    x: number,
    y: number,
    side: number,
    spread = 0,
  ): void => {
    const suffix = side > 0 ? 'L' : 'R';
    setRot(frame, rest, `feeler1.${suffix}`, x, y * side, side * spread);
    setRot(frame, rest, `feeler2.${suffix}`, x * 0.6, y * 0.4 * side, 0);
    setRot(frame, rest, `feeler3.${suffix}`, x * 0.4, 0, 0);
  };

  clips.set(
    'idle',
    makeClip('idle', 4.2, 'repeat', (u, frame, rest) => {
      const a = u * TAU;
      const breath = Math.sin(a);
      setOffset(frame, rest, 'body', 0.004 * Math.sin(a + 0.5), 0.008 * breath, 0);
      setRot(frame, rest, 'body', 1.2 * breath, 2 * Math.sin(a + 0.3), 1.2 * Math.sin(a + 0.8));
      setRot(frame, rest, 'thorax', -1.8 * breath, 1.6 * Math.sin(a + 0.7), -0.8 * Math.sin(a + 0.8));
      setRot(frame, rest, 'abdomen', 1.5 * breath, -1.4 * Math.sin(a + 0.7), 0.6 * Math.sin(a + 0.8));
      setRot(frame, rest, 'head', 1.5 * breath, 7 * Math.sin(a) + 3 * Math.sin(2 * a + 0.4), 2 * Math.sin(a + 0.4));
      setRot(frame, rest, 'mandible.L', 2 * Math.sin(2 * a), 5 + 5 * Math.sin(a * 2 + 0.3), 0);
      setRot(frame, rest, 'mandible.R', 2 * Math.sin(2 * a + 0.5), -5 - 5 * Math.sin(a * 2 + 0.3), 0);
      setFeelerBase(frame, rest, 2 * breath, 3 * Math.sin(a + 0.9), 1, 4 + 2 * breath);
      setFeelerBase(frame, rest, 2 * breath, 3 * Math.sin(a + 1.2), -1, -4 - 2 * breath);
      for (const leg of legs) {
        const upper = `${leg.name}Upper.${leg.suffix}`;
        const lower = `${leg.name}Lower.${leg.suffix}`;
        setRot(frame, rest, upper, -leg.side * 3, 0, leg.side * (2 + 1.2 * Math.max(0, Math.sin(a + leg.phase))));
        setRot(frame, rest, lower, leg.side * 4, 0, -leg.side * 5);
        setRot(frame, rest, `${leg.name}.${leg.suffix}`, 0, 0, -leg.side * 2);
      }
      for (let tail = 1; tail <= 3; tail += 1) {
        setRot(frame, rest, `tail${tail}`, -3 + 2 * Math.sin(a + tail * 0.5), 4 * Math.sin(a + 0.4) * (1 - tail * 0.1), 0);
      }
    }),
  );

  clips.set(
    'walk',
    makeClip(
      'walk',
      1.2,
      'repeat',
      (u, frame, rest) => {
        const a = u * TAU;
        setOffset(frame, rest, 'body', 0.02 * Math.sin(a), 0.016 * Math.cos(2 * a), 0);
        setRot(frame, rest, 'body', 2.5, 3.5 * Math.sin(a), 4.5 * Math.sin(a + 0.2));
        setRot(frame, rest, 'thorax', 1.5, -2.5 * Math.sin(a), -2.5 * Math.sin(a + 0.2));
        setRot(frame, rest, 'abdomen', 1, -2 * Math.sin(a), -1.5 * Math.sin(a + 0.2));
        setRot(frame, rest, 'head', -1.5, 3 * Math.sin(a + 0.3), 1.5 * Math.sin(a + 1));
        setRot(frame, rest, 'mandible.L', 2 * Math.abs(Math.sin(a)), 6, 0);
        setRot(frame, rest, 'mandible.R', 2 * Math.abs(Math.sin(a)), -6, 0);
        setFeelerBase(frame, rest, 4 + 2 * Math.sin(2 * a), 3 * Math.sin(a + 0.3), 1, 5);
        setFeelerBase(frame, rest, 4 + 2 * Math.sin(2 * a + 0.4), 3 * Math.sin(a + 0.5), -1, -5);
        setGait(frame, rest, a, 16, 8, 0);
        for (let tail = 1; tail <= 3; tail += 1) {
          setRot(frame, rest, `tail${tail}`, -4, -6 * Math.sin(a - tail * 0.3), 0);
        }
      },
      constantSpeed(0.9 * motionScale),
    ),
  );

  clips.set(
    'run',
    makeClip(
      'run',
      0.82,
      'repeat',
      (u, frame, rest) => {
        const a = u * TAU;
        setOffset(frame, rest, 'body', 0.03 * Math.sin(a), 0.04 * Math.cos(2 * a) - 0.03, 0);
        setRot(frame, rest, 'body', 7 + 2 * Math.cos(2 * a), 5 * Math.sin(a), 6 * Math.sin(a + 0.2));
        setRot(frame, rest, 'thorax', 4, -3.5 * Math.sin(a), -3 * Math.sin(a + 0.2));
        setRot(frame, rest, 'abdomen', 2, -3 * Math.sin(a), -2 * Math.sin(a + 0.2));
        setRot(frame, rest, 'head', -4, 4 * Math.sin(a + 0.3), 2 * Math.sin(a + 1));
        setRot(frame, rest, 'mandible.L', 5 + 3 * Math.abs(Math.sin(a)), 9, 0);
        setRot(frame, rest, 'mandible.R', 5 + 3 * Math.abs(Math.sin(a)), -9, 0);
        setFeelerBase(frame, rest, 10 + 4 * Math.sin(2 * a), 5 * Math.sin(a + 0.3), 1, 8);
        setFeelerBase(frame, rest, 10 + 4 * Math.sin(2 * a + 0.4), 5 * Math.sin(a + 0.5), -1, -8);
        setGait(frame, rest, a, 28, 15, 2);
        for (let tail = 1; tail <= 3; tail += 1) {
          setRot(frame, rest, `tail${tail}`, -8, -10 * Math.sin(a - tail * 0.3), 0);
        }
      },
      constantSpeed(2.6 * motionScale),
    ),
  );

  clips.set(
    'stalk',
    makeClip(
      'stalk',
      3.0,
      'repeat',
      (u, frame, rest) => {
        const a = u * TAU;
        setOffset(frame, rest, 'body', 0.01 * Math.sin(a), -0.055 + 0.01 * Math.cos(2 * a), 0.02);
        setRot(frame, rest, 'body', 8, 2.5 * Math.sin(a), 2.5 * Math.sin(a + 0.2));
        setRot(frame, rest, 'thorax', 4, -2 * Math.sin(a), -1.5 * Math.sin(a + 0.2));
        setRot(frame, rest, 'abdomen', -1, -2 * Math.sin(a), -1 * Math.sin(a + 0.2));
        setRot(frame, rest, 'head', -5 + 2 * Math.sin(2 * a), 8 * Math.sin(a + 0.6), 2 * Math.sin(a + 0.2));
        setRot(frame, rest, 'mandible.L', 3 + 2 * Math.sin(2 * a), 8, 0);
        setRot(frame, rest, 'mandible.R', 3 + 2 * Math.sin(2 * a + 0.3), -8, 0);
        setFeelerBase(frame, rest, 8 + 3 * Math.sin(2 * a), 6 * Math.sin(a + 0.7), 1, 7);
        setFeelerBase(frame, rest, 8 + 3 * Math.sin(2 * a + 0.5), 6 * Math.sin(a + 0.9), -1, -7);
        setGait(frame, rest, a, 10, 6, -1);
        for (let tail = 1; tail <= 3; tail += 1) {
          setRot(frame, rest, `tail${tail}`, -5, -4 * Math.sin(a - tail * 0.3), 0);
        }
      },
      constantSpeed(0.45 * motionScale),
    ),
  );

  clips.set(
    'lunge',
    makeClip(
      'lunge',
      0.95,
      'once',
      (u, frame, rest) => {
        const anticipation = env(u, 0.01, 0.2, 0.2, 0.42);
        const launch = env(u, 0.25, 0.4, 0.62, 0.92);
        setOffset(
          frame,
          rest,
          'body',
          0,
          -0.08 * anticipation - 0.04 * launch,
          0.16 * launch,
        );
        setRot(frame, rest, 'body', 10 * anticipation + 2 * launch, 0, 0);
        setRot(frame, rest, 'thorax', 8 * anticipation + 4 * launch, 0, 0);
        setRot(frame, rest, 'abdomen', -6 * anticipation + 5 * launch, 0, 0);
        setRot(frame, rest, 'head', -8 * anticipation - 4 * launch, 0, 0);
        setRot(frame, rest, 'mandible.L', 12 * anticipation + 26 * launch, 16 + 12 * launch, 0);
        setRot(frame, rest, 'mandible.R', 12 * anticipation + 26 * launch, -16 - 12 * launch, 0);
        setFeelerBase(frame, rest, -8 * anticipation + 16 * launch, 0, 1, 10 + 6 * launch);
        setFeelerBase(frame, rest, -8 * anticipation + 16 * launch, 0, -1, -10 - 6 * launch);
        for (const leg of legs) {
          const upper = `${leg.name}Upper.${leg.suffix}`;
          const lower = `${leg.name}Lower.${leg.suffix}`;
          const tip = `${leg.name}.${leg.suffix}`;
          const push = leg.name === 'legRear' ? 1 : 0.55;
          setRot(
            frame,
            rest,
            upper,
            -leg.side * (3 + 5 * anticipation),
            -leg.side * (4 * launch * (leg.name === 'legRear' ? 1 : 0.3)),
            leg.side * (2 + 10 * anticipation - 7 * launch * push),
          );
          setRot(frame, rest, lower, leg.side * 4, leg.side * 6 * launch * push, -leg.side * (5 + 8 * anticipation));
          setRot(frame, rest, tip, 0, 0, -leg.side * 2);
        }
        for (let tail = 1; tail <= 3; tail += 1) {
          setRot(frame, rest, `tail${tail}`, -4 + 14 * launch, 0, 0);
        }
      },
      (u) => 4.2 * motionScale * env(u, 0.25, 0.37, 0.62, 0.82),
    ),
  );

  clips.set(
    'attack',
    makeClip('attack', 0.9, 'once', (u, frame, rest) => {
      const windup = env(u, 0.01, 0.26, 0.26, 0.46);
      const strike = env(u, 0.26, 0.43, 0.6, 0.94);
      setOffset(frame, rest, 'body', 0, -0.03 * windup - 0.05 * strike, -0.04 * windup + 0.08 * strike);
      setRot(frame, rest, 'body', -8 * windup + 10 * strike, 0, 4 * windup - 4 * strike);
      setRot(frame, rest, 'thorax', -9 * windup + 8 * strike, 0, 0);
      setRot(frame, rest, 'abdomen', 5 * windup + 4 * strike, 0, 0);
      setRot(frame, rest, 'head', 8 * windup - 10 * strike, 0, 0);
      setRot(frame, rest, 'mandible.L', 10 * windup + 20 * strike, 14 + 14 * windup + 10 * strike, 0);
      setRot(frame, rest, 'mandible.R', 10 * windup + 20 * strike, -14 - 14 * windup - 10 * strike, 0);
      setFeelerBase(frame, rest, -6 * windup + 14 * strike, 0, 1, 6 + 8 * windup);
      setFeelerBase(frame, rest, -6 * windup + 14 * strike, 0, -1, -6 - 8 * windup);
      for (const leg of legs) {
        const upper = `${leg.name}Upper.${leg.suffix}`;
        const lower = `${leg.name}Lower.${leg.suffix}`;
        const tip = `${leg.name}.${leg.suffix}`;
        const front = leg.name === 'legFront';
        setRot(
          frame,
          rest,
          upper,
          -leg.side * 3,
          leg.side * (front ? (8 * windup - 22 * strike) : 0),
          leg.side * (2 + (front ? 16 * windup + 4 * strike : 5 * windup)),
        );
        setRot(
          frame,
          rest,
          lower,
          leg.side * 4,
          leg.side * (front ? 6 * windup - 16 * strike : 0),
          -leg.side * (5 + (front ? 6 * windup + 10 * strike : 4 * windup)),
        );
        setRot(frame, rest, tip, 0, 0, -leg.side * 2);
      }
      for (let tail = 1; tail <= 3; tail += 1) {
        setRot(frame, rest, `tail${tail}`, -4 - 10 * windup + 16 * strike, 0, 0);
      }
    }),
  );

  clips.set(
    'roar',
    makeClip('roar', 1.5, 'once', (u, frame, rest) => {
      const rise = env(u, 0.02, 0.2, 0.72, 0.98);
      const tremble = Math.sin(u * Math.PI * 16) * rise * 1.2;
      setOffset(frame, rest, 'body', 0, 0.05 * rise, -0.04 * rise);
      setRot(frame, rest, 'body', -12 * rise, tremble * 0.6, 0);
      setRot(frame, rest, 'thorax', -10 * rise, tremble * 0.7, 0);
      setRot(frame, rest, 'abdomen', 5 * rise, 0, 0);
      setRot(frame, rest, 'head', -14 * rise, 3 * tremble, 2 * tremble);
      setRot(frame, rest, 'mandible.L', 8 * rise, 20 + 22 * rise, 0);
      setRot(frame, rest, 'mandible.R', 8 * rise, -20 - 22 * rise, 0);
      setFeelerBase(frame, rest, 12 + 6 * rise, 0, 1, 14 + 8 * rise);
      setFeelerBase(frame, rest, 12 + 6 * rise, 0, -1, -14 - 8 * rise);
      for (const leg of legs) {
        const upper = `${leg.name}Upper.${leg.suffix}`;
        const lower = `${leg.name}Lower.${leg.suffix}`;
        const tip = `${leg.name}.${leg.suffix}`;
        const front = leg.name === 'legFront';
        setRot(
          frame,
          rest,
          upper,
          -leg.side * 3,
          0,
          leg.side * (2 + (front ? 22 * rise : 4 * rise)),
        );
        setRot(frame, rest, lower, leg.side * 4, 0, -leg.side * (5 + (front ? 14 * rise : 0)));
        setRot(frame, rest, tip, 0, 0, -leg.side * 2);
      }
      for (let tail = 1; tail <= 3; tail += 1) {
        setRot(frame, rest, `tail${tail}`, -4 + 12 * rise, 6 * Math.sin(u * Math.PI * 3) * rise, 0);
      }
    }),
  );

  clips.set(
    'turn',
    makeClip('turn', 1.0, 'repeat', (u, frame, rest) => {
      const a = u * TAU;
      const s = Math.sin(a);
      setOffset(frame, rest, 'body', 0.025 * s, -0.015 * Math.abs(s), 0);
      setRot(frame, rest, 'body', 3, 12 * s, 3 * s);
      setRot(frame, rest, 'thorax', 1, 10 * Math.sin(a + 0.2), -1.5 * s);
      setRot(frame, rest, 'abdomen', 0, 8 * Math.sin(a - 0.3), 0);
      setRot(frame, rest, 'head', 0, 15 * Math.sin(a + 0.55), 2 * Math.cos(a));
      setRot(frame, rest, 'mandible.L', 2, 8 + 4 * s, 0);
      setRot(frame, rest, 'mandible.R', 2, -8 + 4 * s, 0);
      setFeelerBase(frame, rest, 5, 5 * s, 1, 5);
      setFeelerBase(frame, rest, 5, 5 * s, -1, -5);
      setGait(frame, rest, a, 11, 5, 0);
      for (let tail = 1; tail <= 3; tail += 1) {
        setRot(frame, rest, `tail${tail}`, -4, -9 * s, 0);
      }
    }),
  );

  clips.set(
    'hit',
    makeClip('hit', 0.5, 'once', (u, frame, rest) => {
      const impact = env(u, 0, 0.09, 0.32, 1);
      setOffset(frame, rest, 'body', 0.015 * impact, -0.03 * impact, -0.06 * impact);
      setRot(frame, rest, 'body', -8 * impact, -8 * impact, 5 * impact);
      setRot(frame, rest, 'thorax', -6 * impact, -5 * impact, 0);
      setRot(frame, rest, 'abdomen', 6 * impact, -4 * impact, 0);
      setRot(frame, rest, 'head', 10 * impact, 8 * impact, 3 * impact);
      setRot(frame, rest, 'mandible.L', 12 * impact, 14 + 12 * impact, 0);
      setRot(frame, rest, 'mandible.R', 12 * impact, -14 - 12 * impact, 0);
      setFeelerBase(frame, rest, -8 * impact, 8 * impact, 1, 4 + 8 * impact);
      setFeelerBase(frame, rest, -8 * impact, -8 * impact, -1, -4 - 8 * impact);
      for (const leg of legs) {
        const upper = `${leg.name}Upper.${leg.suffix}`;
        const lower = `${leg.name}Lower.${leg.suffix}`;
        const tip = `${leg.name}.${leg.suffix}`;
        setRot(
          frame,
          rest,
          upper,
          -leg.side * 3,
          0,
          leg.side * (2 + 8 * impact + (leg.name === 'legFront' ? 10 * impact : 0)),
        );
        setRot(frame, rest, lower, leg.side * 4, 0, -leg.side * (5 + 5 * impact));
        setRot(frame, rest, tip, 0, 0, -leg.side * 2);
      }
      for (let tail = 1; tail <= 3; tail += 1) {
        setRot(frame, rest, `tail${tail}`, -4 - 8 * impact, 8 * impact, 0);
      }
    }),
  );

  clips.set(
    'fall',
    makeClip('fall', 1.1, 'once', (u, frame, rest) => {
      const crouch = smooth(u / 0.35);
      const collapse = smooth((u - 0.2) / 0.55);
      setOffset(frame, rest, 'body', 0, -0.3 * collapse - 0.04 * crouch, 0);
      setRot(frame, rest, 'body', 8 * collapse, 0, 16 * collapse);
      setRot(frame, rest, 'thorax', 8 * collapse, 0, 5 * collapse);
      setRot(frame, rest, 'abdomen', -8 * collapse, 0, -4 * collapse);
      setRot(frame, rest, 'head', 14 * collapse, 0, -8 * collapse);
      setRot(frame, rest, 'mandible.L', 12 * collapse, 16 + 10 * collapse, 0);
      setRot(frame, rest, 'mandible.R', 12 * collapse, -16 - 10 * collapse, 0);
      setFeelerBase(frame, rest, 14 * collapse, 0, 1, 18 * collapse);
      setFeelerBase(frame, rest, 14 * collapse, 0, -1, -18 * collapse);
      for (const leg of legs) {
        const upper = `${leg.name}Upper.${leg.suffix}`;
        const lower = `${leg.name}Lower.${leg.suffix}`;
        const tip = `${leg.name}.${leg.suffix}`;
        setRot(
          frame,
          rest,
          upper,
          -leg.side * (3 + 10 * collapse),
          0,
          leg.side * (2 + 24 * collapse),
        );
        setRot(frame, rest, lower, leg.side * 4, 0, -leg.side * (5 + 30 * collapse));
        setRot(frame, rest, tip, 0, 0, -leg.side * (2 + 16 * collapse));
      }
      for (let tail = 1; tail <= 3; tail += 1) {
        setRot(frame, rest, `tail${tail}`, -4 - 12 * collapse, 14 * collapse * tail * 0.4, 0);
      }
    }),
  );

  return { clips, defaultState: 'idle' };
}

/** @internal Builds the clip table for one archetype. */
export function buildClipLibrary(
  archetype: 'humanoid' | 'stalker' | 'crawler',
  motionScale: number,
): ClipLibrary {
  if (archetype === 'humanoid') return humanoidClips(motionScale);
  if (archetype === 'stalker') return stalkerClips(motionScale);
  return crawlerClips(motionScale);
}
