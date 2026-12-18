# Performance

This guide covers the Phase 9 performance features of Nexus3D, introduced in 0.9.0 and unchanged in 1.0.0: budgets, adaptive quality, dynamic resolution, shader warm-up, scene and batch LOD, memory limits, object pools, soak behavior, and the measurements that show the effect of each optimization.

The measurements below were recorded during the Phase 9 release on the named hardware. They are historical reference values. The benchmark test (`tests/browser/phase9-benchmark.spec.ts`) was re-run for the 1.0.0 audit on the same hardware; the fresh results and the full release evidence are in [RELEASE.md](RELEASE.md).

## Named hardware

| Item | Value |
| --- | --- |
| CPU | AMD Ryzen 7 7800X3D 8-Core Processor (16 logical processors) |
| GPU | NVIDIA GeForce RTX 5070 Ti |
| GPU driver | 32.0.16.1088 |
| Memory | 32 GB |
| Motherboard | MSI MS-7E62 |
| OS | Windows 11 Home 10.0.26300 |
| Browser | Chrome 158.0.0.0 (headless) |
| Viewport | 960 × 600, device pixel ratio 1 |
| Backend | WebGPU |
| Engine | Nexus3D 0.9.0, Three.js 0.187.0, Node 24.13.0 |

The same browser tests also run on WebGL2. The numbers below are from one benchmark run on this machine. They show the relative effect of each optimization, not a guarantee for other hardware.

## How to reproduce

```bash
npx playwright test tests/browser/phase9-benchmark.spec.ts
```

The test uses `demo/phase9-fixture.html` (`window.__phase9Lab`) and prints one `PHASE9_BENCHMARK {...}` line with all raw values. The fixture exposes the public API only: `nx.performance`, `scene.lods`, `world.batching`, and `nx.renderFrame()`.

## Results

### Batching

300 boxes with one shared material, with the world baseline included in both cases.

| Setup | Draw calls | Triangles | Average CPU per `renderFrame()` |
| --- | --- | --- | --- |
| Separate objects | 250 | 10,701 | 3.02 ms |
| One merged batch | 47 | 11,853 | 0.44 ms |

Effect: draw calls drop by 81% and CPU time drops by 85%. Triangles rise by 11% because the merged mesh is not culled box by box. Batching trades culling granularity for fewer draw calls.

### Scene LOD

One LOD group with a 32 × 16 sphere at level 0, a 12 × 6 sphere at level 1, and a box at level 2.

| Camera distance | Active level | Draw calls | Triangles |
| --- | --- | --- | --- |
| 5 m | 0 (near sphere) | 3 | 963 |
| 25 m | 2 (far box) | 3 | 15 |

Effect: triangles drop by 98.4% at the far level. Draw calls stay the same because one object is visible at each level.

### Batch LOD

One batch with 8 boxes at level 0, 2 boxes at level 1, and 1 box at level 2. Each level is one merged mesh.

| Camera distance | Active level | Draw calls | Triangles |
| --- | --- | --- | --- |
| 5 m | 0 | 1 | 96 |
| 45 m | 2 | 1 | 12 |

Effect: triangles drop by 87.5% while draw calls stay at 1.

### Dynamic resolution

300 boxes with bloom, ambient occlusion, fog, color grading, and anti-aliasing enabled, at 960 × 600.

| Render scale | Pixel ratio | Average rAF frame time |
| --- | --- | --- |
| 1.0 | 1.0 | 15.67 ms |
| 0.5 | 0.5 | 5.0 ms |

Effect: frame time drops by 68% at half resolution. The controller made 5 resolution changes to reach `minScale` 0.5.

### Adaptive quality

| Input | Result |
| --- | --- |
| 50 ms frames | Quality steps from `high` to `low` in 2 changes |
| 5 ms frames | Quality recovers from `low` to `high` (4 cumulative changes) |
| 600 noisy frames alternating 14 ms and 18 ms around a 16 ms target | 0 quality changes, 0 resolution changes |

Effect: adaptive mode responds to sustained slow or fast frames and does not oscillate on noise. The controller uses an exponential moving average (alpha 0.2), a 10% hysteresis band, consecutive-frame counters, and a cooldown after each change. It also remembers each level that caused a downshift: a quick return to that level is blocked until the lower level is stable for a recovery period (600 frames, doubled for each repeated failure, capped at 8×) or frame time is below 80% of the fast threshold. After a second failure, the full recovery period is required. Dynamic resolution acts before adaptive quality: slow frames lower the render scale to `minScale` first, then quality steps down; fast frames raise the render scale to `maxScale` first, then quality steps up.

Closed feedback loop: frame time depends on the current setting. With quality `high` at 20 ms, `medium` at 13 ms, and `low` at 10 ms (target 16 ms, downshift and upshift 2 frames, cooldown 0), 400 frames produced 1 quality change (`high` → `medium`) and then stayed at `medium`. With render scale 1.0 at 20 ms, 0.9 at 13 ms, and 0.8 at 10 ms, 400 frames produced 1 resolution change (1.0 → 0.9) and then stayed at 0.9. The controller does not flip back to a level that failed.

