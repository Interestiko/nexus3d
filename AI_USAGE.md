# Nexus3D AI Usage Guide

Version 1.0.0. This guide is for AI coding agents and developers who build apps with Nexus3D. It gives the rules, the working app, the subsystem map, and the checks to run before delivery. The structured AI documentation set starts at [docs/ai/AI_GUIDE.md](docs/ai/AI_GUIDE.md). For a complete game project, start from [docs/GAME_INTEGRATION.md](docs/GAME_INTEGRATION.md) and the compiled shell in [docs/examples/game-shell.ts](docs/examples/game-shell.ts).

## Read these first

| Document | Use it for |
| --- | --- |
| [AI guide](docs/ai/AI_GUIDE.md) | Architecture, runtime flow, backends, capabilities, and the AI documentation map (start here for the `docs/ai/` set). |
| [AI rules](docs/ai/AI_RULES.md) | Mandatory rules for generated code and repository changes. |
| [AI workflow](docs/ai/AI_WORKFLOW.md) | Step-by-step workflow from discovery to delivery. |
| [API examples](docs/ai/API_EXAMPLES.md) | Tested examples for the important public APIs, tied to compiled files. |
| [Project integration](docs/ai/PROJECT_INTEGRATION.md) | Install, package entries, project files, configuration, and distribution. |
| [Scene format](docs/ai/SCENE_FORMAT.md) | Scene document schema 1, validation, deserialization, and safe changes. |
| [Diagnostics](docs/ai/DIAGNOSTICS.md) | Error codes, diagnostic reports, CLI codes, MCP errors, and recovery. |
| [Performance guide](docs/ai/PERFORMANCE_GUIDE.md) | Monitoring, bottlenecks, explicit controls, and benchmarks. |
| [MCP integration](docs/ai/MCP_INTEGRATION.md) | MCP client setup, tools, resources, safety rules, and limits. |
| [API reference](docs/API.md) | Every public export, signature, option, default, and behavior. |
| [Game integration guide](docs/GAME_INTEGRATION.md) | How an independent game project uses Nexus3D as its rendering foundation, with a compiled game shell. |
| [Developer CLI](docs/CLI.md) | `nexus3d doctor`, `inspect`, `validate`, `generate scene`, `build`, `benchmark`, `qa`, and `mcp` commands, project configuration, JSON output, and diagnostics. |
| [MCP server](docs/MCP.md) | `nexus3d mcp`: stdio MCP server for AI clients with 9 tools, 13 resources, safe scene modification, client configuration, and the compiled client example. |
| [Shader documentation](docs/SHADERS.md) | Built-in materials, TSL `NodeMaterial` custom materials, supported Three.js material classes, compile reports and cache, unsupported GLSL behavior, and warm-up. |
| [Quality assurance](docs/QA.md) | `nexus3d qa`: rendering, backend, shader, and visual regression tests, reference frames, thresholds, automated reports, and structured test reporters. |
| [Known limitations](docs/LIMITATIONS.md) | Supported scope, environment limits, dependency notes, and limits outside the library. |
| [Recipes](docs/RECIPES.md) | Short task-focused patterns extracted from compiled examples. |
| [Error catalog](docs/ERRORS.md) | Every `NexusErrorCode` with cause, path, and fix. |
| [Compiled examples](docs/examples/) | Real TypeScript files that type-check and build; copy patterns from here. |
| [Guide app](docs/examples/guide-app/main.ts) | Complete app built only from this documentation. |
| [Final showcase](docs/SHOWCASE.md) | The four Phase 10 showcase scenes, controls, capture mode, CC0 license manifest, gate results, and known limits. |

## Rules for generated code

1. **Use only the public API.** Import from `nexus3d` and, for physics only, `nexus3d/physics`. Do not import files from `src/`, `dist/`, or Three.js internals except where documented: a custom material passed to `nx.materials.createCustom()`, and `instance.object` for advanced scene-graph access.
2. **Use the documented names.** Version 1.0.0 uses:
   - `world.weather.configure({ type: 'storm', intensity: 1, transitionSeconds: 2, wind: 1 })`. There is no `weather.set()`.
   - `physics.addJoint(...)` (not `createJoint`).
   - `body.position`, `body.rotation`, `body.velocity`, `body.angularVelocity` are readonly properties.
   - `collider.friction`, `collider.restitution`, `collider.density`, `collider.sensor` are readonly properties. Setters stay methods: `setFriction()`, `setRestitution()`, `setDensity()`, `setSensor()`.
   - `nx.materials.disposeCustom(handle)` releases a custom material handle.
   - `occluder.setPosition(x, y, z)` and `occluder.setSize(x, y, z)` use three numbers like other handles.
   - `nx.performance.configure()`, `snapshot()`, `warmUp()`, `trimMemory()`, and `resetStats()` control budgets, adaptive quality, dynamic resolution, warm-up, and memory. `monitor()` returns measured and estimated metrics, `analyze()` detects bottlenecks and returns read-only suggestions, and `sampleGpuTiming()` resolves optional GPU timestamps when `NexusOptions.gpuTiming` is true. Pools live at `nx.performance.pools`. Scene LOD groups live at `scene.lods`; batch LOD uses `BatchOptions.lod`.
3. **TypeScript is strict.** Write full types, handle `undefined` from indexed arrays, and do not use `any`, `@ts-ignore`, or non-null assertions to hide errors.
4. **Dispose what you create.** Call `dispose()` on temporary handles, `await nx.dispose()` at shutdown, and dispose asset instances, assets, players, clips, and worlds when they are no longer used. Disposal is idempotent for most owners; calls after disposal throw `DISPOSED` or `SCENE_DISPOSED`.
5. **Validate with `NexusError`.** Catch errors with `isNexusError(error)` and use `error.code`, `error.path`, and `error.hint`. Never parse message text to detect an error type.
6. **Use the right entry point.** `createNexus()` and core rendering never need Rapier, and a core-only browser bundle has no Rapier code. Import `createPhysics` from `nexus3d/physics` only in apps that use physics. npm can still install Rapier through the `@types/three` dependency; see [docs/LIMITATIONS.md](docs/LIMITATIONS.md). Do not mix `instance.playAnimation()` and an asset animation player on one instance.
7. **Use a visible canvas.** `createNexus` needs a canvas with a CSS size. Set `width: 100%; height: 100%` or pass explicit canvas dimensions.
8. **Keep the runtime chain simple.** Install `nexus3d`, `three`, and (for physics) `@dimforge/rapier3d-compat`. ESM only. All code examples below import from package names.

