# Final showcase (Phase 10)

Version 1.0.0 keeps the Phase 10 showcase, shown here as released in 0.10.0. It contains four
complete scenes built on the public Nexus3D API, runtime quality, camera and effect controls,
landscape time and weather controls, a fixed 1280 × 720 capture mode for repeatable images, CC0
assets with a license manifest, and a clean-project install gate for the npm package.

The showcase is a repository demo page (`demo/final.html`, `demo/final.ts`, `demo/final.css`,
`demo/scenes/*`). `npm run build:demo` builds it into `dist-demo/final.html` and copies
`demo/showcase-assets/` to `dist-demo/showcase-assets/`. The page is not an npm package export;
the license manifest is shipped in the package for provenance. Run `npm run dev` and open
`http://127.0.0.1:5173/final.html`, or add `?backend=webgl2` to force the fallback.

## High-fidelity showcase

The repository also includes `demo/fidelity.html`, `demo/fidelity.ts`, and `demo/fidelity.css` (built to `/fidelity.html`). This page uses only public Nexus3D APIs to exercise the high-fidelity systems. Run `npm run dev` and open `http://127.0.0.1:5173/fidelity.html`, or add `?backend=webgl2` to force the fallback.

| Mode | Content | Views | Controls |
| --- | --- | --- | --- |
| `furniture` | Executive desk and armchair built from the `desk` and `chair` presets with layered wood, metal, and fabric materials, a projected maker plate, and desktop wear decals. | Hero, Desktop, Drawers, Joinery | Geometry quality rebuild |
| `machine` | Cabinet machine preset plus a custom crank wheel, connecting rod, and slider that move every frame, with a door warning sign, data plate, and rust bloom decals. | Hero, Machine, Crank, Rear | Pause, resume, step 0.25 s, geometry quality rebuild |
| `creature` | Hollow stalker with 28 bones, ten clips, head look-at, secondary tail motion, and patrol locomotion in a dark studio. | Hero, Head, Side, Wide | Idle, Walk, Run, Stalk, Lunge, Roar, Turn, patrol toggle |
| `environment` | Laboratory interior built by `nx.environments.build()` with modular shell, doors, props, fixtures, lights, wall hazard and sector signs, and floor spill and scuff decals. | Wide, Lab bench, Machine, Console | Environment lighting toggle, geometry quality rebuild |
| `materials` | Twelve layered PBR samples covering metal, painted steel, rust, stone, wood, concrete, fabric, plastic, glass, organic, water, and soil, with overlay layers that include cracks, fingerprints, and oxidation. | All samples, Metals & stone, Wood & cloth, Glass & organic | Geometry quality rebuild |

The page has mode tabs, view buttons, drag orbit, wheel zoom, a live details card, and an automation handle at `window.__nexusFidelity` (`snapshot()`, `setMode()`, `setView()`, `setQuality()`, `setMachinePaused()`, `setCreatureState()`, `setCreaturePatrol()`, `step()`, `dispose()`). URL parameters: `mode`, `view`, `quality` (`standard`, `high`, `ultra`, `cinematic`), and `backend=webgl2`. Quality buttons rebuild the active mode with real geometry changes and map to the five engine pipeline presets (`medium`, `high`, `ultra`, `cinematic`). Decals are added through `nx.decals` and their count appears in the details card. The creature follows its patrol path with a follow camera; `step(seconds)` advances animation and renders frames deterministically for tests. `tests/browser/fidelity-showcase.spec.ts` checks every mode, the animation and state behavior, the UI controls, quality rebuilds, and disposal on WebGPU and WebGL2.