### Shader warm-up

Two fresh pages, each with the same scene. The cold page renders its first frame directly. The warm page calls `nx.performance.warmUp({ frames: 2 })` first.

| Run | Cold first frame | First frame after warm-up | Warm-up duration | Programs added | Materials compiled |
| --- | --- | --- | --- | --- | --- |
| 1 | 53.1 ms | 0.6 ms | 180.7 ms | 10 | 2 |
| 2 | 41.7 ms | 0.7 ms | 152.8 ms | 10 | 2 |

Effect: the first frame after warm-up is about 60 to 90 times faster than the cold first frame. Warm-up moves shader compilation and pipeline setup to load time. Warm-up renders frames through the pipeline and does not emit `frame` events.

### Memory budget and pools

A pool with 1024 items of 1024 bytes each holds 1,048,576 bytes. With `budget.memoryBytes` set to 1, the next frame reports a memory violation and trims automatically.

| Value | Result |
| --- | --- |
| Pool bytes before | 1,048,576 |
| Pool bytes after | 0 |
| Memory trims | 1 |
| Bytes freed | 1,048,576 |
| Pool available items after | 0 |
| Memory violation reported | Yes |

Effect: a memory budget violation trims asset caches and pool free lists without throwing. The `budget` event reports the violation and the `memory-trim` action.

### Soak test

600 frames with 40 boxes and 4 pool acquire/release pairs per frame.

| Value | Frame 100 | Frame 600 | Delta |
| --- | --- | --- | --- |
| Used bytes | 30,592,674 | 30,592,674 | 0 |
| Geometries | 82 | 82 | 0 |
| Textures | 15 | 15 | 0 |
| Programs | 48 | 48 | 0 |
| Render targets | 7 | 7 | 0 |
| Pool bytes | 4,096 | 4,096 | 0 |

Effect: memory stays stable. The soak test asserts exact equality of used bytes, renderer resource counts, and pool bytes between frame 100 and frame 600.

## Performance intelligence (Phase E)

Phase E adds read-only monitoring, bottleneck detection, optimization suggestions, optional GPU timing, and the `nexus3d benchmark` command. It keeps the Phase 9 budget, adaptive quality, dynamic resolution, warm-up, LOD, and pool behavior unchanged.

### Monitoring

`nx.performance.monitor(options?)` returns a `PerformanceMonitorSnapshot` for the active scene or `options.scene`. Every numeric value is a `PerformanceMetric` with `value`, `kind` (`measured`, `estimated`, or `unavailable`), `unit`, and `source`. The snapshot covers:

- frame timing: FPS, average, minimum, maximum, p95, EMA, CPU wall time of `Nexus.renderFrame()`, and optional GPU time;
- scene counts: objects, visible objects, shadow-casting objects, instances, lights, shadow lights, LOD groups, and particle systems;
- rendering: draw calls, triangles, geometries, textures, programs, render targets, quality, enabled effects, and active effect fallbacks;
- memory: renderer estimate, texture estimate, geometry estimate, asset cache bytes, pool bytes, and total estimate.

Renderer draw calls and triangles are captured from the last rendered frame, including the scene, shadow, and post-effect passes, and stay valid after asynchronous calls such as `sampleGpuTiming()`. The texture memory estimate and large-texture check cover live textures created through `nx.textures`; asset-owned textures and render targets are not included. Memory values from Three.js, texture dimensions, geometry buffers, and pool `itemBytes` are estimates and are labeled `estimated`; asset cache bytes are measured. Geometry memory is unavailable when no scene is selected.

`NexusOptions.gpuTiming` (default `false`) enables timestamp tracking. `nx.performance.sampleGpuTiming()` resolves the latest GPU timestamp query and returns a `PerformanceGpuTimingSnapshot` with `requested`, `available`, `lastMs`, `samples`, `source`, and `reason`. WebGPU uses timestamp queries when the device supports `timestamp-query`; WebGL2 uses `EXT_disjoint_timer_query_webgl2`. Unsupported devices report `available: false` with a reason and do not throw.

### Bottleneck detection and suggestions

`nx.performance.analyze(options?)` returns a `PerformanceAnalysisReport` with the monitoring snapshot, resolved thresholds, bottlenecks, unique suggestions, and summary counts. Detectors cover:

- high average frame time (`frame-time-high`);
- excessive draw calls and triangles (`excessive-draw-calls`, `excessive-triangles`);
- repeated visible objects with shared geometry and material that are not instanced or batched (`unbatched-repeated-objects`);
- disabled LOD groups (`disabled-lod-groups`);
- worlds attached to the selected scene with frustum or occlusion culling disabled, which renders unnecessary sectors (`unnecessary-object-rendering`);
- excessive shadow-casting lights or shadow-map pixels (`excessive-shadow-rendering`);
- at least `effects` enabled pipeline effects at any quality preset (`expensive-shader-configuration`);
- large live textures (`large-textures`);
- high estimated memory use (`excessive-resource-allocation`);
- single-use visible materials (`unnecessary-material-changes`).

