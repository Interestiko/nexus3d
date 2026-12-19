# Nexus3D Known Limitations

Version 1.0.0. This page collects the supported scope and known limits of Nexus3D. It matches the behavior tested for this release. If a limit below blocks a feature, implement the missing part in game code or contact the package owner before planning around it.

## Package and environment

- **ESM only.** The package has no CommonJS build. Use `import` syntax and a bundler or modern browser.
- **Browser runtime.** The engine needs a DOM canvas, WebGPU or WebGL2, and a browser animation frame clock. Importing the package in Node.js works for tooling and type checks, but `createNexus()` needs a browser.
- **Tooling needs Node.js 20.19 or newer.** Tested with Node 24.13.0, Vite 8.4.4, and TypeScript 7.0.2.
- **Three.js range.** Requires the peer `three >=0.187.0 <0.188.0`. Other Three.js versions are not tested.
- **Rapier range.** `nexus3d/physics` requires the optional peer `@dimforge/rapier3d-compat >=0.12.0 <0.13.0` and WebAssembly support.
- **Backend and browser coverage.** Tested on Windows 11 with Chrome 158.0.8127.108 on an NVIDIA GeForce RTX 5070 Ti (real WebGPU and WebGL2 fallback). Firefox, Safari, mobile browsers, and other GPUs or drivers are not verified. WebGL1 is not supported.
- **Backend differences.** WebGPU and WebGL2 render different pixels. Some effects use a different implementation or a fallback on WebGL2. Treat images from different backends as visual equivalents, not identical output.
- **Rapier install footprint.** The core entry point never imports Rapier and a core-only browser bundle contains no Rapier code. However, `@types/three` is a regular dependency (it provides Three.js type declarations) and declares `@dimforge/rapier3d-compat` as a dependency. npm can therefore place Rapier code in `node_modules` and download it during install even when the game does not use physics. Keep Rapier out of core bundles with static imports of `nexus3d` only.
- **License.** `package.json` declares `UNLICENSED` and the README states "All rights reserved." No open-source license is granted. Redistribution or public npm publication needs the owner's decision first.
- **Publishing.** Version 1.0.0 is built and verified locally. It is not published to the npm registry by this release step.

## Scenes, cameras, lights, and objects

- Scene object geometry is limited to **box, sphere, and plane**. Use glTF/GLB assets or custom Three.js materials for other shapes. A public custom geometry handle does not exist.
- **Cameras are perspective only.** There is no orthographic camera API. A scene renders one active camera at a time.
- **Light types:** ambient, hemisphere, directional, point, and spot. Rect-area lights are not provided. Shadow cost rises with the number of shadow-casting directional lights and their shadow map sizes.
- **Scene object transforms** are set with `setPosition`, `setRotation`, and `setScale`. There is no public per-object hierarchy builder; `instance.object` exposes the Three.js group for advanced access to asset instances only.
- **Particles** are a small built-in effect type with limited options (count, size, speed, spread, height, opacity, blending); they are not a general particle editor.

## Scene intelligence

- **Schema version:** scene documents support schema version `1` only. Unknown or missing versions report `invalid-document`; there are no migration helpers between schema versions.
- **Not embedded:** scene documents reference image textures and assets by URL. Deserialization reloads them through the texture and asset managers, so the URLs must stay reachable and unchanged; binaries are not embedded in the document. Procedural textures are regenerated from their stored options.
- **Custom materials are external:** custom Three.js materials serialize only kind, type, and name. Pass handles with `options.materials` on deserialization; their GPU state and internal uniforms are not stored.
- **Worlds are not serialized:** world terrain, weather, batching, and other world attachments are omitted from documents. Validation reports a `world-not-serialized` warning, and `scene.inspect().worldAttachmentCount` reports how many attachments exist. Recreate worlds in game code after loading.
- **Asset instances:** only the asset reference and instance-level pose, shadow flags, visibility, and the active animation clip name are stored. Mutable animation time, mixer state, scene-graph edits made through `instance.object`, and non-public template state are not restored. Asset URLs must be reloaded.
- **Partial changes are limited:** `scene.apply()` covers background, environment, rendering settings, objects (add, update, material replacement, duplicate, remove), lights (add, update, remove), and cameras (update, setActive). Particle systems, LOD groups, asset instances, asset loading, and resource table edits have no change operations; use the corresponding managers. Removing an object owned by a LOD group is rejected until the LOD group is disposed.
- **Runtime ids:** document ids are document-local and deterministic (`object-1`, `material-1`, and so on); runtime handle ids change on every deserialize. `scene.apply()` uses runtime ids, not document ids.
- **Engine-global rendering:** tone mapping and pipeline settings in a document are engine-wide. Deserializing a document with `rendering: true` changes the engine settings for every scene; pass `rendering: false` to leave them unchanged.
- **Validation scope:** validation checks document structure, field ranges, duplicate ids, references, and external material state. It does not check that asset or texture URLs respond, that geometry is visually correct, or that LOD switching looks right.
- **Serialization preconditions:** `scene.serialize()` throws `SCENE_DISPOSED` on a disposed scene and `DISPOSED` when a referenced texture or material was disposed after being added. Disposed resources make `scene.validate()` and `scene.inspect()` report `disposed-resource` issues.
- **Metadata-only asset scan:** `resources.assets` lists assets referenced by live instances; loading the same URL through the shared cache creates one resource entry per URL.

