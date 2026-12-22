# Nexus3D API Examples

This page collects tested examples for the important public APIs. Every TypeScript block comes from a compiled file in [`docs/examples/`](../examples/); the documentation test checks that each marked block is still an exact excerpt of that file, and the repository typecheck compiles the files under strict settings. Use the linked source file as the full working reference.

For every public export and default, see [API.md](../API.md). For complete task recipes, see [RECIPES.md](../RECIPES.md). For a game starter, see [`game-shell.ts`](../examples/game-shell.ts) and [GAME_INTEGRATION.md](../GAME_INTEGRATION.md).

## Compiled example files

| File | Covers |
| --- | --- |
| [`minimal.ts`](../examples/minimal.ts) | Engine creation, options, one frame, resize, stop, and dispose. |
| [`scene.ts`](../examples/scene.ts) | Scenes, cameras, lights, geometry objects, particles, environment, and object setters. |
| [`materials.ts`](../examples/materials.ts) | Procedural and loaded textures, PBR materials, custom Three.js material handles, and compile reports. |
| [`pipeline.ts`](../examples/pipeline.ts) | Pipeline options, quality, effects, runtime configuration, and cost measurement. |
| [`assets.ts`](../examples/assets.ts) | glTF/GLB loading, load options, asset statistics, instancing, and animation clips. |
| [`animations.ts`](../examples/animations.ts) | Procedural clips, tracks, events, players, blending, and playback options. |
| [`world.ts`](../examples/world.ts) | World options, sky, weather, terrain, vegetation, water, streaming, culling, instancing, and batching. |
| [`performance.ts`](../examples/performance.ts) | Performance budgets, adaptive quality, dynamic resolution, pools, LOD, warm-up, monitoring, and analysis. |
| [`physics.ts`](../examples/physics.ts) | Rapier worlds, bodies, colliders, joints, queries, stepping, and cleanup. |
| [`errors.ts`](../examples/errors.ts) | Complete error catalog data, error creation, serialization, and user-facing explanation. |
| [`capabilities-diagnostics.ts`](../examples/capabilities-diagnostics.ts) | Capability snapshots, device limits, diagnostics, and structured error reports. |
| [`scene-intelligence.ts`](../examples/scene-intelligence.ts) | Scene serialization, validation, inspection, partial changes, and deserialization. |
| [`asset-intelligence.ts`](../examples/asset-intelligence.ts) | Material presets, material validation, lighting presets, and the asset registry. |
| [`fidelity.ts`](../examples/fidelity.ts) | Procedural surfaces, layered materials, modeling presets and builder, characters, creatures, environments, quality validation, asset library, and generation adapters. |
| [`ai-workflow.ts`](../examples/ai-workflow.ts) | End-to-end AI workflow: capabilities, diagnostics, presets, scene document, changes, registry, warm-up, and performance analysis. |
| [`mcp-client.ts`](../examples/mcp-client.ts) | Typed stdio MCP client that spawns `nexus3d mcp`, lists tools, calls tools, and reads a resource. |
| [`game-shell.ts`](../examples/game-shell.ts) | Game starter with lifecycle, live and manual frames, input, optional physics, and cleanup. |
| [`imports.ts`](../examples/imports.ts) | All package import forms. |
| [`guide-app/main.ts`](../examples/guide-app/main.ts) | Complete app built from the documentation. |

## High-fidelity surfaces, models, characters, and environments

```ts
// docs/examples/fidelity.ts excerpt
  // Physical surface maps and a layered material built from them.
  const surfaceOptions: SurfaceOptions = {
    type: 'metal',
    width: 256,
    height: 256,
    seed: 7,
    layers: [{ type: 'rust', opacity: 0.55, threshold: 0.6 }],
  };
  const surface: NexusSurface = nx.textures.createSurface(surfaceOptions);
  const layeredOptions: LayeredMaterialOptions = {
    name: 'Worn painted steel',
    surface: 'metal',
    size: 256,
    seed: 12,
    layers: [{ type: 'paint-chips', color: '#7a2d1d', opacity: 0.6 }],
    base: { type: 'physical', metalness: 0.85, clearcoat: 0.25 },
  };
  const paletteMaterial = nx.materials.createLayered(layeredOptions);
  const parallaxMaterial = nx.materials.create({
    name: 'Parallax surface steel',
    heightMap: surface.heightMap,
    parallaxScale: 0.03,
    envMapIntensity: 1,
    metalness: 0.8,
    roughness: 0.35,
  });
  const palette: ModelMaterialPalette = { accent: paletteMaterial, metal: parallaxMaterial };
```

