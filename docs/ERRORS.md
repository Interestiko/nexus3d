# Nexus3D Error Catalog

Every Nexus3D failure uses `NexusError` (or the type guard `isNexusError`) with one of the stable `NexusErrorCode` values below. Each entry gives the cause, the fix, the typical `path`, and a pointer to the compiled error example in [`docs/examples/errors.ts`](examples/errors.ts).

`NexusError` fields: `code`, `message`, `path?`, `hint?`, and `cause?`. `error.toJSON()` returns a plain object for logs. `isNexusError(value)` works across both `nexus3d` and `nexus3d/physics`.

## Quick recovery pattern

- Check `isNexusError(error)` before reading `error.code`.
- Show `error.code`, `error.message`, `error.path`, and `error.hint` in logs.
- Keep `error.cause` when reporting bugs; it holds the original browser or library error.
- Do not retry `INVALID_OPTION`, `DISPOSED`, `SCENE_DISPOSED`, or ownership errors without changing the code that caused them.
- Asset and texture load errors can be retried after the URL, file, network, or signal is fixed.

## Structured diagnostics

`diagnoseError(error, context?)` converts any thrown value into a machine-readable `NexusDiagnostic` with `id`, `code`, `category`, `severity`, `subsystem`, `summary`, `explanation`, `message`, `api`, `causes`, `solutions`, and optional `path`, `hint`, `backend`, `cause`, and `frame`. Nexus errors keep their `NexusErrorCode`; other thrown values map to `UNKNOWN_ERROR`. `nx.diagnostics.explain(error, context?)` adds the engine's backend and frame without recording the result.

The 19 `NexusErrorCode` values map to namespaced diagnostic ids:

| Code | Diagnostic id | Category | Subsystem | Severity |
| --- | --- | --- | --- | --- |
| `INVALID_OPTION` | `NEXUS3D-1001` | `validation` | `engine` | `error` |
| `CANVAS_NOT_FOUND` | `NEXUS3D-1002` | `configuration` | `engine` | `error` |
| `INVALID_CANVAS` | `NEXUS3D-1003` | `configuration` | `engine` | `error` |
| `INIT_FAILED` | `NEXUS3D-1004` | `backend` | `engine` | `error` |
| `RENDER_FAILED` | `NEXUS3D-1005` | `runtime` | `renderer` | `error` |
| `DISPOSED` | `NEXUS3D-1006` | `lifecycle` | `engine` | `error` |
| `SCENE_DISPOSED` | `NEXUS3D-1007` | `lifecycle` | `scene` | `error` |
| `UNKNOWN_SCENE` | `NEXUS3D-1008` | `ownership` | `scene` | `error` |
| `UNKNOWN_CAMERA` | `NEXUS3D-1009` | `ownership` | `scene` | `error` |
| `NO_ACTIVE_CAMERA` | `NEXUS3D-1010` | `configuration` | `scene` | `error` |
| `RESOURCE_DISPOSE_FAILED` | `NEXUS3D-1011` | `resource` | `engine` | `error` |
| `TEXTURE_LOAD_FAILED` | `NEXUS3D-1012` | `resource` | `textures` | `error` |
| `UNKNOWN_TEXTURE` | `NEXUS3D-1013` | `ownership` | `textures` | `error` |
| `UNKNOWN_MATERIAL` | `NEXUS3D-1014` | `ownership` | `materials` | `error` |
| `MATERIAL_COMPILE_FAILED` | `NEXUS3D-1015` | `shader` | `materials` | `error` |
| `ASSET_LOAD_FAILED` | `NEXUS3D-1016` | `asset` | `assets` | `error` |
| `ASSET_INVALID_FORMAT` | `NEXUS3D-1017` | `asset` | `assets` | `error` |
| `ASSET_UNSUPPORTED` | `NEXUS3D-1018` | `asset` | `assets` | `error` |
| `ASSET_ABORTED` | `NEXUS3D-1019` | `asset` | `assets` | `error` |

Additional diagnostic codes that are not `NexusErrorCode` values:

| Code | Diagnostic id | Category | Subsystem | Severity |
| --- | --- | --- | --- | --- |
| `BACKEND_FALLBACK` | `NEXUS3D-W001` | `backend` | `renderer` | `warning` |
| `MATERIAL_UNSUPPORTED` | `NEXUS3D-W002` | `shader` | `materials` | `warning` |
| `UNKNOWN_ERROR` | `NEXUS3D-9000` | `runtime` | `engine` | `error` |

