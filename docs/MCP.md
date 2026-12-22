# Nexus3D MCP Server

Phase G adds a Model Context Protocol (MCP) server to the developer CLI. It exposes Nexus3D API knowledge, capabilities, scene validation and inspection, diagnostics, performance benchmarks, asset catalogs, scene templates, and safe scene document changes to AI clients.

The server runs through the internal CLI command `nexus3d mcp` in `dist/cli.js`. It adds no public exports to `nexus3d` or `nexus3d/physics`, does not change `nexus3d-api.json`, and uses no new runtime dependency: the JSON-RPC 2.0 protocol loop is built on Node.js streams and `readline`. Every tool calls existing Nexus3D code paths (the CLI's API inspection, the engine scene validator, the doctor and validation checks, the benchmark runner, the project asset validator, the scene templates, and the scene document change logic); the MCP server does not contain a second renderer.

## Quick start

Inside this repository, build the CLI first:

```bash
npm run build:lib
node dist/cli.js mcp --list
node dist/cli.js mcp --list --json
node dist/cli.js mcp --project .
```

`nexus3d mcp --list` prints server details, tools, and resources as a normal CLI result (human text, or one JSON envelope with `--json`) and exits without reading stdin. `nexus3d mcp` starts the stdio server and reads newline-delimited JSON-RPC 2.0 messages from stdin. In an installed project, use the bin entry:

```bash
npx nexus3d mcp --list
npx nexus3d mcp --project .
```

`nexus3d help mcp` shows the short usage text. For the CLI options, exit codes, and JSON envelope shared with other commands, see [docs/CLI.md](CLI.md).

## Client configuration

An MCP client starts the server as a child process. Point the client at the built CLI and at the project root that the tools may read and write. Example with an absolute CLI path:

```json
{
  "mcpServers": {
    "nexus3d": {
      "command": "node",
      "args": [
        "C:/absolute/path/to/nexus3d/dist/cli.js",
        "mcp",
        "--project",
        "C:/absolute/path/to/project"
      ]
    }
  }
}
```

When `nexus3d` is installed in the project, use the installed bin or the installed CLI file. With the bin on `PATH`:

```json
{
  "mcpServers": {
    "nexus3d": {
      "command": "nexus3d",
      "args": ["mcp", "--project", "."]
    }
  }
}
```

Or with Node.js and the installed package file:

```json
{
  "mcpServers": {
    "nexus3d": {
      "command": "node",
      "args": ["./node_modules/nexus3d/dist/cli.js", "mcp", "--project", "."]
    }
  }
}
```

The working directory of the client process is usually the project root, so `--project` may be omitted. `--project <dir>` must point to an existing directory; otherwise the CLI exits with `CLI_PROJECT_NOT_FOUND` before starting the server. In serve mode stdout carries protocol messages only. Errors that stop the server before it can answer (for example an unreadable stdin) are written to stderr with exit code `1`. When stdin closes, the server finishes the current message and exits `0`.

## Protocol

Transport: stdio with one UTF-8 JSON-RPC 2.0 message per line (`\n` separated). The server never prints logs or banners to stdout.

| Item | Behavior |
| --- | --- |
| Protocol versions | `2025-06-18` (latest), `2025-03-26`, `2024-11-05`. |
| Version negotiation | `initialize` echoes the requested `protocolVersion` when it is supported; otherwise it returns the latest version `2025-06-18`. |
| Framing | Newline-delimited JSON. One request per line; one response line per request. |
| Batch requests | Not supported (removed from MCP `2025-06-18`). A JSON array line returns JSON-RPC error `-32600`. |
| Notifications | Any message without an `id`, and any method starting with `notifications/` (including `notifications/initialized` and `notifications/cancelled`), gets no response. |
| Ordering | Lines are handled in order, one after another. |
| Session state | None. The server keeps no per-client state; `--project` fixes the project root for the process. |

Methods:

| Method | Result |
| --- | --- |
| `initialize` | `protocolVersion`, `capabilities` (`tools.listChanged: false`, `resources.subscribe: false`, `resources.listChanged: false`), `serverInfo` (`name: "nexus3d"`, `title`, `version`), and `instructions`. |
| `ping` | `{}`. |
| `tools/list` | `tools`: the 9 tool definitions with `name`, `title`, `description`, `inputSchema`, and `annotations`. |
| `tools/call` | `content` (one text block with the JSON payload), `structuredContent` (the same payload object), and `isError: true` when the payload has `ok: false` or the tool raised an error. |
| `resources/list` | `resources`: the 13 resource definitions with `uri`, `name`, `title`, `description`, and `mimeType`. |
| `resources/templates/list` | `resourceTemplates: []`. |
| `resources/read` | `contents`: one entry with `uri`, `mimeType`, and `text`. |

JSON-RPC errors:

| Code | Meaning |
| --- | --- |
| `-32700` | Parse error: a line is not valid JSON. |
| `-32600` | Invalid Request: missing or wrong `jsonrpc`/`method`, invalid `id` type, non-object message, or a batch array. |
| `-32601` | Method not found. |
| `-32602` | Invalid params: missing or wrong `params`, unknown tool name, or non-object tool `arguments`. Invalid tool arguments are reported as a tool result with `isError: true` and `error.code: "invalid-arguments"` instead. |
| `-32002` | Resource not found: unknown resource URI, or a documentation file missing from the engine install. |
| `-32603` | Internal error, including a resource that cannot be built because API metadata is unavailable. |

Tool call results always contain `content[0].text` with pretty-printed JSON and the same object in `structuredContent`. Successful tool payloads contain `ok: true`. Failed payloads contain `ok: false` and an `error` object with `code`, `message`, and optional `path` and `hint`. MCP-level failures (unknown tool, invalid params object, malformed request) use JSON-RPC error objects instead.

## Project and engine resolution

- `--project <dir>` sets the project root (default: current directory). All file paths in tool arguments are project-relative. Absolute paths, drive-qualified paths, null characters, empty paths, and paths that resolve outside the project root are rejected with `invalid-path`. This includes symbolic links and directory junctions that point outside the project root, and broken links that cannot be resolved.
- Engine knowledge comes from the project's own `nexus3d` install (`node_modules/nexus3d` or the workspace package) through `nexus3d-api.json`, the same resolution as `nexus3d inspect api`. When the project has no engine install, the CLI package's own API metadata is used.
- Scene validation uses the scene validator bundled in the CLI (`loadSceneValidation()`), loaded on demand through a dynamic import that needs the `three` peer. If `three` cannot be loaded, scene tools return `scene-validator-unavailable`.
- Documentation resources are read from the resolved engine root (the project engine install or the CLI package root). Generated resources (`nexus3d://catalog/materials`, `nexus3d://docs/scene-schema`) use the resolved engine metadata and the same constants as the runtime API.
- The server never runs project code and never launches a browser except for `nexus3d_get_performance` in `benchmark` mode, which uses the existing benchmark runner, harness, Playwright, and Chrome or Playwright Chromium.
- Writes happen only in `nexus3d_generate_scene_template` with `write: true` and in `nexus3d_apply_scene_changes` with `write: true`. Destinations must be `.json` files inside the project root. Protected package, lock, configuration, TypeScript, `node_modules`, and `.git` paths are rejected with `protected-path`. Both write UTF-8 JSON atomically (write to a temporary file in the same directory, then rename), refuse to write a scene that fails the engine validator, and refuse to overwrite an existing file unless it is the source scene or an existing valid scene document. Other CLI flags and commands are unchanged.

## Tools

| Tool | Read-only | Description |
| --- | --- | --- |
| `nexus3d_get_api` | yes | Public API exports with full details, compatibility, entry points, and capability catalogs from `nexus3d-api.json`. |
| `nexus3d_get_capabilities` | yes | Static engine capabilities, shader rules, known restrictions, and an explicit note that runtime snapshots need a browser. |
| `nexus3d_inspect_scene` | yes | Validate and inspect one scene document by file or inline document. |
| `nexus3d_validate_scene` | yes | Validate one scene document by file or inline document. |
| `nexus3d_get_diagnostics` | yes | Engine diagnostic catalog, project diagnostics, or scene diagnostics. |
| `nexus3d_get_performance` | yes | Run the browser benchmark scenarios, or list the benchmark catalog. |
| `nexus3d_get_asset_registry` | yes | Static asset catalogs plus validation of the project's configured assets. |
| `nexus3d_generate_scene_template` | no (writes only with `write: true`) | Create and validate a `minimal` or `lit` scene template; return it and optionally write it. |
| `nexus3d_apply_scene_changes` | no (destructive; writes only with `write: true`) | Apply validated partial changes to a scene document; preview by default. |

### `nexus3d_get_api`

Wraps the same code as `nexus3d inspect api --detailed`. Arguments (all optional, no extra keys allowed):

| Argument | Type | Meaning |
| --- | --- | --- |
| `entry` | string | Entry point name or subpath, for example `nexus3d` or `nexus3d/physics`. |
| `kind` | string | One of `class`, `interface`, `type`, `function`, `const`, `enum`. |
| `search` | string | Case-insensitive text filter on export names and summaries. |

Result: `ok`, `engine`, `package`, `compatibility`, `dependencies`, `entryPoints`, `filters`, `summary`, `capabilities`, `exports`, `diagnostics`. Unknown `entry` or `kind` values return `invalid-arguments` with a hint. When the project's engine metadata is missing or invalid, the tool returns `ok: false` with the engine diagnostics.

### `nexus3d_get_capabilities`

No arguments. Result: `ok`, `engine` (`version`, `source`, `metadataVersion`), `package`, `compatibility`, `dependencies`, `capabilities` (the `ApiCapabilitySummary`: rendering backends, entry points, material types, 14 material presets with descriptions and tags, custom material types, lighting presets, environment presets, procedural texture types, texture wrap modes, maximum procedural texture size, quality presets), `shaderRules`, `restrictions`, `runtimeSnapshot`, and `diagnostics`.

`runtimeSnapshot` is `{ "available": false, "reason": "..." }`: the active backend, device limits, effect fallback state, and `shadows` setting are runtime values. Create an engine in a browser and call `nx.capabilities.snapshot()` to read them.

### `nexus3d_inspect_scene`

Arguments: exactly one of `file` (project-relative scene JSON path) or `document` (inline scene JSON value).

Result: `ok: true`, `source` (`{ "kind": "file", "file": "..." }` or `{ "kind": "inline" }`), `valid`, `inspection`, `validation`, and `parseError` when a file is not valid JSON. An invalid or unparseable scene returns `ok: true` and `valid: false` with the engine validation report; it is not an MCP tool error. `inspection` is `null` when no JSON object could be parsed. The inspection view has the same fields as `nexus3d inspect scene --json` (`schemaVersion`, `name`, `background`, `activeCameraId`, `environment`, `rendering`, `counts`, `cameras`, `lights`, `objects`, `lods`, `particles`, `instances`, `resources`, `dependencies`).

### `nexus3d_validate_scene`

Arguments: exactly one of `file` or `document`. Result: `ok: true`, `source`, `valid`, `validation` (the engine `SceneValidationReport` with `valid`, `errors`, `warnings`, and `issues`), and `parseError` when applicable. Invalid scenes return `valid: false` instead of a tool error.

### `nexus3d_get_diagnostics`

Arguments:

| Argument | Type | Meaning |
| --- | --- | --- |
| `scope` | `catalog` (default), `project`, or `scene` | Diagnostic source. |
| `code` | string | Filter by diagnostic code or id, case-insensitive. For example `NEXUS3D-1001`, `MATERIAL_UNSUPPORTED`, or `CLI_SCENE_NOT_FOUND`. |
| `search` | string | Case-insensitive text filter on messages, explanations, codes, paths, and hints. |
| `file` | string | Scene scope only: project-relative scene JSON file. |
| `document` | object | Scene scope only: inline scene JSON value. |

Results:

- `catalog`: `ok`, `scope: "catalog"`, `total`, `matched`, and `entries`. Each entry has `id`, `code`, `category`, `severity`, `subsystem`, `summary`, `explanation`, `api`, `causes`, and `solutions`. It is the same catalog as [docs/ERRORS.md](ERRORS.md).
- `project`: `ok`, `scope: "project"`, `project` (`root`, `package`), `doctor` (`checks`, `summary`), `validation` (`valid`, `scenes`, `assets`, `summary`), `diagnostics` (deduplicated CLI diagnostics from `doctor` and `validate project`, filtered by `code` and `search`), and `summary`. This scope checks the project state and returns `ok: true` even when diagnostics contain errors.
- `scene`: `ok`, `scope: "scene"`, `source`, `valid`, `diagnostics` (engine scene issues with `severity`, `code`, `path`, `message`, optional `hint`), `summary` (`errors`, `warnings`, `total`), and `validation`. It needs exactly one of `file` or `document`.

`file` and `document` are rejected for `catalog` and `project` scopes with `invalid-arguments`.

### `nexus3d_get_performance`

Arguments:

| Argument | Type | Meaning |
| --- | --- | --- |
| `mode` | `benchmark` (default) or `catalog` | Run the benchmark scenarios or list the scenario catalog. |
| `scenario` | `all` (default), `baseline`, `draw-calls`, `shadows`, `shader-effects` | Benchmark mode only. Scenario to run. |
| `frames` | integer `1` to `600`, default `60` | Benchmark mode only. Measured frames per scenario. |
| `warmup` | integer `0` to `120`, default `10` | Benchmark mode only. Warm-up frames per scenario. |
| `backend` | `auto` (default), `webgpu`, `webgl2` | Benchmark mode only. Requested graphics backend. |
| `gpuTiming` | boolean, default `false` | Benchmark mode only. Request GPU timestamp queries. |

`catalog` mode returns `ok: true`, `mode: "catalog"`, `scenarios`, `defaults`, `limits`, and `diagnostics` without loading the engine or a browser. Extra benchmark arguments are rejected in `catalog` mode.

`benchmark` mode calls the same runner as `nexus3d benchmark` and returns `ok: true`, `mode: "benchmark"`, `backend`, `requestedBackend`, `gpuTimingRequested`, `browser`, `environment`, `frames`, `warmup`, `scenarios` (each with a `PerformanceAnalysisReport`), `summary`, and `diagnostics`. When the toolchain is missing (no Playwright, no `dist/benchmark-harness.js`, missing `three`, or no launchable browser), the result is `ok: false`, `isError: true`, with `error.code` set to `CLI_BENCHMARK_UNAVAILABLE` or `CLI_BENCHMARK_FAILED`, the message, hint, requested options, empty scenario list, and `diagnostics`. This is the normal result in a clean project without Playwright. Benchmark results depend on browser, GPU, driver, viewport, and headless frame pacing.

### `nexus3d_get_asset_registry`

No arguments. Result: `ok: true`, `engine`, `registry`, `project`, `diagnostics`, and `runtime`.

`registry` contains the static catalogs shared with the runtime API and the asset pipeline: `materialTypes`, `materialPresets` (with descriptions and tags), `customMaterialTypes`, `lightingPresets`, `environmentPresets`, `proceduralTextureTypes`, `textureWrapModes`, `maxProceduralTextureSize`, `qualityPresets`, `geometryTypes` (`box`, `sphere`, `plane`), `assetFormats` (`glb`, `gltf`), `supportedGltfExtensions`, `textureFileFormats` (`png`, `jpg`, `jpeg`, `webp`, `gif`, `avif`), and `registryAssetKinds` (`texture`, `material`, `shader`, `geometry`, `model`, `environment`, `lighting`).

`project` contains `configFile`, `configured` asset paths from `nexus3d.config.json`, `files` (the same structural validation results as `nexus3d validate`), and `summary`. `diagnostics` includes configuration and asset diagnostics. `runtime` is `{ "available": false, "reason": "..." }`: loading glTF/GLB assets and decoding textures needs a browser engine; in the browser, `nx.assets.load()` and `nx.registry.snapshot()` return live asset and registry entries.

### `nexus3d_generate_scene_template`

Arguments:

| Argument | Type | Meaning |
| --- | --- | --- |
| `template` | `minimal` (default) or `lit` | Template name. |
| `name` | string | Scene name, default `Nexus3D Scene`, must not be empty. |
| `file` | string | Project-relative destination path. |
| `write` | boolean, default `false` | Write the document to `file`. |
| `force` | boolean, default `false` | Allow overwriting an existing file. Requires `write: true`. |

The document is always returned in `document` after it passes the engine scene validator. `write: true` requires `file` to be a `.json` path inside the project root that is not a protected package, lock, configuration, TypeScript, `node_modules`, or `.git` path (otherwise `protected-path`). An existing file is rejected with `file-exists` unless `force: true`; with `force: true`, an existing file is overwritten only when it is a valid scene document, otherwise the tool returns `protected-path` and leaves it unchanged. Result: `ok: true`, `template`, `name`, `file` (normalized path or `null`), `written`, `validation` (`valid`, `errors`, `warnings`), and `document`. Preview (`write` false or omitted) changes nothing on disk and does not require a file.

### `nexus3d_apply_scene_changes`

Arguments:

| Argument | Type | Meaning |
| --- | --- | --- |
| `file` | string | Project-relative source scene JSON file. Also the default destination when `write: true`. |
| `document` | object | Inline source scene document. |
| `changes` | object | Required change set; see [Safe scene modification](#safe-scene-modification). |
| `write` | boolean, default `false` | Write the validated result to disk. Preview by default. |
| `output` | string | Project-relative `.json` destination path. Requires `write: true`; defaults to `file` for file input and is required for inline input. A destination other than the source file must not exist or must be an existing valid scene document. |

Pass exactly one of `file` or `document`. The tool returns the validated modified document in `document` in every successful result (preview and write). See the next section for the change schema, validation stages, and failure payloads.

## Resources

| URI | Name | MIME type | Content |
| --- | --- | --- | --- |
| `nexus3d://docs/api` | `api-reference` | `text/markdown` | [docs/API.md](API.md). |
| `nexus3d://docs/guide` | `ai-usage-guide` | `text/markdown` | [AI_USAGE.md](../AI_USAGE.md). |
| `nexus3d://catalog/materials` | `material-library` | `application/json` | Generated material library catalog from the engine constants. |
| `nexus3d://docs/shaders` | `shader-documentation` | `text/markdown` | [docs/SHADERS.md](SHADERS.md). |
| `nexus3d://docs/scene-schema` | `scene-schema` | `application/json` | Generated scene document schema reference. |
| `nexus3d://docs/errors` | `error-code-reference` | `text/markdown` | [docs/ERRORS.md](ERRORS.md). |
| `nexus3d://docs/mcp` | `mcp-server-guide` | `text/markdown` | This document, [docs/MCP.md](MCP.md). |
| `nexus3d://docs/cli` | `cli-reference` | `text/markdown` | [docs/CLI.md](CLI.md). |
| `nexus3d://docs/qa` | `qa-reference` | `text/markdown` | [docs/QA.md](QA.md). |
| `nexus3d://docs/limitations` | `limitations` | `text/markdown` | [docs/LIMITATIONS.md](LIMITATIONS.md). |
| `nexus3d://docs/performance` | `performance-guide` | `text/markdown` | [docs/PERFORMANCE.md](PERFORMANCE.md). |
| `nexus3d://docs/recipes` | `recipes` | `text/markdown` | [docs/RECIPES.md](RECIPES.md). |
| `nexus3d://docs/game-integration` | `game-integration` | `text/markdown` | [docs/GAME_INTEGRATION.md](GAME_INTEGRATION.md). |

Documentation resources are concrete files shipped in the engine package; missing files return JSON-RPC error `-32002`.

`nexus3d://catalog/materials` contains `source` (package name, version, metadata schema version), the full `ApiCapabilitySummary` (`renderingBackends`, `entryPoints`, `materialTypes`, `materialPresets`, `materialPresetCatalog`, `customMaterialTypes`, `lightingPresets`, `environmentPresets`, `proceduralTextureTypes`, `textureWrapModes`, `maxProceduralTextureSize`, `qualityPresets`), and `limits` notes. It describes built-in materials; runtime handles and compile state need a browser engine.

`nexus3d://docs/scene-schema` contains:

- `schemaVersion: 1` and `description`;
- `requiredKeys` from the scene document validator, `materialTextureSlots` (the 22 built-in material texture slots: `map`, `normalMap`, `roughnessMap`, `metalnessMap`, `emissiveMap`, `displacementMap`, `aoMap`, `alphaMap`, `transmissionMap`, `thicknessMap`, `clearcoatMap`, `clearcoatRoughnessMap`, `clearcoatNormalMap`, `sheenColorMap`, `sheenRoughnessMap`, `specularIntensityMap`, `specularColorMap`, `iridescenceMap`, `iridescenceThicknessMap`, `anisotropyMap`, `bumpMap`, `heightMap`, and their use in `resources.materials`), and `lightTypeFields` (the full allowed fields for each light type: `ambient`, `hemisphere`, `directional`, `point`, `spot`);
- `issueCodes`: `invalid-document`, `invalid-field`, `duplicate-id`, `missing-reference`, `custom-material-external`, `missing-external-material`, `disposed-resource`, `world-not-serialized`, `invalid-change`;
- `geometryTypes`, `defaults` (object transform, shadow, and visibility defaults; light intensity default), full `templates.minimal` and `templates.lit` documents, `changeOperations` (see below), `apiTypes` (public scene-related type and interface exports from the API metadata), `diagnosticCatalogSummary`, and `notes`.

## Safe scene modification

`nexus3d_apply_scene_changes` changes scene JSON through a closed change set. It is preview-first and validates twice with the real engine scene validator.

Workflow:

1. Validate the source. The source scene must parse as a JSON object and pass `validateSceneDocument`. If not, the result is `ok: false`, `stage: "source-validation"`, with `issues` and `validation`.
2. Apply the change set to a deep clone of the source. Preflight checks run before any mutation; the input document is never changed.
3. Validate the modified document with `validateSceneDocument`. If it fails, nothing is written; the result is `ok: false`, `stage: "result-validation"`, with the change `report`, `issues`, and `validation`.
4. Return the modified document and report. When `write: true`, serialize with two-space indentation and a trailing newline, write a temporary file in the destination directory, and rename it over the destination.

Safety rules:

- `changes` must be an object with at least one known top-level key. Unknown keys, unknown fields, wrong types, unknown ids, duplicate update or remove entries, and taken ids are rejected with `path` and `hint`.
- Ids are unique across the whole document: `resources.textures`, `resources.materials`, `resources.assets`, `cameras`, `lights`, `objects`, `particles`, `lods`, and `instances`.
- New ids are generated deterministically from the highest numeric suffix in use (`light-N`, `object-N`; duplicated objects use `<id>-copy`, then `<id>-copy-2`, and so on). Supplied ids must not collide with any existing id.
- New lights default `intensity` to `1` and generate a `name` when omitted. Light types are `ambient`, `hemisphere`, `directional`, `point`, `spot`.
- New objects require `geometry` (an object; `box`, `sphere`, or `plane`) and a `materialId` that exists in `resources.materials`. Omitted fields default to `position: [0, 0, 0]`, `rotation: [0, 0, 0]`, `scale: [1, 1, 1]`, `castShadow: true`, `receiveShadow: true`, and `visible: true`.
- Objects used by a `lods[].levels[].objectId` cannot be removed until the LOD reference is gone.
- File reads and writes stay inside the project root; paths that resolve outside it through symbolic links or directory junctions are rejected with `invalid-path`. Write destinations must be `.json` files and must not be protected package, lock, configuration, TypeScript, `node_modules`, or `.git` paths (`protected-path`). With `write: true`, an existing destination that is neither the source scene nor a valid scene document is not overwritten (`protected-path`), and a result the engine validator rejects is never written. A preview (`write` false or omitted) writes nothing. A failed write does not leave a partial file; the temporary file is removed.
- The result is always validated by the engine scene validator after the change; the MCP server never writes a document that the engine rejects.

Change set fields:

| Field | Shape and behavior |
| --- | --- |
| `name` | Non-empty string. Whitespace is trimmed. |
| `background` | Color string, finite number, or `null` to clear. |
| `environment` | `null` to turn environment lighting off, or an object with any of `preset`, `textureId`, `intensity`, `rotation`. Merged into the existing environment (or defaults `{ preset: "studio", textureId: null, intensity: 1, rotation: 0 }` when there is none). Setting a non-null `preset` clears `textureId` unless `textureId` is also given; setting a non-null `textureId` clears `preset` unless `preset` is also given. |
| `rendering` | Object with `toneMapping` and/or `pipeline`. Each is deep-merged into the current value; only the given fields change. The engine validator rejects unknown or out-of-range values. |
| `cameras` | `update`: array of `{ id, name?, fov?, near?, far?, position?, lookAt? }`; `setActive`: existing camera id. At least one is required. |
| `lights` | `add`: light document entries (`id?`, `name?`, `type` required, `intensity?`, `color?`, `skyColor?`, `groundColor?`, `position?`, `target?`, `angle?`, `penumbra?`, `distance?`, `decay?`, `castShadow?`, `shadowMapSize?`, `shadowCameraSize?`, `shadowNear?`, `shadowFar?`, `shadowBias?`, `shadowNormalBias?`). `update`: existing light id plus any of `name`, `intensity`, `color`, `skyColor`, `groundColor`, `position`, `target`, `angle`, `penumbra`, `distance`, `decay`, `castShadow`, `shadowMapSize`, `shadowCameraSize`, `shadowNear`, `shadowFar`, `shadowBias`, `shadowNormalBias` (`type` cannot change). `remove`: array of existing light ids. |
| `objects` | `add`: `id?`, `name?`, `geometry` (required), `materialId` (required, must exist in `resources.materials`), `position?`, `rotation?`, `scale?`, `castShadow?`, `receiveShadow?`, `visible?`. `update`: existing object id plus `name`, `position`, `rotation`, `scale`, `castShadow`, `receiveShadow`, `visible` (`materialId` is rejected here; use `replaceMaterial`). `replaceMaterial`: `{ id, materialId }` with an existing object and an existing material. `duplicate`: `{ id, newId?, name?, position?, rotation?, scale? }`, copies the full source object entry. `remove`: array of existing object ids not used by a LOD group. |

At least one entry is required in each change section that is present. Light, object, and camera updates apply fields in order; a later change in the same call sees earlier additions (for example, an added light can be updated or removed by the same change set).

Successful result fields:

| Field | Meaning |
| --- | --- |
| `ok` | `true`. |
| `stage` | `"done"`. |
| `applied` | `true`. |
| `written` | `true` only when `write: true` wrote the file. |
| `file` | Normalized project-relative path that was written, or `null` for a preview. |
| `source` | `{ "kind": "file", "file": "..." }` or `{ "kind": "inline" }`. |
| `report` | `nameChanged`, `backgroundChanged`, `environmentChanged`, `renderingChanged`, `cameras: { updated, activeCameraId }`, `lights: { added, updated, removed }`, `objects: { added, updated, replacedMaterial, duplicated, removed }` (`duplicated` entries have `sourceId`, `objectId`, `name`). |
| `validation` | Final engine `SceneValidationReport`. |
| `document` | The complete modified scene document. |

Failure results have `ok: false`, an `error` object (`code`, `message`, optional `path`, `hint`), and `stage` (`source-validation`, `changes`, or `result-validation`). Change preflight failures use `error.code: "invalid-changes"` and include `issues` with `code: "invalid-change"` (or an engine issue code), `path`, `message`, and optional `hint`. Source and result validation failures include the engine `issues` and `validation` report. Other tool errors (bad paths, missing files, protected or non-scene destinations, validator unavailable, write errors) use `ok: false` with `error.code` such as `invalid-path`, `file-not-found`, `file-exists`, `protected-path`, `scene-validator-unavailable`, or `io-error`.

Example tool arguments for a preview:

```json
{
  "file": "scenes/main.json",
  "changes": {
    "name": "Updated Scene",
    "lights": {
      "add": [{ "type": "point", "intensity": 2, "color": "#ffd7a8", "position": [1, 2, 3] }],
      "update": [{ "id": "light-1", "intensity": 1.5 }]
    },
    "objects": {
      "add": [
        {
          "name": "Crate",
          "geometry": { "type": "box", "width": 1, "height": 1, "depth": 1 },
          "materialId": "material-2",
          "position": [0, 0.5, 0]
        }
      ],
      "duplicate": [{ "id": "object-2", "name": "Cube Copy", "position": [2, 0.75, 0] }]
    }
  }
}
```

Add `"write": true` (and `"output"` for inline documents) to save the validated result. Review the preview first, especially on existing project files.

## Integration example

[docs/examples/mcp-client.ts](examples/mcp-client.ts) is a small typed stdio client that spawns `node <cli> mcp --project <dir>`, performs `initialize`, sends `notifications/initialized`, calls `tools/list` and `tools/call`, and reads a resource. It needs no MCP SDK because the protocol is newline-delimited JSON-RPC 2.0.

```ts
const client = new McpStdioClient({ cliPath: 'dist/cli.js', projectDir: process.cwd() });
const info = await client.initialize();
const generated = await client.callTool('nexus3d_generate_scene_template', { template: 'minimal' });
const validation = await client.callTool('nexus3d_validate_scene', {
  document: generated.structuredContent?.document,
});
console.log(info.serverInfo, validation.isError === true ? 'invalid' : 'valid');
await client.close();
```

Typical client flow:

1. `initialize`, then send `notifications/initialized`.
2. Call `nexus3d_get_capabilities`, `nexus3d_get_api`, or read `nexus3d://docs/scene-schema` before generating scene content.
3. Validate candidates with `nexus3d_validate_scene`; inspect them with `nexus3d_inspect_scene`.
4. Preview edits with `nexus3d_apply_scene_changes` without `write`, check `report`, `issues`, and the returned document, then repeat with `write: true`.
5. Use `nexus3d_generate_scene_template` with `write: true` to create a new file; do not overwrite existing files unless `force: true`.
6. Use `nexus3d_get_diagnostics` for error codes and project state, and `nexus3d_get_performance` for browser performance data when a browser toolchain is available.

## Limits

- **Static and file data only in Node.js.** The server has no renderer and no browser. Runtime snapshots (active backend, device limits, fallback state, live registry entries, loaded assets, compiled shaders) are unavailable; the tools state this with `runtime: { available: false }` or `runtimeSnapshot.available: false`.
- **MCP surface is read plus scene JSON writes.** Tools do not run project code, install packages, edit source files, edit `nexus3d.config.json`, load assets into an engine, or render scenes. The only writes are `.json` scene documents created by `nexus3d_generate_scene_template` with `write: true` and modified by `nexus3d_apply_scene_changes` with `write: true`. Non-JSON, protected package/lock/config/TypeScript, `node_modules`, and `.git` paths are rejected; an existing file is overwritten only when it is the source scene or a valid scene document; links that resolve outside the project root are rejected. `nexus3d_get_performance` in benchmark mode launches the same browser harness as `nexus3d benchmark`.
- **Change set coverage is limited.** `changes` covers `name`, `background`, `environment`, `rendering`, `cameras`, `lights`, and `objects` (add, update, replaceMaterial, duplicate, remove). Particles, LOD groups, asset instances, and resource tables have no change operations, matching `scene.apply()`. Scene schema version `1` only; there is no migration.
- **Scene validator needs `three`.** Scene tools load the bundled scene validator chunk, which imports the `three` peer. Without it, scene tools return `scene-validator-unavailable`.
- **Protocol subset.** Stdio transport only. No HTTP, SSE, or WebSocket transport; no prompts, completions, sampling, roots, elicitation, resource subscriptions, resource change notifications, progress notifications, logging, or batch requests. List changes are never sent (`listChanged: false`). Server-to-client requests are not sent. Unknown methods return `-32601`.
- **Sequential handling.** One message per line, handled in order, one at a time. A long benchmark call blocks later requests on the same stdio connection until it finishes.
- **No authentication or sandboxing beyond path containment.** Any client that can start the process with `--project` can read text files inside that project root (for scene validation and inspection) and replace scene JSON files inside it when `write: true`. Run the server only with trusted clients and point `--project` at the intended project.
- **Catalog accuracy.** Static catalogs come from `nexus3d-api.json` and engine constants at the resolved install; they describe the installed engine version. The project's installed engine may differ from the CLI version. `nexus3d_get_performance` needs Playwright and Chrome or Playwright Chromium; without them it returns `CLI_BENCHMARK_UNAVAILABLE`.
- **Generated ids are deterministic, not persistent.** Ids are document ids for scene JSON; they are not runtime handle ids.

## Tests and verification

- `tests/unit/mcp-scene.test.ts` covers scene path containment, input parsing and validation helpers, and every change set rule (defaults, generated ids, duplicates and collisions, material checks, LOD protection, clone safety, engine validation failure, atomic writes).
- `tests/unit/cli-mcp.test.ts` covers `mcp --list` (human and JSON), help and usage errors, the in-process stdio server (`initialize`, version negotiation, notifications, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/read`, every tool, every resource, and JSON-RPC errors).
- `tests/browser/phase-g.spec.ts` spawns the built `dist/cli.js mcp` process, completes the handshake, uses the tools, writes a scene file through `nexus3d_apply_scene_changes`, and runs a real `nexus3d_get_performance` benchmark scenario in headless Chrome.
- The clean-project install gate (`scripts/verify-install.mjs`) checks `mcp --list --json` and a real stdio handshake with the scene schema resource, scene validation, performance catalog and unavailable paths, and a validated scene write in both installed projects. `tests/unit/package.test.ts` checks that this document and the compiled example client are packaged.
- Repository verification: `npm run typecheck`, `npm test`, `npm run build:lib`, `npm run api:metadata:check`, `node scripts/verify-install.mjs`, and `npm run test:browser`.

See [docs/CLI.md](CLI.md) for the `mcp` command reference, [docs/SHADERS.md](SHADERS.md) for shader documentation, [docs/ERRORS.md](ERRORS.md) for error codes, and [docs/LIMITATIONS.md](LIMITATIONS.md) for engine limits.
