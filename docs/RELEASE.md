# Nexus3D 1.0.0 Release Record

Version 1.0.0. Release date: 2026-12-17. Status: verified locally. Not published to the npm registry. Final production audit: 2026-12-19 (see the final audit section below).

This record shows how the 1.0.0 release met its criteria: an independent audit of the 10 completed phases, verification of the public API, both backends, cleanup and memory, demanding scenes, the four-scene showcase, documentation, and clean-project installation, followed by production preparation and fixes.

## Release criteria

| Criterion | Result | Evidence |
| --- | --- | --- |
| All 10 phase gates verified | Pass | Phase gate table below; test files and reruns |
| All public APIs documented and working | Pass | 322 exports (302 core + 20 physics; 224 at the 1.0.0 release) checked by `tests/unit/docs.test.ts` and `api:metadata:check`; strict declarations in clean projects |
| WebGPU and WebGL2 working | Pass | Browser suite on both backends and install gate renders on both |
| Resource cleanup and memory stability | Pass | Disposal unit tests, guide app check, phase 9 soak rerun, install gate disposal checks |
| Performance under demanding scenes | Pass | Benchmark rerun with batching, LOD, dynamic resolution, warm-up, trim, and soak results |
| Clean-project package installation | Pass | Install gate with core and physics projects, offline tarballs, strict `NodeNext` and `Bundler` |
| Four showcase environments verified | Pass | `tests/browser/final-showcase.spec.ts` (9 tests, both backends) and audit contact-sheet review |
| Documentation accurate and examples compile | Pass | `docs.test.ts`, `package.test.ts`, strict typecheck, clean-project types |
| License settled for public distribution | Owner action needed | `package.json` is `UNLICENSED`; README says "All rights reserved." |

## Phase gate verification

Each phase was closed with tests and a gate in `CHANGELOG.md`. For 1.0.0, the gates were re-verified by running the full test suites and builds, re-running the performance benchmark, and repeating the showcase and install checks.

| Phase | Release | Main scope | Verification evidence | Result |
| --- | --- | --- | --- | --- |
| 1 | 0.1.0 | Engine, canvas, WebGPU/WebGL2 backend, scene, cameras, lights, objects, errors, events, statistics | `tests/unit/{errors,events,nexus,resources,scene,stats,validation}.test.ts`; `tests/browser/demo.spec.ts` (render, fallback, resize, shadows, dispose) | Pass |
| 2 | 0.2.0 | Post-processing pipeline, quality presets, bloom, vignette, camera switching | `tests/unit/pipeline.test.ts`; `tests/browser/demo.spec.ts` | Pass |
| 3 | 0.3.0 | Materials, textures, environment presets, tone mapping, custom materials, compile reports | `tests/unit/{materials,textures,environment,toneMapping,nexus}.test.ts`; `tests/browser/phase3.spec.ts`; `tests/browser/demo-phase3.spec.ts` | Pass |
| 4 | 0.4.0 | AO, SSR, GI, volumetric fog, depth of field, color grading, anti-aliasing, fallbacks, particles, cost measurement | `tests/unit/pipeline.test.ts`; `tests/browser/phase4.spec.ts` | Pass |
| 5 | 0.5.0 | glTF/GLB assets, Draco/KTX2/Meshopt, cache, progress, cancellation, instancing, showcase page | `tests/unit/assets.test.ts`; `tests/browser/phase5.spec.ts`; `tests/browser/showcase.spec.ts` | Pass |
| 6 | 0.6.0 | Outdoor worlds: sky, blended weather, terrain, vegetation, water, streaming, sector culling, instancing, batching | `tests/unit/world.test.ts`; `tests/browser/phase6.spec.ts`; `tests/browser/world-demo.spec.ts` | Pass |
| 7 | 0.7.0 | Procedural animations; separate Rapier physics entry with bodies, colliders, joints, queries, fixed step, interpolation | `tests/unit/animations.test.ts`; `tests/unit/physics.test.ts`; `tests/browser/phase7.spec.ts`; `tests/browser/physics-demo.spec.ts`; Rapier isolation check | Pass |
| 8 | 0.8.0 | API reference, error catalog, recipes, AI usage guide, compiled examples, guide app | `tests/unit/docs.test.ts`; `tests/unit/errors.test.ts`; `tests/browser/guide-app.spec.ts`; `npm run build:guide` | Pass |
| 9 | 0.9.0 | Budgets, adaptive quality, dynamic resolution, warm-up, scene and batch LOD, pools, memory trims, soak, benchmark | `tests/unit/performance.test.ts`; `tests/unit/lod.test.ts`; `tests/browser/phase9.spec.ts`; `tests/browser/performance-demo.spec.ts`; benchmark rerun below | Pass |
| 10 | 0.10.0 | Final showcase with four scenes, controls, repeatable capture, CC0 assets and manifest, install gate | `tests/browser/final-showcase.spec.ts` (9 tests); audit contact-sheet review of all four scenes on WebGPU and WebGL2; install gate for core and physics projects | Pass |

