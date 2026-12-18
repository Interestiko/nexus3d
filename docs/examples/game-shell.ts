import { createNexus, isNexusError } from 'nexus3d';
import type {
  Nexus,
  NexusAsset,
  NexusAssetInstance,
  NexusError,
  NexusObject,
  NexusScene,
} from 'nexus3d';
import { createPhysics } from 'nexus3d/physics';
import type { NexusPhysicsBody, PhysicsWorldApi } from 'nexus3d/physics';

/** Lifecycle state of a game shell. */
export type GamePhase = 'playing' | 'paused' | 'disposed';

/** Game input values. Axes are clamped to -1..1. */
export interface GameInput {
  /** Left/right movement axis. Positive moves right. */
  moveX: number;
  /** Forward/back movement axis. Positive moves away from the camera. */
  moveZ: number;
  /** True on the frame that requests a jump. */
  jump: boolean;
}

/** Options for the reusable game shell. */
export interface GameShellOptions {
  /** Canvas element or CSS selector. The canvas needs a visible CSS size. */
  canvas: HTMLCanvasElement | string;
  /** Backend preference. Default: 'auto'. */
  backend?: 'auto' | 'webgl2';
  /** Optional glTF or GLB model URL for an animated prop. */
  assetUrl?: string;
  /** Use Rapier physics for the player body. Default: true. */
  physics?: boolean;
  /** Receives runtime errors caught by the engine loop. */
  onError?: (error: NexusError) => void;
}

/** A small game shell that owns the engine, game loop state, input, and cleanup. */
export interface GameShell {
  /** The Nexus3D engine. Use it for game-specific scene and pipeline work. */
  readonly nx: Nexus;
  /** The scene created for this shell. */
  readonly scene: NexusScene;
  /** Current shell phase. */
  readonly phase: GamePhase;
  /** The player object moved by game code and rendered by Nexus3D. */
  readonly player: NexusObject;
  /** The physics world, or null when `physics` is false. */
  readonly physics: PhysicsWorldApi | null;
  /** Sets movement axes from a gamepad, touch control, or other input source. */
  setInput(input: Partial<Pick<GameInput, 'moveX' | 'moveZ' | 'jump'>>): void;
  /** Starts the engine animation loop. */
  start(): void;
  /** Stops the engine loop and freezes simulation. */
  pause(): void;
  /** Resumes the engine loop after a pause. */
  resume(): void;
  /** Renders one manual frame for tests or replays. Stops a running loop first. */
  step(deltaSeconds: number): void;
  /** Releases input listeners, physics, assets, and the engine. Safe to call more than once. */
  dispose(): Promise<void>;
}

const MOVE_SPEED = 5;
const ARENA_LIMIT = 11;
const MOVE_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName);
}