## Asset intelligence

- **Snapshots, not events:** `nx.registry` is rebuilt on every call from current engine resources. It has no subscription or change feed, and it does not store state across engines or reloads.
- **Dependency coverage:** registry edges cover built-in material texture slots, material-to-shader links, material presets, scene geometry to materials, model assets to their material handles, environment lighting to its preset or texture, and lighting preset definitions to environment presets. Asset-internal texture usage, scene cameras and lights, and custom material internals are not dependency edges. Model entries list the ids of scenes with live instances in `metadata.sceneIds`, but there is no scene-to-model dependency edge.
- **Validation is structural:** `nx.registry.validate()` checks missing dependency targets, disposed references, failed model loads, and exact-URL duplicates among live textures and separate live model templates. It does not fetch or repair assets, check URLs for reachability, hash file content, or validate scene documents (use `scene.validate()` for that).
- **Duplicate warnings are URL-based:** two live textures with the same exact URL or two separate live model templates with the same exact URL produce one `duplicate-asset` warning each. Different URLs that serve identical bytes are not detected. Multiple handles sharing one asset template are grouped into one model entry.
- **Failed load retention:** failed model loads are remembered per cache key and failed texture loads per URL until a later load for the same URL or cache key starts or succeeds, or the engine is disposed. Pending entries exist only while a load is active. Aborted and disposed-engine loads do not create missing entries. Texture loads have a single `load` phase; model loads report `download` and `parse` phases.
- **First material finding only:** `nx.materials.validate()` reports one issue for the first invalid option. It checks option values and texture ownership and disposal, not shader compilation, backend feature support, or custom Three.js materials.
- **Preset scope:** the new material presets are parameter-only surfaces with no textures and use only supported material fields. Material validation and preset metadata are not a shader or asset authoring system.
- **Lighting presets are definitions:** `LIGHTING_PRESETS` entries are frozen plain option records. They are not auto-applied, not tracked as scene resources, and not owned handles. Fog, post-processing, and exposure are not included.
- **Registry entries for geometry:** the catalog lists the three built-in geometry shapes, and live scene objects add runtime geometry entries. There is no API to register custom geometry assets or external models that were not loaded through `nx.assets`.
- **Disposed custom materials:** after `nx.materials.disposeCustom()`, the library removes the handle from its live list. If a scene object still binds it, the registry synthesizes a disposed material entry and shader entry so validation can report the dangling scene reference.

## Materials, textures, and effects

- **Procedural textures** are checker, gradient, noise, and normal maps, with a maximum size of 1024 pixels per side. Loaded textures come from URLs. Procedural canvas/video texture sources are not exposed.
- **Custom materials:** a Three.js material passed to `nx.materials.createCustom()` is supported for MeshBasic, MeshLambert, MeshPhong, MeshStandard, MeshPhysical, MeshToon, MeshNormal, and MeshMatcap materials, and for TSL node materials. Other classes, including GLSL `ShaderMaterial` and `RawShaderMaterial`, are not supported by the node-based WebGPURenderer; `nx.materials.compile()` reports them as unsupported.
- **Screen-space effects are approximations.** AO, SSR, GI, volumetric fog, and depth of field use depth and screen data. They are not ray traced and do not replace baked lighting or lightmaps. Some effects depend on backend features; check `nx.pipeline.snapshot()` and the compile report for active fallbacks.
- **Effect fallback limits.** When a WebGPU feature is missing (for example `rg11b10ufloat-renderable` for GI), the effect can use a lower-cost fallback or report itself inactive. A fallback looks simpler than the primary implementation. Color grading fallback skips the saturation stage.
- **Renderer statistics with effects.** When the post-processing pipeline is active, the renderer's draw-call and triangle counters count only the final fullscreen pass. Use `world.measure()` or scene content counts for world statistics; `nx.stats.snapshot().memory` stays reliable.
- **Tone mapping** modes are `aces` (default), `agx`, `neutral`, and `none`. Custom tone mapping curves are not provided.

