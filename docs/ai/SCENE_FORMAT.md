# Nexus3D Scene Format

This document describes the Nexus3D scene document format, schema version `1`. The format is produced by `scene.serialize()`, accepted by `validateSceneDocument()` and `nx.scenes.deserialize()`, and used by the CLI scene commands and the MCP scene tools. The TypeScript declarations are in `src/scene/document.ts`; the machine-readable summary is available from MCP as the resource `nexus3d://docs/scene-schema`.

## Top-level document

A `SceneDocument` is a deterministic, JSON-serializable object with these keys (all are required by the validator):

| Key | Type | Meaning |
| --- | --- | --- |
| `schemaVersion` | `1` | Document schema version. Only `1` is supported; there are no migrations. |
| `name` | string | Scene display name. |
| `background` | color string, 24-bit integer, or `null` | Scene background. `null` clears it. |
| `environment` | environment object or `null` | Environment lighting, or `null` when environment lighting is off. |
| `rendering` | object | Captured tone mapping state and complete pipeline options. Engine-wide when applied. |
| `resources` | object | Referenced textures, materials, and assets: `{ textures, materials, assets }`. |
| `cameras` | array | Perspective camera entries. |
| `activeCameraId` | string or `null` | Document id of the active camera, or `null` when there are no cameras. |
| `lights` | array | Light entries. |
| `objects` | array | Geometry object entries. |
| `particles` | array | Particle system entries. |
| `lods` | array | LOD group entries. |
| `instances` | array | Asset instance entries. |

All ids are **document-local** ids such as `object-1`, `material-1`, and `texture-1`. They are deterministic and differ from runtime handle ids, which change after deserialization. Ids must be unique across the whole document: `resources.textures`, `resources.materials`, `resources.assets`, `cameras`, `lights`, `objects`, `particles`, `lods`, and `instances` share one id space.

World attachments (terrain, weather, batching, culling, and other world state) are **not serialized**. Serialization omits them, and validation reports a `world-not-serialized` warning.

## Environment

`SceneEnvironmentDocument` fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `preset` | `studio`, `neutral`, `sunset`, `night`, or `null` | Preset environment. `null` when a texture is used. |
| `textureId` | string or `null` | Document texture id of an equirectangular environment texture, or `null` when a preset is used. |
| `intensity` | number | Environment light intensity (`0` to `20`). |
| `rotation` | number | Rotation around Y in degrees (`-360` to `360`). |

`preset` and `textureId` are mutually exclusive: an environment uses one source. `environment: null` turns environment lighting off.

## Rendering

`SceneRenderingDocument` has:

- `toneMapping`: resolved tone mapping state (`mode` and `exposure`; modes are `aces`, `agx`, `neutral`, and `none`).
- `pipeline`: complete pipeline options, including `quality` and every effect setting.

Tone mapping and pipeline settings belong to the **engine**, not one scene. Deserializing with the default `rendering: true` changes engine settings for every scene. Pass `rendering: false` in `SceneDeserializeOptions` to keep current engine settings.

## Resources

`resources` has three arrays: `textures`, `materials`, and `assets`.

### Textures

`SceneTextureDocument` fields: `id`, `name`, `source` (`procedural` or `loaded`), `width`, `height`, `procedural` (complete procedural options or `null`), `url` (source URL for loaded textures or `null`), `repeat` (`[u, v]`), `offset` (`[u, v]`), and `wrap` (`repeat` or `clamp`).

- Procedural textures store their options and are regenerated on deserialization. Dimensions must be positive integers up to `1024` pixels per side.
- Loaded image textures store a URL and are loaded again on deserialization. Dimensions must be positive integers up to `65536`. The URL must stay reachable and unchanged; binaries are not embedded.

### Materials

`SceneMaterialDocument` fields: `id`, `name`, `kind` (`builtin` or `custom`), `type`, `preset` (built-in preset name or `null`), `options` (complete built-in fields without texture handles, or `null` for custom materials), and `textures` (a map from slot name to document texture id).

- Built-in materials store complete option records in `resources.materials` and are recreated through the material library.
- Custom materials store only `kind`, `type`, and `name`. Their shader internals, uniforms, and GPU state are not stored. Validation reports `custom-material-external` for each custom material when no handle map is supplied, and `missing-external-material` for an object that references one unless `SceneValidateOptions.materials` or `SceneDeserializeOptions.materials` supplies a live handle keyed by document material id. A disposed handle reports `disposed-resource`.
- The 22 built-in material texture slots are `map`, `normalMap`, `roughnessMap`, `metalnessMap`, `emissiveMap`, `displacementMap`, `aoMap`, `alphaMap`, `transmissionMap`, `thicknessMap`, `clearcoatMap`, `clearcoatRoughnessMap`, `clearcoatNormalMap`, `sheenColorMap`, `sheenRoughnessMap`, `specularIntensityMap`, `specularColorMap`, `iridescenceMap`, `iridescenceThicknessMap`, `anisotropyMap`, `bumpMap`, and `heightMap`. Unknown slot names are rejected. Built-in material options also store `parallaxScale` (`0` to `0.25`, default `0.02`) and `envMapIntensity` (`0` to `20`, default `1`).