## Install and build an app

Install the library directly from GitHub at `https://github.com/Interestiko/nexus3d`:

```bash
npm install "git+https://github.com/Interestiko/nexus3d.git" three@^0.187.0
# Only when the app imports nexus3d/physics:
npm install @dimforge/rapier3d-compat@^0.12.0
```

`nexus3d` is not on the npm registry yet. npm runs the package `prepare` script and builds `dist/` during a GitHub install. The existing tag `v1.0.0` is the original 1.0.0 release and predates Phases A–H (CLI, MCP server, QA toolchain, scene and asset intelligence, and AI documentation). Do not pin that tag to get the current code; install the default branch or pin a commit on `main` instead, for example with `#<full-commit-hash>` at the end of the Git URL. After a registry publication, use `npm install nexus3d three @dimforge/rapier3d-compat`.

`nexus3d` requires `three >=0.187.0 <0.188.0`. Rapier is an optional peer `>=0.12.0 <0.13.0`; an app that imports `nexus3d/physics` must install it. The core entry never imports Rapier, but `@types/three` declares a Rapier package dependency, so npm can install Rapier code into `node_modules` even for core-only apps. See [docs/LIMITATIONS.md](docs/LIMITATIONS.md) for the full scope and limits.

### Complete working app

This is the whole app, compiled as [`docs/examples/guide-app`](docs/examples/guide-app/). It uses core rendering, a procedural texture, built-in material handles, tone mapping, a procedural animation clip and player, particles, events, physics bodies, a collider, and an impulse. Custom material handles are covered in [materials.ts](docs/examples/materials.ts) and [RECIPES.md](docs/RECIPES.md). It shows status in a small HUD and reports errors with `isNexusError`.

In a normal Vite app, copy these three files into the project root and run `npm run dev`. In this repository, the app is built against the local source with `npm run build:guide` and served with `npm run preview:guide`.

#### `index.html`

```html
<!-- docs/examples/guide-app/index.html (full file) -->
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Nexus3D docs guide app</title>
    <link rel="icon" href="data:," />
    <link rel="stylesheet" href="/style.css" />
  </head>
  <body>
    <canvas id="app" aria-label="Nexus3D docs guide scene"></canvas>
    <div id="hud">Starting Nexus3D...</div>
    <script type="module" src="/main.ts"></script>
  </body>
</html>
```

#### `style.css`

```css
/* docs/examples/guide-app/style.css (full file) */
html,
body {
  margin: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #0b1220;
  font-family: system-ui, sans-serif;
}

#app {
  display: block;
  width: 100%;
  height: 100%;
}

#hud {
  position: fixed;
  left: 16px;
  bottom: 16px;
  padding: 8px 12px;
  border-radius: 8px;
  color: #dbeafe;
  background: rgba(15, 23, 42, 0.78);
  font-size: 13px;
  letter-spacing: 0.01em;
}
```

#### `main.ts`