## Independent audit findings and fixes

| Confirmed issue | Fix |
| --- | --- |
| `Nexus.renderFrame()` accepted negative, `NaN`, or infinite delta time. With no world attached, the bad value reached animations, statistics, elapsed time, and events. | `renderFrame()` validates `deltaSeconds` as finite and 0 or more, throws `INVALID_OPTION` at path `renderFrame.deltaSeconds`, and keeps valid calls unchanged. Added a unit test and API docs. |
| README and AI_USAGE said only physics apps download Rapier code. This is true for the browser bundle, but `@types/three` declares a Rapier package dependency, so npm can install Rapier code into `node_modules` for core-only apps. | Clarified the difference between browser bundle and npm install footprint in README, AI_USAGE, docs/API, docs/LIMITATIONS, and the integration guide. |
| `exports` for `.` and `./physics` had `types` and `import` only, with no `default` condition. | Added a `default` condition pointing to the same file as `import`, and package tests that check all conditions and files. |
| The install gate used one `Bundler` project with `skipLibCheck: true`, depended directly on all peer and transitive tarballs without asserting the packed manifest, never built or ran a physics app, and did not check Node ESM import resolution. | Rebuilt the gate with core and physics projects, strict `NodeNext` and `Bundler` type checks, packed manifest assertions, Node ESM import checks, core-bundle Rapier scan, physics-bundle Rapier presence, four Chrome renders, physics fall verification, and disposal checks. |
| Known limitations were spread across README, API, PERFORMANCE, SHOWCASE, and AI_USAGE, with gaps such as format, camera, effect, and scope limits. | Added `docs/LIMITATIONS.md` and linked it from README, AI_USAGE, API, RELEASE, and the integration guide. |
| No reusable integration guide or starter shell existed for independent games. | Added `docs/GAME_INTEGRATION.md` and compiled `docs/examples/game-shell.ts`, included in the docs test and the package. |
| Version references still said 0.10.0 or framed the performance guide as the current release; Phase 9 measurements were not labeled historical. | Updated README, AI_USAGE, API, PERFORMANCE, and SHOWCASE for 1.0.0; labeled Phase 9 numbers as historical and recorded the fresh benchmark run here. |
| The new game shell's `step()` set the phase to `paused` before calling game sync, which returned early unless the phase was `playing`. Manual steps rendered frames without moving the player or physics. The rendered player also started at a different height than its physics body. | Decoupled game sync from loop phase, aligned the player and body start pose at y = 0.5, and added `tests/browser/game-shell.spec.ts` with `demo/game-shell-fixture.html`. The test loads the compiled shell on WebGPU and WebGL2 and checks manual stepping moves the physics player, live loop start, pause, and resume, and idempotent disposal. |
| The first draft of `docs/GAME_INTEGRATION.md` had API errors: a wrong abort code (`ASSET_CANCELLED`), `decoderPath` described as a load option, disposed worlds described as throwing `SCENE_DISPOSED`, particles described as advanced by `renderFrame()`, an invalid AI_USAGE anchor, and wording that contradicted the shell layout. | Corrected every statement against the source and API reference, fixed the anchor, and added a docs test that resolves every local Markdown link and heading anchor. |
| `tests/unit/package.test.ts` required prebuilt `dist/` files, so `npm test` would fail in a fresh checkout before `npm run build`. | Removed build-output existence checks from the unit test. It now checks export path strings and package metadata; the install gate checks built and packed files after the build. |
| `scripts/verify-install.mjs` contained a dead check on the `files` list length that could never fail. | Replaced it with a non-empty array check. |
| A stale duplicate JSDoc comment sat above `Scene.isOwnedBy()`. | Removed it. |

Audit probes that found no issue:

