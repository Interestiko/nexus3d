# Nexus3D

Nexus3D is an AI-friendly 3D rendering library built on Three.js. It provides one typed engine with WebGPU preferred and WebGL2 fallback, scenes, cameras, lights, materials, textures, post-processing, glTF/GLB assets, animations, outdoor streaming worlds, and an optional Rapier physics adapter.

The package is ESM-only and requires `three >=0.187.0 <0.188.0`. Physics needs the optional peer `@dimforge/rapier3d-compat >=0.12.0 <0.13.0`. The `nexus3d` entry point never imports Rapier, and a core-only browser bundle contains no Rapier code. The `@types/three` dependency still declares a Rapier package dependency, so npm can install Rapier code into `node_modules` even when an app does not use physics. See [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Install

The package is not on the npm registry yet. Install it directly from GitHub at `https://github.com/Interestiko/nexus3d`:

```bash
npm install "git+https://github.com/Interestiko/nexus3d.git" three@^0.187.0
# Only for apps that use physics:
npm install @dimforge/rapier3d-compat@^0.12.0
```

The existing tag `v1.0.0` is the original 1.0.0 release and predates Phases A–H (the developer CLI, MCP server, QA toolchain, scene and asset intelligence, and AI documentation). Do not pin that tag to get the current code. Until a new release tag is created, install the default branch or pin a commit on `main`, for example `npm install "git+https://github.com/Interestiko/nexus3d.git#<full-commit-hash>" three@^0.187.0`. npm clones the repository and runs the package `prepare` script, which builds `dist/` with the pinned development tools. The app then imports `nexus3d` and `nexus3d/physics` like a registry package. The installing machine needs Git and npm registry access. npm uses your Git credentials over HTTPS; with SSH keys you can use `git+ssh://git@github.com/Interestiko/nexus3d.git` instead.

After the package is published to the npm registry, use `npm install nexus3d three`.

The install gate checks the packed dependency metadata: `nexus3d` has one regular dependency (`@types/three`), requires `three` as a peer, and marks Rapier as an optional peer. `@dimforge/rapier3d-compat` is the only peer an app must add for physics.

## Quick start

```ts
// excerpt: docs/examples/minimal.ts lines 18-30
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

The canvas needs a visible CSS size. `autoResize` is `true` by default. Continue the scene setup and event wiring in [`docs/examples/minimal.ts`](docs/examples/minimal.ts), or start from the complete app in [`docs/examples/guide-app/main.ts`](docs/examples/guide-app/main.ts).

## Documentation

| Document | Content |
| --- | --- |
| [docs/ai/AI_GUIDE.md](docs/ai/AI_GUIDE.md) | AI documentation set: architecture guide, rules, workflow, tested API examples, project integration, scene format, diagnostics, performance guide, and MCP integration. |
| [AI_USAGE.md](AI_USAGE.md) | Complete guide for AI agents, a full working app built from the documentation, rules, pitfalls, and a delivery checklist. |
| [docs/GAME_INTEGRATION.md](docs/GAME_INTEGRATION.md) | Reusable guide for adding Nexus3D to a game project: boundaries, architecture, loop, physics, cleanup, testing, and the compiled game shell. |
| [docs/CLI.md](docs/CLI.md) | Developer CLI: `doctor`, `inspect`, `validate`, `generate scene`, `build`, `benchmark`, `qa`, and `mcp` commands, configuration, JSON output, and diagnostics. |
| [docs/MCP.md](docs/MCP.md) | MCP server: client configuration, stdio JSON-RPC protocol, 9 tools, 13 resources, safe scene modification, the compiled client example, and limits. |
| [docs/SHADERS.md](docs/SHADERS.md) | Shader model: built-in materials, TSL `NodeMaterial` custom materials, supported Three.js material classes, compilation and cache, GLSL limits, and warm-up. |
| [docs/QA.md](docs/QA.md) | Quality assurance: rendering, backend, shader, and visual regression tests, reference frames, thresholds, automated reports, and structured test reporters. |
| [docs/LIMITATIONS.md](docs/LIMITATIONS.md) | Consolidated known limits: package, backends, scenes, effects, assets, worlds, physics, performance, showcase, and scope. |
| [docs/RELEASE.md](docs/RELEASE.md) | Version 1.0.0 release criteria, 10-phase gate verification, audit fixes, install gate evidence, and license note. |
| [docs/API.md](docs/API.md) | Full API reference: every public export with a description, example link, signatures, options, defaults, and behavior. |
| [docs/RECIPES.md](docs/RECIPES.md) | Task recipes extracted from compiled examples. |
| [docs/ERRORS.md](docs/ERRORS.md) | Error catalog: every `NexusErrorCode` with cause, path, and fix. |
| [docs/PERFORMANCE.md](docs/PERFORMANCE.md) | Performance guide: budgets, adaptive quality, dynamic resolution, warm-up, LOD, pools, monitoring, bottleneck analysis, benchmark command, soak results, and measurements on named hardware. |
| [docs/SHOWCASE.md](docs/SHOWCASE.md) | Showcases: the four-scene final capture showcase and the five-mode high-fidelity showcase, controls, license manifest, and known limits. |
| [docs/examples/](docs/examples/) | Compiled TypeScript examples and the guide app. |
| [CHANGELOG.md](CHANGELOG.md) | Release history. |

Documentation code blocks are tied to compiled files under `docs/examples/`. Unit tests check that every public export has a reference entry and an example, that every error code has a cause and fix, that marked code blocks still match their source files, that every local Markdown link and heading anchor resolves, that the `docs/ai/` set is complete, and that package metadata and `AGENTS.md` are shipped.

## AI documentation and distribution (Phase H)

Phase H completes the AI documentation and distribution layer. It adds no public API changes and no version bump.

- **Complete AI documentation:** [`docs/ai/`](docs/ai/AI_GUIDE.md) contains `AI_GUIDE.md`, `AI_RULES.md`, `AI_WORKFLOW.md`, `API_EXAMPLES.md`, `PROJECT_INTEGRATION.md`, `SCENE_FORMAT.md`, `DIAGNOSTICS.md`, `PERFORMANCE_GUIDE.md`, and `MCP_INTEGRATION.md`. Every guide is based on the implementation and tested for links, anchors, and code coverage.
- **Agent instructions:** [`AGENTS.md`](AGENTS.md) now maps the documentation, lists the mandatory development rules, explains the CLI and MCP tools, lists the checks before committing, and keeps the GitHub sync workflow. It is packed into the npm package.
- **Updated references and examples:** [docs/API.md](docs/API.md) links the AI guides and documents the internal developer tooling. The new compiled example [`docs/examples/ai-workflow.ts`](docs/examples/ai-workflow.ts) walks through capabilities, diagnostics, presets, scene documents, changes, the registry, warm-up, and performance with public APIs. A browser test ([`tests/browser/ai-workflow.spec.ts`](tests/browser/ai-workflow.spec.ts)) runs the example end to end through [`demo/ai-workflow-fixture.html`](demo/ai-workflow-fixture.html) on WebGPU when available and on WebGL2 with WebGPU unavailable.
- **NPM package metadata:** `package.json` declares the GitHub repository, homepage, and issue tracker, adds `mcp` and `ai-agents` keywords, and packs `AGENTS.md` together with `docs/` (including `docs/ai/`). The install gate checks these files and fields in clean projects.
- **GitHub distribution:** install instructions now use the real repository URL `https://github.com/Interestiko/nexus3d`. They state that the existing tag `v1.0.0` predates Phases A–H, so current installs use the default branch or a pinned commit on `main` until a new release tag exists. The package is still not published to the npm registry and remains `UNLICENSED`.

## What is in version 1.0.0

- **Production release:** independent audit of all 10 phases, public APIs, both backends, memory and cleanup, a demanding reference scene, the four-scene showcase, documentation, and clean-project installation. Fixes include strict `renderFrame()` delta validation, explicit `default` export conditions, strict `NodeNext` and `Bundler` clean-project type checks, a separate physics install check, and documented dependency and license limits.
- **Game integration guide:** `docs/GAME_INTEGRATION.md` and the compiled starter `docs/examples/game-shell.ts` cover the engine/game boundary, loop, input, optional physics and asset prop, manual stepping, cleanup, and an error formatter.
- **Known limitations:** `docs/LIMITATIONS.md` collects the supported scope and limits in one place, and `docs/RELEASE.md` records the audit and release evidence.
- **Final showcase:** `/final.html` with four complete scenes (realistic interior, outdoor landscape, sci-fi bay, material gallery), shared quality, camera preset, orbit and eight-effect controls, landscape weather and time controls, and live metrics.
- **High-fidelity showcase (unreleased):** `/fidelity.html` with five modes (furniture close-up, animated crank mechanism, original creature, laboratory environment, material laboratory), built on the public modeling, character, environment, surface, and layered material APIs. Automated browser tests run on WebGPU and WebGL2.
- **Fixed capture mode:** `Capture mode` locks the active preset at 1280 × 720, hides the page chrome, disables particles and live motion, rebuilds the landscape world, and freezes shader time. `?capture=1&scene=…&quality=…&view=…&backend=webgl2&time=…&weather=…` produces repeatable PNG images across fresh loads on the same browser, backend, and GPU. Fresh loads are usually byte-identical; the browser test allows at most two pixels differing by one 8-bit level for rare GPU rounding. `Save PNG` downloads the frame.
- **CC0 assets and manifest:** nine Poly Haven 1k models, six Poly Haven texture sets, three original generated GLB models (shuttle, reactor, sailboat) from `scripts/generate-showcase-models.mjs`, and procedural geometry. The full license manifest is in [`demo/showcase-assets/LICENSES.md`](demo/showcase-assets/LICENSES.md).
- **Local install gate:** `npm run test:install` packs the package, checks its dependency metadata, installs it offline into two clean temporary projects with local peer tarballs, typechecks with `NodeNext` and `Bundler` (strict, `skipLibCheck: false`), builds a core-only app and a physics app, verifies the core bundle has no Rapier code, and renders both in Chrome on WebGPU and WebGL2.
- **Engine:** `createNexus()` with WebGPU and WebGL2 backends, resize handling, events, statistics, tone mapping, and deterministic disposal.
- **Scene model:** scenes, cameras, five light types, geometry objects, environment lighting, and particle systems.
- **Textures and materials:** procedural and loaded textures, built-in PBR/glass/subsurface materials, custom Three.js materials, shader compilation reports, and `disposeCustom()`.
- **Render pipeline:** quality presets, AO, SSR, GI, fog, bloom, depth of field, color grading, anti-aliasing, per-effect fallbacks, and cost measurement.
- **Assets:** glTF and GLB loading with Draco, KTX2, and Meshopt support, caching, progress, cancellation, validation, instancing, and disposal.
- **Animations:** procedural clips, keyframe tracks, events, weighted players, cross-fades, and glTF clip playback.
- **Worlds:** sky and blended weather, terrain, vegetation, water, sector streaming, frustum and occlusion culling, instancing, and batching with per-batch LOD levels.
- **Performance:** frame, draw-call, triangle, and memory budgets with `budget` events; adaptive quality and dynamic resolution with hysteresis, consecutive-frame counters, and cooldowns; shader warm-up; memory trims; bounded object pools; scene LOD groups; and a soak-tested memory model.
- **Physics:** separate `nexus3d/physics` entry point with bodies, colliders, joints, queries, fixed timesteps, interpolation, and cleanup.
- **Errors:** one `NexusError` type with stable codes, full option paths, hints, and optional causes.

### API changes in 1.0.0

- No public export was removed or renamed from 0.10.0. At the 1.0.0 release, all 224 public exports were unchanged; later upgrades added exports, so the current package has 454 documented exports in `nexus3d-api.json`.
- `nx.renderFrame(deltaSeconds)` now validates `deltaSeconds` as a finite number of 0 or more and throws `INVALID_OPTION` with path `renderFrame.deltaSeconds` for other values. The default `0` and all previous valid calls are unchanged.
- Package exports add an explicit `default` condition that points to the same file as `import`. The `types` and `import` conditions are unchanged.

### API changes in 0.10.0

- No public API changes. The `nexus3d` and `nexus3d/physics` exports are unchanged from 0.9.0. The showcase automation handle `window.__nexusShowcaseFinal` belongs to the demo page, not the package.

### API changes in 0.9.0

- `Nexus` exposes `performance` (`PerformanceApi`) with `configure()`, `snapshot()`, `warmUp()`, `trimMemory()`, `resetStats()`, and `pools`.
- `NexusOptions.performance` accepts `budget`, `adaptive`, and `dynamicResolution` sections.
- New engine events: `budget` and `qualitychange`.
- `NexusScene` exposes `lods` (`LodManagerApi`) with `add()`, `list()`, and `snapshot()`; `NexusLod` handles switch object visibility by camera distance.
- `BatchOptions` accepts `lod` (`BatchLodLevel[]`) and `lodHysteresis`; `NexusBatch` and `BatchState` add `levelCount` and `activeLevel`; `BatchingState` adds `lodBatches`.
- `nx.renderFrame()` updates scene LOD groups and samples performance after rendering.

### API changes in 0.8.0

- `weather.set(type, options?)` is removed. Use `weather.configure({ type, ...options })`.
- `physics.createJoint()` is renamed to `physics.addJoint()`.
- Physics body values `position`, `rotation`, `velocity`, and `angularVelocity` are readonly properties, not methods.
- Physics collider values `friction`, `restitution`, and `density` are readonly properties, not methods. The `set*` methods remain.
- `MaterialLibraryApi.disposeCustom(handle)` replaces the internal `releaseCustom()` and is public for custom material handles.
- `NexusOccluder.setPosition(x, y, z)` and `setSize(x, y, z)` take three numbers like other handles.
- Validation messages include the full option path and hints list accepted enum values; numeric range messages include the received value.
- Every exported declaration and public interface member has TypeScript JSDoc.

## Complete app gate

A new app built only from the documentation is compiled as `docs/examples/guide-app/`. The guide app uses the public `nexus3d` and `nexus3d/physics` imports and the patterns in [AI_USAGE.md](AI_USAGE.md#complete-working-app). It is built by `npm run build:guide` and checked in the browser by `tests/browser/guide-app.spec.ts`: the test opens the built app, waits for the ready state, and verifies rendered frames, animation time, physics movement, the selected backend, and an empty error list.

## Final showcase

`demo/final.html` (built to `/final.html`) is the release showcase. It contains four scenes:

- **Interior** - a 9 × 6.6 × 3.4 m sunlit lounge with a herringbone oak floor, plaster walls, a 3 m window, CC0 Poly Haven furniture, plant and lamp models, procedural art and accessories, and four camera presets.
- **Landscape** - a 96 m procedural island on the World module with a lake, streaming sectors, a generated sailboat, time-of-day (0-24 h) and six weather presets.
- **Sci-fi bay** - a 22 × 24 × 8 m docking bay with a generated shuttle and reactor, CC0 lamps and barrels, crates, consoles, glow strips, and a pulsing reactor light.
- **Material gallery** - eight studio-lit material orbs (parquet wood, clear glass, lava emissive, woven jacquard, brushed gold, iridescent clearcoat, jade subsurface, polished marble) plus a cobalt hero orb.

Every scene has three quality tiers, camera presets, orbit and zoom, and toggles for AO, reflections, indirect lighting, fog, bloom, depth of field, color grading, and anti-aliasing. Capture mode fixes the camera to the active preset, pins the stage at 1280 × 720, hides all controls, and freezes shader time for repeatable images. Full details, the capture URL reference, the license manifest, gate results, and known limits are in [docs/SHOWCASE.md](docs/SHOWCASE.md).

## High-fidelity engine systems

The high-fidelity upgrade adds procedural authoring, character, environment, and validation systems. All access is through the existing engine handle:

- **Procedural surfaces and layered materials:** `nx.textures.createSurface()` generates a coherent PBR map set (color, normal, roughness, metalness, AO, height) for 11 surface families with 10 optional overlay layers (`wear`, `rust`, `dirt`, `scratches`, `wet`, `paint-chips`, `moss`, `cracks`, `fingerprints`, `oxidation`). Grain, pores, veins, weave, caustics, and noise tile without seams. `nx.materials.createLayered()` builds a PBR material directly from a generated surface. See [docs/API.md](docs/API.md#procedural-surfaces-and-layered-materials).
- **Detailed procedural modeling:** `nx.modeling.create()` builds custom models from beveled primitives (`box`, `roundedBox`, `cylinder`, `sphere`, `capsule`, `torus`, `profile`, `lathe`, `tube`, `loft`, `cushion`) and detail helpers (fasteners, panels, pipes, hinges, vents, braces, stitches). `nx.modeling.build(preset)` builds one of 17 presets across four geometry profiles (`standard`, `high`, `ultra`, `cinematic`) that change real geometry, including window, vehicle, and computer electronics workflows. See [docs/API.md](docs/API.md#procedural-modeling).
- **Asset inspection, validation, and optimization:** `nx.assets.inspect(asset)` reports nodes, meshes, materials, textures, clips, skeletons, and bounds. `nx.assets.validate(asset)` returns scored issues with fix suggestions. `await nx.assets.optimize(asset)` computes tangents, optionally welds vertices, merges static meshes, and builds LOD chains. The render pipeline, adaptive quality, and performance budgets accept five presets (`low`, `medium`, `high`, `ultra`, `cinematic`). See [docs/API.md](docs/API.md#assets).
- **Decals and surface detail:** `nx.decals.add()` projects procedural `stain`, `scratch`, `rust`, `dirt`, `fingerprint`, `paint-chips`, `label`, `warning`, and `text` decals or custom textures onto placed objects, with normal offset and polygon offset against z-fighting. See [docs/API.md](docs/API.md#decals-and-surface-detail).
- **Characters and creatures:** `nx.characters.createCharacter()` builds a 23-bone humanoid and `nx.characters.createCreature()` builds original 28-bone or 34-bone skinned creatures, with animation clips, state machines, crossfades, additive overlays, look-at, two-bone IK, root motion, grounding, and secondary motion. See [docs/API.md](docs/API.md#characters-and-creatures).
- **Modular environments:** `nx.environments.build()` assembles eight interior presets from paneled walls, tiled floors, ceiling fixtures, vents, pipework, doors, props, and lights. See [docs/API.md](docs/API.md#environments).
- **Asset quality validation:** `nx.quality.validate()` measures geometry, normals, tangents, UVs, materials, textures, skinning, skin weights, animation clips, LODs, bounds, and category budgets. It also returns visual review guidance because numeric checks cannot judge art. See [docs/API.md](docs/API.md#asset-quality-validation).
- **Reusable asset library:** `nx.library` catalogues the 17 models, 8 environments, 2 characters, and 2 creatures, supports search and filtering, and builds live assets. See [docs/API.md](docs/API.md#reusable-asset-library).
- **Generation adapters:** `nx.generation` is an adapter registry for optional external tools. The built-in `local-library` adapter selects library assets by deterministic keyword matching and is not a machine-learning generator. See [docs/API.md](docs/API.md#generation-adapter-interface).

Generated models, environments, characters, creatures, surface maps, and decals are runtime resources. Scene documents record runtime attachments as a count that is not saved. See [docs/LIMITATIONS.md](docs/LIMITATIONS.md#high-fidelity-systems) for the exact scope.

## High-fidelity showcase

`demo/fidelity.html` (built to `/fidelity.html`) is a five-mode showcase built only on public Nexus3D APIs:

- **Furniture** - executive desk and armchair close-ups with four camera views, plus a projected maker plate and desktop wear decals.
- **Machine** - a preset machine plus a custom crank wheel, connecting rod, and slider that move every frame, with pause and step controls, a door warning sign, data plate, and rust bloom decals.
- **Creature** - a hollow stalker with skeletal clips, patrol locomotion, turning, head look-at, secondary motion, and state buttons.
- **Environment** - a laboratory interior with modular walls, floor tiles, fixtures, doors, props, a lighting toggle, wall signage decals, and floor wear decals.
- **Materials** - twelve layered surface samples (metal, painted steel, rust, stone, wood, concrete, fabric, plastic, glass, organic, water, soil) with close-up views and overlay layers including cracks, fingerprints, and oxidation.

Quality buttons rebuild the furniture, machine, and environment with more real geometry. The page runs on WebGPU and WebGL2, and accepts `?mode=furniture|machine|creature|environment|materials`, `?view=`, `?quality=`, and `?backend=webgl2`. `tests/browser/fidelity-showcase.spec.ts` covers every mode and the UI controls on both backends. See [docs/SHOWCASE.md](docs/SHOWCASE.md#high-fidelity-showcase).

## Professional realism and premium asset pipeline

The professional upgrade focuses on real asset integration, physically based materials, and imported character animation. All access is through the existing engine handle:

- **Complete asset import:** `nx.assets.load()` keeps hierarchy, submeshes, materials, UV sets, vertex colors, tangents, skins, clips, and textures. `nx.assets.inspect(asset)` reports `extensionsUsed`, `unsupportedExtensions`, `morphTargets`, `uvSets`, `vertexColors`, and `tangents`; `asset.warnings` reports unsupported glTF extensions instead of dropping them silently. Instances expose `morphTargets` and `setMorphTarget()`.
- **Professional PBR materials and textures:** every texture has `settings` and `configure()` for rotation, repeat, offset, anisotropy, mipmaps, and wrap. Materials add bump, height-map parallax, clearcoat, sheen, specular, iridescence, and anisotropy maps and scalars, plus `envMapIntensity`; these are serialized in scene documents. Color maps use sRGB and data maps use linear space. Decals accept 128, 256, or 512 px textures. See [docs/API.md](docs/API.md#texture-settings-and-professional-pbr-maps).
- **Lighting and contact shadows:** `applyLightingPreset(scene, preset)` applies a built-in lighting preset with optional light replacement and environment setup, and lights accept `shadowRadius` for softer shadow edges. The `contactShadows` pipeline effect adds short-range view-space contact darkening toward the first directional light, with an explicit skip fallback.
- **Realistic surfaces:** `createSurface()` and `createLayered()` accept named `variant` and `direction` values across wood, concrete, stone, metal, rust, dirt, fabric, plastic, glass, organic, and water families. Wood contrast and concrete cracks were reduced for natural results at close range. Generated map sizes follow the active quality profile.
- **Imported characters and creatures:** `nx.characters.importAsset()` wraps any loaded skinned glTF/GLB asset and keeps its own skeleton, clips, and morph targets. It supports base clips, named layers, additive overlays, state machines, one-dimensional blend trees, clip animation events, foot placement, procedural secondary motion, look-at, two-bone IK, root motion, pause/resume/speed, `setTime()`, and clean scene disposal. See [docs/API.md](docs/API.md#imported-characters-and-animation).
- **Quality profiles:** `QUALITY_PROFILES` and `nx.quality.applyProfile()` apply `low`, `medium`, `high`, `ultra`, and `cinematic` settings to the render pipeline, shadow map sizes, LOD distance scales, texture generation scale, and automatic character animation update interval.
- **Premium asset library:** `nx.library.register()`, `replace()`, `unregister()`, `instantiate()`, `validate()`, and `dependencies()` manage live-asset and URL entries with previews, licenses, metadata, versions, validation reports, and dependency tracking.
- **Visual benchmark:** `/benchmark.html` (added to the Vite build) presents a desk, chair, industrial machine, 14 realistic material samples, an imported skinned technician GLB, an original horror creature, and an industrial laboratory under controlled lighting. `tests/browser/visual-benchmark.spec.ts` runs on WebGPU and WebGL2 and can capture review screenshots with `VISUAL_BENCHMARK_SHOTS`. See [docs/SHOWCASE.md](docs/SHOWCASE.md#professional-visual-benchmark). The original CC0 benchmark character is generated by `scripts/generate-benchmark-character.mjs`.

## Demo pages

The repository includes demo pages in `demo/`:

- `index.html` - engine showcase and documentation links.
- `showcase.html` - materials, effects, and procedural animation.
- `world.html` - outdoor world, weather, terrain, streaming, culling, instancing, and batching.
- `physics.html` - Rapier bodies, joints, and queries in a live scene.
- `performance.html` - budgets, adaptive quality, dynamic resolution, warm-up, LOD, pools, and live performance telemetry.
- `final.html` - the four-scene final showcase with quality, camera, effect, landscape weather/time, and fixed capture controls.
- `fidelity.html` - the five-mode high-fidelity showcase with furniture, crank mechanism, creature, environment, and material laboratory views.
- `benchmark.html` - the professional visual benchmark with overview, desk, chair, machine, materials, imported character, creature, and laboratory views plus five quality profiles.

Run `npm run dev` and open `http://127.0.0.1:5173/`.

## Developer CLI

The package includes the `nexus3d` developer CLI (`dist/cli.js`, `nexus3d` bin entry). Inspection and validation commands work without a browser, and the CLI has no interactive prompts:

- `nexus3d doctor` checks Node.js, the engine install, API metadata, peers, configuration, imports, and the build command.
- `nexus3d inspect`, `nexus3d inspect api`, and `nexus3d inspect scene` show project, public API, and scene details.
- `nexus3d validate` validates configuration, imports, peers, configured scenes, and configured assets. `nexus3d validate scene <file>` validates one scene document.
- `nexus3d generate scene <file>` writes a valid `minimal` or `lit` scene template.
- `nexus3d build` runs the configured build command or `npm run build`.
- `nexus3d benchmark` runs browser performance scenarios through the engine performance API and reports metrics, bottlenecks, and suggestions. `--list` prints the scenarios without launching a browser.
- `nexus3d qa` runs rendering, backend, shader, and visual regression tests in a browser and writes a report for every run (`qa-report.json` by default). `--list` prints suites, tests, and visual cases without a browser. See [docs/QA.md](docs/QA.md).
- `nexus3d mcp` runs a Model Context Protocol server over stdio for AI clients, exposing Nexus3D API knowledge, scene validation and inspection, diagnostics, performance benchmarks, asset catalogs, scene templates, and safe scene document changes. `--list` prints server details, tools, and resources without reading stdin. See [docs/MCP.md](docs/MCP.md) and the compiled client in [`docs/examples/mcp-client.ts`](docs/examples/mcp-client.ts).

Every command supports `--json` for structured output and `--project <dir>` for a different project root. Commands exit `0` on success, `1` on validation or command failure, and `2` on usage errors. In this repository, run `npm run --silent cli -- doctor` after `npm run build:lib` (`--silent` keeps npm's banner out of stdout so `--json` output stays parseable; `node dist/cli.js doctor` also works). The full command reference, configuration schema, JSON envelope, and diagnostic catalog are in [docs/CLI.md](docs/CLI.md).

## Development

```bash
npm run dev          # Vite dev server for demo pages (127.0.0.1:5173)
npm run typecheck    # strict TypeScript check for src, demo, tests, docs/examples
npm test             # Vitest unit tests, including docs coverage
npm run build        # library, demo, and guide app builds
npm run --silent cli -- doctor # developer CLI from dist/cli.js (run npm run build:lib first)
npm run --silent cli -- benchmark --list # list benchmark scenarios without a browser
npm run --silent cli -- qa --list # list QA suites, tests, and visual cases without a browser
npm run test:browser # Playwright browser tests (Chrome WebGPU and WebGL2)
npm run test:install # clean-project package install gate (offline local tarballs, build, Chrome render)
npm run verify       # typecheck, unit tests, builds, install gate, and browser tests
npm run preview:guide # serve the built guide app on 127.0.0.1:4174
```

GitHub sync: run `npm run github:setup -- "<Name>" "<E-Mail>" "<GitHub-URL or owner/repo>"` once in a fresh checkout with an empty GitHub repository (no README, license, or `.gitignore`). The helper connects `origin`, pushes `main` and the package version tag, and installs a local `post-commit` hook that pushes `main` after every commit. `AGENTS.md` records that finished, verified changes are committed and pushed. See [docs/RELEASE.md](docs/RELEASE.md#github-distribution) for details.

## License

UNLICENSED. All rights reserved.
