# Nexus3D AI Guide

This guide is the entry point for AI coding agents that build with Nexus3D. It explains the architecture, the runtime flow, the available AI tooling, and where to find the exact API facts. Every statement here matches the implementation in this repository and the generated metadata in [`nexus3d-api.json`](../../nexus3d-api.json).

Nexus3D is a 3D **rendering library** built on Three.js. It is not a game engine. It provides one typed engine with WebGPU preferred and WebGL2 fallback, scenes, cameras, lights, materials, textures, post-processing, glTF/GLB assets, animations, outdoor worlds, performance analysis, and an optional Rapier physics adapter. Game rules, input, audio, menus, saving, and level flow stay in game code.

## Documentation map

Read these documents in order when you start work:

| Document | Use it for |
| --- | --- |
| [AI_GUIDE.md](AI_GUIDE.md) | Architecture, runtime flow, backends, capabilities, and tooling overview. |
| [AI_RULES.md](AI_RULES.md) | Mandatory rules for generated code and repository changes. |
| [AI_WORKFLOW.md](AI_WORKFLOW.md) | Step-by-step workflow to create, validate, and optimize a game. |
| [API_EXAMPLES.md](API_EXAMPLES.md) | Tested examples for the important public APIs, tied to compiled files. |
| [PROJECT_INTEGRATION.md](PROJECT_INTEGRATION.md) | Install, package entries, project files, configuration, build, and distribution. |
| [SCENE_FORMAT.md](SCENE_FORMAT.md) | Scene document schema 1, validation, deserialization, and safe changes. |
| [DIAGNOSTICS.md](DIAGNOSTICS.md) | Error codes, structured diagnostics, CLI codes, MCP errors, and reports. |
| [PERFORMANCE_GUIDE.md](PERFORMANCE_GUIDE.md) | Monitoring, bottleneck detection, optimization controls, and benchmarks. |
| [MCP_INTEGRATION.md](MCP_INTEGRATION.md) | Connecting AI clients to the Nexus3D MCP server, tools, and resources. |
| [API reference](../API.md) | Every public export, signature, option, default, and behavior. |
| [Error catalog](../ERRORS.md) | Every `NexusErrorCode` with cause, path, and fix. |
| [Known limitations](../LIMITATIONS.md) | Supported scope and limits that must not be guessed around. |
| [Developer CLI](../CLI.md) | `doctor`, `inspect`, `validate`, `generate scene`, `build`, `benchmark`, `qa`, and `mcp`. |
| [Game integration guide](../GAME_INTEGRATION.md) | Boundaries, game shell, loop, physics, cleanup, and pitfalls. |
| [AI usage guide](../../AI_USAGE.md) | Working app, rules, task shortcuts, and delivery checklist. |
| [Compiled examples](../examples/) | Real TypeScript files that type-check and build. |

## Fast facts

- Package version: `1.0.0`. The package is ESM only and is not published to the npm registry; install it from GitHub (see [PROJECT_INTEGRATION.md](PROJECT_INTEGRATION.md)).
- Entry points: `nexus3d` for the engine, `nexus3d/physics` for the optional Rapier adapter, `nexus3d/api.json` for the machine-readable API metadata, and the `nexus3d` CLI bin (`dist/cli.js`).
- Peers: `three >=0.187.0 <0.188.0` is required; `@dimforge/rapier3d-compat >=0.12.0 <0.13.0` is optional and needed only for `nexus3d/physics`.
- The core entry never imports Rapier, and a core-only browser bundle has no Rapier code. The regular dependency `@types/three` still declares a Rapier package dependency, so npm can place Rapier code in `node_modules` even for core-only apps.
- Tooling needs Node.js 20.19 or newer. The engine runs in a browser with WebGPU or WebGL2.
- License: `UNLICENSED`; all rights reserved.

## Architecture map

These are logical responsibilities. The source keeps the existing module layout under `src/`.