The showcase is a repository demo page, not an npm package export, and its generated runtime resources are not saved in scene documents. See [LIMITATIONS.md](LIMITATIONS.md#high-fidelity-systems) for the scope of the underlying systems.

## Professional visual benchmark

The repository includes `demo/benchmark.html`, `demo/benchmark.ts`, and `demo/benchmark.css` (built to `/benchmark.html`). It uses only public Nexus3D APIs to place every professional asset category on one controlled stage strip under a fixed key light, rim light, and fill lights.

| View | Content |
| --- | --- |
| `overview` | Whole benchmark strip with the wooden desk, industrial machine, 14 material samples, imported technician, hollow stalker creature, and laboratory module. |
| `desk` | Executive desk and armchair with walnut and oak layered surfaces, stitched leather writing pad, fasteners, and drawer hardware. |
| `chair` | Armchair close-up showing the lofted backrest, crowned cushion, stitching, arm pads, and joinery. |
| `machine` | Cabinet machine preset with layered painted metal, piping, vents, gauge, console screen, and flywheel. |
| `materials` | Fourteen layered PBR samples covering walnut, oak end grain, brushed steel, anodized aluminium, painted steel, galvanized steel, cast and polished concrete, marble, slate, linen, leather, organic skin, and gloss plastic. |
| `character` | Imported skinned `benchmark-technician.glb` posed by its `Wave` clip at 1.05 s with morph target weights applied through the imported-character workflow. |
| `creature` | Original `hollow-stalker` creature walking in place with head look-at and root motion consumption. |
| `laboratory` | Industrial laboratory interior built by `nx.environments.build()` with props, fixtures, and lighting. |

The page has view tabs, quality buttons for all five profiles (`low`, `medium`, `high`, `ultra`, `cinematic`) that call `nx.quality.applyProfile()`, a details card, live statistics, and an automation handle at `window.__nexusVisualBenchmark` (`backend`, `ready`, `disposed`, `setView()`, `setQuality()`, `snapshot()`, `dispose()`). URL parameters: `view`, `quality`, and `backend=webgl2`. `tests/browser/visual-benchmark.spec.ts` checks zone facts, all views, all quality profiles, and disposal on WebGPU and WebGL2. Set `VISUAL_BENCHMARK_SHOTS` to an absolute directory to capture 960 × 600 PNG screenshots for review.

The benchmark character is original CC0 data generated by `scripts/generate-benchmark-character.mjs`: a 19-joint skeleton, 8 skinned primitives, 1,430 vertices, 2,484 triangles, vertex colors, tangents, 2 morph targets (`browRaise`, `jawOpen`), and 4 clips (`Idle`, `Walk`, `Run`, `Wave`). `demo/showcase-assets/LICENSES.md` lists it with the other generated assets. Automated tests check technical facts; the screenshots were reviewed by hand for material response, geometry quality, surface detail, lighting, silhouette, and texture scale. Visual review remains subjective and is not claimed to prove photorealism.

## Scenes

All four scenes share the same shell: scene tabs, quality buttons, camera preset buttons, eight
effect toggles, a landscape-only weather/time section, live render metrics, and the capture bar.
The active camera preset and effect toggles are remembered per scene while the page is open.
Quality is global and applies to the active scene immediately.

| Id | Page title | Eyebrow | Default quality | Presets | Default effects | Default view |
| --- | --- | --- | --- | --- | --- | --- |
| `interior` | Sunlit lounge | Scene 01 · Realistic interior | medium | `overview`, `sofa`, `window`, `shelf` | AO, fog, bloom, color grading, anti-aliasing | `overview` |
| `landscape` | Highland lake | Scene 02 · Outdoor landscape | medium | `vista`, `lake`, `summit`, `shore` | AO, fog, bloom, color grading, anti-aliasing | `vista` |
| `bay` | Docking bay 07 | Scene 03 · Sci-fi bay | medium | `overview`, `shuttle`, `reactor`, `hangar` | AO, fog, bloom, color grading, anti-aliasing | `overview` |
| `gallery` | Material gallery | Scene 04 · Material gallery | medium | `overview`, `glass`, `metals`, `jade` | AO, bloom, color grading, anti-aliasing | `overview` |

### Scene 01 · Realistic interior (`interior`)

A 9 × 6.6 × 3.4 m living room with a herringbone oak floor, plastered walls, a 3 m window with
sky card, haze hills and a treeline outside, sheer curtains and rod, baseboards, a woven teal rug,
a layered geometric print built from procedural planes and a flattened sphere, and a low walnut
corner planter for the calathea bed. Furniture and decor are 1k CC0 Poly Haven models
(`Sofa_01`, `CoffeeTable_01`, `ArmChair_01`, `Shelf_01`, `ceramic_vase_01`,
`calathea_orbifolia_01`, `caged_hanging_light`); textures are `herringbone_parquet`,
`plastered_wall_04`, and the normal/roughness maps of `quatrefoil_jacquard_fabric`. Cushions,
table and shelf books, shelf bowls, frames and wall prints, the pendant bulb, curtains, window
frame, and the planter are procedural.

Lights: a shadow-casting window sun (512 / 1024 / 2048 shadow map on low / medium / high), a
hemisphere fill, a warm pendant point light, and a shelf accent point light. Dust motes run in
live mode at medium and high and are disabled in capture and on low. Low hides medium and high
accessories; medium shows 18 medium-detail accessories; high adds 11 high-detail accessories
(total 64 scene objects, 7 asset instances, 4 lights before detail toggles).

### Scene 02 · Outdoor landscape (`landscape`)

Uses `nx.worlds.create()` with `tier` mapped to the quality setting, seed 1337, size 96 m
(4 × 4 sectors of 24 m), streaming radius 62 m, frustum and occlusion culling, sky azimuth −150,
default time of day 18.0 h and weather `clear`. A generated sailboat GLB sits on the lake and
bobs and sways in live mode. The camera presets look across the island, the lake and the boat.

The landscape section offers weather buttons (`clear`, `cloudy`, `rain`, `storm`, `snow`, `fog`)
and a time-of-day slider from 0 to 24 h in 0.25 h steps. Live weather blends over 0.8 s; time of
day updates the sky immediately. Quality low / medium / high rebuilds the world at the matching
world tier. Capture rebuilds the world from a clean state with transition 0.

### Scene 03 · Sci-fi bay (`bay`)

A 22 × 24 × 8 m docking bay with a worn concrete floor and metal plate walls
(`concrete_floor_worn_001`, `metal_plate_02`), structural ribs, ceiling trusses, ceiling light
strips, cyan wall-floor strips, a 9.6 m landing pad with hazard border and corner lights, a
hangar door with slats and beacons, a framed reactor plinth, procedural cargo crates (hazard bands
and glow latches), two wall consoles with screens, and generated shuttle and reactor GLBs plus
CC0 `caged_hanging_light` lamps and `Barrel_01` / `barrel_03` barrels.

Lights: a shadow-casting cool key directional light (512 / 1024 / 2048), a hemisphere fill, two
warm/cool lamp point lights, and a pulsing cyan reactor point light (30 ± 5 in live mode, fixed
at 30 in capture). Reactor motes run in live mode at medium and high and are disabled in capture
and on low. Low hides all detail groups; medium shows 12 detail objects and 2 extra asset
instances; high adds the rest (91 scene objects, 9 asset instances, 5 lights before toggles).

### Scene 04 · Material gallery (`gallery`)

A 16 × 14 × 6.5 m dark gallery with a polished `marble_01` floor, eight pedestals with brass caps
and plaques, niche light strips, a floor light frame, a taller hero plinth, and a studio
environment. Eight material orbs (0.36 m radius) each show one material: parquet wood
(`herringbone_parquet` + clearcoat), clear glass (physical transmission, thickness 0.35, IOR 1.45,
blue attenuation), lava emissive, woven jacquard (`quatrefoil_jacquard_fabric` + sheen), brushed
gold (anisotropy), iridescent clearcoat, jade subsurface, and polished marble (`marble_01` +
clearcoat). A 0.56 m cobalt clearcoat hero orb stands on the centre plinth. Seven spotlights
(front row, back row, hero), a hemisphere fill, a directional fill, and the studio environment
light the room. Woven fabric, marble, and iridescent orbs rotate slowly in live mode and use fixed
capture rotations; other orbs stay static.

Lights: 9 total. The four corner posts are always present. Low hides all detail groups; medium
shows 22 detail objects (plaques, frames, and floor strips); high adds the five remaining
details: four corner-post glow strips and the long back-wall top bar (67 scene objects, 8
exhibits, no asset instances before toggles).

## Controls

- **Scenes:** four tabs in `#scene-tabs`. Scene builds are serialized; switching back reuses the
  cached scene and its remembered view and effect toggles. A loading pill shows while a new scene
  builds.
- **Quality:** `low`, `medium`, `high` buttons. The pipeline quality preset sets render scale
  0.75 / 0.9 / 1.0 and bloom resolution scale 0.25 / 0.35 / 0.5; the scene applies its tier rules
  (shadow map size, detail visibility, particle gating, landscape world tier, AO tuning).
- **Camera:** preset buttons built from the active scene; `Reset view` re-applies the active
  preset. Pointer drag orbits around the preset target and the mouse wheel zooms, within
  per-scene radius and elevation limits (`demo/scenes/orbit.ts`).
- **Effects:** `AO`, `Reflections` (SSR), `Indirect` (GI), `Fog`, `Bloom`, `Depth of field`,
  `Grading` (color grading), and `Anti-aliasing` (SMAA). The full option block for all eight
  effects is sent on every change, so a toggle changes only its own state. All eight use primary
  implementations (`fallback: false`) and run on both WebGPU and WebGL2 without active fallbacks.
- **Landscape:** weather buttons and time slider as described above; the section is hidden for
  the other scenes.
- **Frame panel:** quality, frame rate / frame time, content counts (objects / assets / lights),
  scene line (tier, sectors, weather, time, detail counts), memory, and active effects, plus a
  one-line live statistics bar with backend, fps, object count, and quality.

## Capture mode

Capture mode renders a fixed 1280 × 720 frame with no page controls.

What it does when entered:

1. Stops the live loop and records the current orbit so `Exit capture` can restore it.
2. Adds `capture` to `<body>`: top bar, scene tabs, control panel, loading pill, and toast are
   hidden; the canvas is pinned at the top-left with a CSS size of 1280 × 720 CSS pixels. With
   `?capture=1` the body also gets `pure-capture`, which hides the capture bar.
3. Resets the orbit to the exact active camera preset (free-orbit changes are discarded).
4. Calls the scene's capture preparation: particles are disabled; reactor light is fixed at 30;
   gallery orbs take fixed rotations; landscape disposes and rebuilds its world from a clean
   state with elapsed time 0, weather transition 0, and the current time of day and weather.
5. Freezes the JavaScript clock (`performance.now`) and renders four `nx.renderFrame(0)` frames
   after `nx.resize()`. Three.js node frames derive the TSL `time` uniform from
   `performance.now()`, so freezing it makes the fog effect, weather precipitation, and any other
   shader-time noise static and deterministic.
6. Waits two animation frames, marks `capture.ready`, and shows the capture bar (unless pure
   capture): the frame summary label, `Save PNG`, and `Exit capture`.

`captureDataUrl()` renders two more frames with the frozen clock and returns
`canvas.toDataURL('image/png')`. `savePng()` converts that data URL to a blob, downloads it as
`nexus3d-<scene>-<quality>-<view>-<backend>.png`, and shows a toast.

`Exit capture` (or `exitCapture()`) removes the capture classes, restores the page clock and live
loop, calls `nx.resize()`, restores the pre-capture orbit, and calls the scene's live preparation
again.

Repeatability:

- **Pure capture URL (`?capture=1`)**: the page clock is pinned to 1000 ms from before engine
  creation, so every shader-time value starts at 0. On the same browser, backend, and GPU, fresh
  loads with the same parameters produce the same image. In probes, 12 fresh loads per scene
  were byte-identical (identical SHA-256) on WebGPU, and earlier probes confirmed exact equality
  for all scenes at low and high and for landscape fog, rain, storm, and snow on both backends.
  To absorb rare GPU rounding, the automated test allows at most two pixels to differ by one
  8-bit level out of 921,600 for fresh loads; all passing runs observed zero differences.
- **Capture from the button**: the clock is frozen at the moment of entry. Repeated captures in
  the same session return byte-identical PNG data URLs, and the downloaded PNG has the same
  pixels (tests assert both). Across fresh sessions, however, the phase of shader-time noise
  (fog grain, precipitation placement) starts from the live elapsed time, so the pixels can
  differ slightly. Use `?capture=1` when images must match exactly across sessions.
- Images from WebGPU and WebGL2 differ from each other, as expected for different shader
  backends.

### URL parameters

| Parameter | Values | Default | Effect |
| --- | --- | --- | --- |
| `scene` | `interior`, `landscape`, `bay`, `gallery` | `interior` | Initial scene |
| `quality` | `low`, `medium`, `high` | `medium` | Initial quality tier |
| `view` | A preset id of the scene | Scene default | Initial camera preset; unknown values fall back to the default preset |
| `backend` | `webgl2` | Auto (WebGPU preferred) | Forces the WebGL2 fallback |
| `capture` | `1` | Live | Starts in pure capture mode with no controls |
| `time` | `0` to `24` (hours, clamped) | `18` | Landscape time of day |
| `weather` | `clear`, `cloudy`, `rain`, `storm`, `snow`, `fog` | `clear` | Landscape weather |

Unknown `scene`, `quality`, and `weather` values fall back to their defaults. The URL is read
once at startup.

### Automation handle

The page exposes `window.__nexusShowcaseFinal` (defined in `demo/final.ts`, not a package
export). `window.__nexusShowcaseFinalError` holds the fatal startup message when the page fails
to start, and the fatal overlay is shown in that case. Runtime engine errors are collected in
`snapshot().errors` and shown as a toast.

| Member | Description |
| --- | --- |
| `nexus` | The `Nexus` engine handle. |
| `backend` | `'webgpu'` or `'webgl2'`. |
| `ready`, `disposed` | Startup and disposal flags. |
| `state` | Copy of scene, quality, view, effects, mode, captureReady, timeOfDay, weather. |
| `snapshot()` | Backend, ready, disposed, frames, state copy, scene metadata + scene snapshot, camera orbit (position, target, fov, preset), pipeline state, engine stats, capture metadata (active, ready, 1280 × 720 CSS and pixel sizes, scene, quality, view, effects), and errors. |
| `ensureScene(id, { presetId? })` | Builds (if needed) and activates a scene. Calls are serialized. |
| `setQuality(q)` | Changes the global quality tier. |
| `setView(id)` | Applies a preset of the active scene. |
| `setEffect(id, enabled?)` | Toggles or sets one of the eight effects. |
| `setTimeOfDay(hours)`, `setWeather(type)` | Landscape extras. |
| `enterCapture()`, `exitCapture()` | Enter or leave capture mode. |
| `captureDataUrl()` | Renders the fixed frame and returns a PNG data URL. |
| `savePng()` | Downloads the fixed frame and returns the file name. |
| `dispose()` | Stops the loop, disposes all built scenes, and disposes the engine. Also called on `pagehide`. |

## Assets and license manifest

The complete manifest is [`demo/showcase-assets/LICENSES.md`](../demo/showcase-assets/LICENSES.md)
(shipped in the npm package). `demo/showcase-assets/manifest.json` holds the machine-readable
source entries. Summary:

- **9 CC0 Poly Haven models** (1k glTF packages with `.bin` and textures): `Sofa_01`,
  `CoffeeTable_01`, `ArmChair_01`, `calathea_orbifolia_01`, `caged_hanging_light`,
  `ceramic_vase_01`, `Shelf_01`, `Barrel_01`, `barrel_03`. Authors and source URLs are listed in
  the manifest.
- **6 CC0 Poly Haven texture sets** (diffuse, OpenGL normal, and ARM maps, 18 JPG files):
  `herringbone_parquet`, `plastered_wall_04`, `quatrefoil_jacquard_fabric`, `metal_plate_02`,
  `concrete_floor_worn_001`, `marble_01`.
- **3 original generated GLB models** dedicated to CC0: `showcase-bay-shuttle.glb` (1,640
  triangles, 5 materials), `showcase-bay-reactor.glb` (5,408 triangles, 3 materials), and
  `showcase-boat.glb` (244 triangles, 4 materials). Generator:
  `node scripts/generate-showcase-models.mjs`.
- All remaining geometry, textures, glow strips, art, and environments are procedural project
  code or built-in engine presets.

All Poly Haven assets are CC0 1.0 Universal (public domain); files are stored unchanged, only
renamed and grouped. Total showcase asset size is about 18 MB on disk. The license manifest is
included in the npm package through the `files` list.

## Local package install gate

`npm run test:install` runs `npm run build:lib` and then `scripts/verify-install.mjs`. The script:

1. Packs the project with `npm pack --ignore-scripts`, plus local tarballs of `three`,
   `@dimforge/rapier3d-compat`, and the transitive dependencies of `@types/three` from
   `node_modules`.
2. Checks the installed package metadata: version, exported entry points, one regular dependency
   (`@types/three`), required `three` peer, and optional Rapier peer.
3. Creates two fresh temporary projects outside the workspace with only those local tarballs as
   dependencies, and installs with `npm install --offline --ignore-scripts` (no registry access):
   a core-only app and an app that uses `nexus3d/physics`.
4. Checks that the installed `nexus3d` has version `1.0.0` and includes `dist/index.js`,
   `dist/index.d.ts`, `dist/physics.js`, `dist/physics/index.d.ts`, `README.md`, `CHANGELOG.md`,
   `AI_USAGE.md`, `docs/SHOWCASE.md`, `docs/GAME_INTEGRATION.md`, `docs/LIMITATIONS.md`,
   `docs/RELEASE.md`, and `demo/showcase-assets/LICENSES.md`.
5. Typechecks the core app with `NodeNext` and the physics app with `Bundler` (both strict with
   `skipLibCheck: false`) using the repository's TypeScript, checks the Node ESM imports of both
   entries, and builds both apps with the repository's Vite. The core bundle is scanned for Rapier
   code and must contain none.
6. Serves each built app with a Node static server, opens it in Chrome on WebGPU auto and
   `?backend=webgl2`, waits for frames, checks for no page or console errors, checks that a
   screenshot is not blank, and for the physics app confirms a falling ball and clean disposal.
7. Removes the temporary projects and stops the browser and server.

`npm run verify` runs typecheck, unit tests, all builds, the install gate
(`node scripts/verify-install.mjs`), and the browser tests. `npm run test:install` runs the same
gate after rebuilding the library.

## Gate results

Reviewed on 2026-12-17. These results were recorded for the 0.10.0 release and re-verified for 1.0.0; the current release record is in [RELEASE.md](RELEASE.md).

- **Hardware:** AMD Ryzen 7 7800X3D, NVIDIA GeForce RTX 5070 Ti, 32 GB RAM, Windows 11.
- **Browser:** Chrome 158.0.8127.108 headless, real WebGPU (no software adapter), and the WebGL2
  fallback in the same browser (`?backend=webgl2`). Captures at 1280 × 720, live tests at
  960 × 600.
- **Review:** frames from all four scenes were saved and inspected at low, medium, and high on
  WebGPU and WebGL2 (2 × 2 contact sheets per tier on WebGL2, full frames on WebGPU), plus all
  camera presets on WebGPU, landscape times and weather, and all gallery close-ups. The review
  checked framing, lighting, exposure, material legibility, visible CC0 assets, and the absence
  of blank, black, or corrupted frames.
- **Scenes:** all four scenes pass on WebGPU and WebGL2 at low, medium, and high. Render stats
  from 1280 × 720 medium captures (mean / standard deviation of luma, 0–255) were interior
  140.0 / 45.8, bay 57.2 / 44.7, gallery 48.6 / 56.3, and landscape 119.2 / 78.9 on WebGPU, with
  matching values on WebGL2.
- **Effects:** a probe toggled each of the eight effects alone on both backends; every effect
  reported enabled with its primary implementation and no fallback active, and produced no
  console or engine errors. All eight enabled together also render without errors.
- **Capture repeatability:** pure capture PNG data URLs were byte-identical across fresh loads
  for all four scenes (medium; plus low and high in probes), and for landscape fog, rain, storm,
  and snow, on both WebGPU and WebGL2. `tests/browser/final-showcase.spec.ts` checks fresh-load
  repeatability for all scenes at medium and landscape fog/rain with a tolerance of at most two
  pixels differing by one 8-bit level (zero differences observed in passing runs), asserts
  byte-identical data URLs for repeated captures in the same session, and verifies that
  low/medium/high captures differ visually.
- **Automated checks:** `tests/browser/final-showcase.spec.ts` adds 9 browser tests (4 per
  backend plus navigation) covering scenes, tiers, presets, orbit and zoom, all effect toggles,
  quality, landscape weather/time, scene switching, capture mode, PNG download, exit and orbit
  restore, URL parameters and fallbacks, repeatability, and links from the other demos.
  `npm run verify` passed typecheck, the library/demo/guide builds, the install gate, and the
  full browser suite (111 passed at the 1.0.0 release; the final production audit on 2026-12-19
  passed 381 unit tests and 120 browser tests in 4.8 minutes; details are in
  [RELEASE.md](RELEASE.md#final-production-audit-2026-12-19)).
  See [RELEASE.md](RELEASE.md#final-production-audit-2026-12-19) for the final audit record and
  `CHANGELOG.md` for the release summary.
- **Install gate:** `npm run test:install` passed; clean core and physics projects installed
  offline from local tarballs, typechecked with `NodeNext` and `Bundler`, built, and rendered in
  Chrome on WebGPU and WebGL2.

## Known limits

1. **Repository demo, not an npm export.** The showcase page and its 18 MB of CC0 assets live in
   `demo/` in the repository; the npm package ships the engine and the license manifest, not the
   showcase page. The install gate verifies a separate clean app that imports the package.
2. **Low-poly world style.** The landscape uses the existing World module: cone trees, box
   rocks, a 96 m island with 16 sectors of 24 m, and a stylized water shader whose grazing-angle
   reflection bands are visible. Phase 10 did not change the World module.
3. **Limited primitive set for scene objects.** Scene objects support box, sphere, and plane
   geometry only; world instancing/batching supports box, sphere, cylinder, and cone. The
   shuttle, reactor, and sailboat are therefore generated GLB assets; the rest is boxes, spheres,
   and planes.
4. **Glass is single-surface transmission.** The clear glass orb uses physical transmission in a
   dark studio environment. It shows refracted light strips and reflections but does not refract
   the other orbs, and reads darker than clear glass in daylight. The studio environment is a
   built-in preset.
5. **Interior and bay detail are illustrative.** Furniture and textures are real CC0 1k assets,
   but the room shell, window view, art, cushions, planter, crates, consoles, and architecture are
   procedural approximations. The window view is a gradient sky card with flat hill and treeline
   planes, not an outdoor render.
6. **Custom orbit camera.** Drag and wheel orbit is implemented in `demo/scenes/orbit.ts` without
   collision detection; the camera can pass through walls or terrain within its radius and
   elevation limits. The demo does not include pan, touch pinch zoom, or camera inertia.
7. **Fixed capture resolution and pixel ratio.** Live and capture modes use a pixel ratio of 1
   for predictable cost and exact 1280 × 720 output. On HiDPI displays the live view is softer
   than a device-pixel-ratio-scaled canvas, and capture has no supersampling option.
8. **Pure capture freezes time-dependent effects.** In pure capture mode rain, snow, and storm
   precipitation are frozen at shader time 0, so the image shows a static moment. Live mode
   animates precipitation and weather transitions.
9. **Button-entered capture is session-repeatable.** Entering capture from the page freezes the
   clock at entry: repeated captures in the same session return byte-identical data URLs, but
   shader-time noise (fog grain, precipitation phase) can differ across fresh sessions. Use
   `?capture=1` for the same image across loads (usually byte-identical; rare GPU rounding can
   change a pixel by one 8-bit level).
10. **Backend and driver differences.** WebGPU and WebGL2 produce different pixels for the same
    frame, and different GPUs, browsers, or drivers can change filtering and floating-point
    results. GPU rounding can change a pixel by one 8-bit level between fresh loads under
    different load; this is usually one or two pixels, and one 1.0.0 audit run differed on 85
    WebGL2 pixels by one level. The automated test allows at most two such pixels and was not
    relaxed; repeatability is defined within the same browser, backend, and GPU.
11. **1k assets only.** All Poly Haven assets were downloaded at the 1k resolution tier to keep
    the demo payload around 18 MB; there is no 2k/4k texture tier.
12. **Engine statistics with an active pipeline.** When post-processing is active, the engine's
    renderer statistics count only the final fullscreen pass. The showcase shows scene content
    counts and world sector data instead of draw-call totals; the `stats` field in the snapshot
    still carries the engine values.
13. **Landscape weather is coarse.** Weather is one of six presets with a global 0.8 s live
    transition; there is no local rain shadow, accumulation, wind slider, or forecast control.