`nx.diagnostics` keeps the most recent 100 diagnostics, oldest first. It records each `NexusError` reported through the engine error path (runtime `error` event and `onError`, plus disposal failures), errors thrown by `nx.renderFrame()`, failed `nx.materials.compile()` calls, a `BACKEND_FALLBACK` warning when `createNexus({ backend: 'auto' })` starts on WebGL2, and one `MATERIAL_UNSUPPORTED` warning for each fresh `nx.materials.compile()` result with `status: 'unsupported'`. Errors thrown synchronously by other manager methods are not added automatically; pass them to `diagnoseError()` or `nx.diagnostics.explain()` for a structured report. `nx.diagnostics.snapshot()` returns `{ backend, capacity, entries, counts }` with `counts: { error, warning, info, total }`. `nx.diagnostics.clear()` empties the history. `history()`, `snapshot()`, `explain()`, and `clear()` remain readable after disposal. `diagnoseError()` never throws.

Example: [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts).

## `CANVAS_NOT_FOUND`

- **Cause:** The CSS selector passed as `options.canvas` matches no element in the document.
- **Path:** `options.canvas`
- **Fix:** Add a `<canvas>` element to the page or pass a selector that matches an existing element. Pass the element itself if no selector is needed.
- **Example:** [minimal.ts](examples/minimal.ts) and [errors.ts](examples/errors.ts).

## `INVALID_CANVAS`

- **Cause:** `options.canvas` is not an `HTMLCanvasElement`, the code runs where `document` does not exist, or the canvas has no visible CSS or attribute size.
- **Path:** `options.canvas`
- **Fix:** Run `createNexus()` in a browser, pass a `<canvas>` element or its selector, and give the canvas a CSS width and height (or `width` and `height` attributes). Check the `hint` for the exact rule.
- **Example:** [minimal.ts](examples/minimal.ts) and [errors.ts](examples/errors.ts).

## `INVALID_OPTION`

- **Cause:** An option, argument, or setter value has the wrong type, an out-of-range number, an unknown enum value, an invalid color or vector, invalid option combinations, a pool item released twice, a built-in material handle was passed to `disposeCustom()`, a scene document or `scene.apply()` change failed validation, a custom material handle is missing for deserialization, or a LOD-protected object is removed through a change.
- **Path:** The failing field or call, such as `options.pixelRatio`, `options.performance.budget.frameMs`, `scene.lods.levels[0].object`, `world.batching.options.lod[0].distance`, `pool.release`, `material.metalness`, `scene.environment.rotation`, `toneMapping.exposure`, `physics.body.type`, `world.weather.type`, `animations.player.play`, `objects[2].materialId`, `changes.objects.remove[0]`, or `deserialize.rendering`.
- **Fix:** Read `error.message` (it includes the path and, for numeric ranges, the received value) and `error.hint` (it names the accepted values or range). Pass a valid value. The failed call leaves existing state unchanged.
- **Example:** [errors.ts](examples/errors.ts), [scene.ts](examples/scene.ts), [physics.ts](examples/physics.ts), and [scene-intelligence.ts](examples/scene-intelligence.ts).

## `DISPOSED`

- **Cause:** Code used the engine or a handle after disposal. Examples: rendering after `nx.dispose()`, calling a material, texture, object, camera, light, particle, LOD group, pool, world, asset, instance, clip, player, body, collider, joint, or physics world after it was disposed, using a disposed texture or material in a new object, serializing a scene that references a disposed texture or material, or deserializing a document with a disposed external custom material handle.
- **Path:** Present when a specific handle or argument is involved.
- **Fix:** Do not keep handles after calling `dispose()`. Create a new engine or handle, or reuse a live one. Check the `hint` for the method that creates a replacement.
- **Example:** [errors.ts](examples/errors.ts), [minimal.ts](examples/minimal.ts), and [scene-intelligence.ts](examples/scene-intelligence.ts).

## `SCENE_DISPOSED`

- **Cause:** Code used a scene or a system attached to it after the scene was disposed. Examples: adding objects, cameras, or LOD groups, creating a world for that scene, instantiating an asset into it, warming up a disposed scene, updating a world whose scene was disposed, or calling `scene.serialize()` or `scene.apply()` on a disposed scene.
- **Path:** Usually absent; the message names the disposed scene or world.
- **Fix:** Create a new scene with `nx.scenes.create()`, attach cameras, lights, objects, and worlds to the new scene, and render that scene.
- **Example:** [errors.ts](examples/errors.ts), [scene.ts](examples/scene.ts), and [scene-intelligence.ts](examples/scene-intelligence.ts).

