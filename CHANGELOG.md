# Changelog

## Unreleased

### Fixed

- Final production audit (2026-12-19):
  - Disposed `NexusObject` setters (`setPosition`, `setRotation`, `setScale`, `setVisible`) and the five public disposed `NexusCamera` setters (`setPosition`, `lookAt`, `setFov`, `setNear`, `setFar`) now reject with `DISPOSED` and leave state unchanged. The internal `CameraHandle.setAspect()` used by camera aspect updates is guarded and tested too. Added tests in `tests/unit/scene.test.ts`.
  - Fixed async disposal races. `Pipeline.measureCost()` rejects with `DISPOSED` after engine disposal during measurement, does not recreate the chain or render extra frames, and restores pause and resume state (`tests/unit/pipeline.test.ts`). `PerformanceManager.warmUp()` re-resolves the warm-up target after material compilation and rejects with `SCENE_DISPOSED` if the scene was disposed, with no warm-up render (`tests/unit/performance.test.ts`). `MaterialLibrary.compile()` rejects with `DISPOSED` when the engine, library, or handle is disposed during compilation and adds no cache entry (`tests/unit/materials.test.ts`). `TextureManager.load()` rejects with `DISPOSED` when the engine is disposed during loading, disposes a late-arriving texture, and records no failed texture entry (`tests/unit/textures.test.ts`).
  - Corrected error documentation and diagnostic metadata: `ASSET_ABORTED` is for `AbortSignal` cancellation only; engine disposal during an asset load rejects with `DISPOSED` and records no missing asset. `TEXTURE_LOAD_FAILED` no longer says cancellation or disposal produces it. Updated `src/core/diagnostics.ts`, `docs/ERRORS.md`, `docs/ai/DIAGNOSTICS.md`, `docs/API.md`, and `docs/examples/errors.ts`.
  - Updated the stale export and test counts and package export list in `README.md`, `docs/RELEASE.md`, `docs/SHOWCASE.md`, and `docs/API.md`; fixed a spelling error in `docs/LIMITATIONS.md`. No public exports, version, or tags changed.
  - Final verification: full `npm run verify` passed on 2026-12-19 after all fixes (exit 0): typecheck; 381 unit tests in 34 files; library, demo, and guide builds; install gate with core and physics projects (core auto WebGPU 111 frames, core WebGL2 146 frames, physics auto WebGPU 115 frames with ball 3.00 -> 0.70, physics WebGL2 130 frames with ball 3.00 -> 0.70, all disposed); and 120 browser tests in 4.8 minutes. `npm run api:metadata:check` passed with 322 entries (302 core + 20 physics). Benchmark rerun: batching 250 draw calls / 2.57 ms CPU to 47 / 0.38 ms, scene LOD 963 to 15 triangles, batch LOD 96 to 12 triangles, dynamic resolution 15.67 to 5.0 ms, warm-up 50.2 / 50.6 ms to 0.9 / 0.9 ms, soak identical at 30,592,674 bytes. Independent project verification passed: a clean temp project installed `nexus3d-1.0.0.tgz` plus registry dependencies (29 packages), then passed strict TypeScript, Vite build, Node ESM/API metadata imports (322 exports), four Chrome renders on WebGPU auto and WebGL2 (core and physics, all disposed), installed CLI generate/validate/inspect/doctor, and MCP stdio initialize/validate/resource read with 9 tools and 13 resources.

### Added

- AI-native evolution, Phase H (documentation and distribution):
  - Complete AI documentation set under `docs/ai/`: `AI_GUIDE.md` (architecture, runtime flow, backends, capabilities, and tooling map), `AI_RULES.md` (mandatory rules for generated code and repository changes), `AI_WORKFLOW.md` (discovery to delivery workflow), `API_EXAMPLES.md` (tested examples tied to compiled files), `PROJECT_INTEGRATION.md` (install, package entries, project files, CLI configuration, and distribution), `SCENE_FORMAT.md` (schema 1 document, validation, deserialization, and changes), `DIAGNOSTICS.md` (engine error codes, warning codes, scene/material/registry reports, every `CLI_*` code, MCP errors, and reports), `PERFORMANCE_GUIDE.md` (monitoring, detectors, thresholds, explicit controls, and benchmarks), and `MCP_INTEGRATION.md` (client setup, protocol, tools, resources, safety, and limits). All guides follow the implementation and link to the canonical references.
  - Root `AGENTS.md` now maps the documentation, lists the mandatory development rules, describes the CLI and MCP tools, lists the checks before committing, and keeps the GitHub sync workflow. It is packed into the npm package.
  - Updated references and examples: `docs/API.md` links the AI guides, documents the internal developer tooling (CLI, MCP, QA, shaders, AI docs), and points to the scene format guide. New compiled example `docs/examples/ai-workflow.ts` runs capabilities, diagnostics, presets, scene documents, changes, registry validation, warm-up, monitoring, and analysis with public APIs; it creates the scene before `renderFrame(0)` so the diagnostic step catches `NO_ACTIVE_CAMERA`. Browser test `tests/browser/ai-workflow.spec.ts` executes the example end to end through `demo/ai-workflow-fixture.html` on WebGPU when available and on WebGL2 with WebGPU unavailable, checking the diagnostic code, validation, applied cube transform and background, inspection, registry, warm-up, monitor, analysis, and disposal. README, `AI_USAGE.md`, `docs/GAME_INTEGRATION.md`, `docs/LIMITATIONS.md`, `docs/CLI.md`, and `docs/RELEASE.md` are updated.
  - NPM package updates: `package.json` declares `repository`, `homepage`, and `bugs` for `https://github.com/Interestiko/nexus3d`, adds `ai-agents` and `mcp` keywords, and packs `AGENTS.md` together with `docs/` (including `docs/ai/`). Install instructions use the real GitHub repository URL and state that the existing `v1.0.0` tag predates Phases A–H, so current installs use the default branch or a pinned commit on `main` until a new release tag exists. The package remains `UNLICENSED` and is still not published to the npm registry.
  - GitHub repository updates: documentation points to the real repository URL, and finished work is committed and pushed to `main` as before. No new public exports, no version bump, and no tag are included; `nexus3d-api.json` is unchanged.
  - Tests and gate updates: `tests/unit/docs.test.ts` checks the complete `docs/ai/` set, recursive local Markdown links and heading anchors across README, AI_USAGE, AGENTS.md, CHANGELOG.md, and all `docs/**` files, marked example blocks in `API_EXAMPLES.md`, coverage of every engine error code, every `CLI_*` code, and every MCP tool and change-set error code in `DIAGNOSTICS.md`, scene schema terms in `SCENE_FORMAT.md`, the stale-tag install guidance, and the absence of placeholder GitHub URLs. `tests/unit/package.test.ts` checks the new package metadata, `AGENTS.md`, the AI docs, and the new example. Browser test `tests/browser/ai-workflow.spec.ts` runs the new example end to end with `demo/ai-workflow-fixture.html`. `scripts/verify-install.mjs` requires `AGENTS.md`, the nine `docs/ai/` files, and `docs/examples/ai-workflow.ts` in the installed package and checks the packed repository, homepage, and bugs metadata.