## Assets and animations

- **Formats:** glTF 2.0 (`.gltf`) and binary glTF (`.glb`) only. FBX, OBJ, USD, and other formats are not supported.
- **Compressed assets:** Draco, KTX2, and Meshopt decoding require the deocder files in the game's public folder and a correct `decoderPath`. The package does not bundle decoder binaries or download them at runtime.
- **Load options:** cache keys, headers, progress, and `AbortSignal` are supported. Streaming LOD, texture transcoding policy, and GPU texture compression selection are not exposed.
- **Procedural animation tracks** cover position, rotation, scale, and visibility. Morph weights, material animation, and direct skeletal bone control are not exposed. Asset skeletal clips play through the asset instance mixer. Do not mix asset instance clip playback and an asset animation player on one instance.
- **Asset mutation:** loaded asset templates share materials and geometries between instances. Per-instance material replacement is not part of the public API; clone in game code with advanced access to `instance.object` if needed.

## Outdoor worlds

- **Style and scale:** the World module is a low-poly procedural style. Default terrain is 96 meters square, with `size` from 32 to 160 and 24-meter sectors. It is not designed for open-world games with kilometer-scale terrain.
- **Terrain detail:** height and vegetation come from a seeded procedural generator with one height scale, hill amount, and density. Hand-painted heightmaps and authored biome masks are not supported.
- **Weather:** six presets (`clear`, `cloudy`, `fog`, `rain`, `storm`, `snow`) with a global transition. There are no local weather volumes, lightning physics, or wetness simulation on custom materials.
- **Culling:** frustum culling is automatic; occlusion culling uses user-registered occluder boxes. Occlusion is not automatic from arbitrary meshes.
- **Streaming and memory:** sectors load and unload around the camera at discrete 24-meter cells and each sector rebuilds geometry when streaming changes. Sector transitions can hitch on slow devices. The showcase's low-poly assets and sector counts were measured on named hardware only.
- **Colliders:** terrain, water, vegetation, and props do not create physics colliders automatically. Use `world.terrain.heightAt()` or create your own geometry for physics.
- **Persistence:** there is no world save, snapshot restore, or deterministic replay serialization. Snapshots and measurements are read-only views.
- **Combining with studio scenes:** a world writes scene lighting, fog, environment, and sky state. `world.dispose()` restores the previous environment and fog. Do not run two worlds on the same scene at once.

## Physics

- **Entry point:** physics is a separate ESM entry (`nexus3d/physics`) that loads Rapier WebAssembly. It requires the optional peer package.
- **Shapes:** box, sphere, capsule, cylinder, cone, and trimesh. Convex hulls, heightfields, and compound authoring helpers beyond adding multiple colliders to a body are not exposed.
- **Joints:** fixed, revolute, prismatic, spherical, rope, and spring joint types with optional motors and limits. Ragdoll builders and breakable joints are not provided.
- **Controllers:** there is no built-in character controller, vehicle controller, or pathfinding. Build these in game code from bodies, velocity control, and queries.
- **World queries** return arrays and plain records. Collision event callbacks are not provided; use `queryPoint`, `raycast`, `shapeCast`, or body velocity checks each frame.
- **Terrain and assets:** no automatic collider generation. Trimesh colliders are built from vertex and index arrays that the game provides.
- **Timestep:** physics advances on a fixed step with a maximum substep count. Very long stalls drop simulation time instead of catching up without limit.

## Performance

