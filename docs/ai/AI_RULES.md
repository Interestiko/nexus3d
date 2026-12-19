# Nexus3D AI Rules

These rules are mandatory for AI coding agents that write code with Nexus3D or change this repository. They match the tested implementation. When a rule blocks a feature, report the limit or design around it; do not invent an unsupported API.

## 1. Use only the real public API

- Import from `nexus3d` and, only in apps that use physics, `nexus3d/physics`. Do not import files from `src/`, `dist/`, or Three.js internals, except for the two documented advanced cases: a Three.js material passed to `nx.materials.createCustom()`, and `instance.object` for asset instance scene-graph access.
- Read [API.md](../API.md), [`nexus3d-api.json`](../../nexus3d-api.json), or call MCP `nexus3d_get_api` before you name an export, option, or default. Do not guess names.
- Do not invent options, geometry types, light types, material models, presets, parameters, or features. Geometry is `box`, `sphere`, or `plane`; cameras are perspective only; lights are `ambient`, `hemisphere`, `directional`, `point`, and `spot`.
- Use the documented names from version `1.0.0`:
  - `world.weather.configure({ type: 'storm', intensity: 1, transitionSeconds: 2, wind: 1 })`; there is no `weather.set()`.
  - `physics.addJoint(...)`; there is no `createJoint`.
  - `body.position`, `body.rotation`, `body.velocity`, `body.angularVelocity`, `collider.friction`, `collider.restitution`, `collider.density`, and `collider.sensor` are readonly properties. Setters remain methods such as `setFriction()`.
  - `nx.materials.disposeCustom(handle)` releases a custom material handle. Built-in material handles are engine-owned.
  - `occluder.setPosition(x, y, z)` and `occluder.setSize(x, y, z)` use three numbers.
  - `nx.performance.configure()`, `snapshot()`, `warmUp()`, `trimMemory()`, `resetStats()`, `monitor()`, `analyze()`, and `sampleGpuTiming()` are the performance methods. Pools live at `nx.performance.pools`.
- Do not create a second renderer, a parallel scene format, or a wrapper that hides validation. Use the engine managers and the existing CLI and MCP code paths.

## 2. Keep the engine boundary

- Nexus3D owns rendering, scenes, materials, textures, post-processing, assets, animations, worlds, optional physics, statistics, and performance tooling.
- The game owns rules, score, level flow, input devices, camera behavior, audio, menus, HUD, save data, and networking.
- Keep game state in plain TypeScript objects and write values into Nexus3D handles each frame.
- Preserve existing functionality and both backends: WebGPU must stay functional and WebGL2 fallback must stay functional. Do not drop features, change rendering quality, or rewrite working modules without a strong technical reason.

## 3. Write strict TypeScript and handle errors correctly

- Write full types. Do not use `any`, `@ts-ignore`, `@ts-expect-error`, or non-null assertions to hide errors. Handle `undefined` from indexed arrays.
- Catch failures with `isNexusError(error)` and read `error.code`, `error.path`, `error.hint`, and `error.cause`. Do not parse message text to detect an error type.
- Do not retry `INVALID_OPTION`, `DISPOSED`, `SCENE_DISPOSED`, ownership errors, or `NO_ACTIVE_CAMERA` without changing the cause. Fix the value or lifecycle instead.
- Asset and texture load failures can be retried after fixing the URL, file, network, CORS, or signal. Handle `ASSET_ABORTED` separately from load failures.
- Use `diagnoseError(error, context?)` or `nx.diagnostics.explain(error, context?)` for a machine-readable diagnostic with causes and solutions. See [DIAGNOSTICS.md](DIAGNOSTICS.md).

## 4. Manage lifecycles and resources

- Dispose what you create: temporary handles, custom materials, textures, asset instances, assets, animation players and clips, worlds, physics worlds, and scenes you no longer need. Call `await nx.dispose()` at shutdown.
- Many owners ignore a repeated `dispose()` call, but calls on a disposed handle throw `DISPOSED`, and calls on a disposed scene throw `SCENE_DISPOSED`. Do not keep handles after disposal.
- Stop the engine loop with `nx.stop()` before calling `nx.renderFrame(dt)` yourself. `renderFrame` validates `dt` as a finite number of `0` or more.
- Use only one animation path per asset instance: either `instance.playAnimation(...)` or an asset animation player, never both.
- Dispose physics before the engine and dispose asset instances before their assets. The full order is in [GAME_INTEGRATION.md](../GAME_INTEGRATION.md).

## 5. Respect backends, shaders, and limits

