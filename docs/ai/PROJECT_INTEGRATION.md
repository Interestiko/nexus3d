# Nexus3D Project Integration

This guide explains how to add Nexus3D to an independent project, which files and package entries exist, how to configure the developer CLI, and how the package is distributed. For game structure, loop order, physics, and cleanup, continue with [GAME_INTEGRATION.md](../GAME_INTEGRATION.md).

## Requirements

| Item | Requirement |
| --- | --- |
| Module system | ESM only. Use `import` syntax and a bundler or modern browser. There is no CommonJS build. |
| Engine runtime | A browser with WebGPU or WebGL2 and a DOM canvas. Importing the package in Node.js works for tooling and type checks, but `createNexus()` needs a browser. |
| Three.js peer | `three >=0.187.0 <0.188.0`. Other versions are not tested. |
| Physics peer | Optional `@dimforge/rapier3d-compat >=0.12.0 <0.13.0` with WebAssembly support. Needed only when the app imports `nexus3d/physics`. |
| Tooling | Node.js 20.19 or newer. The repository is tested with Node 24.13.0, Vite 8.4.4, and TypeScript 7.0.2. |
| License | `UNLICENSED`; all rights reserved. Redistribution or public npm publication needs the owner's decision. |

## Install

The package is version `1.0.0` and is **not published to the npm registry**. Install it from the GitHub repository:

```bash
npm install "git+https://github.com/Interestiko/nexus3d.git" three@^0.187.0
# Only when the app imports nexus3d/physics:
npm install @dimforge/rapier3d-compat@^0.12.0
```

The existing tag `v1.0.0` is the original 1.0.0 release and predates Phases A–H (the CLI, MCP server, QA toolchain, scene and asset intelligence, and AI documentation). Do not pin that tag to get the current code. Until a new release tag is created, install the default branch or pin a commit on `main`:

```bash
npm install "git+https://github.com/Interestiko/nexus3d.git#<full-commit-hash>" three@^0.187.0
```

npm clones the repository and runs the package `prepare` script (`npm run build:lib`), which builds `dist/` with the pinned development tools. The installing machine needs Git and npm registry access. For SSH instead of HTTPS, use `git+ssh://git@github.com/Interestiko/nexus3d.git`. After a future registry publication, `npm install nexus3d three` works the same way.

Dependency notes:

- `@types/three` is the only regular dependency. It provides Three.js type declarations.
- `three` is a peer dependency and must be installed by the app.
- `@dimforge/rapier3d-compat` is an optional peer. A clean core-only app does not install it, but `@types/three` declares a Rapier package dependency, so npm can place Rapier code in `node_modules` even for core-only apps.
- The `nexus3d` entry never imports Rapier. Static imports of `nexus3d` only keep Rapier out of the browser bundle; a core-only bundle contains no Rapier code.

## Package entries and packed files

| Entry | Target | Purpose |
| --- | --- | --- |
| `nexus3d` (`.`) | `./dist/index.js` with `./dist/index.d.ts` | Engine, scenes, materials, assets, animations, worlds, performance, diagnostics, and errors. |
| `nexus3d/physics` (`./physics`) | `./dist/physics.js` with `./dist/physics/index.d.ts` | Optional Rapier physics adapter. |
| `nexus3d/api.json` (`./api.json`) | `./nexus3d-api.json` | Generated machine-readable API metadata. |
| `nexus3d/package.json` (`./package.json`) | `./package.json` | Package manifest. |
| `nexus3d` bin | `./dist/cli.js` | Developer CLI and MCP server. Adds no public exports. |

Each JavaScript export has `types`, `import`, and `default` conditions; `default` points to the same file as `import`.

The package `files` list packs `dist/` (ESM builds, declarations, source maps, the CLI, and internal harnesses), `docs/` (including `docs/ai/` and compiled examples), `qa/references` (visual baselines for both backends), `nexus3d-api.json`, `AGENTS.md`, `README.md`, `AI_USAGE.md`, `CHANGELOG.md`, and `demo/showcase-assets/LICENSES.md`. Repository tests, demo pages, and the showcase models are not packed.

