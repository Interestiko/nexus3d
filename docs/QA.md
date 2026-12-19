# Nexus3D Quality Assurance

Phase F adds an automated quality assurance toolchain to the developer CLI. The `nexus3d qa` command runs deterministic rendering, backend, shader, and visual regression tests in a real browser and writes a structured report for every run.

The QA toolchain is internal developer tooling. It adds no public exports to `nexus3d` or `nexus3d/physics`, and `nexus3d-api.json` is unchanged. The browser harness is built from `src/cli/qa-harness.ts` to `dist/qa-harness.js` by `vite.qa.config.ts`.

## Quick start

Build the library and harness, then run the command from this repository:

```bash
npm run build:lib
node dist/cli.js qa --list
node dist/cli.js qa --suite rendering --backend webgl2
node dist/cli.js qa --backend webgl2 --json
node dist/cli.js qa
```

`node dist/cli.js qa` requests `--backend auto`, runs all four suites, compares the visual frames against the committed reference images in `qa/references/`, and writes `qa-report.json` in the project root. Use `--json` to print the same report inside the CLI JSON envelope (`data`).

In a project with an installed `nexus3d` package, use `npx nexus3d qa`.

## Requirements

A full QA run needs:

- a built Nexus3D engine with `dist/index.js` and `dist/qa-harness.js`;
- the `three` peer (`>=0.187.0 <0.188.0`);
- Playwright (`@playwright/test` or `playwright`);
- Chrome or Playwright Chromium that can create a WebGL2 context or a WebGPU device.

`--list` works without any of these. When a requirement is missing, the command exits `1` with `CLI_QA_UNAVAILABLE`, writes an unavailable report (no tests, browser `null`), and gives an install hint. The local HTTP server binds to `127.0.0.1` and closes after the run.

## Command options

```bash
nexus3d qa [--suite <rendering|backend|shader|visual|all>]
           [--backend <auto|webgpu|webgl2>]
           [--references <dir>] [--update-references]
           [--report <file>] [--list] [--json] [--project <dir>]
```

| Option | Meaning |
| --- | --- |
| `--suite <name\|all>` | Suite to run: `rendering`, `backend`, `shader`, `visual`, or `all`. Default: `all`. |
| `--backend <auto\|webgpu\|webgl2>` | Requested graphics backend. `auto` tries WebGPU and falls back to WebGL2. Default: `auto`. |
| `--references <dir>` | Reference directory. Default: `qa/references` inside the resolved engine package. |
| `--update-references` | Capture new reference images for the selected backend instead of comparing. |
| `--report <file>` | Report file path relative to the project root. Default: `qa-report.json`. Missing parent directories are created. |
| `--list` | Print suites, tests, visual cases, defaults, and limits without loading an engine or launching a browser. |

Invalid suite or backend names, an empty `--report`, unknown options, and extra arguments are usage errors (exit `2`, `CLI_INVALID_ARGUMENT` or the matching usage code).

## Test suites

The catalog contains 27 tests in four suites. `--list --json` returns the same catalog in `data.suites` and `data.visualCases`.

### Rendering tests (12)

| Test id | Checks |
| --- | --- |
| `rendering/initializes-renderer` | `createNexus()` initializes the selected backend with matching stats, capabilities, `480 x 360` viewport, pixel ratio `1`, an empty scene list, and consistent fallback state. |
| `rendering/creates-scene` | Scene creation, background change, active scene state, studio environment preset, and scene validation. |
| `rendering/initializes-camera` | Perspective camera creation with set `fov` and `aspect`; rendering records a frame. |
| `rendering/renders-geometry` | A lit scene with a ground plane, box, and sphere renders at least 3 draw calls, triangles, and non-blank pixels. |
| `rendering/creates-materials` | Standard and glass-preset materials; `validate()` accepts valid options and rejects invalid roughness; rendered colors match the materials. |
| `rendering/loads-textures` | Procedural checker and gradient textures, a data-URL texture load, texture snapshot counts, invalid-URL error codes (`TEXTURE_LOAD_FAILED`), and textured rendering. |
| `rendering/compiles-shaders` | Standard, metal-preset, and custom TSL materials compile, a repeated compile hits the shader cache, and the custom material renders. |
| `rendering/applies-lighting` | Adding a directional light to an ambient-only scene raises mean luminance and changes more than 5% of pixels. |
| `rendering/renders-shadows` | The same scene renders with shadows disabled and enabled; enabling shadows changes at least 100 pixels and lowers mean luminance. |
| `rendering/supports-transparency` | An opaque blue overlay covers a red backdrop; a 50% transparent blue overlay blends with the red backdrop. |
| `rendering/renders-emissive` | An emissive orange sphere renders bright orange and the emissive capability is listed. |
| `rendering/disposes-resources` | Object, scene, texture, and engine disposal, repeated dispose calls, and `renderFrame()` after dispose reporting `DISPOSED`. |

