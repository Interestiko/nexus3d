# Asset fixtures

These files are test and demo assets for the Phase 5 asset pipeline. They are not part of the published package.

## Valid

| File | Contents |
| --- | --- |
| `animated.glb` | Binary glTF with embedded PNG texture, `PaintedMetal` (standard PBR) and `UnlitAccent` (`KHR_materials_unlit`) materials, two meshes with 24 triangles, and one animation clip named `Spin`. |
| `scene.gltf`, `scene.bin`, `checker.png` | JSON glTF with an external buffer and external PNG texture, two meshes, two materials, one texture, and one animation clip named `Spin`. |
| `compressed.gltf`, `compressed.bin`, `compressed.ktx2` | JSON glTF with `KHR_texture_basisu` required and an external KTX2 Basis ETC1S compressed texture (40×40). |
| `draco.glb` | Binary glTF with `KHR_draco_mesh_compression` required, one cube mesh with 12 triangles. |

## Broken

| File | Expected result |
| --- | --- |
| `truncated.glb` | `ASSET_INVALID_FORMAT` — GLB header is truncated. |
| `not-gltf.glb` | `ASSET_INVALID_FORMAT` — file does not contain GLB magic bytes. |
| `invalid-json.gltf` | `ASSET_INVALID_FORMAT` — JSON cannot be parsed. |
| `unsupported-extension.gltf` | `ASSET_UNSUPPORTED` — requires an extension outside the supported list. |
| `unsupported-version.gltf` | `ASSET_UNSUPPORTED` — glTF version is not 2.x. |
| `missing-buffer.gltf` | `ASSET_LOAD_FAILED` — references `missing.bin`, which does not exist; the buffer size check also rejects servers that answer missing files with an HTML fallback page. |
| `missing-texture.gltf`, `missing-texture.bin` | `ASSET_LOAD_FAILED` — references `missing-texture.png`, which does not exist. |

A missing asset URL also maps to `ASSET_LOAD_FAILED` when the server returns an HTTP error status. Browser test 3 intercepts the missing URL with a 404 response so the result does not depend on the Vite dev server's HTML fallback.

## Decoders

`demo/decoders/` contains local copies of decoder files from Three.js r187:

- `draco/draco_decoder.js`, `draco/draco_decoder.wasm`, `draco/draco_wasm_wrapper.js` from `node_modules/three/examples/jsm/libs/draco/gltf/` (Draco, Apache-2.0).
- `ktx2/basis_transcoder.js`, `ktx2/basis_transcoder.wasm` from `node_modules/three/examples/jsm/libs/basis/` (Basis Universal transcoder, Apache-2.0).

The KTX2 fixture texture is derived from Three.js r187 `examples/textures/ktx2/2d_etc1s.ktx2` (MIT). The other fixtures were generated for this project.
