# Nexus3D Game Integration Guide

Version 1.0.0. This guide explains how a game project (human-written or AI-generated) uses Nexus3D as its rendering foundation. The engine API is in [API.md](API.md). The supported scope and limits are in [LIMITATIONS.md](LIMITATIONS.md).

## 1. What Nexus3D owns and what the game owns

Nexus3D is a rendering library, not a game engine. Keep the boundary clear:

| Nexus3D owns | The game owns |
| --- | --- |
| Renderer, WebGPU/WebGL2 backend, resize, canvas output | Game rules, score, level flow, win and lose states |
| Scenes, cameras, lights, environment, built-in objects and particles | Input devices, camera behavior, spawn and despawn logic |
| Materials, textures, post-processing, tone mapping | Audio, music, HUD, menus, dialogs |
| glTF/GLB loading, playback of asset and procedural animations | Save files, settings, networking, matchmaking |
| Outdoor worlds: sky, weather, terrain, water, streaming, culling | Deciding which world options fit each level |
| Optional Rapier physics adapter in `nexus3d/physics` | Choosing colliders, joints, impulses, and applying query results |
| Statistics, performance budgets, adaptive quality, warm-up | Choosing budgets and reacting to `budget` and `qualitychange` events |

Rules for generated code:

- Import only from `nexus3d` and, when physics is needed, `nexus3d/physics`.
- Do not import files from `src/` or `dist/`, and do not read engine internals.
- Keep game state in plain TypeScript objects. Write the result into Nexus3D handles each frame.
- Render the HUD and menus as DOM (or a separate 2D canvas) above the Nexus3D canvas.
- Use the documented API names. See the pitfalls in [AI_USAGE.md](../AI_USAGE.md#pitfalls-that-break-apps).

## 2. Install and entry points

Install the library directly from GitHub at `https://github.com/Interestiko/nexus3d`:

```bash
npm install "git+https://github.com/Interestiko/nexus3d.git" three@^0.187.0
# Only when the game imports nexus3d/physics:
npm install @dimforge/rapier3d-compat@^0.12.0
```

- The existing tag `v1.0.0` is the original 1.0.0 release and predates Phases A–H (CLI, MCP server, QA toolchain, scene and asset intelligence, and AI documentation). Do not pin that tag to get the current code; use the default branch or pin a commit on `main`, for example `npm install "git+https://github.com/Interestiko/nexus3d.git#<full-commit-hash>" three@^0.187.0`.
- npm clones the repository and runs the package `prepare` script, which builds `dist/` with the pinned development tools. The installing machine needs Git and npm registry access. npm uses your Git credentials over HTTPS; with SSH keys you can use `git+ssh://git@github.com/Interestiko/nexus3d.git` instead. After a registry publication, `npm install nexus3d three` works the same way.
- Nexus3D is ESM only.
- `three >=0.187.0 <0.188.0` is a required peer. Physics uses the optional peer `@dimforge/rapier3d-compat >=0.12.0 <0.13.0`.
- The `nexus3d` entry point never imports Rapier. A core-only game bundle contains no Rapier code. The `@types/three` dependency still declares a Rapier package dependency, so npm can place Rapier code in `node_modules` even when the game does not use physics. See [LIMITATIONS.md](LIMITATIONS.md).
- Node.js 20.19 or newer is needed for build tools. The engine runs in the browser.
- The package ships TypeScript declarations. The install gate checks both `NodeNext` and `Bundler` module resolution with strict settings.

## 3. Recommended project structure

```
game-project/
  index.html            # canvas element plus a DOM HUD container
  package.json
  tsconfig.json
  src/
    main.ts             # create the shell, set up the error UI, start the loop
    game-shell.ts       # copy of docs/examples/game-shell.ts (engine + lifecycle)
    input.ts            # keyboard, gamepad, and touch to GameInput
    rules.ts            # pure game rules: positions, score, collisions
    ui.ts               # HUD and menus outside the canvas
    audio.ts            # sound effects and music
  public/
    assets/             # glTF/GLB models, textures, audio
    decoders/           # optional Draco/KTX2 decoder files for compressed assets
```

Keep the engine in one module (the shell). Game modules call the shell or receive handles from it. Do not scatter `createNexus()` calls.

## 4. Boot sequence

1. Put a canvas in the page with a visible CSS size. A full-screen game uses `html, body { margin: 0; width: 100%; height: 100%; }` and a canvas with `width: 100vw; height: 100vh`.
2. Call `createNexus({ canvas: '#stage' })` from the module script. Wait for the promise. It resolves after the backend is ready.
3. Add a scene with `nx.scenes.create()`. The first scene is active.
4. Add a camera with `scene.cameras.add()`. The first camera is active. Only one camera renders at a time; switch with `scene.cameras.setActive(camera)`.
5. Add lights, environment lighting, objects, materials, and textures.
6. Start the loop with `nx.start()`, or call `nx.renderFrame(dt)` manually.
7. Report errors with `isNexusError(error)` and show `code`, `message`, `path`, and `hint`.

`createGameShell()` in the compiled example below does all of these steps and returns a typed handle.

## 5. Game loop and manual stepping

Nexus3D offers two loop modes:

- **Engine loop:** `nx.start()` runs `renderFrame()` on the browser animation frame clock. It clamps delta time to 0.1 seconds per frame. Use it for normal play.
- **Manual frames:** `nx.renderFrame(deltaSeconds)` renders one frame. `deltaSeconds` must be a finite number of 0 or more; other values throw `INVALID_OPTION` at path `renderFrame.deltaSeconds`. Use manual frames for tests, replays, and tools. Stop the engine loop first with `nx.stop()`.

The recommended frame order for a game:

1. Read input devices into an input state.
2. Advance game rules with the delta time.
3. Write movement into physics bodies or object transforms.
4. Call `physics.update(deltaSeconds)` when physics is in manual mode; then call `nx.renderFrame(deltaSeconds)`. `renderFrame()` advances worlds, LOD groups, procedural animations, asset animations, rendering, and performance sampling, then emits `frame`. Particles are driven by shader time.
5. Update DOM HUD values from `nx.stats.snapshot()` and game state.

Physics timing has two options:

- `autoUpdate: true` with `nexus` set advances physics on the `frame` event, after rendering. This is simple for live play, with one frame of latency between a body change and its rendered image.
- `autoUpdate: false` and a manual `physics.update(dt)` before `nx.renderFrame(dt)` shows the physics pose in the same frame. The compiled shell uses this option.

The engine loop emits the `frame` event after rendering. In the live loop, the shell applies input and steps physics in that listener, so the new pose renders on the next frame. In `shell.step(dt)`, it pauses the loop, applies input and steps physics first, then renders one frame with a reentrancy guard so the physics step is not applied twice.

## 6. Input, rules, and UI

- Keep input adapters separate from the shell in a real game. A gamepad poller, touch control, or keyboard adapter writes the same axes and actions, then calls `shell.setInput({ moveX, moveZ, jump: true })`. The compiled shell includes a minimal keyboard adapter inside the file so it works as a standalone demo; move that code to `input.ts` when you copy the shell.
- In the compiled shell, WASD and the arrow keys move, and Space jumps. Text inputs, selects, textareas, and buttons are ignored so menus keep working.
- Put rules in plain functions. For example, compute the next velocity or score in `rules.ts`, then apply it with `playerBody.setLinearVelocity(...)` or `player.setPosition(x, y, z)`.
- Use `scene.objects.add()` for box, sphere, and plane objects. Use glTF/GLB assets for detailed models.
- Read `nx.stats.snapshot()` for frames, FPS, frame time, draw calls, triangles, viewport, and memory. Read `world.snapshot()` and `world.measure()` for world sector data.

## 7. Assets and animations

- Load models with `const asset = await nx.assets.load('/assets/robot.glb')`. The URL is relative to the page or absolute.
- Place a model with `asset.instantiate({ scene, position, rotation, scale })`. One asset can create many instances. Dispose each instance when the level unloads, then dispose the asset when no instance needs it.
- `asset.animationNames` lists the clips in the file. Call `instance.playAnimation(name, { loop: 'repeat', speed: 1 })`. Use `instance.stopAnimation()` before switching clips, or call `playAnimation` with the next clip.
- Procedural animation uses `nx.animations.createClip()` and `nx.animations.createPlayer()`. The clip tracks support position, rotation, scale, and visibility. Do not use `instance.playAnimation()` and an asset animation player on the same instance.
- Loaded models are glTF 2.0 or GLB. For Draco or KTX2 compressed files, pass `decoderPath` in the `createNexus()` options (for example `{ draco: '/decoders/draco', ktx2: '/decoders/ktx2' }`) and copy the decoder files into the game's public folder. See [RECIPES.md](RECIPES.md) and [examples/assets.ts](examples/assets.ts).
- Cancel a load with an `AbortController` (`signal` option). A cancelled load rejects with `ASSET_ABORTED`; dispose the handles you no longer need.

## 8. Outdoor worlds

For a game set outdoors, attach a world to a scene with `nx.worlds.create(scene, options)`. The World module provides sky, six weather presets, procedural terrain, water, vegetation, streamed sectors, frustum and occlusion culling, instancing, and batching.

- Use `tier: 'low' | 'medium' | 'high'` for detail. `size` is 32 to 160 meters (default 96). The sector grid uses 24 meter sectors.
- Worlds use a low-poly style. For realistic scenes, build the scene from assets and studio lighting instead.
- Terrain does not create physics colliders automatically. Build fixed colliders from your own design, or use `world.terrain.heightAt(x, z)` to place game objects on the surface.
- `nx.renderFrame(dt)` advances every live world. `world.dispose()` restores the previous environment and fog.
- Working setup: [examples/world.ts](examples/world.ts) and [RECIPES.md](RECIPES.md). Complete demo: `demo/world.html` in the repository.

## 9. Physics

Physics is optional and lives in its own entry point. Import `createPhysics` from `nexus3d/physics` after installing the peer package.

- Create one physics world with `await createPhysics({ nexus: nx, autoUpdate: false })`.
- Add bodies with `physics.addBody()`, colliders with `body.addCollider()`, and joints with `physics.addJoint()`.
- Set `target` on a body to write its transform into a scene object or asset instance. Otherwise copy `body.position` and `body.rotation` yourself.
- Shapes: box, sphere, capsule, cylinder, cone, and trimesh. The game author must choose and attach colliders; there is no automatic collider generator for loaded models or terrain.
- Use `physics.raycast()`, `physics.raycastAll()`, `physics.queryPoint()`, `physics.queryShape()`, and `physics.shapeCast()` for game queries. They return hit arrays and hit records; check `body` and `collider` handles before use.
- Dispose bodies, colliders, and joints you remove at runtime. Call `physics.dispose()` before `await nx.dispose()`.
- There is no built-in character controller, vehicle controller, or ragdoll builder. Build those in game code from dynamic bodies, joints, and velocity control. The compiled shell shows a dynamic sphere with velocity control and a simple jump check.

## 10. Performance and quality

- Pass `performance` options at creation or call `nx.performance.configure(options)`. Start from the frame budget and scale limits the game needs.
- Budgets are advisory: they emit `budget` events and trim memory caches on a memory violation. They never throw. Adaptive quality and dynamic resolution adjust quality preset and render scale inside the configured range.
- Subscribe to `qualitychange` to show a notice or pause effects that depend on quality.
- Call `await nx.performance.warmUp()` after loading a level and before showing gameplay. It compiles live materials and renders warm-up frames without emitting `frame` events.
- Use `scene.lods.add()` for groups of objects that need distance switching, and batch static scenery with `world.batching.add()`. Use `nx.performance.pools` for frequently created and released game objects.
- Read budgets, warm-up, and measurement results in [PERFORMANCE.md](PERFORMANCE.md).

## 11. Lifecycle and cleanup

Cleanup order for a level or game shutdown:

1. Stop the loop with `nx.stop()` or pause the shell.
2. Remove DOM listeners (keyboard, pointer, touch, gamepad polling, resize observers).
3. Dispose physics with `physics.dispose()`.
4. Dispose asset instances, then assets, and any procedural animation players and clips.
5. Dispose worlds, temporary scene objects, custom materials with `nx.materials.disposeCustom()`, and textures you created.
6. Dispose scenes you no longer need with `scene.dispose()`.
7. Call `await nx.dispose()` at shutdown. It releases remaining worlds, scenes, animations, assets, materials, textures, pipeline, renderer, and events. It is safe to call more than once.

After disposal, calls on the engine or a world throw `DISPOSED`; calls on a disposed scene throw `SCENE_DISPOSED`. The shell's disposed flag makes its methods safe to call after shutdown.

## 12. Error handling

All public failures throw or reject with `NexusError`, with a stable `code`, an optional `path`, a message, and a hint. Use `isNexusError(error)` before reading those fields.

- Catch startup errors around `createNexus()` and `createGameShell()`. Show the error text in the DOM instead of a blank canvas.
- Pass `onError` to the shell or `createNexus()` for animation loop errors. The engine stops the loop after a runtime render error and reports it through the `error` event and `onError`.
- In the compiled shell, `formatGameError(error)` produces one log line with code, path, message, and hint.
- The full list of codes, causes, and fixes is in [ERRORS.md](ERRORS.md).

## 13. Test checklist for a generated game

- Typecheck the project with TypeScript strict mode: `npx tsc --noEmit`.
- Build the project: `npm run build`.
- Serve the build and open it in a browser with WebGPU, then with the WebGL2 fallback (`?backend=webgl2` if the game forwards the query parameter, or set `backend: 'webgl2'`).
- Confirm the canvas draws a non-blank first frame, the HUD updates, and the console has no errors.
- Confirm the game loop runs, pause and resume work, and resize keeps the camera aspect correct.
- Confirm cleanup: dispose the shell, check that no `frame` events or console errors continue, and check `nx.disposed` (or the shell phase is `disposed`).
- For physics games, confirm bodies fall, rest, and are removed when the level unloads.
- Re-run the checklist after any change to the asset URLs or base path.

## 14. Common pitfalls

- Calling engine methods before the `createNexus()` promise resolves.
- Giving the canvas no CSS size, so creation fails with `INVALID_CANVAS` or renders nothing.
- Importing `nexus3d/physics` without installing `@dimforge/rapier3d-compat`.
- Calling `weather.set()` (removed) or `physics.createJoint()` (renamed to `addJoint`). Values on physics bodies and colliders are properties, not methods.
- Using `nx.renderFrame()` while `nx.start()` is running. Stop the loop first.
- Forgetting to dispose a previous level's instances, asset handles, or worlds between levels. Reuse assets when possible and dispose only at the end.
- Mixing `instance.playAnimation()` with an asset animation player on the same instance.
- Expecting Nexus3D to generate colliders, input, audio, UI, or save systems. Those belong to the game.
- Using WebGL1 or expecting identical pixels across WebGPU, WebGL2, and different GPUs.

## 15. Complete compiled shell

This is the full `docs/examples/game-shell.ts` file. It compiles in the repository with strict TypeScript and is the recommended starting point. Copy it into a game project, add game rules in the `syncGame()` function, and build your own DOM UI around it.

```ts
// docs/examples/game-shell.ts (full file)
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
```

## 16. Related documents

- [API.md](API.md) - every public export, option, default, and behavior.
- [LIMITATIONS.md](LIMITATIONS.md) - supported scope, environment limits, and package notes.
- [PERFORMANCE.md](PERFORMANCE.md) - budgets, adaptive quality, LOD, pools, and measurements.
- [ERRORS.md](ERRORS.md) - error codes, causes, and fixes.
- [RECIPES.md](RECIPES.md) - task-focused recipes.
- [examples/guide-app/main.ts](examples/guide-app/main.ts) - complete app built from the docs.
- [examples/physics.ts](examples/physics.ts) - physics bodies, joints, and queries.
- [examples/world.ts](examples/world.ts) - outdoor world setup.
- [SHOWCASE.md](SHOWCASE.md) - four-scene showcase, capture mode, and visual review.
