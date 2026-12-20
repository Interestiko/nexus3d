# Nexus3D Shaders

This page documents the Nexus3D shader model: built-in materials, custom materials, shader compilation and caching, warm-up, and backend behavior. It matches the engine behavior exposed through `nx.materials`, `nx.performance.warmUp()`, `nx.capabilities.snapshot()`, and `nexus3d qa --suite shader`. The same rules are returned by the MCP tool `nexus3d_get_capabilities` (`shaderRules`).

## Shader model

Nexus3D renders through the Three.js `WebGPURenderer`, which uses node materials that compile to both WebGPU (WGSL) and WebGL2 (GLSL) through Three.js Shading Language (TSL). One engine instance uses one active backend: WebGPU when available and selected, otherwise WebGL2. Custom shader code is written as TSL `NodeMaterial` instances, not as raw GLSL.

Built-in materials are shaders owned by the material library. They are created from validated options with `nx.materials.create()` and compile through the same node pipeline. Built-in shader compiles are cached per backend and material.

## Built-in materials

Three material models:

| Model | Use |
| --- | --- |
| `standard` | Metalness/roughness PBR material (`MeshStandardMaterial`-style shading). |
| `physical` | Adds clearcoat, transmission, sheen, iridescence, anisotropy, dispersion, specular, and attenuation fields. Incompatible fields throw `INVALID_OPTION` with the field path. |
| `subsurface` | Adds cheap translucency settings (`subsurface.color`, `distortion`, `ambient`, `attenuation`, `power`, `scale`). |

Fourteen presets: `standard`, `matte`, `metal`, `plastic`, `glass`, `emissive`, `subsurface`, `rusty-metal`, `wet-concrete`, `weathered-wood`, `polished-glass`, `rough-stone`, `painted-plastic`, and `brushed-steel`. A preset supplies base values before explicit fields are applied. `nx.materials.presets()` returns the catalog with descriptions and tags, and `nexus3d_get_capabilities` or the `nexus3d://catalog/materials` resource returns the same catalog.

Texture slots for built-in materials: `map`, `normalMap`, `roughnessMap`, `metalnessMap`, `emissiveMap`, `displacementMap`, `aoMap`, `alphaMap`, `transmissionMap`, `thicknessMap`, `clearcoatMap`, `clearcoatRoughnessMap`, `clearcoatNormalMap`, `sheenColorMap`, `sheenRoughnessMap`, `specularIntensityMap`, `specularColorMap`, `iridescenceMap`, `iridescenceThicknessMap`, `anisotropyMap`, and `bumpMap`. All maps accept `NexusTexture` handles from the same engine.

`nx.materials.validate(options?)` checks built-in material options and texture ownership without compiling shaders. It does not test backend shader support; use `nx.materials.compile()` for that.

## Custom materials

`nx.materials.createCustom(threeMaterial, options?)` registers a Three.js material instance and returns a `NexusMaterial` handle. Repeated registration of the same instance returns the same handle. `CustomMaterialOptions` accepts `name?`. Release a custom handle with `nx.materials.disposeCustom(handle)`; built-in handles are rejected (`INVALID_OPTION`), and handles from another engine are rejected (`UNKNOWN_MATERIAL`).

Supported custom materials:

- **TSL `NodeMaterial` instances** from `three/webgpu`, such as `MeshStandardNodeMaterial`, `MeshBasicNodeMaterial`, `MeshPhysicalNodeMaterial`, and other node material classes. TSL node materials compile and render on both WebGPU and WebGL2.
- **These Three.js material classes:** `MeshBasicMaterial`, `MeshLambertMaterial`, `MeshPhongMaterial`, `MeshStandardMaterial`, `MeshPhysicalMaterial`, `MeshToonMaterial`, `MeshNormalMaterial`, and `MeshMatcapMaterial`.

Unsupported custom materials:

- **Raw GLSL `ShaderMaterial` and `RawShaderMaterial`** are not supported by the node-based renderer. Compiling one does not throw: `nx.materials.compile()` returns a result with `status: "unsupported"` and a precise `limit` naming the unsupported material class, the active backend, and the TSL `NodeMaterial` alternative. The compile records the engine warning `MATERIAL_UNSUPPORTED` (`NEXUS3D-W002`).
- Other Three.js material classes not in the supported list above are reported the same way.

Example custom TSL material:

```ts
import { MeshStandardNodeMaterial } from 'three/webgpu';

const nodeMaterial = new MeshStandardNodeMaterial();
nodeMaterial.color.set('#4f8cff');
nodeMaterial.roughness = 0.35;
nodeMaterial.metalness = 0.2;
const customHandle = nx.materials.createCustom(nodeMaterial, { name: 'Custom Cube' });
scene.objects.add({
  name: 'Custom Cube',
  geometry: { type: 'box', width: 1, height: 1, depth: 1 },
  material: customHandle,
  position: [0, 0.5, 0],
});
```

Set `nodeMaterial.needsUpdate = true` after changing node graph structure to invalidate the cached compile result for that material. `createCustom()` accepts the material instance, not a shader source string.

## Compilation and the compile cache

`nx.materials.compile(target?)` compiles one handle, an array of handles, or every live material in the library on the current backend. It returns a `MaterialCompileReport`:

