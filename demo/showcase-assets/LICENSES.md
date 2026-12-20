# Showcase asset license manifest

This manifest lists every third-party asset used by the Phase 10 final showcase at
`/final.html` (`demo/final.html`, `demo/final.ts`, `demo/scenes/*`). It is generated from
`demo/showcase-assets/manifest.json` and the procedural model generator.

All third-party assets come from [Poly Haven](https://polyhaven.com/) and are released under
**CC0 1.0 Universal (Public Domain Dedication)** — <https://creativecommons.org/publicdomain/zero/1.0/>.
CC0 puts the work in the public domain: attribution is not required, and the files can be used,
changed, and redistributed without restrictions. Authors are credited here as a courtesy and for
provenance. No other third-party art, fonts, sounds, or models are included in the showcase.

Files were downloaded on 2026-12-17 at the 1k resolution tier (about 18 MB in total on disk,
including textures shared by scenes). Poly Haven glTF packages are stored unchanged in
`demo/showcase-assets/models/<id>/<id>_1k.gltf` with their `.bin` files and `textures/` folders.
Texture maps are stored unchanged in `demo/showcase-assets/textures/` as
`<id>_diff.jpg` (base color), `<id>_nor_gl.jpg` (OpenGL normal), and `<id>_arm.jpg`
(ambient occlusion / roughness / metalness packed). Files are renamed and grouped by asset id;
no pixel data or mesh data is edited.

## Poly Haven models (CC0 1.0)

| Asset id | Author(s) | Source | Local files | Used in |
| --- | --- | --- | --- | --- |
| `Sofa_01` | Kirill Sannikov | <https://polyhaven.com/a/Sofa_01> | `models/Sofa_01/Sofa_01_1k.gltf` (+ `.bin`, `textures/`) | Interior: sofa |
| `CoffeeTable_01` | Fernando Quinn | <https://polyhaven.com/a/CoffeeTable_01> | `models/CoffeeTable_01/CoffeeTable_01_1k.gltf` (+ `.bin`, `textures/`) | Interior: coffee table |
| `ArmChair_01` | Kirill Sannikov | <https://polyhaven.com/a/ArmChair_01> | `models/ArmChair_01/ArmChair_01_1k.gltf` (+ `.bin`, `textures/`) | Interior: armchair |
| `calathea_orbifolia_01` | Rob Tuytel, Rico Cilliers | <https://polyhaven.com/a/calathea_orbifolia_01> | `models/calathea_orbifolia_01/calathea_orbifolia_01_1k.gltf` (+ `.bin`, `textures/`) | Interior: corner plant bed |
| `caged_hanging_light` | Ulan Cabanilla | <https://polyhaven.com/a/caged_hanging_light> | `models/caged_hanging_light/caged_hanging_light_1k.gltf` (+ `.bin`, `textures/`) | Interior: pendant lamp; Bay: two hanging lamps |
| `ceramic_vase_01` | James Ray Cock | <https://polyhaven.com/a/ceramic_vase_01> | `models/ceramic_vase_01/ceramic_vase_01_1k.gltf` (+ `.bin`, `textures/`) | Interior: vase on the coffee table |
| `Shelf_01` | Gabriel Radić | <https://polyhaven.com/a/Shelf_01> | `models/Shelf_01/Shelf_01_1k.gltf` (+ `.bin`, `textures/`) | Interior: shelf corner |
| `Barrel_01` | Jorge Camacho | <https://polyhaven.com/a/Barrel_01> | `models/Barrel_01/Barrel_01_1k.gltf` (+ `.bin`, `textures/`) | Bay: explosive barrels |
| `barrel_03` | Serhii Khromov | <https://polyhaven.com/a/barrel_03> | `models/barrel_03/barrel_03_1k.gltf` (+ `.bin`, `textures/`) | Bay: steel barrels |

## Poly Haven textures (CC0 1.0)

| Asset id | Author(s) | Source | Local files | Used in |
| --- | --- | --- | --- | --- |
| `herringbone_parquet` | Jenelle van Heerden, Sergej Majboroda | <https://polyhaven.com/a/herringbone_parquet> | `textures/herringbone_parquet_diff.jpg`, `_nor_gl.jpg`, `_arm.jpg` | Interior: oak floor; Gallery: parquet orb |
| `plastered_wall_04` | Rob Tuytel | <https://polyhaven.com/a/plastered_wall_04> | `textures/plastered_wall_04_diff.jpg`, `_nor_gl.jpg`, `_arm.jpg` | Interior: plaster walls |
| `quatrefoil_jacquard_fabric` | colormass, Rico Cilliers | <https://polyhaven.com/a/quatrefoil_jacquard_fabric> | `textures/quatrefoil_jacquard_fabric_diff.jpg`, `_nor_gl.jpg`, `_arm.jpg` | Interior: woven rug normal/roughness; Gallery: jacquard orb |
| `metal_plate_02` | Rob Tuytel | <https://polyhaven.com/a/metal_plate_02> | `textures/metal_plate_02_diff.jpg`, `_nor_gl.jpg`, `_arm.jpg` | Bay: metal walls |
| `concrete_floor_worn_001` | Dimitrios Savva, Rico Cilliers | <https://polyhaven.com/a/concrete_floor_worn_001> | `textures/concrete_floor_worn_001_diff.jpg`, `_nor_gl.jpg`, `_arm.jpg` | Bay: concrete floor |
| `marble_01` | Rob Tuytel | <https://polyhaven.com/a/marble_01> | `textures/marble_01_diff.jpg`, `_nor_gl.jpg`, `_arm.jpg` | Gallery: marble floor and marble orb |

## Original procedural models (CC0 1.0)

These models were authored for this repository as code and have no third-party source data. They
are dedicated to the public domain under CC0 1.0 Universal. The generator is
`scripts/generate-showcase-models.mjs` (run `node scripts/generate-showcase-models.mjs`); it
writes binary glTF 2.0 files with an internal GLB writer and no external tools.

| File | Triangles | Materials | Used in | Notes |
| --- | --- | --- | --- | --- |
| `models/generated/showcase-bay-shuttle.glb` | 1,640 | 5 | Bay: landing craft on the pad | Faceted hull, wings, canopy, landing skids, engine glow with `KHR_materials_emissive_strength` |
| `models/generated/showcase-bay-reactor.glb` | 5,408 | 3 | Bay: reactor on the back wall | Ring frame, core, fins, cyan emissive strips, pulses via a point light |
| `models/generated/showcase-boat.glb` | 244 | 4 | Landscape: sailboat on the lake | Faceted hull, deck, mast, sail, boom |
| `models/generated/benchmark-technician.glb` | 2,484 | 7 | Visual benchmark: imported character | 19-joint skin, 8 skinned primitives, 1,430 vertices, vertex colors, tangents, 2 morph targets, 4 animation clips; generator `scripts/generate-benchmark-character.mjs` |

## Procedural geometry and materials (project code)

All other geometry is built at runtime with the public Nexus3D API using box, sphere, and plane
scene objects: room shells, window frames and sky card, geometric wall print, cushions, books,
crates, consoles, landing pad, hazard stripes, architecture, reactor frame, pedestals, plinths,
and glow strips. Environments use the built-in Nexus3D presets (`neutral`, `night`, `studio`) and
procedural gradient textures generated by the engine. No external HDRIs, fonts, or images are
used by the showcase pages.