## `UNKNOWN_SCENE`

- **Cause:** A scene from a different Nexus3D engine was passed to `scenes.setActive()`, `worlds.create()`, or `asset.instantiate()`.
- **Path:** `asset.instantiate.scene` for asset instance creation; otherwise absent.
- **Fix:** Create the scene with `nx.scenes.create()` on the same engine that owns the world or asset, or pass the matching engine's scene.
- **Example:** [errors.ts](examples/errors.ts), [world.ts](examples/world.ts), [assets.ts](examples/assets.ts).

## `UNKNOWN_CAMERA`

- **Cause:** `scene.cameras.setActive(camera)` received a camera that was not added to that scene.
- **Path:** Absent.
- **Fix:** Pass a camera returned by that scene's `cameras.add()`. Create a new camera in the scene if the old one was disposed or belongs to another scene.
- **Example:** [errors.ts](examples/errors.ts) and [scene.ts](examples/scene.ts).

## `NO_ACTIVE_CAMERA`

- **Cause:** `nx.renderFrame()`, `nx.pipeline.measureCost()`, or `nx.performance.warmUp()` ran while the active scene had no active camera.
- **Path:** Absent.
- **Fix:** Add a camera with `scene.cameras.add()` (the first camera becomes active) or select one with `scene.cameras.setActive(camera)`. For `measureCost()`, render at least one frame with an active camera first. For `warmUp()`, pass a scene with a camera or add a camera to the active scene.
- **Example:** [errors.ts](examples/errors.ts), [minimal.ts](examples/minimal.ts), [pipeline.ts](examples/pipeline.ts).

## `RESOURCE_DISPOSE_FAILED`

- **Cause:** A resource's `dispose()` method threw while disposing a world, scene, animation, asset, material, texture, pipeline, renderer, or tracked object. Engine disposal reports these errors through the `error` event and `onError` callback instead of rejecting the whole cleanup.
- **Path:** Absent.
- **Fix:** Read `error.cause`, fix the failing `dispose()` implementation or custom resource, and check the `error` event log. Cleanup continues for other resources.
- **Example:** [errors.ts](examples/errors.ts) and [minimal.ts](examples/minimal.ts).

## `TEXTURE_LOAD_FAILED`

- **Cause:** `nx.textures.load(url)` could not download or decode the image. If the engine is disposed while a load is pending, the load rejects with `DISPOSED` instead and does not record a failed texture entry.
- **Path:** `texture.url`
- **Fix:** Check that the URL is reachable, has CORS headers when cross-origin, and points to a supported image format. Retry with a corrected URL or catch the rejection and show fallback content.
- **Example:** [errors.ts](examples/errors.ts) and [materials.ts](examples/materials.ts).

## `UNKNOWN_TEXTURE`

- **Cause:** A texture handle from another engine was passed to a material map slot or to `scene.setEnvironment({ texture })`, or into a material/object built by a different engine.
- **Path:** The field that received the texture, such as `material.map` or `scene.environment.texture`.
- **Fix:** Create or load the texture with the same `nx.textures` that owns the material or scene. Texture handles are not transferable between engines.
- **Example:** [errors.ts](examples/errors.ts) and [materials.ts](examples/materials.ts).

## `UNKNOWN_MATERIAL`

- **Cause:** A material handle from another engine was passed to an object, `compile()`, or `disposeCustom()`.
- **Path:** `material` or `object.material` depending on the call.
- **Fix:** Use a material handle created by the same `nx.materials`. Use `nx.materials.disposeCustom()` only with custom handles from `nx.materials.createCustom()`.
- **Example:** [errors.ts](examples/errors.ts) and [materials.ts](examples/materials.ts).

## `MATERIAL_COMPILE_FAILED`

- **Cause:** `nx.materials.compile()` called `renderer.compileAsync()` and the material failed on the current backend.
- **Path:** `material`
- **Fix:** Read `error.cause` and the browser console for shader errors. Check material settings, texture handles, and backend limits. Use a TSL NodeMaterial for custom shaders; GLSL `ShaderMaterial` is reported as `status: 'unsupported'` with a `limit` instead of this error. Failed compiles are not cached.
- **Example:** [errors.ts](examples/errors.ts) and [materials.ts](examples/materials.ts).

## `ASSET_LOAD_FAILED`

- **Cause:** A glTF or GLB download failed (HTTP error, network failure), a referenced external buffer or image could not be fetched, or downloaded data failed its size check.
- **Path:** `asset.url` (or the external resource path when available).
- **Fix:** Check the URL, HTTP status, network, CORS headers, and relative paths of external `.bin` and image files. Failed downloads are not cached, so a corrected file can be retried at the same URL.
- **Example:** [errors.ts](examples/errors.ts) and [assets.ts](examples/assets.ts).

