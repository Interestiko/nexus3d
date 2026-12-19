# Nexus3D MCP Integration

Nexus3D includes an optional Model Context Protocol (MCP) server in its developer CLI. AI clients can read API and scene knowledge, inspect and validate scene documents, query diagnostics and asset catalogs, run browser benchmarks, and preview or write safe scene JSON changes. The server is an interface to existing Nexus3D and CLI code; it contains no second renderer and adds no public exports or runtime dependency.

The complete command, tool, and schema reference is in [MCP.md](../MCP.md).

## Quick start

In this repository, build the CLI first:

```bash
npm run build:lib
node dist/cli.js mcp --list
node dist/cli.js mcp --list --json
node dist/cli.js mcp --project .
```

`nexus3d mcp --list` prints server details, 9 tools, and 13 resources as a normal CLI result and exits without reading stdin. `nexus3d mcp` starts the stdio server and reads newline-delimited JSON-RPC 2.0 messages from stdin. In an installed project, use `npx nexus3d mcp`.

## Client configuration

Point the MCP client at the built CLI and the project root the tools may inspect:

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

With the `nexus3d` bin on `PATH`:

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

`--project <dir>` must point to an existing directory; otherwise the CLI exits with `CLI_PROJECT_NOT_FOUND` before starting the server. The client working directory is normally the project root, so `--project` may be omitted. In serve mode stdout carries protocol messages only; logs never go to stdout. When stdin closes, the server finishes the current message and exits `0`. Errors that stop startup are written to stderr with exit code `1`.

## Protocol

- **Transport:** stdio, one UTF-8 JSON-RPC 2.0 message per line (`\n` separated). Stdout has protocol lines only.
- **Versions:** `2025-06-18` (latest), `2025-03-26`, and `2024-11-05`. `initialize` echoes the requested version when supported and otherwise returns `2025-06-18`.
- **Methods:** `initialize`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/templates/list` (empty), and `resources/read`.
- **Notifications:** messages without an `id` and methods starting with `notifications/` get no response. Send `notifications/initialized` after `initialize`.
- **Batch requests:** not supported; a JSON array line returns JSON-RPC error `-32600`.
- **Ordering and state:** messages are handled in order, one at a time. The server keeps no per-client state; `--project` fixes the project root.
- **Tool results:** `content` has one text block with pretty-printed JSON, and `structuredContent` holds the same object. Successful payloads have `ok: true`. Failed payloads have `ok: false` and `error: { code, message, path?, hint? }`; `isError` is `true`.
- **Errors:** `-32700` parse error, `-32600` invalid request, `-32601` method not found, `-32602` invalid params or unknown tool, `-32002` resource not found or missing documentation file, `-32603` internal error (including generated resources that cannot be built because API metadata is unavailable).

## Tools

| Tool | Read-only | Use it for |
| --- | --- | --- |
| `nexus3d_get_api` | yes | Public API exports from `nexus3d-api.json` with full details, compatibility, entry points, and catalogs. Optional `entry`, `kind`, and `search` filters. |
| `nexus3d_get_capabilities` | yes | Static backends, material presets, custom material types, lighting and environment presets, texture types, quality presets, `shaderRules`, `restrictions`, and an explicit note that runtime snapshots need a browser. |
| `nexus3d_inspect_scene` | yes | Validate and inspect one scene document from a project-relative `file` or inline `document`. |
| `nexus3d_validate_scene` | yes | Validate one scene document and return the engine `SceneValidationReport`. Invalid scenes return `ok: true` with `valid: false`. |
| `nexus3d_get_diagnostics` | yes | Engine catalog (`scope: "catalog"`, default), project doctor plus validation (`scope: "project"`), or scene issues (`scope: "scene"`). Filter with `code` or `search`. |
| `nexus3d_get_performance` | yes | `mode: "benchmark"` runs benchmark scenarios; `mode: "catalog"` lists scenarios, defaults, and limits without a browser. |
| `nexus3d_get_asset_registry` | yes | Static material, lighting, environment, texture, quality, geometry, and asset-format catalogs, plus validation of configured project assets. |
| `nexus3d_generate_scene_template` | writes only with `write: true` | Create a validated `minimal` or `lit` scene document; `write: true` requires `file`; `force: true` allows overwriting an existing valid scene. |
| `nexus3d_apply_scene_changes` | destructive; writes only with `write: true` | Apply a closed change set to a scene document. Preview is the default; `write: true` saves. |

`nexus3d_get_performance` uses the same browser harness as `nexus3d benchmark`. Without Playwright, the harness build, `three`, or a launchable browser, benchmark mode returns `ok: false` with `CLI_BENCHMARK_UNAVAILABLE` (or `CLI_BENCHMARK_FAILED` for harness failures). This is the normal result in a clean project without Playwright. `catalog` mode needs no browser.

## Resources

| URI | Content |
| --- | --- |
| `nexus3d://docs/api` | [API.md](../API.md) |
| `nexus3d://docs/guide` | [AI_USAGE.md](../../AI_USAGE.md) |
| `nexus3d://catalog/materials` | Generated material catalog from engine constants |
| `nexus3d://docs/shaders` | [SHADERS.md](../SHADERS.md) |
| `nexus3d://docs/scene-schema` | Generated scene document schema reference (JSON) |
| `nexus3d://docs/errors` | [ERRORS.md](../ERRORS.md) |
| `nexus3d://docs/mcp` | [MCP.md](../MCP.md) |
| `nexus3d://docs/cli` | [CLI.md](../CLI.md) |
| `nexus3d://docs/qa` | [QA.md](../QA.md) |
| `nexus3d://docs/limitations` | [LIMITATIONS.md](../LIMITATIONS.md) |
| `nexus3d://docs/performance` | [PERFORMANCE.md](../PERFORMANCE.md) |
| `nexus3d://docs/recipes` | [RECIPES.md](../RECIPES.md) |
| `nexus3d://docs/game-integration` | [GAME_INTEGRATION.md](../GAME_INTEGRATION.md) |

