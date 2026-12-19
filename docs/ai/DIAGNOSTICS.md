# Nexus3D Diagnostics

Nexus3D uses one structured error type, a diagnostic catalog with stable ids, a bounded history, and stable CLI and MCP diagnostic formats. This guide explains how to read and recover from each kind of failure. Full per-code entries are in [ERRORS.md](../ERRORS.md); the CLI catalog is in [CLI.md](../CLI.md#automated-diagnostics).

## `NexusError`

Every public engine and physics failure throws or rejects with `NexusError` (or a shared value guarded by `isNexusError(value)`).

| Field | Meaning |
| --- | --- |
| `code` | One of the 19 stable `NexusErrorCode` values. |
| `message` | Human-readable message; includes the option path and, for numeric ranges, the received value. |
| `path` | Optional full field or call path, such as `options.pixelRatio` or `renderFrame.deltaSeconds`. |
| `hint` | Optional suggested fix naming accepted values, range, or replacement call. |
| `cause` | Optional native `Error` cause from the browser or library. |
| `toJSON()` | Plain object `{ name, code, message, path?, hint?, cause? }`; `cause` is converted to a string. |

Quick recovery pattern:

1. Check `isNexusError(error)` before reading `error.code`.
2. Read `code`, `message`, `path`, and `hint`; keep `cause` for logs and bug reports.
3. Fix the value or lifecycle. Do not retry `INVALID_OPTION`, `DISPOSED`, `SCENE_DISPOSED`, or ownership errors without a change.
4. Texture and asset load errors can be retried after fixing the URL, file, network, CORS, or signal.
5. Use `diagnoseError()` or `nx.diagnostics.explain()` when you need structured causes and solutions.

## Error and warning catalog

The 19 `NexusErrorCode` values map to `NEXUS3D-1001` through `NEXUS3D-1019`:

| Code | Diagnostic id | Category / subsystem | Meaning and typical fix |
| --- | --- | --- | --- |
| `INVALID_OPTION` | `NEXUS3D-1001` | validation / engine | Wrong type, range, enum, color, vector, combination, invalid document or change, or invalid release/removal. Read `path` and `hint`; pass a valid value. |
| `CANVAS_NOT_FOUND` | `NEXUS3D-1002` | configuration / engine | The `options.canvas` selector matches no element. Add the element or fix the selector. |
| `INVALID_CANVAS` | `NEXUS3D-1003` | configuration / engine | The canvas is not a canvas element, `document` is missing, or the canvas has no visible size. Run in a browser and give the canvas a CSS or attribute size. |
| `INIT_FAILED` | `NEXUS3D-1004` | backend / engine | The renderer could not start, no backend was found, or Rapier/WebAssembly failed. Check WebGPU/WebGL2 support and `error.cause`. |
| `RENDER_FAILED` | `NEXUS3D-1005` | runtime / renderer | A render or animation-loop exception occurred. Fix the cause, then restart with `start()` or `renderFrame()`. |
| `DISPOSED` | `NEXUS3D-1006` | lifecycle / engine | The engine or a handle was used after disposal. Do not keep handles after `dispose()`; create a new handle or engine. |
| `SCENE_DISPOSED` | `NEXUS3D-1007` | lifecycle / scene | A scene or attached system was used after disposal. Create a new scene and attach cameras, lights, objects, and worlds. |
| `UNKNOWN_SCENE` | `NEXUS3D-1008` | ownership / scene | A scene from another engine was passed in. Use scenes from the same engine. |
| `UNKNOWN_CAMERA` | `NEXUS3D-1009` | ownership / scene | `cameras.setActive()` received a camera from another scene. Use a camera from that scene. |
| `NO_ACTIVE_CAMERA` | `NEXUS3D-1010` | configuration / scene | Rendering, `measureCost()`, or `warmUp()` ran without an active camera. Add one with `scene.cameras.add()` or call `setActive()`. |
| `RESOURCE_DISPOSE_FAILED` | `NEXUS3D-1011` | resource / engine | A resource `dispose()` threw during cleanup. Read `error.cause`, fix the failing resource, and check the error event. |
| `TEXTURE_LOAD_FAILED` | `NEXUS3D-1012` | resource / textures | Image download or decode failed. Check the URL, CORS, and format; retry after the fix. |
| `UNKNOWN_TEXTURE` | `NEXUS3D-1013` | ownership / textures | A texture from another engine was passed in. Use textures created by the same engine. |
| `UNKNOWN_MATERIAL` | `NEXUS3D-1014` | ownership / materials | A material handle from another engine was passed in (for example to an object or `disposeCustom()`). Built-in handles passed to `disposeCustom()` raise `INVALID_OPTION`. Use handles from the same engine. |
| `MATERIAL_COMPILE_FAILED` | `NEXUS3D-1015` | shader / materials | Shader compilation rejected. Read `error.cause` and the console; check material settings and backend limits. GLSL `ShaderMaterial` reports `unsupported` instead. |
| `ASSET_LOAD_FAILED` | `NEXUS3D-1016` | asset / assets | Model download or external resource fetch failed. Check URL, status, CORS, relative paths, and file size. |
| `ASSET_INVALID_FORMAT` | `NEXUS3D-1017` | asset / assets | glTF/GLB data is malformed or inconsistent. Re-export valid glTF 2.0 or GLB data and check indices and chunks. |
| `ASSET_UNSUPPORTED` | `NEXUS3D-1018` | asset / assets | Unsupported glTF version, required extension, or missing decoder. Export glTF 2.0, enable `decoderPath`, or convert the feature. |
| `ASSET_ABORTED` | `NEXUS3D-1019` | asset / assets | The abort signal fired during a load. Disposing the engine during a load rejects with `DISPOSED` instead. Handle cancellation; retry with a fresh signal if needed. |

Additional diagnostic codes that are not `NexusErrorCode` values:

| Code | Diagnostic id | Category / subsystem | Severity | Meaning |
| --- | --- | --- | --- | --- |
| `BACKEND_FALLBACK` | `NEXUS3D-W001` | backend / renderer | warning | `backend: 'auto'` started on WebGL2 because WebGPU was unavailable. |
| `MATERIAL_UNSUPPORTED` | `NEXUS3D-W002` | shader / materials | warning | A fresh compile returned `status: 'unsupported'` (for example GLSL `ShaderMaterial`). Use TSL `NodeMaterial`. |
| `UNKNOWN_ERROR` | `NEXUS3D-9000` | runtime / engine | error | A thrown value was not a `NexusError`. Inspect `message` and `cause`. |

## Structured reports and history

`diagnoseError(error, context?)` converts any thrown value into a `NexusDiagnostic` and never throws. `nx.diagnostics.explain(error, context?)` does the same and adds the engine backend and frame without recording. A `NexusDiagnostic` has:

`id`, `code`, `category`, `severity`, `subsystem`, `summary`, `explanation`, `message`, `api`, `causes`, `solutions`, and optional `path`, `hint`, `backend`, `cause`, and `frame`.

`DiagnosticContext` accepts `backend`, `path`, and `frame`.

`nx.diagnostics` methods:

- `history()` returns a copy of recorded diagnostics, oldest first.
- `snapshot()` returns `{ backend, capacity, entries, counts }` with `counts: { error, warning, info, total }`.
- `explain(error, context?)` returns one diagnostic without recording it.
- `clear()` empties the history and returns the API.

The history holds up to 100 entries; oldest entries drop first. It records:

- each `NexusError` reported through the engine error path (runtime `error` event and `onError`, plus disposal failures);
- errors thrown by `nx.renderFrame()`;
- failed `nx.materials.compile()` calls;
- `BACKEND_FALLBACK` when `createNexus({ backend: 'auto' })` starts on WebGL2;
- one `MATERIAL_UNSUPPORTED` warning for each fresh compile result with `status: 'unsupported'` (cached results do not repeat it).

Errors thrown synchronously by other manager methods are **not** recorded automatically. Pass them to `diagnoseError()` or `nx.diagnostics.explain()`. History, snapshot, explain, and clear remain readable after disposal. The catalog for all engine diagnostics is available through MCP `nexus3d_get_diagnostics` with `scope: "catalog"`.

## Scene, material, and registry reports

**Scene validation.** `validateSceneDocument()` and `scene.validate()` return `{ valid, errors, warnings, issues }`. Issue codes are `invalid-document`, `invalid-field`, `duplicate-id`, `missing-reference`, `custom-material-external` (warning), `missing-external-material`, `disposed-resource`, `world-not-serialized` (warning), and `invalid-change`. Every issue has `severity`, `code`, `path`, `message`, and optional `hint`. Fix errors before deserializing or writing; warnings do not block deserialization. See [SCENE_FORMAT.md](SCENE_FORMAT.md#validation).

**Material validation.** `nx.materials.validate(options?)` never throws. It returns `{ valid, issues }` with the first issue: `invalid-value`, `unsupported-feature`, `invalid-texture`, or `disposed-resource`. Each issue has `severity: "error"`, `code`, `path`, `message`, and optional `hint`. It checks options and texture ownership, not shader compilation.

**Registry validation.** `nx.registry.validate()` returns `{ valid, errors, warnings, issues }` with codes `missing-asset` (error: failed loads or absent dependency targets), `disposed-resource` (error), and `duplicate-asset` (warning: multiple live textures or separate live model templates with the same exact URL). Pending loads do not fail validation.

## CLI diagnostics

The CLI prints one JSON envelope with `--json`:

`schemaVersion`, `tool`, `toolVersion`, `command`, `ok`, `exitCode`, `projectRoot`, `summary` (`errors`, `warnings`, `info`, `total`), `diagnostics`, and `data`.

Each diagnostic has `code`, `severity` (`error`, `warning`, or `info`), `category`, and `message`; optional fields are `path`, `hint`, `file`, `line`, and `column`. Exit codes: `0` success (warnings and skips do not change it), `1` command or validation failure, `2` invalid usage.

CLI diagnostic codes (severity is `error` unless marked):

| Code | Meaning |
| --- | --- |
| `CLI_INVALID_ARGUMENT` | Invalid option value, filter, template, or extra argument. |
| `CLI_UNKNOWN_COMMAND` | Unknown command, inspect/validate/generate target, or help topic. |
| `CLI_UNKNOWN_OPTION` | Option not accepted by the command. |
| `CLI_MISSING_OPTION_VALUE` | Option that takes a value has no value. |
| `CLI_MISSING_ARGUMENT` | Required positional argument or command is missing. |
| `CLI_PROJECT_NOT_FOUND` | `--project` is not an existing directory. |
| `CLI_PACKAGE_NOT_FOUND` | The project has no `package.json`. |
| `CLI_PACKAGE_INVALID` | `package.json` is invalid JSON or has invalid field types. |
| `CLI_CONFIG_INVALID` | `nexus3d.config.json` cannot be read or parsed. |
| `CLI_CONFIG_FIELD` | Configuration field is unknown, duplicated, wrong type, or an invalid path. |
| `CLI_ENGINE_NOT_FOUND` | Project does not depend on or install `nexus3d`. |
| `CLI_ENGINE_INVALID` | Engine package is missing required package fields. |
| `CLI_ENGINE_BUILD_MISSING` (warning) | One or more engine build files are missing. |
| `CLI_API_METADATA_MISSING` | `nexus3d-api.json` is missing. |
| `CLI_API_METADATA_INVALID` | `nexus3d-api.json` is invalid JSON or does not match schema 1.0. |
| `CLI_API_METADATA_VERSION` | API metadata version differs from the engine package version. |
| `CLI_API_UNKNOWN_EXPORT` | Imported or re-exported name is not in the entry point exports (suggestion when close). |
| `CLI_API_UNKNOWN_SUBPATH` | `nexus3d` module specifier is not an exported subpath. |
| `CLI_API_DEFAULT_IMPORT` | Static default import is used; Nexus3D exposes named exports only. |
| `CLI_API_DEPRECATED` (warning) | A deprecated export is used. |
| `CLI_API_EXPERIMENTAL` (warning) | An experimental export is used. |
| `CLI_PEER_MISSING` | A required peer dependency is not installed. |
| `CLI_PEER_OPTIONAL_MISSING` | Optional peer is missing while `nexus3d/physics` is imported. |
| `CLI_PEER_RANGE` | Installed peer version is outside the supported range. |
| `CLI_NODE_VERSION` | Running Node.js version is outside the supported range. |
| `CLI_SCENE_VALIDATOR_UNAVAILABLE` | Bundled scene validator could not load its `three` peer. |
| `CLI_ENTRY_MISSING` | Configured entry file is missing, not a file, or not a supported source file. |
| `CLI_SOURCE_MISSING` | Configured source path does not exist. |
| `CLI_SOURCE_UNREADABLE` | Source directory or file cannot be read or is not a supported source file. |
| `CLI_SCENE_NOT_FOUND` | Scene file does not exist. |
| `CLI_SCENE_UNREADABLE` | Scene path is not a readable file, or stdin cannot be read. |
| `CLI_ASSET_MISSING` | Configured asset path does not exist. |
| `CLI_ASSET_UNSUPPORTED` | File type, glTF/GLB version, or required glTF extension is not supported. |
| `CLI_ASSET_INVALID` | glTF/GLB or image file is malformed, mismatched, or truncated. |
| `CLI_ASSET_MISSING_RESOURCE` | Local buffer or image referenced by a glTF file is missing. |
| `CLI_BUILD_NOT_CONFIGURED` | No build command or `scripts.build` exists (`doctor` reports it as a warning; `build` as an error). |
| `CLI_BUILD_FAILED` | Build command could not start or exited non-zero. |
| `CLI_BENCHMARK_UNAVAILABLE` | Benchmark needs the built harness, `three`, Playwright, and a launchable browser. |
| `CLI_BENCHMARK_FAILED` | Benchmark harness, page, scenario, or requested WebGPU backend failed. |
| `CLI_QA_UNAVAILABLE` | QA needs the built harness, `three`, Playwright, and a launchable browser. |
| `CLI_QA_FAILED` | One or more QA tests failed, or requested WebGPU was not selected. |
| `CLI_QA_REFERENCE_MISSING` (warning) | Visual test skipped because its reference image is missing. |
| `CLI_QA_SKIPPED` (warning) | A non-reference QA test was skipped. |
| `CLI_FILE_EXISTS` | `generate scene` refused to overwrite without `--force`. |
| `CLI_IO_ERROR` | Generated scene, report, or reference file could not be created or written. |
| `CLI_UNEXPECTED_ERROR` | Unexpected CLI or generator failure. |

Scene validation diagnostics reported by the CLI keep the engine issue codes (for example `invalid-field`) and use category `scene`. See [CLI.md](../CLI.md#json-output) for command data shapes and the full catalog.

## MCP errors

MCP failures come in three forms:

1. **JSON-RPC errors:** `-32700` parse error, `-32600` invalid request (including batch arrays), `-32601` method not found, `-32602` invalid params or unknown tool, `-32002` resource not found or missing documentation file, and `-32603` internal error (including a generated resource that cannot be built because API metadata is unavailable).
2. **Tool result failures:** the result has `isError: true` and a JSON payload with `ok: false` and `error: { code, message, path?, hint? }`. Tool error codes are `invalid-arguments`, `invalid-path`, `protected-path`, `file-exists`, `file-not-found`, `file-unreadable`, `io-error`, `scene-validator-unavailable`, `api-metadata-unavailable`, `template-invalid`, and `internal-error`. `api-metadata-unavailable` means engine API metadata could not be resolved. `template-invalid` means a generated scene template failed engine validation (a Nexus3D bug). `internal-error` means a tool handler threw an unexpected error.
3. **Scene change failures:** `ok: false` with `stage` (`source-validation`, `changes`, or `result-validation`), an `error` object, and `issues`. `nexus3d_apply_scene_changes` returns `error.code` set to `invalid-scene` with `stage: "source-validation"` when the source document fails validation, `invalid-changes` with `stage: "changes"` when preflight rejects the change set (issue code `invalid-change`), and `invalid-result` with `stage: "result-validation"` when the modified document fails validation (nothing is written). Invalid scene content is not a tool error in validation tools: they return `ok: true` with `valid: false` and the engine report.

See [MCP.md](../MCP.md#protocol) for the protocol and error tables.

## Reports

- **QA report:** `nexus3d qa` writes `qa-report.json` (or `--report`) on every run, including failed and unavailable runs. It contains `summary`, `tests`, `warnings`, `errorCodes`, `diagnostics`, `backend`, `browser`, and `environment`. Read `summary.failed`, `backend.selected`, `warnings`, `errorCodes`, and `diagnostics` to gate a run. See [QA.md](../QA.md#automated-reports).
- **Test reports:** `npm test` writes `test-results/unit-report.json` and `npm run test:browser` writes `test-results/browser-report.json`.
- **Benchmark output:** `nexus3d benchmark --json` returns each scenario's `PerformanceAnalysisReport`, with metrics whose `kind` is `measured`, `estimated`, or `unavailable`. See [PERFORMANCE_GUIDE.md](PERFORMANCE_GUIDE.md).

## Related documents

- [ERRORS.md](../ERRORS.md) — cause, path, fix, and example for every error code.
- [CLI.md](../CLI.md#automated-diagnostics) — CLI diagnostics, exit codes, and JSON output.
- [MCP.md](../MCP.md) — MCP protocol, tool errors, and resource errors.
- [QA.md](../QA.md) — QA suites, warnings, and report fields.
- [SCENE_FORMAT.md](SCENE_FORMAT.md) — scene validation and change issues.
- [LIMITATIONS.md](../LIMITATIONS.md) — known limits that explain persistent failures.
