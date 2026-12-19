# Nexus3D agent instructions

Nexus3D is an AI-native 3D rendering library built on Three.js, with WebGPU preferred and WebGL2 fallback. It is version `1.0.0`, ESM only, and not yet published to the npm registry. It is a rendering library, not a game engine. The GitHub repository is `https://github.com/Interestiko/nexus3d`.

This file tells AI agents where to read and which rules and checks apply. The full AI documentation set is in [`docs/ai/`](docs/ai/AI_GUIDE.md).

## Read first

| Document | Use it for |
| --- | --- |
| [docs/ai/AI_GUIDE.md](docs/ai/AI_GUIDE.md) | Architecture, runtime flow, backends, capabilities, and tooling map. |
| [docs/ai/AI_RULES.md](docs/ai/AI_RULES.md) | Mandatory rules for generated code and repository changes. |
| [docs/ai/AI_WORKFLOW.md](docs/ai/AI_WORKFLOW.md) | Step-by-step workflow to build, validate, optimize, and deliver a game. |
| [docs/ai/API_EXAMPLES.md](docs/ai/API_EXAMPLES.md) | Tested examples tied to compiled files in `docs/examples/`. |
| [docs/ai/PROJECT_INTEGRATION.md](docs/ai/PROJECT_INTEGRATION.md) | Install, package entries, project files, CLI configuration, and distribution. |
| [docs/ai/SCENE_FORMAT.md](docs/ai/SCENE_FORMAT.md) | Scene document schema `1`, validation, deserialization, and safe changes. |
| [docs/ai/DIAGNOSTICS.md](docs/ai/DIAGNOSTICS.md) | Error codes, structured diagnostics, CLI codes, MCP errors, and reports. |
| [docs/ai/PERFORMANCE_GUIDE.md](docs/ai/PERFORMANCE_GUIDE.md) | Monitoring, bottlenecks, optimization controls, and benchmarks. |
| [docs/ai/MCP_INTEGRATION.md](docs/ai/MCP_INTEGRATION.md) | MCP client setup, tools, resources, safety rules, and limits. |
| [docs/API.md](docs/API.md) | Every public export, signature, option, default, and behavior. |
| [docs/ERRORS.md](docs/ERRORS.md) | Every `NexusErrorCode` with cause, path, and fix. |
| [docs/LIMITATIONS.md](docs/LIMITATIONS.md) | Supported scope and known limits. |
| [AI_USAGE.md](AI_USAGE.md) | Rules, complete app, task shortcuts, and delivery checklist. |
| [docs/MCP.md](docs/MCP.md) | Complete MCP server reference. |
| [docs/CLI.md](docs/CLI.md) | Complete CLI reference and diagnostic catalog. |

## Development rules

- **Use real public APIs only.** Apps import `nexus3d` and, only with physics, `nexus3d/physics`. Do not import `src/`, `dist/`, or Three.js internals, except a material passed to `nx.materials.createCustom()` and `instance.object` for advanced asset-instance access. Never invent names, options, or features.
- **Preserve the engine.** Do not rebuild working systems, remove features, or introduce unnecessary dependencies. Keep WebGPU functional and keep WebGL2 fallback working. Preserve the existing architecture and rendering quality.
- **No placeholders or fictional features.** Every new feature must work, have types, tests, docs, and a compiled example, or be documented as a limitation. Document limits in [docs/LIMITATIONS.md](docs/LIMITATIONS.md).
- **Keep the boundaries.** The core entry and CLI static chunks must not import Rapier or statically import `three`. `three` is a peer; Rapier is an optional peer used only by `nexus3d/physics`. The CLI, QA harness, and MCP server are internal tooling and add no public exports.
- **Types and errors.** Use strict TypeScript, full types, and no `any` or TypeScript suppressions. Use `isNexusError()` and read `error.code`, `error.path`, `error.hint`, and `error.cause`.
- **Metadata is generated.** Never hand-edit [`nexus3d-api.json`](nexus3d-api.json). After public API changes run `npm run api:metadata`, then `npm run api:metadata:check`.
- **Docs stay in sync.** Update [docs/API.md](docs/API.md) for public API changes, [docs/ERRORS.md](docs/ERRORS.md) for error codes, [docs/CLI.md](docs/CLI.md) for new `CLI_*` diagnostic codes, and the relevant `docs/ai/` guide, README, AI_USAGE, and CHANGELOG. Examples live as compiled files in `docs/examples/`; marked doc code blocks must match them.
- **AI docs match code.** `docs/ai/` is checked for completeness, links, anchors, error and CLI code coverage, scene schema terms, and the absence of placeholder GitHub URLs. Update it when behavior changes.
- **Lifecycle and safety.** Dispose what you create and call `await nx.dispose()` at shutdown. Validate scene documents with `validateSceneDocument()` before loading or writing. MCP writes are `.json` scene files inside the project root, preview-first, atomic, and validated by the engine; never overwrite non-scene files.
- **License and releases.** The package is `UNLICENSED` (all rights reserved). Bump the version and create a tag only for a release, when pinned consumers need it, or when the owner asks.

