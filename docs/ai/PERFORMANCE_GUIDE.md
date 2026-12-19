# Nexus3D Performance Guide

This guide explains how to profile a Nexus3D app, read performance reports, find bottlenecks, and apply optimizations explicitly. The public performance surface is `nx.performance`, `scene.lods`, and `BatchOptions.lod`. The CLI adds `nexus3d benchmark` and `nexus3d qa`. The canonical references are [PERFORMANCE.md](../PERFORMANCE.md) and [API.md](../API.md#performance).

## Principles

- **Measure, do not guess.** `nx.performance.monitor()` and `nx.performance.analyze()` report values with `kind` set to `measured`, `estimated`, or `unavailable`, and a `source` string. Label estimates as estimates.
- **Analysis is read-only.** `analyze()` never changes quality, effects, render scale, scene content, or resources. Every suggestion has `automatic: false`. Apply changes explicitly, or reject them with a reason.
- **Budgets are advisory.** Budget violations emit the `budget` event and increment counters; they never throw. Only a memory violation trims asset caches and pool free lists automatically.
- **Keep tooling out of the render path.** Monitoring and analysis are opt-in calls. Enable GPU timing only when needed with `NexusOptions.gpuTiming: true` (default `false`).

## Monitor

Call `nx.performance.monitor({ scene? })` after frames have rendered. It uses the active scene by default and returns a `PerformanceMonitorSnapshot`:

- `frame`: FPS, average, minimum, maximum, p95, EMA, CPU wall time of `Nexus.renderFrame()`, sample count, and optional GPU time. CPU wall time and frame timing are measured; GPU time is unavailable unless `gpuTiming` is enabled and the backend supports timestamp queries.
- `scene`: objects, visible objects, shadow-casting objects, instances, lights, shadow lights, LOD groups, and particle systems for the selected scene.
- `rendering`: draw calls, triangles, geometries, textures, programs, render targets, quality preset, enabled effects, and active effect fallbacks. Draw calls and triangles come from the last rendered frame, including scene, shadow, and post-effect passes, and stay valid after asynchronous calls such as `sampleGpuTiming()`.
- `memory`: renderer estimate, texture estimate, geometry estimate, asset cache bytes (measured), pool bytes, and total estimate.
- `gpuTiming`: `{ requested, available, lastMs, samples, source, reason }`.

Measurement notes:

- Renderer memory, texture memory, geometry memory, pool bytes, and total memory are estimates; their `source` field gives the formula. Geometry memory is `unavailable` when no scene is selected.
- Texture memory estimates and the large-texture check cover live textures created through `nx.textures`. Asset-owned textures and render targets are not included.
- When the post-processing pipeline is active, the renderer's draw-call and triangle counters count only the final fullscreen pass. Use `world.measure()` or scene content counts for world statistics; `nx.stats.snapshot().memory` remains reliable.
- World culling state comes from worlds attached to the selected scene. A world with frustum or occlusion culling disabled produces `unnecessary-object-rendering`.

### GPU timing

Set `gpuTiming: true` in `createNexus()` or the engine options to enable timestamp tracking. `await nx.performance.sampleGpuTiming()` resolves the latest sample:

- WebGPU needs the device feature `timestamp-query`.
- WebGL2 needs `EXT_disjoint_timer_query_webgl2`.
- Unsupported devices return `available: false` with a `reason` and do not throw.
- GPU time is a single resolved timestamp sample, not a per-pass breakdown.

## Analyze bottlenecks

`nx.performance.analyze({ scene?, thresholds? })` returns a `PerformanceAnalysisReport` with the monitoring snapshot, resolved thresholds, deterministic bottleneck list, unique suggestions, and summary counts (`bottlenecks`, `suggestions`, `highestSeverity`, and metric kind counts).

Detectors and codes:

| Bottleneck code | Trigger | Typical explicit responses |
| --- | --- | --- |
| `frame-time-high` | Average frame time above `frameMs`. | Enable adaptive quality or dynamic resolution, reduce effects, inspect effect cost. |
| `excessive-draw-calls` | Draw calls above `drawCalls`. | Instance or batch repeated objects, merge geometry, reduce objects. |
| `excessive-triangles` | Triangles above `triangles`. | Enable LOD, reduce geometry detail, cull hidden or distant objects. |
| `unbatched-repeated-objects` | Enough visible objects share geometry and material without instancing or batching (`unbatchedObjects`). | Use `world.instancing` or `world.batching`, or reuse assets. |
| `disabled-lod-groups` | Scene LOD groups exist but are disabled. | Enable LOD groups or raise `distanceScale`. |
| `unnecessary-object-rendering` | A world attached to the scene has frustum or occlusion culling disabled. | Enable culling in the world options. |
| `excessive-shadow-rendering` | Too many shadow-casting lights (`shadowLights`) or shadow-map pixels (`shadowMapPixels`). | Reduce shadow casters or shadow map size. |
| `expensive-shader-configuration` | At least `effects` pipeline effects are enabled. | Lower quality, disable unneeded effects, or use effect fallbacks. |
| `large-textures` | Live textures with a dimension of at least `largeTextureSize` pixels. | Lower texture resolution or reduce texture count. |
| `excessive-resource-allocation` | Estimated memory above `memoryBytes`. | Trim caches and pools, release unused resources, lower texture sizes. |
| `unnecessary-material-changes` | Single-use visible materials reach `singleUseMaterials`. | Reuse materials across objects. |

Thresholds are configurable with `PerformanceAnalysisOptions.thresholds`; `0` disables a check where applicable. The default thresholds resolve to:

| Threshold | Default |
| --- | --- |
| `frameMs` | The configured frame budget when it is greater than `0`, otherwise `16.67`. |
| `drawCalls` | `200` |
| `triangles` | `1000000` |
| `shadowLights` | `2` |
| `shadowMapPixels` | `4194304` |
| `effects` | `4` |
| `largeTextureSize` | `2048` |
| `memoryBytes` | `268435456` (256 MiB) |
| `unbatchedObjects` | `12` |
| `singleUseMaterials` | `8` |

Frame, draw-call, triangle, and memory findings become `critical` above twice the limit and `warning` above the limit; other findings are warnings. Each bottleneck has evidence values and suggestion codes. Suggestions reflect current settings: adaptive quality, dynamic resolution, effect fallbacks, and lower quality are not suggested when already active. Report ordering is deterministic and reports contain no timestamps.

## Controls you can change explicitly

### Budgets

Configure budgets with `nx.performance.configure({ budget })` or `NexusOptions.performance.budget`. Fields are `frameMs`, `drawCalls`, `triangles`, and `memoryBytes`. A value of `0` disables that check. A violation emits the `budget` event with `actual`, `budget`, `violations`, and `action`.

### Adaptive quality and dynamic resolution

Both are off by default. Enable and tune them with `nx.performance.configure()` or `NexusOptions.performance`:

- `adaptive`: target frame time, `minQuality`/`maxQuality`, hysteresis, downshift and upshift frame counts, cooldown frames.
- `dynamicResolution`: target frame time, render scale limits, step, hysteresis, and frame counts.

The controller uses an exponential moving average, a hysteresis band, consecutive-frame counters, and a cooldown. A downshift to a level that failed blocks a quick return (600 frames, doubled per repeated failure, capped at 8×) unless frame time is below 80% of the fast threshold. Dynamic resolution acts before adaptive quality. Each change emits `qualitychange` and increments counters. `configure()` clears the downshift memory; `resetStats()` keeps settings, quality, render scale, and downshift memory.

Adaptive quality changes the quality preset and dynamic resolution changes render scale inside configured limits. They do not remove objects, lower texture resolution, or disable user effects.

### Warm-up

Call `await nx.performance.warmUp({ frames?, materials?, pipeline?, scene? })` after level setup and before revealing the canvas. Defaults: `frames: 2` (`0` to `10`), `materials: true`, `pipeline: true`, and the active scene. It compiles live materials through `nx.materials.compile()`, renders warm-up frames without emitting `frame` events, and returns a `WarmUpReport` with backend, frames, duration, material compile report, program counts before and after, geometries, textures, render targets, and memory estimate. It rejects with `NO_ACTIVE_CAMERA` when the scene has no camera, `SCENE_DISPOSED` for a disposed scene, and `DISPOSED` after engine disposal. Materials, geometry, or effects added later compile on first use; warm up again after adding a batch of materials.

### Memory trims and pools

- `nx.performance.trimMemory()` clears asset caches and pool free lists and returns the estimated bytes freed.
- `nx.performance.pools` creates bounded object pools with `create`, `reset`, `maxSize`, `initialSize`, and `itemBytes`. Release each acquired item exactly once; invalid releases throw `INVALID_OPTION` at path `pool.release`. Pools are disposed with the engine.
- `nx.performance.resetStats()` clears counters and resets frame statistics while keeping settings, quality, and render scale.

### Scene and batch LOD

- Add scene LOD groups with `scene.lods.add({ levels, distanceScale?, hysteresis?, enabled? })`. Levels switch object visibility by camera distance; `nx.renderFrame()` updates them. Each object can belong to one LOD group only, and all objects must belong to the same scene. Removing an object owned by a LOD group is rejected until the group is disposed.
- World batch LOD uses `BatchOptions.lod` (`BatchLodLevel[]`, up to four additional levels with increasing distances) and `lodHysteresis`. `world.update()` switches levels.
- There is no automatic mesh decimation. LOD and batching are manual.

### Shaders, materials, and effects

- Reuse materials and built-in presets where possible. `nx.materials.compile()` caches results per backend and material id; setting `needsUpdate = true` invalidates a custom material's cache entry.
- Keep distinct custom materials and simultaneously enabled effects small. `nx.pipeline.measureCost()` measures per-effect cost and restores the pipeline and particles. See [SHADERS.md](../SHADERS.md).
- Enable GPU timing only for profiling; the default is off.

## Benchmark command

`nexus3d benchmark` runs fixed browser workloads through the public engine API and prints metrics, bottlenecks, and suggestions per scenario. Build first (`npm run build:lib`) in this repository, or use `npx nexus3d benchmark` in an installed project.

```bash
node dist/cli.js benchmark --list
node dist/cli.js benchmark --scenario baseline --frames 30 --warmup 5 --json
node dist/cli.js benchmark --backend webgl2 --gpu-timing
```

Scenarios: `baseline` (lit ground and four shadowed boxes), `draw-calls` (225 shared-material boxes), `shadows` (three 2048 px shadow lights), and `shader-effects` (high quality with ambient occlusion, volumetric fog, bloom, and color grading). Options: `--scenario <name|all>` (default `all`), `--frames <1..600>` (default `60`), `--warmup <0..120>` (default `10`), `--backend <auto|webgpu|webgl2>` (default `auto`), `--gpu-timing`, `--list`, `--json`, and `--project <dir>`.

Requirements and errors:

- Needs a built engine with `dist/benchmark-harness.js`, the `three` peer, Playwright (`@playwright/test` or `playwright`), and Chrome or Playwright Chromium. `--list` works without them.
- Missing toolchain files or browser returns `CLI_BENCHMARK_UNAVAILABLE` (exit `1`). Harness, page, scenario, or requested-WebGPU failures return `CLI_BENCHMARK_FAILED`.
- The command serves files from a temporary local HTTP server on `127.0.0.1` and closes it after the run.
- Scenarios are fixed built-in workloads, not arbitrary project scenes. Use `nx.performance.monitor()` and `nx.performance.analyze()` in the app for project scenes.
- Results depend on the browser, GPU, driver, viewport, and headless frame pacing. Compare runs on the same target hardware and backend. Do not treat numbers from one device as targets for another.

## Named-hardware results

The repository records measurements on an AMD Ryzen 7 7800X3D, NVIDIA GeForce RTX 5070 Ti, 32 GB RAM, Windows 11, Chrome 158 headless with WebGPU at 960 x 600. The audit benchmark rerun in [RELEASE.md](../RELEASE.md#audit-benchmark-rerun) shows the effect of each optimization (the earlier Phase 9 measurements are in [PERFORMANCE.md](../PERFORMANCE.md)):

- Batching 250 boxes: 250 draw calls to 47 draw calls; CPU time 1.98 ms to 0.31 ms.
- Scene LOD: 963 to 15 triangles. Batch LOD: 96 to 12 triangles.
- Dynamic resolution: 15.33 ms at scale 1.0 to 5.0 ms at scale 0.5.
- Adaptive noise run: 0 quality changes and 0 resolution changes over 600 noisy frames. Closed loop: 1 quality change and 1 resolution change, then stable.
- Warm-up: first frame 39.0 / 42.3 ms before to 0.7 / 0.7 ms after, with 10 programs added.
- Memory trim: 1,048,576 bytes freed.
- Soak: frame 100 and frame 600 identical at 30,592,674 used bytes, with stable geometries, textures, programs, render targets, and pool bytes.

These are measurements on one device and browser. They show the direction and relative effect of each feature; measure your own scenes.

## QA and verification

- `nexus3d qa` runs rendering, backend, shader, and visual regression tests in a browser and writes `qa-report.json`. Visual regression compares 480 x 360 frames against committed references per backend with thresholds `pixelDifference: 12`, `maxChangedRatio: 0.03`, and `maxMeanDifference: 3`. See [QA.md](../QA.md).
- Tests covering performance in this repository: `tests/unit/performance.test.ts`, `tests/unit/performance-intelligence.test.ts`, `tests/unit/lod.test.ts`, `tests/unit/cli-benchmark.test.ts`, `tests/browser/phase9.spec.ts`, `tests/browser/performance-demo.spec.ts`, `tests/browser/phase9-benchmark.spec.ts`, and `tests/browser/phase-e.spec.ts`.
- `npm run verify` runs typecheck, unit tests, builds, the install gate (including benchmark listing and missing-toolchain paths), and browser tests.

## Limits

Read [LIMITATIONS.md](../LIMITATIONS.md#performance). Key limits: analysis is advisory; thresholds are heuristics; adaptive quality and dynamic resolution only act inside configured limits; memory values are mostly estimates; texture estimates exclude asset textures and render targets; GPU timing depends on backend support; benchmarking uses fixed scenarios; visual references depend on hardware and backend; and renderer draw-call/triangle counters with an active pipeline count only the final fullscreen pass. Optimization tooling is read-only unless you call APIs that change settings.