- **Budgets are advisory.** A `budget` event reports a violation. Only the memory budget triggers an automatic trim of asset caches and pool free lists. Frame and draw-call budgets do not change scene content.
- **Adaptive quality** changes the quality preset and dynamic resolution changes render scale inside configured limits. It does not add or remove game objects, lower texture resolution, or disable user effects.
- **Warm-up** compiles the live materials and pipeline present when called. Materials created after warm-up compile on first use.
- **LOD and batching** are manual. Scene LOD groups switch visibility; world batching merges provided part lists per level. There is no automatic mesh decimation.
- **Pools** hold items in memory. Bound them with `maxSize` and trim with `trimMemory()` or `pools.trimAll()`.
- **Measurements** in [PERFORMANCE.md](PERFORMANCE.md) were recorded on the named hardware and browser. Results on other devices will differ.
- **Monitoring metrics distinguish measurements from estimates.** Frame timing, CPU wall time, renderer counters, scene counts, and asset cache bytes are measured. Renderer memory, texture memory, geometry memory, pool bytes, and total memory are estimates; their `source` field describes the formula. Geometry memory is unavailable when no scene is selected. Draw calls and triangles include scene, shadow, and post-effect passes from the last rendered frame. Texture memory and the large-texture check cover textures created through `nx.textures`; asset-owned textures and render targets are not included. World culling state is read from worlds attached to the selected scene; disabled frustum or occlusion culling produces `unnecessary-object-rendering`.
- **GPU timing is optional and backend-dependent.** `NexusOptions.gpuTiming` defaults to `false`. WebGPU needs the device `timestamp-query` feature and WebGL2 needs `EXT_disjoint_timer_query_webgl2`. Unsupported devices report `available: false` with a reason; no error is thrown. GPU time is a single resolved timestamp sample, not a per-pass breakdown.
- **Analysis is advisory and read-only.** `nx.performance.analyze()` detects the documented bottleneck codes and returns suggestions with `automatic: false`. It never changes quality, effects, render scale, scene content, or resources. Thresholds are heuristics; tune them for the target hardware. Repeated-object detection uses scene inspection and excludes hidden and LOD-managed objects. Single-use material detection counts visible objects only.
- **Benchmark scenarios are fixed.** `nexus3d benchmark` runs four built-in browser workloads, not arbitrary project scenes. The `shader-effects` workload enables ambient occlusion, volumetric fog, bloom, and color grading at high quality. Results depend on browser, GPU, driver, viewport, and headless frame pacing. Use `monitor()` and `analyze()` in the app for project-specific scenes.
- **Visual regression references are hardware- and backend-specific.** `nexus3d qa` compares 480 x 360 frames with thresholds `pixelDifference: 12`, `maxChangedRatio: 0.03`, and `maxMeanDifference: 3`. Committed references in `qa/references` were generated with Chrome 158 on Windows 11 for WebGL2 and WebGPU. Other GPUs, drivers, browser versions, and color-management settings can exceed the thresholds; regenerate references for the target backend with `--update-references`, inspect the images, and commit them with the manifest. The QA scenes are fixed built-in scenes, not project scenes.

## Showcase and capture

- The showcase page (`/final.html`) and its CC0 assets are repository demos, not package exports. The npm package ships the engine and the asset license manifest.
- Capture mode is fixed at 1280 x 720 CSS and drawing-buffer pixels with pixel ratio 1 and no supersampling. Time-dependent effects are frozen.
- Pixels can differ across WebGPU, WebGL2, GPUs, and drivers. Fresh loads are usually byte-identical, but GPU rounding under different load can change a pixel by one 8-bit level; this is usually one or two pixels and was once 85 pixels on WebGL2 during the 1.0.0 audit. The browser test gate allows at most two changed pixels at one level. Button-entered capture is pixel-identical within one session.
- Showcase assets are 1k resolution only, with no higher-resolution tier.

## Developer tooling