### Assets

`SceneAssetDocument` fields: `id`, `name`, `url`, and `format` (`glb` or `gltf`). Asset instances reference an asset by `assetId`. On deserialization, the asset URL is reloaded through `nx.assets`.

## Cameras

`SceneCameraDocument` fields: `id`, `name`, `fov` (vertical field of view in degrees), `near`, `far`, `position` (`[x, y, z]`), and `lookAt` (`[x, y, z]`). Cameras are perspective only. `activeCameraId` must reference a camera in `cameras` or be `null`. `far` must be greater than `near` for a camera.

## Lights

Every light entry has the base fields `id`, `name`, `type`, and `intensity`. Additional fields depend on `type`; fields that do not apply to a light's type are rejected:

| Type | Additional fields |
| --- | --- |
| `ambient` | `color` |
| `hemisphere` | `skyColor`, `groundColor` |
| `directional` | `color`, `position`, `target`, `castShadow`, `shadowMapSize`, `shadowCameraSize`, `shadowNear`, `shadowFar`, `shadowBias`, `shadowNormalBias`, `shadowRadius` |
| `point` | `color`, `position`, `distance`, `decay`, `castShadow`, `shadowMapSize`, `shadowBias`, `shadowNormalBias`, `shadowRadius` |
| `spot` | `color`, `position`, `target`, `angle`, `penumbra`, `distance`, `decay`, `castShadow`, `shadowMapSize`, `shadowNear`, `shadowFar`, `shadowBias`, `shadowNormalBias`, `shadowRadius` |

`angle` is the spot cone half-angle in degrees; `decay` is the falloff exponent. `shadowCameraSize` applies to directional lights. `shadowRadius` (`0` to `16`, default `1`) is the shadow edge blur radius. The default light intensity is `1`.

## Objects

`SceneObjectDocument` fields: `id`, `name`, `geometry`, `materialId`, `position`, `rotation` (degrees), `scale`, `castShadow`, `receiveShadow`, and `visible`.

- `geometry` is an object with `type` set to `box`, `sphere`, or `plane` plus the fields for that shape (for example `width`, `height`, `depth` for a box; `radius` for a sphere; `width` and `height` for a plane).
- `materialId` must reference an entry in `resources.materials`.
- Defaults: `position: [0, 0, 0]`, `rotation: [0, 0, 0]`, `scale: [1, 1, 1]`, `castShadow: true`, `receiveShadow: true`, `visible: true`.

## Particles, LOD groups, and instances

- **Particles.** `SceneParticleDocument` fields: `id`, `name`, `count`, `position`, `color`, `size`, `speed`, `spread`, `height`, `opacity`, `blending`, `fallback`, and `enabled`. `fallback` records whether the Points fallback was in use; it is informational.
- **LOD groups.** `SceneLodDocument` fields: `id`, `name`, `levels`, `distanceScale`, `hysteresis`, and `enabled`. Each level is `{ distance, objectId }` with `objectId` referencing an object in `objects`. Levels are ordered from nearest to farthest, distances must increase, and an object may appear in only one level of one LOD group. Removing an object that a LOD group uses is rejected until the reference is gone.
- **Asset instances.** `SceneInstanceDocument` fields: `id`, `name`, `assetId`, `position`, `rotation`, `scale`, `visible`, `castShadow`, `receiveShadow`, and `animation` (active clip name or `null`). Only the asset reference and instance-level values are stored. Animation time, mixer state, scene-graph edits through `instance.object`, and shared template internals are not restored.

## Validation

`validateSceneDocument(document, options?)` and `nx.scenes.validate(document, options?)` accept a `SceneDocument` or JSON text and return a `SceneValidationReport`: `{ valid, errors, warnings, issues }`. `valid` is true when `errors` is empty. Each issue has `severity`, `code`, `path`, `message`, and optional `hint`. Validation never throws for invalid document content.

Validation checks the schema version, required keys, field types and ranges, duplicate ids, cross-references (`objects[].materialId`, material texture slots, `environment.textureId`, `activeCameraId`, `lods[].levels[].objectId`, `instances[].assetId`), LOD ordering and uniqueness, rendering options, light fields per type, material options, and texture dimensions. It does not fetch URLs, compile shaders, or judge visual correctness.