```ts
// docs/examples/guide-app/main.ts (full file)
import { createNexus, isNexusError } from 'nexus3d';
import type { Nexus, NexusObject, NexusScene } from 'nexus3d';
import { createPhysics } from 'nexus3d/physics';
import type { NexusPhysicsBody, PhysicsWorldApi } from 'nexus3d/physics';

interface GuideState {
  frames: number;
  ballY: number;
  clipTime: number;
  backend: string;
  errors: string[];
}

declare global {
  interface Window {
    __guideApp?: {
      ready: boolean;
      nx: Nexus;
      scene: NexusScene;
      cube: NexusObject;
      physics: PhysicsWorldApi;
      ball: NexusPhysicsBody;
      state: () => GuideState;
    };
  }
}

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#app');
  const hud = document.querySelector<HTMLElement>('#hud');
  if (canvas === null) throw new Error('Missing #app canvas.');

  const errors: string[] = [];

  try {
    const nx = await createNexus({
      canvas,
      backend: 'auto',
      pixelRatio: 1,
      onError: (error) => {
        errors.push(error.code);
      },
    });

    const scene = nx.scenes.create({
      name: 'Docs guide app',
      background: '#0b1220',
      environment: { preset: 'studio', intensity: 0.7 },
    });
    scene.cameras.add({ fov: 45, position: [0, 2.4, 7], lookAt: [0, 1, 0], far: 500 });
    scene.lights.add({
      type: 'directional',
      intensity: 2.6,
      position: [4, 8, 5],
      castShadow: true,
    });
    scene.lights.add({ type: 'hemisphere', intensity: 0.5 });

    const floorTexture = nx.textures.create({
      type: 'checker',
      width: 128,
      height: 128,
      cells: 8,
      colorA: '#334155',
      colorB: '#0f172a',
      repeat: [6, 6],
    });
    const floorMaterial = nx.materials.create({
      name: 'Floor',
      map: floorTexture,
      roughness: 0.7,
      metalness: 0.1,
    });
    scene.objects.add({
      name: 'Floor',
      geometry: { type: 'plane', width: 20, height: 20 },
      material: floorMaterial,
      rotation: [-90, 0, 0],
      castShadow: false,
    });

    const cubeMaterial = nx.materials.create({
      name: 'Cube',
      color: '#38bdf8',
      roughness: 0.25,
      metalness: 0.5,
      emissive: '#0ea5e9',
      emissiveIntensity: 0.35,
    });
    const cube = scene.objects.add({
      name: 'Cube',
      geometry: { type: 'box', width: 1.2, height: 1.2, depth: 1.2 },
      material: cubeMaterial,
      position: [-1.5, 1.2, 0],
    });

    const spin = nx.animations.createClip({
      name: 'Spin',
      duration: 6,
      loop: 'repeat',
      tracks: [
        {
          target: cube,
          property: 'rotation',
          keys: [
            { time: 0, value: [0, 0, 0] },
            { time: 3, value: [0, 180, 180], easing: 'easeInOut' },
            { time: 6, value: [0, 360, 360] },
          ],
        },
      ],
    });
    const player = nx.animations.createPlayer();
    player.play(spin, { speed: 1 });

    scene.particles.add({
      name: 'Dust',
      count: 180,
      position: [0, 0.4, 0],
      color: '#7dd3fc',
      opacity: 0.55,
      size: 0.07,
    });

    const physics = await createPhysics({ nexus: nx });
    const ground = physics.addBody({ type: 'fixed' });
    ground.addCollider({ shape: { type: 'box', halfExtents: [8, 0.25, 8] } });

    const ballObject = scene.objects.add({
      name: 'Ball',
      geometry: { type: 'sphere', radius: 0.55 },
      material: { color: '#f97316', roughness: 0.35, metalness: 0.2 },
      position: [1.5, 4, 0],
    });
    const ball = physics.addBody({
      name: 'Ball',
      position: [1.5, 4, 0],
      target: ballObject,
      linearDamping: 0.05,
    });
    ball.addCollider({ shape: { type: 'sphere', radius: 0.55 }, restitution: 0.65, friction: 0.4 });
    ball.applyImpulse([-0.5, 0, 0.2], true);

    nx.on('error', ({ error }) => {
      errors.push(error.code);
    });

    let frames = 0;
    nx.on('frame', () => {
      frames += 1;
      if (hud !== null && frames % 15 === 1) {
        hud.textContent = `Nexus3D ${nx.backend} - frame ${frames}`;
      }
    });

    nx.toneMapping.configure({ mode: 'agx', exposure: 1.05 });
    nx.start();

    window.__guideApp = {
      ready: true,
      nx,
      scene,
      cube,
      physics,
      ball,
      state: () => ({
        frames,
        ballY: ball.position[1],
        clipTime: player.snapshot().time,
        backend: nx.backend,
        errors: errors.slice(),
      }),
    };
  } catch (error) {
    const message = isNexusError(error)
      ? `${error.code}: ${error.message} (${error.hint ?? 'no hint'})`
      : String(error);
    if (hud !== null) hud.textContent = message;
    document.body.dataset.error = message;
    console.error(error);
  }
}

void main();
```

What the app proves: the documented imports resolve, the TypeScript example compiles under strict settings, WebGPU or WebGL2 renders, animation and physics advance every frame, a procedural texture and built-in materials display, and the browser test can read frames, ball position, clip time, backend, and errors from `window.__guideApp`.

## Architecture map

| Subsystem | Entry point | Key handles | Compiled example |
| --- | --- | --- | --- |
| Engine lifecycle | `createNexus(options)` | `Nexus` | [minimal.ts](docs/examples/minimal.ts) |
| Scenes, cameras, lights, objects | `nx.scenes.create()` | `NexusScene`, `NexusCamera`, `NexusLight`, `NexusObject` | [scene.ts](docs/examples/scene.ts) |
| Particles | `scene.particles.add()` | `NexusParticles` | [scene.ts](docs/examples/scene.ts) |
| Environment lighting | `scene.setEnvironment()` | `EnvironmentState` | [scene.ts](docs/examples/scene.ts) |
| Textures | `nx.textures.create()` / `.load()` | `NexusTexture` | [materials.ts](docs/examples/materials.ts) |
| Materials and compile | `nx.materials.create()` / `.createCustom()` / `.compile()` | `NexusMaterial` | [materials.ts](docs/examples/materials.ts) |
| Post-processing | `nx.pipeline.configure()` / `.measureCost()` | `PipelineApi` | [pipeline.ts](docs/examples/pipeline.ts) |
| glTF and GLB assets | `nx.assets.load()` | `NexusAsset`, `NexusAssetInstance` | [assets.ts](docs/examples/assets.ts) |
| Animation clips and players | `nx.animations.createClip()` / `.createPlayer()` | `NexusAnimationClip`, `NexusAnimationPlayer` | [animations.ts](docs/examples/animations.ts) |
| Outdoor worlds | `nx.worlds.create(scene, options)` | `NexusWorld`, `NexusOccluder`, `NexusInstanceGroup`, `NexusBatch` | [world.ts](docs/examples/world.ts) |
| Performance and LOD | `nx.performance.monitor()` / `analyze()` / `scene.lods.add()` | `PerformanceApi`, `PerformanceMonitorSnapshot`, `PerformanceAnalysisReport`, `NexusPool`, `NexusLod` | [performance.ts](docs/examples/performance.ts) |
| Physics | `createPhysics(options)` from `nexus3d/physics` | `PhysicsWorldApi`, `NexusPhysicsBody`, `NexusPhysicsCollider`, `NexusPhysicsJoint` | [physics.ts](docs/examples/physics.ts) |
| Errors | `isNexusError`, `NexusError` | `NexusErrorCode` | [errors.ts](docs/examples/errors.ts) |
| Capabilities and diagnostics | `nx.capabilities.snapshot()`, `diagnoseError()`, `nx.diagnostics` | `CapabilitiesSnapshot`, `NexusDiagnostic` | [capabilities-diagnostics.ts](docs/examples/capabilities-diagnostics.ts) |
| Scene documents and changes | `scene.serialize()`, `validateSceneDocument()`, `scene.apply()` | `SceneDocument`, `SceneValidationReport`, `SceneModificationReport` | [scene-intelligence.ts](docs/examples/scene-intelligence.ts) |
| Asset registry and presets | `nx.registry`, `nx.materials.presets()`, `getLightingPreset()` | `RegistrySnapshot`, `ResourceValidationReport` | [asset-intelligence.ts](docs/examples/asset-intelligence.ts) |
| Surfaces and layered materials | `nx.textures.createSurface()`, `nx.materials.createLayered()` | `NexusSurface`, `NexusMaterial` | [fidelity.ts](docs/examples/fidelity.ts) |
| Procedural modeling | `nx.modeling.create()`, `nx.modeling.build()` | `NexusModelBuilder`, `NexusModel`, `NexusModelInstance` | [fidelity.ts](docs/examples/fidelity.ts) |
| Characters and creatures | `nx.characters.createCharacter()`, `nx.characters.createCreature()` | `NexusCharacter`, `NexusRigAnimator` | [fidelity.ts](docs/examples/fidelity.ts) |
| Modular environments | `nx.environments.build()` | `NexusEnvironment` | [fidelity.ts](docs/examples/fidelity.ts) |
| Quality, library, generation | `nx.quality.validate()`, `nx.library.build()`, `nx.generation.generate()` | `QualityReport`, `AssetLibraryEntry`, `GenerationAdapter` | [fidelity.ts](docs/examples/fidelity.ts) |
| MCP client | `nexus3d mcp` | `McpStdioClient` (example) | [mcp-client.ts](docs/examples/mcp-client.ts) |