- No `TODO`, `FIXME`, placeholder, `as any`, TypeScript suppression, or `console` call in `src/`.
- The core entry (`dist/index.js` and its chunk) has no Rapier import or string; `dist/physics.js` imports `@dimforge/rapier3d-compat`.
- Only two module-level mutable values exist in `src/`: the id counter in `src/core/ids.ts` and the Rapier init promise in `src/physics/index.ts`.
- A clean-project strict `NodeNext` probe with `skipLibCheck: false` and `verbatimModuleSyntax: true` typechecked both entry points before the release edits.
- Every local Markdown link and heading anchor resolves (checked by `docs.test.ts`); all 19 error codes have cause, fix, and example entries.
- `npm ls --depth=0` is clean.

## Audit benchmark rerun

Command: `npx playwright test tests/browser/phase9-benchmark.spec.ts` on the named hardware (AMD Ryzen 7 7800X3D, NVIDIA GeForce RTX 5070 Ti, 32 GB RAM, Windows 11, Chrome 158 headless, WebGPU, 960 x 600). Values below are from the final production audit run on 2026-12-19 (1 passed in 7.5 seconds; earlier audit reruns varied by a few percent):

- Batching: 250 draw calls / 2.57 ms CPU to 47 draw calls / 0.38 ms CPU.
- Scene LOD: 963 to 15 triangles. Batch LOD: 96 to 12 triangles.
- Dynamic resolution: 15.67 ms at scale 1.0 to 5.0 ms at scale 0.5.
- Adaptive noise: 0 quality changes and 0 resolution changes over 600 noisy frames. Closed loop: 1 quality change and 1 resolution change, then stable at medium / 0.9.
- Warm-up: first frame 50.2 / 50.6 ms before to 0.9 / 0.9 ms after, with 10 programs added.
- Memory trim: 1,048,576 bytes freed.
- Soak: frame 100 and frame 600 were identical at 30,592,674 used bytes, 82 geometries, 15 textures, 48 programs, 7 render targets, and 4096 pool bytes.

## Package contents

Packed tarball in the final audit: `nexus3d-1.0.0.tgz`, 177 files, about 1.67 MB compressed, about 5.7 MB unpacked. It includes `dist/`, `qa/references/`, `docs/` (including `docs/ai/` and compiled examples), `nexus3d-api.json`, the showcase license manifest, `AGENTS.md`, and the top-level documentation. Repository tests and fixtures are not packed.

The packed package contains `dist/` (ESM builds, source maps, declaration files, and shared chunks), `docs/` including the compiled examples and guide app, the showcase license manifest, and the top-level documentation. `package.json` declares one regular dependency (`@types/three`), two peer dependencies (`three` and optional `@dimforge/rapier3d-compat`), ESM exports for `.`, `./physics`, `./api.json`, and `./package.json`, and Node.js 20.19 or newer.

## GitHub distribution

The package is not published to the npm registry. The repository is `https://github.com/Interestiko/nexus3d`. It can be installed directly from GitHub with `npm install "git+https://github.com/Interestiko/nexus3d.git" three@^0.187.0`; add `@dimforge/rapier3d-compat@^0.12.0` only for physics. The HTTPS Git URL works on a clean machine without SSH keys. The package `prepare` script (`npm run build:lib`) replaces `prepack` and builds `dist/` during a Git install, so build output stays out of Git. Pin a pushed tag for stable installs (for this 1.0.0 release, `#v1.0.0`; that tag predates the later AI phases, so current code is installed from `main` or a pinned commit until a new tag exists). A public repository with the `UNLICENSED` license lets others read the code but not use it without permission. Decide the license before you make the repository public.

To connect a fresh checkout, create an empty GitHub repository (no README, license, or `.gitignore`) and run `npm run github:setup -- "<Name>" "<E-Mail>" "<GitHub-URL or owner/repo>"`. The helper sets the local Git name and email, renames the branch to `main`, commits the non-ignored files, creates an annotated tag for the current `package.json` version, adds `origin`, installs `scripts/git-hooks/post-commit` as the local `post-commit` hook, checks that the remote has no branches, and pushes `main` and the tag. If Git asks for a sign-in during the first push, complete it in the Git credential window. After that, the hook pushes `main` to `origin` after every commit. `AGENTS.md` tells coding agents to commit and push finished, verified changes; in Freebuff Desktop, enable project instructions to load `AGENTS.md` in future sessions. Consumers pinned to a tag stay on that version until a new version tag is pushed.

## Final verification (1.0.0 release, 2026-12-17)

Command: `npm run verify` on 2026-12-17. Exit code 0.