- Request a backend with `backend: 'auto'`, `'webgpu'`, or `'webgl2'`. Check `nx.backend`, `nx.fallbackReason`, and `nx.capabilities.snapshot()` for runtime facts; static catalogs are not runtime state.
- Do not assume WebGPU and WebGL2 produce identical pixels. Some effects use documented fallbacks on WebGL2 or when a WebGPU device feature is missing.
- Custom shaders must be TSL `NodeMaterial` instances from `three/webgpu`. Raw GLSL `ShaderMaterial` and `RawShaderMaterial` are unsupported and compile as `status: 'unsupported'`. See [SHADERS.md](../SHADERS.md).
- Core code must never import Rapier or `nexus3d/physics`. `three` is a peer, not a bundled runtime dependency. Add no unnecessary dependencies.
- Read [LIMITATIONS.md](../LIMITATIONS.md) before promising a capability. Notable limits: ESM only, WebGL1 unsupported, schema version `1` only, worlds are not serialized, custom materials are external in scene documents, scene objects support only box/sphere/plane, and visual references depend on the backend and hardware.

## 6. Validate every scene document and scene change

- Validate documents with `validateSceneDocument()`, `nx.scenes.validate()`, `nexus3d validate scene`, or MCP `nexus3d_validate_scene` before loading or writing them. Validation returns a report and never throws for invalid document content.
- `scene.apply(changes)` validates all changes before mutation, applies them atomically, and uses **runtime** ids. Invalid changes throw `INVALID_OPTION` and leave the scene unchanged. Removing an object used by a LOD group is rejected.
- Scene documents use **document-local** ids such as `object-1`. Runtime ids change after `nx.scenes.deserialize()`. Do not mix the two id spaces.
- Rendering settings in a document are engine-wide. Deserialize with `{ rendering: false }` when you do not want the document to change engine settings.
- Custom materials are external: pass handles with `deserialize(document, { materials: { 'material-1': handle } })`. World attachments are not serialized; recreate worlds in code.
- For MCP edits, preview first without `write`, check `report`, `issues`, and the returned `document`, then repeat with `write: true`. Writes are limited to `.json` scene files inside the project root. Protected package, lock, configuration, TypeScript, `node_modules`, and `.git` paths are rejected. Existing files are overwritten only when they are the source scene or a valid scene document. Links that resolve outside the project root are rejected. See [SCENE_FORMAT.md](SCENE_FORMAT.md) and [MCP.md](../MCP.md#safe-scene-modification).

## 7. Keep documentation, metadata, and examples in sync

- Never hand-edit [`nexus3d-api.json`](../../nexus3d-api.json). After a public API change, run `npm run api:metadata` and then `npm run api:metadata:check`.
- Update [API.md](../API.md) for every public export or signature change. Every public export needs JSDoc on the declaration and public members, an export index row, and a compiled example that uses it.
- Update [ERRORS.md](../ERRORS.md) for every new `NexusErrorCode` or diagnostic code, and [CLI.md](../CLI.md) for every new `CLI_*` diagnostic code.
- Add code examples as compiled files in `docs/examples/`. Marked documentation code blocks must match those files exactly. Do not paste untested code into docs.
- Update the relevant `docs/ai/` documents, README, AI_USAGE, and CHANGELOG for user-visible changes. Document every limitation explicitly; do not use placeholders or fictional APIs.

## 8. Package and repository workflow

- The package is ESM only with exports `.`, `./physics`, `./api.json`, and `./package.json`. Keep the peer boundaries and packaged file list accurate. `docs/`, `qa/references`, `nexus3d-api.json`, `AGENTS.md`, README, AI_USAGE, and CHANGELOG are packed.
- Do not bump the version or create a tag unless the owner asks for a release or pinned consumers need it.
- Before committing, run the checks for the change. Engine, renderer, package, packaging, or build changes need `npm run verify` (about 4.5 minutes). Tooling, documentation, and test changes need at least `npm run typecheck` and `npm test`; run `npm run api:metadata:check` when metadata or public exports could be affected.
- Commit only complete, verified work. Do not commit `node_modules/`, build output, logs, tarballs, or secrets. Keep the commit message to one short sentence that says why, and follow the agent footer rules.
- The local `post-commit` hook pushes `main` to `origin`. If the push fails, run `git push origin main`. Do not amend or force-push pushed commits. Follow the GitHub section in [AGENTS.md](../../AGENTS.md).

## 9. Delivery checklist

- [ ] Imports come only from `nexus3d` and, when needed, `nexus3d/physics`.
- [ ] Strict TypeScript passes with no suppressions.
- [ ] The canvas has a visible size and the active scene has an active camera.
- [ ] Error branches use `isNexusError`, `code`, `path`, and `hint`.
- [ ] Every created handle, world, player, instance, asset, and engine has a disposal path.
- [ ] Scene documents pass validation and scene changes use the correct id space.
- [ ] The app works on WebGPU and the WebGL2 fallback, or the report names the limit.
- [ ] Planned features are inside [LIMITATIONS.md](../LIMITATIONS.md).
- [ ] New examples are compiled files in `docs/examples/` and listed in [API_EXAMPLES.md](API_EXAMPLES.md) or [API.md](../API.md).
- [ ] The relevant checks passed after the last change.