Documentation resources are concrete files shipped in the resolved engine install; a missing file returns `-32002`. `nexus3d://catalog/materials` contains the source package info, the full capability summary, and limits. `nexus3d://docs/scene-schema` contains `schemaVersion: 1`, `requiredKeys`, `materialTextureSlots`, `lightTypeFields`, `issueCodes`, `geometryTypes`, defaults, the `minimal` and `lit` templates, `changeOperations`, related API types, a diagnostic catalog summary, and notes. Generated resources use the resolved engine install's metadata; if it is missing or invalid, they return an internal error instead of falling back to other metadata.

The AI guides in `docs/ai/` are shipped in the package for direct reading. The MCP resource `nexus3d://docs/guide` returns the root AI usage guide, and `nexus3d://docs/api` and `nexus3d://docs/scene-schema` cover API and schema facts.

## Recommended workflow

1. `initialize`, then send `notifications/initialized`.
2. Call `nexus3d_get_capabilities` and `nexus3d_get_api`; read `nexus3d://docs/scene-schema` before generating scene content.
3. Validate candidates with `nexus3d_validate_scene` and inspect them with `nexus3d_inspect_scene`.
4. Preview scene edits with `nexus3d_apply_scene_changes` **without** `write`. Review `report`, `validation`, `issues`, and the returned `document`.
5. Repeat with `write: true` only when the preview is correct. Use `nexus3d_generate_scene_template` with `write: true` for a new file; do not overwrite existing files unless `force: true`.
6. Use `nexus3d_get_diagnostics` for error codes and project state. Use `nexus3d_get_performance` only when the browser toolchain is available.

## Safe scene modification

`nexus3d_apply_scene_changes` is preview-first and validates twice with the real engine scene validator:

1. The source must parse as a JSON object and pass `validateSceneDocument`. Failures return `ok: false`, `stage: "source-validation"`, `issues`, and `validation`.
2. Preflight checks run against a deep clone. Unknown keys, wrong types, unknown ids, duplicate updates or removes, id collisions, missing material references, and LOD-protected removals are rejected with `path` and `hint`. The input document is never changed.
3. The modified document is validated again. A failure returns `ok: false`, `stage: "result-validation"`, nothing is written, and the payload includes the change `report`, `issues`, and `validation`.
4. On success the result has `ok: true`, `stage: "done"`, `applied: true`, `written`, `file`, `source`, `report`, `validation`, and the complete modified `document`. With `write: true`, the server writes UTF-8 JSON atomically with two-space indentation and a trailing newline.

Change set coverage:

| Field | Allowed changes |
| --- | --- |
| `name` | Non-empty string; whitespace is trimmed. |
| `background` | Color string, finite number, or `null` to clear. |
| `environment` | `null` to turn off, or an object with `preset`, `textureId`, `intensity`, and/or `rotation`, merged into the current environment. |
| `rendering` | Deep-merged `toneMapping` and/or `pipeline` changes; the engine validator rejects unknown or out-of-range values. |
| `cameras` | `update` entries (`id`, optional `name`, `fov`, `near`, `far`, `position`, `lookAt`) and/or `setActive`. |
| `lights` | `add` light entries, `update` existing lights (type cannot change), `remove` ids. New lights get deterministic ids, names, and default `intensity: 1`. |
| `objects` | `add` (requires `geometry` and an existing `materialId`), `update` transforms and flags, `replaceMaterial` with an existing material id, `duplicate`, `remove` (not used by a LOD group). |