- **Typecheck:** passed (strict TypeScript 7.0.2 over source, demos, tests, docs examples, and the game shell).
- **Unit tests:** 218 passed in 20 files, including API documentation checks, error catalog, Markdown link and anchor resolution, render-frame validation, and package metadata checks.
- **Builds:** library (`dist/`), demo pages (`dist-demo/`), and guide app (`dist-guide-app/`) passed.
- **Install gate:** passed with this summary: `nexus3d@1.0.0 installed into clean core and physics projects, checked its dependency metadata, typechecked with NodeNext and Bundler (strict, skipLibCheck false), built both apps, verified the core bundle has no Rapier code, and rendered in Chrome: core auto=webgpu (116 frames, disposed), core webgl2=webgl2 (145 frames, disposed), physics auto=webgpu (119 frames, ball 3.00 -> 0.70, disposed), physics webgl2=webgl2 (130 frames, ball 3.00 -> 0.70, disposed).`
- **Browser tests:** 111 passed in 4.4 minutes on WebGPU and WebGL2, including the phase 9 benchmark, the 9 final showcase tests, and the 2 new game-shell tests.
- **Game shell browser check:** `tests/browser/game-shell.spec.ts` loads the compiled shell through `demo/game-shell-fixture.html` on both backends and verifies manual stepping moves the physics player, live loop start, pause and resume, and idempotent disposal with no page or console errors.
- **Repeatability note:** one intermediate full-suite run failed once in the WebGL2 final-showcase fresh-load repeatability check (85 pixels differed). The check passed when run alone and in the next full `npm run verify` run reported here. No rendering code changed between those runs. This is the GPU/driver rounding variance described in [LIMITATIONS.md](LIMITATIONS.md); the test tolerance was not changed.
- **Showcase visual review:** pure-capture frames of all four scenes at medium quality were captured on WebGPU and WebGL2 and inspected as contact sheets. All four scenes rendered with composition consistent across the two backends and zero page or console errors. The temporary images were removed after review.

## Final production audit (2026-12-19)

Command: `npm run verify` on 2026-12-19 after all audit fixes. Exit code 0.

- **Typecheck:** passed (strict TypeScript 7.0.2).
- **Unit tests:** 381 passed in 34 files (includes 7 new regression tests for the audit fixes and extra assertions in 2 existing disposal tests: scene/camera setters including internal `setAspect`, pipeline, performance, materials engine/library/handle disposal, and 2 texture disposal tests).
- **Builds:** library (`dist/`), demo pages (`dist-demo/`), and guide app (`dist-guide-app/`) passed.
- **Install gate:** passed with this summary: `nexus3d@1.0.0 installed into clean core and physics projects, checked its dependency metadata and CLI bin manifest, ran the installed CLI doctor/inspect/validate/generate-scene/benchmark/qa/mcp checks, MCP stdio handshake, and bin shim in both projects, typechecked with NodeNext and Bundler (strict, skipLibCheck false), built both apps, verified the core bundle has no Rapier code, and rendered in Chrome: core auto=webgpu (111 frames, disposed), core webgl2=webgl2 (146 frames, disposed), physics auto=webgpu (115 frames, ball 3.00 -> 0.70, disposed), physics webgl2=webgl2 (130 frames, ball 3.00 -> 0.70, disposed).`
- **Browser tests:** 120 passed in 4.8 minutes on WebGPU and WebGL2, including the benchmark, showcase, game-shell, AI workflow, and developer-tooling tests.
- **API metadata:** `npm run api:metadata:check` passed with 322 export entries (302 core + 20 physics), version 1.0.0.
- **Independent project:** a new project in the system temp folder (outside the repository) with its own `package.json` installed `nexus3d-1.0.0.tgz` and registry dependencies (`three@0.187.0`, `@dimforge/rapier3d-compat@0.12.0`, `playwright-core@1.66.0`, `pngjs@7.0.0`, `typescript@7.0.2`, `vite@8.4.4`). `npm install` added 29 packages (exit 0), and `npm run verify` passed (exit 0): Node ESM imports and `nexus3d/api.json` (322 exports; 8 core runtime exports, 1 physics runtime export); strict `tsc` with `skipLibCheck: false`; Vite production build; four Chrome renders for core auto WebGPU, core WebGL2, physics auto WebGPU, and physics WebGL2, all rendering frames, passing screenshot non-blank checks (screenshot luma mean/sd 7/24 for core on its dark background and 35.6/23.7 for physics), dropping the physics ball below y = 0.85 (observed 0.806), validating and inspecting the scene, reading the registry and diagnostics, and disposing cleanly with no page or console errors; installed CLI `version`, `doctor` (ok, no diagnostics), scene generate/validate/inspect, `mcp --list` (9 tools, 13 resources), and 322 API exports; MCP stdio `initialize` (protocol 2025-06-18), `tools/list`, `resources/list`, `nexus3d_validate_scene`, and `resources/read` of `nexus3d://docs/api` (119,715 characters) with empty stderr. The project used no repository source files, workspace linkage, or shared build output.