- AI-native evolution, Phase G (AI integration):
  - New CLI command `nexus3d mcp [--list] [--json] [--project <dir>]` runs a Model Context Protocol server over stdio built on Node.js streams and `readline`, with no new dependency and no public exports; `nexus3d-api.json` is unchanged. Serve mode reads newline-delimited JSON-RPC 2.0 from stdin, writes one response per line to stdout, keeps stdout free of logs, ignores notifications, and exits `0` when stdin closes; `--list` uses the normal CLI outcome and envelope. Supported MCP protocol versions: `2025-06-18` (latest), `2025-03-26`, and `2024-11-05`, with version negotiation. Methods: `initialize`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/templates/list`, and `resources/read`; JSON-RPC errors cover parse errors, invalid requests, unknown methods, invalid params or unknown tools, missing resources (`-32002`), and internal errors. Tool results return a JSON text block, matching `structuredContent`, and `isError: true` when the payload has `ok: false` or the tool failed.
  - Tools built on existing Nexus3D and CLI code paths (no second renderer): `nexus3d_get_api`, `nexus3d_get_capabilities`, `nexus3d_inspect_scene`, `nexus3d_validate_scene`, `nexus3d_get_diagnostics` (engine catalog, project doctor plus validation, or scene issues), `nexus3d_get_performance` (browser benchmark or scenario catalog), `nexus3d_get_asset_registry`, `nexus3d_generate_scene_template`, and `nexus3d_apply_scene_changes`.
  - Safe scene modification: `nexus3d_apply_scene_changes` accepts a closed change set for scene `name`, `background`, `environment`, `rendering`, `cameras`, `lights`, and `objects` (`add`, `update`, `replaceMaterial`, `duplicate`, `remove`), with strict unknown-key, id-uniqueness, material-reference, and LOD-reference checks. The source scene must pass the engine scene validator, the change set is applied to a clone, and the result is validated again before it is returned or written. Preview is the default; `write: true` writes atomically inside the project root only, and inline documents need `output`. Path escapes, absolute paths, `..` paths, and symbolic links or directory junctions that resolve outside the project root are rejected. Write destinations must be `.json` scene files; protected package, lock, configuration, TypeScript, `node_modules`, and `.git` paths are rejected with `protected-path`, and existing destinations are overwritten only when they are the source scene or a valid scene document. The template tool refuses to overwrite an existing file without `force`, and with `force` it overwrites only an existing valid scene document.
  - Resources (13): `nexus3d://docs/api`, `nexus3d://docs/guide`, `nexus3d://catalog/materials`, `nexus3d://docs/shaders`, `nexus3d://docs/scene-schema`, `nexus3d://docs/errors`, `nexus3d://docs/mcp`, `nexus3d://docs/cli`, `nexus3d://docs/qa`, `nexus3d://docs/limitations`, `nexus3d://docs/performance`, `nexus3d://docs/recipes`, and `nexus3d://docs/game-integration`. Documentation resources are read from the resolved engine install; the material catalog and scene schema resources are generated from engine constants, the scene validator's schema facts, scene templates, and API metadata.
  - New documentation [docs/MCP.md](docs/MCP.md) and [docs/SHADERS.md](docs/SHADERS.md), compiled client example `docs/examples/mcp-client.ts`, and updates in [docs/CLI.md](docs/CLI.md), [docs/LIMITATIONS.md](docs/LIMITATIONS.md#developer-tooling), [README.md](README.md), [AI_USAGE.md](AI_USAGE.md#mcp-tools), and this changelog.
  - New unit tests `tests/unit/mcp-scene.test.ts` and `tests/unit/cli-mcp.test.ts` (protocol, every tool and resource, change set rules, path containment, write safety), browser test `tests/browser/phase-g.spec.ts` (real spawned stdio server, scene write roundtrip, real browser benchmark), updated package metadata tests, and clean-project install-gate checks for `mcp --list --json` and a real stdio handshake with scene validation, performance catalog and unavailable paths, and a validated scene write. No version bump is included.
- AI-native evolution, Phase F (quality assurance):
  - `nexus3d qa` runs automated rendering tests (12), backend tests (5), shader tests (4), and visual regression tests (6) in headless Chrome or Playwright Chromium and writes a structured report on every run. Options: `--suite`, `--backend`, `--references`, `--update-references`, `--report`, and `--list`. The browser harness is built from internal `src/cli/qa-harness.ts` to `dist/qa-harness.js` by `vite.qa.config.ts`; shared local-server and browser helpers are in `src/cli/browser-host.ts`, and `benchmark` now uses the same host. The CLI adds no public exports; `nexus3d-api.json` is unchanged.
  - Backend tests run on the selected backend and cover initialization, capability and device-limit detection, unsupported features (including the GLSL `ShaderMaterial` limit with `MATERIAL_UNSUPPORTED`), WebGPU-to-WebGL2 fallback, and context or device loss recovery by engine recreation. Shader tests cover every material preset, a custom TSL `NodeMaterial`, the unsupported GLSL limit, and the compile cache.
  - Visual regression compares 480 x 360 frames against per-backend PNG reference images and manifests in `qa/references/webgl2` and `qa/references/webgpu` for lighting, shadows, materials, colors, geometry, and pipeline effects. Defaults: `pixelDifference: 12`, `maxChangedRatio: 0.03`, `maxMeanDifference: 3`. Missing references skip only that test with warning `CLI_QA_REFERENCE_MISSING`. `--update-references` writes new PNGs and manifests for the selected backend; reference write failures mark the affected tests failed and report `CLI_IO_ERROR`. `qa/references` is included in the package `files`.
  - Automated reports: every run, including failed and unavailable-toolchain runs, writes the report to `--report` (default `qa-report.json`) and returns the same object as CLI `--json` `data`. The report contains test results, warnings, backend selection and capabilities, browser and environment information, references and thresholds, summary counts, sorted unique engine error codes, and CLI diagnostics. New diagnostics: `CLI_QA_UNAVAILABLE`, `CLI_QA_FAILED`, `CLI_QA_REFERENCE_MISSING`, and `CLI_QA_SKIPPED`; report and reference write failures use `CLI_IO_ERROR`.
  - Structured test reports: a Vitest custom reporter writes `test-results/unit-report.json` on every `npm test` run, and a Playwright custom reporter writes `test-results/browser-report.json` on every `npm run test:browser` run. `qa-report.json` and `test-results/` are ignored by Git.
  - New documentation [docs/QA.md](docs/QA.md), `qa` command and diagnostic entries in [docs/CLI.md](docs/CLI.md), and updates in [docs/LIMITATIONS.md](docs/LIMITATIONS.md#developer-tooling), [README.md](README.md), [AI_USAGE.md](AI_USAGE.md), and this changelog. New tests: `tests/unit/qa-compare.test.ts`, `tests/unit/qa-report.test.ts`, `tests/unit/cli-qa.test.ts`, and `tests/browser/phase-f.spec.ts`; updated package metadata tests; install-gate checks for the QA harness, documentation, reference manifests and PNGs, `qa --list --json`, and the missing-Playwright `CLI_QA_UNAVAILABLE` report path. No version bump is included.
- AI-native evolution, Phase E (performance intelligence):
  - `nx.performance.monitor(options?)` returns a `PerformanceMonitorSnapshot` with `PerformanceMetric` values labeled `measured`, `estimated`, or `unavailable`, each with a `source`. It covers frame timing (FPS, average, min, max, p95, EMA, CPU wall time of `Nexus.renderFrame()`, and optional GPU time), scene counts, renderer counters, pipeline effects, and memory estimates. Renderer draw calls and triangles are taken from the last rendered frame so asynchronous calls do not lose them.
  - `NexusOptions.gpuTiming` (default `false`) enables timestamp tracking. `nx.performance.sampleGpuTiming()` resolves WebGPU timestamp queries or WebGL2 `EXT_disjoint_timer_query_webgl2` and returns a `PerformanceGpuTimingSnapshot` with `requested`, `available`, `lastMs`, `samples`, `source`, and `reason`. Unsupported devices report `available: false` with a reason and do not throw.
  - `nx.performance.analyze(options?)` returns a `PerformanceAnalysisReport` with metrics, resolved thresholds, bottlenecks, unique suggestions, and summary counts. Ten `PerformanceBottleneckCode` detectors cover high frame time, excessive draw calls, excessive triangles, unbatched repeated objects, disabled LOD groups, excessive shadow rendering, expensive shader configurations, large textures, excessive resource allocation, and unnecessary material changes. `PerformanceThresholds` overrides configure limits; `0` disables a check where applicable.
  - Actionable `PerformanceSuggestion` entries name existing APIs and always set `automatic: false`. Analysis is read-only and deterministic: it never changes quality, effects, render scale, scene content, or resources.
  - `nexus3d benchmark` runs browser performance scenarios (`baseline`, `draw-calls`, `shadows`, `shader-effects`) through the public engine API and reports metrics, bottlenecks, and suggestions in human and `--json` output. Options: `--scenario`, `--frames`, `--warmup`, `--backend`, `--gpu-timing`, and `--list`. New diagnostics `CLI_BENCHMARK_UNAVAILABLE` and `CLI_BENCHMARK_FAILED` cover missing toolchain or browser failures. The command uses a new internal browser harness built to `dist/benchmark-harness.js` from `vite.benchmark.config.ts`.
  - No automatic optimizations are applied, and no version bump is included. Public types are exported from `nexus3d` and added to `nexus3d-api.json`.
  - Documentation updates in [docs/API.md](docs/API.md), [docs/PERFORMANCE.md](docs/PERFORMANCE.md), [docs/CLI.md](docs/CLI.md), [docs/LIMITATIONS.md](docs/LIMITATIONS.md), [README.md](README.md), [AI_USAGE.md](AI_USAGE.md), and the compiled example `docs/examples/performance.ts`; new unit tests `tests/unit/performance-intelligence.test.ts` and `tests/unit/cli-benchmark.test.ts`; browser coverage `tests/browser/phase-e.spec.ts`; install-gate checks for `benchmark --list` and the missing-runner diagnostic.
- AI-native evolution, Phase D (developer tooling):
  - New internal developer CLI built from `src/cli/` to `dist/cli.js` and exposed as the `nexus3d` package `bin` entry, with `node dist/cli.js` or `npm run --silent cli -- <args>` for local use. It adds no public exports to `nexus3d` or `nexus3d/physics`; `nexus3d-api.json` is unchanged.
  - Commands: `nexus3d doctor`; `nexus3d inspect [project]`, `nexus3d inspect api`, and `nexus3d inspect scene <file|->`; `nexus3d validate [project]` and `nexus3d validate scene <file|->`; `nexus3d generate scene <file|->`; `nexus3d build`; `nexus3d version`; and `nexus3d help [command...]`. Global options are `--json`, `--project <dir>`, `-h`/`--help`, and `-v`/`--version`. Commands are non-interactive; only scene commands read stdin with `-`.
  - Predictable exit codes: `0` for success, `1` for validation or command failures, and `2` for usage errors. Human and `--json` modes use one JSON envelope (`schemaVersion`, `tool`, `toolVersion`, `command`, `ok`, `exitCode`, `projectRoot`, `summary`, `diagnostics`, `data`) with stable diagnostic fields (`code`, `severity`, `category`, `message`, optional `path`, `hint`, `file`, `line`, `column`). CLI diagnostics have a documented `CLI_*` catalog; scene validation diagnostics keep the engine scene issue codes.
  - Project configuration `nexus3d.config.json` schema `1.0` with optional `entry`, `source`, `scenes`, `assets`, and `build.command`; strict unknown-field, duplicate-path, and relative-path containment checks.
  - Project analysis: engine resolution (workspace `nexus3d` package or `node_modules/nexus3d`), engine build-file checks, API metadata shape and version checks, peer checks against metadata ranges with optional peers required only for runtime `nexus3d/physics` imports (type-only imports do not require them), and a static source import scanner for imports/re-exports/side-effect imports/dynamic imports/`require` with comment, string, template, and regex-literal masking and compact-syntax support, unknown subpath/export errors with suggestions, default-import errors, deprecated/experimental warnings, entry-source extension checks, and module/symbol usage counts.
  - API inspection reads `nexus3d-api.json` plus static capability catalogs (material presets and types, custom material types, lighting presets, environment presets, procedural textures, wrap modes, quality presets) with `--entry`, `--kind`, `--search`, and `--detailed` filters. `inspect api` falls back to the CLI package API when a project has no installed engine.
  - Scene commands use the engine scene validator through a dynamic import: `inspect scene` prints a read-only hierarchy and dependency view, `validate scene` reports validator issues, and `generate scene` writes validated `minimal` or `lit` schema 1 templates with `--name`, `--template`, `--force`, and `--stdout` (or `-` for stdout). If the bundled validator cannot load the `three` peer, scene commands report `CLI_SCENE_VALIDATOR_UNAVAILABLE`, project validation keeps its other diagnostics, and generation writes no file.
  - Asset validation for configured files and directories: glTF 2.0 JSON and GLB container checks, required extension support checks, local buffer/image reference existence and buffer byteLength checks, image signature/extension checks, and PNG dimensions. Build command runs configured `build.command` or `npm run build`, with `--dry-run` and captured stdout/stderr.
  - Shared pure constant modules (`src/materials/constants.ts`, `src/environment/constants.ts`, `src/textures/constants.ts`) keep CLI capability summaries free of the Three.js runtime; existing validation modules re-export the same constants and runtime behavior is unchanged.
  - New documentation [docs/CLI.md](docs/CLI.md), CLI sections in [README.md](README.md), [AI_USAGE.md](AI_USAGE.md), [docs/LIMITATIONS.md](docs/LIMITATIONS.md#developer-tooling), unit tests in `tests/unit/cli.test.ts`, updated package metadata tests, and clean-project install-gate checks that run the installed CLI (`doctor`, `inspect api`, `validate`, `generate scene`, `validate scene`, `inspect scene`) and installed bin shim in both clean projects and check that the installed CLI bundle and its static chunks have no Rapier or static Three.js import.
  - `nexus3d benchmark` is deferred to Phase E and is not implemented as a placeholder.
- AI-native evolution, Phase C (asset intelligence):
  - Seven descriptive built-in material presets: `rusty-metal`, `wet-concrete`, `weathered-wood`, `polished-glass`, `rough-stone`, `painted-plastic`, and `brushed-steel`. They use only supported material fields and no textures; `nx.capabilities.snapshot().materials.presets` lists all 14 preset names.
  - Material preset catalog and validation: `nx.materials.presets()` returns fresh `MaterialPresetInfo` entries with preset id, display name, description, material model, and search tags. `nx.materials.validate(options?)` never throws for invalid options and returns a `MaterialValidationReport` with `valid` and `issues`; issue codes are `invalid-value`, `unsupported-feature`, `invalid-texture`, and `disposed-resource`, with paths and hints. Validation checks option rules and engine texture ownership and disposal without compiling shaders.
  - Reusable lighting presets: `LIGHTING_PRESETS` and `getLightingPreset(name)` provide `studio`, `daylight`, `sunset`, and `night` definitions (`LightingPresetInfo` with `environment`, supported `lights`, and tags). Presets are frozen plain definitions applied manually with `scene.setEnvironment()` and `scene.lights.add()`; unknown names throw `INVALID_OPTION` with path `lighting.preset`.
  - Central read-only asset registry at `nx.registry` (`AssetRegistryApi`): `snapshot()` returns deterministic `RegistrySnapshot` entries, `RegistryDependency` edges, and `RegistryCounts`; `get(id)`, `dependencies(id?)`, and `dependents(id)` query the graph; `validate()` returns a `ResourceValidationReport`. Catalog entries cover material presets, environment presets, lighting presets, and built-in geometry. Runtime entries cover textures, built-in and custom materials, per-material shader entries, scene-object geometry, model asset templates and instances (with template statistics and owning `sceneIds` even when only instances remain), pending model and texture loads (`loading`), failed model and texture loads (`missing`), and per-scene environments. Dependencies cover material texture slots, material presets, shaders, geometry materials, model materials, environment presets or textures, and lighting environment presets.
  - Resource validation issue codes: `missing-asset` and `disposed-resource` are errors and `duplicate-asset` is a warning (multiple live textures or separate live model templates with the same URL). Missing failed model and texture entries and dangling or disposed dependency targets are reported with deterministic paths; pending loads do not fail validation. The registry remains readable after engine disposal. Failed model entries are retained per cache key and failed texture entries per URL until a later load for the same URL or cache key starts or succeeds, or the engine is disposed.
  - New public exports: `AssetRegistryApi`, `RegistryAsset`, `RegistryAssetKind`, `RegistryAssetSource`, `RegistryAssetStatus`, `RegistryCounts`, `RegistryDependency`, `RegistryMetadata`, `RegistryMetadataValue`, `RegistrySnapshot`, `ResourceValidationIssue`, `ResourceValidationIssueCode`, `ResourceValidationReport`, `MaterialPresetInfo`, `MaterialValidationIssue`, `MaterialValidationIssueCode`, `MaterialValidationReport`, `LIGHTING_PRESETS`, `getLightingPreset`, `LightingPresetInfo`, and `LightingPresetName`. New `MaterialLibraryApi` methods: `presets()` and `validate()`. New `Nexus` property: `registry`.
  - Compiled example `docs/examples/asset-intelligence.ts`, API reference in [docs/API.md](docs/API.md#asset-intelligence), limitation notes in [docs/LIMITATIONS.md](docs/LIMITATIONS.md#asset-intelligence), unit tests in `tests/unit/asset-intelligence.test.ts`, updated capability preset expectations, and updated `nexus3d-api.json` metadata.
- AI-native evolution, Phase B (scene intelligence):
  - Scene serialization with `scene.serialize()` returning a deterministic, JSON-serializable `SceneDocument` (schema version `1`) with document-local ids, scene name, background, environment, engine tone mapping and pipeline settings, complete built-in material and texture resources, cameras and active camera, lights, geometry objects, particle systems, LOD groups, and asset instances. Custom materials serialize as external references; world attachments are omitted.
  - Scene deserialization with `nx.scenes.deserialize(document, options?)`: validates the document, recreates procedural textures, reloads image textures and asset URLs, restores built-in materials and external custom material handles (`options.materials`), cameras, lights, objects, particles, LOD groups, asset instances, environment, and background, optionally applies rendering settings (`rendering`, default `true`), selects the scene (`activate`, default `true`), and overrides the name (`name`). Failures clean up created resources and reject with `INVALID_OPTION`, `DISPOSED`, or ownership errors.
  - Scene inspection with `scene.inspect()`: read-only `SceneInspection` with cameras, active camera, lights, objects with resolved material and LOD details, particles, LOD groups, instances, resources, dependency edges, world attachment count, issues, and summary counts. Inspection and validation remain readable after scene disposal.
  - Document and live-scene validation with `validateSceneDocument(document)` and `nx.scenes.validate(document)` (`scene.validate()`): `SceneValidationReport` with errors, warnings, and issues using stable codes (`invalid-document`, `invalid-field`, `duplicate-id`, `missing-reference`, `custom-material-external`, `missing-external-material`, `disposed-resource`, `world-not-serialized`, `invalid-change`) and optional external material map. Validation never throws for invalid document content.
  - Atomic partial scene changes with `scene.apply(changes)`: background, environment, rendering, object add/update/material replacement/duplicate/remove, light add/update/remove, and camera update/active selection, with full preflight validation, rebased `changes.*` error paths, LOD-protected removal rejection, and `SceneModificationReport` results. Invalid changes leave the scene unchanged.
  - New public exports: `validateSceneDocument`, `SceneDocument`, `SceneEnvironmentDocument`, `SceneRenderingDocument`, `SceneResourcesDocument`, `SceneTextureDocument`, `SceneMaterialDocument`, `SceneAssetDocument`, `SceneCameraDocument`, `SceneLightDocument`, `SceneObjectDocument`, `SceneParticleDocument`, `SceneLodLevelDocument`, `SceneLodDocument`, `SceneInstanceDocument`, `SceneValidateOptions`, `SceneDeserializeOptions`, `SceneValidationIssueSeverity`, `SceneValidationIssueCode`, `SceneValidationIssue`, `SceneValidationReport`, `SceneDependencyKind`, `SceneDependency`, `SceneInspectedCamera`, `SceneInspectedObject`, `SceneInspectionSummary`, `SceneInspection`, `SceneObjectUpdate`, `SceneObjectMaterialReplacement`, `SceneObjectDuplicate`, `SceneObjectChanges`, `SceneLightUpdate`, `SceneLightChanges`, `SceneCameraUpdate`, `SceneCameraChanges`, `SceneRenderingChanges`, `SceneChanges`, `SceneDuplicatedObject`, `SceneObjectModificationSummary`, `SceneLightModificationSummary`, `SceneCameraModificationSummary`, and `SceneModificationReport`. New `NexusScene` and `SceneManagerApi` methods: `serialize()`, `inspect()`, `validate()`, `apply()`, and `deserialize()`.
  - Compiled example `docs/examples/scene-intelligence.ts`, API reference in [docs/API.md](docs/API.md#scene-intelligence), error catalog paths in [docs/ERRORS.md](docs/ERRORS.md), limitation notes in [docs/LIMITATIONS.md](docs/LIMITATIONS.md#scene-intelligence), unit tests in `tests/unit/scene-intelligence.test.ts`, and updated `nexus3d-api.json` metadata.
- AI-native evolution, Phase A (foundation and API intelligence):
  - `nexus3d-api.json` machine-readable API metadata generated from the TypeScript source by `scripts/generate-api-metadata.mjs` (`npm run api:metadata`, check with `npm run api:metadata:check`). It describes all public exports of `nexus3d` and `nexus3d/physics` with kind, summary, source file, signatures and parameters, return types, members, type parameters, required/optional dependencies, supported backends, compatibility ranges, and deprecated/experimental flags. The file is exposed as `nexus3d/api.json`, included in the package, and checked by a unit test that regenerates it from source.
  - Runtime capability discovery at `nx.capabilities.snapshot()`: backend availability, WebGL2 fallback reason, material models/presets/features and custom material rules, procedural texture types, wrap modes, and texture formats, light types, environment presets, shadow support and limits, shader compile behavior, post-processing effects with live `enabled`, `fallbackActive`, and derived `status` state (including particle fallback state), physics adapter status, active backend device limits and WebGPU features, and API restrictions with backend-specific notes (WebGL2 limits, WebGPU GI feature fallback). New types: `CapabilitiesApi`, `CapabilitiesSnapshot`, `Capability`, `CapabilityStatus`, `DeviceLimitsSnapshot`.
  - Structured diagnostics: `diagnoseError(error, context?)` and `nx.diagnostics` (`history()`, `snapshot()`, `explain()`, `clear()`). Every `NexusErrorCode` maps to a namespaced id (`NEXUS3D-1001` to `NEXUS3D-1019`) with category, severity, subsystem, summary, explanation, related APIs, causes, and solutions. Warning codes are `BACKEND_FALLBACK` (`NEXUS3D-W001`) and `MATERIAL_UNSUPPORTED` (`NEXUS3D-W002`); unknown thrown values use `UNKNOWN_ERROR` (`NEXUS3D-9000`). History is a bounded 100-entry store that stays readable after disposal and records engine error-path reports, disposal failures, `renderFrame()` errors, failed `materials.compile()` calls, the WebGL2 fallback warning, and fresh unsupported material compile warnings. Errors thrown synchronously by other manager methods are not recorded automatically; callers pass them to `diagnoseError()` or `nx.diagnostics.explain()`. New types: `DiagnosticCategory`, `DiagnosticCode`, `DiagnosticContext`, `DiagnosticSeverity`, `DiagnosticSubsystem`, `DiagnosticsApi`, `DiagnosticsSnapshot`, `NexusDiagnostic`.
  - Compiled example `docs/examples/capabilities-diagnostics.ts`, API reference and error catalog updates in [docs/API.md](docs/API.md#capabilities-and-diagnostics) and [docs/ERRORS.md](docs/ERRORS.md#structured-diagnostics), and unit tests for capabilities, diagnostics, and source-to-metadata consistency.
- Package `exports` adds `./api.json`, `files` includes `nexus3d-api.json`, and `scripts/verify-install.mjs` checks both.

## 1.0.0 — Production release (Phase 10 audit)

### Added

- Independent audit of all 10 phases, the 224 public exports, WebGPU and WebGL2 rendering, resource cleanup, memory stability, demanding-scene benchmarks, the four showcase scenes, documentation, and clean-project installation. Release evidence is in `docs/RELEASE.md`.
- `docs/GAME_INTEGRATION.md`: reusable guide for using Nexus3D as the rendering foundation of an independent game project. It covers the engine/game boundary, install and entry points, project layout, boot sequence, live and manual loops, input and UI, assets, worlds, physics, performance, cleanup, error handling, testing, and pitfalls.
- Compiled starter `docs/examples/game-shell.ts`: strict TypeScript game shell with core rendering, optional physics playback (fixed step, dynamic body, jump), optional animated glTF prop, keyboard and external input, live loop and manual stepping, error formatter, and idempotent disposal. Its full file is included in `docs/GAME_INTEGRATION.md` and checked by the docs test. A browser test (`tests/browser/game-shell.spec.ts` through `demo/game-shell-fixture.html`) loads the shell on WebGPU and WebGL2 and verifies manual stepping moves the physics player, live loop start/pause/resume, and disposal.
- `docs/LIMITATIONS.md`: consolidated known limits for package and environment, scenes, cameras, lights, objects, materials, effects, assets, animations, worlds, physics, performance, showcase capture, and scope outside the library.
- `docs/RELEASE.md`: release criteria, 10-phase gate table with test evidence, fresh audit results, confirmed issues and fixes, package contents, license note, and reproduction steps.
- `tests/unit/package.test.ts`: checks version consistency across `package.json`, `package-lock.json`, README, AI_USAGE, API, GAME_INTEGRATION, LIMITATIONS, RELEASE, and CHANGELOG; export conditions; runtime dependency and optional peer boundaries; packaged documentation and license files. It does not require prebuilt `dist/` files, so it runs in a fresh checkout before the build.
- `tests/unit/docs.test.ts` now also checks that every local Markdown link and heading anchor resolves.
- Package `exports` for `.` and `./physics` add an explicit `default` condition that points to the same file as `import`.
- GitHub sync: `npm run github:setup -- "<Name>" "<E-Mail>" "<GitHub-URL or owner/repo>"` connects a fresh checkout to an empty GitHub repository, commits the files, creates the annotated version tag, adds `origin`, installs the auto-push hook in `scripts/git-hooks/post-commit`, and pushes `main` and the tag. `AGENTS.md` records the workflow that finished, verified changes are committed and pushed. Details are in [docs/RELEASE.md](docs/RELEASE.md#github-distribution).

### Changed

- Version is `1.0.0` in `package.json` and `package-lock.json`. The public export names and signatures are unchanged from 0.10.0.
- GitHub distribution: the package `prepare` script (`npm run build:lib`) replaces `prepack`, so npm builds `dist/` when it installs the library from a Git repository. README, AI_USAGE, docs/GAME_INTEGRATION, and docs/RELEASE document GitHub installation.
- `Nexus.renderFrame(deltaSeconds)` now validates `deltaSeconds` as a finite number of 0 or more and throws `INVALID_OPTION` with path `renderFrame.deltaSeconds` for negative, `NaN`, or infinite values. Valid calls and the default are unchanged. Docs and a unit test cover it.
- `scripts/verify-install.mjs` now checks packed dependency and export metadata, installs two clean projects offline (core-only and core plus physics), typechecks the core project with `NodeNext` and the physics project with `Bundler` (both strict, `skipLibCheck: false`, `noUncheckedIndexedAccess: true`), checks Node ESM imports of both entries, scans the core build for Rapier code and the physics build for Rapier presence, and renders both apps in Chrome on WebGPU auto and WebGL2 with frame, screenshot, physics fall, error, and disposal checks.
- README, AI_USAGE, docs/API, docs/PERFORMANCE, and docs/SHOWCASE updated to version 1.0.0 with links to the integration guide, limitations, and release record. PERFORMANCE measurements are labeled as Phase 9 historical results; the fresh benchmark run is in RELEASE.md.
- README and AI_USAGE now state that the core entry never imports Rapier and a core-only browser bundle has no Rapier code, while `@types/three` declares a Rapier package dependency so npm can install Rapier into `node_modules` even for core-only apps.

### Fixed

- README and AI_USAGE implied Rapier is only downloaded by apps that import `nexus3d/physics`; clarified for npm install footprint while keeping the true browser bundle statement.
- Missing `default` export condition for bundlers and tools that do not use the `import` condition.
- `renderFrame()` accepted negative, `NaN`, or infinite delta time, which could rewind animations or corrupt elapsed time when no world threw first.
- Install gate previously compiled only one `Bundler` project with `skipLibCheck: true`, directly depended on all peer and transitive tarballs without asserting the packed manifest, never built or ran a physics app, and did not check Node ESM import resolution.
- Game shell `step()` set the phase to `paused` before calling the game sync, which returned early unless the phase was `playing`; manual steps rendered frames without moving the player or physics. The rendered player also started at a different height than its physics body. Game sync is now decoupled from loop phase, the player and body start at the same pose, and the browser test covers manual stepping.
- Game integration guide API errors: wrong abort error code (`ASSET_CANCELLED`), `decoderPath` described as a load option instead of a `createNexus()` option, disposed worlds described as throwing `SCENE_DISPOSED`, particles described as advanced by `renderFrame()`, a broken AI_USAGE anchor, and wording that contradicted the shell layout. All corrected.
- Package unit test required prebuilt `dist/` files, so a fresh checkout would fail `npm test` before `npm run build`. Export path checks now validate declarations and package metadata without build output; the install gate checks installed files.
- Dead `files` list check in `scripts/verify-install.mjs` replaced with a real non-empty array check.
- Stale duplicate JSDoc comment above `Scene.isOwnedBy()`.
- Version and historical measurement wording in README, AI_USAGE, docs/API, docs/PERFORMANCE, and docs/SHOWCASE.

### Gate

- Full `npm run verify` passed on 2026-12-17: typecheck; 218 unit tests in 20 files; library, demo, and guide builds; install gate for `nexus3d@1.0.0` with clean core and physics projects on WebGPU auto and WebGL2 (all four renders disposed cleanly and the core bundle has no Rapier code); and 111 browser tests on both backends in 4.4 minutes.
- Fresh audit benchmark rerun on named hardware (WebGPU): batching 250 draw calls / 1.98 ms CPU to 47 draw calls / 0.31 ms CPU; scene LOD 963 to 15 triangles; batch LOD 96 to 12 triangles; dynamic resolution 15.33 ms at scale 1.0 to 5.0 ms at scale 0.5; adaptive noise 0 changes and closed loop 1 quality and 1 resolution change; warm-up first frame 39.0 / 42.3 ms to 0.7 / 0.7 ms with 10 programs; memory trim 1,048,576 bytes; soak frame 100 and frame 600 identical at 30,592,674 bytes with 82 geometries, 15 textures, 48 programs, 7 render targets, and 4096 pool bytes.
- Audit contact sheets of all four showcase scenes at medium on WebGPU and WebGL2 were inspected: zero page or console errors and consistent composition across backends. Release evidence is in `docs/RELEASE.md`.
- One intermediate full-suite run failed once in the WebGL2 final-showcase fresh-load repeatability check (85 pixels differed); the check passed alone and in the final full `npm run verify` run reported above. No rendering code changed between runs, and the test tolerance was not changed.

### Known limits

- Consolidated in `docs/LIMITATIONS.md`; the summary also applies to this release.

## 0.10.0 — Phase 10

### Added

- Final showcase page at `/final.html` (`demo/final.html`, `demo/final.ts`, `demo/final.css`) with shared scene modules in `demo/scenes/` (`types.ts`, `common.ts`, `orbit.ts`, `interior.ts`, `landscape.ts`, `bay.ts`, `gallery.ts`).
- Four complete scenes: a realistic sunlit interior, an outdoor highland lake on the World module, a sci-fi docking bay, and a material gallery with eight material orbs plus a hero orb. Every scene has four camera presets and three quality tiers.
- Showcase controls: scene tabs, quality buttons, camera preset buttons with reset, pointer drag orbit and wheel zoom, eight pipeline effect toggles (AO, SSR, GI, fog, bloom, depth of field, color grading, anti-aliasing), landscape weather buttons and a 0-24 h time-of-day slider, and live content and render metrics.
- Fixed capture mode: entering capture from the page stops the loop, resets the camera to the active preset, hides the chrome, pins the stage at 1280 × 720 CSS and drawing-buffer pixels, disables particles and live motion, rebuilds the landscape world from a clean state, freezes shader time, and exposes `Save PNG` and `Exit capture`. `?capture=1&scene=&quality=&view=&backend=&time=&weather=` starts directly in pure capture mode without controls or a capture bar. Pure capture PNG data URLs are repeatable across fresh loads on the same browser, backend, and GPU, including fog, rain, storm, and snow weather; they were byte-identical in all observed runs, and the browser test allows at most two pixels differing by one 8-bit level for fresh loads.
- Capture-only clock freeze in `demo/final.ts`: Three.js TSL `time` nodes read `performance.now()`; capture pins that clock so the fog effect, weather precipitation, and particles render at a fixed shader time. Pure capture pins the page clock from startup; button-entered capture freezes it at entry and restores it on exit.
- Showcase automation handle `window.__nexusShowcaseFinal` with `snapshot()`, `ensureScene()`, `setQuality()`, `setView()`, `setEffect()`, `setTimeOfDay()`, `setWeather()`, `enterCapture()`, `exitCapture()`, `captureDataUrl()`, `savePng()`, and `dispose()`. Fatal startup errors are exposed as `window.__nexusShowcaseFinalError`.
- CC0 showcase assets in `demo/showcase-assets/`: nine Poly Haven 1k models, six Poly Haven texture sets (18 maps), and three original generated GLB models. `scripts/generate-showcase-models.mjs` generates `showcase-bay-shuttle.glb`, `showcase-bay-reactor.glb`, and `showcase-boat.glb` as CC0 project originals; the shuttle and reactor declare `extensionsUsed: ["KHR_materials_emissive_strength"]` for their glow materials. `demo/showcase-assets/manifest.json` and `demo/showcase-assets/LICENSES.md` record authors, source URLs, files, and usage per asset; the manifest is included in the npm package.
- Browser test file `tests/browser/final-showcase.spec.ts` (9 tests): four tests on WebGPU and four on WebGL2 cover all scenes at low/medium/high, exact repeatability of pure captures, live controls, orbit and zoom, all effect toggles, quality, landscape weather/time, scene switching, capture lock, PNG download, exit with orbit restore, URL parameters and fallbacks; one test covers navigation links between all demo pages.
- Clean-project install gate `scripts/verify-install.mjs` and npm script `test:install`: packs the project and runtime peers into local tarballs, installs them offline into a fresh temporary project, checks the installed file list and version, typechecks and builds a small app with the repository's TypeScript and Vite, serves it, and renders it in Chrome on WebGPU and WebGL2.
- Documentation: `docs/SHOWCASE.md` with scene descriptions, controls, capture reference, license manifest summary, gate results, and known limits; updates to `README.md`, `AI_USAGE.md`, `docs/API.md`, and this changelog.

### Changed

- Package version is `0.10.0`. Public exports of `nexus3d` and `nexus3d/physics` are unchanged from 0.9.0.
- Demo pages link to the final showcase: `demo/index.html` adds a `Final showcase` pill link to the HUD below the status line (the asset link grid stays 2 × 2 so the scene overlay does not grow), and `world.html`, `physics.html`, `performance.html`, and `showcase.html` add a `/final.html` link. `tests/browser/performance-demo.spec.ts` now expects five top links.
- `vite.config.ts` builds `demo/final.html` and copies `demo/showcase-assets` to `dist-demo/showcase-assets`.
- `package.json` includes `demo/showcase-assets/LICENSES.md` in the published files and adds the `test:install` script; `npm run verify` runs the install gate (`node scripts/verify-install.mjs`) after the builds and before the browser tests, without rebuilding the library twice.
- `demo/index.html` places the `Final showcase` link in the HUD below the status line so the asset link grid stays 2 × 2 and the scene overlay does not grow.

### Gate

- Reviewed on 2026-12-17 on an AMD Ryzen 7 7800X3D, NVIDIA GeForce RTX 5070 Ti, 32 GB RAM, Windows 11, Chrome 158.0.8127.108 headless with real WebGPU and the WebGL2 fallback. All four scenes passed visual review at low, medium, and high on WebGPU and WebGL2, with all camera presets, landscape weather and time, and gallery close-ups inspected.
- All eight effects were toggled individually on both backends: each reported enabled with its primary implementation, no active fallback, and no errors. All eight enabled together render without errors.
- Pure capture mode produced byte-identical PNG data URLs across fresh loads for all four scenes at medium (and low and high in probes) and for landscape fog, rain, storm, and snow on WebGPU and WebGL2. The browser test checks fresh-load repeatability with a tolerance of at most two pixels differing by one 8-bit level (zero differences observed in passing runs). Capture entered from the button returns byte-identical data URLs for repeated captures in the same session, and the downloaded PNG has the same pixels; the browser tests assert both.
- `tests/browser/final-showcase.spec.ts`: 9 tests passed (WebGPU and WebGL2). Full `npm run verify` passed typecheck, 212 unit tests, the library/demo/guide builds, the install gate, and the full browser suite (109 passed).
- `npm run test:install` passed: nexus3d 0.10.0 installed offline into a clean project, typechecked, built, and rendered in Chrome on WebGPU and WebGL2.

### Known limits

- The showcase page and its CC0 assets are repository demos, not npm package exports; the npm package ships the engine and the license manifest. The install gate verifies a separate clean app.
- The landscape keeps the low-poly World module style (cone trees, box rocks, stylized water with visible grazing-angle bands, 96 m island, 16 sectors); the World module was not changed.
- Scene objects support box, sphere, and plane geometry only, so the shuttle, reactor, and sailboat are generated GLB assets. The glass orb uses single-surface transmission without ray-traced refraction, and the studio-like glass reads dark.
- The showcase orbit camera has no collision detection, pan, or touch pinch zoom; the camera can pass through walls or terrain within its limits.
- Live and capture modes use pixel ratio 1; capture is fixed at 1280 × 720 with no supersampling.
- Pure capture freezes time-dependent effects: rain, snow, and storm precipitation are static in the image. Button-entered capture is pixel-identical within a session, but shader-time phase can differ across fresh sessions; use `?capture=1` for identical images across loads. WebGPU, WebGL2, and different GPUs or drivers produce different pixels, and rare GPU rounding can change a pixel by one 8-bit level between fresh loads.
- All Poly Haven assets are 1k resolution (~18 MB total); there is no higher resolution tier. Landscape weather is limited to six presets with a global live transition.
- With an active post-processing pipeline, engine renderer statistics count only the final fullscreen pass. The showcase HUD therefore reports scene content counts and world sector data, while `snapshot().stats` keeps the engine values.

## 0.9.0 — Phase 9

### Added

- Performance manager at `nx.performance` (`PerformanceApi`) with `configure()`, `snapshot()`, `warmUp()`, `trimMemory()`, `resetStats()`, and `pools`. `NexusOptions.performance` accepts `budget`, `adaptive`, and `dynamicResolution` sections.
- Budgets for frame time, draw calls, triangles, and memory. Each rendered frame compares measured values with the limits, emits the `budget` event on a violation, and increments `counters.budgetViolations`. A memory violation trims asset caches and pool free lists automatically. Budget checks never throw.
- Adaptive quality and dynamic resolution with an exponential moving average (alpha 0.2), a hysteresis band, consecutive-frame counters, and a cooldown after each change. Downshift memory blocks a quick return to a level that failed: recovery takes 600 frames (doubled per repeated failure, capped at 8×) unless frame time is below 80% of the fast threshold; a second failure requires the full recovery period. Dynamic resolution acts before adaptive quality. Each change emits `qualitychange` and increments the matching counter.
- Shader warm-up with `nx.performance.warmUp(options?)`: compiles live materials, renders warm-up frames without emitting `frame` events, and returns a `WarmUpReport` with backend, frames, duration, compiled materials, program counts, resource counts, and bytes.
- Bounded object pools at `nx.performance.pools` with `create()`, `list()`, `snapshot()`, and `trimAll()`. Pools support `create`, `reset`, `maxSize`, `initialSize`, and `itemBytes`; releasing an item twice, releasing a dropped item, or releasing an item that was not acquired from the pool throws `INVALID_OPTION` with path `pool.release`. Pools are disposed with the engine.
- Scene LOD at `scene.lods` (`LodManagerApi`) with `add()`, `list()`, and `snapshot()`. `NexusLod` switches object visibility by camera distance with hysteresis and `distanceScale`; `nx.renderFrame()` updates LOD groups.
- Batch LOD with `BatchOptions.lod` (`BatchLodLevel[]`, up to 4 additional levels with increasing distances) and `lodHysteresis`. Each level merges into one mesh; `NexusBatch` and `BatchState` add `levelCount` and `activeLevel`; `BatchingState` adds `lodBatches`; `triangles` reports the active level.
- Performance demo at `/performance.html` (`demo/performance.html`, `demo/performance.ts`, `demo/performance.css`) with adaptive and dynamic resolution toggles, frame budget buttons, camera distance slider for LOD, heavy load and pipeline effect toggles, warm-up, trim memory, reset stats, and live measurements. The page exposes `window.__nexusPerformanceDemo` and supports `?backend=webgl2`.
- Browser fixture `demo/phase9-fixture.html` (`window.__phase9Lab`) for performance, LOD, pool, warm-up, and soak checks.
- Browser tests `tests/browser/phase9.spec.ts` (12 tests on WebGPU and WebGL2), `tests/browser/performance-demo.spec.ts` (4 tests), and `tests/browser/phase9-benchmark.spec.ts` (named-hardware benchmark).
- Compiled example `docs/examples/performance.ts`, performance guide `docs/PERFORMANCE.md`, and API, recipe, AI usage, error, and README updates.

### Changed

- `Nexus.renderFrame()` updates scene LOD groups and samples performance after rendering. `Nexus.resize()` uses the effective pixel ratio after dynamic resolution scaling.
- `Batch` is a `Group` with one merged mesh per level. `world.update()` switches batch levels by camera distance with hysteresis.
- `NexusScene` exposes `lods`; `NexusScene.resourceCount` includes LOD objects through their scene objects.
- Package version is `0.9.0`.

### Gate

- Measurements on named hardware (AMD Ryzen 7 7800X3D, NVIDIA GeForce RTX 5070 Ti, 32 GB RAM, Windows 11, Chrome 158 headless, WebGPU, 960 × 600) show the effect of each optimization: batching 250 → 47 draw calls and 3.02 → 0.44 ms CPU; scene LOD 963 → 15 triangles; batch LOD 96 → 12 triangles; dynamic resolution 15.67 → 5.0 ms at scale 1.0 → 0.5; warm-up 53.1 → 0.6 ms first frame with 10 programs added; memory budget trim freed 1,048,576 bytes; soak stayed at 30,592,674 bytes over 600 frames.
- Adaptive mode does not oscillate: 600 noisy frames alternating 14 ms and 18 ms around a 16 ms target produced 0 quality changes and 0 resolution changes. In a closed feedback loop where frame time depends on the setting (quality 20/13/10 ms, scale 1.0/0.9/0.8 at 20/13/10 ms), 400 frames produced 1 quality change and 1 resolution change, then stayed stable.
- Memory stays stable in the long-running test: used bytes, geometries, textures, programs, render targets, and pool bytes were identical at frame 100 and frame 600.

## 0.8.0 — Phase 8

### Added

- Full API reference in `docs/API.md` with an export index of all 194 public exports, signatures, option tables, defaults, behavior notes, and links to compiled examples.
- Error catalog in `docs/ERRORS.md` covering all 19 `NexusErrorCode` values with cause, path, fix, and example links.
- Task recipes in `docs/RECIPES.md` and a rewritten `AI_USAGE.md` with rules, an architecture map, task shortcuts, pitfalls, a delivery checklist, and the complete guide app.
- Compiled documentation examples in `docs/examples/`: `minimal.ts`, `scene.ts`, `materials.ts`, `pipeline.ts`, `assets.ts`, `animations.ts`, `world.ts`, `physics.ts`, `errors.ts`, and `imports.ts`. All examples type-check under the strict project config.
- Complete guide app in `docs/examples/guide-app/` (`index.html`, `style.css`, `main.ts`) built only from the public `nexus3d` and `nexus3d/physics` APIs. It renders a scene with a procedural texture, built-in and custom materials, tone mapping, particles, a procedural animation clip and player, and Rapier physics. `npm run build:guide` builds it to `dist-guide-app` and `npm run preview:guide` serves it on `127.0.0.1:4174`.
- `tests/unit/docs.test.ts` checks that every public export and public member has JSDoc, every export appears in the API export index with an existing example that uses it, every error code has a cause, fix, and example entry, and every marked documentation code block matches its compiled file.
- `tests/browser/guide-app.spec.ts` loads the built guide app, waits for `window.__guideApp.ready`, and verifies rendered frames, animation time, falling physics ball, selected backend, HUD text, and an empty error list.
- Unit tests for `disposeCustom()`, validation messages with received values and allowed enum values, and `once()` listener validation.

### Changed

- `MaterialLibraryApi.disposeCustom(handle)` is now public and replaces the internal `releaseCustom()`. It checks the engine state and custom-handle ownership before idempotent cleanup: built-in handles throw `INVALID_OPTION`, foreign handles (live or disposed) throw `UNKNOWN_MATERIAL`, and calls after engine disposal throw `DISPOSED`.
- `physics.createJoint()` is renamed to `physics.addJoint()`.
- Physics body `position`, `rotation`, `velocity`, and `angularVelocity` are readonly properties instead of methods. Collider `friction`, `restitution`, and `density` are readonly properties instead of methods; the `set*` methods remain.
- `weather.set()` is removed; use `weather.configure({ type, ... })` for weather changes.
- `NexusOccluder.setPosition(x, y, z)` and `setSize(x, y, z)` take three numbers like other handles.
- `AssetAnimationOptions.loop` reuses `AnimationLoopMode`.
- Validation messages include the full option path, numeric range messages include the received value, enum errors list allowed values, and `EventEmitter.once()` validates its listener.
- Every exported declaration, public interface member, inline object variant member in exported type aliases, nested option field, and public class member has TypeScript JSDoc.
- `README.md` is rewritten as a concise entry point that links to the new documentation.
- Package version is `0.8.0`; `package.json` includes `docs` in published files and `npm run build` now also builds the guide app.
- Playwright config starts the guide app preview server on port 4174 alongside the demo dev server.

## 0.7.0 — Phase 7

### Added

- Animation manager at `nx.animations` with `createClip(options)`, `createPlayer(options?)`, `listClips()`, `listPlayers()`, and `snapshot()`. Clips support procedural keyframe tracks for `position`, `rotation` (degrees), `scale`, and `visible` on `NexusObject` and `NexusAssetInstance` targets, easing (`linear`, `step`, `easeIn`, `easeOut`, `easeInOut`) on the starting keyframe, generic `{ name, time, payload? }` events, and `once`, `repeat`, and `pingpong` loop modes.
- `NexusAnimationPlayer` with `play`, `crossFadeTo`, `stop({ fadeOut? })`, `pause`, `resume`, `seek`, `setSpeed`, `setWeight`, `update`, `on`/`off` for `event`, `finished`, `loop`, and `clip`, `snapshot`, and `dispose`. Procedural players blend weighted samples against the captured base pose and restore it on stop or disposal. Asset-target players use their own Three.js `AnimationMixer` and select glTF clips by name or index; clip handles always select procedural clips. Disposing a clip stops players that use it.
- `Nexus` exposes `animations`; `renderFrame(dt)` advances active players before asset updates, and engine disposal disposes all clips and players.
- Optional Rapier physics adapter in the separate `nexus3d/physics` entry point: async `createPhysics({ nexus?, gravity?, fixedStep?, maxSubSteps?, interpolation?, autoUpdate? })` returns a `PhysicsWorldApi` with fixed-step accumulator, `maxSubSteps` clamp, interpolated target transforms, `update`, `step`, `sync`, `setGravity`, and `snapshot`.
- Physics bodies (`dynamic`, `fixed`, `kinematicPosition`, `kinematicVelocity`) with target sync, velocities, impulses, damping, gravity scale, CCD, sleep, enable, and kinematic setters. Colliders support `box`, `sphere`, `capsule`, `cylinder`, `cone`, and `trimesh` shapes with friction, restitution, density, sensor, enabled, local offset, and local rotation.
- Physics joints: `fixed`, `revolute`, `prismatic`, `spherical`, `rope`, and `spring`, with anchors, axis, frames, limits, motors, length, stiffness, damping, and contacts. Queries: `raycast`, `raycastAll`, `queryPoint`, `queryShape`, and `shapeCast`, with sensor, body-type, body, collider, and predicate filters. All queries refresh the Rapier query pipeline first and return public handles and world-space points and normals.
- Physics cleanup: `body.dispose()` removes its colliders and joints; collider and joint handles have `dispose()`; `physics.dispose()` removes the frame listener and frees the Rapier world. Disposal is idempotent and later calls throw `DISPOSED`. With `nexus` and `autoUpdate`, physics advances on `frame` events and disposes with the engine.
- Package `0.7.0`: export `./physics` (`dist/physics.js` and `dist/physics/index.d.ts`), optional peer dependency `@dimforge/rapier3d-compat` `>=0.12.0 <0.13.0`, dev dependency `0.12.0`, and multi-entry library build that externalizes Rapier. `dist/index.js` contains no Rapier code; only `dist/physics.js` imports it.
- Phase 7 unit tests in `tests/unit/animations.test.ts` and `tests/unit/physics.test.ts` cover animation validation, sampling, easing, blending, events, loops, cross-fades, base pose restore, asset players, physics validation, fixed stepping, interpolation, shapes, joints, queries, filters, and cleanup.
- Phase 7 browser tests in `tests/browser/phase7.spec.ts` and `tests/browser/physics-demo.spec.ts` run on WebGPU and WebGL2. They cover procedural animation, blending, events, loops, glTF asset players, physics stepping, interpolation, queries, joints, cleanup, the `/physics.html` demo, and the Rapier network gate on dev pages and built chunks.
- Animated physics demo at `/physics.html` (`demo/physics.html`, `demo/physics.ts`, `demo/physics.css`), linked from the engine demo, showcase, and world demo. An animated launcher clip fires a `launch` event that spawns physics balls with an impulse into six crates, next to a revolute pendulum and a rope swing. Controls include Launch, Reset, Pause/Resume, and auto-launch; the page exposes `window.__nexusPhysicsDemo` and supports `?backend=webgl2`.
- Browser test fixture `demo/phase7-fixture.html` (`window.__phase7Lab`) for animation and physics checks.

### Changed

- `AssetInstance` exposes internal animation root and native clip resolution helpers for asset-target players; `instance.playAnimation()` and an asset player share the instance mixer, and starting an asset clip stops the instance's own animation.
- Demo pages link to the physics demo; the demo build includes `physics.html` and isolates Rapier in a separate chunk loaded only by that page.
- README, AI_USAGE, and CHANGELOG document the animation API, physics entry point, install steps, demo, gate proof, and limits.

## 0.6.0 — Phase 6

### Added

- Outdoor world manager at `nx.worlds` with `create(scene, options?)`, `list()`, `snapshot()`, and `supportedTiers` (`['low', 'medium', 'high']`). Worlds are owned per engine, update automatically from `nx.renderFrame(dt)`, are disposed with the engine, and are removed when their scene is disposed.
- `NexusWorld` API split into three testable parts: (a) `sky` and `weather` for sky dome, sun and moon lighting, time of day, procedural clouds, environment lighting, fog, and rain or snow precipitation; (b) `terrain`, `vegetation`, and `water` for analytic heightfield tiles, deterministic grass and tree instancing, and an animated water plane; and (c) `sectors`, `streaming`, `instancing`, and `batching` for sector grids, streaming by camera distance, frustum and occluder culling, instanced groups, and merged static batches.
- World tiers `low`, `medium`, `high` control terrain segments, grass, trees, props, cloud texture size, precipitation count, shadow map size, and default streaming radius. Defaults: medium tier, 96 m world, 24 m sectors (4×4 grid), seed 1337, time of day 10.5, azimuth -150, clear weather.
- Weather states `clear`, `cloudy`, `rain`, `storm`, `snow`, and `fog`. Later changes blend cloud cover, opacity, wind, fog density, light levels, precipitation amount, and type over `transitionSeconds` without recreating the sky, clouds, lights, fog, or precipitation resources. `weather.set(type, options?)` and `weather.configure(options)` update the blend; `snapshot()` reports progress and blended values.
- Sky `configure()` updates time of day, azimuth, sun intensity, environment intensity, cloud speed, and dome radius immediately. The scene environment preset follows sun elevation (`neutral`, `sunset`, or `night`) and is restored on world disposal.
- Sector streaming around the active camera with per-sector terrain tile, grass `InstancedMesh`, tree `InstancedMesh`, and merged rock props. Unloading disposes sector geometry. `streaming.configure({ enabled, radius })` and `streaming.update(cameraPosition?)` control and reconcile sectors; `streaming.snapshot()` reports loads, unloads, resident bytes, and the last camera position.
- Frustum culling of loaded sector bounds and approximate occlusion culling against visible opaque boxes registered with `sectors.addOccluder()`. Occluders expose `setEnabled`, `setPosition`, `setSize`, `snapshot`, and `dispose`; `sectors.setCulling({ frustum, occlusion })` toggles culling. Sector child meshes use sector-level visibility so culled sectors reduce draw calls.
- World instancing at `world.instancing.add()` (`box`, `sphere`, `cylinder`, `cone` unit geometry, per-instance transforms and colors, one draw call per group) and static batching at `world.batching.add()` (merged parts with per-part geometry, transform, and color, one draw call per batch). Both support visibility toggles and disposal.
- `world.measure()` returns last-frame draw calls, triangles, geometries, textures, renderer memory, sector resident bytes, loaded and visible sectors, and frustum, occlusion, and streaming hidden counts. `world.snapshot()` returns the full state.
- Validation for world, sky, weather, terrain, vegetation, water, streaming, culling, occluder, instance, and batch options with `INVALID_OPTION` paths. Calls after world disposal throw `DISPOSED`; a disposed scene resolves to `SCENE_DISPOSED`, and unknown scenes throw `UNKNOWN_SCENE`.
- Phase 6 unit tests cover validation, tiers, deterministic terrain, sky and environment lighting, water and clouds, weather transitions, streaming, culling and occluders, vegetation and terrain rebuilds, instancing, batching, and disposal.
- Phase 6 browser tests on WebGPU and WebGL2 cover outdoor rendering, all three tiers, weather transitions without restarting the world, sky and time changes, vegetation, water and terrain updates, streaming memory and draw-call reductions, frustum and occlusion culling reductions, instancing and batching draw-call proofs, and manager validation and disposal. Measurements use two zero-delta frames so WebGPU shadow-pass parity does not skew comparisons.
- Living world demo page at `/world.html` (`demo/world.html`, `demo/world.ts`, `demo/world.css`), linked from the engine demo asset panel and the asset showcase. It renders a full-screen outdoor world with tier and weather controls, a time-of-day slider, streaming, culling, orbit camera, rock wall occluder, crystal instancing group, and merged ruin batch toggles, plus live measurements for draw calls, triangles, geometries and textures, renderer memory, sector data, sector counts, culling, and weather blending. It exposes `window.__nexusWorld` for browser tests and supports `?backend=webgl2`, `?tier=low|medium|high`, and `?weather=...`.
- Browser tests for the world demo on WebGPU and WebGL2 cover load and render, weather blending without world restart, time of day, streaming and culling measurement changes, occluder, instancing and batching counts, tier switching, and the demo link.

### Changed

- `Nexus` exposes `worlds`; `renderFrame()` resets renderer info before updating worlds and rendering, and engine disposal disposes worlds before scenes.
- Disposing a scene disposes its worlds and removes them from `nx.worlds.list()` and `snapshot().worlds`. World disposal restores preset or custom texture environments and any pre-existing scene fog.
- Water `level` or `enabled` changes rebuild loaded sectors so terrain shore colors and vegetation placement match the new water state. `vegetation.snapshot().drawCallsPerSector` reflects the active grass and tree groups. `world.update()` accepts manual deltas above 60 seconds.
- `SceneManager` tracks disposed scenes so passing a disposed scene to `nx.worlds.create()` throws `SCENE_DISPOSED` instead of `UNKNOWN_SCENE`.
- Demo pages link to the living world demo; the demo build includes `world.html`.
- README, AI_USAGE, and CHANGELOG document the world API, tiers, weather blending, streaming and culling measurements, demo page, and limits.

## 0.5.0 — Phase 5

### Added

- Asset pipeline at `nx.assets`: `load(url, options?)`, `list()`, `listInstances()`, `snapshot()`, and `clearCache()`.
- glTF 2.0 (`.gltf`) and binary glTF (`.glb`) loading with structural inspection and validation before parsing.
- Draco mesh decompression, Meshopt decoding, and KTX2 Basis compressed textures through local Three.js decoder files. `createNexus({ decoderPath })` accepts a base folder with `draco/` and `ktx2/` subfolders or explicit paths. Decoders are created lazily and shared per engine.
- glTF materials converted to engine material handles through the material library. Only active-scene materials are registered; passive parsed materials are disposed with the template. Added `MaterialLibrary.releaseCustom()`.
- Asset animation clips and per-instance `AnimationMixer` playback with `autoplay`, `playAnimation()`, `stopAnimation()`, `updateAnimation()`, and automatic advancement from `nx.renderFrame(dt)`.
- `asset.instantiate(options)` with scene validation, same-engine ownership checks (`UNKNOWN_SCENE`), independent `SkeletonUtils.clone()` instances, transforms, shadows, visibility, and scene resource tracking through `scene.attachAssetInstance()` / `detachAssetInstance()`.
- Two-level caching: downloaded source bytes are cached by `cacheKey` (default resolved URL) until `clearCache()` or engine disposal; external `.gltf` buffers and images are also cached by resolved URL and reused across parses; active parsed templates are reference-counted and shared by concurrent loads, handles, and instances. Concurrent and repeated loads share one download; after the last handle and instance are disposed, template resources are freed and the next load parses cached bytes again. External resources are prefetched and converted to per-parse blob URLs, then committed to the cache only after a successful parse. `cacheEntries` counts cached documents and external resources.
- Progress callbacks with `download`, `parse`, and `done` phases, loaded bytes, total bytes, and ratio.
- Cancellation through `AbortSignal`: the last waiter aborting a pending download aborts the fetch; an aborted parse disposes its result when no waiters remain. Loads reject with `ASSET_ABORTED`.
- Asset error codes `ASSET_LOAD_FAILED`, `ASSET_INVALID_FORMAT`, `ASSET_UNSUPPORTED`, and `ASSET_ABORTED`, with error mapping for loader failures, HTTP errors, invalid buffers and images, unsupported versions, and unsupported required extensions.
- Post-parse checks for missing or mismatched external buffers and failed image loads. Failed downloads are not cached and failed parses evict cached source bytes, so a corrected file at the same URL succeeds on retry without `clearCache()`. Failed loads leave no resources behind and support retry.
- Deterministic disposal: asset instances, templates, converted materials, textures (including `ImageBitmap` cleanup), geometries, decoders, and cached documents and external resources are released on handle or engine disposal.
- Valid fixtures in `demo/fixtures/valid/`: `animated.glb`, `scene.gltf` with buffer and texture, `compressed.gltf` with KTX2 texture, and `draco.glb`. Broken fixtures in `demo/fixtures/broken/`: truncated GLB, non-GLB bytes, invalid JSON, unsupported extension, unsupported version, missing buffer, and missing texture. Local decoder files in `demo/decoders/`.
- Unit tests for asset inspection, option validation, and error mapping; Phase 5 browser tests on WebGPU and WebGL2 for loading, rendering, material conversion, animations, progress, local decoders, shared main and external downloads, cache clearing, pre-aborted, shared and sole-waiter download cancellation, parse cancellation, broken assets, invalid HTTP-200 eviction and retry, lease release order, cross-engine scene rejection, disposal including pending loads, and 100 load/unload cycles returning all resource counts and GPU counters to baseline.
- Demo asset controls: Load GLB, Load glTF, Load KTX2, Unload asset, and an asset status line. Demo uses `decoderPath: '/decoders'`. All three load buttons are covered by the browser demo test.
- Asset showcase demo page at `/showcase.html` (`demo/showcase.html`, `demo/showcase.ts`, `demo/showcase.css`), linked from the demo asset panel. It loads all four valid fixtures into a studio gallery scene, focuses exhibits with camera tabs, toggles bloom and pause, adds and clears extra instances, demonstrates cache-backed reloads with no new downloads, and shows the rejected error toast for the broken fixture. Includes pipeline telemetry, a `window.__nexusShowcase` test handle, aspect-aware overview and focus framing for narrow and portrait viewports, keyboard tab navigation, reduced-motion handling, and startup failure cleanup with a fatal reload action. The demo build now includes the showcase page and copies the local fixtures and decoders into `dist-demo/`.

### Changed

- `Nexus` exposes `assets` and disposes the asset manager after scenes and before materials and textures.
- Engine disposal now cancels pending asset loads and reports disposal failures for asset infrastructure.
- Demo title, heading, and labels now describe Phase 5.
- README, AI_USAGE, and fixture notes document the asset API, cache and disposal behavior, error codes, decoders, limits, and the showcase page.

## 0.4.0 — Phase 4

### Added

- Post-processing effects at `nx.pipeline`: ambient occlusion (`ao`, GTAO with SSAO fallback), screen-space reflections (`ssr`, reflections off fallback), optional screen-space GI (`gi`, environment-only fallback), volumetric fog (`fog`, analytic fog fallback), bloom (`bloom`, glow fallback), depth of field (`dof`, depth-blur fallback), color grading (`colorGrading`, basic fallback), anti-aliasing (`antiAliasing`, SMAA with FXAA fallback or explicit `mode: 'fxaa'`), and the existing `vignette`.
- Per-effect `enabled` and `fallback` booleans for every pipeline effect. Passing an options object enables the effect unless `enabled` is false; `fallback: true` selects the tested fallback path. Automatic fallback rebuilds the chain with fallbacks when the primary chain cannot be built or rendered, and the GI primary path falls back automatically on WebGPU without `rg11b10ufloat-renderable`.
- `PipelineState.effects` and `fallbackActive` on every effect snapshot. Effect snapshots include all resolved settings and their fallback state.
- `nx.pipeline.measureCost(options?)` with `EffectCostReport`: measures average render-call time for each effect on, off, and through its fallback, waits for GPU completion when available, includes particle toggling, pauses and restores the animation loop, and restores pipeline and particle state in a `finally` block.
- Scene particle systems at `scene.particles` with `add(options?)` and `list()`. Particle handles expose `id`, `name`, `count`, `position`, `enabled`, `fallbackActive`, `setEnabled()`, `setFallback()`, `setPosition()`, `setOpacity()`, and `dispose()`.
- Instanced-sprite particle path with TSL-animated position, scale, color, opacity, additive or normal blending, and a `Points` fallback path.
- Particle systems are tracked in `scene.resourceCount`, disposed with their scene or handle, validate options with `INVALID_OPTION` paths, and reject calls after disposal with `DISPOSED`.
- Color grading and anti-aliasing use a manual tone-mapping output stage so they run after tone mapping; effects before that stage stay in linear space. Effects render in order: AO, SSR, GI, fog, DOF, bloom, vignette, color grading, anti-aliasing.
- Root exports for all new pipeline, effect, cost report, and particle types.
- Browser Phase 4 gate tests on WebGPU and WebGL2 for the on/off pixel comparison of every effect, fallback rendering and distinctness, state restoration, particle toggling, and cost measurement with state restoration.
- Demo controls for AO, SSR, GI, Fog, DOF, Grading, AA, Particles, and a Fallbacks switch.

### Changed

- Default pipeline options now include resolved defaults for every effect (all disabled) and `fallback: false` on effects with fallbacks.
- Pipeline snapshots include the new effect fields and `effects` list.
- Demo title, heading, resource counts (particle system), and pipeline state reflect Phase 4.

## 0.3.0 — Phase 3

### Added

- Material library at `nx.materials` with `create(options?)`, `createCustom(material, options?)`, `compile(target?)`, `list()`, and `snapshot()`.
- Built-in material presets: `standard`, `matte`, `metal`, `plastic`, `glass`, `emissive`, and `subsurface`.
- Material models: `standard` (`MeshStandardMaterial`), `physical` (`MeshPhysicalMaterial`), and `subsurface` (`MeshSSSNodeMaterial`), with model inference from presets and fields.
- Standard PBR fields, emissive and transparency controls, normal and displacement mapping, AO and alpha maps, and physical extensions: transmission, thickness, IOR, attenuation, clearcoat, sheen, specular, iridescence, anisotropy, dispersion, transmission map, and thickness map.
- Subsurface scattering options: `color`, `distortion`, `ambient`, `attenuation`, `power`, and `scale`.
- Material option validation with `INVALID_OPTION` paths and `DISPOSED` errors for disposed textures.
- Material configuration cache: identical built-in options and named custom material instances reuse one handle and increment `cacheHits`.
- Custom material registration for Three.js materials, including TSL NodeMaterials.
- Shader compile API with per-backend cache, probe scene using the active scene environment and camera when available, `MaterialCompileReport` results, and `MATERIAL_COMPILE_FAILED` errors with the original cause.
- Precise `limit` strings for unsupported material classes such as GLSL `ShaderMaterial` and `RawShaderMaterial`.
- Texture library at `nx.textures` with procedural `checker`, `gradient`, `noise`, and `normal` textures, plus `load(url, options?)` for image URLs.
- Slot-based texture color space: color and environment slots use sRGB; data map slots use linear.
- Texture repeat, offset, wrap, list, snapshot, and idempotent handle disposal with `DISPOSED` errors after disposal.
- `TEXTURE_LOAD_FAILED` errors for failed texture fetches or decodes, with path `texture.url`.
- Scene environment lighting: `environment` scene option, `scene.setEnvironment(options | null)`, and `scene.environment` snapshot.
- Procedural equirectangular environment presets: `studio`, `neutral`, `sunset`, and `night`, owned and disposed by the scene.
- Custom equirectangular environment from a `NexusTexture` handle; the scene does not own that texture.
- Environment intensity (`0` to `20`) and Y-axis rotation in degrees (`-360` to `360`) with runtime merging.
- Local light runtime setters on `NexusLight`: `setPosition`, `setTarget`, `setDistance`, `setDecay`, `setAngle`, and `setPenumbra`, with type-specific `INVALID_OPTION` errors.
- Runtime tone mapping controls at `nx.toneMapping` with `snapshot()` and `configure({ mode?, exposure? })`, merged updates, and `toneMapping.mode` / `toneMapping.exposure` validation.
- Object material access: `object.material` returns the library handle, and `object.setMaterial(options | handle)` swaps materials.
- New error codes: `TEXTURE_LOAD_FAILED`, `UNKNOWN_TEXTURE`, `UNKNOWN_MATERIAL`, and `MATERIAL_COMPILE_FAILED`.
- Engine texture ownership checks for materials, object materials, and scene environments; texture handles from another engine throw `UNKNOWN_TEXTURE` with the field path.
- Root exports for all new public texture, material, environment, and tone mapping types.
- Unit tests for textures, materials, presets, custom materials, compile cache and limits, scene environments, tone mapping, light setters, material swapping, and engine disposal.
- Browser tests on WebGPU and WebGL2 proving compile results and limits, maps (including metalness, emissive, and transmission maps), metalness, roughness, emission, transmission, subsurface scattering, normal and displacement mapping, transparency, custom TSL materials, scene environments (presets and texture environments), point/spot/directional local light controls, tone mapping, and texture loading on both backends change rendered pixels.
- Phase 3 demo scene with a tiled textured floor, glass sphere, emissive box, custom TSL gradient box, studio environment, and environment and tone mapping controls.

### Changed

- `nx.dispose()` now disposes scenes, then materials, then textures, then the render pipeline and renderer. Material snapshot counters and `list()` reset on engine disposal.
- Engine scene objects use material handles owned by the material library; standalone `Scene` instances keep owned native materials.
- `scene.dispose()` clears environment state and disposes owned preset textures.
- Custom material compile cache entries are invalidated when `material.needsUpdate = true` increments the Three.js material version.
- `object.setMaterial(undefined)` now throws `INVALID_OPTION` instead of resetting to the default material.
- Light runtime setters throw `DISPOSED` after the light is disposed.
- Demo title, heading, and labels now describe Phase 3.
- Package version is `0.3.0`.

### Limits

- GLSL `ShaderMaterial` and `RawShaderMaterial` are not compiled by the WebGPURenderer node pipeline; `compile()` reports them as `unsupported` with a precise limit.
- Rect area lights are not available.
- No model or asset file loaders beyond image textures.

## 0.2.0 — Phase 2

### Added

- Render pipeline API at `nx.pipeline` with `snapshot()` and `configure(options)`.
- Quality presets `low`, `medium`, and `high` with internal scene render scales `0.75`, `0.9`, and `1`, and bloom resolution scales `0.25`, `0.35`, and `0.5`.
- Optional bloom post-processing with `enabled`, `strength`, `radius`, and `threshold`.
- Optional vignette post-processing with `enabled`, `strength`, and `softness`.
- Initial `pipeline` option on `createNexus()`.
- Offscreen scene pass built with Three.js `RenderPipeline` and TSL, rebuilt when pipeline settings, the active scene, or the active camera change.
- Direct `renderer.render()` path retained when quality is `high` and bloom and vignette are both off.
- Pipeline option validation with `NexusError` `INVALID_OPTION` paths, and `DISPOSED` errors after engine disposal.
- Pipeline disposal before renderer disposal.
- Demo pipeline controls: Bloom toggle, Vignette toggle, and quality selector. Bloom and vignette are enabled by default in the demo.
- Unit tests for pipeline state, merge behavior, validation, direct rendering, and disposal.
- Browser tests for bloom, vignette, the vignette softness boundary, matching vignette darkening across WebGPU and WebGL2, quality presets, active camera switching, rendered pixels after resize, and demo pipeline controls on both backends.

### Changed

- Demo title, heading, and labels now describe Phase 2.
- Demo controls and statistics share a wrapping bottom bar so they do not overlap.

## 0.1.0 — Phase 1

### Added

- ESM package foundation with NodeNext-compatible TypeScript declarations and a `three` peer dependency.
- `createNexus(options)` and the `Nexus` engine handle.
- Renderer host using Three.js `WebGPURenderer` with WebGPU preferred and WebGL2 fallback.
- Explicit `backend: 'webgl2'` fallback choice.
- Backend information through `fallbackReason` and the `backendfallback` event.
- Validated options with `NexusError` codes, paths, and hints.
- Typed event emitter with `on`, `off`, and `once`.
- Resource registry for cameras, lights, and objects, plus scene disposal.
- Engine lifecycle: `start`, `stop`, `renderFrame`, `resize`, and `dispose`.
- Canvas auto-resize through `ResizeObserver`, with a window-resize fallback.
- Scene manager with create, active, setActive, list, and remove.
- Scene background control.
- Perspective cameras with `setPosition`, `lookAt`, `setFov`, `setNear`, and `setFar`.
- Ambient, hemisphere, directional, point, and spot lights, with optional shadows.
- Box, sphere, and plane objects with standard PBR material options.
- Object transforms: `setPosition`, `setRotation`, `setScale`, and `setVisible`.
- Statistics through `nx.stats.snapshot()`.
- Minimal public-API demo with a shadowed PBR studio scene, pause/resume, dispose, fallback note, backend badge, live statistics, and error overlay.
- Unit tests for errors, events, resources, validation, statistics, scenes, cameras, lights, objects, concurrent disposal, and runtime error reporting.
- Browser tests for WebGPU rendering, forced WebGL2, automatic WebGL2 fallback, resize on both backends, cast shadows, pause/resume, disposal, resource counts, non-blank pixels, and console errors.
- A `prepack` build so `npm pack` always includes a fresh library build.

### Not included yet

- Asset loading, textures, material library, model formats, and environment maps.
- Post-processing and the Phase 2 render pipeline.
- Quality presets, physics, input, audio, and game systems.
- Additional geometry types and camera controls.