### Backend tests (5)

| Test id | Checks |
| --- | --- |
| `backend/initializes-backend` | Engine, stats, and capability backends agree with the requested or selected backend, and fallback state is consistent. |
| `backend/detects-capabilities` | Capability snapshot: backend states and details, device-limit source (`webgpu`, `webgl2`, or `unavailable`), device limits and WebGPU feature list, material/texture/shader/lighting capabilities, nine post-processing effects, restrictions, and physics state. |
| `backend/handles-unsupported-features` | Compiling a raw GLSL `ShaderMaterial` reports `unsupported` with a limit naming `ShaderMaterial`, the active backend, and TSL `NodeMaterial`; repeats are cached; `MATERIAL_UNSUPPORTED` is recorded. |
| `backend/falls-back-without-webgpu` | Hides `navigator.gpu`, creates an `auto` engine, and verifies WebGL2 selection, `fallbackReason`, capability states, and the `BACKEND_FALLBACK` diagnostic. Skipped when WebGL2 is missing or `navigator.gpu` cannot be hidden. |
| `backend/recovers-by-engine-recreation` | WebGL2: context loss through `WEBGL_lose_context`, engine stays alive, then a replacement engine renders. WebGPU: device loss cannot be triggered through the public API, so the engine is disposed and a new engine recovers rendering. Skipped when context loss cannot be simulated. |