Thresholds are configurable with `PerformanceAnalysisOptions.thresholds`; `0` disables a check where applicable. Frame, draw-call, triangle, and memory findings become `critical` above twice the limit and `warning` above the limit; other findings are warnings. Each bottleneck carries evidence values and suggestion codes. Suggestions reflect current settings: adaptive quality, dynamic resolution, effect fallbacks, and a lower quality preset are not suggested when already active. Suggestions name existing APIs that can apply the change and always have `automatic: false`. `analyze()` never changes quality, effects, render scale, scene content, or resources. Reports have deterministic ordering and no timestamps.

### Benchmark command

`nexus3d benchmark` runs fixed browser workloads through the public engine API and prints monitoring metrics, bottlenecks, and suggestions for each scenario. It requires a built engine with `dist/benchmark-harness.js`, the `three` peer, Playwright (`@playwright/test` or `playwright`), and Chrome or Playwright Chromium.

```bash
npm run build:lib
node dist/cli.js benchmark --list
node dist/cli.js benchmark --scenario baseline --frames 30 --warmup 5 --json
node dist/cli.js benchmark --backend webgl2 --gpu-timing
```

Scenarios: `baseline` (lit ground and four shadowed boxes), `draw-calls` (225 shared-material boxes), `shadows` (three 2048 px shadow lights), and `shader-effects` (high quality with ambient occlusion, volumetric fog, bloom, and color grading). Options: `--scenario <name|all>` (default `all`), `--frames <1..600>` (default `60`), `--warmup <0..120>` (default `10`), `--backend <auto|webgpu|webgl2>` (default `auto`), `--gpu-timing`, and `--list`. `--backend webgpu` fails with `CLI_BENCHMARK_FAILED` if the engine falls back to WebGL2. Missing harness files, `three`, Playwright, or a launchable browser produce `CLI_BENCHMARK_UNAVAILABLE` (exit `1`).

Benchmark results depend on the browser, GPU, driver, viewport, and headless frame pacing. Use the same command on target hardware to compare changes. The command measures fixed built-in scenarios, not arbitrary project scenes; use `nx.performance.monitor()` and `nx.performance.analyze()` in the app for its own scenes. The full command contract is in [CLI.md](CLI.md#benchmark).

## Test coverage

- `tests/unit/performance.test.ts` (18 tests): validation, controller math, hysteresis, cooldowns, closed-loop anti-oscillation, backoff, budget checks, memory trims, pools, warm-up, disposal.
- `tests/unit/performance-intelligence.test.ts` (15 tests): threshold validation, monitoring metrics and kinds, scene selection and disposal, CPU and GPU timing, all eleven bottleneck detectors, threshold overrides, configuration-aware suggestions, summary counts, and read-only analysis.
- `tests/unit/lod.test.ts` (5 tests): scene LOD switching, hysteresis, `distanceScale`, enable/disable, disabled creation, disposal, batch LOD switching and validation.
- `tests/browser/phase9.spec.ts` (12 tests, WebGPU and WebGL2): budgets, adaptive quality, dynamic resolution, noise run, closed-loop anti-oscillation, warm-up, pools, memory trims, scene LOD, batch LOD, soak, and disposal.
- `tests/browser/performance-demo.spec.ts` (4 tests, WebGPU and WebGL2): the `/performance.html` demo and its controls.
- `tests/browser/phase9-benchmark.spec.ts` (1 test): the measurements in this document.
- `tests/browser/phase-e.spec.ts` (2 tests): the `nexus3d benchmark` command in headless Chrome on WebGPU/WebGL2, including GPU timing requests, detector findings, suggestion flags, and human/JSON output.
- `tests/unit/cli-benchmark.test.ts` (4 tests): benchmark scenario listing, option validation, missing-harness diagnostics, and help.

## Notes

- Budget violations emit the `budget` event and never throw. A frame budget of `0` disables that limit.
- Adaptive quality and dynamic resolution are off by default. Enable them with `nx.performance.configure()` or `NexusOptions.performance`.
- `configure()` clears the downshift memory so new settings start fresh. `resetStats()` keeps the downshift memory so a failed level is not retried right after a statistics reset.
- `nx.performance.snapshot()` returns budgets, adaptive state, dynamic resolution state, frame statistics, memory, pools, warm-up state, and counters.
- `nx.performance.trimMemory()` clears asset caches and pool free lists and returns the estimated bytes freed. `resetStats()` clears counters while keeping settings, quality, and render scale.
- Scene LOD groups update in `nx.renderFrame()`. Batch LOD levels update in `world.update()`, which `nx.renderFrame()` calls.
- Headless Chrome frame pacing can differ from a visible browser window. Use the same benchmark on your target hardware to compare.
- `monitor()` and `analyze()` are read-only. They never apply suggestions; apply changes explicitly with the APIs listed in each suggestion.
- GPU timing is opt-in with `NexusOptions.gpuTiming: true` and depends on backend timestamp support. When unavailable, `gpuMs` is `unavailable` and `gpuTiming.reason` explains why.
- Memory values from Three.js, texture dimensions, geometry buffers, and pool `itemBytes` are estimates. Only asset cache bytes are measured directly.