| Subsystem | Public surface | What it does | Compiled example |
| --- | --- | --- | --- |
| Engine lifecycle | `createNexus(options)` | Creates the engine, selects WebGPU or WebGL2, manages resize, events, statistics, tone mapping, and disposal. | [`minimal.ts`](../examples/minimal.ts) |
| Capabilities | `nx.capabilities.snapshot()` | Reports backend states, material, texture, shader, lighting, post-processing, physics, device limits, and restrictions. | [`capabilities-diagnostics.ts`](../examples/capabilities-diagnostics.ts) |
| Scenes, cameras, lights, objects, particles | `nx.scenes`, `scene.cameras`, `scene.lights`, `scene.objects`, `scene.particles`, `scene.setEnvironment()` | Owns the scene graph, perspective cameras, five light types, box/sphere/plane objects, particles, and environment lighting. | [`scene.ts`](../examples/scene.ts) |
| Scene intelligence | `scene.serialize()`, `nx.scenes.deserialize()`, `scene.inspect()`, `scene.validate()`, `scene.apply()`, `validateSceneDocument()` | Versioned scene documents, read-only inspection, validation, atomic partial changes, and restoration. | [`scene-intelligence.ts`](../examples/scene-intelligence.ts) |
| Asset intelligence | `nx.registry`, `nx.materials.presets()`, `nx.materials.validate()`, `LIGHTING_PRESETS`, `getLightingPreset()` | Central read-only asset registry with dependency tracking, descriptive material presets, material validation, and lighting presets. | [`asset-intelligence.ts`](../examples/asset-intelligence.ts) |
| Textures and materials | `nx.textures`, `nx.materials` | Procedural and loaded textures, built-in PBR/physical/subsurface materials, custom Three.js materials, shader compilation, and compile cache. | [`materials.ts`](../examples/materials.ts) |
| High-fidelity surfaces and layered materials | `nx.textures.createSurface()`, `nx.materials.createLayered()` | Deterministic procedural PBR map sets (color, normal, roughness, metalness, AO) with overlay layers, and built-in PBR materials generated from those surfaces. | [`fidelity.ts`](../examples/fidelity.ts) |
| Procedural modeling | `nx.modeling.create()`, `nx.modeling.build()` | Custom builders with beveled primitives and detail helpers (fasteners, panels, pipes, hinges, vents, braces), 17 presets (including window, vehicle, and electronics workflows) across four quality profiles, and shared-geometry runtime model instances. | [`fidelity.ts`](../examples/fidelity.ts) |
| Characters and creatures | `nx.characters.createCharacter()`, `nx.characters.createCreature()` | Skinned humanoid and original creature rigs with clip libraries, state machines, crossfades, additive overlays, root motion, grounding, look-at, two-bone IK, and secondary motion. | [`fidelity.ts`](../examples/fidelity.ts) |
| Modular environments | `nx.environments.build()` | Eight interior presets assembled from modular walls, tiled floors, ceiling fixtures, vents, pipework, doors, props, and environment-owned lights with a lighting toggle. | [`fidelity.ts`](../examples/fidelity.ts) |
| Quality, library, generation | `nx.quality.validate()`, `nx.library`, `nx.generation` | Technical asset validation with visual review guidance, a searchable metadata catalog for built-in assets, and optional generation adapter registration and asset import. The built-in `local-library` adapter is deterministic keyword matching, not machine learning. | [`fidelity.ts`](../examples/fidelity.ts) |
| Render pipeline | `nx.pipeline` | Quality presets, ambient occlusion, screen-space reflections, global illumination, volumetric fog, bloom, depth of field, color grading, anti-aliasing, and cost measurement. | [`pipeline.ts`](../examples/pipeline.ts) |
| Assets and animations | `nx.assets`, `nx.animations` | glTF 2.0/GLB loading with optional Draco, KTX2, and Meshopt decoders, instancing, cache, cancellation, procedural clips, and blendable players. | [`assets.ts`](../examples/assets.ts), [`animations.ts`](../examples/animations.ts) |
| Outdoor worlds | `nx.worlds` | Low-poly sky, six weather presets, procedural terrain, vegetation, water, sector streaming, culling, instancing, and batch LOD. | [`world.ts`](../examples/world.ts) |
| Performance | `nx.performance`, `scene.lods`, `BatchOptions.lod` | Budgets, adaptive quality, dynamic resolution, warm-up, memory trims, pools, scene and batch LOD, monitoring, bottleneck analysis, and GPU timing. | [`performance.ts`](../examples/performance.ts) |
| Physics | `createPhysics(options)` from `nexus3d/physics` | Optional Rapier worlds, bodies, colliders, joints, queries, fixed step, interpolation, and cleanup. | [`physics.ts`](../examples/physics.ts) |
| Errors and diagnostics | `NexusError`, `isNexusError()`, `diagnoseError()`, `nx.diagnostics` | Stable error codes with paths and hints, structured diagnostic reports, warning codes, and bounded history. | [`errors.ts`](../examples/errors.ts), [`capabilities-diagnostics.ts`](../examples/capabilities-diagnostics.ts) |
| Developer CLI and MCP | `nexus3d` bin, `dist/cli.js` | Internal tooling: project checks, API and scene inspection, validation, templates, builds, benchmarks, QA, and the stdio MCP server. These add no public exports. | [`mcp-client.ts`](../examples/mcp-client.ts) |