At least one known top-level key and at least one entry per present section are required. Particles, LOD groups, asset instances, and resource tables have no change operations, matching `scene.apply()`.

Write rules:

- All file paths are project-relative. Absolute paths, drive-qualified paths, null characters, empty paths, `..` escapes, and symbolic links or directory junctions that resolve outside the project root are rejected with `invalid-path`. Broken links are rejected too.
- Destinations must be `.json` files inside the project root. Protected package, lock, configuration, TypeScript, `node_modules`, and `.git` paths are rejected with `protected-path`.
- An existing destination is overwritten only when it is the source scene or an existing valid scene document. A non-scene existing file is never overwritten (`protected-path`).
- `nexus3d_generate_scene_template` rejects an existing file with `file-exists` unless `force: true`; with `force: true` it overwrites only an existing valid scene document.
- A failed write removes its temporary file and leaves no partial file. The server never writes a document the engine validator rejects.

Tool error codes are `invalid-arguments`, `invalid-path`, `protected-path`, `file-exists`, `file-not-found`, `file-unreadable`, `io-error`, `scene-validator-unavailable`, `api-metadata-unavailable`, `template-invalid`, and `internal-error`. `template-invalid` means a generated template failed engine validation (a Nexus3D bug); `internal-error` means a tool handler threw an unexpected error. Change sets also fail with `invalid-scene` when the source document fails validation, `invalid-changes` when preflight rejects the changes (issue code `invalid-change`), and `invalid-result` when the modified document fails validation.

## Engine resolution and scope

- `--project <dir>` sets the root for all tool file paths. Writes and reads stay inside it, including link resolution.
- Engine knowledge comes from the project's own `nexus3d` install through `nexus3d-api.json`, like `nexus3d inspect api`. When the project has no engine install, the CLI package's own metadata is used for API tools. Documentation resources come from the resolved engine root. Generated resources use the resolved engine metadata and engine constants.
- Scene validation uses the scene validator bundled in the CLI, loaded on demand through a dynamic import that needs the `three` peer. Without it, scene tools return `scene-validator-unavailable`.
- The server never runs project code. It launches a browser only for `nexus3d_get_performance` in benchmark mode.
- The only writes are `.json` scene documents from `nexus3d_generate_scene_template` and `nexus3d_apply_scene_changes` with `write: true`. Source files, configuration, package files, and assets are never edited.

## Integration example

[`docs/examples/mcp-client.ts`](../examples/mcp-client.ts) is a small typed stdio client that uses only Node.js built-ins. It spawns `node <cli> mcp --project <dir>`, performs `initialize`, sends `notifications/initialized`, lists tools and resources, calls tools, and reads the scene schema resource. No MCP SDK is needed because the transport is newline-delimited JSON-RPC 2.0.

## Limits and security

- **Static and file data only in Node.js.** The server has no renderer. Active backend, device limits, fallback state, live registry entries, loaded assets, and compiled shaders are unavailable. Tools state this with `runtime: { available: false }` or `runtimeSnapshot.available: false`. Runtime facts require a browser engine using the public API.
- **MCP surface.** Read tools plus scene JSON writes only. No prompts, sampling, roots, elicitation, resource subscriptions, progress, logging, or batch requests. Server-to-client requests are not sent. List change notifications are never sent (`listChanged: false`).
- **Sequential handling.** One message per line, in order. A long benchmark blocks later requests on the same connection.
- **No authentication or sandbox beyond path containment.** Any client that can start the process with `--project` can read scene documents in that root and replace allowed scene JSON files with `write: true`. Use trusted clients and point `--project` at the intended project.
- **Catalog accuracy.** Static catalogs describe the resolved installed engine version, which may differ from the CLI package version. `nexus3d` metadata must be present and valid for generated resources.
- **Deterministic ids, not persistent handles.** Generated ids (`light-N`, `object-N`, `<id>-copy`) are document ids, not runtime handle ids.
- **Change coverage.** Only name, background, environment, rendering, cameras, lights, and objects. Scene schema version `1` only; no migrations.
- **Benchmark dependency.** `nexus3d_get_performance` in benchmark mode needs the full browser toolchain. In a clean project without Playwright it returns `CLI_BENCHMARK_UNAVAILABLE`.

See [MCP.md](../MCP.md#limits) for the complete limit list and [DIAGNOSTICS.md](DIAGNOSTICS.md#mcp-errors) for error handling. Related documents: [AI_WORKFLOW.md](AI_WORKFLOW.md), [SCENE_FORMAT.md](SCENE_FORMAT.md), [CLI.md](../CLI.md#mcp), and [LIMITATIONS.md](../LIMITATIONS.md#developer-tooling).