- **CLI location and scope.** The developer CLI is built from internal `src/cli/` sources to `dist/cli.js` (plus dynamic chunks in `dist/`). It adds no public exports to `nexus3d` or `nexus3d/physics`; `nexus3d-api.json` is the generated metadata for the engine API, including the Phase E performance types and methods, and is unchanged by Phase F. The package `files` list includes `dist`, `qa/references`, and `docs`, so the CLI binary, browser harnesses, visual baselines, and this documentation are packed. The package is not yet published to the npm registry; in the repository, use `node dist/cli.js` or `npm run --silent cli -- <args>` after `npm run build:lib` (`--silent` keeps npm's banner out of stdout for JSON output).
- **Benchmark needs a browser toolchain.** `nexus3d benchmark` requires a built engine with `dist/benchmark-harness.js`, the `three` peer, Playwright (`@playwright/test` or `playwright`), and Chrome or Playwright Chromium. A clean project without Playwright reports `CLI_BENCHMARK_UNAVAILABLE` (exit `1`); `--list` works without any of these. `--backend webgpu` fails with `CLI_BENCHMARK_FAILED` when the engine falls back to WebGL2. The command serves the engine and `three` files from a temporary local HTTP server on `127.0.0.1` and closes it after the run.
- **QA needs a browser toolchain and fixed scenes.** `nexus3d qa` requires a built engine with `dist/qa-harness.js`, the `three` peer, Playwright, and Chrome or Playwright Chromium. A clean project without Playwright reports `CLI_QA_UNAVAILABLE` (exit `1`) and still writes the unavailable report; `--list` works without these requirements. The 27 tests cover built-in scenes through the public API and do not test project scenes. Device-loss recovery is verified by engine recreation, not in-place recovery. Visual references are per backend and depend on browser, GPU, driver, and color management, so thresholds tolerate small differences only. Browser console and page errors are report warnings, not CLI diagnostics. Structured unit and browser test reports are written to `test-results/unit-report.json` and `test-results/browser-report.json` by the repository test runners.
- **Static project checks only.** `nexus3d validate` and `nexus3d inspect project` scan configured source files (default `src`) with a static scanner that masks comments and strings, recognizes literal import/re-export/side-effect/dynamic-import/`require` specifiers, and checks subpaths and names against `nexus3d-api.json`. The scanner does not typecheck, execute project code, follow project imports, resolve aliases or variables, or evaluate dynamic specifier expressions. Only `nexus3d` specifiers are checked.
- **Peer checks read installed packages.** Peer checks look at installed `node_modules` packages (in the project or engine directory) and compare their versions with the engine API metadata ranges. `doctor` reports warnings for missing build files and for a missing build command; validation warnings do not fail commands. Optional peers are enforced only for runtime imports of `nexus3d/physics`; type-only imports do not need the optional peer.
- **Scene validation uses the bundled validator.** `validate scene` and `inspect scene` load the scene validator bundled in the CLI package version; they do not load a validator from the project `node_modules`. The scene validator chunk imports the `three` peer. If `three` cannot be loaded, scene commands report `CLI_SCENE_VALIDATOR_UNAVAILABLE` and exit `1`; `validate project` keeps earlier diagnostics and marks configured scenes as unvalidated (`validation: null`), and `generate scene` writes no file. The scene schema is version `1` only; there is no migration helper.
- **Structural asset checks only.** Asset validation checks glTF/GLB container structure, glTF 2.0 version, required extension names against the supported list, local buffer/image existence and declared buffer sizes, image header signatures and extension agreement, and PNG dimensions. It does not validate every glTF field, decode compressed geometry or textures, decode complete images, fetch remote URLs, or judge visual output. Remote and data URIs are not fetched or checked. Unsupported extensions in scanned asset directories are ignored; an explicitly configured unsupported file is an error.
- **Project config is fixed schema 1.0.** `nexus3d.config.json` accepts only `schemaVersion`, `entry`, `source`, `scenes`, `assets`, and `build.command`; unknown fields and duplicate or escaping paths are errors. There are no environment or per-command overrides, no watch mode, and no interactive prompts.
- **Build command is user-provided.** `nexus3d build` runs a shell command from configuration or `npm run build`; it does not bundle, typecheck, or render the project. A non-zero child exit code becomes CLI exit code `1` with `CLI_BUILD_FAILED` and the child code in JSON `data.exitCode`.
- **Generated scenes are templates.** `nexus3d generate scene` supports only `minimal` and `lit`, writes schema version `1` documents, and validates them with the scene validator before writing. There is no general scene authoring or editing command.
- **CLI environment.** Tested on Windows 11 with Node.js 24.13.0 and Chrome 158. The CLI uses Node.js built-ins and has no runtime dependency beyond the package pieces; `doctor` compares the running Node.js version with `compatibility.node` (`>=20.19`). JSON envelope schema `1.0` is the stable machine format; human text can change.

## Scope outside the library

Nexus3D does not provide input handling, audio, UI widgets, networking, save systems, a level editor, asset importers, collision generation, game rules, or AI/pathfinding. Add these in the game project. See [GAME_INTEGRATION.md](GAME_INTEGRATION.md) for the recommended boundary.