## Runtime flow

1. Give the canvas a visible CSS size and call `await createNexus({ canvas, backend: 'auto' })`. The promise resolves after a backend is ready.
2. Create a scene with `nx.scenes.create()`. The first scene is active. Add a camera with `scene.cameras.add()`; the first camera becomes active.
3. Add lights, environment lighting, textures, materials, objects, or asset instances. Presets from `nx.materials.presets()` and `getLightingPreset()` provide validated starting values. High-fidelity assets come from `nx.textures.createSurface()`, `nx.materials.createLayered()`, `nx.modeling.create()` / `.build()`, `nx.characters.createCharacter()` / `.createCreature()`, and `nx.environments.build()`; these become runtime scene attachments and are not saved in scene documents. Validate scenes with `nx.quality.validate()` and release handles with their `dispose()` methods or `nx.dispose()`.
4. Run `nx.start()` for the browser animation frame loop, or call `nx.renderFrame(dt)` manually. `dt` must be a finite number of `0` or more. Stop the loop before you call `renderFrame()` yourself.
5. `renderFrame(dt)` advances worlds, LOD groups, procedural animations, asset animations, character and creature rigs, rendering, and performance sampling, then emits `frame`. Particles are driven by shader time.
6. Call `await nx.performance.warmUp()` after creating the scene, materials, and pipeline to compile shaders before the first visible frame.
7. Release resources in a safe order: stop the loop, remove DOM listeners, dispose physics, dispose asset instances and assets, animations, worlds, custom materials, and textures, dispose scenes you no longer need, then `await nx.dispose()`. See [GAME_INTEGRATION.md](../GAME_INTEGRATION.md) for the full order.

For an end-to-end example that discovers capabilities, converts an error to a diagnostic, builds a scene, validates a document, applies a change, checks the registry, warms up, and analyzes performance with public APIs, see [`ai-workflow.ts`](../examples/ai-workflow.ts). The browser test [`tests/browser/ai-workflow.spec.ts`](../../tests/browser/ai-workflow.spec.ts) runs it end to end on WebGPU when available and on WebGL2 through [`demo/ai-workflow-fixture.html`](../../demo/ai-workflow-fixture.html).

## Backends and capabilities

One engine instance uses one active backend. `backend: 'auto'` tries WebGPU and falls back to WebGL2 when WebGPU is unavailable. `backend: 'webgpu'` or `'webgl2'` requests a specific backend. A fallback is reported through `nx.fallbackReason`, the `backendfallback` event, and the `BACKEND_FALLBACK` diagnostic.