### Confirmed issues and fixes

No critical issues were confirmed. Confirmed issues found and fixed in this audit:

| Severity | Confirmed issue | Fix and evidence |
| --- | --- | --- |
| Major | Disposed `NexusObject` setters (`setPosition`, `setRotation`, `setScale`, `setVisible`) and the five public disposed `NexusCamera` setters (`setPosition`, `lookAt`, `setFov`, `setNear`, `setFar`) mutated native Three.js state instead of rejecting with `DISPOSED`, contrary to the documented handle contract. | Added `assertAlive()` guards in `src/scene/SceneObject.ts` and `src/scene/CameraHandle.ts`; the internal `CameraHandle.setAspect()` used by camera aspect updates is guarded and tested too. State stays unchanged. Added tests in `tests/unit/scene.test.ts`. |
| Major | `Pipeline.measureCost()` could recreate the pipeline chain, render, and leave temporary pause state after the engine was disposed during an awaited frame or GPU flush. | Added disposal checks before config mutation and after every await in `src/pipeline/Pipeline.ts`; rejects `DISPOSED`, restores pause and resume state, and renders no extra frame. Added a test in `tests/unit/pipeline.test.ts`. |
| Major | `PerformanceManager.warmUp()` could render with a disposed scene if the scene was disposed during material compilation. | Added `sceneHandle` to the warm-up target and re-resolved the target after the compile await in `src/performance/PerformanceManager.ts` and `src/Nexus.ts`; rejects `SCENE_DISPOSED` and renders no warm-up frame. Added a test in `tests/unit/performance.test.ts`. |
| Major | `MaterialLibrary.compile()` could return a compile result, add a cache entry, or report `MATERIAL_COMPILE_FAILED` when the engine, library, or material handle was disposed during the compile await. | Added alive checks before and after compile in `src/materials/MaterialLibrary.ts`, mapped disposal during compile to `DISPOSED`, and leave the cache empty. Added tests in `tests/unit/materials.test.ts`. |
| Major | `TextureManager.load()` recorded a failed texture entry in a disposed engine when the image request rejected after disposal, and could add a late-loaded texture after disposal. | Added disposal handling in `src/textures/TextureManager.ts`: late rejection rejects `DISPOSED` with no failed entry; late success disposes the texture and rejects `DISPOSED`. Added 2 tests in `tests/unit/textures.test.ts`. |
| Minor | Error docs and diagnostic metadata said `ASSET_ABORTED` covers engine disposal and `TEXTURE_LOAD_FAILED` covers cancellation or disposal, while the implementation and browser tests reject `DISPOSED` for engine disposal. | Corrected `src/core/diagnostics.ts`, `docs/ERRORS.md`, `docs/ai/DIAGNOSTICS.md`, `docs/API.md`, and `docs/examples/errors.ts`. Existing disposal and documentation tests pass. |
| Minor | Stale release/current test counts in `docs/RELEASE.md` and `docs/SHOWCASE.md`, historical export wording in `README.md`, missing `./api.json` in the package export list, and the `deocder` typo in `docs/LIMITATIONS.md`. | Updated these documents with final audit evidence, clarified the 224 historical vs 322 current exports, added `./api.json`, and fixed the typo. |

## License

The package license remains `UNLICENSED` with "All rights reserved." in the README. No open-source license was added or changed. Before public npm publication or redistribution, the owner must decide the license terms and update `package.json`, the README license section, and this record.

## Reproduce

```bash
npm ci
npm run typecheck
npm test
npm run build
node scripts/verify-install.mjs
npx playwright test
npm run verify
npx playwright test tests/browser/phase9-benchmark.spec.ts
```

## Known limitations

See [LIMITATIONS.md](LIMITATIONS.md). The showcase capture limits are also listed in [SHOWCASE.md](SHOWCASE.md#known-limits).