The repository layout also has `package.json` metadata for the GitHub project: `repository`, `homepage`, and `bugs` point to `https://github.com/Interestiko/nexus3d`. The package ships `AGENTS.md` and `docs/ai/` so AI agents that read an installed package can follow the same rules and docs.

## Recommended project files

```text
game-project/
  package.json
  tsconfig.json
  index.html
  nexus3d.config.json        # optional CLI configuration (schema 1.0)
  src/
    main.ts                  # boot, loop, error UI
    game-shell.ts            # engine boundary and lifecycle
    rules.ts                 # pure game logic
    ui.ts                    # DOM HUD and menus
  public/
    assets/                  # glTF/GLB models and images used by URLs
    decoders/                # optional Draco/KTX2/Meshopt decoder files
  scenes/
    main.json                # optional scene documents
```

Keep one module responsible for `createNexus()` and the engine lifecycle. Game modules receive handles from it or call shell methods. Keep HUD and menus in the DOM above the canvas.

## TypeScript and bundler settings

The package ships strict TypeScript declarations and is verified by the install gate under both `NodeNext` and `Bundler` module resolution with `strict`, `skipLibCheck: false`, and `noUncheckedIndexedAccess: true`. A typical Vite app uses:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "skipLibCheck": false,
    "isolatedModules": true,
    "verbatimModuleSyntax": true
  },
  "include": ["src"]
}
```

The source imports `three` and `three/webgpu` for custom materials. Let the bundler resolve these peer dependencies; do not alias them to internal files.

## Configuration for the CLI

`nexus3d.config.json` is optional. Without it, the CLI uses no entry, source path `src`, no scenes, no assets, and no configured build command.

```json
{
  "schemaVersion": "1.0",
  "entry": "src/main.ts",
  "source": ["src"],
  "scenes": ["scenes/main.json"],
  "assets": ["public/assets"],
  "build": {
    "command": "npm run build"
  }
}
```

| Field | Type | Meaning |
| --- | --- | --- |
| `schemaVersion` | `"1.0"` | Required. Only schema version `1.0` is accepted. |
| `entry` | string | Optional entry source file. It must exist and use a supported extension. |
| `source` | string[] | Optional source files or directories. Default: `src`. Replaces the default when present. |
| `scenes` | string[] | Optional scene JSON files relative to the project root. |
| `assets` | string[] | Optional asset files or directories relative to the project root. |
| `build.command` | string | Optional shell command for `nexus3d build`. |

Unknown fields, duplicate paths, absolute paths, drive-qualified paths, and paths that escape the project root are errors. See [CLI.md](../CLI.md#project-configuration) for all validation rules.

## Boot sequence in the app

1. Put a canvas in the page with a visible CSS size. A full-screen canvas needs matching `html`, `body`, and canvas dimensions.
2. Call `createNexus({ canvas, backend: 'auto' })` and wait for the promise. It rejects with `INVALID_OPTION` for invalid options, or with `CANVAS_NOT_FOUND`, `INVALID_CANVAS`, or `INIT_FAILED` when setup fails.
3. Create a scene with `nx.scenes.create()`. The first scene is active.
4. Add a camera with `scene.cameras.add()`. The first camera is active.
5. Add lights, environment lighting, textures, materials, and objects. Use presets for common looks and `nx.materials.validate()` for generated material options.
6. Start the loop with `nx.start()`, or call `nx.renderFrame(dt)` manually. `dt` must be a finite number of `0` or more.
7. Handle errors with `isNexusError()` and pass `onError` to `createNexus()` for loop failures.
8. Dispose physics, assets, animations, worlds, custom materials, textures, and scenes in the documented order, then call `await nx.dispose()`.

The compiled app in [`guide-app/main.ts`](../examples/guide-app/main.ts) and the starter in [`game-shell.ts`](../examples/game-shell.ts) show the complete sequence. A full API tour with diagnostics, scene documents, and performance is in [`ai-workflow.ts`](../examples/ai-workflow.ts).

## Build and tooling integration

- Use Vite or another ESM bundler. Import only from package names: `nexus3d` and, when needed, `nexus3d/physics`.
- Load models and textures from URLs relative to the page or absolute URLs. For compressed glTF files, copy decoder files into the app's public folder and pass `decoderPath` in the `createNexus()` options.
- Install the bin or call it through `npx`:

```bash
npx nexus3d doctor --json
npx nexus3d validate --json
npx nexus3d inspect --json
npx nexus3d inspect api --search createNexus --json
npx nexus3d inspect scene scenes/main.json --json
npx nexus3d validate scene scenes/main.json --json
npx nexus3d generate scene scenes/main.json --template lit --name "Main Scene"
npx nexus3d build
```

- `--json` prints one envelope with `schemaVersion`, `tool`, `toolVersion`, `command`, `ok`, `exitCode`, `projectRoot`, `summary`, `diagnostics`, and `data`. Human output is not a stable machine format.
- Exit codes: `0` success (warnings allowed), `1` command or validation failure, `2` usage error.
- The project scanner is static: it masks comments, strings, template literals, and regex literals; checks imports, re-exports, side-effect imports, string-literal dynamic imports, and `require` calls for `nexus3d` specifiers; and compares names and subpaths with `nexus3d-api.json`. It does not typecheck, execute project code, follow project imports, or resolve aliases. Use the project's own `tsc` and build too.
- Peer checks read installed `node_modules` packages and compare versions with the ranges in the engine metadata. Runtime `nexus3d/physics` imports turn on optional peer checks; type-only imports do not.

## Distribution and GitHub

- Repository: `https://github.com/Interestiko/nexus3d`. The local `origin` remote points to `https://github.com/Interestiko/nexus3d.git`, branch `main`.
- The repository carries tag `v1.0.0`, which marks the original 1.0.0 release and predates Phases A–H. No tag covers the current code, so consumers install `main` or pin a commit on `main`. A new version and tag are created only for a release.
- A fresh checkout can connect to an empty GitHub repository with `npm run github:setup -- "<Name>" "<E-Mail>" "<GitHub-URL or owner/repo>"`. The helper sets the local Git identity, renames the branch to `main`, commits tracked files, creates the version tag, adds `origin`, installs the auto-push `post-commit` hook, and pushes `main` and the tag. Details are in [RELEASE.md](../RELEASE.md#github-distribution).
- The branch is committed after every finished, verified change and pushed by the hook. Do not commit build output, logs, tarballs, or secrets.
- The npm package can be verified locally with `npm run test:install`. The gate packs the package and runtime peers into local tarballs, installs them offline into clean core and physics projects, checks the packed manifest and required files, typechecks with `NodeNext` and `Bundler`, builds both apps, verifies the core bundle has no Rapier code, and renders both apps in Chrome on WebGPU and WebGL2.
- Publication to the npm registry is not done. Before public publication or redistribution, the owner must settle the license (currently `UNLICENSED`).

## Limits to plan around

Read [LIMITATIONS.md](../LIMITATIONS.md) before committing to a design. Package and integration limits include: no CommonJS build, browser-only rendering, `three` and Rapier version ranges, test coverage limited to Chrome on Windows with an NVIDIA GPU, pixel differences between WebGPU and WebGL2, Rapier types in the npm install footprint, and the unresolved license. Tooling needs a browser for `benchmark` and `qa`, and the MCP server is stdio-only and limited to scene JSON writes.

## Related documents

- [AI_GUIDE.md](AI_GUIDE.md) — architecture and runtime flow.
- [AI_RULES.md](AI_RULES.md) — mandatory rules.
- [AI_WORKFLOW.md](AI_WORKFLOW.md) — end-to-end build workflow.
- [GAME_INTEGRATION.md](../GAME_INTEGRATION.md) — game architecture, loop, physics, and cleanup.
- [CLI.md](../CLI.md) — commands, configuration, JSON envelope, diagnostics.
- [MCP_INTEGRATION.md](MCP_INTEGRATION.md) — AI client integration.
- [RELEASE.md](../RELEASE.md) — release record, GitHub distribution, and install gate evidence.