## Tooling quick reference

- Build the CLI and library with `npm run build:lib`, then run `node dist/cli.js <command>`, or use `npm run --silent cli -- <args>` in this repository. Installed projects use `npx nexus3d <command>`.
- Commands: `doctor`, `inspect [project]`, `inspect api`, `inspect scene`, `validate [project]`, `validate scene`, `generate scene`, `build`, `benchmark`, `qa`, `mcp`, `version`, and `help`. Every command supports `--json` and `--project <dir>`, never prompts, and uses exit codes `0`, `1`, and `2`.
- MCP: `nexus3d mcp` serves 9 tools and 13 resources over stdio JSON-RPC 2.0; `nexus3d mcp --list --json` lists them without reading stdin. See [docs/MCP.md](docs/MCP.md).
- Scene document schema facts are also available as the MCP resource `nexus3d://docs/scene-schema` and as generated templates (`nexus3d generate scene <file> --template minimal|lit`).

## Checks before committing

- For documentation, tooling, and test changes: run `npm run typecheck` and `npm test`.
- For engine, renderer, package, packaging, or build changes: run `npm run verify` (about 4.5 minutes; run it in the background and wait for it). `npm run verify` runs typecheck, unit tests, the library, demo, and guide builds, the clean-project install gate, and the browser test suite.
- Run `npm run api:metadata:check` when public exports or metadata could be affected.
- `npm run test:install` runs the install gate alone after `npm run build:lib`. It packs the package, checks the packed manifest and required files (including `AGENTS.md` and `docs/ai/`), installs offline into clean core and physics projects, typechecks strictly, builds, scans the core bundle for Rapier, and renders both apps in Chrome on WebGPU and WebGL2.
- Documentation checks include JSDoc coverage, the API export index, error catalog coverage, marked example blocks, recursive local links and heading anchors (including `docs/ai/` and `AGENTS.md`), the AI documentation set, and package metadata.

## GitHub sync

The owner wants the GitHub repository (`origin`, branch `main`) updated after every finished change in this workspace.

- After a change is complete and its checks pass, commit the changed files and push to GitHub. Do not leave finished work only on this machine.
- Commit only complete, verified work. Do not commit `node_modules/`, build output (`dist/`, `dist-demo/`, `dist-guide-app/`), logs, tarballs, or secrets.
- Before committing, run the checks for the change: `npm run typecheck` and `npm test`, or `npm run verify` for engine, renderer, package, packaging, or build changes (about 4.5 minutes; run it in the background and wait for it).
- A local `post-commit` hook pushes `main` to `origin` after each commit. If its output says the push failed, run `git push origin main`; if that fails too, report the failure to the user and keep the commit local.
- Do not amend or force-push commits that are already pushed.
- Bump the version and create a tag only for a release, when pinned consumers need the update, or when the user asks. Push a new tag with `git push origin v<version>`.
- If `origin` is missing, do not invent a URL. Tell the user to run the one-time setup: `npm run github:setup -- "<Name>" "<E-Mail>" "<GitHub-URL or owner/repo>"` with an empty GitHub repository. Details are in [docs/RELEASE.md](docs/RELEASE.md#github-distribution).
- Keep the commit message to one short sentence that says why. Follow the agent's commit footer rules.
