# Nexus3D CLI

The `nexus3d` command-line tool checks a Nexus3D project, inspects the public API and scene documents, validates imports/scenes/assets, generates scene templates, runs the project build command, runs browser performance benchmarks, runs automated rendering, backend, shader, and visual regression QA tests, and serves the Model Context Protocol (MCP) over stdio for AI clients. It is a non-interactive developer tool: every option is passed as an argument, every result goes to stdout or stderr, and every failure has a stable exit code and diagnostic code. The MCP server has its own guide in [docs/MCP.md](MCP.md).

The CLI is part of the `nexus3d` package (`dist/cli.js`, exposed as the `nexus3d` bin entry). It does not add public exports to the `nexus3d` or `nexus3d/physics` API and does not change `nexus3d-api.json`.

## Quick start

Inside this repository, build the tool first and run it from source output:

```bash
npm run build:lib
node dist/cli.js doctor
npm run --silent cli -- inspect api --entry nexus3d/physics --search createPhysics --json
node dist/cli.js benchmark --list
node dist/cli.js benchmark --scenario baseline --frames 30 --warmup 5 --json
node dist/cli.js qa --list
node dist/cli.js qa --backend webgl2 --json
node dist/cli.js mcp --list
node dist/cli.js mcp --list --json
```

`node dist/cli.js ...` and `npm run --silent cli -- ...` print only CLI output. Without `--silent`, npm prints its own `> nexus3d@1.0.0 cli` banner to stdout, which breaks JSON parsing.

After the package is installed in a project, the `nexus3d` binary is available through the package bin entry:

```bash
npx nexus3d doctor
npx nexus3d validate
npx nexus3d inspect
npx nexus3d generate scene scenes/main.json --template lit --name "Main Scene"
npx nexus3d build
npx nexus3d qa
```

Use `nexus3d help` or `nexus3d <command> --help` for short usage text. Commands never prompt for input. Only scene commands use stdin, and only when the scene file argument is `-`.

## Command structure

| Command | Purpose |
| --- | --- |
| `nexus3d doctor` | Check Node.js, `package.json`, the Nexus3D engine install, build files, API metadata, `nexus3d.config.json`, peers, source imports, and the build command. |
| `nexus3d inspect [project]` | Show the project package, engine, configuration, peers, source import usage, and configured scene/asset paths. |
| `nexus3d inspect api [options]` | Show compatibility metadata, entry points, capability catalogs, and public exports from `nexus3d-api.json`. |
| `nexus3d inspect scene <file\|->` | Validate a scene JSON document and print its resources, cameras, lights, objects, LOD groups, particles, instances, and dependency edges. |
| `nexus3d validate [project]` | Validate project configuration, imports, peers, configured scenes, and configured assets. |
| `nexus3d validate scene <file\|->` | Validate one scene JSON document with the engine scene validator. |
| `nexus3d generate scene <file\|-> [options]` | Write or print a valid scene template (`minimal` or `lit`). |
| `nexus3d build [--dry-run]` | Run the configured build command or `npm run build`. |
| `nexus3d benchmark [options]` | Run browser performance scenarios and report metrics, bottlenecks, and suggestions. |
| `nexus3d qa [options]` | Run rendering, backend, shader, and visual regression tests and write an automated report. |
| `nexus3d mcp [--list]` | Run the Model Context Protocol server over stdio, or list its tools and resources. |
| `nexus3d version` | Print the package version. |
| `nexus3d help [command...]` | Print general or command-specific help. |

`nexus3d inspect` is the same as `nexus3d inspect project`; `nexus3d validate` is the same as `nexus3d validate project`.