For one end-to-end tour of capabilities, diagnostics, presets, scene documents, changes, the registry, warm-up, and performance with public APIs, see [`docs/examples/ai-workflow.ts`](docs/examples/ai-workflow.ts).

## Workflow for AI agents

1. **Pick the subsystem.** Use the architecture map or the [API export index](docs/API.md#export-index). Read the exact options and defaults in [API.md](docs/API.md). If you are connected through MCP, call `nexus3d_get_capabilities` and `nexus3d_get_api`, and read `nexus3d://docs/scene-schema` (see [MCP tools](#mcp-tools)).
2. **Start from a compiled example.** Copy the matching file from [`docs/examples/`](docs/examples/) and change names, values, and counts. Do not invent properties that are not in the API reference or the TypeScript types.
3. **Wire lifecycle correctly.** Create the engine, create an active scene, add a camera before rendering, start or manually call `renderFrame(dt)`, and `await nx.dispose()` on teardown.
4. **Handle errors where work is async or user-driven.** Wrap `createNexus`, texture and asset loads, material compile, and physics startup. Use `isNexusError` and handle `ASSET_ABORTED` separately from failures.
5. **Check types and the real build.** Run `npm run typecheck` (includes `docs/examples`), then `npm run build:guide` or the app's build. In a project with an installed `nexus3d` package, run `nexus3d doctor` and `nexus3d validate` (see [docs/CLI.md](docs/CLI.md)) to check imports, peers, scenes, assets, and configuration before browser checks. Use `--json` for machine-readable results. For engine changes, run `node dist/cli.js qa` after `npm run build:lib` to run rendering, backend, shader, and visual regression tests and write `qa-report.json` (see [docs/QA.md](docs/QA.md)).
6. **Check the gate questions.** Does every error branch use documented codes? Does every create call have a dispose path? Does the app avoid private imports?

## MCP tools

When Nexus3D is available as an MCP server (`nexus3d mcp`, see [docs/MCP.md](docs/MCP.md)), use its tools instead of guessing API names or editing scene JSON by hand:

| Tool | Use it for |
| --- | --- |
| `nexus3d_get_api` | Exact export names, option types, defaults, and signatures from `nexus3d-api.json` (optional `entry`, `kind`, `search` filters). |
| `nexus3d_get_capabilities` | Static backends, material presets, lighting and environment presets, quality presets, shader rules, and known restrictions. Runtime values need `nx.capabilities.snapshot()` in a browser. |
| `nexus3d_inspect_scene` | Validate a scene document (file or inline `document`) and read its cameras, lights, objects, LODs, particles, instances, resources, and dependencies. |
| `nexus3d_validate_scene` | Validate a scene document (file or inline `document`) and get every engine issue with code, path, message, and hint. |
| `nexus3d_get_diagnostics` | Engine error catalog (`scope: "catalog"`, default), project doctor plus project validation (`scope: "project"`), or scene issues (`scope: "scene"`). Filter with `code` or `search`. |
| `nexus3d_get_performance` | Browser benchmark scenarios or `mode: "catalog"`. Without Playwright the benchmark returns `ok: false` with `CLI_BENCHMARK_UNAVAILABLE`. |
| `nexus3d_get_asset_registry` | Material, lighting, environment, texture, quality, geometry, and asset-format catalogs, plus validation of configured project assets. |
| `nexus3d_generate_scene_template` | Create a validated `minimal` or `lit` scene document; write it only with `write: true` (and `file`). |
| `nexus3d_apply_scene_changes` | Preview or write validated scene changes (name, background, environment, rendering, cameras, lights, objects). Preview is the default; pass `write: true` to save. |

Resources: `nexus3d://docs/api`, `nexus3d://docs/guide`, `nexus3d://catalog/materials`, `nexus3d://docs/shaders`, `nexus3d://docs/scene-schema`, `nexus3d://docs/errors`, `nexus3d://docs/mcp`, `nexus3d://docs/cli`, `nexus3d://docs/qa`, `nexus3d://docs/limitations`, `nexus3d://docs/performance`, `nexus3d://docs/recipes`, and `nexus3d://docs/game-integration`. File paths in tools are project-relative. The server never runs project code, and it never writes a scene that fails the engine scene validator: validate first, preview changes, then write. Writes are limited to `.json` scene files inside the project root; protected package, config, lock, TypeScript, dependency, and git paths are rejected, existing files are overwritten only when they are the source scene or a valid scene document, and links that resolve outside the project root are rejected. Limits are listed in [docs/MCP.md](docs/MCP.md#limits).

## Task shortcuts

### Boot, render one frame, and dispose

```ts
// docs/examples/minimal.ts excerpt lines 18-30
export async function startMinimalApp(canvas: HTMLCanvasElement | string): Promise<Nexus> {
  const backendPreference: BackendPreference = 'auto';
  const options: NexusOptions = {
    canvas,
    backend: backendPreference,
    autoResize: true,
    pixelRatio: 1,
    antialias: true,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1,
  };
  const nx = await createNexus(options);
```

```ts
// docs/examples/minimal.ts excerpt lines 78-83
export function stepAndDispose(nx: Nexus): Promise<void> {
  nx.renderFrame(1 / 60);
  nx.resize();
  nx.stop();
  return nx.dispose();
}
```

### Add a camera, lights, and objects

```ts
// docs/examples/scene.ts excerpt lines 54-68
  const cameras: CameraManagerApi = scene.cameras;
  const position: Vec3 = [4, 3, 6];
  const lookAt: Vec3 = [0, 1, 0];
  const cameraOptions: CameraOptions = {
    name: 'Main',
    fov: 45,
    near: 0.1,
    far: 500,
    position,
    lookAt,
  };
  const camera: NexusCamera = cameras.add(cameraOptions);
  cameras.setActive(camera);
  camera.setPosition(0, 2, 7).lookAt(0, 1, 0).setFov(40).setNear(0.2).setFar(600);
  console.log(cameras.list().length, camera.fov, camera.aspect);
```

```ts
// docs/examples/scene.ts excerpt lines 142-164
  const geometry: GeometryOptions = { type: 'box', width: 1, height: 1, depth: 1 };
  const objectOptions: ObjectOptions = {
    name: 'Cube',
    geometry,
    material: { preset: 'plastic', color: '#4f8cff' },
    position: [1, 0.5, 0],
    rotation: [0, 30, 0],
    scale: 1,
    castShadow: true,
    receiveShadow: true,
    visible: true,
  };
  const objects: ObjectManagerApi = scene.objects;
  const cube: NexusObject = objects.add(objectOptions);
  cube
    .setPosition(1, 0.5, 0)
    .setRotation(0, 30, 0)
    .setScale(1, 1, 1)
    .setVisible(true)
    .setMaterial({ preset: 'metal' });
  const materialHandle = nx.materials.create({ name: 'Cube handle', color: '#ff7a59' });
  cube.setMaterial(materialHandle);
  console.log(objects.list().length, cube.material?.id);
```

### Create textures and materials

```ts
// docs/examples/materials.ts excerpt lines 28-55
  const textures: TextureManagerApi = nx.textures;
  const pattern: ProceduralTextureType = 'checker';
  const wrap: TextureWrap = 'repeat';
  const textureOptions: ProceduralTextureOptions = {
    type: pattern,
    name: 'Tiles',
    width: 256,
    height: 256,
    cells: 8,
    colorA: '#394456',
    colorB: '#11151d',
    strength: 1,
    repeat: [4, 4],
    offset: [0, 0],
    wrap,
  };
  const tiles: NexusTexture = textures.create(textureOptions);
  const normalMap: NexusTexture = textures.create({ type: 'normal', repeat: [4, 4] });
  const loadOptions: TextureLoadOptions = {
    name: 'Wall albedo',
    repeat: [2, 2],
    offset: [0, 0],
    wrap: 'clamp',
  };
  const wallTexture: NexusTexture = await textures.load('/textures/wall.png', loadOptions);
  const textureSnapshot: TextureManagerSnapshot = textures.snapshot();
  const textureList: readonly NexusTexture[] = textures.list();
  console.log(textureSnapshot.count, textureSnapshot.live, textureSnapshot.procedural, textureSnapshot.loaded, textureList.length);
```

```ts
// docs/examples/materials.ts excerpt lines 88-96
  const skin: NexusMaterial = library.create(materialOptions);
  const wall: NexusMaterial = library.create({ name: 'Wall', map: wallTexture, roughness: 0.8 });
  const kind: MaterialKind = skin.type;
  console.log(skin.id, skin.name, kind, skin.preset, skin.custom, skin.disposed, wall.id);

  const threeMaterial = new MeshStandardMaterial({ color: '#ff7a59', roughness: 0.4 });
  const customOptions: CustomMaterialOptions = { name: 'Custom paint' };
  const custom: NexusMaterial = library.createCustom(threeMaterial, customOptions);
  const report: MaterialCompileReport = await library.compile([skin, wall, custom]);
```

### Build detailed models, characters, creatures, and interiors

Use `nx.textures.createSurface()` for PBR map sets and `nx.materials.createLayered()` for materials built from them. Use `nx.modeling.create()` for custom parts and detail helpers, or `nx.modeling.build()` for one of 17 presets at `standard`, `high`, `ultra`, or `cinematic` quality. Instantiate models into a scene with `model.instantiate({ scene, position, rotation, scale })`. Generated models, environments, characters, and surface maps are runtime resources; dispose their handles and do not expect scene documents to save them. See [API.md](docs/API.md#high-fidelity-modeling-characters-surfaces-and-environments) for every option.

```ts
// docs/examples/fidelity.ts excerpt
  // Physical surface maps and a layered material built from them.
  const surfaceOptions: SurfaceOptions = {
    type: 'metal',
    width: 256,
    height: 256,
    seed: 7,
    layers: [{ type: 'rust', opacity: 0.55, threshold: 0.6 }],
  };
  const surface: NexusSurface = nx.textures.createSurface(surfaceOptions);
  const layeredOptions: LayeredMaterialOptions = {
    name: 'Worn painted steel',
    surface: 'metal',
    size: 256,
    seed: 12,
    layers: [{ type: 'paint-chips', color: '#7a2d1d', opacity: 0.6 }],
    base: { type: 'physical', metalness: 0.85, clearcoat: 0.25 },
  };
  const paletteMaterial = nx.materials.createLayered(layeredOptions);
  const parallaxMaterial = nx.materials.create({
    name: 'Parallax surface steel',
    heightMap: surface.heightMap,
    parallaxScale: 0.03,
    envMapIntensity: 1,
    metalness: 0.8,
    roughness: 0.35,
  });
  const palette: ModelMaterialPalette = { accent: paletteMaterial, metal: parallaxMaterial };
```

`nx.characters.createCharacter()` and `nx.characters.createCreature()` create skinned rigs that update automatically in `renderFrame(dt)` and the live loop. Switch clips with `character.play(state, { fadeSeconds })`, drive state machines with `setStateMachine()`, aim a joint with `setLookAt()`, and place two-bone IK targets with `setIk()`. `nx.environments.build()` assembles full interiors. Validate any scene with `nx.quality.validate({ scene, category })`, find reusable assets with `nx.library.list({ query })`, and use `nx.generation` only for optional adapter imports or the built-in deterministic `local-library` matcher; it is not an AI generator.

```ts
// docs/examples/fidelity.ts excerpt
  const desk: NexusModel = nx.modeling.build('desk', presetOptions);
  const deskInstance: NexusModelInstance = desk.instantiate({ scene, position: [1.5, 0, -1.2], rotation: [0, -18, 0] });
  const windowModel: NexusModel = nx.modeling.build('window', { variant: 'sliding', quality: 'high', palette });
  const windowInstance: NexusModelInstance = windowModel.instantiate({ scene, position: [-3.2, 0, -2.4] });
  const vehicleModel: NexusModel = nx.modeling.build('vehicle', { variant: 'van', quality: 'standard', palette });
  const electronicsModel: NexusModel = nx.modeling.build('electronics', { variant: 'workstation', quality: 'high', palette });
  void vehicleModel;
  void electronicsModel;

  // Projected decal: a printed label or procedural stain that clips onto the target surface.
  const decalDesign: DecalDesign = 'label';
  const decals: DecalManagerApi = nx.decals;
  const decalTarget: DecalTarget = deskInstance;
  const decalOptions: DecalOptions = {
    scene,
    target: decalTarget,
    design: decalDesign,
    text: 'NEXUS DESIGN',
    position: [1.45, 0.66, -0.62],
    normal: [0, 0, 1],
    size: [0.22, 0.055],
    depth: 0.6,
  };
  const decal: NexusDecal = decals.add(decalOptions);
  const decalSnapshot: DecalManagerSnapshot = decals.snapshot();
  console.log(decal.triangles, decalSnapshot.decals);
  void decalTarget;

  // Interior built from modular walls, floor, ceiling, props, doors, and lights.
  const environmentOptions: EnvironmentBuildOptions = {
    scene,
    preset: 'laboratory',
    quality: 'high',
    lighting: true,
    props: true,
    palette,
    width: 7,
    height: 3.2,
    depth: 7,
  };
  const laboratory: NexusEnvironment = nx.environments.build(environmentOptions);
  const environmentStats: EnvironmentStats = laboratory.stats;
```

### Measure pipeline cost

`nx.pipeline.configure()` changes effects at runtime. `await nx.pipeline.measureCost({ frames: 4, warmup: 2 })` returns per-effect timings and restores the pipeline and particles. It needs an active scene with a camera. See [pipeline.ts](docs/examples/pipeline.ts).

### Load a glTF or GLB asset

```ts
// docs/examples/assets.ts excerpt lines 31-33
  const asset: NexusAsset = await assets.load('/models/robot.glb', loadOptions);
  const format: AssetFormat = asset.format;
  const stats: AssetStats = asset.stats;
```

```ts
// docs/examples/assets.ts excerpt lines 56-69
  const instantiateOptions: AssetInstantiateOptions = {
    scene,
    name: 'Robot instance',
    position: [0, 1, 0],
    rotation: [0, 30, 0],
    scale: 1.2,
    castShadow: true,
    receiveShadow: true,
    visible: true,
    autoplay: 'Idle',
  };
  const instance: NexusAssetInstance = asset.instantiate(instantiateOptions);
  const animationOptions: AssetAnimationOptions = { loop: 'repeat', speed: 1 };
  instance.playAnimation('Walk', animationOptions);
```

### Animate a procedural clip

```ts
// docs/examples/animations.ts excerpt lines 64-76
  const clipOptions: AnimationClipOptions = {
    name: 'spin',
    duration: 2,
    loop,
    tracks: [rotationTrack, visibleTrack],
    events: [event],
  };
  const manager: AnimationManagerApi = nx.animations;
  const clip: NexusAnimationClip = manager.createClip(clipOptions);
  console.log(clip.id, clip.name, clip.duration, clip.trackCount, clip.eventNames, clip.defaultLoop, clip.disposed);

  const playerOptions: AnimationPlayerOptions = { target: assetInstance, name: 'Cube player' };
  const player: NexusAnimationPlayer = manager.createPlayer(playerOptions);
```

```ts
// docs/examples/animations.ts excerpt lines 100-110
  const playOptions: AnimationPlayOptions = {
    loop: 'repeat',
    speed: 1,
    weight: 1,
    fadeIn: 0.2,
    restart: true,
  };
  player.play(clip, playOptions);
  const crossFadeOptions: AnimationCrossFadeOptions = { loop: 'pingpong', speed: 1.5, weight: 1 };
  player.crossFadeTo(clip, 0.3, crossFadeOptions);
  player.pause().resume().seek(0.25).setSpeed(1.2).setWeight(1).update(1 / 60);
```

### Create an outdoor world

```ts
// docs/examples/world.ts excerpt lines 85-99
  const options: WorldOptions = {
    name: 'Island',
    tier,
    seed: 1337,
    size: 96,
    sky: skyOptions,
    weather: weatherOptions,
    terrain: terrainOptions,
    vegetation: vegetationOptions,
    water: waterOptions,
    streaming: streamingOptions,
    culling: cullingOptions,
  };
  const world: NexusWorld = worlds.create(scene, options);

```

```ts
// docs/examples/world.ts excerpt lines 132-136
  const weather: WeatherApi = world.weather;
  const weatherType: WeatherType = 'storm';
  weather.configure({ type: weatherType, transitionSeconds: 3, intensity: 1, wind: 1.4 });
  weather.configure({ type: 'cloudy', intensity: 0.6, transitionSeconds: 1 });
  const weatherState: WeatherState = weather.snapshot();
```

Call `world.update(dt)` or render with `nx.renderFrame(dt)`. `world.measure()` is valid after a rendered frame. Dispose worlds with `world.dispose()`.

### Tune performance and LOD

`nx.performance` enforces budgets, adapts quality and render scale without oscillation (downshift memory blocks a quick return to a level that failed), warms up shaders, trims memory, and owns object pools. `monitor()` returns measured and estimated metrics with `kind` and `source`; `analyze()` returns bottlenecks and actionable suggestions with `automatic: false` and never changes engine state. Enable `gpuTiming: true` in `createNexus()` to use `sampleGpuTiming()`. Scene LOD groups switch object visibility by camera distance; batch LOD levels switch merged meshes in `world.update()`.

```ts
// docs/examples/performance.ts excerpt lines 38-66
  const budget: PerformanceBudgetOptions = {
    frameMs: 16.67,
    drawCalls: 400,
    triangles: 500000,
    memoryBytes: 256 * 1024 * 1024,
  };
  const adaptive: AdaptiveQualityOptions = {
    enabled: true,
    targetFrameMs: 16.67,
    minQuality: 'low',
    maxQuality: 'high',
    hysteresis: 0.1,
    downshiftFrames: 30,
    upshiftFrames: 90,
    cooldownFrames: 30,
  };
  const dynamicResolution: DynamicResolutionOptions = {
    enabled: true,
    targetFrameMs: 16.67,
    minScale: 0.5,
    maxScale: 1,
    step: 0.05,
    hysteresis: 0.1,
    downshiftFrames: 20,
    upshiftFrames: 60,
    cooldownFrames: 20,
  };
  const options: PerformanceOptions = { budget, adaptive, dynamicResolution };
  performance.configure(options);
```

```ts
// docs/examples/performance.ts excerpt lines 178-179
  const warmUpOptions: WarmUpOptions = { frames: 2, materials: true, pipeline: true, scene };
  const report: WarmUpReport = await performance.warmUp(warmUpOptions);
```

```ts
// docs/examples/performance.ts excerpt
  const monitorOptions: PerformanceMonitorOptions = { scene };
  const monitor: PerformanceMonitorSnapshot = performance.monitor(monitorOptions);
  const monitorFrame: PerformanceMonitorFrame = monitor.frame;
  const monitorScene: PerformanceMonitorScene = monitor.scene;
  const monitorRendering: PerformanceMonitorRendering = monitor.rendering;
  const monitorMemory: PerformanceMonitorMemory = monitor.memory;
  const gpuTiming: PerformanceGpuTimingSnapshot = monitor.gpuTiming;
  const metric: PerformanceMetric = monitorFrame.averageMs;
  const metricKind: PerformanceMetricKind = metric.kind;
```

```ts
// docs/examples/performance.ts excerpt
  const analysisOptions: PerformanceAnalysisOptions = { scene, thresholds };
  const analysis: PerformanceAnalysisReport = performance.analyze(analysisOptions);
  const resolvedThresholds: PerformanceThresholdsState = analysis.thresholds;
  const summary: PerformanceAnalysisSummary = analysis.summary;
  const bottleneck: PerformanceBottleneck | undefined = analysis.bottlenecks[0];
```

See [performance.ts](docs/examples/performance.ts) for pools, scene LOD, batch LOD, monitoring, analysis, and the full snapshot. Measurements on named hardware are in [docs/PERFORMANCE.md](docs/PERFORMANCE.md). For browser benchmarks, run `node dist/cli.js benchmark --list` or `node dist/cli.js benchmark --json` after `npm run build:lib`; see [docs/CLI.md](docs/CLI.md#benchmark). For automated rendering, backend, shader, and visual regression checks, run `node dist/cli.js qa --list` or `node dist/cli.js qa --json`; see [docs/QA.md](docs/QA.md).

### Add physics

```ts
// docs/examples/physics.ts excerpt lines 1-1
import { createPhysics } from 'nexus3d/physics';
```

```ts
// docs/examples/physics.ts excerpt lines 29-45
export async function setupPhysics(nx: Nexus, scene: NexusScene): Promise<PhysicsWorldApi> {
  const options: PhysicsOptions = {
    nexus: nx,
    gravity: [0, -9.81, 0],
    fixedStep: 1 / 60,
    maxSubSteps: 8,
    interpolation: true,
    autoUpdate: true,
  };
  const physics: PhysicsWorldApi = await createPhysics(options);

  const groundedType: PhysicsBodyType = 'fixed';
  const groundOptions: PhysicsBodyOptions = { name: 'Ground', type: groundedType, position: [0, 0, 0] };
  const ground: NexusPhysicsBody = physics.addBody(groundOptions);
  const groundShape: PhysicsShape = { type: 'box', halfExtents: [10, 0.5, 10] };
  const groundColliderOptions: PhysicsColliderOptions = { name: 'Ground collider', shape: groundShape };
  const groundCollider: NexusPhysicsCollider = ground.addCollider(groundColliderOptions);
```

```ts
// docs/examples/physics.ts excerpt lines 191-198
  const joint: NexusPhysicsJoint = physics.addJoint(jointOptions);
  joint
    .setLimits(-0.5, 0.5)
    .configureMotorVelocity(1, 1)
    .configureMotorPosition(0, 10, 1)
    .setContactsEnabled(true);
  console.log(joint.id, joint.name, joint.type, joint.disposed, joint.handle, joint.bodyA, joint.bodyB, ball.joints().length);
  joint.dispose();
```

Collider and body values are properties: `ball.position`, `ball.rotation`, `ball.velocity`, `collider.friction`, `collider.restitution`, `collider.density`. Joints use `physics.addJoint()`. Queries return `PhysicsRaycastHit` or `PhysicsShapeCastHit` with public handles. See [physics.ts](docs/examples/physics.ts).

### Explain an error to a user

```ts
// docs/examples/errors.ts excerpt lines 83-100
export function explainNexusError(error: unknown): string {
  if (isNexusError(error)) {
    const entry = catalog[error.code];
    return `${error.code}: ${error.message}\nPath: ${error.path ?? 'none'}\nHint: ${error.hint ?? entry.fix}\nCause: ${entry.cause}`;
  }
  return error instanceof Error ? error.message : String(error);
}

export function createExampleError(): NexusError {
  const options: NexusErrorOptions = {
    path: 'options.pixelRatio',
    hint: 'Use a value from 0.25 to 4.',
    cause: new RangeError('Pixel ratio must be positive.'),
  };
  return new NexusError('INVALID_OPTION', 'options.pixelRatio must be at least 0.25.', options);
}

export function serializeError(error: NexusError): string {
```

## Validation and error behavior

- Invalid options throw or reject with `INVALID_OPTION`, a full field `path`, a message with the path, and a `hint`. Range errors include the received value. Fix the value rather than catching and retrying unchanged.
- Rendering with no active camera throws `NO_ACTIVE_CAMERA`. Add a camera with `scene.cameras.add()` or call `scene.cameras.setActive(camera)`.
- A scene, camera, material, or texture from a different engine is rejected with `UNKNOWN_SCENE`, `UNKNOWN_CAMERA`, `UNKNOWN_MATERIAL`, or `UNKNOWN_TEXTURE`.
- Physics initialization failure rejects with `INIT_FAILED`; asset loads reject with `ASSET_LOAD_FAILED`, `ASSET_INVALID_FORMAT`, `ASSET_UNSUPPORTED`, or `ASSET_ABORTED`; texture loads reject with `TEXTURE_LOAD_FAILED`; failed material compilation rejects with `MATERIAL_COMPILE_FAILED`.
- The complete mapping of every code to cause, path, and fix is in [docs/ERRORS.md](docs/ERRORS.md). All 19 codes are covered.

## Pitfalls that break apps

- **Canvas with zero size:** `createNexus()` rejects with `INVALID_CANVAS`. Give the canvas a CSS width and height.
- **No camera:** `renderFrame()` throws `NO_ACTIVE_CAMERA`; `nx.start()` reports it through the `error` event and stops.
- **Missing animation target:** procedural tracks target a `NexusObject` or `NexusAssetInstance`. Asset clips need a player created with `{ target: instance }`.
- **Disposing shared resources too early:** disposing a texture or material used by live objects or assets causes later errors. Dispose the owner or the last user.
- **Asset animations:** `instance.playAnimation()` and an asset player both control the instance mixer. Pick one.
- **Physics shape scale:** colliders use local geometry sizes directly; match collider shapes to visual object sizes.
- **Physics target latency:** interpolation blends between fixed steps. Use `step()` or `sync()` when you need exact current transforms.
- **World size and camera:** keep the camera `far` plane beyond the sky radius (260 m by default). The default 96 m world uses 24 m sectors (4×4).
- **Weather naming:** use `weather.configure({ type: 'rain' })`, not `weather.set('rain')`.
- **Occluder arguments:** `occluder.setPosition(x, y, z)` and `occluder.setSize(x, y, z)`, not vector arrays.
- **Physics handle reads:** `body.position[1]` and `collider.friction`, not `body.position()[1]` or `collider.friction()`.
- **Custom material disposal:** use `nx.materials.disposeCustom(handle)` only for custom handles. Built-in handles are engine-owned.
- **Shutdown order:** prefer `await nx.dispose()`. If you dispose manually, dispose players and instances before assets, assets before scenes, and scenes before the engine.
- **Performance budgets:** budget violations emit the `budget` event and never throw. A memory violation trims asset caches and pool free lists. Adaptive quality and dynamic resolution only act when enabled in `nx.performance.configure()`.
- **LOD ownership:** each object can belong to one scene LOD group only, and LOD objects must belong to the same scene. Batch LOD `lod` entries are additional levels beyond `parts`; distances must increase.
- **Pool releases:** release each acquired item once. Releasing twice, releasing a dropped item, or releasing an item that was not acquired from the pool throws `INVALID_OPTION` with path `pool.release`. Pools are disposed with the engine.

## Pre-delivery checklist

- [ ] Imports come only from `nexus3d` and `nexus3d/physics`.
- [ ] TypeScript passes with strict settings and no suppressions.
- [ ] The canvas has a visible size and the active scene has an active camera.
- [ ] Every error branch uses `isNexusError`, `error.code`, `error.path`, and `error.hint`.
- [ ] Every created handle, world, player, instance, asset, and engine has a disposal path.
- [ ] No `weather.set`, `createJoint`, `releaseCustom`, or physics getter method calls remain.
- [ ] The app builds and renders in a browser (WebGPU or WebGL2).
- [ ] New examples were added to `docs/examples/` so they stay compiled.
- [ ] The planned features are inside the supported scope in [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Repository verification

```bash
npm run typecheck   # source, demos, tests, and docs/examples
npm test            # unit tests including docs, export, and error coverage
npm run build       # library, demo, and guide app builds
npm run test:browser # browser checks including the built guide app
npm run verify      # all of the above in order
```

Vitest and Playwright write structured reports for each run to `test-results/unit-report.json` and `test-results/browser-report.json`. `node dist/cli.js qa` writes `qa-report.json` (or the `--report` path) for every QA run. See [docs/QA.md](docs/QA.md).