```ts
// docs/examples/fidelity.ts excerpt
  const desk: NexusModel = nx.modeling.build('desk', presetOptions);
  const deskInstance: NexusModelInstance = desk.instantiate({ scene, position: [1.5, 0, -1.2], rotation: [0, -18, 0] });
  const windowModel: NexusModel = nx.modeling.build('window', { variant: 'sliding', quality: 'high', palette });
  const windowInstance: NexusModelInstance = windowModel.instantiate({ scene, position: [-3.2, 0, -2.4] });
  const vehicleModel: NexusModel = nx.modeling.build('vehicle', { variant: 'van', quality: 'standard', palette });
  const electronicsModel: NexusModel = nx.modeling.build('electronics', { variant: 'workstation', quality: 'high', palette });
  void vehicleModel;
  void electronicsModel;

  // Projected decal: a printed label or procedural stain that clips onto the target surface.
  const decalDesign: DecalDesign = 'label';
  const decals: DecalManagerApi = nx.decals;
  const decalTarget: DecalTarget = deskInstance;
  const decalOptions: DecalOptions = {
    scene,
    target: decalTarget,
    design: decalDesign,
    text: 'NEXUS DESIGN',
    position: [1.45, 0.66, -0.62],
    normal: [0, 0, 1],
    size: [0.22, 0.055],
    depth: 0.6,
  };
  const decal: NexusDecal = decals.add(decalOptions);
  const decalSnapshot: DecalManagerSnapshot = decals.snapshot();
  console.log(decal.triangles, decalSnapshot.decals);
  void decalTarget;

  // Interior built from modular walls, floor, ceiling, props, doors, and lights.
  const environmentOptions: EnvironmentBuildOptions = {
    scene,
    preset: 'laboratory',
    quality: 'high',
    lighting: true,
    props: true,
    palette,
    width: 7,
    height: 3.2,
    depth: 7,
  };
  const laboratory: NexusEnvironment = nx.environments.build(environmentOptions);
  const environmentStats: EnvironmentStats = laboratory.stats;
```

```ts
// docs/examples/fidelity.ts excerpt
  // Skinned humanoid character with a state machine.
  const characterOptions: CharacterOptions = {
    scene,
    preset: 'scout',
    build: 'athletic',
    placement: { position: [0.2, 0, 0.7], rotation: [0, 150, 0] },
  };
  const character: NexusCharacter = nx.characters.createCharacter(characterOptions);
  const idleState: CharacterStateDefinition = { clip: 'idle', loop: 'repeat' };
  const walkState: CharacterStateDefinition = { clip: 'walk', loop: 'repeat' };
  const walkTransition: CharacterTransitionDefinition = { from: 'idle', to: 'walk', trigger: 'move', durationSeconds: 0.25 };
  const machine: CharacterStateMachineOptions = {
    initial: 'idle',
    states: { idle: idleState, walk: walkState },
    transitions: [walkTransition],
  };
  character.setStateMachine(machine);
  const playOptions: CharacterPlayOptions = { loop: 'repeat', speed: 1, weight: 1, fadeSeconds: 0.2 };
  character.play('idle', playOptions);
```

```ts
// docs/examples/fidelity.ts excerpt
  // Asset quality report with measurable issues and visual review guidance.
  const qualityOptions: AssetQualityOptions = {
    scene,
    category: 'environment',
    maxTriangles: 1_500_000,
    maxDrawCalls: 650,
    maxTextureSize: 2048,
  };
  const validator: QualityValidatorApi = nx.quality;
  const report: QualityReport = validator.validate(qualityOptions);
```

