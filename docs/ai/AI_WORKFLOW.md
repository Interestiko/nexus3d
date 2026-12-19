# Nexus3D AI Workflow

This workflow shows how an AI agent builds and delivers a game with Nexus3D. It uses the actual CLI commands, MCP tools, public APIs, and compiled examples. Read [AI_RULES.md](AI_RULES.md) first; the rules apply in every step.

## Step 1: Discover facts before writing code

Choose one or both paths:

- **Connected MCP client:** start with `initialize`, then call `nexus3d_get_capabilities` and `nexus3d_get_api`. Read the resources `nexus3d://docs/api`, `nexus3d://docs/guide`, `nexus3d://docs/scene-schema`, and `nexus3d://docs/errors` as needed. See [MCP_INTEGRATION.md](MCP_INTEGRATION.md).
- **Command line:** run `nexus3d inspect api --search <term> --json` or `nexus3d inspect api --entry nexus3d/physics --json` in an installed project. Inside this repository, run `npm run build:lib` first and use `node dist/cli.js ...`. Read [API.md](../API.md) and [`nexus3d-api.json`](../../nexus3d-api.json) directly when a client is not available.

Static catalogs describe the installed engine and its constants. Runtime facts such as the active backend, device limits, compiled shaders, effect fallbacks, and live registry entries come only from a browser engine via `nx.capabilities.snapshot()`, `nx.materials.compile()`, and `nx.registry.snapshot()`.

## Step 2: Set up the project

Use an ESM project with TypeScript and a bundler such as Vite. Node.js 20.19 or newer is needed for tooling. Install the engine from GitHub with the required `three` peer:

```bash
npm install "git+https://github.com/Interestiko/nexus3d.git" three@^0.187.0
# Only when the game imports nexus3d/physics:
npm install @dimforge/rapier3d-compat@^0.12.0
```

The package is not on the npm registry yet. The existing tag `v1.0.0` is the original 1.0.0 release and predates Phases A–H, so do not pin it for the current code; until a new release tag exists, install the default branch or pin a commit on `main`. The GitHub install runs the package `prepare` script and builds `dist/`. After registry publication, `npm install nexus3d three` works the same way. Exact peer ranges, package entries, TypeScript settings, and project files are in [PROJECT_INTEGRATION.md](PROJECT_INTEGRATION.md).

Add an optional `nexus3d.config.json` (schema `1.0`) in the project root so the CLI can check the right files:

```json
{
  "schemaVersion": "1.0",
  "entry": "src/main.ts",
  "source": ["src"],
  "scenes": ["scenes/main.json"],
  "assets": ["public/assets"],
  "build": { "command": "npm run build" }
}
```