/** Formats a NexusError or unknown failure for logs and UI. */
export function formatGameError(error: unknown): string {
  if (isNexusError(error)) {
    const where = error.path === undefined ? '' : ` (${error.path})`;
    const hint = error.hint === undefined ? '' : ` Hint: ${error.hint}`;
    return `${error.code}${where}: ${error.message}${hint}`;
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * Creates a game shell on a visible canvas.
 *
 * The shell owns the engine. Game code owns rules, input, audio, and UI. Pass
 * `physics: false` for a rendering-only build, or `assetUrl` to place a glTF
 * prop with its first animation clip.
 */
export async function createGameShell(options: GameShellOptions): Promise<GameShell> {
  const nx = await createNexus({
    canvas: options.canvas,
    backend: options.backend ?? 'auto',
    antialias: true,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1,
    pipeline: {
      quality: 'medium',
      bloom: { enabled: true, strength: 0.35, radius: 0.6, threshold: 0.9 },
      antiAliasing: { enabled: true, mode: 'smaa' },
    },
    performance: {
      budget: { frameMs: 16.67, drawCalls: 400, triangles: 500000 },
      adaptive: { enabled: true, targetFrameMs: 16.67, minQuality: 'low', maxQuality: 'high' },
      dynamicResolution: { enabled: true, minScale: 0.6, maxScale: 1 },
    },
    onError: (error) => options.onError?.(error),
  });

  let physics: PhysicsWorldApi | null = null;
  let playerBody: NexusPhysicsBody | null = null;
  let asset: NexusAsset | null = null;
  let prop: NexusAssetInstance | null = null;
  let scene: NexusScene;
  let player: NexusObject;

  try {
    scene = nx.scenes.create({
      name: 'Game shell',
      background: '#0d1420',
      environment: { preset: 'studio', intensity: 0.8 },
    });
    scene.cameras.add({
      name: 'Main camera',
      position: [0, 4.6, 9],
      lookAt: [0, 0.8, 0],
      fov: 50,
      near: 0.1,
      far: 200,
    });
    scene.lights.add({
      type: 'directional',
      name: 'Sun',
      color: '#fff1dc',
      intensity: 2.4,
      position: [6, 10, 5],
      castShadow: true,
    });
    scene.lights.add({
      type: 'hemisphere',
      name: 'Sky fill',
      skyColor: '#bcd7ff',
      groundColor: '#1a2233',
      intensity: 0.6,
    });

    const floorTexture = nx.textures.create({
      name: 'Arena grid',
      type: 'checker',
      width: 256,
      height: 256,
      cells: 8,
      colorA: '#26364f',
      colorB: '#1b2536',
      repeat: [6, 6],
    });
    scene.objects.add({
      name: 'Arena floor',
      geometry: { type: 'plane', width: 24, height: 24 },
      material: { name: 'Arena floor', map: floorTexture, roughness: 0.8, metalness: 0.05 },
      rotation: [-90, 0, 0],
      castShadow: false,
    });
    player = scene.objects.add({
      name: 'Player',
      geometry: { type: 'sphere', radius: 0.5 },
      material: { name: 'Player', color: '#ffb347', roughness: 0.35, metalness: 0.25 },
      position: [0, 0.5, 0],
    });

    if (options.physics !== false) {
      physics = await createPhysics({
        nexus: nx,
        autoUpdate: false,
        fixedStep: 1 / 60,
        maxSubSteps: 8,
        interpolation: true,
      });
      const ground = physics.addBody({ name: 'Ground', type: 'fixed', position: [0, -0.25, 0] });
      ground.addCollider({
        name: 'Ground',
        shape: { type: 'box', halfExtents: [12, 0.25, 12] },
        friction: 0.9,
      });
      playerBody = physics.addBody({
        name: 'Player body',
        type: 'dynamic',
        position: [0, 0.5, 0],
        linearDamping: 0.1,
        angularDamping: 0.4,
        ccd: true,
        target: player,
      });
      playerBody.addCollider({
        name: 'Player body',
        shape: { type: 'sphere', radius: 0.5 },
        friction: 0.6,
        density: 1,
      });
    }

    if (options.assetUrl !== undefined) {
      asset = await nx.assets.load(options.assetUrl);
      prop = asset.instantiate({
        scene,
        name: 'Scene prop',
        position: [3.6, 0, -1.8],
        rotation: [0, -30, 0],
        castShadow: true,
      });
      const clip = asset.animationNames[0];
      if (clip !== undefined) prop.playAnimation(clip, { loop: 'repeat', speed: 1 });
    }
  } catch (error) {
    physics?.dispose();
    prop?.dispose();
    asset?.dispose();
    await nx.dispose();
    throw error;
  }

  const keys = new Set<string>();
  const playerPosition: [number, number, number] = [0, 0.5, 0];
  let moveX = 0;
  let moveZ = 0;
  let jumpQueued = false;
  let phase: GamePhase = 'playing';
  let disposed = false;
  let skipFrameSync = false;
  let disposePromise: Promise<void> | null = null;

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || isTextEntry(event.target) || !MOVE_KEYS.has(event.code)) return;
    keys.add(event.code);
    if (event.code === 'Space') jumpQueued = true;
    event.preventDefault();
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    keys.delete(event.code);
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  const syncGame = (deltaSeconds: number): void => {
    if (disposed) return;
    const keyboardX =
      (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
      (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const keyboardZ =
      (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
      (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const axisX = clamp(moveX + keyboardX, -1, 1);
    const axisZ = clamp(moveZ + keyboardZ, -1, 1);

    if (playerBody !== null) {
      const velocity = playerBody.velocity;
      const grounded = playerBody.position[1] < 0.85 && Math.abs(velocity[1]) < 0.6;
      const nextY = jumpQueued && grounded ? 5.4 : velocity[1];
      playerBody.setLinearVelocity([axisX * MOVE_SPEED, nextY, -axisZ * MOVE_SPEED]);
      physics?.update(deltaSeconds);
    } else {
      playerPosition[0] = clamp(
        playerPosition[0] + axisX * MOVE_SPEED * deltaSeconds,
        -ARENA_LIMIT,
        ARENA_LIMIT,
      );
      playerPosition[2] = clamp(
        playerPosition[2] - axisZ * MOVE_SPEED * deltaSeconds,
        -ARENA_LIMIT,
        ARENA_LIMIT,
      );
      player.setPosition(playerPosition[0], playerPosition[1], playerPosition[2]);
    }
    jumpQueued = false;
  };

  const unsubscribeFrame = nx.on('frame', ({ delta }) => {
    if (skipFrameSync || phase !== 'playing') return;
    syncGame(delta);
  });

  return {
    nx,
    scene,
    player,
    get phase() {
      return phase;
    },
    get physics() {
      return physics;
    },
    setInput(input) {
      if (disposed) return;
      if (input.moveX !== undefined) moveX = clamp(input.moveX, -1, 1);
      if (input.moveZ !== undefined) moveZ = clamp(input.moveZ, -1, 1);
      if (input.jump === true) jumpQueued = true;
    },
    start() {
      if (disposed) return;
      phase = 'playing';
      if (!nx.running) nx.start();
    },
    pause() {
      if (disposed) return;
      phase = 'paused';
      nx.stop();
    },
    resume() {
      if (disposed) return;
      phase = 'playing';
      if (!nx.running) nx.start();
    },
    step(deltaSeconds) {
      if (disposed) return;
      if (nx.running) nx.stop();
      phase = 'paused';
      syncGame(deltaSeconds);
      skipFrameSync = true;
      try {
        nx.renderFrame(deltaSeconds);
      } finally {
        skipFrameSync = false;
      }
    },
    dispose() {
      if (disposePromise === null) {
        disposed = true;
        phase = 'disposed';
        disposePromise = (async () => {
          window.removeEventListener('keydown', onKeyDown);
          window.removeEventListener('keyup', onKeyUp);
          unsubscribeFrame();
          physics?.dispose();
          physics = null;
          prop?.dispose();
          prop = null;
          asset?.dispose();
          asset = null;
          await nx.dispose();
        })();
      }
      return disposePromise;
    },
  };
}