```ts
// docs/examples/fidelity.ts excerpt
  const generation: GenerationManagerApi = nx.generation;
  generation.register(externalAdapter);
  const adapterInfo: readonly GenerationAdapterInfo[] = generation.adapters();
  const taskKind: GenerationTaskKind = 'procedural-asset';
  const generated: GeneratedAsset = await generation.generate('local-library', {
    kind: taskKind,
    prompt: 'industrial machine with pipes',
    variant: 'tower',
  });
  const importOptions: GenerationImportOptions = { scene, position: [-2.4, 0, 0.9], rotation: [0, 35, 0], scale: 1 };
  const importResult: GenerationImportResult = await generation.importAsset(generated, importOptions);
```

See [`fidelity.ts`](../examples/fidelity.ts) and [API.md](../API.md#high-fidelity-modeling-characters-surfaces-and-environments). The asset library is documented in [API.md](../API.md#reusable-asset-library) and generation adapters in [API.md](../API.md#generation-adapter-interface).

## Boot the engine, render, and dispose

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

```ts
// docs/examples/minimal.ts excerpt lines 78-83
export function stepAndDispose(nx: Nexus): Promise<void> {
  nx.renderFrame(1 / 60);
  nx.resize();
  nx.stop();
  return nx.dispose();
}
```

See [`minimal.ts`](../examples/minimal.ts) and [API.md](../API.md#core-engine).

## Scenes, cameras, lights, objects, and particles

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

See [`scene.ts`](../examples/scene.ts) for lights, particles, environment, and the full setup.

## Textures, materials, and shaders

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

For TSL `NodeMaterial` custom shaders, the GLSL limitation, compile cache, and warm-up, see [SHADERS.md](../SHADERS.md). For custom material handles and presets, see [`materials.ts`](../examples/materials.ts).

## Capabilities and diagnostics

```ts
// excerpt: docs/examples/capabilities-diagnostics.ts
  const snapshot: CapabilitiesSnapshot = capabilities.snapshot();
  const webgpuStatus: CapabilityStatus = snapshot.backends.webgpu.status;
  const firstRestriction: Capability | undefined = snapshot.restrictions[0];
  const limits: DeviceLimitsSnapshot = snapshot.deviceLimits;
```

See [`capabilities-diagnostics.ts`](../examples/capabilities-diagnostics.ts) for diagnostic history, `diagnoseError()`, and `nx.diagnostics.explain()`.

## Scene intelligence

```ts
// docs/examples/scene-intelligence.ts excerpt
  const document: SceneDocument = scene.serialize();
  const environmentDoc: SceneEnvironmentDocument | null = document.environment;
  const renderingDoc: SceneRenderingDocument = document.rendering;
  const resources: SceneResourcesDocument = document.resources;
```

```ts
// docs/examples/scene-intelligence.ts excerpt
  const validateOptions: SceneValidateOptions = {};
  const report: SceneValidationReport = validateSceneDocument(document, validateOptions);
  const issue: SceneValidationIssue | undefined = report.issues[0];
  const issueCode: SceneValidationIssueCode | undefined = issue?.code;
  const severity: SceneValidationIssueSeverity | undefined = issue?.severity;
```

See [`scene-intelligence.ts`](../examples/scene-intelligence.ts) for inspection, `scene.apply()`, and `nx.scenes.deserialize()`.

## Asset intelligence

```ts
// docs/examples/asset-intelligence.ts excerpt
  const registry: AssetRegistryApi = nx.registry;
  const snapshot: RegistrySnapshot = registry.snapshot();
  const counts: RegistryCounts = snapshot.counts;
  const entry: RegistryAsset | undefined = snapshot.entries.find((item) => item.kind === 'material');
```

```ts
// docs/examples/asset-intelligence.ts excerpt
  const materialReport: MaterialValidationReport = nx.materials.validate({ preset: 'rusty-metal' });
  const materialIssue: MaterialValidationIssue | undefined = materialReport.issues[0];
  const materialIssueCode: MaterialValidationIssueCode | undefined = materialIssue?.code;
```

See [`asset-intelligence.ts`](../examples/asset-intelligence.ts) for presets, lighting presets, dependencies, and registry validation.

## Render pipeline

See [`pipeline.ts`](../examples/pipeline.ts) for `nx.pipeline.configure()` with bloom, vignette, ambient occlusion, screen-space reflections, global illumination, volumetric fog, depth of field, color grading, anti-aliasing, `snapshot()`, and `measureCost()`. The effect options and defaults are in [API.md](../API.md#render-pipeline).

## Assets and animations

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

## Outdoor worlds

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

```ts
// docs/examples/world.ts excerpt lines 132-136
  const weather: WeatherApi = world.weather;
  const weatherType: WeatherType = 'storm';
  weather.configure({ type: weatherType, transitionSeconds: 3, intensity: 1, wind: 1.4 });
  weather.configure({ type: 'cloudy', intensity: 0.6, transitionSeconds: 1 });
  const weatherState: WeatherState = weather.snapshot();
```

## Performance and LOD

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

```ts
// docs/examples/performance.ts excerpt lines 178-179
  const warmUpOptions: WarmUpOptions = { frames: 2, materials: true, pipeline: true, scene };
  const report: WarmUpReport = await performance.warmUp(warmUpOptions);
```

```ts
// docs/examples/performance.ts excerpt
  const monitorOptions: PerformanceMonitorOptions = { scene };
  const monitor: PerformanceMonitorSnapshot = performance.monitor(monitorOptions);
  const monitorFrame: PerformanceMonitorFrame = monitor.frame;
  const monitorScene: PerformanceMonitorScene = monitor.scene;
  const monitorRendering: PerformanceMonitorRendering = monitor.rendering;
  const monitorMemory: PerformanceMonitorMemory = monitor.memory;
  const gpuTiming: PerformanceGpuTimingSnapshot = monitor.gpuTiming;
  const metric: PerformanceMetric = monitorFrame.averageMs;
  const metricKind: PerformanceMetricKind = metric.kind;
```

See [`performance.ts`](../examples/performance.ts) for pools, scene LOD, batch LOD, thresholds, analysis, and GPU timing samples.

## Physics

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

## Errors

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

## End-to-end AI workflow

```ts
// docs/examples/ai-workflow.ts excerpt
  // 1. Discover runtime capabilities before building content.
  const capabilities: CapabilitiesSnapshot = nx.capabilities.snapshot();
```

```ts
// docs/examples/ai-workflow.ts excerpt
  // 4. Serialize, validate, and change the live scene atomically.
  const document: SceneDocument = scene.serialize();
  const validation: SceneValidationReport = validateSceneDocument(document);
```

See [`ai-workflow.ts`](../examples/ai-workflow.ts) for the full workflow and [`mcp-client.ts`](../examples/mcp-client.ts) for an MCP client that needs no SDK.

## Game starter

[`game-shell.ts`](../examples/game-shell.ts) is the compiled starter for independent games. Its full source is embedded in [GAME_INTEGRATION.md](../GAME_INTEGRATION.md#15-complete-compiled-shell). It covers the engine boundary, live and manual stepping, input, optional physics, an optional animated glTF prop, a formatted error, and idempotent disposal.

## Customizing and checking examples

- Copy a file from `docs/examples/` into your project and change names, values, and counts. Keep the imports from `nexus3d` and `nexus3d/physics`.
- Run `npm run typecheck` in this repository after changing an example. It compiles `docs/examples/` with the strict project settings.
- The browser test [`tests/browser/ai-workflow.spec.ts`](../../tests/browser/ai-workflow.spec.ts) executes `ai-workflow.ts` in Chrome through [`demo/ai-workflow-fixture.html`](../../demo/ai-workflow-fixture.html) on WebGPU when available and on WebGL2 with WebGPU unavailable. It checks the `NO_ACTIVE_CAMERA` diagnostic, document validation, applied scene changes, inspection, registry report, warm-up, monitor, analysis, and disposal.
- If you quote an example in documentation, add a marker such as `// docs/examples/minimal.ts excerpt lines 18-30` and run `npm test`; the docs test fails when a marked block no longer matches the compiled file.
- For defaults and complete option tables, always use [API.md](../API.md) or [`nexus3d-api.json`](../../nexus3d-api.json).