`nexus3d benchmark` runs built-in browser performance scenarios through the public engine performance API. `--list` prints the scenario catalog without loading an engine or launching a browser; a full run requires a built engine with `dist/benchmark-harness.js`, the `three` peer, Playwright, and Chrome or Playwright Chromium. See [`benchmark`](#benchmark).

`nexus3d qa` runs automated rendering, backend, shader, and visual regression tests in a browser and writes a structured JSON report on every run, including failures and unavailable-toolchain runs. `--list` prints suites, tests, visual cases, defaults, and limits without a browser; a full run requires a built engine with `dist/qa-harness.js`, the `three` peer, Playwright, and Chrome or Playwright Chromium. See [`qa`](#qa) and [docs/QA.md](QA.md).

`nexus3d mcp` serves the Model Context Protocol over stdio for AI clients. `--list` prints server details, 9 tools, and 13 resources as a normal CLI result; without `--list` the process reads newline-delimited JSON-RPC 2.0 from stdin and writes one response per line to stdout, then exits `0` when stdin closes. No new dependency is needed. See [`mcp`](#mcp) and [docs/MCP.md](MCP.md).

## Global options

| Option | Meaning |
| --- | --- |
| `--json` | Print one JSON envelope to stdout instead of human text. Works with commands, help, version, and usage errors. |
| `--project <dir>` | Use `<dir>` as the project root. Default: the current working directory. |
| `-h`, `--help` | Print help for the current command or help topic. |
| `-v`, `--version` | Print the Nexus3D version. |
| `--` | Stop option parsing; remaining tokens are positional arguments. |

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Command succeeded. Warnings and skipped checks do not change the exit code. |
| `1` | Command or validation failure. Diagnostics contain at least one error, the project directory was not found, or a build or file command failed. |
| `2` | Invalid command-line usage: unknown command or option, missing option value, missing argument, unexpected argument, or invalid filter/template value. |

Usage errors print human diagnostics to stderr in human mode and a JSON envelope to stdout in `--json` mode. Other command failures in human mode print to stdout; in `--json` mode all results, including failures, go to stdout as one JSON envelope and stderr stays empty unless the process itself fails.

## Command reference

### `doctor`

```bash
nexus3d doctor [--json] [--project <dir>]
```

Runs these checks and reports `[PASS]`, `[WARN]`, `[FAIL]`, or `[SKIP]` for each one:

- Node.js version against `compatibility.node` from API metadata (or from the CLI package when the project has no engine).
- `package.json` presence and field types.
- Nexus3D engine resolution: a package whose `name` is `nexus3d` is the workspace engine; in another project, `node_modules/nexus3d` is the installed engine. A missing install is an error.
- Engine build files: `dist/index.js`, `dist/index.d.ts`, `dist/physics.js`, and `dist/physics/index.d.ts`. Missing files are a warning (`CLI_ENGINE_BUILD_MISSING`); commands that need only metadata can still run.
- API metadata: `nexus3d-api.json` shape and version match with the engine package.
- Optional `nexus3d.config.json` validity.
- Required and optional peer dependencies: required peers missing or outside the supported range are errors. Optional peers are checked only as needed; a missing or out-of-range optional peer is an error only when the project has a runtime import of `nexus3d/physics` (type-only imports do not need the optional peer).
- Source imports: a clean scan passes; import errors fail; an empty default `src` directory is skipped.
- Build command: `build.command` from `nexus3d.config.json`, or `npm run build` when `package.json` has a `build` script. A project with neither gets a warning (`CLI_BUILD_NOT_CONFIGURED`), not an error.

`doctor` exits `1` when any error diagnostic is present.

### `inspect project`

```bash
nexus3d inspect [project] [--json] [--project <dir>]
```

Shows:

- the project package fields and dependency section keys;
- the resolved engine root, source (`workspace`, `node_modules`, or `cli`), version, metadata version, export count, entry points, backends, and build file flags;
- the configuration file status and effective values;
- peer checks with installed versions and range results;
- source files scanned, import records with file/line/column, module counts, symbol counts, and entry points used;
- configured scene and asset paths.

It exits `1` when project, configuration, engine, API metadata, import, or peer errors are present. Info-only runs exit `0`.

### `inspect api`

```bash
nexus3d inspect api [--entry <name|subpath>] [--kind <kind>] [--search <text>] [--detailed] [--json]
```

Reads `nexus3d-api.json` from the project engine, or from the CLI package when the project has no installed engine. It does not require a valid project package or configuration.

| Option | Meaning |
| --- | --- |
| `--entry <name\|subpath>` | Limit to one entry point. Accepts `nexus3d` or `.` for the core entry, and `nexus3d/physics` or `./physics` for the physics entry. |
| `--kind <kind>` | Limit to `class`, `interface`, `type`, `function`, `const`, or `enum`. |
| `--search <text>` | Case-insensitive match against export names and summaries. |
| `--detailed` | In human output, include type expressions, extends lists, type parameters, signatures, constructors, and members. JSON output always contains the full matching export entries. |

Output includes package metadata, compatibility ranges, dependencies, entry points, filters, counts (`summary.byKind` and `summary.byEntryPoint`), static capability catalogs derived from the runtime constants, and the matching export list. Capability data covers rendering backends, material types and all 14 material presets (with catalog descriptions and tags), custom material types, lighting presets, environment presets, procedural texture types, wrap modes, the maximum procedural texture size, and quality presets.

Invalid `--entry` or `--kind` values are usage errors (exit `2`). No matching exports is a successful result with an empty list (exit `0`).

### `inspect scene`

```bash
nexus3d inspect scene <file|-> [--json] [--project <dir>]
```

Reads scene JSON from a project-relative path, an absolute path, or stdin with `-`. It validates the document with the engine scene validator and prints a read-only view:

- schema version, scene name, background, and active camera id;
- environment and rendering settings (tone mapping, exposure, quality, enabled effects, active fallbacks);
- resources: textures, materials (kind, type, preset, texture slots), and assets;
- cameras, lights, objects (geometry values, material reference, position, rotation, LOD membership), LOD groups, particles, and instances;
- dependency edges between objects, materials, textures, and assets;
- validation status, error/warning counts, and every diagnostic.

Validation errors exit `1`; warnings do not. An unparseable document exits `1` with an `invalid-document` diagnostic and `inspection: null`.

### `validate project`

```bash
nexus3d validate [project] [--json] [--project <dir>]
```

Runs all project validation steps and returns one diagnostic list:

1. `package.json` parsing and field checks.
2. Engine resolution, engine build files, API metadata shape, and metadata version match.
3. `nexus3d.config.json` parsing and field validation.
4. Source scans for configured entry and source paths.
5. Required peer checks and optional peer checks for `nexus3d/physics` imports.
6. Configured scenes, validated with the engine scene validator.
7. Configured assets, validated structurally (glTF/GLB and image headers).

A configuration error does not stop other checks; diagnostics from all stages are collected. `data.valid` is `true` only when there are no error diagnostics. Warnings do not fail the command.

### `validate scene`

```bash
nexus3d validate scene <file|-> [--json] [--project <dir>]
```

Validates one scene JSON document with the engine scene validator. Stdin is read when `<file>` is `-`. Diagnostics reuse the engine scene validation codes (for example `invalid-document`, `invalid-field`, `duplicate-id`, `missing-reference`, `custom-material-external`, `missing-external-material`, `disposed-resource`, `world-not-serialized`, `invalid-change`) with category `scene`, the resolved scene file label, document path, message, and hint. The exit code is `1` when the document is invalid and `0` when it is valid, even if it has warnings.

The scene validator is bundled with the CLI package (`serialization-*.js` and shared chunks next to `dist/cli.js`). `validate scene` and `inspect scene` do not load a validator from the project's `node_modules`; they use the CLI package version. The scene validator chunk imports the `three` peer. Other CLI commands do not load that chunk.

When the bundled scene validator cannot load `three`, scene commands exit `1` with `CLI_SCENE_VALIDATOR_UNAVAILABLE`, a message that includes the module resolution error, and an install hint. `validate project` keeps all diagnostics already collected and continues with assets and other checks; configured scenes that could not be validated report `valid: false` and `validation: null`. `generate scene` does not write a file when the validator is unavailable.

### `generate scene`

```bash
nexus3d generate scene <file|-> [--template minimal|lit] [--name <name>] [--force] [--stdout] [--json]
```

| Option | Meaning |
| --- | --- |
| `--template <minimal\|lit>` | Template to generate. Default: `minimal`. `minimal` uses lit materials, a directional key light, a hemisphere fill light, a floor plane, and a cube. `lit` uses the `rough-stone`, `rusty-metal`, and `polished-glass` presets and three objects. |
| `--name <name>` | Scene name. Default: `Nexus3D Scene`. Must not be empty or whitespace. |
| `--force` | Overwrite an existing output file. Without it, an existing file is an error (`CLI_FILE_EXISTS`, exit `1`). |
| `--stdout` | Print the scene document to stdout and do not write a file. `-` as the file argument does the same. |
| `--json` | Print a JSON envelope. `data.document` contains the scene object. |

Generated documents use scene schema version `1`, supported material presets or fields, built-in geometry, and pipeline defaults from `resolvePipelineOptions()`. The CLI validates each generated document with the scene validator before it writes anything. Missing parent directories are created. If both `--stdout`/`-` and `--json` are used, stdout is the JSON envelope with `data.document`; without `--json`, stdout is the scene JSON text itself.

Unknown templates and empty names are usage errors (exit `2`).

### `build`

```bash
nexus3d build [--dry-run] [--json] [--project <dir>]
```

Runs the project build command in the project root:

1. `build.command` from `nexus3d.config.json` when present.
2. Otherwise `npm run build` when `package.json` has a `scripts.build` string.
3. Otherwise fails with `CLI_BUILD_NOT_CONFIGURED`.

With `--dry-run`, the command is resolved and printed but not executed. In JSON mode, `data` contains `command`, `source` (`config` or `package-script`), `cwd`, `dryRun`, `executed`, `exitCode`, `stdout`, and `stderr`. The child process runs through the platform shell with stdout and stderr captured (32 MiB limit). A non-zero child exit code maps to CLI exit code `1` and diagnostic `CLI_BUILD_FAILED`; the child exit code is kept in `data.exitCode`. Invalid package or configuration files fail before the command runs.

### `benchmark`

```bash
nexus3d benchmark [--scenario <name|all>] [--frames <1..600>] [--warmup <0..120>]
                 [--backend <auto|webgpu|webgl2>] [--gpu-timing] [--list]
                 [--json] [--project <dir>]
```

Runs browser performance scenarios with the engine performance API and reports measured and estimated metrics, detected bottlenecks, and actionable suggestions for each scenario. The command starts a temporary local HTTP server on `127.0.0.1`, serves the built engine, the browser harness, and the `three` files, opens the harness in headless Chrome (falling back to Playwright Chromium), and closes the browser and server after the run.

| Option | Meaning |
| --- | --- |
| `--scenario <name\|all>` | Scenario to run: `baseline`, `draw-calls`, `shadows`, `shader-effects`, or `all`. Default: `all`. |
| `--frames <1..600>` | Measured frames per scenario. Integer. Default: `60`. |
| `--warmup <0..120>` | Warm-up frames per scenario before measurement. Integer. Default: `10`. |
| `--backend <auto\|webgpu\|webgl2>` | Requested backend. `auto` tries WebGPU then WebGL2; `webgl2` forces WebGL2; `webgpu` fails if the engine falls back to WebGL2. Default: `auto`. |
| `--gpu-timing` | Enable `gpuTiming` and request a GPU timestamp sample after the measured frames. |
| `--list` | Print scenarios, defaults, and limits without loading an engine or browser. |

Scenarios:

| Name | Workload |
| --- | --- |
| `baseline` | Lit ground plane, four shadowed boxes, one shadow-casting directional light. |
| `draw-calls` | 225 visible boxes sharing one geometry and one material over a lit ground plane. |
| `shadows` | Three shadow-casting directional lights at 2048 px shadow maps with eight boxes. |
| `shader-effects` | High quality with ambient occlusion, volumetric fog, bloom, and color grading enabled. |

Failure handling:

- Invalid `--scenario`, `--frames`, `--warmup`, or `--backend` values are usage errors (exit `2`, `CLI_INVALID_ARGUMENT`).
- Missing engine harness build files, a missing `three` package, missing Playwright (`@playwright/test` or `playwright`), or a browser that cannot start produce `CLI_BENCHMARK_UNAVAILABLE` (exit `1`). This includes clean projects that install Nexus3D without Playwright.
- A harness load failure, scenario failure, page error, or a `--backend webgpu` run that falls back to WebGL2 produces `CLI_BENCHMARK_FAILED` (exit `1`).

In JSON mode, successful `data` contains: `backend`, `requestedBackend`, `gpuTimingRequested`, `browser` (`name`, `version`), `environment` (`userAgent`, `cores`, `devicePixelRatio`, `viewport`), `frames`, `warmup`, `scenarios`, and `summary`. Each scenario entry has `name`, `title`, `description`, and `report` (a `PerformanceAnalysisReport` with `metrics`, `thresholds`, `bottlenecks`, `suggestions`, and `summary`). `summary` counts scenarios, bottlenecks, suggestions, critical findings, and warnings. On failure, `data` keeps the requested options and reports `backend`, `browser`, `environment` as `null`, `scenarios: []`, and zeroed summary counts.

`--list` JSON `data` contains `scenarios` (`name`, `title`, `description`), `defaults`, and `limits` (`frames`, `warmup`, `backends`). Benchmark results depend on browser, GPU, driver, viewport, and headless frame pacing; compare runs on the same target hardware. Memory values marked `estimated` are estimates; GPU timing is `unavailable` with a reason when timestamp queries are not supported.

### `qa`

```bash
nexus3d qa [--suite <rendering|backend|shader|visual|all>]
           [--backend <auto|webgpu|webgl2>]
           [--references <dir>] [--update-references]
           [--report <file>] [--list] [--json] [--project <dir>]
```

Runs deterministic browser tests through the public engine API and writes a structured report. The command starts a temporary local HTTP server on `127.0.0.1`, serves the built engine, the QA harness (`dist/qa-harness.js`), the `three` files, and the reference directory, opens the harness in headless Chrome (falling back to Playwright Chromium), and closes the browser and server after the run.

| Option | Meaning |
| --- | --- |
| `--suite <name\|all>` | Suite to run: `rendering`, `backend`, `shader`, `visual`, or `all`. Default: `all`. |
| `--backend <auto\|webgpu\|webgl2>` | Requested backend. `auto` tries WebGPU and falls back to WebGL2. Default: `auto`. |
| `--references <dir>` | Reference image directory. Default: `qa/references` inside the resolved engine package. Relative paths resolve against the project root. |
| `--update-references` | Capture and write new reference images for the selected backend instead of comparing. |
| `--report <file>` | Report file path relative to the project root. Default: `qa-report.json`. Missing parent directories are created. |
| `--list` | Print suites, tests, visual cases, defaults, and limits without loading an engine or launching a browser. |

Suites and test counts:

| Suite | Tests | Covers |
| --- | --- | --- |
| `rendering` | 12 | Renderer, scene, camera, geometry, materials, textures, shaders, lighting, shadows, transparency, emissive materials, and resource disposal. |
| `backend` | 5 | Backend initialization, capability and device-limit detection, unsupported features, WebGL2 fallback, and context or device loss recovery by engine recreation. |
| `shader` | 4 | Built-in material preset compilation, custom TSL `NodeMaterial`, unsupported GLSL `ShaderMaterial`, and the shader compile cache. |
| `visual` | 6 | 480 x 360 reference comparisons for lighting, shadows, materials, colors, geometry, and pipeline effects. |

Visual regression:

- Reference frames are stored per backend in `<references>/<backend>/<case>.png` with a `manifest.json` that records the backend, viewport, format, thresholds, and cases. The package ships baselines for `webgl2` and `webgpu` in `qa/references`.
- Comparison thresholds are `pixelDifference: 12` (per-channel difference before a pixel counts as changed), `maxChangedRatio: 0.03` (3% of pixels), and `maxMeanDifference: 3` (mean absolute channel difference, 0 to 255). A visual test fails when any threshold is exceeded.
- A missing reference image skips only that test, records warning `reference-missing`, and adds CLI warning `CLI_QA_REFERENCE_MISSING`; exit code stays `0` when nothing failed.
- `--update-references` writes the selected backend's PNG files and manifest, marks those tests `passed` with `visual.updated: true`, and reports the written files in `references.updatedFiles`. If a reference image cannot be written, the affected tests fail with `visual.updated: false` and `visual.reference: null`, and the CLI adds `CLI_IO_ERROR` and `CLI_QA_FAILED`.
- WebGPU and WebGL2 frames differ slightly, so each backend uses its own reference folder. Regenerate and inspect references on new GPU hardware or browser versions before committing them.

Every run writes the automated report to `--report` even when the harness is unavailable, a test fails, or only warnings exist. With `--json`, the envelope `data` field equals the report file content. The report contains the schema version, tool and version, timestamp and duration, requested options, backend selection and capabilities, browser and environment information, reference information and thresholds, per-test results (`status`, `durationMs`, `message`, `hint`, `details`, `errorCodes`, `warnings`, `visual`), summary counts, aggregated test and browser warnings, sorted unique engine error codes, and CLI diagnostics. Browser console errors and page errors are report warnings, not CLI diagnostics. See [docs/QA.md](QA.md) for the full report schema, warning codes, thresholds, and reference workflow.

Failure handling:

- Invalid `--suite` or `--backend`, an empty `--report`, unknown options, and extra arguments are usage errors (exit `2`).
- Missing engine build files (`dist/index.js` or `dist/qa-harness.js`), a missing `three` package, missing Playwright, a browser that cannot start, or a local server failure produce `CLI_QA_UNAVAILABLE` (exit `1`) and still write an unavailable report with no tests.
- A failed test produces `CLI_QA_FAILED` (exit `1`). A skipped visual test with a missing reference produces `CLI_QA_REFERENCE_MISSING` (warning); any other skipped test produces `CLI_QA_SKIPPED` (warning). A report write failure produces `CLI_IO_ERROR` (exit `1`) and the JSON `data` still contains the tests; a reference write failure produces `CLI_IO_ERROR`, fails the affected visual tests, and also produces `CLI_QA_FAILED`.
- `--backend webgpu` runs on the selected backend when the engine falls back to WebGL2; the report records `backend.selected`, and the fallback is called out in the `CLI_QA_FAILED` hint when a test fails.

`--list` JSON `data` contains `suites` (name, title, description, tests with `id` and `name`), `visualCases` (`caseName`, `file`, `description`), `defaults`, and `limits` (`backends`, `suites`, and `visual` with `width`, `height`, and `thresholds`). A full run's `data` is the report object described in [docs/QA.md](QA.md#automated-reports).

### `mcp`

```bash
nexus3d mcp [--list] [--json] [--project <dir>]
```

Runs the Model Context Protocol server over stdio so AI clients can use Nexus3D tools and resources. The server is built on Node.js streams and `readline` and adds no dependency. In serve mode stdout carries protocol messages only; the CLI's JSON envelope and human output are not used, and `--json` applies only to `--list`.

| Option | Meaning |
| --- | --- |
| `--list` | Print server info, tool definitions, and resource definitions as a normal CLI result and exit. With `--json`, the envelope `data` has `server`, `tools`, and `resources`. |
| `--project <dir>` | Project root that bounds file paths in tools. Default: current directory. |

Serve mode:

- Reads newline-delimited JSON-RPC 2.0 messages from stdin, one per line, and writes one JSON response line per request to stdout. Empty lines are ignored. Notifications (messages without `id`, and methods starting with `notifications/`) get no response. Batch arrays return error `-32600`. When stdin closes, the server exits `0`; a fatal stream error writes to stderr and exits `1`.
- Supports MCP protocol versions `2025-06-18` (latest), `2025-03-26`, and `2024-11-05`. `initialize` echoes a supported requested version and otherwise selects the latest. `serverInfo.name` is `nexus3d` and `serverInfo.version` is the CLI package version.
- Methods: `initialize`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/templates/list`, and `resources/read`. Unknown methods return `-32601`. JSON-RPC errors use the standard codes: `-32700` parse error, `-32600` invalid request, `-32601` method not found, `-32602` invalid params or unknown tool, `-32002` resource not found, and `-32603` internal error.
- Tools return `content` with one JSON text block, `structuredContent` with the same payload object, and `isError: true` when the payload has `ok: false` or the tool raised an error. Tool errors have `ok: false` and `error: { code, message, path?, hint? }`.
- Tools (9): `nexus3d_get_api`, `nexus3d_get_capabilities`, `nexus3d_inspect_scene`, `nexus3d_validate_scene`, `nexus3d_get_diagnostics`, `nexus3d_get_performance`, `nexus3d_get_asset_registry`, `nexus3d_generate_scene_template`, and `nexus3d_apply_scene_changes`. The last two write scene JSON only when `write: true` and only inside the project root; `nexus3d_apply_scene_changes` is a preview by default and validates the source and the result with the engine scene validator.
- Resources (13): `nexus3d://docs/api`, `nexus3d://docs/guide`, `nexus3d://catalog/materials`, `nexus3d://docs/shaders`, `nexus3d://docs/scene-schema`, `nexus3d://docs/errors`, `nexus3d://docs/mcp`, `nexus3d://docs/cli`, `nexus3d://docs/qa`, `nexus3d://docs/limitations`, `nexus3d://docs/performance`, `nexus3d://docs/recipes`, and `nexus3d://docs/game-integration`. Documentation files are read from the resolved engine install; generated resources use the engine API metadata and constants.
- Scene tools load the bundled scene validator on demand; if its `three` peer cannot be loaded, they return a tool error with `error.code: "scene-validator-unavailable"`. `nexus3d_get_performance` runs the benchmark in a browser only in `benchmark` mode; `mode: "catalog"` lists scenarios without a browser, and a missing benchmark toolchain returns `ok: false` with `CLI_BENCHMARK_UNAVAILABLE` or `CLI_BENCHMARK_FAILED`.

`mcp` adds no CLI diagnostic codes of its own; protocol-level failures use JSON-RPC errors and tool argument failures use tool error payloads. `nexus3d mcp --list` uses the normal envelope and exit codes. Client configuration, the full tool and resource reference, the safe scene change schema, and limits are in [docs/MCP.md](MCP.md).

### `version` and `help`

```bash
nexus3d version [--json]
nexus3d help [command...]
nexus3d <command> --help
```

`version` prints `nexus3d <version>`. `help` accepts topics such as `doctor`, `inspect`, `inspect project`, `inspect api`, `inspect scene`, `validate`, `validate project`, `validate scene`, `build`, `benchmark`, `qa`, `mcp`, `generate`, and `generate scene`. An unknown help topic is a usage error (exit `2`).

## Project configuration

`nexus3d.config.json` is optional. Without it, the CLI uses defaults: no entry, source path `src`, no scenes, no assets, and no configured build command.

```json
{
  "schemaVersion": "1.0",
  "entry": "src/main.ts",
  "source": ["src"],
  "scenes": ["scenes/main.json"],
  "assets": ["assets"],
  "build": {
    "command": "npm run build"
  }
}
```

| Field | Type | Meaning |
| --- | --- | --- |
| `schemaVersion` | `"1.0"` | Required. Only schema version `1.0` is accepted. |
| `entry` | string | Optional entry source file. Must exist and be a supported source file. |
| `source` | string[] | Optional source files or directories. Default: `src`. Replaces the default when present. |
| `scenes` | string[] | Optional scene JSON files, relative to the project root. |
| `assets` | string[] | Optional asset files or directories, relative to the project root. |
| `build.command` | string | Optional shell command for `nexus3d build`. |

Validation rules:

- Unknown top-level fields and unknown `build` fields are errors.
- Duplicate paths inside one list are errors.
- Every path must be relative, non-empty, and stay inside the project root. Absolute paths, `..` escapes, and drive-qualified paths are errors.
- Invalid fields report `CLI_CONFIG_FIELD` with the field path and a hint; invalid JSON reports `CLI_CONFIG_INVALID`.
- Invalid fields do not hide other findings: unaffected fields remain in effect, a non-array `source` value falls back to the default `src`, and path lists keep only valid entries so later checks can still run.

## JSON output

`--json` prints one JSON object to stdout and nothing else:

```json
{
  "schemaVersion": "1.0",
  "tool": "nexus3d",
  "toolVersion": "1.0.0",
  "command": "validate project",
  "ok": false,
  "exitCode": 1,
  "projectRoot": "/absolute/project/path",
  "summary": { "errors": 1, "warnings": 0, "info": 0, "total": 1 },
  "diagnostics": [
    {
      "code": "CLI_API_UNKNOWN_EXPORT",
      "severity": "error",
      "category": "api",
      "message": "Export \"createNexsus\" is not exported by \"nexus3d\".",
      "hint": "Did you mean \"createNexus\"? Run \"nexus3d inspect api --entry nexus3d\" to list exports.",
      "file": "src/main.ts",
      "line": 2,
      "column": 10
    }
  ],
  "data": {}
}
```

Envelope fields:

| Field | Meaning |
| --- | --- |
| `schemaVersion` | Envelope schema version, `"1.0"`. |
| `tool` | Always `"nexus3d"`. |
| `toolVersion` | Version of the CLI package (`package.json`). |
| `command` | Normalized command name: `doctor`, `inspect project`, `inspect api`, `inspect scene`, `validate project`, `validate scene`, `generate scene`, `build`, `benchmark`, `qa`, `mcp`, `version`, `help`, or `help <topic>`. Unknown commands use the raw command token. |
| `ok` | `true` only when `exitCode` is `0` and there are no error diagnostics. |
| `exitCode` | The process exit code (`0`, `1`, or `2`). |
| `projectRoot` | Absolute project root for project-aware commands, or `null` for help/version and pre-dispatch usage errors. |
| `summary` | Diagnostic counts by severity and total. |
| `diagnostics` | Array of diagnostics. Empty when there are no findings. |
| `data` | Command-specific result object, or `null` when the command could not produce a result. |

Every diagnostic has `code`, `severity` (`error`, `warning`, or `info`), `category`, and `message`. Optional fields are `path` (JSON/config/document field path), `hint` (suggested fix), `file`, `line`, and `column`. CLI diagnostics use uppercase `CLI_*` codes; scene validator diagnostics keep their engine codes (kebab-case) and category `scene`.

### Command data shapes

| Command | `data` fields |
| --- | --- |
| `doctor` | `environment` (`node`, `platform`, `arch`), `tool` (`name`, `version`, `root`), `project` (`root`, `package`), `engine`, `configuration`, `checks[]` (`id`, `title`, `status`, `detail`, optional `code`), `summary` (`checks`, `diagnostics`). |
| `inspect project` | `project` (`root`, `package`, `engine`, `configuration`), `source` (`configuredPaths`, `files`, `fileCount`, `importCount`, `imports`, `modules`, `symbols`, `entryPointsUsed`), `peers`, `resources` (`scenes`, `assets`). |
| `inspect api` | `engine`, `package`, `compatibility`, `dependencies`, `entryPoints`, `filters`, `summary` (`totalExports`, `matchedExports`, `byKind`, `byEntryPoint`), `capabilities`, `exports`. With no metadata: `capabilities: null`, `exports: []`, and error diagnostics. |
| `inspect scene` | `file`, `valid`, `inspection` (or `null`), `validation` (report or `null`). |
| `validate project` | `valid`, `project`, `engine`, `configuration`, `api`, `peers`, `scenes[]` (each with `path`, `file`, `exists`, `valid`, `errors`, `warnings`, `validation`), `assets` (`configured`, `files`, `summary`), `summary` (`diagnostics`, `scenes` counts, `assets` counts). |
| `validate scene` | `file`, `valid`, `validation` (report or `null`). |
| `generate scene` | `template`, `name`, `file` (relative path or `null` for stdout), `written`, `document`. |
| `build` | `command`, `source`, `cwd`, `dryRun`, `executed`, `exitCode`, `stdout`, `stderr`. |
| `qa` | With `--list`: `suites`, `visualCases`, `defaults`, `limits`. Full run: the automated report (`schemaVersion`, `tool`, `toolVersion`, `generatedAt`, `durationMs`, `requestedBackend`, `requestedSuites`, `backend`, `browser`, `environment`, `references`, `reportFile`, `tests[]`, `summary`, `warnings[]`, `errorCodes`, `diagnostics`, `visual`). |
| `mcp` | With `--list`: `server` (`name`, `version`, `transport`, `framing`, `protocolVersions`, `latestProtocolVersion`, `projectRoot`, `instructions`), `tools[]` (`name`, `title`, `description`, `inputSchema`, `annotations`), `resources[]` (`uri`, `name`, `title`, `description`, `mimeType`). Serve mode prints no envelope. |
| `version` | `name`, `version`. |
| `help` | `topic`, `text`. |

JSON output is stable for automation. Human output is for people and is not a stable machine format; use `--json` for parsing.

## Automated diagnostics

### CLI diagnostic codes

| Code | Default severity | Category | Meaning |
| --- | --- | --- | --- |
| `CLI_INVALID_ARGUMENT` | error | usage | A value or extra argument is invalid. |
| `CLI_UNKNOWN_COMMAND` | error | usage | The command, inspect/validate/generate target, or help topic is unknown. |
| `CLI_UNKNOWN_OPTION` | error | usage | An option is not accepted by the command. |
| `CLI_MISSING_OPTION_VALUE` | error | usage | An option that takes a value has no value. |
| `CLI_MISSING_ARGUMENT` | error | usage | A required positional argument or command is missing. |
| `CLI_PROJECT_NOT_FOUND` | error | project | `--project` does not point at an existing directory. |
| `CLI_PACKAGE_NOT_FOUND` | error | project | The project has no `package.json`. |
| `CLI_PACKAGE_INVALID` | error | project | `package.json` is not valid JSON or has invalid field types. |
| `CLI_CONFIG_INVALID` | error | configuration | `nexus3d.config.json` cannot be read or parsed. |
| `CLI_CONFIG_FIELD` | error | configuration | A configuration field is unknown, duplicated, wrong type, or an invalid path. |
| `CLI_ENGINE_NOT_FOUND` | error | project | The project does not depend on or install `nexus3d`. |
| `CLI_ENGINE_INVALID` | error | project | The engine package is missing required package fields. |
| `CLI_ENGINE_BUILD_MISSING` | warning | environment | One or more engine build files are missing. |
| `CLI_API_METADATA_MISSING` | error | api | `nexus3d-api.json` is missing. |
| `CLI_API_METADATA_INVALID` | error | api | `nexus3d-api.json` is not valid JSON or does not match schema 1.0. |
| `CLI_API_METADATA_VERSION` | error | api | API metadata version differs from the engine package version. |
| `CLI_API_UNKNOWN_EXPORT` | error | api | An imported or re-exported name is not in the entry point exports. Includes a suggestion when close. |
| `CLI_API_UNKNOWN_SUBPATH` | error | api | A `nexus3d` module specifier is not an exported subpath. |
| `CLI_API_DEFAULT_IMPORT` | error | api | A static default import is used; Nexus3D exposes named exports only. |
| `CLI_API_DEPRECATED` | warning | api | A deprecated export is used. |
| `CLI_API_EXPERIMENTAL` | warning | api | An experimental export is used. |
| `CLI_PEER_MISSING` | error | environment | A required peer dependency is not installed. |
| `CLI_PEER_OPTIONAL_MISSING` | error | environment | An optional peer is missing while `nexus3d/physics` is imported. |
| `CLI_PEER_RANGE` | error | environment | An installed peer version is outside the supported range. |
| `CLI_NODE_VERSION` | error | environment | The running Node.js version is outside the supported range. |
| `CLI_SCENE_VALIDATOR_UNAVAILABLE` | error | environment | The bundled scene validator could not load its `three` peer; install a compatible `three` peer and retry. |
| `CLI_ENTRY_MISSING` | error | project | The configured entry file is missing, is not a file, or is not a supported source file. |
| `CLI_SOURCE_MISSING` | error | project | A configured source path does not exist. |
| `CLI_SOURCE_UNREADABLE` | error | project | A source directory or file cannot be read, or is not a supported source file. |
| `CLI_SCENE_NOT_FOUND` | error | scene | A scene file does not exist. |
| `CLI_SCENE_UNREADABLE` | error | scene | A scene path is not a readable file, or stdin cannot be read. |
| `CLI_ASSET_MISSING` | error | asset | A configured asset path does not exist. |
| `CLI_ASSET_UNSUPPORTED` | error | asset | A file type, glTF version, GLB version, or required glTF extension is not supported. |
| `CLI_ASSET_INVALID` | error | asset | A glTF/GLB or image file is malformed, mismatched, or truncated. |
| `CLI_ASSET_MISSING_RESOURCE` | error | asset | A local buffer or image referenced by a glTF file is missing. |
| `CLI_BUILD_NOT_CONFIGURED` | error | configuration | No build command or `scripts.build` exists. `doctor` reports this code as a warning; `build` reports it as an error. |
| `CLI_BUILD_FAILED` | error | build | The build command could not start or exited with a non-zero code. |
| `CLI_BENCHMARK_UNAVAILABLE` | error | environment | The benchmark needs a built engine with `dist/benchmark-harness.js`, the `three` peer, Playwright, and a launchable browser. |
| `CLI_BENCHMARK_FAILED` | error | benchmark | The benchmark harness, browser page, or a scenario failed, or a requested WebGPU backend was not selected. |
| `CLI_QA_UNAVAILABLE` | error | environment | The QA harness needs a built engine with `dist/qa-harness.js`, the `three` peer, Playwright, and a launchable browser. |
| `CLI_QA_FAILED` | error | qa | One or more QA tests failed. |
| `CLI_QA_REFERENCE_MISSING` | warning | qa | A visual test was skipped because its reference image is missing. |
| `CLI_QA_SKIPPED` | warning | qa | A QA test that is not a missing-reference skip was skipped. |
| `CLI_FILE_EXISTS` | error | project | `generate scene` refused to overwrite an existing file without `--force`. |
| `CLI_IO_ERROR` | error | project | A generated scene file could not be created or written. |
| `CLI_UNEXPECTED_ERROR` | error | internal | An unexpected CLI or generator failure. |

Scene validation diagnostics use the engine scene issue codes from the scene validator and are listed with `category: "scene"`.

### Source import scanning

`inspect project`, `validate project`, and `doctor` scan source files under the configured source paths (default `src`) plus the configured entry file. Supported extensions are `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`, and `.cjs`. Directory scans skip `node_modules`, `dist`, `dist-demo`, `dist-guide-app`, `.git`, `coverage`, `build`, `.next`, `.vite`, `test-results`, and `playwright-report`.

The scanner recognizes static imports, re-exports, side-effect imports, string-literal `import()` calls, and string-literal `require()` calls whose specifier is `nexus3d`, `nexus3d/*`, or another supported subpath. Compact syntax without spaces (`import{createNexus}from'nexus3d'`) is recognized. Comments, strings, template literals, and regex literals are masked before matching, so import-like text in them is ignored. For each `nexus3d` import record, the scanner keeps the file, line, column, module specifier, entry point, imported names, type-only flag, per-module counts, per-symbol counts, and entry points used.

Checks against API metadata:

- Subpath must exist in the engine export map (`CLI_API_UNKNOWN_SUBPATH`).
- Named imports and re-exports from a known entry must exist in that entry's exports (`CLI_API_UNKNOWN_EXPORT`). Unknown names get a Levenshtein-based suggestion when a close name exists.
- Static default imports are rejected (`CLI_API_DEFAULT_IMPORT`) because the package has named exports only.
- Deprecated and experimental exports produce warnings (`CLI_API_DEPRECATED`, `CLI_API_EXPERIMENTAL`).
- A runtime import of `nexus3d/physics` (static, side-effect, dynamic, or `require`) turns on optional peer checks. Top-level `import type`, `export type`, and inline-only `type` bindings are recorded as type-only and do not require the optional peer.

The scanner is static: it does not typecheck, execute project code, follow imports into project files, resolve aliases or variables, or evaluate dynamic expressions. It validates the specifier text and names written in the source.

### Scene validation

`validate scene` and `inspect scene` parse the JSON text and pass it to `validateSceneDocument` from the bundled engine scene validator. Invalid JSON or a non-object value produces `invalid-document`; a parsed object with missing or wrong fields produces the engine's `invalid-field` diagnostics with paths and hints. `validate project` runs the same validator on every scene listed in `nexus3d.config.json`. See [docs/API.md](API.md) and [docs/LIMITATIONS.md](LIMITATIONS.md#scene-intelligence) for the scene document schema and validation rules.

### Asset validation

`validate project` checks every path in `assets`:

- **Directory scan:** recursively collects `.gltf`, `.glb`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, and `.avif` files. It skips `node_modules`, `.git`, `dist`, `dist-demo`, `dist-guide-app`, `coverage`, `test-results`, and `playwright-report`. Other files in a directory are ignored.
- **Explicit file:** an explicitly configured file with an unsupported extension is an error (`CLI_ASSET_UNSUPPORTED`).
- **glTF/GLB structure:** the file must be a JSON object with `asset.version` 2.x (glTF) or a valid GLB container (`glTF` magic, version 2, declared length equal to file length, valid chunk bounds, JSON chunk present). Missing `asset`, bad version numbers, non-array `buffers`/`images`/`meshes`/`nodes`/`animations`/`scenes`, or malformed URIs are errors.
- **Required extensions:** each entry in `extensionsRequired` must be in the engine's supported glTF extension list; unknown required extensions are errors (`CLI_ASSET_UNSUPPORTED`).
- **External resources:** local `buffers[].uri` and `images[].uri` references are resolved relative to the glTF file with URI decoding; missing files are `CLI_ASSET_MISSING_RESOURCE`. A local buffer file smaller than its declared `byteLength` is `CLI_ASSET_INVALID`. Embedded GLB buffers must fit inside the BIN chunk. `data:`, `http:`, `https:`, `blob:`, `file:`, and scheme-qualified URIs are treated as remote and are not fetched.
- **Images:** file bytes must start with a PNG, JPEG, WebP, GIF, or AVIF signature; the extension must match the detected format; PNG files of at least 24 bytes report width and height. Empty files and unknown headers are errors.
- **Statistics:** each asset result records path, kind (`model`, `texture`, or `unsupported`), format, byte size, validity, and available stats (version, buffer/image/mesh/node/animation counts, BIN bytes, external resource count, or image dimensions).

Asset validation is structural. It does not perform a complete glTF schema validation, decode compressed geometry or textures, verify that remote URLs respond, decode full images, or judge visual correctness.

## Deferred work and limits

The CLI delivers the commands above, project and API inspection, validation, JSON output, automated diagnostics, and browser performance benchmarks. These items are limited:

- **`nexus3d benchmark` needs a browser toolchain.** It requires a built engine with `dist/benchmark-harness.js`, the `three` peer, Playwright (`@playwright/test` or `playwright`), and Chrome or Playwright Chromium. It runs four fixed built-in browser scenarios, not arbitrary project scenes, and uses a temporary local server on `127.0.0.1`. Results depend on hardware, browser, and headless frame pacing. A clean project without Playwright exits `1` with `CLI_BENCHMARK_UNAVAILABLE`; `--list` works without these requirements.
- **`nexus3d qa` needs a browser toolchain and fixed scenes.** It requires a built engine with `dist/qa-harness.js`, the `three` peer, Playwright, and Chrome or Playwright Chromium. It runs 27 built-in tests over fixed scenes, not project scenes. Visual references are 480 x 360 PNG frames stored per backend in `qa/references`; comparison thresholds tolerate small device and backend differences, but frames depend on browser, GPU, driver, and color management. Regenerate and inspect references on new hardware with `--update-references`. Device-loss recovery is tested by disposing and recreating the engine; there is no in-place recovery. A clean project without Playwright exits `1` with `CLI_QA_UNAVAILABLE` after writing an unavailable report; `--list` works without these requirements.
- **`nexus3d mcp` is stdio-only and scene-JSON scoped.** It serves one client over newline-delimited JSON-RPC 2.0 with no HTTP/SSE transport, prompts, sampling, subscriptions, progress, logging, or batch requests. It exposes static catalogs and file data only: runtime capability snapshots, live registry entries, asset loading, and shader compilation need a browser engine. Its only writes are `.json` scene files created or changed with `write: true` inside the project root after engine validation; non-JSON, protected package/lock/config/TypeScript, `node_modules`, and `.git` paths are rejected, existing files are only overwritten when they are the source scene or a valid scene document, and links that resolve outside the project root are rejected. Source files, configuration, and assets are never edited. The change set covers name, background, environment, rendering, cameras, lights, and objects only; particles, LOD groups, instances, and resource tables have no change operations. Scene tools need the bundled validator's `three` peer and otherwise return `scene-validator-unavailable`. `nexus3d_get_performance` needs the browser benchmark toolchain and otherwise returns `ok: false` with `CLI_BENCHMARK_UNAVAILABLE`. See [docs/MCP.md](MCP.md).
- **No public CLI exports.** The CLI is an internal tool and adds no `nexus3d` or `nexus3d/physics` exports. `nexus3d-api.json` is the generated metadata for the engine API, including the Phase E performance types and methods.
- **Installed package only.** The `nexus3d` bin, `docs/`, and `AGENTS.md` are included in the package `files`; the package is not published to the npm registry yet. In this repository use `node dist/cli.js` or `npm run --silent cli -- <args>`.
- **Static checks only.** Project validation does not typecheck the project, bundle it, render it, or check browser/GPU availability. Scene commands need the `three` peer available to the CLI's bundled scene validator; without it they report `CLI_SCENE_VALIDATOR_UNAVAILABLE`.
- **No network access.** Asset and scene validation never fetch URLs.
- **No scene schema migration.** Scene schema version `1` only; `generate scene` writes valid schema 1 documents.
- **Fixed templates.** `generate scene` offers `minimal` and `lit` only.
- **Project configuration only.** `nexus3d.config.json` schema `1.0` has fixed fields and no environment variable or per-command overrides.

More general engine limits are in [docs/LIMITATIONS.md](LIMITATIONS.md#developer-tooling). Test coverage for the CLI is in `tests/unit/cli.test.ts`, `tests/unit/cli-benchmark.test.ts`, `tests/unit/cli-qa.test.ts`, `tests/unit/qa-compare.test.ts`, and `tests/unit/qa-report.test.ts`; MCP coverage is in `tests/unit/mcp-scene.test.ts`, `tests/unit/cli-mcp.test.ts`, and `tests/browser/phase-g.spec.ts`; browser coverage for `benchmark` and `qa` is in `tests/browser/phase-e.spec.ts` and `tests/browser/phase-f.spec.ts`. The install gate runs the installed CLI against clean core and physics projects, including `benchmark --list --json`, the missing-Playwright `CLI_BENCHMARK_UNAVAILABLE` path, `qa --list --json`, the missing-Playwright `CLI_QA_UNAVAILABLE` path with its written report file, `mcp --list --json`, and a real MCP stdio handshake with scene validation, performance catalog and unavailable paths, and a validated scene write. Full QA documentation is in [docs/QA.md](QA.md) and MCP documentation is in [docs/MCP.md](MCP.md).