| Issue code | Severity | Meaning |
| --- | --- | --- |
| `invalid-document` | error | The value is not valid JSON text or not a JSON object, or the schema version is missing or unsupported. |
| `invalid-field` | error | A field has the wrong type, a value is out of range, an unknown field is present, or a light field does not apply to its type. |
| `duplicate-id` | error | Two entries in the document share one id. |
| `missing-reference` | error | A reference points to an id that does not exist. |
| `custom-material-external` | warning | A custom material cannot be restored from the document alone and needs an external handle. |
| `missing-external-material` | error | A handle map was supplied, but an object references a custom material whose entry is missing or invalid. |
| `disposed-resource` | error | A referenced material, texture, or external custom material handle is disposed. |
| `world-not-serialized` | warning | The live scene has world attachments that are not part of the document. |
| `invalid-change` | error | A change in a change set is invalid, unknown, duplicated, or not allowed. |

## Deserialization

`nx.scenes.deserialize(document, options?)` validates the document and returns a new scene. Options:

| Option | Default | Meaning |
| --- | --- | --- |
| `materials` | none | Live custom material handles keyed by document material id. Required when the document contains custom materials. |
| `rendering` | `true` | Apply the document tone mapping and pipeline settings to the engine. |
| `activate` | `true` | Make the new scene the active scene. |
| `name` | document name | Override the scene name. |

Procedural textures are regenerated from their options. Loaded image textures and assets are reloaded from their stored URLs through `nx.textures` and `nx.assets`. Asset instances restore name, transforms, shadow flags, visibility, and the active animation clip name. Asset load leases are released after instances are created.

Failures clean up every resource the deserialization created and add no scene. Invalid documents reject with `INVALID_OPTION` and the path of the first error. Missing external custom materials reject with `INVALID_OPTION`. A disposed custom handle rejects with `DISPOSED` and ownership failures reject with `UNKNOWN_MATERIAL`.

## Runtime partial changes

`scene.apply(changes)` applies validated partial changes to a live scene atomically. It validates every change before any mutation; invalid changes throw `INVALID_OPTION` with a rebased `changes.*` path and leave the scene unchanged. A disposed scene throws `SCENE_DISPOSED`.

It covers:

- `background`: color or `null`.
- `environment`: partial update (omitted fields keep values) or `null`.
- `rendering`: partial `toneMapping` and/or `pipeline` update applied to the engine.
- `objects`: `add`, `update`, `replaceMaterial`, `duplicate`, and `remove`.
- `lights`: `add`, `update`, and `remove`.
- `cameras`: `update` and `setActive`.

`scene.apply()` uses **runtime** ids. The order of operations is add, update, replacement/duplicate, remove for objects; add, update, remove for lights. Removing an object owned by a LOD group is rejected. Particle systems, LOD groups, asset instances, asset loading, and resource tables have no change operations here; use their managers. The result is a `SceneModificationReport` with runtime ids.

## MCP scene changes

The MCP tool `nexus3d_apply_scene_changes` applies a closed change set to a scene **document**:

- Top-level fields: `name`, `background`, `environment`, `rendering`, `cameras`, `lights`, and `objects`. At least one entry is required in each section that is present. Unknown keys are rejected.
- `cameras`: `update` (`id`, `name?`, `fov?`, `near?`, `far?`, `position?`, `lookAt?`) and `setActive`.
- `lights`: `add`, `update`, and `remove`. New lights get deterministic ids (`light-N`), a generated name when omitted, and default `intensity: 1`.
- `objects`: `add`, `update`, `replaceMaterial`, `duplicate`, and `remove`. New objects require `geometry` and an existing `materialId` in `resources.materials`; omitted transforms and flags use the defaults above. Duplicates use `<id>-copy`, then `<id>-copy-2`, and so on.
- `name`, `background`, `environment`, `rendering`, and object/light/camera entries follow the document schema. `scene.apply()` and MCP changes share the same safety intent but use different id spaces and field shapes.

The tool is preview-first. The flow is: validate the source document with the engine validator, apply the change set to a deep clone after preflight checks, validate the modified document again, then return the document and report. With `write: true`, the CLI writes UTF-8 JSON atomically with two-space indentation and a trailing newline.

Write safety rules:

- Source and destination paths are project-relative. Absolute paths, drive-qualified paths, null characters, `..` escapes, and symbolic links or directory junctions that resolve outside the project root are rejected with `invalid-path`.
- Destinations must be `.json` files. Protected package, lock, configuration, TypeScript, `node_modules`, and `.git` paths are rejected with `protected-path`.
- Without `force` (templates), an existing file is not overwritten. With `write: true` on existing files, a destination is overwritten only when it is the source scene or an existing valid scene document; otherwise the tool returns `protected-path`.
- A result that fails engine validation is never written. A failed write removes its temporary file and leaves no partial scene.
- Source and result validation failures return `ok: false`, `stage: "source-validation"` or `"result-validation"`, and the engine `issues` and `validation`. Change preflight failures return `ok: false`, `stage: "changes"`, `error.code: "invalid-changes"`, and `issues` with `code: "invalid-change"`.

Full argument tables, defaults, and result shapes are in [MCP.md](../MCP.md#safe-scene-modification). The engine change schema is documented in [API.md](../API.md#scene-intelligence). Related limits are in [LIMITATIONS.md](../LIMITATIONS.md#scene-intelligence).