All paths are relative to the project root and must stay inside it. Unknown fields, duplicate paths, and escaping paths are errors. The full schema is in [CLI.md](../CLI.md#project-configuration).

## Step 3: Choose the architecture and copy a compiled starting point

- **Complete app:** [`docs/examples/guide-app/main.ts`](../examples/guide-app/main.ts) builds only from the public API and is compiled and rendered in the guide app test.
- **Game shell:** [`docs/examples/game-shell.ts`](../examples/game-shell.ts) adds a typed lifecycle, live and manual frames, keyboard input, an optional animated glTF prop, optional physics, and an error formatter. [GAME_INTEGRATION.md](../GAME_INTEGRATION.md) explains how to copy it into a game project.
- **Subsystem snippets:** [API_EXAMPLES.md](API_EXAMPLES.md) maps each API area to a compiled example file.

Keep the engine in one module. Put game rules in plain functions, render HUD and menus as DOM outside the canvas, and write game state into Nexus3D handles each frame. Do not scatter `createNexus()` calls.

Minimum boot order:

1. Create a canvas with a visible CSS size.
2. `const nx = await createNexus({ canvas, backend: 'auto' })`.
3. `const scene = nx.scenes.create(...)`; the first scene is active.
4. `scene.cameras.add(...)`; the first camera becomes active.
5. Add lights, environment, textures, materials, objects, and assets.
6. Call `nx.start()`, or call `nx.renderFrame(dt)` manually after `nx.stop()`.
7. Dispose resources in the documented order and call `await nx.dispose()`.

The `createNexus` options, defaults, and errors are in [API.md](../API.md#core-engine) and [ERRORS.md](../ERRORS.md).

## Step 4: Build the scene

Pick the right API for each task:

| Need | API | Compiled example |
| --- | --- | --- |
| Scene, camera, lights, objects, particles, environment | `nx.scenes.create()`, `scene.cameras.add()`, `scene.lights.add()`, `scene.objects.add()`, `scene.particles.add()`, `scene.setEnvironment()` | [`scene.ts`](../examples/scene.ts) |
| Materials and textures | `nx.textures.create()` / `.load()`, `nx.materials.create()`, `nx.materials.presets()`, `nx.materials.validate()` | [`materials.ts`](../examples/materials.ts), [`asset-intelligence.ts`](../examples/asset-intelligence.ts) |
| Custom materials | `nx.materials.createCustom(nodeMaterial)`, `nx.materials.disposeCustom(handle)` | [`materials.ts`](../examples/materials.ts), [SHADERS.md](../SHADERS.md) |
| Post-processing | `nx.pipeline.configure()`, `nx.pipeline.measureCost()` | [`pipeline.ts`](../examples/pipeline.ts) |
| glTF/GLB assets and animation | `nx.assets.load()`, `asset.instantiate()`, `instance.playAnimation()`, `nx.animations.createClip()` / `.createPlayer()` | [`assets.ts`](../examples/assets.ts), [`animations.ts`](../examples/animations.ts) |
| Outdoor world | `nx.worlds.create(scene, options)`, `world.weather.configure()`, `world.update()` | [`world.ts`](../examples/world.ts) |
| Optional physics | `createPhysics()` from `nexus3d/physics`, `physics.addBody()`, `addCollider()`, `addJoint()` | [`physics.ts`](../examples/physics.ts) |
| Errors and diagnostics | `isNexusError()`, `diagnoseError()`, `nx.diagnostics` | [`errors.ts`](../examples/errors.ts), [`capabilities-diagnostics.ts`](../examples/capabilities-diagnostics.ts) |
| Performance, LOD, pools | `nx.performance`, `scene.lods.add()`, `BatchOptions.lod` | [`performance.ts`](../examples/performance.ts) |
| Scene documents and changes | `scene.serialize()`, `validateSceneDocument()`, `scene.inspect()`, `scene.apply()`, `nx.scenes.deserialize()` | [`scene-intelligence.ts`](../examples/scene-intelligence.ts) |

Use descriptive material presets (`rusty-metal`, `wet-concrete`, `weathered-wood`, `polished-glass`, `rough-stone`, `painted-plastic`, `brushed-steel`) and lighting presets (`studio`, `daylight`, `sunset`, `night`) instead of inventing option combinations. Validate material options with `nx.materials.validate()` before creation when the options come from user or generated data.

## Step 5: Author, validate, and change scene documents

For JSON scene work, use the engine validator at every step:

1. Generate a starting document with `nexus3d generate scene scenes/main.json --template lit --name "Main Scene"` or MCP `nexus3d_generate_scene_template`.
2. Validate it with `nexus3d validate scene scenes/main.json --json` or MCP `nexus3d_validate_scene`. A valid document may still have warnings, such as `custom-material-external` or `world-not-serialized`.
3. Inspect it with `nexus3d inspect scene scenes/main.json --json` or MCP `nexus3d_inspect_scene`.
4. For edits through MCP, call `nexus3d_apply_scene_changes` first **without** `write`. Review `report`, `validation`, and `document`.
5. Call it again with `write: true` only when the preview is correct. Writes are atomic, limited to `.json` files inside the project root, and rejected for protected paths or non-scene existing files.

At runtime, `scene.serialize()` creates the same schema with document-local ids. `scene.apply(changes)` changes the live scene atomically with runtime ids. `nx.scenes.deserialize(document, options)` restores a scene; pass custom material handles in `options.materials` and set `rendering: false` to keep engine rendering settings. The full schema and rules are in [SCENE_FORMAT.md](SCENE_FORMAT.md).

## Step 6: Check the project and fix findings

Run the CLI from the project root (or `node dist/cli.js` in this repository):

```bash
npx nexus3d doctor --json
npx nexus3d validate --json
npx nexus3d inspect --json
npx nexus3d build
```

- `doctor` checks Node.js, `package.json`, the engine install, build files, API metadata, configuration, peers, source imports, and the build command.
- `validate` checks configuration, imports, peers, configured scenes, and configured assets.
- `inspect` shows package, engine, peers, source import usage, and configured resources; `inspect api` and `inspect scene` show API and scene details.
- `build` runs the configured `build.command` or `npm run build`.

Read the JSON envelope fields `ok`, `exitCode`, `summary`, `diagnostics`, and `data`. Exit code `0` means success (warnings allowed), `1` means a command or validation failure, and `2` means invalid usage. The static import scanner checks only `nexus3d` specifiers and does not typecheck or execute project code; also run the project's own `tsc --noEmit` and build. Diagnostic codes and recovery steps are in [DIAGNOSTICS.md](DIAGNOSTICS.md) and [CLI.md](../CLI.md#automated-diagnostics).

## Step 7: Measure and optimize explicitly

1. Call `nx.performance.monitor({ scene })` after frames render. Each metric has a `kind` (`measured`, `estimated`, or `unavailable`) and a `source`. Do not report estimates as measurements.
2. Call `nx.performance.analyze({ scene, thresholds })` to get bottleneck findings and suggestions. Every suggestion has `automatic: false`; analysis never changes quality, effects, scene content, or resources.
3. Apply chosen changes explicitly with `nx.performance.configure()` (budgets, adaptive quality, dynamic resolution), `nx.pipeline.configure()`, material and texture reuse, `scene.lods.add()`, world batching, and `nx.performance.pools`.
4. Call `await nx.performance.warmUp()` after level setup and `nx.performance.trimMemory()` at safe points.
5. Run `npx nexus3d benchmark --json` for fixed browser scenarios on target hardware. Compare runs on the same browser, GPU, and backend. Without Playwright and a launchable browser, the command returns `CLI_BENCHMARK_UNAVAILABLE`.

Details, thresholds, and named-hardware results are in [PERFORMANCE_GUIDE.md](PERFORMANCE_GUIDE.md) and [PERFORMANCE.md](../PERFORMANCE.md).

## Step 8: Test before delivery

- Typecheck the project (`npx tsc --noEmit`) and build it (`npm run build`).
- Open the built app in a browser with WebGPU, then force WebGL2 (`backend: 'webgl2'` or the app's query option). Check that the first frame is not blank, the HUD updates, the error list is empty, and the console has no errors.
- Test pause/resume, manual stepping, resize, and cleanup. For physics games, check that bodies fall, rest, and are removed.
- Run the engine QA suite after engine changes: `node dist/cli.js qa --list`, `node dist/cli.js qa --json`. Read `summary.failed`, `backend.selected`, `warnings`, `errorCodes`, and `diagnostics` from `qa-report.json`. See [QA.md](../QA.md).
- In this repository, run the checks from [AGENTS.md](../../AGENTS.md): `npm run typecheck`, `npm test`, `npm run build:lib`, `npm run api:metadata:check`, and `npm run verify` for engine, renderer, package, or build changes.

## Step 9: Connect MCP for scene and diagnostics tasks (optional)

A typical MCP session:

1. `initialize`, then send `notifications/initialized`.
2. Call `nexus3d_get_capabilities` and `nexus3d_get_api` to confirm names and options.
3. Read `nexus3d://docs/scene-schema` for the schema and change set.
4. Validate candidates with `nexus3d_validate_scene`; inspect them with `nexus3d_inspect_scene`.
5. Preview changes with `nexus3d_apply_scene_changes` without `write`; write only after the preview passes.
6. Use `nexus3d_get_diagnostics` for error codes and project state. Use `nexus3d_get_performance` for browser benchmarks only when the toolchain exists.
7. Use `nexus3d_get_asset_registry` for static catalogs and configured asset validation.

The server never runs project code and cannot edit source, configuration, or assets. See [MCP_INTEGRATION.md](MCP_INTEGRATION.md) for the complete protocol, safety rules, and limits.

## Step 10: Final delivery checklist

- [ ] The app uses only `nexus3d` and `nexus3d/physics` public imports.
- [ ] Every create call has a dispose path, and shutdown follows the documented order.
- [ ] Every error branch uses `isNexusError` and shows `code`, `message`, `path`, and `hint`.
- [ ] Scene documents pass `validateSceneDocument()`; edits use preview before write.
- [ ] Runtime facts come from the browser engine, not static catalogs.
- [ ] The app renders on WebGPU and WebGL2, or the report names the limit.
- [ ] Performance findings are measured, and suggestions were applied explicitly (or rejected with reason).
- [ ] The project typecheck, build, and browser checks pass.
- [ ] Known limits from [LIMITATIONS.md](../LIMITATIONS.md) are included in the final report.
