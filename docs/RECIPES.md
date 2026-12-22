# Nexus3D Recipes

These recipes are task-focused excerpts from the compiled files in [`docs/examples/`](examples/). Each TypeScript block names its source file in the first comment. The repository tests check that every marked block is still present in that file, so a recipe cannot drift from the code that type-checks.

For the full, runnable app, see [Complete working app in AI_USAGE.md](../AI_USAGE.md#complete-working-app) and [`docs/examples/guide-app/`](examples/guide-app/). For every export and default, see [API.md](API.md). For failure handling, see [ERRORS.md](ERRORS.md).

## 1. Boot an engine, draw, and dispose

The engine needs a canvas with a visible size. Create a scene, add a camera before rendering, and use `start()` for the loop or `renderFrame(dt)` for manual control.

```ts
// docs/examples/minimal.ts excerpt lines 18-30
export async function startMinimalApp(canvas: HTMLCanvasElement | string): Promise<Nexus> {
  const backendPreference: BackendPreference = 'auto';
  const options: NexusOptions = {
    canvas,
    backend: backendPreference,
    autoResize: true,
    pixelRatio: 1,
    antialias: true,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1,
  };
  const nx = await createNexus(options);
```

Stop and release everything with:

```ts
// docs/examples/minimal.ts excerpt lines 78-83
export function stepAndDispose(nx: Nexus): Promise<void> {
  nx.renderFrame(1 / 60);
  nx.resize();
  nx.stop();
  return nx.dispose();
}
```

Full file: [minimal.ts](examples/minimal.ts).

## 2. Build a scene with camera, lights, objects, and particles

The first camera becomes active automatically. Use `setActive()` to switch cameras. Lights and objects return handles with chainable setters. A disposed handle is removed from the scene and lowers `scene.resourceCount`.

```ts
// docs/examples/scene.ts excerpt lines 54-68
  const cameras: CameraManagerApi = scene.cameras;
  const position: Vec3 = [4, 3, 6];
  const lookAt: Vec3 = [0, 1, 0];
  const cameraOptions: CameraOptions = {
    name: 'Main',
    fov: 45,
    near: 0.1,
    far: 500,
    position,
    lookAt,
  };
  const camera: NexusCamera = cameras.add(cameraOptions);
  cameras.setActive(camera);
  camera.setPosition(0, 2, 7).lookAt(0, 1, 0).setFov(40).setNear(0.2).setFar(600);
  console.log(cameras.list().length, camera.fov, camera.aspect);
```

Objects accept geometry options and either material options or a material handle:

```ts
// docs/examples/scene.ts excerpt lines 142-164
  const geometry: GeometryOptions = { type: 'box', width: 1, height: 1, depth: 1 };
  const objectOptions: ObjectOptions = {
    name: 'Cube',
    geometry,
    material: { preset: 'plastic', color: '#4f8cff' },
    position: [1, 0.5, 0],
    rotation: [0, 30, 0],
    scale: 1,
    castShadow: true,
    receiveShadow: true,
    visible: true,
  };
  const objects: ObjectManagerApi = scene.objects;
  const cube: NexusObject = objects.add(objectOptions);
  cube
    .setPosition(1, 0.5, 0)
    .setRotation(0, 30, 0)
    .setScale(1, 1, 1)
    .setVisible(true)
    .setMaterial({ preset: 'metal' });
  const materialHandle = nx.materials.create({ name: 'Cube handle', color: '#ff7a59' });
  cube.setMaterial(materialHandle);
  console.log(objects.list().length, cube.material?.id);
```

Add atmosphere with the instanced particle path or its Points fallback:

```ts
// docs/examples/scene.ts excerpt lines 166-188
  const blending: ParticleBlending = 'additive';
  const particleOptions: ParticleOptions = {
    name: 'Dust',
    count: 400,
    position: [0, 0.3, 0],
    color: '#9fd4ff',
    size: 0.08,
    speed: 0.45,
    spread: 2.4,
    height: 2.8,
    opacity: 0.85,
    blending,
    fallback: false,
  };
  const particleManager: ParticleManagerApi = scene.particles;
  const dust: NexusParticles = particleManager.add(particleOptions);
  dust
    .setEnabled(true)
    .setFallback(true)
    .setPosition(0, 0.5, 0)
    .setOpacity(0.6);
  console.log(dust.id, dust.name, dust.count, dust.enabled, dust.fallbackActive, particleManager.list().length);
  dust.dispose();
```

Full file: [scene.ts](examples/scene.ts).

## 3. Make procedural and loaded textures, materials, and custom materials

Textures are handles owned by `nx.textures`. Materials are handles owned by `nx.materials`. Use map slots for color and data maps; do not dispose a texture while a live material uses it.

```ts
// docs/examples/materials.ts excerpt lines 28-55
  const textures: TextureManagerApi = nx.textures;
  const pattern: ProceduralTextureType = 'checker';
  const wrap: TextureWrap = 'repeat';
  const textureOptions: ProceduralTextureOptions = {
    type: pattern,
    name: 'Tiles',
    width: 256,
    height: 256,
    cells: 8,
    colorA: '#394456',
    colorB: '#11151d',
    strength: 1,
    repeat: [4, 4],
    offset: [0, 0],
    wrap,
  };
  const tiles: NexusTexture = textures.create(textureOptions);
  const normalMap: NexusTexture = textures.create({ type: 'normal', repeat: [4, 4] });
  const loadOptions: TextureLoadOptions = {
    name: 'Wall albedo',
    repeat: [2, 2],
    offset: [0, 0],
    wrap: 'clamp',
  };
  const wallTexture: NexusTexture = await textures.load('/textures/wall.png', loadOptions);
  const textureSnapshot: TextureManagerSnapshot = textures.snapshot();
  const textureList: readonly NexusTexture[] = textures.list();
  console.log(textureSnapshot.count, textureSnapshot.live, textureSnapshot.procedural, textureSnapshot.loaded, textureList.length);
```

Built-in materials share handles for identical options unless names differ. Custom Three.js or TSL materials use `createCustom()`. Compile results report unsupported classes with a precise `limit`. Release a custom handle with `disposeCustom()`:

```ts
// docs/examples/materials.ts excerpt lines 88-96
  const skin: NexusMaterial = library.create(materialOptions);
  const wall: NexusMaterial = library.create({ name: 'Wall', map: wallTexture, roughness: 0.8 });
  const kind: MaterialKind = skin.type;
  console.log(skin.id, skin.name, kind, skin.preset, skin.custom, skin.disposed, wall.id);

  const threeMaterial = new MeshStandardMaterial({ color: '#ff7a59', roughness: 0.4 });
  const customOptions: CustomMaterialOptions = { name: 'Custom paint' };
  const custom: NexusMaterial = library.createCustom(threeMaterial, customOptions);
  const report: MaterialCompileReport = await library.compile([skin, wall, custom]);
```

```ts
// docs/examples/materials.ts excerpt lines 121-123
  library.disposeCustom(custom);
  console.log(skin.disposed, custom.disposed);
  return report;
```

Full file: [materials.ts](examples/materials.ts).

## 4. Tune post-processing and measure cost

Effects are off by default. Passing an options object enables the effect unless `enabled: false`. `configure()` merges omitted fields, and `measureCost()` restores the pipeline and particles after measuring.

```ts
// docs/examples/pipeline.ts excerpt lines 105-106
  pipeline.configure(options);
  pipeline.configure({ quality: 'medium', bloom: { strength: 0.6 } });
```

```ts
// docs/examples/pipeline.ts excerpt lines 136-140
    frames: 4,
    warmup: 2,
    effects: ['ao', 'ssr', 'gi', 'contactShadows', 'fog', 'bloom', 'dof', 'colorGrading', 'antiAliasing', 'particles'],
  };
  const report: EffectCostReport = await pipeline.measureCost(measureOptions);
```

`measureCost()` resolves with an `EffectCostReport`; each `EffectCost` has `enabledMs`, `costMs`, `fallbackMs`, and `fallbackCostMs`. It needs an active scene with a camera. Full file: [pipeline.ts](examples/pipeline.ts).

## 5. Load a glTF or GLB asset and place an instance

Asset loads report progress and accept an `AbortSignal`. Failed or aborted loads are not cached. Dispose instances before disposing the last asset handle when you want the template freed immediately.

```ts
// docs/examples/assets.ts excerpt lines 31-33
  const asset: NexusAsset = await assets.load('/models/robot.glb', loadOptions);
  const format: AssetFormat = asset.format;
  const stats: AssetStats = asset.stats;
```

```ts
// docs/examples/assets.ts excerpt lines 56-69
  const instantiateOptions: AssetInstantiateOptions = {
    scene,
    name: 'Robot instance',
    position: [0, 1, 0],
    rotation: [0, 30, 0],
    scale: 1.2,
    castShadow: true,
    receiveShadow: true,
    visible: true,
    autoplay: 'Idle',
  };
  const instance: NexusAssetInstance = asset.instantiate(instantiateOptions);
  const animationOptions: AssetAnimationOptions = { loop: 'repeat', speed: 1 };
  instance.playAnimation('Walk', animationOptions);
```

Full file: [assets.ts](examples/assets.ts).

## 6. Animate a procedural clip with events and blending

A clip needs a positive duration from its keys or events. Tracks drive `position`, `rotation` (degrees), `scale`, or `visible`. Use one track per target and property. Players accept one clip at a time with weighted cross-fades.

```ts
// docs/examples/animations.ts excerpt lines 64-76
  const clipOptions: AnimationClipOptions = {
    name: 'spin',
    duration: 2,
    loop,
    tracks: [rotationTrack, visibleTrack],
    events: [event],
  };
  const manager: AnimationManagerApi = nx.animations;
  const clip: NexusAnimationClip = manager.createClip(clipOptions);
  console.log(clip.id, clip.name, clip.duration, clip.trackCount, clip.eventNames, clip.defaultLoop, clip.disposed);

  const playerOptions: AnimationPlayerOptions = { target: assetInstance, name: 'Cube player' };
  const player: NexusAnimationPlayer = manager.createPlayer(playerOptions);
```

Subscribe to `event`, `finished`, `loop`, and `clip` payloads:

```ts
// docs/examples/animations.ts excerpt lines 94-98
  player.on('event', onEvent);
  player.on('finished', onFinished);
  player.on('loop', onLoop);
  player.on('clip', onClip);
  player.off('finished', onFinished);
```

Play, blend, and scrub:

```ts
// docs/examples/animations.ts excerpt lines 100-110
  const playOptions: AnimationPlayOptions = {
    loop: 'repeat',
    speed: 1,
    weight: 1,
    fadeIn: 0.2,
    restart: true,
  };
  player.play(clip, playOptions);
  const crossFadeOptions: AnimationCrossFadeOptions = { loop: 'pingpong', speed: 1.5, weight: 1 };
  player.crossFadeTo(clip, 0.3, crossFadeOptions);
  player.pause().resume().seek(0.25).setSpeed(1.2).setWeight(1).update(1 / 60);
```

Full file: [animations.ts](examples/animations.ts).

## 7. Create a streaming outdoor world

Worlds attach to a scene of the same engine. Use `weather.configure({ type, ... })` to start a blend; there is no `weather.set`. `nx.renderFrame(dt)` advances worlds automatically, or call `world.update(dt)` and `world.advance(seconds)`.

```ts
// docs/examples/world.ts excerpt lines 85-99
  const options: WorldOptions = {
    name: 'Island',
    tier,
    seed: 1337,
    size: 96,
    sky: skyOptions,
    weather: weatherOptions,
    terrain: terrainOptions,
    vegetation: vegetationOptions,
    water: waterOptions,
    streaming: streamingOptions,
    culling: cullingOptions,
  };
  const world: NexusWorld = worlds.create(scene, options);

```

Weather blends without recreating resources:

```ts
// docs/examples/world.ts excerpt lines 132-136
  const weather: WeatherApi = world.weather;
  const weatherType: WeatherType = 'storm';
  weather.configure({ type: weatherType, transitionSeconds: 3, intensity: 1, wind: 1.4 });
  weather.configure({ type: 'cloudy', intensity: 0.6, transitionSeconds: 1 });
  const weatherState: WeatherState = weather.snapshot();
```

Add an occluder with `addOccluder()`. Occluder setters use three numbers:

```ts
// docs/examples/world.ts excerpt lines 280-289
    position: [0, 4, 10],
    size: [24, 16, 2],
    color: '#59606d',
    enabled: true,
  };
  const occluder: NexusOccluder = sectors.addOccluder(occluderOptions);
  occluder.setEnabled(true).setPosition(0, 4, 10).setSize(24, 16, 2);
  const occluderState: OccluderState = occluder.snapshot();
  console.log(occluder.id, occluder.name, occluder.enabled, occluderState.id, occluderState.name, occluderState.position, occluderState.size, occluderState.enabled, sectors.listOccluders().length);
  occluder.dispose();
```

Update and measure after rendering:

```ts
// docs/examples/world.ts excerpt lines 375-379
  world.update(1 / 60);
  world.advance(1, 1 / 60);
  const snapshot: WorldSnapshot = world.snapshot();
  const measurement: WorldMeasurement = world.measure();
  const managerSnapshot: WorldManagerSnapshot = worlds.snapshot();
```

`instancing.add()` and `batching.add()` draw many objects with one draw call each; see [world.ts](examples/world.ts) for both, plus terrain, water, vegetation, streaming, and culling snapshots. Full file: [world.ts](examples/world.ts).

## 8. Add Rapier physics

Import `createPhysics` from `nexus3d/physics` so the core entry stays free of Rapier. Bodies can target a scene object or asset instance. Read state as properties (`body.position`, `collider.friction`) and connect bodies with `physics.addJoint()`.

```ts
// docs/examples/physics.ts excerpt lines 1-1
import { createPhysics } from 'nexus3d/physics';
```

```ts
// docs/examples/physics.ts excerpt lines 29-45
export async function setupPhysics(nx: Nexus, scene: NexusScene): Promise<PhysicsWorldApi> {
  const options: PhysicsOptions = {
    nexus: nx,
    gravity: [0, -9.81, 0],
    fixedStep: 1 / 60,
    maxSubSteps: 8,
    interpolation: true,
    autoUpdate: true,
  };
  const physics: PhysicsWorldApi = await createPhysics(options);

  const groundedType: PhysicsBodyType = 'fixed';
  const groundOptions: PhysicsBodyOptions = { name: 'Ground', type: groundedType, position: [0, 0, 0] };
  const ground: NexusPhysicsBody = physics.addBody(groundOptions);
  const groundShape: PhysicsShape = { type: 'box', halfExtents: [10, 0.5, 10] };
  const groundColliderOptions: PhysicsColliderOptions = { name: 'Ground collider', shape: groundShape };
  const groundCollider: NexusPhysicsCollider = ground.addCollider(groundColliderOptions);
```

Joints use `addJoint()` and chainable configuration methods:

```ts
// docs/examples/physics.ts excerpt lines 191-198
  const joint: NexusPhysicsJoint = physics.addJoint(jointOptions);
  joint
    .setLimits(-0.5, 0.5)
    .configureMotorVelocity(1, 1)
    .configureMotorPosition(0, 10, 1)
    .setContactsEnabled(true);
  console.log(joint.id, joint.name, joint.type, joint.disposed, joint.handle, joint.bodyA, joint.bodyB, ball.joints().length);
  joint.dispose();
```

Queries return public handles; `raycast` and `shapeCast` return the closest hit or `null`:

```ts
// docs/examples/physics.ts excerpt lines 211-216
  const hit: PhysicsRaycastHit | null = physics.raycast([0, 8, 0], [0, -1, 0], rayOptions);
  if (hit !== null) {
    console.log(hit.collider, hit.body, hit.distance, hit.point, hit.normal);
  }
  const hits: PhysicsRaycastHit[] = physics.raycastAll([0, 8, 0], [0, -1, 0], rayOptions);
  console.log(physics.queryPoint([0, 1, 0], queryOptions), physics.queryShape(sphereShape, [0, 1, 0], [0, 0, 0], queryOptions));
```

Full file: [physics.ts](examples/physics.ts).

## 9. Handle errors with a stable code, path, and hint

Every failure from the public API is a `NexusError` (or wraps one in `cause`). Check `isNexusError(error)` and branch on `error.code`. Keep `error.toJSON()` for logs.

```ts
// docs/examples/errors.ts excerpt lines 83-100
export function explainNexusError(error: unknown): string {
  if (isNexusError(error)) {
    const entry = catalog[error.code];
    return `${error.code}: ${error.message}\nPath: ${error.path ?? 'none'}\nHint: ${error.hint ?? entry.fix}\nCause: ${entry.cause}`;
  }
  return error instanceof Error ? error.message : String(error);
}

export function createExampleError(): NexusError {
  const options: NexusErrorOptions = {
    path: 'options.pixelRatio',
    hint: 'Use a value from 0.25 to 4.',
    cause: new RangeError('Pixel ratio must be positive.'),
  };
  return new NexusError('INVALID_OPTION', 'options.pixelRatio must be at least 0.25.', options);
}

export function serializeError(error: NexusError): string {
```

All 19 codes with cause and fix are in [ERRORS.md](ERRORS.md). Full file: [errors.ts](examples/errors.ts).

## 10. Tune performance, LOD, and pools

`nx.performance` enforces budgets, adapts quality and render scale, warms up shaders, and owns object pools. Adaptive mode uses an exponential moving average, a hysteresis band, consecutive-frame counters, a cooldown after each change, and downshift memory that blocks a quick return to a level that failed, so noisy frame times and feedback loops do not cause oscillation. Dynamic resolution acts before adaptive quality.

```ts
// docs/examples/performance.ts excerpt lines 38-66
  const budget: PerformanceBudgetOptions = {
    frameMs: 16.67,
    drawCalls: 400,
    triangles: 500000,
    memoryBytes: 256 * 1024 * 1024,
  };
  const adaptive: AdaptiveQualityOptions = {
    enabled: true,
    targetFrameMs: 16.67,
    minQuality: 'low',
    maxQuality: 'high',
    hysteresis: 0.1,
    downshiftFrames: 30,
    upshiftFrames: 90,
    cooldownFrames: 30,
  };
  const dynamicResolution: DynamicResolutionOptions = {
    enabled: true,
    targetFrameMs: 16.67,
    minScale: 0.5,
    maxScale: 1,
    step: 0.05,
    hysteresis: 0.1,
    downshiftFrames: 20,
    upshiftFrames: 60,
    cooldownFrames: 20,
  };
  const options: PerformanceOptions = { budget, adaptive, dynamicResolution };
  performance.configure(options);
```

Reuse objects with bounded pools and trim memory when needed:

```ts
// docs/examples/performance.ts excerpt lines 87-105
  const poolOptions: PoolOptions<{ x: number; y: number; z: number }> = {
    name: 'vectors',
    create: () => ({ x: 0, y: 0, z: 0 }),
    reset: (item) => {
      item.x = 0;
      item.y = 0;
      item.z = 0;
    },
    maxSize: 256,
    initialSize: 16,
    itemBytes: 24,
  };
  const pools: PoolManagerApi = performance.pools;
  const pool: NexusPool<{ x: number; y: number; z: number }> = pools.create(poolOptions);
  const item = pool.acquire();
  item.x = 3;
  pool.release(item);
  const poolSnapshot: PoolSnapshot = pool.snapshot();
  const poolManagerSnapshot: PoolManagerSnapshot = pools.snapshot();
```

Scene LOD groups switch object visibility by camera distance. Batch LOD levels merge each level into one mesh and switch in `world.update()`:

```ts
// docs/examples/performance.ts excerpt lines 130-157
  const levels: LodLevel[] = [
    { distance: 12, object: near },
    { distance: 30, object: far },
  ];
  const lodOptions: LodOptions = {
    name: 'Tree',
    levels,
    distanceScale: 1,
    hysteresis: 0.1,
    enabled: true,
  };
  const lods: LodManagerApi = scene.lods;
  const lod: NexusLod = lods.add(lodOptions);
  lod.setDistanceScale(1.2).setEnabled(true);
  const lodState: LodState = lod.snapshot();
  console.log(
    lod.id,
    lod.name,
    lod.levelCount,
    lod.activeLevel,
    lod.enabled,
    lodState.lastDistance,
    lods.list().length,
    lods.snapshot().length,
  );
  lod.dispose();
```

```ts
// docs/examples/performance.ts excerpt lines 159-176
  const world = nx.worlds.create(scene, { streaming: { enabled: false } });
  const batchLod: BatchLodLevel = {
    distance: 40,
    parts: [{ geometry: 'box', position: [0, 0, 0] }],
  };
  const batch = world.batching.add({
    name: 'LOD batch',
    parts: [
      { geometry: 'box', position: [-1, 0, 0] },
      { geometry: 'box', position: [1, 0, 0] },
    ],
    lod: [batchLod],
  });
  console.log(batch.levelCount, batch.activeLevel, world.batching.snapshot().lodBatches);
  batch.dispose();
  world.dispose();
```

Warm up materials and pipeline shaders before the first visible frame:

```ts
// docs/examples/performance.ts excerpt lines 178-179
  const warmUpOptions: WarmUpOptions = { frames: 2, materials: true, pipeline: true, scene };
  const report: WarmUpReport = await performance.warmUp(warmUpOptions);
```

`nx.performance.snapshot()` returns budgets, adaptive state, dynamic resolution state, frame statistics, memory, pools, warm-up state, and counters. `trimMemory()` clears asset caches and pool free lists. `resetStats()` clears counters while keeping settings, quality, and scale. Full file: [performance.ts](examples/performance.ts).

## 11. Build the complete app from documentation

1. Install `nexus3d`, `three`, and `@dimforge/rapier3d-compat`.
2. Copy the three files from [Complete working app](../AI_USAGE.md#complete-working-app) into a Vite project: `index.html`, `style.css`, and `main.ts`.
3. Run the Vite dev server or build the project.
4. Confirm the HUD shows `Nexus3D webgpu` or `Nexus3D webgl2` and the frame counter increases.
5. In this repository, run `npm run build:guide` and `npm run preview:guide`, or `npm run verify`.

The compiled app source lives in [`docs/examples/guide-app/`](examples/guide-app/). The browser test `tests/browser/guide-app.spec.ts` loads the built app, waits for `window.__guideApp.ready`, and checks frames, the animated cube time, the falling physics ball, the backend, and an empty error list.

## 12. Integrate external assets, imported rigs, and quality profiles

1. Author or generate a skinned glTF/GLB file in an external DCC tool or converter. Use `scripts/generate-benchmark-character.mjs` as an original-data example.
2. Load it with `await nx.assets.load({ url })`, then call `nx.assets.inspect(asset)` and read `asset.warnings`. Fix or accept warnings for unsupported extensions before integration.
3. Place it with `nx.assets.instantiate(asset, { scene, position })`. For animated rigs, wrap it with `nx.characters.importAsset({ scene, asset, placement })` and drive its clips with `play()`, named layers with `setLayer()`, additive overlays with `setAdditive()`, state changes with `setState()` and `trigger()`, aim with `setLookAt()`, limb placement with `setIk()`, and morph targets with `setMorphTarget()`.
4. Configure texture sampling with `texture.configure({ rotation, anisotropy, repeat })`. Generate realistic surfaces with `nx.textures.createSurface({ type: 'wood', variant: 'walnut' })` or build a full material with `nx.materials.createLayered({ surface: 'metal', variant: 'brushed', ... })`.
5. Register external assets in the library with `nx.library.register()`, check them with `nx.library.validate(id)`, inspect dependencies with `nx.library.dependencies(id, { recursive: true })`, and create instances with `nx.library.build()` or `await nx.library.instantiate()`.
6. Apply a quality profile with `nx.quality.applyProfile('high')`. Use `nx.quality.profiles()` to read the full table. New surface maps scale with the profile, shadow maps are resized, and LOD distances change.
7. Dispose imported characters, instances, and custom library entries, or dispose the engine, which cleans them up in order.

The complete compiled sample is [professional.ts](examples/professional.ts). The visual benchmark at `/benchmark.html` and its browser suite show the whole workflow in one scene.