## `ASSET_INVALID_FORMAT`

- **Cause:** The asset is not valid glTF 2.0 or GLB data: malformed JSON, a missing required field, a missing scene, invalid buffer/view/accessor/node/mesh/material indices, a missing GLB BIN chunk, or an unreadable image or geometry buffer.
- **Path:** `asset.url`
- **Fix:** Validate and re-export the asset as glTF 2.0 or GLB. Check JSON indices and include all buffers, images, and the GLB BIN chunk. The message names the failing JSON path.
- **Example:** [errors.ts](examples/errors.ts) and [assets.ts](examples/assets.ts).

## `ASSET_UNSUPPORTED`

- **Cause:** The asset requires a glTF version other than 2.0, a required extension that is not supported, a compressed feature whose decoder is not configured, or another unsupported feature.
- **Path:** `asset.url`
- **Fix:** Export glTF 2.0, remove unsupported `extensionsRequired`, enable local Draco, KTX2, and Meshopt decoders through `decoderPath`, or convert the unsupported feature.
- **Example:** [errors.ts](examples/errors.ts) and [assets.ts](examples/assets.ts).

## `ASSET_ABORTED`

- **Cause:** The `AbortSignal` passed in `AssetLoadOptions.signal` was aborted. If the engine is disposed while a load is pending, the load rejects with `DISPOSED` instead and does not record a missing asset.
- **Path:** `asset.url`
- **Fix:** Do not abort loads that are still needed. Handle the rejection when cancellation is expected. To retry, call `nx.assets.load()` again with a fresh `AbortController.signal` and a live engine. If other callers share the download, they continue; only the aborted caller rejects.
- **Example:** [errors.ts](examples/errors.ts) and [assets.ts](examples/assets.ts).

## `INIT_FAILED`

- **Cause:** `createNexus()` could not start the renderer or no supported graphics backend was found; or `createPhysics()` could not initialize Rapier or WebAssembly.
- **Path:** Absent.
- **Fix:** Check that the browser supports WebGPU or WebGL2 (or force `backend: 'webgl2'`), that the canvas has a visible size, and that WebAssembly is available for physics. Read `error.cause` for the original failure.
- **Example:** [errors.ts](examples/errors.ts), [minimal.ts](examples/minimal.ts), [physics.ts](examples/physics.ts).

## `RENDER_FAILED`

- **Cause:** An exception occurred inside the engine animation loop or renderer error handler. The engine stops the loop and reports the error through the `error` event and `onError` callback.
- **Path:** Absent.
- **Fix:** Read `error.cause` and the console, fix the scene, camera, resource, or custom callback that threw, then restart with `nx.start()` or `nx.renderFrame()`. See the `error` event payload.
- **Example:** [errors.ts](examples/errors.ts) and [minimal.ts](examples/minimal.ts).

## Known error fields at a glance

| Code | Typical `path` | Retry without changes? |
| --- | --- | --- |
| `CANVAS_NOT_FOUND` | `options.canvas` | No |
| `INVALID_CANVAS` | `options.canvas` | No |
| `INVALID_OPTION` | Failing field or call | No |
| `DISPOSED` | Optional | No |
| `SCENE_DISPOSED` | None | No |
| `UNKNOWN_SCENE` | `asset.instantiate.scene` sometimes | No |
| `UNKNOWN_CAMERA` | None | No |
| `NO_ACTIVE_CAMERA` | None | No |
| `RESOURCE_DISPOSE_FAILED` | None | No |
| `TEXTURE_LOAD_FAILED` | `texture.url` | Yes, after fixing URL/network/CORS |
| `UNKNOWN_TEXTURE` | Field path | No |
| `UNKNOWN_MATERIAL` | `material` or `object.material` | No |
| `MATERIAL_COMPILE_FAILED` | `material` | Yes, after fixing material/cause |
| `ASSET_LOAD_FAILED` | `asset.url` | Yes, after fixing URL/network |
| `ASSET_INVALID_FORMAT` | `asset.url` | Yes, after fixing the file |
| `ASSET_UNSUPPORTED` | `asset.url` | Yes, after converting the asset |
| `ASSET_ABORTED` | `asset.url` | Yes, with a new signal |
| `INIT_FAILED` | None | Sometimes, after checking browser/WebAssembly support |
| `RENDER_FAILED` | None | Yes, after fixing the runtime cause |