Device or context loss recovery is by engine recreation. The engine has no in-place device-loss recovery; see [docs/LIMITATIONS.md](LIMITATIONS.md#developer-tooling).

### Shader tests (4)

| Test id | Checks |
| --- | --- |
| `shader/compiles-built-in-materials` | Eight built-in presets (`standard`, `matte`, `metal`, `plastic`, `glass`, `emissive`, `subsurface`, `brushed-steel`) compile, render, and populate the shader cache. |
| `shader/compiles-tsl-node-material` | A custom TSL `NodeMaterial` created through `nx.materials.createCustom()` compiles and renders a red-to-cyan gradient. |
| `shader/reports-unsupported-glsl` | A raw GLSL `ShaderMaterial` is reported `unsupported` in a mixed compile, repeated compile uses the cache, and `MATERIAL_UNSUPPORTED` is recorded as a warning; use TSL `NodeMaterial` instead. |
| `shader/caches-compile-results` | Repeated compile requests report cache hits without recompiling and increase shader cache hit counts. |

### Visual regression tests (6)

| Case | Reference file | Rendered scene |
| --- | --- | --- |
| `lighting` | `lighting.png` | Directional key light and hemisphere fill on a sphere above a ground plane. |
| `shadows` | `shadows.png` | Shadow-casting directional light over a box and a ground plane. |
| `materials` | `materials.png` | Metal, matte, and glossy materials under studio environment lighting. |
| `colors` | `colors.png` | Red, green, blue, and white material swatches in one frame. |
| `geometry` | `geometry.png` | Box, rotated box, sphere, and plane geometry in one frame. |
| `pipeline` | `pipeline.png` | Bloom, vignette, color grading, and anti-aliasing pipeline output. |

Each frame is 480 x 360 pixels with pixel ratio 1 and a fixed camera. Visual tests detect changes in lighting, shadows, materials, colors, geometry, and post-processing output.

## Visual references

Reference images live per backend:

```text
qa/references/
  webgl2/
    manifest.json
    lighting.png
    shadows.png
    materials.png
    colors.png
    geometry.png
    pipeline.png
  webgpu/
    manifest.json
    lighting.png
    shadows.png
    materials.png
    colors.png
    geometry.png
    pipeline.png
```

Each `manifest.json` records `schemaVersion` (`"1.0"`), `backend`, `viewport` (`480 x 360`), `imageFormat` (`"png"`), `thresholds`, and `cases` (case name, file, width, height, description). The package `files` list ships `qa/references`, so the installed package carries its own baselines.

### Update mode

```bash
node dist/cli.js qa --suite visual --backend webgl2 --update-references
node dist/cli.js qa --suite visual --backend webgpu --update-references
node dist/cli.js qa --suite visual --backend webgl2 --references qa/references/check --update-references
```

`--update-references` captures every selected visual case, writes `<references>/<selected backend>/<case>.png` and the backend `manifest.json`, and writes no comparison metrics. In the report, written tests have `visual.updated: true`, `visual.updateRequested: true`, `visual.referenceLoaded: false`, and `visual.metrics: null`. `references.updated` is `true` and `references.updatedFiles` lists the written files in capture order. Update-mode tests pass only when the reference image is written. If a reference image cannot be written, the affected tests fail with `visual.updated: false`, `visual.reference: null`, and a hint to pass a writable `--references <dir>`; the CLI adds `CLI_IO_ERROR` and `CLI_QA_FAILED`. Inspect new reference images before committing them.

### Comparison and thresholds

A comparison passes only when all three checks are within limits:

| Threshold | Default | Failure condition |
| --- | --- | --- |
| `pixelDifference` | `12` | More than `maxChangedRatio` of pixels have a largest absolute channel difference above `12`. |
| `maxChangedRatio` | `0.03` | More than 3% of pixels are changed. |
| `maxMeanDifference` | `3` | Mean absolute channel difference over all pixels and channels is above `3` (0 to 255 scale). |

Metrics are `changedPixels`, `totalPixels`, `changedRatio`, `meanDifference`, and `maxChannelDifference`. A failed visual test has status `failed`, a message with the failed checks, a hint to use `--update-references` when the change is expected, and `visual.metrics` with the measured values.

A missing reference image skips only that visual test: status `skipped`, message `No reference image for "<case>" on <backend>: <backend>/<file> is missing.`, warning code `reference-missing`, `visual.reference` and `visual.metrics` set to `null`, and `visual.referenceLoaded: false`. The browser can also log a `browser-console-error` report warning for the 404 resource response. The CLI adds the warning diagnostic `CLI_QA_REFERENCE_MISSING`; exit code stays `0` when no test fails or errors.

References are backend-specific because WebGPU and WebGL2 produce slightly different pixels. Committed references were generated with Chrome 158 on Windows 11 with WebGL2 and WebGPU. The thresholds tolerate minor device, driver, and backend differences. On different GPU hardware or browser versions, regenerate the references for the target backend with `--update-references`, inspect the PNG files, and commit the updated frames with their manifest. Do not mix reference folders between backends.

`--references <dir>` redirects both reads and updates. Use a separate directory to test visual regressions without touching the committed baselines.

Tests that are not reference comparisons can also skip. `backend/falls-back-without-webgpu` and `backend/recovers-by-engine-recreation` skip when WebGL2 is missing, `navigator.gpu` cannot be hidden, or context loss cannot be simulated. Non-reference skips add report warning `webgl2-unavailable`, `webgpu-hide-unavailable`, `context-loss-unavailable`, or `reference-unavailable`, and the CLI adds the warning diagnostic `CLI_QA_SKIPPED`.

## Automated reports

Every QA run writes one structured JSON report, including failed, skipped-only, and unavailable runs. The default file is `qa-report.json` in the project root; `--report <file>` changes it. With `--json`, the report is also the `data` field of the CLI JSON envelope. If the report cannot be written, the run adds `CLI_IO_ERROR` and exits `1`; the JSON `data` still contains the test results plus that diagnostic.

Report fields:

| Field | Content |
| --- | --- |
| `schemaVersion`, `tool`, `toolVersion` | Report schema version (`"1.0"`), `"nexus3d"`, and the running package version. |
| `generatedAt`, `durationMs` | ISO 8601 start time and total run duration. |
| `requestedBackend`, `requestedSuites`, `visual` | Requested options and the visual frame size (`width`, `height`). |
| `backend` | `requested`, `selected` (`webgpu`, `webgl2`, or `null`), `fallbackReason`, `webgpuAvailable`, `webgl2Available`, and `capabilities`. |
| `browser` | `name` (`Chromium`) and `version`, or `null` when no browser run started. |
| `environment` | Node.js `node`, `platform`, `arch`, and `browser` (`userAgent`, `cores`, `devicePixelRatio`, `viewport`), or `browser: null`. |
| `references` | `directory`, `updated`, `updatedFiles`, and `thresholds`. |
| `reportFile` | Report path relative to the project root with forward slashes. |
| `tests` | Test results in execution order. |
| `summary` | `total`, `passed`, `failed`, `skipped`, `warnings`, and per-suite counts in `suites`. |
| `warnings` | Warnings from tests and the browser with `code`, `message`, and `test` (test id or `null`). |
| `errorCodes` | Sorted unique engine error and diagnostic codes observed by tests. |
| `diagnostics` | CLI diagnostics produced by the run. |
| `visual` | `width` and `height` of visual frames. |

`backend.capabilities` contains `backends.webgpu` and `backends.webgl2` (each with `status`: `supported`, `unsupported`, or `conditional`, and `detail`), `deviceLimits` (`source`, numeric `limits`, `features`), `restrictions`, and `effects` (`name`, `status`, `enabled`, `fallbackActive`).

Each `tests[]` entry has `id`, `suite`, `name`, `status` (`passed`, `failed`, or `skipped`), `durationMs`, `backend`, `errorCodes`, and `warnings`. Optional fields are `message`, `hint`, `details` (structured evidence such as counts, states, and limits), and `visual` (for visual tests: `caseName`, `file`, `backend`, `width`, `height`, `updateRequested`, `reference`, `referenceLoaded`, `updated`, `metrics`, `thresholds`).

Warning codes:

| Code | Source |
| --- | --- |
| `reference-missing` | Visual test skipped because its reference image is absent; the CLI adds `CLI_QA_REFERENCE_MISSING`. |
| `reference-unavailable` | Visual test skipped because no references URL is configured; the CLI adds `CLI_QA_SKIPPED`. |
| `webgl2-unavailable` | WebGL2 is missing, so the fallback or context-loss test was skipped; the CLI adds `CLI_QA_SKIPPED`. |
| `webgpu-hide-unavailable` | `navigator.gpu` could not be hidden, so the fallback test was skipped; the CLI adds `CLI_QA_SKIPPED`. |
| `context-loss-unavailable` | `WEBGL_lose_context` is unavailable, so the context-loss test was skipped; the CLI adds `CLI_QA_SKIPPED`. |
| `MATERIAL_UNSUPPORTED` | Engine warning: an unsupported material or shader feature was reported during a test. |
| `BACKEND_FALLBACK` | Engine warning: the engine fell back from WebGPU to WebGL2 during a test. |
| `browser-console-error` | The browser page logged a console error; `test` is `null`. A missing reference image also logs a 404 resource error in Chrome alongside `reference-missing`. |
| `browser-page-error` | The browser page raised an uncaught error; `test` is `null`. |

Engine warnings are collected with their engine diagnostic code; `MATERIAL_UNSUPPORTED` and `BACKEND_FALLBACK` are the codes emitted by the built-in tests, and any other engine warning emitted during a test is collected the same way. Engine diagnostics and warnings are captured per test. Browser console errors and page errors are report warnings, not CLI diagnostics, and do not fail a run by themselves. For example, the deliberate WebGL2 context-loss test can log a Three.js device-lost console error on WebGL2.

## Exit codes and diagnostics

| Code | Severity | Category | Meaning |
| --- | --- | --- | --- |
| `CLI_QA_UNAVAILABLE` | error | environment | The harness build, the `three` peer, Playwright, a launchable browser, or the local server is unavailable. The report is still written. |
| `CLI_QA_FAILED` | error | qa | One or more QA tests failed, or a requested WebGPU backend was not selected. |
| `CLI_QA_REFERENCE_MISSING` | warning | qa | A visual test was skipped because its reference image is missing. |
| `CLI_QA_SKIPPED` | warning | qa | A non-reference test was skipped. |

Exit code `0` means every test passed or was skipped with warnings. Exit code `1` means test failure, an unavailable toolchain, a report write failure (`CLI_IO_ERROR`), or a reference write failure (`CLI_IO_ERROR` plus `CLI_QA_FAILED` for the affected tests). Exit code `2` is a usage error. When `--backend webgpu` is requested but the engine selects WebGL2, the report records `backend.selected: "webgl2"` and `fallbackReason`; backend-dependent tests fail with a hint to use `--backend webgl2`, the run exits `1` with `CLI_QA_FAILED` and a mismatch hint, and `backend/falls-back-without-webgpu` still verifies the fallback state in isolation. To verify WebGPU specifically, check `backend.selected` in the report.

Human output prints backend selection, browser and environment, references, per-test lines with metrics and hints, a summary with error codes, warnings, and CLI diagnostics. Use `--json` or the report file for stable machine-readable data.

## Structured test reports

The repository test runners also write structured reports for every run:

- `npm test` (Vitest) writes `test-results/unit-report.json` through `tests/reporters/vitest-reporter.ts` (configured in `vitest.config.ts`). It contains `schemaVersion`, `tool`, `generatedAt`, `durationMs`, `reason`, `status`, environment, `summary` (`total`, `passed`, `failed`, `skipped`, `unhandledErrors`), `errors`, and `tests[]` with `id`, `file`, `name`, `status`, `durationMs`, and `errors`.
- `npm run test:browser` (Playwright) writes `test-results/browser-report.json` through `tests/reporters/playwright-reporter.ts` (configured in `playwright.config.ts`). It contains `schemaVersion`, `tool`, `generatedAt`, `durationMs`, `status`, environment (including configured browser project names), `summary` (`total`, `passed`, `failed`, `skipped`, `flaky`), and `tests[]` with `file`, `title`, `fullTitle`, `status`, `expectedStatus`, `durationMs`, `retries`, and `errors`.

Playwright failure artifacts such as screenshots and error contexts go to `test-results/playwright` (set by `outputDir` in `playwright.config.ts`), so a browser test run does not delete `test-results/unit-report.json`. Both reporters are test infrastructure only. They do not change assertions, exit codes, or test results. `test-results/` is ignored by Git.

## Using QA in a workflow

Typical automated loop:

```bash
npm run build:lib
node dist/cli.js qa --backend webgl2 --report qa-report.json --json
node dist/cli.js qa --backend auto --report qa-report.json --json
```

Read `summary.failed`, `summary.skipped`, `warnings`, `errorCodes`, and `diagnostics` from the report. A machine can gate on exit code `0` and on `backend.selected` when a specific backend is required.

Typical intentional rendering change:

```bash
node dist/cli.js qa --suite visual --backend webgl2 --update-references
node dist/cli.js qa --suite visual --backend auto --update-references
node dist/cli.js qa --backend webgl2
node dist/cli.js qa --backend auto
```

Review the changed PNG files and manifests before you commit them. An unexpected visual failure with unchanged code means a rendering regression in lighting, shadows, materials, colors, geometry, or pipeline output.

## Test coverage and install gate

- `tests/unit/qa-compare.test.ts` covers image comparison thresholds, metrics, image statistics, and region sampling.
- `tests/unit/qa-report.test.ts` covers report summaries, warnings, error codes, structured report fields, and human formatting.
- `tests/unit/cli-qa.test.ts` covers option parsing, `--list` in human and JSON modes, usage errors, unavailable runs with report writing, custom paths, and help.
- `tests/browser/phase-f.spec.ts` runs the CLI in Chromium: WebGL2 reference update, all-suite comparison, a tampered reference that fails with `CLI_QA_FAILED`, a missing reference that skips with `CLI_QA_REFERENCE_MISSING`, reference restore, replacement of a file-blocked reference directory that fails all six visual tests with `CLI_IO_ERROR` and `CLI_QA_FAILED`, a report write failure to a directory that returns the tests with `CLI_IO_ERROR`, requested WebGPU options in an unavailable report, WebGPU reference update and comparison when WebGPU is available, and the committed references with the auto backend.
- `tests/unit/package.test.ts` checks the QA build configuration, docs, packaged reference files, manifests, PNG dimensions, and package `files`.
- `scripts/verify-install.mjs` checks the packed tarball contains `dist/qa-harness.js`, `docs/QA.md`, both manifests, and all reference PNGs, and checks the installed CLI in clean projects: `qa --list --json` returns four suites and six visual cases, and `qa --suite visual --backend webgl2 --json` without Playwright exits `1` with `CLI_QA_UNAVAILABLE` and still writes `qa-report.json`.

## Limits

- QA tests use the public engine API and a fixed set of built-in scenes. They are not a substitute for project-specific rendering tests. Use `nx.performance` and the showcase capture tests for project scenes.
- Visual references are hardware- and backend-specific within the thresholds. Color management, anti-aliasing, and post-processing differ across GPUs, drivers, and browser versions.
- Device-loss recovery is verified by engine recreation, not in-place recovery.
- Software GL, mobile browsers, and browsers without WebGPU or WebGL2 are not covered by the QA suite.
- Each run launches a real browser and renders frames. On slow machines or software rendering, visual tests can time out or exceed thresholds; use a hardware-accelerated browser.
- The QA toolchain requires Chrome or Playwright Chromium. In a clean project without Playwright it reports `CLI_QA_UNAVAILABLE`; only `--list` works without the browser toolchain.

See [docs/LIMITATIONS.md](LIMITATIONS.md#developer-tooling) and [docs/CLI.md](CLI.md#qa) for CLI details and the diagnostics catalog.