`nx.capabilities.snapshot()` is read-only, returns a fresh object, and stays readable after disposal. Each feature capability has `{ status, detail }` with status `supported`, `conditional`, or `unsupported`. `conditional` means the feature works only when the conditions in `detail` hold. The snapshot includes:

- backend availability and the fallback reason;
- material models, presets, feature groups, custom material support, and compile support;
- procedural texture types, wrap modes, size limit, loaded image formats, and decoder support;
- light types, environment presets, shadow support, and shadow limits;
- shader rules, custom material types, compile reports, and compile cache;
- post-processing quality presets and each effect's `status`, `enabled`, and `fallbackActive` state;
- optional physics capability, active backend device limits and WebGPU features, and active restrictions.

WebGL2 uses documented fallbacks for WebGPU-only features. Raw GLSL `ShaderMaterial` and `RawShaderMaterial` are not supported by the node renderer: `nx.materials.compile()` reports `status: 'unsupported'` with a limit naming the TSL `NodeMaterial` alternative, and records `MATERIAL_UNSUPPORTED` (`NEXUS3D-W002`). See [SHADERS.md](../SHADERS.md) and [API.md](../API.md#capabilities-and-diagnostics).

## AI integration surfaces

- **Machine-readable API metadata:** [`nexus3d-api.json`](../../nexus3d-api.json) is generated from the TypeScript source (`npm run api:metadata`) and checked by tests. It describes exports, kinds, signatures, parameters, return types, members, dependencies, backends, compatibility, and deprecation flags. Use the `nexus3d/api.json` export in installed packages.
- **Developer CLI:** `nexus3d doctor`, `inspect`, `inspect api`, `inspect scene`, `validate`, `generate scene`, `build`, `benchmark`, `qa`, and `mcp`. Every command supports `--json` and `--project <dir>`, uses exit codes `0`, `1`, and `2`, and never prompts. See [CLI.md](../CLI.md).
- **MCP server:** `nexus3d mcp` serves 9 tools and 13 resources over newline-delimited JSON-RPC 2.0 on stdio. It uses existing CLI and engine code, has no second renderer, and writes only validated `.json` scene documents inside the project root when `write: true`. See [MCP_INTEGRATION.md](MCP_INTEGRATION.md) and [MCP.md](../MCP.md).
- **QA toolchain:** `nexus3d qa` runs 27 rendering, backend, shader, and visual regression tests in a browser and writes a structured report on every run. See [QA.md](../QA.md).
- **Build and test reports:** `npm test` and `npm run test:browser` write `test-results/unit-report.json` and `test-results/browser-report.json`.

## Answering questions with accurate facts

1. Check [API.md](../API.md), [`nexus3d-api.json`](../../nexus3d-api.json), or call MCP `nexus3d_get_api` before naming an export, option, or default.
2. Check [LIMITATIONS.md](../LIMITATIONS.md) before promising a capability that is not implemented.
3. Validate scene documents with `validateSceneDocument()` or `nexus3d validate scene` before loading or writing them.
4. Report runtime facts (active backend, device limits, compile results, live registry entries, GPU timing) only from a browser engine, not from static catalogs.
5. Do not invent APIs, options, geometry types, light types, material models, or shader features. The supported list is short and documented.

## Verification commands

Run these in this repository after engine, tooling, documentation, or package changes:

```bash
npm run typecheck
npm test
npm run build:lib
npm run api:metadata:check
npm run verify
```

`npm run verify` runs typecheck, unit tests, the library, demo, and guide builds, the clean-project install gate, and the browser test suite, including the built guide app and the `ai-workflow.ts` runtime test. Documentation tests check JSDoc coverage, the API export index, error catalog coverage, Markdown links and heading anchors, marked example blocks, the AI documentation set, and package metadata.