- `backend`: the active backend (`webgpu` or `webgl2`).
- `results`: `MaterialCompileResult` entries with `materialId`, `name`, `type` (`standard`, `physical`, `subsurface`, or `custom`), `backend`, `status` (`compiled` or `unsupported`), `cached` (`true` when the result came from the cache), and `limit?` for unsupported materials.
- `compiled` and `unsupported`: result counts.

Cache behavior:

- Compile results are cached per backend and material id. A repeated compile without changes reports `status: "compiled"` with `cached: true` and does not recompile. Unsupported results are cached too.
- Setting `needsUpdate = true` on a custom material invalidates its cache entry; the next compile runs again.
- A failed compile rejects with `MATERIAL_COMPILE_FAILED` (`NEXUS3D-1015`, path `material`) and is not cached. Read `error.cause`, the hint, and the browser console for shader errors; check material settings, texture handles, and backend limits.
- `nx.materials.snapshot()` returns `MaterialLibrarySnapshot`: `materials`, `builtIn`, `custom`, `cacheHits`, and `shaderCache` (`ShaderCacheSnapshot`: `backend`, `entries`, `compiled`, `unsupported`, `hits`). `nx.materials.list()` returns the live handles.
- The compile cache belongs to the engine instance and its active backend. Disposing the engine drops it; a new engine starts with an empty cache.

## Warm-up

Shader compilation on first use causes a visible frame hitch. Compile and draw before the first visible frame with `nx.performance.warmUp(options?)`:

- `WarmUpOptions`: `frames?` (integer `0` to `10`, default `2`), `materials?` (default `true`), `pipeline?` (default `true`), and `scene?` (default the active scene).
- `warmUp` compiles live materials through `nx.materials.compile()`, then renders warm-up frames through the pipeline without emitting `frame` events. It returns a `WarmUpReport` with `backend`, `frames`, `durationMs`, `materials` (`MaterialCompileReport` or `null`), `programsBefore`, `programsAfter`, `programsAdded`, `geometries`, `textures`, `renderTargets`, and `totalBytes`.
- Warm-up rejects with `NO_ACTIVE_CAMERA` when the scene has no camera, `SCENE_DISPOSED` for a disposed scene, and `DISPOSED` after engine disposal.
- Call `await nx.performance.warmUp()` after creating the scene, materials, lights, and pipeline effects, and before revealing the canvas. Materials, geometry, or effects created later compile on first use; call `compile()` or `warmUp()` again after adding a new batch of materials.

## Pipeline effects and backends

Post-processing effects are implemented as a node-based pipeline. Each effect has a primary path and a documented fallback when a device or backend limit blocks the primary path:

- WebGPU and WebGL2 both run the node pipeline. WebGL2 uses effect fallbacks where a WebGPU-only feature is unavailable, and WebGPU screen-space GI needs the `rg11b10ufloat-renderable` device feature; without it GI uses its environment-only fallback.
- `nx.pipeline.snapshot()` reports `quality`, `effects` (enabled effects in render order), per-effect state, and `fallbackActive` where a fallback exists. `nx.capabilities.snapshot()` reports effect status and active fallbacks, plus the `restrictions` list.
- Compile results are per backend. Changing from WebGPU to WebGL2 requires creating a new engine with `backend: "webgl2"`; the new engine has its own empty compile cache.
- Shader and effect compile time grows with every unique material and enabled effect. Keep distinct custom materials and active effects small, reuse materials where possible, and prefer the built-in material presets when they fit.

## Scene documents and materials

Scene documents store built-in material definitions in `resources.materials` as option records and objects reference them by `materialId`. They do not embed GLSL or TSL shader source.

- Built-in materials serialize by options and texture references and deserialize through the material library.
- Custom Three.js and TSL materials serialize only `kind`, `type`, and `name`. Validation reports `custom-material-external` for a custom material entry and `missing-external-material` for an object that references an external material unless you pass live handles with `options.materials` on deserialization. Create custom materials in code with `nx.materials.createCustom()` and bind them after loading.
- Validation checks document structure, references, and option ranges; it does not compile shaders or test whether a material is supported by the active backend. Use `nx.materials.compile()` or `nexus3d qa --suite shader` to verify compilation.
- The MCP tool `nexus3d_apply_scene_changes` can replace an object's material with an existing `resources.materials` id (`objects.replaceMaterial`); it does not create custom shader materials.

## Verification

- `nexus3d qa --suite shader` runs four shader tests in a browser: built-in material preset compilation, custom TSL `NodeMaterial` compilation and rendering, unsupported GLSL `ShaderMaterial` reporting with `MATERIAL_UNSUPPORTED`, and shader compile cache hits. `nexus3d qa --suite backend` includes the unsupported-feature and capability checks.
- `nexus3d_get_capabilities` returns `shaderRules` and the custom material type list; `nexus3d_get_diagnostics` with `code: "MATERIAL_UNSUPPORTED"` or `code: "NEXUS3D-1015"` returns the engine error catalog entries.
- For the full material API, see [docs/API.md](API.md); for errors, [docs/ERRORS.md](ERRORS.md); for QA suites, [docs/QA.md](QA.md); for MCP tools, [docs/MCP.md](MCP.md); for documented limits, [docs/LIMITATIONS.md](LIMITATIONS.md).
