# Nexus3D API Reference

This reference documents every public export of `nexus3d` and `nexus3d/physics` for version 1.0.0. Every export in the index has a short description and a link to a compiled TypeScript example under [`docs/examples/`](examples/). The examples are part of the TypeScript project, so they fail type checking if an API changes.

- [AI usage guide](../AI_USAGE.md) for agents and new projects.
- [AI guide](ai/AI_GUIDE.md) for architecture, runtime flow, backends, and the AI documentation map.
- [AI rules](ai/AI_RULES.md) and [AI workflow](ai/AI_WORKFLOW.md) for mandatory rules and the end-to-end build workflow.
- [API examples](ai/API_EXAMPLES.md) for tested examples tied to compiled files.
- [Project integration](ai/PROJECT_INTEGRATION.md), [scene format](ai/SCENE_FORMAT.md), [diagnostics](ai/DIAGNOSTICS.md), [performance guide](ai/PERFORMANCE_GUIDE.md), and [MCP integration](ai/MCP_INTEGRATION.md) for the remaining AI documentation set.
- [Game integration guide](GAME_INTEGRATION.md) for adding Nexus3D to a game project.
- [Recipes](RECIPES.md) for complete task-focused examples.
- [Error catalog](ERRORS.md) for every error code, cause, and fix.
- [Known limitations](LIMITATIONS.md) for the supported scope and limits.
- [Guide app](examples/guide-app/main.ts) is a complete app built from this documentation.

## Import paths and conventions

```ts
// docs/examples/imports.ts (full file)
import { createNexus, NexusError, isNexusError } from 'nexus3d';
import type { NexusErrorCode, NexusOptions } from 'nexus3d';
import { createPhysics } from 'nexus3d/physics';
import type { PhysicsWorldApi } from 'nexus3d/physics';

export { createNexus, NexusError, isNexusError, createPhysics };
export type { NexusErrorCode, NexusOptions, PhysicsWorldApi };
```

- `nexus3d` exports the engine, scenes, materials, assets, animations, worlds, and errors. It never imports Rapier at runtime or in its browser bundle. The `@types/three` dependency declares a Rapier package dependency, so npm can install Rapier code into `node_modules` even when an app does not import `nexus3d/physics`. See [LIMITATIONS.md](LIMITATIONS.md).
- `nexus3d/physics` exports the optional Rapier adapter. Install `@dimforge/rapier3d-compat` to use it.
- `Vec3` values are `[x, y, z]` arrays. Positions are world units. Euler rotations are degrees unless a field says radians; angular velocity is radians per second.
- Colors accept `#rrggbb`, `rrggbb` (six hex digits), or a 24-bit integer such as `0x4f8cff`.
- Chainable methods return `this` or the owning handle. `void` methods return nothing.
- Every handle exposes `id` and most expose `name`. A disposed handle throws `NexusError` with code `DISPOSED`; a disposed scene throws `SCENE_DISPOSED`.
- Invalid arguments throw `NexusError` with code `INVALID_OPTION`, a full `path` (for example `options.pixelRatio`), a message that includes the path, and a `hint` that names the fix. Numeric range errors also report the received value.

## Export index

The tables below list every public export by module area. All names are exported from `nexus3d` unless the row is in the Physics section (`nexus3d/physics`).

### Core engine

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `createNexus` | function | Creates a Nexus3D engine. The promise resolves after the graphics backend is ready. If WebGPU is not available and `backend` is `auto`, the engine uses WebGL2 and reports the fallback through `fallbackReason` and the `backendfallback` event. | [minimal.ts](examples/minimal.ts) |
| `Nexus` | class | The public engine handle. Create one with createNexus. | [minimal.ts](examples/minimal.ts) |
| `Backend` | type | Graphics backend selected at runtime. | [minimal.ts](examples/minimal.ts) |
| `BackendPreference` | type | Backend preference for engine creation. | [minimal.ts](examples/minimal.ts) |
| `ColorInput` | type | A color as a hex string or a 24-bit integer. | [minimal.ts](examples/minimal.ts) |
| `NexusEventMap` | interface | Events emitted by a Nexus3D engine. | [minimal.ts](examples/minimal.ts) |
| `NexusOptions` | interface | Options for createNexus. | [minimal.ts](examples/minimal.ts) |
| `NexusStats` | interface | A snapshot of rendering statistics. | [minimal.ts](examples/minimal.ts) |
| `StatsApi` | interface | The public statistics surface. | [minimal.ts](examples/minimal.ts) |
| `ToneMappingApi` | interface | Runtime tone mapping controls at `nx.toneMapping`. | [minimal.ts](examples/minimal.ts) |
| `ToneMappingMode` | type | Tone mapping modes supported by the renderer. | [minimal.ts](examples/minimal.ts) |
| `ToneMappingOptions` | interface | Partial runtime update for tone mapping. | [minimal.ts](examples/minimal.ts) |
| `ToneMappingState` | interface | Current tone mapping settings returned by `nx.toneMapping.snapshot()`. | [minimal.ts](examples/minimal.ts) |
| `Vec3` | type | A three-component vector. | [minimal.ts](examples/minimal.ts) |

### Errors

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `NexusError` | class | An error with a stable code, a path, and a suggested fix. | [errors.ts](examples/errors.ts) |
| `isNexusError` | function | True when `error` is a NexusError from any Nexus3D module. | [errors.ts](examples/errors.ts) |
| `NexusErrorCode` | type | Stable error codes for the public API. | [errors.ts](examples/errors.ts) |
| `NexusErrorOptions` | interface | Optional fields for a NexusError. | [errors.ts](examples/errors.ts) |

### Scenes, cameras, lights, objects, particles, environment

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `AmbientLightOptions` | interface | Options for a uniform ambient light. | [scene.ts](examples/scene.ts) |
| `CameraManagerApi` | interface | Scene camera collection at `scene.cameras`. | [scene.ts](examples/scene.ts) |
| `CameraOptions` | interface | Options for `scene.cameras.add()`. | [scene.ts](examples/scene.ts) |
| `DirectionalLightOptions` | interface | Options for a directional light, such as the sun. | [scene.ts](examples/scene.ts) |
| `GeometryOptions` | type | Geometry kinds supported by the engine. | [scene.ts](examples/scene.ts) |
| `HemisphereLightOptions` | interface | Options for a hemisphere light with sky and ground colors. | [scene.ts](examples/scene.ts) |
| `LightBaseOptions` | interface | Fields shared by every light type. | [scene.ts](examples/scene.ts) |
| `LightManagerApi` | interface | Scene light collection at `scene.lights`. | [scene.ts](examples/scene.ts) |
| `LightOptions` | type | Union of options for every supported light type. | [scene.ts](examples/scene.ts) |
| `LightType` | type | Light type names accepted by `scene.lights.add()`. | [scene.ts](examples/scene.ts) |
| `LodLevel` | interface | One level of detail for a scene object. | [performance.ts](examples/performance.ts) |
| `LodManagerApi` | interface | LOD collection at `scene.lods`. | [performance.ts](examples/performance.ts) |
| `LodOptions` | interface | Options for `scene.lods.add()`. | [performance.ts](examples/performance.ts) |
| `LodState` | interface | Snapshot of one LOD group. | [performance.ts](examples/performance.ts) |
| `NexusCamera` | interface | A public handle for one camera. | [scene.ts](examples/scene.ts) |
| `NexusLod` | interface | A distance-based level-of-detail group. | [performance.ts](examples/performance.ts) |
| `NexusLight` | interface | A public handle for one light. | [scene.ts](examples/scene.ts) |
| `NexusObject` | interface | A public handle for one scene object. | [scene.ts](examples/scene.ts) |
| `NexusScene` | interface | A public scene handle. | [scene.ts](examples/scene.ts) |
| `ObjectManagerApi` | interface | Scene object collection at `scene.objects`. | [scene.ts](examples/scene.ts) |
| `ObjectOptions` | interface | Options for `scene.objects.add()`. | [scene.ts](examples/scene.ts) |
| `PointLightOptions` | interface | Options for a point light. | [scene.ts](examples/scene.ts) |
| `SceneManagerApi` | interface | Scene collection at `nx.scenes`. | [scene.ts](examples/scene.ts) |
| `SceneOptions` | interface | Options for `nx.scenes.create()`. | [scene.ts](examples/scene.ts) |
| `SpotLightOptions` | interface | Options for a spot light. | [scene.ts](examples/scene.ts) |
| `EnvironmentOptions` | interface | Options for scene environment lighting. | [scene.ts](examples/scene.ts) |
| `EnvironmentPreset` | type | Built-in procedural lighting environments. | [scene.ts](examples/scene.ts) |
| `EnvironmentState` | interface | Current scene environment settings returned by `scene.environment`. | [scene.ts](examples/scene.ts) |
| `NexusParticles` | interface | A public handle for one particle system. | [scene.ts](examples/scene.ts) |
| `ParticleBlending` | type | Blend modes for particle sprites. | [scene.ts](examples/scene.ts) |
| `ParticleManagerApi` | interface | Scene particle systems. | [scene.ts](examples/scene.ts) |
| `ParticleOptions` | interface | Options for ParticleManagerApi.add. | [scene.ts](examples/scene.ts) |

### Scene intelligence

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `validateSceneDocument` | function | Validates a scene document and returns errors and warnings without throwing for document content. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneDocument` | interface | Versioned JSON scene document produced by scene.serialize and accepted by nx.scenes.deserialize. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneEnvironmentDocument` | interface | Lighting environment section of a scene document. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneRenderingDocument` | interface | Rendering settings captured with a scene document. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneResourcesDocument` | interface | Resource table of a scene document. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneTextureDocument` | interface | One texture resource of a scene document. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneMaterialDocument` | interface | One material resource of a scene document. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneAssetDocument` | interface | One asset resource referenced by scene instances. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneCameraDocument` | interface | Camera entry of a scene document. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneLightDocument` | interface | Light entry of a scene document. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneObjectDocument` | interface | Geometry object entry of a scene document. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneParticleDocument` | interface | Particle system entry of a scene document. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneLodLevelDocument` | interface | One level of a LOD group document entry. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneLodDocument` | interface | LOD group entry of a scene document. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneInstanceDocument` | interface | Asset instance entry of a scene document. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneValidateOptions` | interface | Options for validateSceneDocument and nx.scenes.validate. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneDeserializeOptions` | interface | Options for nx.scenes.deserialize. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneValidationIssueSeverity` | type | Severity of one scene validation issue. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneValidationIssueCode` | type | Stable issue codes returned by scene validation and inspection. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneValidationIssue` | interface | One validation or inspection finding. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneValidationReport` | interface | Result of validating a scene document or a live scene. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneDependencyKind` | type | Kind of a scene dependency edge. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneDependency` | interface | One reference edge between scene entries and resources. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneInspectedCamera` | interface | Camera entry of scene.inspect with active state. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneInspectedObject` | interface | Object entry of scene.inspect with resolved material and LOD details. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneInspectionSummary` | interface | Counts of top-level scene entries. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneInspection` | interface | Read-only analysis of one scene returned by scene.inspect. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneObjectUpdate` | interface | Partial update for one scene object. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneObjectMaterialReplacement` | interface | Material replacement for one scene object. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneObjectDuplicate` | interface | Duplicate operation for one scene object. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneObjectChanges` | interface | Object changes for scene.apply. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneLightUpdate` | interface | Partial update for one scene light. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneLightChanges` | interface | Light changes for scene.apply. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneCameraUpdate` | interface | Partial update for one scene camera. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneCameraChanges` | interface | Camera changes for scene.apply. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneRenderingChanges` | interface | Rendering changes for scene.apply. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneChanges` | interface | Partial scene changes applied atomically by scene.apply. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneDuplicatedObject` | interface | One duplicated object entry in a modification report. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneObjectModificationSummary` | interface | Object part of SceneModificationReport. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneLightModificationSummary` | interface | Light part of SceneModificationReport. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneCameraModificationSummary` | interface | Camera part of SceneModificationReport. | [scene-intelligence.ts](examples/scene-intelligence.ts) |
| `SceneModificationReport` | interface | Report returned by scene.apply. | [scene-intelligence.ts](examples/scene-intelligence.ts) |

### Asset intelligence

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `AssetRegistryApi` | interface | Central asset registry surface at `nx.registry`. Read-only and safe after engine disposal. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `RegistryAsset` | interface | One asset entry in the central registry. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `RegistryAssetKind` | type | Category of a central asset registry entry. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `RegistryAssetSource` | type | Origin of a registry asset: live runtime resource or built-in catalog definition. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `RegistryAssetStatus` | type | Lifecycle or load status of a registry asset. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `RegistryCounts` | interface | Counts of registry entries by kind and status. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `RegistryDependency` | interface | One reference from a registry asset to another asset. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `RegistryMetadata` | type | Read-only metadata map of one registry asset. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `RegistryMetadataValue` | type | Scalar or list metadata value stored on a registry entry. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `RegistrySnapshot` | interface | Snapshot of the central asset registry returned by `nx.registry.snapshot()`. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `ResourceValidationIssue` | interface | One finding of `nx.registry.validate()`. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `ResourceValidationIssueCode` | type | Stable issue code returned by `nx.registry.validate()`. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `ResourceValidationReport` | interface | Result of `nx.registry.validate()`. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `MaterialPresetInfo` | interface | Human-readable description of one built-in material preset. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `MaterialValidationIssue` | interface | One finding of `nx.materials.validate()`. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `MaterialValidationIssueCode` | type | Stable issue code returned by `nx.materials.validate()`. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `MaterialValidationReport` | interface | Result of `nx.materials.validate()`. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `LIGHTING_PRESETS` | const | Frozen built-in lighting presets with environment settings, light options, and tags. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `getLightingPreset` | function | Returns one built-in lighting preset by name and rejects unknown names. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `applyLightingPreset` | function | Applies a lighting preset's lights and environment to a scene and returns a report. | [professional.ts](examples/professional.ts) |
| `LightingPresetApplyOptions` | interface | Options for applying a lighting preset to a scene. | [professional.ts](examples/professional.ts) |
| `LightingPresetApplyReport` | interface | Result of applying a lighting preset, with added light names. | [professional.ts](examples/professional.ts) |
| `LightingPresetInfo` | interface | One reusable lighting preset made of environment lighting and supported light options. | [asset-intelligence.ts](examples/asset-intelligence.ts) |
| `LightingPresetName` | type | Built-in lighting preset names. | [asset-intelligence.ts](examples/asset-intelligence.ts) |

### Textures and materials

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `ProceduralTextureOptions` | interface | Options for a procedural texture. | [materials.ts](examples/materials.ts) |
| `ProceduralTextureType` | type | Built-in procedural texture patterns. | [materials.ts](examples/materials.ts) |
| `NexusTexture` | interface | A public texture handle. Textures are owned by the engine texture library. | [materials.ts](examples/materials.ts) |
| `TextureLoadOptions` | interface | Options for loading a texture from a URL. | [materials.ts](examples/materials.ts) |
| `TextureManagerApi` | interface | The public texture library surface at `nx.textures`. | [materials.ts](examples/materials.ts) |
| `TextureManagerSnapshot` | interface | Counts of textures in the engine texture library. | [materials.ts](examples/materials.ts) |
| `TextureWrap` | type | How a texture repeats outside the 0..1 range. | [materials.ts](examples/materials.ts) |
| `CustomMaterialOptions` | interface | Options for registering a custom Three.js material. | [materials.ts](examples/materials.ts) |
| `MaterialCompileReport` | interface | Report returned by `nx.materials.compile()`. | [materials.ts](examples/materials.ts) |
| `MaterialCompileResult` | interface | Compile state of one material on the current backend. | [materials.ts](examples/materials.ts) |
| `MaterialCompileStatus` | type | Result status for one material compile attempt. | [materials.ts](examples/materials.ts) |
| `MaterialKind` | type | Material model reported by a material handle, including custom materials. | [materials.ts](examples/materials.ts) |
| `MaterialLibraryApi` | interface | The public material library surface at `nx.materials`. | [materials.ts](examples/materials.ts) |
| `MaterialLibrarySnapshot` | interface | Material library state returned by `nx.materials.snapshot()`. | [materials.ts](examples/materials.ts) |
| `MaterialOptions` | interface | Options for a built-in material. | [materials.ts](examples/materials.ts) |
| `MaterialPreset` | type | Built-in material presets. | [materials.ts](examples/materials.ts) |
| `MaterialSide` | type | Face culling side for a material. | [materials.ts](examples/materials.ts) |
| `MaterialType` | type | Built-in material models. | [materials.ts](examples/materials.ts) |
| `NexusMaterial` | interface | A public material handle. Materials are owned by the engine material library. | [materials.ts](examples/materials.ts) |
| `ShaderCacheSnapshot` | interface | Compile cache counts for the current backend. | [materials.ts](examples/materials.ts) |
| `SubsurfaceOptions` | interface | Cheap translucency settings for the subsurface material model. | [materials.ts](examples/materials.ts) |

### Render pipeline

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `AmbientOcclusionOptions` | interface | Ambient occlusion settings. | [pipeline.ts](examples/pipeline.ts) |
| `AmbientOcclusionState` | interface | Ambient occlusion state returned by PipelineApi.snapshot. | [pipeline.ts](examples/pipeline.ts) |
| `AntiAliasingMode` | type | Anti-aliasing modes. | [pipeline.ts](examples/pipeline.ts) |
| `AntiAliasingOptions` | interface | Anti-aliasing settings applied after tone mapping and color grading. | [pipeline.ts](examples/pipeline.ts) |
| `AntiAliasingState` | interface | Anti-aliasing state returned by PipelineApi.snapshot. | [pipeline.ts](examples/pipeline.ts) |
| `BloomOptions` | interface | Bloom post-processing settings. | [pipeline.ts](examples/pipeline.ts) |
| `BloomState` | interface | Bloom state returned by PipelineApi.snapshot. | [pipeline.ts](examples/pipeline.ts) |
| `ColorGradingOptions` | interface | Color grading settings applied after tone mapping. | [pipeline.ts](examples/pipeline.ts) |
| `ColorGradingState` | interface | Color grading state returned by PipelineApi.snapshot. | [pipeline.ts](examples/pipeline.ts) |
| `ContactShadowsOptions` | interface | Screen-space contact shadow settings. | [pipeline.ts](examples/pipeline.ts) |
| `ContactShadowsState` | interface | Contact shadow state returned by PipelineApi.snapshot. | [pipeline.ts](examples/pipeline.ts) |
| `DepthOfFieldOptions` | interface | Depth of field settings. | [pipeline.ts](examples/pipeline.ts) |
| `DepthOfFieldState` | interface | Depth of field state returned by PipelineApi.snapshot. | [pipeline.ts](examples/pipeline.ts) |
| `EffectCost` | interface | Measured cost for one effect and its fallback. | [pipeline.ts](examples/pipeline.ts) |
| `EffectCostReport` | interface | Result of PipelineApi.measureCost. | [pipeline.ts](examples/pipeline.ts) |
| `EffectName` | type | Post-processing effects that can be measured and toggled at runtime. | [pipeline.ts](examples/pipeline.ts) |
| `GlobalIlluminationOptions` | interface | Optional screen-space global illumination settings. | [pipeline.ts](examples/pipeline.ts) |
| `GlobalIlluminationState` | interface | GI state returned by PipelineApi.snapshot. | [pipeline.ts](examples/pipeline.ts) |
| `MeasureCostOptions` | interface | Options for PipelineApi.measureCost. | [pipeline.ts](examples/pipeline.ts) |
| `PipelineApi` | interface | The public render pipeline surface. | [pipeline.ts](examples/pipeline.ts) |
| `PipelineOptions` | interface | Options for the render pipeline. | [pipeline.ts](examples/pipeline.ts) |
| `PipelineState` | interface | A read-only view of the current pipeline settings. | [pipeline.ts](examples/pipeline.ts) |
| `QualityPreset` | type | Quality preset for the render pipeline. | [pipeline.ts](examples/pipeline.ts) |
| `ScreenSpaceReflectionOptions` | interface | Screen-space reflection settings. | [pipeline.ts](examples/pipeline.ts) |
| `ScreenSpaceReflectionState` | interface | SSR state returned by PipelineApi.snapshot. | [pipeline.ts](examples/pipeline.ts) |
| `VignetteOptions` | interface | Vignette post-processing settings. | [pipeline.ts](examples/pipeline.ts) |
| `VolumetricFogOptions` | interface | Volumetric fog settings. | [pipeline.ts](examples/pipeline.ts) |
| `VolumetricFogState` | interface | Volumetric fog state returned by PipelineApi.snapshot. | [pipeline.ts](examples/pipeline.ts) |

### Assets

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `AssetAnimationOptions` | interface | Options for playing an asset animation clip. | [assets.ts](examples/assets.ts) |
| `AssetDecoderPaths` | interface | Directory layout or explicit files for local decoders. | [assets.ts](examples/assets.ts) |
| `AssetFormat` | type | Container formats recognized by the asset pipeline. | [assets.ts](examples/assets.ts) |
| `AssetInstantiateOptions` | interface | Options for `asset.instantiate()`. | [assets.ts](examples/assets.ts) |
| `AssetLoadOptions` | interface | Options for `nexus.assets.load()`. | [assets.ts](examples/assets.ts) |
| `AssetManagerApi` | interface | The public asset pipeline surface at `nx.assets`. | [assets.ts](examples/assets.ts) |
| `AssetManagerSnapshot` | interface | Counters and live resource totals for `nx.assets.snapshot()`. | [assets.ts](examples/assets.ts) |
| `AssetProgress` | interface | Progress snapshot delivered to `onProgress` while an asset loads. | [assets.ts](examples/assets.ts) |
| `AssetStats` | interface | Static information about a loaded asset template. | [assets.ts](examples/assets.ts) |
| `DecoderPathOption` | type | Local decoder location. A string is a base directory that contains a `draco/` and a `ktx2/` folder. An object sets each folder directly. When omitted, Three.js bundled local decoder files are used. | [assets.ts](examples/assets.ts) |
| `NexusAsset` | interface | A public handle for a loaded asset template. Dispose it when done. | [assets.ts](examples/assets.ts) |
| `NexusAssetInstance` | interface | A public handle for one asset instance placed in a scene. | [assets.ts](examples/assets.ts) |

### Animations

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `AnimationClipChangePayload` | interface | Payload for the `clip` player event. | [animations.ts](examples/animations.ts) |
| `AnimationClipOptions` | interface | Options for `nx.animations.createClip()`. | [animations.ts](examples/animations.ts) |
| `AnimationCrossFadeOptions` | interface | Options for `player.crossFadeTo()`. | [animations.ts](examples/animations.ts) |
| `AnimationEasing` | type | Interpolation between two keyframes. | [animations.ts](examples/animations.ts) |
| `AnimationEventDefinition` | interface | A named event that fires when the playhead crosses its time. | [animations.ts](examples/animations.ts) |
| `AnimationEventPayload` | interface | Payload for the `event` player event. | [animations.ts](examples/animations.ts) |
| `AnimationFinishedPayload` | interface | Payload for the `finished` player event. | [animations.ts](examples/animations.ts) |
| `AnimationKeyframe` | interface | One keyframe of a procedural track. | [animations.ts](examples/animations.ts) |
| `AnimationLoopMode` | type | Playback loop modes. | [animations.ts](examples/animations.ts) |
| `AnimationLoopPayload` | interface | Payload for the `loop` player event. | [animations.ts](examples/animations.ts) |
| `AnimationManagerApi` | interface | The animation surface at `nx.animations`. | [animations.ts](examples/animations.ts) |
| `AnimationManagerSnapshot` | interface | Counters returned by `nx.animations.snapshot()`. | [animations.ts](examples/animations.ts) |
| `AnimationPlayOptions` | interface | Options for `player.play()` and `player.crossFadeTo()`. | [animations.ts](examples/animations.ts) |
| `AnimationPlayerEventMap` | interface | Events emitted by an animation player. | [animations.ts](examples/animations.ts) |
| `AnimationPlayerOptions` | interface | Options for `nx.animations.createPlayer()`. | [animations.ts](examples/animations.ts) |
| `AnimationPlayerSnapshot` | interface | Current state returned by `player.snapshot()`. | [animations.ts](examples/animations.ts) |
| `AnimationProperty` | type | Object properties that a procedural animation track can drive. | [animations.ts](examples/animations.ts) |
| `AnimationTarget` | type | A scene object or asset instance that a procedural track can animate. | [animations.ts](examples/animations.ts) |
| `AnimationTrackOptions` | interface | One procedural track that drives a property of a target. | [animations.ts](examples/animations.ts) |
| `NexusAnimationClip` | interface | A procedural animation clip handle. | [animations.ts](examples/animations.ts) |
| `NexusAnimationPlayer` | interface | A clip playback handle with blending and events. | [animations.ts](examples/animations.ts) |

### Worlds

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `BatchLodLevel` | interface | One additional level of detail for a static batch. | [performance.ts](examples/performance.ts) |
| `BatchOptions` | interface | Options for a static batch. All parts merge into one draw call per level. | [world.ts](examples/world.ts) |
| `BatchPart` | interface | One part of a merged static batch. Rotation values are in degrees. | [world.ts](examples/world.ts) |
| `BatchState` | interface | Snapshot of one static batch. | [world.ts](examples/world.ts) |
| `BatchingApi` | interface | Batching API. | [world.ts](examples/world.ts) |
| `BatchingState` | interface | Aggregate batching counts. | [world.ts](examples/world.ts) |
| `CullingOptions` | interface | Options for culling. | [world.ts](examples/world.ts) |
| `CullingState` | interface | Snapshot of sector culling counts. | [world.ts](examples/world.ts) |
| `InstanceGroupOptions` | interface | Options for an instanced group. One group draws in one draw call. | [world.ts](examples/world.ts) |
| `InstanceGroupState` | interface | Snapshot of one instanced group. | [world.ts](examples/world.ts) |
| `InstanceTransform` | interface | Transform for one instance. Rotation values are in degrees. | [world.ts](examples/world.ts) |
| `InstancingApi` | interface | Instancing API. | [world.ts](examples/world.ts) |
| `InstancingState` | interface | Aggregate instancing counts. | [world.ts](examples/world.ts) |
| `NexusBatch` | interface | One merged static batch in a world. | [world.ts](examples/world.ts) |
| `NexusInstanceGroup` | interface | One instanced group in a world. | [world.ts](examples/world.ts) |
| `NexusOccluder` | interface | A visible opaque box that takes part in occlusion culling. | [world.ts](examples/world.ts) |
| `NexusWorld` | interface | A streaming outdoor world with sky, weather, terrain, water, and sector management. | [world.ts](examples/world.ts) |
| `OccluderOptions` | interface | Options for an opaque culling box. The box is visible and culls sectors behind it. | [world.ts](examples/world.ts) |
| `OccluderState` | interface | Occluder snapshot. | [world.ts](examples/world.ts) |
| `PrecipitationType` | type | Precipitation kind active for a weather state. | [world.ts](examples/world.ts) |
| `SectorCullReason` | type | Description of why a sector is or is not drawn. | [world.ts](examples/world.ts) |
| `SectorInfo` | interface | Per-sector snapshot. | [world.ts](examples/world.ts) |
| `SectorSnapshot` | interface | Snapshot of the sector grid and culling state. | [world.ts](examples/world.ts) |
| `SectorsApi` | interface | Sector configuration, culling, and occluder API. | [world.ts](examples/world.ts) |
| `SkyApi` | interface | Sky configuration API. | [world.ts](examples/world.ts) |
| `SkyOptions` | interface | Options for the sky dome, sun, clouds, and environment lighting. | [world.ts](examples/world.ts) |
| `SkyState` | interface | Snapshot of the current sky and environment lighting. | [world.ts](examples/world.ts) |
| `StreamingApi` | interface | Streaming API. | [world.ts](examples/world.ts) |
| `StreamingOptions` | interface | Options for sector streaming. | [world.ts](examples/world.ts) |
| `StreamingState` | interface | Snapshot of streaming state. | [world.ts](examples/world.ts) |
| `TerrainApi` | interface | Terrain API. Terrain tiles stream with sectors. | [world.ts](examples/world.ts) |
| `TerrainOptions` | interface | Options for procedural terrain shape. | [world.ts](examples/world.ts) |
| `TerrainState` | interface | Terrain configuration and topology snapshot. | [world.ts](examples/world.ts) |
| `VegetationApi` | interface | Vegetation API. | [world.ts](examples/world.ts) |
| `VegetationOptions` | interface | Options for terrain vegetation. | [world.ts](examples/world.ts) |
| `VegetationState` | interface | Vegetation counts for the current camera and tier. | [world.ts](examples/world.ts) |
| `WaterApi` | interface | Water API. | [world.ts](examples/world.ts) |
| `WaterOptions` | interface | Options for the water plane. | [world.ts](examples/world.ts) |
| `WaterState` | interface | Snapshot of the water plane. | [world.ts](examples/world.ts) |
| `WeatherApi` | interface | Weather API. | [world.ts](examples/world.ts) |
| `WeatherOptions` | interface | Options for weather. Changing the weather blends over `transitionSeconds`. | [world.ts](examples/world.ts) |
| `WeatherState` | interface | Snapshot of the weather state and active blend. | [world.ts](examples/world.ts) |
| `WeatherType` | type | Built-in weather states. Weather changes blend without recreating the world. | [world.ts](examples/world.ts) |
| `WorldGeometryKind` | type | Unit geometry shapes used by world instancing and batching. | [world.ts](examples/world.ts) |
| `WorldManagerApi` | interface | Owns outdoor worlds for scenes of one engine. | [world.ts](examples/world.ts) |
| `WorldManagerSnapshot` | interface | Manager snapshot. | [world.ts](examples/world.ts) |
| `WorldMeasurement` | interface | Measurement of a rendered world frame. Read it after `nexus.renderFrame()`. | [world.ts](examples/world.ts) |
| `WorldOptions` | interface | Options for an outdoor world. All fields are optional. | [world.ts](examples/world.ts) |
| `WorldSnapshot` | interface | Full world snapshot. | [world.ts](examples/world.ts) |
| `WorldTier` | type | Supported detail tiers for a NexusWorld. | [world.ts](examples/world.ts) |

### Performance

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `AdaptiveQualityOptions` | interface | Options for adaptive quality. | [performance.ts](examples/performance.ts) |
| `AdaptiveQualityState` | interface | Current adaptive quality settings and counters. | [performance.ts](examples/performance.ts) |
| `DynamicResolutionOptions` | interface | Options for dynamic resolution. | [performance.ts](examples/performance.ts) |
| `DynamicResolutionState` | interface | Current dynamic resolution settings and counters. | [performance.ts](examples/performance.ts) |
| `NexusPool` | interface | A reusable object pool. | [performance.ts](examples/performance.ts) |
| `PerformanceAction` | type | Action taken by the performance manager after a frame sample. | [performance.ts](examples/performance.ts) |
| `PerformanceAnalysisOptions` | interface | Options for `nx.performance.analyze()`. | [performance.ts](examples/performance.ts) |
| `PerformanceAnalysisReport` | interface | Result of `nx.performance.analyze()` with metrics, bottlenecks, and suggestions. | [performance.ts](examples/performance.ts) |
| `PerformanceAnalysisSummary` | interface | Counts and highest severity in a performance analysis report. | [performance.ts](examples/performance.ts) |
| `PerformanceApi` | interface | The public performance surface at `nx.performance`. | [performance.ts](examples/performance.ts) |
| `PerformanceBottleneck` | interface | One detected performance problem with measured evidence. | [performance.ts](examples/performance.ts) |
| `PerformanceBottleneckCode` | type | Stable code of a detected performance bottleneck. | [performance.ts](examples/performance.ts) |
| `PerformanceBottleneckSeverity` | type | Severity of a detected performance bottleneck. | [performance.ts](examples/performance.ts) |
| `PerformanceBudgetOptions` | interface | Frame-time, draw-call, triangle, and memory budget options. | [performance.ts](examples/performance.ts) |
| `PerformanceBudgetState` | interface | Fully resolved performance budget limits. | [performance.ts](examples/performance.ts) |
| `PerformanceBudgetStatus` | interface | Current budget comparison returned by `nx.performance.snapshot()`. | [performance.ts](examples/performance.ts) |
| `PerformanceBudgetValues` | interface | Measured values compared with the performance budget. | [performance.ts](examples/performance.ts) |
| `PerformanceBudgetViolations` | interface | Which budget limits were exceeded on a frame. | [performance.ts](examples/performance.ts) |
| `PerformanceCounters` | interface | Performance counters since the last reset. | [performance.ts](examples/performance.ts) |
| `PerformanceEvidenceValue` | type | A scalar or string-list value in bottleneck evidence. | [performance.ts](examples/performance.ts) |
| `PerformanceFrameStats` | interface | Frame-time statistics collected by the performance manager. | [performance.ts](examples/performance.ts) |
| `PerformanceGpuTimingSnapshot` | interface | State of optional GPU timestamp collection. | [performance.ts](examples/performance.ts) |
| `PerformanceMemoryState` | interface | Memory usage and enforcement counters. | [performance.ts](examples/performance.ts) |
| `PerformanceMetric` | interface | One performance metric with its unit and how the value was obtained. | [performance.ts](examples/performance.ts) |
| `PerformanceMetricKind` | type | How a performance metric value was obtained. | [performance.ts](examples/performance.ts) |
| `PerformanceMonitorFrame` | interface | Frame metrics returned by `nx.performance.monitor()`. | [performance.ts](examples/performance.ts) |
| `PerformanceMonitorMemory` | interface | Memory metrics returned by `nx.performance.monitor()`. | [performance.ts](examples/performance.ts) |
| `PerformanceMonitorOptions` | interface | Options for `nx.performance.monitor()`. | [performance.ts](examples/performance.ts) |
| `PerformanceMonitorRendering` | interface | Renderer and pipeline metrics returned by `nx.performance.monitor()`. | [performance.ts](examples/performance.ts) |
| `PerformanceMonitorScene` | interface | Scene metrics returned by `nx.performance.monitor()`. | [performance.ts](examples/performance.ts) |
| `PerformanceMonitorSnapshot` | interface | Complete monitoring snapshot returned by `nx.performance.monitor()`. | [performance.ts](examples/performance.ts) |
| `PerformanceOptions` | interface | Options for `nx.performance.configure()`. | [performance.ts](examples/performance.ts) |
| `PerformanceState` | interface | Complete performance state returned by `nx.performance.snapshot()`. | [performance.ts](examples/performance.ts) |
| `PerformanceSuggestion` | interface | One actionable optimization suggestion. | [performance.ts](examples/performance.ts) |
| `PerformanceSuggestionCode` | type | Stable code of an optimization suggestion. | [performance.ts](examples/performance.ts) |
| `PerformanceSuggestionPriority` | type | Priority of an optimization suggestion. | [performance.ts](examples/performance.ts) |
| `PerformanceThresholds` | interface | Configurable limits used by `nx.performance.analyze()`. | [performance.ts](examples/performance.ts) |
| `PerformanceThresholdsState` | interface | Fully resolved threshold values returned in an analysis report. | [performance.ts](examples/performance.ts) |
| `PerformanceWarmUpState` | interface | Summary of the last shader warm-up. | [performance.ts](examples/performance.ts) |
| `PoolManagerApi` | interface | Pool collection at `nx.performance.pools`. | [performance.ts](examples/performance.ts) |
| `PoolManagerSnapshot` | interface | Aggregate pool totals returned by `nx.performance.pools.snapshot()`. | [performance.ts](examples/performance.ts) |
| `PoolOptions` | interface | Options for `nx.performance.pools.create()`. | [performance.ts](examples/performance.ts) |
| `PoolSnapshot` | interface | Snapshot of one object pool. | [performance.ts](examples/performance.ts) |
| `WarmUpOptions` | interface | Options for `nx.performance.warmUp()`. | [performance.ts](examples/performance.ts) |
| `WarmUpReport` | interface | Result of `nx.performance.warmUp()`. | [performance.ts](examples/performance.ts) |

### Capabilities and diagnostics

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `CapabilitiesApi` | interface | Runtime capability discovery surface at `nx.capabilities`. | [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts) |
| `CapabilitiesSnapshot` | interface | Runtime capability report returned by `nx.capabilities.snapshot()`. | [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts) |
| `Capability` | interface | One capability with a support status and an explanation. | [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts) |
| `CapabilityStatus` | type | Support state of one capability: supported, conditional, or unsupported. | [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts) |
| `DeviceLimitsSnapshot` | interface | Device limits and WebGPU features reported by the active backend. | [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts) |
| `DiagnosticCategory` | type | Broad category of a structured diagnostic. | [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts) |
| `DiagnosticCode` | type | Stable code of a structured diagnostic, including warning codes. | [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts) |
| `DiagnosticContext` | interface | Optional context added to a diagnostic report. | [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts) |
| `DiagnosticSeverity` | type | Severity of a structured diagnostic. | [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts) |
| `DiagnosticSubsystem` | type | Engine subsystem that owns a structured diagnostic. | [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts) |
| `DiagnosticsApi` | interface | Structured diagnostics surface at `nx.diagnostics`. | [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts) |
| `DiagnosticsSnapshot` | interface | Machine-readable snapshot of the diagnostic history. | [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts) |
| `NexusDiagnostic` | interface | Machine-readable structured diagnostic for a Nexus3D error or warning. | [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts) |
| `diagnoseError` | function | Converts any thrown value into a structured NexusDiagnostic report. | [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts) |

### Physics (`nexus3d/physics`)

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `createPhysics` | function | Creates a Rapier physics world. This entry point is separate from `nexus3d`. Apps that do not import `nexus3d/physics` do not download Rapier code. | [physics.ts](examples/physics.ts) |
| `NexusPhysicsBody` | interface | A rigid body handle. | [physics.ts](examples/physics.ts) |
| `NexusPhysicsCollider` | interface | A collider handle. | [physics.ts](examples/physics.ts) |
| `NexusPhysicsJoint` | interface | A joint handle. | [physics.ts](examples/physics.ts) |
| `PhysicsBodyOptions` | interface | Options for `physics.addBody()`. | [physics.ts](examples/physics.ts) |
| `PhysicsBodyType` | type | Rigid body kinds supported by the physics adapter. | [physics.ts](examples/physics.ts) |
| `PhysicsColliderOptions` | interface | Options for `body.addCollider()`. | [physics.ts](examples/physics.ts) |
| `PhysicsJointMotor` | interface | Motor settings for a revolute or prismatic joint. | [physics.ts](examples/physics.ts) |
| `PhysicsJointOptions` | interface | Options for `physics.addJoint()`. | [physics.ts](examples/physics.ts) |
| `PhysicsJointType` | type | Joint kinds supported by the physics adapter. | [physics.ts](examples/physics.ts) |
| `PhysicsOptions` | interface | Options for `createPhysics()`. | [physics.ts](examples/physics.ts) |
| `PhysicsQueryOptions` | interface | Filters shared by physics queries. | [physics.ts](examples/physics.ts) |
| `PhysicsRaycastHit` | interface | One ray hit. | [physics.ts](examples/physics.ts) |
| `PhysicsRaycastOptions` | interface | Options for ray queries. | [physics.ts](examples/physics.ts) |
| `PhysicsShape` | type | A collider shape description. | [physics.ts](examples/physics.ts) |
| `PhysicsShapeCastHit` | interface | One shape cast hit. | [physics.ts](examples/physics.ts) |
| `PhysicsShapeCastOptions` | interface | Options for shape casts. | [physics.ts](examples/physics.ts) |
| `PhysicsShapeType` | type | Collider shape kinds supported by the physics adapter. | [physics.ts](examples/physics.ts) |
| `PhysicsSnapshot` | interface | Counters returned by `physics.snapshot()`. | [physics.ts](examples/physics.ts) |
| `PhysicsWorldApi` | interface | The physics world surface returned by `createPhysics()`. | [physics.ts](examples/physics.ts) |

### Surfaces and layered materials

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `LayeredMaterialOptions` | interface | Options for a layered PBR material generated from a procedural surface. | [fidelity.ts](examples/fidelity.ts) |
| `NexusSurface` | interface | A coherent set of PBR maps generated from one surface definition. | [fidelity.ts](examples/fidelity.ts) |
| `SurfaceLayerOptions` | interface | One overlay layer on a generated surface. | [fidelity.ts](examples/fidelity.ts) |
| `SurfaceLayerType` | type | Overlay layers blended into a generated surface. | [fidelity.ts](examples/fidelity.ts) |
| `SurfaceOptions` | interface | Options for a physically coherent procedural surface texture set. | [fidelity.ts](examples/fidelity.ts) |
| `SurfaceType` | type | Physical surface families generated by `nx.textures.createSurface()`. | [fidelity.ts](examples/fidelity.ts) |

### High-fidelity modeling

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `BraceOptions` | interface | Options for a diagonal or structural brace between two points. | [fidelity.ts](examples/fidelity.ts) |
| `FastenerKind` | type | Fastener families produced by procedural detail tools. | [fidelity.ts](examples/fidelity.ts) |
| `FastenerOptions` | interface | Options for `builder.fasteners()`. | [fidelity.ts](examples/fidelity.ts) |
| `HingeOptions` | interface | Options for a mechanical hinge with knuckles and leaves. | [fidelity.ts](examples/fidelity.ts) |
| `LoftSection` | interface | One elliptical cross-section of a `loft` primitive. | [fidelity.ts](examples/fidelity.ts) |
| `ModelBounds` | interface | Axis-aligned bounds of a built model. | [fidelity.ts](examples/fidelity.ts) |
| `ModelBuilderOptions` | interface | Options for `nx.modeling.create()`. | [fidelity.ts](examples/fidelity.ts) |
| `ModelInstanceOptions` | interface | Options for placing a built model instance in a scene. | [fidelity.ts](examples/fidelity.ts) |
| `ModelMaterialKey` | type | Named material slots resolved by the engine modeling palette. | [fidelity.ts](examples/fidelity.ts) |
| `ModelMaterialPalette` | type | Overrides for palette slots used by a builder or preset. | [fidelity.ts](examples/fidelity.ts) |
| `ModelPreset` | type | Built-in high-fidelity procedural model presets. | [fidelity.ts](examples/fidelity.ts) |
| `ModelPresetCategory` | type | Asset library category of a model preset. | [fidelity.ts](examples/fidelity.ts) |
| `ModelPresetInfo` | interface | Descriptive catalog entry for one model preset. | [fidelity.ts](examples/fidelity.ts) |
| `ModelPresetOptions` | interface | Common options for procedural model presets. | [fidelity.ts](examples/fidelity.ts) |
| `ModelPrimitive` | type | Geometry primitive accepted by `builder.add()`. | [fidelity.ts](examples/fidelity.ts) |
| `ModelStats` | interface | Geometry and construction facts for one built model. | [fidelity.ts](examples/fidelity.ts) |
| `ModelingApi` | interface | The procedural modeling surface at `nx.modeling`. | [fidelity.ts](examples/fidelity.ts) |
| `NexusModel` | interface | Reusable built model template with merged multi-material meshes. | [fidelity.ts](examples/fidelity.ts) |
| `NexusModelBuilder` | interface | Mutable builder for procedural high-detail models. | [fidelity.ts](examples/fidelity.ts) |
| `NexusModelInstance` | interface | Public handle for one model placed in a scene. | [fidelity.ts](examples/fidelity.ts) |
| `PanelOptions` | interface | Options for a beveled panel with optional seam and corner fasteners. | [fidelity.ts](examples/fidelity.ts) |
| `PipeOptions` | interface | Options for a pipe run with flanges. | [fidelity.ts](examples/fidelity.ts) |
| `QualityProfile` | type | Detail profiles that control real geometry resolution and hardware density. | [fidelity.ts](examples/fidelity.ts) |
| `RawGeometryOptions` | interface | Options for adding an existing Three.js geometry as an unmerged part. | [fidelity.ts](examples/fidelity.ts) |
| `StitchesOptions` | interface | Options for a row of modeled upholstery stitches along a seam. | [fidelity.ts](examples/fidelity.ts) |
| `VentOptions` | interface | Options for a framed ventilation grille. | [fidelity.ts](examples/fidelity.ts) |

### Characters and creatures

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `CharacterAnimatorSnapshot` | interface | Snapshot of the skeletal animator. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterBuild` | type | Body build variants for procedural humanoid characters. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterKind` | type | Kind of procedurally generated articulated character. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterLookAtOptions` | interface | Options for procedural head or neck look-at behavior. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterLoopMode` | type | Loop behavior for a skeletal animation clip. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterManagerApi` | interface | The character and creature surface at `nx.characters`. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterManagerSnapshot` | interface | Counters returned by `nx.characters.snapshot()`. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterOptions` | interface | Options for `nx.characters.createCharacter()`. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterPlacement` | interface | Initial placement and shadow options for a character or creature. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterPlayOptions` | interface | Options for playing a skeletal clip. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterPreset` | type | Built-in humanoid character presets. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterSnapshot` | interface | Complete read-only snapshot of one character. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterState` | type | Skeletal animation state names supported across generated characters. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterStateDefinition` | interface | One state of a character animation state machine. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterStateMachineOptions` | interface | Options for `setStateMachine()` on a character animator. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterStats` | interface | Static geometry and rig facts for one generated character. | [fidelity.ts](examples/fidelity.ts) |
| `CharacterTransitionDefinition` | interface | One transition of a character animation state machine. | [fidelity.ts](examples/fidelity.ts) |
| `CreatureOptions` | interface | Options for `nx.characters.createCreature()`. | [fidelity.ts](examples/fidelity.ts) |
| `CreaturePreset` | type | Built-in original creature presets. | [fidelity.ts](examples/fidelity.ts) |
| `NexusCharacter` | interface | A generated skinned character or creature attached to a scene. | [fidelity.ts](examples/fidelity.ts) |
| `NexusRig` | interface | Public skeleton access for a generated character. | [fidelity.ts](examples/fidelity.ts) |
| `NexusRigAnimator` | interface | Public skeletal animation controller for a generated character. | [fidelity.ts](examples/fidelity.ts) |
| `RigIkTarget` | interface | Target for a two-bone IK chain. | [fidelity.ts](examples/fidelity.ts) |
| `RigSnapshot` | interface | Snapshot of the skeleton transforms. | [fidelity.ts](examples/fidelity.ts) |

### Environments

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `EnvironmentBuildOptions` | interface | Options for `nx.environments.build()`. | [fidelity.ts](examples/fidelity.ts) |
| `EnvironmentManagerApi` | interface | The interior environment surface at `nx.environments`. | [fidelity.ts](examples/fidelity.ts) |
| `EnvironmentPresetInfo` | interface | Descriptive catalog entry for one environment preset. | [fidelity.ts](examples/fidelity.ts) |
| `EnvironmentStats` | interface | Static construction facts for one built environment. | [fidelity.ts](examples/fidelity.ts) |
| `InteriorPreset` | type | Built-in interior environment presets. | [fidelity.ts](examples/fidelity.ts) |
| `NexusEnvironment` | interface | Public handle for one built environment. | [fidelity.ts](examples/fidelity.ts) |

### Asset quality validation

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `AssetCategory` | type | Asset categories evaluated with different expectations. | [fidelity.ts](examples/fidelity.ts) |
| `AssetQualityOptions` | interface | Options for `nx.quality.validate()`. | [fidelity.ts](examples/fidelity.ts) |
| `QualityIssue` | interface | One measurable technical issue or review recommendation. | [fidelity.ts](examples/fidelity.ts) |
| `QualityIssueCategory` | type | Technical area of one asset quality issue. | [fidelity.ts](examples/fidelity.ts) |
| `QualityIssueSeverity` | type | Severity of one asset quality issue. | [fidelity.ts](examples/fidelity.ts) |
| `QualityMetrics` | interface | Measured technical facts used by the validation report. | [fidelity.ts](examples/fidelity.ts) |
| `QualityReport` | interface | Result of one asset quality validation. | [fidelity.ts](examples/fidelity.ts) |
| `QualityValidatorApi` | interface | The asset quality surface at `nx.quality`. | [fidelity.ts](examples/fidelity.ts) |
| `VisualReviewGuidance` | interface | Screenshot and human-inspection guidance that accompanies numeric checks. | [fidelity.ts](examples/fidelity.ts) |

### Asset library

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `AssetLibraryApi` | interface | The reusable asset library surface at `nx.library`. | [fidelity.ts](examples/fidelity.ts) |
| `AssetLibraryBuildOptions` | interface | Options for `nx.library.build()`. | [fidelity.ts](examples/fidelity.ts) |
| `AssetLibraryBuildResult` | interface | Result of building one library entry. | [fidelity.ts](examples/fidelity.ts) |
| `AssetLibraryEntry` | interface | Metadata and capability description of one reusable asset entry. | [fidelity.ts](examples/fidelity.ts) |
| `AssetLibraryKind` | type | Kinds of reusable entries in the asset library. | [fidelity.ts](examples/fidelity.ts) |
| `AssetLibrarySearch` | interface | Search filter for `nx.library.list()`. | [fidelity.ts](examples/fidelity.ts) |

### Generation adapters

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `GeneratedAsset` | interface | Descriptor returned by a generation adapter. | [fidelity.ts](examples/fidelity.ts) |
| `GeneratedAssetSource` | interface | Location and metadata of one generated asset descriptor. | [fidelity.ts](examples/fidelity.ts) |
| `GenerationAdapter` | interface | * Interface implemented by optional generation adapters. * The engine never claims that an adapter is an AI generator; each adapter describes its own real capability. | [fidelity.ts](examples/fidelity.ts) |
| `GenerationAdapterCapabilities` | interface | Capabilities reported by one adapter. | [fidelity.ts](examples/fidelity.ts) |
| `GenerationAdapterInfo` | interface | Metadata returned by `nx.generation.adapters()`. | [fidelity.ts](examples/fidelity.ts) |
| `GenerationImportOptions` | interface | Options for importing a generated descriptor into a scene. | [fidelity.ts](examples/fidelity.ts) |
| `GenerationImportResult` | interface | Result of importing a generated descriptor. | [fidelity.ts](examples/fidelity.ts) |
| `GenerationManagerApi` | interface | The generation adapter surface at `nx.generation`. | [fidelity.ts](examples/fidelity.ts) |
| `GenerationRequest` | interface | Request passed to a generation adapter. | [fidelity.ts](examples/fidelity.ts) |
| `GenerationTaskKind` | type | Task families an external or local generation adapter can advertise. | [fidelity.ts](examples/fidelity.ts) |

### Asset inspection, validation, and optimization

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `AssetAnimationInfo` | interface | Animation clip facts reported by `nx.assets.inspect()`. | [fidelity.ts](examples/fidelity.ts) |
| `AssetBounds` | interface | Axis-aligned bounds of an asset in root space. | [fidelity.ts](examples/fidelity.ts) |
| `AssetInspection` | interface | Detailed read-only inspection of a loaded asset template. | [fidelity.ts](examples/fidelity.ts) |
| `AssetMaterialInfo` | interface | Material facts reported by `nx.assets.inspect()`. | [fidelity.ts](examples/fidelity.ts) |
| `AssetMeshInfo` | interface | Geometry and material facts for one mesh in an asset. | [fidelity.ts](examples/fidelity.ts) |
| `AssetNodeInfo` | interface | One node of an asset hierarchy. | [fidelity.ts](examples/fidelity.ts) |
| `AssetOptimizationReport` | interface | Result of `nx.assets.optimize()`. | [fidelity.ts](examples/fidelity.ts) |
| `AssetOptimizationTotals` | interface | Measured asset resource totals before or after optimization. | [fidelity.ts](examples/fidelity.ts) |
| `AssetOptimizeOptions` | interface | Options for `nx.assets.optimize()`. | [fidelity.ts](examples/fidelity.ts) |
| `AssetTextureInfo` | interface | Texture facts reported by `nx.assets.inspect()`. | [fidelity.ts](examples/fidelity.ts) |
| `AssetValidationIssue` | interface | One actionable finding of `nx.assets.validate()`. | [fidelity.ts](examples/fidelity.ts) |
| `AssetValidationIssueCode` | type | Stable issue codes returned by `nx.assets.validate()`. | [fidelity.ts](examples/fidelity.ts) |
| `AssetValidationOptions` | interface | Options for `nx.assets.validate()`. | [fidelity.ts](examples/fidelity.ts) |
| `AssetValidationReport` | interface | Result of `nx.assets.validate()`. | [fidelity.ts](examples/fidelity.ts) |

### Decals and surface detail

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `DecalDesign` | type | Built-in procedural decal designs. | [fidelity.ts](examples/fidelity.ts) |
| `DecalManagerApi` | interface | The decal and surface microdetail surface at `nx.decals`. | [fidelity.ts](examples/fidelity.ts) |
| `DecalManagerSnapshot` | interface | Live decal counters returned by `nx.decals.snapshot()`. | [fidelity.ts](examples/fidelity.ts) |
| `DecalOptions` | interface | Options for `nx.decals.add()`. | [fidelity.ts](examples/fidelity.ts) |
| `DecalTarget` | interface | Any placed object handle that exposes its native scene group. | [fidelity.ts](examples/fidelity.ts) |
| `NexusDecal` | interface | Public handle for one projected decal. | [fidelity.ts](examples/fidelity.ts) |

### Professional asset workflow and realism

| Export | Kind | Summary | Example |
| --- | --- | --- | --- |
| `AssetImportWarning` | interface | One non-fatal warning raised while loading an asset that uses data the loader cannot fully preserve. | [professional.ts](examples/professional.ts) |
| `AssetImportWarningCode` | type | Stable warning codes reported for imported assets with unsupported or partially preserved data. | [professional.ts](examples/professional.ts) |
| `AssetLibraryDependency` | interface | One resolved dependency row returned by `nx.library.dependencies()`. | [professional.ts](examples/professional.ts) |
| `AssetLibraryDependencyOptions` | interface | Options for `nx.library.dependencies()`. | [professional.ts](examples/professional.ts) |
| `AssetLibraryRegisterOptions` | interface | Metadata and source options for `nx.library.register()`. | [professional.ts](examples/professional.ts) |
| `AssetLibrarySource` | type | Origin of an asset library entry: built-in, live asset, or URL source. | [professional.ts](examples/professional.ts) |
| `AssetLibrarySourceInput` | type | Source input accepted when registering or replacing a library entry. | [professional.ts](examples/professional.ts) |
| `AssetLibraryUpdateOptions` | interface | Partial metadata and source updates for `nx.library.replace()`. | [professional.ts](examples/professional.ts) |
| `AssetLibraryValidationIssue` | interface | One metadata, dependency, or asset finding returned by `nx.library.validate()`. | [professional.ts](examples/professional.ts) |
| `AssetLibraryValidationReport` | interface | Complete validation result for one asset library entry. | [professional.ts](examples/professional.ts) |
| `AssetMorphTargetInfo` | interface | One morph target discovered on an asset instance mesh with its current weight. | [professional.ts](examples/professional.ts) |
| `ImportedAnimationEvent` | interface | One imported character animation event bound to a normalized clip phase. | [professional.ts](examples/professional.ts) |
| `ImportedAnimationEventCallback` | type | Listener called when clip playback crosses an animation event phase. | [professional.ts](examples/professional.ts) |
| `ImportedBlendTreeEntry` | interface | One threshold entry of a one-dimensional imported character blend tree. | [professional.ts](examples/professional.ts) |
| `ImportedBlendTreeOptions` | interface | Options for an imported character blend tree. | [professional.ts](examples/professional.ts) |
| `ImportedBlendTreeSnapshot` | interface | Read-only snapshot of an active imported character blend tree. | [professional.ts](examples/professional.ts) |
| `ImportedCharacterLayerSnapshot` | interface | Snapshot of one active named animation layer on an imported character. | [professional.ts](examples/professional.ts) |
| `ImportedCharacterOptions` | interface | Options for `nx.characters.importAsset()`. | [professional.ts](examples/professional.ts) |
| `ImportedCharacterSnapshot` | interface | Complete read-only snapshot of one imported character. | [professional.ts](examples/professional.ts) |
| `ImportedCharacterStateDefinition` | interface | One state of an imported character animation state machine. | [professional.ts](examples/professional.ts) |
| `ImportedCharacterStateMachineOptions` | interface | State definitions and transitions installed on an imported character. | [professional.ts](examples/professional.ts) |
| `ImportedCharacterStats` | interface | Geometry, rig, and animation facts for one imported character. | [professional.ts](examples/professional.ts) |
| `ImportedCharacterTransitionDefinition` | interface | One transition of an imported character animation state machine. | [professional.ts](examples/professional.ts) |
| `ImportedClipPlayOptions` | interface | Playback, blend, loop, and additive options for imported character clips. | [professional.ts](examples/professional.ts) |
| `ImportedFootPlacementOptions` | interface | Options for foot placement on an imported character. | [professional.ts](examples/professional.ts) |
| `ImportedFootPlacementSnapshot` | interface | Read-only snapshot of imported character foot placement. | [professional.ts](examples/professional.ts) |
| `ImportedSecondaryMotionChain` | interface | One procedural spring bone chain definition for an imported character. | [professional.ts](examples/professional.ts) |
| `ImportedSecondaryMotionChainSnapshot` | interface | Read-only snapshot of one imported character secondary motion chain. | [professional.ts](examples/professional.ts) |
| `ImportedSecondaryMotionOptions` | interface | Options for procedural secondary motion on an imported character. | [professional.ts](examples/professional.ts) |
| `ImportedSecondaryMotionSnapshot` | interface | Read-only snapshot of imported character secondary motion. | [professional.ts](examples/professional.ts) |
| `NexusImportedCharacter` | interface | A skinned character or creature handle built from an imported glTF/GLB asset. | [professional.ts](examples/professional.ts) |
| `QUALITY_PROFILES` | const | Settings for every pipeline quality preset: scale, shadows, textures, LODs, and animation interval. | [professional.ts](examples/professional.ts) |
| `QualityProfileApplyOptions` | interface | Options for `nx.quality.applyProfile()`. | [professional.ts](examples/professional.ts) |
| `QualityProfileApplyReport` | interface | Measured result of applying one quality profile. | [professional.ts](examples/professional.ts) |
| `QualityProfileSpec` | interface | Complete quality profile description returned by `nx.quality.profiles()`. | [professional.ts](examples/professional.ts) |
| `TextureSettings` | interface | UV transform, filtering, and mipmap settings shared by procedural and loaded textures. | [professional.ts](examples/professional.ts) |

## Core engine

### `createNexus(options)`

`createNexus(options: NexusOptions): Promise<Nexus>` validates the options, resolves the canvas, creates the WebGPURenderer (with WebGL2 fallback), and returns the ready engine. It rejects with `CANVAS_NOT_FOUND`, `INVALID_CANVAS`, `INVALID_OPTION`, or `INIT_FAILED`.

| `NexusOptions` | Type | Default | Notes |
| --- | --- | --- | --- |
| `canvas` | `HTMLCanvasElement \| string` | required | Canvas element or CSS selector. |
| `backend` | `'auto' \| 'webgl2'` | `'auto'` | `auto` tries WebGPU, then WebGL2. |
| `autoResize` | `boolean` | `true` | Observe the canvas and call `resize()`. |
| `pixelRatio` | `number` | browser ratio, capped at 2 | Range `0.25` to `4`. |
| `antialias` | `boolean` | `true` | Multisample anti-aliasing. |
| `shadows` | `boolean` | `true` | Global shadow map switch. |
| `toneMapping` | `ToneMappingMode` | `'aces'` | `aces`, `agx`, `neutral`, or `none`. |
| `exposure` | `number` | `1` | Range `0.1` to `10`. |
| `pipeline` | `PipelineOptions` | quality `high`, effects off | See Render pipeline. |
| `performance` | `PerformanceOptions` | budget `frameMs` `16.67`, adaptive and dynamic resolution off | See Performance. |
| `gpuTiming` | `boolean` | `false` | Enable optional GPU timestamp queries for `nx.performance.sampleGpuTiming()`. |
| `decoderPath` | `DecoderPathOption` | Three.js bundled local files | `string` base folder with `draco/` and `ktx2/`, or `{ draco?, ktx2? }`. |
| `onError` | `(error: NexusError) => void` | none | Called for runtime errors reported by the engine. |

```ts
// excerpt: docs/examples/guide-app/main.ts lines 36-43
    const nx = await createNexus({
      canvas,
      backend: 'auto',
      pixelRatio: 1,
      onError: (error) => {
        errors.push(error.code);
      },
    });
```

Example: [minimal.ts](examples/minimal.ts).

### `Nexus`

| Member | Type | Description |
| --- | --- | --- |
| `canvas` | `HTMLCanvasElement` | Canvas owned by the renderer. |
| `backend` | `'webgpu' \| 'webgl2'` | Selected backend. |
| `fallbackReason` | `string \| null` | Why `auto` fell back to WebGL2, or `null`. |
| `scenes` | `SceneManagerApi` | Scene manager. |
| `pipeline` | `PipelineApi` | Render pipeline. |
| `materials` | `MaterialLibraryApi` | Material library. |
| `textures` | `TextureManagerApi` | Texture library. |
| `assets` | `AssetManagerApi` | glTF/GLB asset pipeline, including `inspect()`, `validate()`, and `optimize()`. |
| `decals` | `DecalManagerApi` | Projected decals and surface microdetail. |
| `registry` | `AssetRegistryApi` | Central asset registry with dependencies, counts, validation, and load states. Read-only and safe after disposal. |
| `animations` | `AnimationManagerApi` | Clips and players. |
| `worlds` | `WorldManagerApi` | Outdoor worlds. |
| `toneMapping` | `ToneMappingApi` | Runtime tone mapping. |
| `stats` | `StatsApi` | Rendering statistics. |
| `performance` | `PerformanceApi` | Budgets, adaptive quality, dynamic resolution, warm-up, memory trims, and pools. |
| `capabilities` | `CapabilitiesApi` | Runtime capability report, device limits, and backend restrictions. |
| `diagnostics` | `DiagnosticsApi` | Structured diagnostics history, snapshot, explain, and clear. |
| `running`, `disposed` | `boolean` | Loop and lifecycle state. |
| `start()` | `this` | Starts the animation loop. Emits `backendfallback` once on the first start after a fallback. |
| `stop()` | `this` | Stops the loop without disposal. |
| `renderFrame(deltaSeconds = 0)` | `this` | Runs one frame manually, updates LOD groups, samples performance, and emits `frame`. `deltaSeconds` must be a finite number of 0 or more; other values throw `INVALID_OPTION` with path `renderFrame.deltaSeconds`. Throws `NO_ACTIVE_CAMERA` when the active scene has no camera. |
| `resize()` | `this` | Re-reads the canvas CSS size and updates renderer and cameras. |
| `on(event, listener)` | `() => void` | Subscribes and returns an unsubscribe function. Listener must be a function. |
| `once(event, listener)` | `() => void` | Subscribes for one event and returns an unsubscribe function. |
| `off(event, listener)` | `void` | Removes one listener. |
| `dispose()` | `Promise<void>` | Stops the loop and releases worlds, scenes, animations, assets, materials, textures, pipeline, renderer, and listeners. Safe to call more than once. |

Engine events (`NexusEventMap`): `backendfallback` (`{ requested, actual, reason }`), `resize` (`{ width, height, pixelRatio }`), `error` (`{ error }`), `dispose` (`undefined`), `frame` (`{ delta, elapsed, frame }` in seconds), `budget` (`{ frame, actual, budget, violations, action }`), and `qualitychange` (`{ action, previousQuality, quality, previousScale, scale, pixelRatio }`).

### Tone mapping

`nx.toneMapping.configure({ mode?, exposure? })` updates tone mapping; omitted fields keep their values. `snapshot()` returns `{ mode, exposure }`. Modes: `aces`, `agx`, `neutral`, `none`. Exposure: `0.1` to `10`. Paths: `toneMapping.mode`, `toneMapping.exposure`. After disposal, `configure()` throws `DISPOSED`.

### Statistics

`nx.stats.snapshot()` returns `NexusStats`: `backend`, `running`, `frames`, `fps`, `frameTimeMs`, `drawCalls`, `triangles`, `width`, `height`, `pixelRatio`, and `memory` (`{ geometries, textures, programs, renderTargets, totalBytes }`). `width` and `height` are CSS pixels. `fps` starts at `0` until the rolling window has enough frames.

Example: [minimal.ts](examples/minimal.ts).

## Scenes, cameras, lights, objects, and particles

### Scenes

`nx.scenes.create(options?)` creates a `NexusScene`; the first scene becomes active. `setActive(scene)` selects one, `active` returns the active scene or `null`, `list()` returns a copy, and `remove(scene)` removes and disposes it. `nx.scenes.deserialize(document, options?)` rebuilds a scene from a `SceneDocument` or JSON string and returns a promise; `nx.scenes.validate(document, options?)` validates a document or JSON string without creating a scene.

`SceneOptions`: `name?`, `background?: ColorInput | null`, `environment?: EnvironmentOptions`. Default background is `#0b0d12`; `null` clears it.

`NexusScene` members: `id`, `name`, `cameras`, `lights`, `objects`, `particles`, `lods`, `environment` (`EnvironmentState | null`), `disposed`, `resourceCount`, `setBackground(color | null)`, `setEnvironment(options | null)`, `serialize()`, `inspect()`, `validate()`, `apply(changes)`, and `dispose()`. `resourceCount` counts tracked scene resources: cameras, lights, objects, particle systems, asset instances, and world resources attached to the scene.

### Cameras

`scene.cameras.add(options?)` returns a `NexusCamera`; the first camera becomes active. `setActive(camera)` switches the render camera, `active` reports the current camera or `null`, and `list()` returns a copy. A camera from another scene throws `UNKNOWN_CAMERA`.

`CameraOptions`: `name?`, `fov?` (`1` to `179`, default `50`), `near?` (default `0.1`), `far?` (default `1000`, must be greater than `near`), `position?` (default `[0, 0, 5]`), and `lookAt?` (default `[0, 0, 0]`).

`NexusCamera`: `id`, `name`, `fov`, `aspect`, `setPosition(x, y, z)`, `lookAt(x, y, z)`, `setFov(fov)`, `setNear(near)`, `setFar(far)`, and `dispose()`.

### Lights

`scene.lights.add(options)` adds a `NexusLight`; `list()` returns a copy. `LightOptions` is a union of `AmbientLightOptions`, `HemisphereLightOptions`, `DirectionalLightOptions`, `PointLightOptions`, and `SpotLightOptions`. All accept `name?` and `intensity?` (`0` to `1000`, default `1`).

| Type | Fields and defaults |
| --- | --- |
| `ambient` | `color` (`#ffffff`). |
| `hemisphere` | `skyColor` (`#ffffff`), `groundColor` (`#444444`). |
| `directional` | `color`, `position` (`[0, 5, 0]`), `target` (`[0, 0, 0]`), `castShadow` (`false`), `shadowMapSize` (`1024`, integer `64` to `4096`), `shadowCameraSize` (`10`), `shadowNear` (`0.1`), `shadowFar` (`50`, greater than `shadowNear`), `shadowBias` (`-0.0005`, range `-0.01` to `0.01`), `shadowNormalBias` (`0.02`, range `0` to `1`). |
| `point` | `color`, `position` (`[0, 5, 0]`), `distance` (`0` = unlimited), `decay` (`2`), `castShadow` (`false`), `shadowMapSize`, `shadowBias`, `shadowNormalBias`. |
| `spot` | `color`, `position` (`[0, 5, 0]`), `target` (`[0, 0, 0]`), `angle` (`45` degrees, range `1` to `89`), `penumbra` (`0.2`, range `0` to `1`), `distance` (`0`), `decay` (`2`), `castShadow` (`false`), `shadowMapSize`, `shadowNear`, `shadowFar`, `shadowBias`, `shadowNormalBias`. |

`NexusLight`: `id`, `name`, `type`, `setIntensity`, `setColor`, `setPosition(x, y, z)`, `setTarget(x, y, z)`, `setDistance`, `setDecay`, `setAngle`, `setPenumbra`, and `dispose()`. A setter that a light type does not support throws `INVALID_OPTION` with the setter path.

### Objects and geometry

`scene.objects.add(options)` returns a `NexusObject`; `list()` returns a copy; `remove(object)` disposes and removes it.

`ObjectOptions`: `name?`, `geometry` (`GeometryOptions`), `material?` (`MaterialOptions | NexusMaterial`), `position?` (`[0, 0, 0]`), `rotation?` in degrees (`[0, 0, 0]`), `scale?` (`[x, y, z]` or positive number, default `1`), `castShadow?` (`true`), `receiveShadow?` (`true`), and `visible?` (`true`).

`GeometryOptions` variants:

- `{ type: 'box', width?, height?, depth? }` (each default `1`).
- `{ type: 'sphere', radius?, widthSegments?, heightSegments? }` (`radius` `1`, segments `32`/`16`).
- `{ type: 'plane', width?, height?, widthSegments?, heightSegments? }` (`width`/`height` `1`, segments `1`/`1`).

`NexusObject`: `id`, `name`, `material` (library handle or `null`), `setPosition`, `setRotation` (degrees), `setScale`, `setVisible`, `setMaterial(options | handle)`, and `dispose()`. A material handle from another engine throws `UNKNOWN_MATERIAL`; a texture from another engine throws `UNKNOWN_TEXTURE`.

### Level of detail

`scene.lods.add(options)` creates a `NexusLod`; `list()` and `snapshot()` return copies. `LodOptions`: `name?`, `levels` (`LodLevel[]`: `{ distance, object }`, ordered nearest to farthest with strictly increasing distances; the last level stays active at larger distances), `distanceScale?` (`0.01` to `100`, default `1`), `hysteresis?` (`0` to `0.5`, default `0.1`), and `enabled?` (default `true`). Each object can belong to one LOD group only; objects must belong to the same scene. `NexusLod`: `id`, `name`, `levelCount`, `activeLevel` (`-1` when disabled), `enabled`, `setEnabled(enabled)`, `setDistanceScale(scale)`, `snapshot()` (`LodState`), and `dispose()`. `nx.renderFrame()` updates LOD groups from the active camera distance. Disabling shows every level; a group created with `enabled: false` also shows every level. Disposing leaves visibility unchanged. Mutating calls after disposal throw `DISPOSED`; `snapshot()` remains readable; a disposed scene throws `SCENE_DISPOSED`.

### Particles

`scene.particles.add(options?)` returns a `NexusParticles`; `list()` returns a copy.

`ParticleOptions`: `name?`, `count?` (integer `1` to `50000`, default `300`), `position?` (`[0, 0, 0]`), `color?` (`#9fd4ff`), `size?` (`0.01` to `10`, default `0.12`), `speed?` (`0.1` to `10`, default `0.6`), `spread?` (`0` to `50`, default `1.5`), `height?` (`0.1` to `50`, default `3`), `opacity?` (`0` to `1`, default `0.85`), `blending?` (`additive` default, or `normal`), and `fallback?` (default `false`).

`NexusParticles`: `id`, `name`, `count`, `position`, `enabled`, `fallbackActive`, `setEnabled`, `setFallback`, `setPosition(x, y, z)`, `setOpacity`, and `dispose()`.

### Environment lighting

`scene.setEnvironment(options | null)` changes image-based lighting. `EnvironmentOptions`: `preset?` (`studio`, `neutral`, `sunset`, `night`; default `studio`), `texture?` (equirectangular `NexusTexture` from the same engine), `intensity?` (`0` to `20`, default `1`), and `rotation?` (degrees around Y, `-360` to `360`, default `0`). `preset` and `texture` cannot be combined. Omitted fields keep their values; `null` clears the environment. `scene.environment` returns `{ preset, textureId, intensity, rotation }` or `null`.

Example: [scene.ts](examples/scene.ts).

## Scene intelligence

Scene intelligence adds scene serialization, deserialization, inspection, validation, and atomic partial changes. All document ids are document-local ids such as `object-1`, `material-1`, and `texture-1`; runtime handles of a deserialized scene get new ids. The complete field reference, validation rules, and MCP change set are in [docs/ai/SCENE_FORMAT.md](ai/SCENE_FORMAT.md).

### Documents and serialization

`scene.serialize()` returns a `SceneDocument` with `schemaVersion: 1`, `name`, `background` (`ColorInput | null`), `environment` (`SceneEnvironmentDocument | null`: `preset`, `textureId`, `intensity`, `rotation`), `rendering` (`SceneRenderingDocument`: `toneMapping` and complete `pipeline` options), `resources` (`SceneResourcesDocument`: `textures`, `materials`, `assets`), `cameras` (`SceneCameraDocument[]`: `id`, `name`, `fov`, `near`, `far`, `position`, `lookAt`), `activeCameraId`, `lights` (`SceneLightDocument[]`), `objects` (`SceneObjectDocument[]`: resolved `geometry`, `materialId`, transforms, shadow flags, visibility), `particles` (`SceneParticleDocument[]`), `lods` (`SceneLodDocument[]` with `SceneLodLevelDocument` entries `{ distance, objectId }`), and `instances` (`SceneInstanceDocument[]`: `assetId`, transforms, shadow flags, visibility, active animation clip name). The document is deterministic and fully JSON-serializable. `scene.serialize()` works only on a live scene and throws `SCENE_DISPOSED` after disposal; disposed referenced materials or textures throw `DISPOSED` with the failing path. World attachments are not serialized; serialization omits them and validation reports a `world-not-serialized` warning.

`SceneTextureDocument` entries have `id`, `name`, `source` (`procedural` or `loaded`), `width`, `height`, `procedural` (complete options or `null`), `url` (image URL or `null`), `repeat`, `offset`, `wrap`, `rotation?`, `anisotropy?`, and `generateMipmaps?`. `SceneMaterialDocument` entries have `id`, `name`, `kind` (`builtin` or `custom`), `type`, `preset`, `options` (complete built-in fields without texture handles, or `null`), and `textures` (slot names such as `map`, `normalMap`, and `transmissionMap` mapped to document texture ids). Built-in materials serialize completely. Custom materials serialize only their kind, Three.js type, and name; their internals are not stored and the material resource needs an external handle. `SceneAssetDocument` entries store `id`, `name`, `url`, and `format`.

### Validation

`validateSceneDocument(document, options?)` and `nx.scenes.validate(document, options?)` accept a `SceneDocument` or JSON text and return a `SceneValidationReport`: `{ valid, errors, warnings, issues }`. `valid` is true when `errors` is empty. Every `SceneValidationIssue` has `severity` (`error` or `warning`), `code`, `path`, `message`, and optional `hint`. Issue codes are `invalid-document`, `invalid-field`, `duplicate-id`, `missing-reference`, `custom-material-external`, `missing-external-material`, `disposed-resource`, `world-not-serialized`, and `invalid-change`. Validation checks the schema version, required fields, ranges, duplicate ids across all entries, references (`objects[].materialId`, material texture slots, `environment.textureId`, `activeCameraId`, `lods[].levels[].objectId`, `instances[].assetId`), LOD level ordering and object uniqueness, rendering options, and material options. Light entries reject fields that do not apply to their light type, and texture entries must have positive integer dimensions (procedural textures up to 1024 pixels per side, loaded image textures up to 65536). Invalid JSON text and non-object documents produce an `invalid-document` issue. The function never throws for invalid document content. `SceneValidateOptions.materials` maps document material ids to external handles for custom materials: when omitted, each custom material produces a `custom-material-external` warning; when provided, a missing or invalid entry produces `missing-external-material` and a disposed handle produces `disposed-resource`. `scene.validate()` validates the live scene, including runtime issues such as disposed materials or textures and `world-not-serialized` warnings; it remains readable after scene disposal.

### Deserialization

`nx.scenes.deserialize(document, options?)` validates the document, rebuilds its textures, materials, cameras, lights, objects, particles, LOD groups, asset instances, environment, and background, and returns the new scene. `SceneDeserializeOptions`: `materials?` (custom material handles keyed by document material id), `rendering?` (apply the document tone mapping and pipeline settings to the engine, default `true`), `activate?` (make the new scene active, default `true`), and `name?` (overrides the document scene name). Procedural textures are regenerated from their options; image textures are loaded again from their stored URL through `nx.textures`; asset instances reload their asset URLs through `nx.assets` and restore name, transforms, shadow flags, visibility, and the active animation clip name. Asset load leases are released after the instances are created. Invalid documents reject with `INVALID_OPTION` and the path of the first error; missing external custom materials reject with `INVALID_OPTION`; a disposed custom handle rejects with `DISPOSED`; engine ownership failures reject with `UNKNOWN_MATERIAL`. A failed deserialization disposes every resource it created and adds no scene.

### Inspection

`scene.inspect()` returns a `SceneInspection` without changing engine or scene state: `sceneId`, `name`, `disposed`, `background` (hex string or `null`), `environment`, `rendering`, `cameras` (`SceneInspectedCamera[]` with `active`), `activeCameraId`, `lights`, `objects` (`SceneInspectedObject[]` with `materialId`, `materialName`, `materialResolved`, `materialCustom`, `textureIds`, and `lodId`), `particles`, `lods`, `instances`, `resources`, `dependencies` (`SceneDependency[]` edges `{ from, to, kind }` with kind `material`, `texture`, `asset`, or `environment`), `worldAttachmentCount`, `issues`, and `summary` (`SceneInspectionSummary` counts). Inspection also works after scene disposal.

### Partial changes

`scene.apply(changes)` validates every change before mutating the scene and then applies them in deterministic order. Invalid changes throw `INVALID_OPTION` with the failing change path and leave the scene unchanged; a disposed scene throws `SCENE_DISPOSED`. `SceneChanges`: `background?` (`ColorInput | null`; `null` clears), `environment?` (`EnvironmentOptions | null`; omitted fields keep their values, `null` turns environment lighting off), `rendering?` (`SceneRenderingChanges`: `toneMapping?` and `pipeline?` applied to the engine), `objects?` (`SceneObjectChanges`), `lights?` (`SceneLightChanges`), and `cameras?` (`SceneCameraChanges`).

- `SceneObjectChanges`: `add?` (`ObjectOptions[]`), `update?` (`SceneObjectUpdate[]`: `id`, optional `name`, `position`, `rotation`, `scale`, `visible`, `castShadow`, `receiveShadow`), `replaceMaterial?` (`SceneObjectMaterialReplacement[]`: `id` and `material`), `duplicate?` (`SceneObjectDuplicate[]`: `id` and optional `name`, `position`, `rotation`, `scale`; default name is the source name followed by ` copy`), and `remove?` (object ids; objects used by a LOD group are rejected with a hint to dispose the LOD group first). Objects update by runtime id. Apply order is add, update, replaceMaterial, duplicate, remove.
- `SceneLightChanges`: `add?` (`LightOptions[]`), `update?` (`SceneLightUpdate[]`: `id` plus `intensity`, `color`, `skyColor`, `groundColor`, `position`, `target`, `distance`, `decay`, `angle`, `penumbra`), and `remove?` (light ids). Fields that the light type does not support are rejected. Apply order is add, update, remove.
- `SceneCameraChanges`: `update?` (`SceneCameraUpdate[]`: `id` plus `position`, `lookAt`, `fov`, `near`, `far`) and `setActive?` (camera id). Combined `near` and `far` values must keep `far` greater than `near`.

`scene.apply()` returns a `SceneModificationReport`: `sceneId`, `backgroundChanged`, `environmentChanged`, `renderingChanged`, `objects` (`SceneObjectModificationSummary`: `added`, `updated`, `replacedMaterial`, `duplicated` (`SceneDuplicatedObject[]` with `sourceId`, `objectId`, `name`), `removed`), `lights` (`SceneLightModificationSummary`: `added`, `updated`, `removed`), and `cameras` (`SceneCameraModificationSummary`: `updated`, `activeCameraId`). Object, light, and camera ids in the report are runtime ids.

Example: [scene-intelligence.ts](examples/scene-intelligence.ts).

## Asset intelligence

Asset intelligence adds a central read-only asset registry, descriptive material presets, non-throwing material validation, and reusable lighting presets.

### Material presets and validation

`nx.materials.presets()` returns the 14 built-in `MaterialPresetInfo` entries (`preset`, `name`, `description`, `type`, `tags`) in a fresh copy. The preset catalog covers the original seven presets (`standard`, `matte`, `metal`, `plastic`, `glass`, `emissive`, `subsurface`) and seven surface presets: `rusty-metal`, `wet-concrete`, `weathered-wood`, `polished-glass`, `rough-stone`, `painted-plastic`, and `brushed-steel`. `nx.capabilities.snapshot().materials.presets` lists the same names in the same order.

`nx.materials.validate(options?)` validates built-in material options and returns a `MaterialValidationReport`: `valid` and `issues`. It never throws for invalid options, bad textures, or disposed textures. Each `MaterialValidationIssue` has `severity: 'error'`, `code`, `path`, `message`, and optional `hint`. The report contains the first finding:

- `invalid-value`: malformed options or values outside the supported ranges or types.
- `unsupported-feature`: a physical or subsurface field is combined with a material model that does not support it; for example `clearcoat` with `type: 'standard'`.
- `invalid-texture`: a map slot is not a texture handle or the texture belongs to another engine.
- `disposed-resource`: a referenced texture was disposed.

Validation checks the same option rules as `nx.materials.create()` plus engine texture ownership. It does not compile shaders, detect unsupported backend features, or validate custom Three.js materials.

### Lighting presets

`LIGHTING_PRESETS` is a catalog of `LightingPresetInfo` entries and `getLightingPreset(name)` returns one entry by `LightingPresetName`. Names are `studio`, `daylight`, `sunset`, and `night`. Each entry has `id`, `name`, `description`, `environment` (`EnvironmentOptions`), `lights` (supported `LightOptions` entries), and `tags`. Unknown names throw `INVALID_OPTION` with path `lighting.preset`.

Lighting presets are plain definitions. They are not applied automatically and are not owned or tracked as scene resources. `applyLightingPreset(scene, preset, options?)` applies one to a live scene: it adds the preset lights with `scene.lights.add()` and optionally calls `scene.setEnvironment()`. `LightingPresetApplyOptions`: `replaceLights?` (default `false`; when true, disposes existing scene lights first), and `environment?` (default `true`). It returns `LightingPresetApplyReport`: `preset`, `lightsAdded`, `lightNames`, and `environmentApplied`. You can also apply a preset manually with `scene.setEnvironment(preset.environment)` and `scene.lights.add(light)`. Lights and presets accept `shadowRadius` (0 to 16, default 1), which sets Three.js `shadow.radius` on shadow-casting directional, point, and spot lights. The definitions use only supported environment presets and light types; fog, post-processing, and exposure are not part of a lighting preset. `LIGHTING_PRESETS`, its entries, and all nested objects and arrays are frozen; mutation attempts throw a `TypeError` in strict mode.

### Central asset registry

`nx.registry` is an `AssetRegistryApi`. It is read-only, builds a fresh deterministic snapshot on each call, and remains readable after engine disposal.

- `snapshot()` returns a `RegistrySnapshot`: `entries` (`RegistryAsset[]`), `dependencies` (`RegistryDependency[]`), and `counts` (`RegistryCounts` with `total`, `byKind`, and `byStatus`).
- `get(id)` returns one `RegistryAsset` or `null`.
- `dependencies(id?)` returns outgoing `RegistryDependency` edges (`from`, `to`, `kind`, optional `slot`) for one asset or all edges.
- `dependents(id)` returns incoming edges that point to one asset.
- `validate()` returns a `ResourceValidationReport`.

A `RegistryAsset` has `id`, `kind`, `name`, `type`, `status`, `source`, `disposed`, and `metadata`. `RegistryAssetKind` is one of `texture`, `material`, `shader`, `geometry`, `model`, `environment`, or `lighting`. `RegistryAssetStatus` is `ready`, `loading`, `missing`, or `disposed`. `RegistryAssetSource` is `runtime` or `catalog`. `RegistryMetadata` maps names to `RegistryMetadataValue` values (`string`, `number`, `boolean`, `null`, or `readonly string[]`), and snapshots are JSON-serializable.

Catalog entries have `source: 'catalog'` and stable prefixed ids:

- `material-preset:<preset>`: one `material` entry per built-in material preset with description and tags.
- `environment-preset:<preset>`: one `environment` entry per environment preset.
- `lighting-preset:<name>`: one `lighting` entry per lighting preset with description, tags, environment settings, and light counts; it has a dependency edge to its `environment-preset:<preset>` with slot `environment`.
- `geometry:builtin:box`, `geometry:builtin:sphere`, and `geometry:builtin:plane`: built-in geometry definitions.

Runtime entries have `source: 'runtime'`:

- Textures use the texture handle id, type `procedural` or `loaded`, and metadata `textureSource`, `width`, `height`, `url`, `pattern`, and `wrap`. Disposed textures remain listed with status `disposed`. Active texture loads add `texture:pending:<cacheKey>` entries with kind `texture`, type `pending`, status `loading`, and metadata `url`, `cacheKey`, and `phase: 'load'`. Failed texture loads add `texture:failed:<url>` entries with kind `texture`, type `failed`, status `missing`, and metadata `url`, `cacheKey`, `errorCode`, and `message`. A failed texture entry is removed when a later load for the same URL starts or succeeds, or when the engine is disposed.
- Built-in materials use the material handle id with metadata `custom: false`, `preset`, `color`, `metalness`, `roughness`, `opacity`, and `textureSlots`. Dependency edges point to each texture map by slot name, to `shader:<materialId>` with slot `shader`, and, when present, to `material-preset:<preset>` with slot `preset`. Custom materials have metadata `custom: true` and `nodeMaterial`, no texture or preset edges, and still depend on their shader entry.
- Shader entries use id `shader:<materialId>`, kind `shader`, and metadata `materialId` and `mode` (`built-in` or `custom`).
- Each live scene object adds a geometry entry `geometry:<objectId>` with metadata `sceneId`, `objectId`, `geometryType`, and its numeric geometry options. It has a dependency edge to its material handle with slot `material` when the object has a bound material handle.
- Model entries use the asset template id and group all live handles of that template plus its scene instances. Metadata includes `url`, `format`, `handles`, `instances`, `sceneIds` (sorted ids of scenes that own live instances), and asset statistics (`bytes`, `nodes`, `meshes`, `geometries`, `materials`, `textures`, `compressedTextures`, `animations`, `triangles`, and `animationNames`). Statistics come from the asset template even when only instances remain live. Dependency edges point to the asset material handles with slot `material`.
- Active model loads add `model:pending:<cacheKey>` entries with kind `model`, type `pending`, status `loading`, and metadata `url`, `cacheKey`, and `phase` (`download` or `parse`).
- Failed model loads add `model:failed:<cacheKey>` entries with kind `model`, type `failed`, status `missing`, and metadata `url`, `cacheKey`, `errorCode`, and `message`. A failed model entry is removed when a later load for the same URL or cache key starts or succeeds, or when the engine is disposed.
- Each live scene environment adds an entry `environment:<sceneId>` with metadata `sceneId`, `preset`, `textureId`, `intensity`, and `rotation`. It depends on `environment-preset:<preset>` with slot `preset` for preset environments or on the texture handle id with slot `texture` for texture environments. Scene disposal removes its runtime entries.

`nx.registry.validate()` returns a `ResourceValidationReport`: `valid`, `errors`, `warnings`, and `issues`. `valid` is true when `errors` is empty. Each `ResourceValidationIssue` has `severity` (`error` or `warning`), `code`, `path`, `message`, optional `hint`, and optional `assetId`. Issue codes are `missing-asset`, `disposed-resource`, and `duplicate-asset`:

- `missing-asset` errors report failed model and texture load entries (`entries[model:failed:<cacheKey>]`, `entries[texture:failed:<url>]`) and dependency targets that are absent or missing (`entries[<from>].<slot>`). Pending `loading` entries do not make the report invalid.
- `disposed-resource` errors report dependency targets in status `disposed`, including disposed texture map references, disposed custom material references, and disposed environment textures.
- `duplicate-asset` warnings report multiple live textures with the same URL or multiple separate live model templates with the same URL. They do not make the report invalid. Handles that share one asset template are grouped into one model entry and do not warn. Duplicate checks compare exact URLs only; they do not hash content.

Example: [asset-intelligence.ts](examples/asset-intelligence.ts).

## Textures and materials

### Textures

`nx.textures.create(options)` generates a procedural texture. `ProceduralTextureOptions`: `type` (`checker`, `gradient`, `noise`, `normal`), `name?`, `width?`/`height?` (integer `1` to `1024`, default `64`; height defaults to width), `cells?` (integer `1` to `64`, default `8`), `colorA?`, `colorB?`, `strength?` (`0` to `10`, default `1`), `repeat?` (`[u, v]`, default `[1, 1]`), `offset?` (default `[0, 0]`), `wrap?` (`repeat` default, or `clamp`), `rotation?` (degrees `-360` to `360`, default `0`), `anisotropy?` (integer `1` to `16`, default `1`), and `generateMipmaps?` (default `true`).

`nx.textures.load(url, options?)` loads an image texture and rejects with `TEXTURE_LOAD_FAILED` (path `texture.url`) when loading or decoding fails. If the engine is disposed before the load finishes, it rejects with `DISPOSED`, disposes a late-arriving texture, and leaves no failed texture entry. `TextureLoadOptions`: `name?`, `repeat?`, `offset?`, `wrap?`, `rotation?`, `anisotropy?`, and `generateMipmaps?`. An empty or non-string URL rejects with `INVALID_OPTION`.

`NexusTexture`: `id`, `name`, `width`, `height`, `source` (`procedural` or `loaded`), `settings` (`TextureSettings`), `configure(partial)`, `disposed`, and `dispose()`. Map slots choose color space: color maps and environment textures use sRGB; data maps use linear data. `nx.textures.list()` includes disposed handles; `snapshot()` returns `{ count, live, procedural, loaded }`. Using a disposed texture throws `DISPOSED`; using a texture from another engine throws `UNKNOWN_TEXTURE`.

### Materials

`nx.materials.create(options?)` creates or reuses a built-in `NexusMaterial`. Identical options share a handle, including identical names; give different names for distinct handles. `MaterialOptions` includes:

- Basic: `preset?`, `type?` (`standard`, `physical`, `subsurface`), `name?`, `color?` (`#cccccc`), `metalness?` (`0`), `roughness?` (`0.5`), `emissive?` (`#000000`), `emissiveIntensity?` (`1`, `0` to `10`), `opacity?` (`1`), `transparent?` (true when opacity is below 1), `alphaTest?` (`0`), `depthWrite?` (`true`), and `side?` (`front`, `back`, `double`).
- Maps: `map?`, `normalMap?`, `normalScale?`, `roughnessMap?`, `metalnessMap?`, `emissiveMap?`, `displacementMap?`, `displacementScale?`, `displacementBias?`, `aoMap?`, `aoMapIntensity?`, `alphaMap?`, `transmissionMap?`, `thicknessMap?`, `bumpMap?`, `bumpScale?`, `heightMap?`, `parallaxScale?`, `envMapIntensity?`, `clearcoatMap?`, `clearcoatRoughnessMap?`, `clearcoatNormalMap?`, `clearcoatNormalScale?`, `sheenColorMap?`, `sheenRoughnessMap?`, `specularIntensityMap?`, `specularColorMap?`, `iridescenceMap?`, `iridescenceThicknessMap?`, `anisotropyMap?`, and `anisotropyRotation?` (degrees). All maps accept `NexusTexture` handles from the same engine. Color maps use sRGB; data maps, including `bumpMap` and `heightMap`, use linear space. `heightMap` provides two-sample steep parallax offset in material view space: the texture red channel shifts UVs by up to `parallaxScale` (0 to 0.25, default `0.02`; `0` disables the offset). It is a node-material shader offset, not vertex displacement. `envMapIntensity` (0 to 20, default `1`) scales environment reflections on the built-in material.
- Physical fields: `transmission?`, `thickness?`, `ior?`, `attenuationColor?`, `attenuationDistance?`, `clearcoat?`, `clearcoatRoughness?`, `sheen?`, `sheenColor?`, `sheenRoughness?`, `specularIntensity?`, `specularColor?`, `iridescence?`, `anisotropy?`, and `dispersion?`. Incompatible fields throw `INVALID_OPTION` with the field path.
- Subsurface: `subsurface?: SubsurfaceOptions` with `color?`, `distortion?` (`0` to `1`), `ambient?` (`0` to `5`), `attenuation?` (`0` to `5`), `power?` (`0.1` to `20`), and `scale?` (`0` to `100`). It infers the `subsurface` model.

Presets: `standard`, `matte`, `metal`, `plastic`, `glass`, `emissive`, `subsurface`, `rusty-metal`, `wet-concrete`, `weathered-wood`, `polished-glass`, `rough-stone`, `painted-plastic`, and `brushed-steel`. A preset supplies base values before explicit fields are applied. The descriptive surface presets use only supported fields: `rusty-metal` is a rough orange-brown standard metal, `wet-concrete` adds a moderate clearcoat to damp gray concrete, `weathered-wood` is a dry gray-brown timber, `polished-glass` is smooth fully transmissive glass with cool attenuation, `rough-stone` is matte gray stone, `painted-plastic` is light gray coated plastic, and `brushed-steel` is anisotropic steel.

`nx.materials.presets()` returns the full built-in preset catalog as `MaterialPresetInfo` entries: `preset`, `name`, `description`, `type`, and `tags`. The returned array, entries, and tags are fresh copies.

`nx.materials.validate(options?)` checks built-in material options without throwing and returns a `MaterialValidationReport`: `valid` and `issues`. Each `MaterialValidationIssue` has `severity` (`error`), `code`, `path` (for example `material.roughness` or `material.map`), `message`, and optional `hint`. Issue codes are `invalid-value` for malformed or out-of-range options, `unsupported-feature` for physical or subsurface fields that need another material model, `invalid-texture` for a malformed or foreign-engine texture, and `disposed-resource` for a disposed texture. The report contains the first finding. Validation checks options and texture ownership and disposal only; it does not compile shaders or test backend feature support.

`NexusMaterial`: `id`, `name`, `type` (`standard`, `physical`, `subsurface`, or `custom`), `preset` (or `null`), `custom`, and `disposed`.

`nx.materials.createCustom(threeMaterial, options?)` registers a Three.js material instance (for example a TSL `MeshStandardNodeMaterial`) and returns a `NexusMaterial`. `CustomMaterialOptions`: `name?`. Repeated registration of the same instance returns the same handle. Unsupported material classes such as GLSL `ShaderMaterial` compile with `status: 'unsupported'` and a `limit` instead of failing.

`nx.materials.disposeCustom(handle)` releases a custom material handle and its Three.js material. It accepts only custom handles from this engine; built-in handles throw `INVALID_OPTION` and handles from another engine throw `UNKNOWN_MATERIAL`. Calling it again on its own disposed handle while the engine is live is a no-op; calling it after engine disposal throws `DISPOSED`.

`nx.materials.compile(target?)` compiles one handle, an array of handles, or all live materials on the current backend. `MaterialCompileReport`: `backend`, `results`, `compiled`, `unsupported`. `MaterialCompileResult`: `materialId`, `name`, `type`, `backend`, `status` (`compiled` or `unsupported`), `cached`, and `limit?`. Results are cached per backend and material id; setting `needsUpdate = true` on a custom material invalidates its cache entry. Failed compiles reject with `MATERIAL_COMPILE_FAILED` (path `material`).

`nx.materials.list()` returns a copy of live handles. `nx.materials.snapshot()` returns `MaterialLibrarySnapshot`: `materials`, `builtIn`, `custom`, `cacheHits`, and `shaderCache` (`{ backend, entries, compiled, unsupported, hits }`).

Example: [materials.ts](examples/materials.ts).

## Render pipeline

`nx.pipeline.configure(options)` updates pipeline settings; omitted sections and fields keep their values. Passing an effect options object enables that effect unless `enabled: false`. `PipelineOptions` accepts `quality?` (`low`, `medium`, `high`, `ultra`, `cinematic`; default `high`) and booleans or option objects for every effect:

| Effect | Options type | Defaults when enabled |
| --- | --- | --- |
| `bloom` | `BloomOptions` | `strength` `0.45` (`0` to `5`), `radius` `0.5` (`0` to `1`), `threshold` `0.85` (`0` to `10`), `fallback` `false`. |
| `vignette` | `VignetteOptions` | `strength` `0.35` (`0` to `1`), `softness` `0.4` (`0` to `1`). |
| `ao` | `AmbientOcclusionOptions` | `radius` `0.5`, `thickness` `1`, `intensity` `1`, `samples` `12` (integer `4` to `32`), `resolutionScale` `0.5`, `fallback` `false`. |
| `ssr` | `ScreenSpaceReflectionOptions` | `intensity` `1`, `maxDistance` `8`, `thickness` `0.5`, `quality` `0.5`, `resolutionScale` `0.5`, `fallback` `false`. |
| `gi` | `GlobalIlluminationOptions` | `intensity` `1`, `radius` `4`, `thickness` `1`, `slices` `2` (integer `1` to `4`), `steps` `8` (integer `1` to `32`), `resolutionScale` `0.5`, `fallback` `false`. |
| `contactShadows` | `ContactShadowsOptions` | `intensity` `0.65` (`0` to `2`), `maxDistance` `0.5` (`0.05` to `10`), `thickness` `0.25` (`0.01` to `2`), `steps` `8` (integer `4` to `24`), `fallback` `false`. |
| `fog` | `VolumetricFogOptions` | `density` `0.08`, `color` `#9db7d9`, `scattering` `0.8`, `height` `1.5`, `falloff` `0.35`, `maxDistance` `35`, `fallback` `false`. |
| `dof` | `DepthOfFieldOptions` | `focusDistance` `4`, `focalLength` `1.5`, `bokehScale` `2`, `fallback` `false`. |
| `colorGrading` | `ColorGradingOptions` | `brightness` `1`, `contrast` `1.08`, `saturation` `1.12`, `temperature` `0.08`, `tint` `0`, `fallback` `false`. |
| `antiAliasing` | `AntiAliasingOptions` | `mode` `smaa` (or `fxaa`), `fallback` `false`. |

`nx.pipeline.snapshot()` returns `PipelineState`: `quality`, `renderScale`, `active`, `effects` (enabled effect names in render order), and the state object for every effect, including `fallbackActive` where a fallback exists. Effects run in this order: `ao`, `ssr`, `gi`, `contactShadows`, `fog`, `bloom`, `dof`, `colorGrading`, `antiAliasing`, `particles`. The `contactShadows` effect ray-marches the scene depth buffer toward the first shadow-casting directional light in view space; it needs depth and a directional light, and its fallback (`disabled`) skips the pass so the image is unchanged.

`nx.pipeline.measureCost(options?)` measures wall-clock frame cost for each effect and fallback and restores the pipeline and particles. `MeasureCostOptions`: `frames?` (integer `1` to `30`, default `4`), `warmup?` (integer `0` to `20`, default `2`), and `effects?` (`readonly EffectName[]`, default all). It rejects with `NO_ACTIVE_CAMERA` when the active scene has no camera. `EffectCostReport`: `backend`, `method` (`raf` or `timer`), `frames`, and `effects` (`EffectCost[]` with `effect`, `present`, `baselineMs`, `enabledMs`, `costMs`, `fallbackMs`, `fallbackCostMs`, and `fallback`).

Example: [pipeline.ts](examples/pipeline.ts).

## Assets

`nx.assets.load(url, options?)` loads glTF 2.0 (`.gltf`) or GLB (`.glb`) and resolves with a `NexusAsset`. `AssetLoadOptions`: `cacheKey?` (default resolved URL), `headers?`, `onProgress?` (`AssetProgress`), and `signal?`. `AssetProgress`: `phase` (`download`, `parse`, `done`), `loaded`, `total` (0 when unknown), and `ratio` (`0` to `1`).

`NexusAsset`: `id`, `name`, `url`, `format` (`gltf` or `glb`), `disposed`, `stats` (`AssetStats`), `materials`, `animationNames`, `warnings` (`AssetImportWarning[]`), `instantiate(options)`, and `dispose()`. `AssetStats`: `format`, `bytes`, `nodes`, `meshes`, `geometries`, `materials`, `textures`, `compressedTextures`, `animations`, `animationNames`, and `triangles`. Converted materials are registered in `nx.materials` while the template is alive.

`asset.instantiate(options)` creates an independent `NexusAssetInstance`. `AssetInstantiateOptions`: `scene` (required, same engine), `name?`, `position?`, `rotation?` (degrees), `scale?` (`number | Vec3`, default `1`), `castShadow?`, `receiveShadow?`, `visible?`, and `autoplay?` (`string | number | boolean`).

`NexusAssetInstance`: `id`, `name`, `assetId`, `object` (native root `Group`), `materials`, `animationNames`, `morphTargets` (`AssetMorphTargetInfo[]`), `disposed`, `activeAnimation`, `setPosition`, `setRotation` (degrees), `setScale`, `setVisible`, `setMorphTarget(mesh, target, weight)`, `playAnimation(clip?, options?)`, `stopAnimation()`, `updateAnimation(deltaSeconds)`, and `dispose()`. `AssetAnimationOptions`: `loop?` (`AnimationLoopMode`, default `repeat`) and `speed?` (`0` to `100`, default `1`).

Caching and lifecycle: concurrent and repeated loads share downloads by `cacheKey`; parsed templates are shared by handles and instances through reference counts. `asset.dispose()` releases one load handle; the template is freed when the last handle and instance are gone. `instance.dispose()` removes an instance and frees its mixer. `nx.assets.clearCache()` drops cached source data without touching live assets. `AssetManagerSnapshot` fields: `assets`, `templates`, `instances`, `downloads`, `cacheHits`, `parses`, `cancelled`, `failed`, `pending`, `cacheEntries`, `geometries`, `materials`, `textures`, and `animations`. `list()` returns live handles; `listInstances()` returns live instances.

Asset error codes: `ASSET_LOAD_FAILED`, `ASSET_INVALID_FORMAT`, `ASSET_UNSUPPORTED`, and `ASSET_ABORTED`. A scene from another engine throws `UNKNOWN_SCENE` (path `asset.instantiate.scene`). See [ERRORS.md](ERRORS.md).

Asset pipeline tools work on a loaded `NexusAsset` handle from the same live engine. `nx.assets.inspect(asset)` returns an `AssetInspection` without changes: `id`, `name`, `url`, `format`, `bytes`, `bounds` (`AssetBounds`), `nodes` (`AssetNodeInfo`), `meshes` (`AssetMeshInfo`), `materials` (`AssetMaterialInfo`), `textures` (`AssetTextureInfo`), `animations` (`AssetAnimationInfo`), `skeletons`, `bones`, `triangles`, `vertices`, `drawCalls`, and `lodGroups`. LOD groups count only their first level. `nx.assets.validate(asset, options?)` returns an `AssetValidationReport` with `assetName`, `passed`, `score`, `counts`, and `issues` (`AssetValidationIssue` with `code`, `severity`, `message`, `suggestion`, and optional `path` and `metric`). `AssetValidationOptions`: `maxTextureSize?`, `requireAnimations?`, and `maxMaterialFeatures?`. Issue codes: `missing-geometry`, `invalid-positions`, `degenerate-triangles`, `missing-normals`, `invalid-normals`, `missing-uvs`, `missing-material`, `missing-texture-image`, `texture-size-anomaly`, `broken-skeleton`, `invalid-skin-weights`, `unresolved-animation-track`, `missing-animation-clips`, `implausible-bounds`, and `material-complexity`. `missing-uvs` is reported per mesh only when that mesh's own material uses at least one texture slot. `AssetMaterialInfo.features` lists active PBR features; `emissive` requires an emissive color above black with positive `emissiveIntensity`. `await nx.assets.optimize(asset, options?)` changes the shared template in place and returns an `AssetOptimizationReport`: `before` and `after` (`AssetOptimizationTotals`: `triangles`, `vertices`, `drawCalls`, `geometries`, `lodGroups`), `tangentsGenerated`, `weldedGeometries`, `mergedMeshes`, `lodChains`, `lodMeshes`, and `unchanged`. `AssetOptimizeOptions`: `tangents?` (compute MikkTSpace tangents on indexed geometries with UVs; default `true`), `weld?`, `weldTolerance?`, `mergeStatic?` (merge sibling static meshes that share one material; default `true`), `lods?`, `lodLevels?`, `lodRatio?`, `lodDistance?`, and `lodMinTriangles?`. LOD chains use a `THREE.LOD` group and `SimplifyModifier`; skinned, morphed, multi-material, and nested meshes stay untouched. Merging and LOD chains skip nodes targeted by animation tracks, `InstancedMesh` and `BatchedMesh` nodes, and nodes whose `visible` is `false`. After optimization, `asset.stats` and `inspect()` count only the first LOD level. Optimizing a disposed asset throws `DISPOSED`. Because optimization edits the shared template, object instances created before `optimize()` keep the old hierarchy; instantiate after optimizing. Invalid paths reject with `INVALID_OPTION`; disposed handles throw `DISPOSED`.

Example: [assets.ts](examples/assets.ts).

## Decals and surface detail

`nx.decals` projects decal geometry onto placed scene objects. `nx.decals.add(options)` returns a `NexusDecal`. `DecalOptions`: `scene`, `target` (any placed handle with a native `object` group, such as a model instance, asset instance, character, or environment; it must belong to `scene`), `design?`, `text?` (up to 24 uppercase letters, digits, space, dash, dot, slash, colon), `texture?` (a live `NexusTexture` from the same engine instead of a design), `position` (world-space projection center), `normal?` (default `[0, 0, 1]`), `up?`, `rotation?` (degrees around the normal), `size?` (`[width, height]` meters, default `[0.24, 0.24]`), `depth?` (projection depth in meters, default `0.25`), `offset?` (normal offset against z-fighting, default `0.0015`), `resolution?` (`128`, `256`, or `512`; default `128`), `color?`, `opacity?`, `roughness?`, `metalness?`, `seed?`, and `name?`.

Built-in `DecalDesign` values: `stain`, `scratch`, `rust`, `dirt`, `fingerprint`, `paint-chips`, `label`, `warning`, and `text`. Designs use a deterministic procedural RGBA pattern; `label` and `warning` include printed text, symbols, and borders, and `text` draws a single-color stencil for tinting with `color`. When `text` is set without `design`, the default design is `label`; otherwise it is `stain`. The decal geometry is clipped to the target meshes by Three.js `DecalGeometry`, offset along surface normals, moved into target-local space, and drawn with a transparent, depth-write-free `MeshStandardMaterial` with polygon offset. Decal projection skips hidden meshes and the meshes of earlier decals on the same target. The projection misses throw `INVALID_OPTION` with path `decal.position`.

`NexusDecal`: `id`, `name`, `design` (`DecalDesign | null`), `ownsTexture`, `object` (native group attached to the target root), `triangles`, `disposed`, `setOpacity(opacity)`, `setVisible(visible)`, and `dispose()`. `setVisible()` requires a boolean (path `decal.visible`), and both setters throw `DISPOSED` after dispose. Disposing removes the group and releases its geometries, material, and owned texture. Procedural decal textures are owned by the decal manager, do not appear in `nx.textures`, and are released on dispose or `disposeAll()`; a texture passed with `texture` is never disposed by the decal. `nx.decals.list()` returns live handles and `nx.decals.snapshot()` returns `DecalManagerSnapshot` (`decals`, `meshes`, `textures`). Active decals are disposed with the engine. Decals are runtime-only: they are not saved in scene documents or scene templates.

Example: [fidelity.ts](examples/fidelity.ts).

## Animations

`nx.animations.createClip(options)` creates a `NexusAnimationClip`. `AnimationClipOptions`: `name?`, `duration?` (seconds; defaults to the last key or event time), `tracks?`, `events?`, and `loop?` (`once`, `repeat`, `pingpong`; default `repeat`). A track (`AnimationTrackOptions`) has `target` (`NexusObject | NexusAssetInstance`), `property` (`position`, `rotation` in degrees, `scale`, `visible`), and `keys` in increasing time order. `AnimationKeyframe`: `time` (seconds), `value` (`Vec3` or boolean for `visible`), and `easing?` (`linear`, `step`, `easeIn`, `easeOut`, `easeInOut`). `AnimationEventDefinition`: `name`, `time`, and `payload?`.

`nx.animations.createPlayer(options?)` creates a `NexusAnimationPlayer`. `AnimationPlayerOptions`: `target?` (asset instance) and `name?`. A player without a target plays procedural clips. With an asset target, a string or index selects a glTF clip; a clip handle still selects a procedural clip. Do not mix `instance.playAnimation()` and an asset player on the same instance.

`play(clip, options?)`: `AnimationPlayOptions` has `loop?`, `speed?` (`0` to `100`), `weight?` (`0` to `1`), `fadeIn?` (seconds), and `restart?` (default `true`). `crossFadeTo(clip, durationSeconds?, { loop?, speed?, weight? })` blends to another clip. `stop({ fadeOut? })` stops playback and restores the base pose. Other methods: `pause()`, `resume()`, `seek(time)` (does not fire events), `setSpeed(speed)`, `setWeight(weight)`, `update(deltaSeconds)`, `on(event, listener)`, `off(event, listener)`, `snapshot()`, and `dispose()`.

Player events (`AnimationPlayerEventMap`): `event` (`{ clip, name, time, payload? }`), `finished` (`{ clip }`), `loop` (`{ clip, count }`), and `clip` (`{ clip, previous }`). `AnimationPlayerSnapshot`: `clip`, `time`, `duration`, `speed`, `weight`, `paused`, `playing`, `actions`, and `disposed`.

`NexusAnimationClip`: `id`, `name`, `duration`, `trackCount`, `eventNames`, `defaultLoop`, `disposed`, and `dispose()`; disposing a clip stops players that use it and restores base poses. `nx.animations.snapshot()` returns `{ clips, players, activePlayers }`; `listClips()` and `listPlayers()` return copies.

Example: [animations.ts](examples/animations.ts).

## Living worlds

`nx.worlds.create(scene, options?)` creates a `NexusWorld` attached to a scene of the same engine. `worlds.list()`, `worlds.snapshot()` (`{ worlds, tiers, stats }`), and `worlds.supportedTiers` (`low`, `medium`, `high`). A foreign scene throws `UNKNOWN_SCENE`; a disposed scene throws `SCENE_DISPOSED`; a disposed engine throws `DISPOSED`. `nx.renderFrame(dt)` advances every live world. Disposing a world removes its resources, restores the previous environment and fog, and removes it from the list.

`WorldOptions`: `name?`, `tier?` (`low`, `medium`, `high`; default `medium`), `seed?` (integer, default `1337`), `size?` (terrain width and depth, `32` to `160`, default `96`), and the `sky`, `weather`, `terrain`, `vegetation`, `water`, `streaming`, and `culling` sections. The sector grid uses 24 m sectors.

### Sky and weather

`sky.configure(options)` (`SkyOptions`: `timeOfDay?` `0` to `24`, `azimuth?` `-360` to `360`, `sunIntensity?` `0` to `4`, `environmentIntensity?` `0` to `4`, `cloudSpeed?` `0` to `4`, `radius?` `40` to `1000`) updates sky, lighting, clouds, fog, and environment immediately. `sky.snapshot()` returns `SkyState` with time, azimuth, sun direction and elevation, colors, cloud values, sun intensity and visibility, hemisphere/environment lighting, environment preset, radius, and wind.

`weather.configure(options)` starts a weather blend. `WeatherOptions`: `type?` (`clear`, `cloudy`, `rain`, `storm`, `snow`, `fog`; default `clear`), `intensity?` (`0` to `1`), `transitionSeconds?` (`0` to `60`, default `2`), and `wind?` (`0` to `4`). There is no separate shorthand method; use `configure({ type, ... })`. Later changes blend over `transitionSeconds` without recreating resources. `weather.snapshot()` returns `WeatherState`: `type`, `fromType`, `intensity`, `transitionSeconds`, `progress`, `transitioning`, `wind`, `cloudCover`, `cloudOpacity`, `precipitation`, `precipitationType`, `precipitationCount`, `sunFactor`, and `fogDensity`.

### Terrain, vegetation, and water

- `world.terrain`: `configure({ heightScale?, hills?, seed? })` (`heightScale` `0.1` to `5`, `hills` `0` to `2`), `heightAt(x, z)`, and `snapshot()` (`TerrainState`: `size`, `seed`, `heightScale`, `hills`, `sectorSize`, `gridWidth`, `gridDepth`, `segmentsPerSector`, `minHeight`, `maxHeight`, `totalTriangles`, `loadedTiles`).
- `world.vegetation`: `configure({ enabled?, density? })` (`density` `0` to `2`), `regenerate()`, and `snapshot()` (`VegetationState`: `enabled`, `density`, `grassPerSector`, `treesPerSector`, `loadedGrass`, `loadedTrees`, `totalInstances`, `drawCallsPerSector`).
- `world.water`: `configure({ enabled?, level?, color?, opacity?, waveScale?, waveSpeed? })` (`level` `-20` to `20`, `opacity` `0` to `1`, `waveScale` `0` to `2`, `waveSpeed` `0` to `4`), and `snapshot()` (`WaterState`: `enabled`, `level`, `color`, `opacity`, `waveScale`, `waveSpeed`, `size`).

### Streaming, sectors, and culling

- `world.streaming`: `configure({ enabled?, radius? })` (`radius` `0` to `400`), `update(cameraPosition?)`, and `snapshot()` (`StreamingState`: `enabled`, `radius`, `loadedSectors`, `totalSectors`, `loads`, `unloads`, `residentBytes`, `lastCameraPosition`).
- `world.sectors`: `list()` (`SectorInfo[]`), `snapshot()` (`SectorSnapshot`: grid, counts, `residentBytes`, `drawCalls`, `culling`, `occluderCount`), `refresh()`, `setCulling({ frustum?, occlusion? })`, `addOccluder(options)`, and `listOccluders()`. `SectorInfo` has `id`, `ix`, `iz`, bounds (`minX`, `maxX`, `minZ`, `maxZ`, `centerX`, `centerZ`), `loaded`, `visible`, `culledBy` (`none`, `streaming`, `frustum`, `occlusion`), `distance`, `triangles`, `residentBytes`, `grass`, `trees`, `props`, `drawCalls`, and `occluders`. `CullingState` has `frustum`, `occlusion`, `total`, `loaded`, `visible`, `frustumCulled`, `occlusionCulled`, and `streamingHidden`.
- `OccluderOptions`: `name?`, `position` (Vec3), `size` (Vec3, each axis `> 0` and at most `400`), `color?`, and `enabled?`. `NexusOccluder`: `id`, `name`, `enabled`, `setEnabled`, `setPosition(x, y, z)`, `setSize(x, y, z)`, `snapshot()` (`OccluderState`), and `dispose()`.

### Instancing and batching

- `world.instancing.add(options)` creates a `NexusInstanceGroup`; `list()` and `snapshot()` (`{ groups, instances, drawCalls }`). `InstanceGroupOptions`: `name?`, `geometry?` (`box`, `sphere`, `cylinder`, `cone`; default `box`), `size?`, `color?`, `roughness?`, `metalness?`, `transforms` (`InstanceTransform[]` with `position?`, `rotation?` in degrees, `scale?`, `color?`), `castShadow?`, and `receiveShadow?`. `NexusInstanceGroup`: `id`, `name`, `count`, `visible`, `setVisible`, `setTransform(index, transform)`, `snapshot()` (`InstanceGroupState`), and `dispose()`.
- `world.batching.add(options)` creates a `NexusBatch`; `list()` and `snapshot()` (`{ batches, parts, triangles, drawCalls, lodBatches }`). `BatchOptions`: `name?`, `parts` (`BatchPart[]`: `geometry`, `size?`, `position?`, `rotation?`, `scale?`, `color?`), `lod?` (`BatchLodLevel[]`: `{ distance, parts }`, up to 4 additional levels with increasing distances), `lodHysteresis?` (`0` to `0.5`, default `0.1`), `color?`, `roughness?`, `metalness?`, `castShadow?`, and `receiveShadow?`. `NexusBatch`: `id`, `name`, `partCount`, `triangles`, `drawCalls` (`1`), `visible`, `levelCount`, `activeLevel`, `setVisible`, `snapshot()` (`BatchState`), and `dispose()`. Each level merges into one mesh; `world.update()` switches levels by camera distance with hysteresis. `triangles` reports the active level.

`world.update(deltaSeconds)` advances weather, water, clouds, streaming, and culling. `world.advance(seconds, step?)` advances in fixed steps without rendering. `world.snapshot()` returns `WorldSnapshot` with all states. `world.measure()` returns `WorldMeasurement` for the last rendered frame: tier, draw calls, triangles, geometries, textures, total and resident bytes, loaded/visible/total sectors, and frustum/occlusion/streaming hidden counts. Calls after disposal throw `DISPOSED`.

Example: [world.ts](examples/world.ts).

## Performance

`nx.performance` is the performance surface. `PerformanceOptions` has three optional sections: `budget`, `adaptive`, and `dynamicResolution`. `configure(options)` merges omitted fields and returns `this`. `snapshot()` returns `PerformanceState`: `budget`, `adaptive`, `dynamicResolution`, `frame`, `memory`, `pools`, `warmUp`, and `counters`. `monitor(options?)` returns measured and estimated metrics. `analyze(options?)` detects bottlenecks and returns suggestions without changing engine state. `sampleGpuTiming()` resolves optional GPU timestamp queries. `resetStats()` clears frame statistics, counters, CPU samples, and GPU timing samples while keeping settings, quality, and render scale. `trimMemory()` clears asset caches and pool free lists and returns the estimated bytes freed. `warmUp(options?)` compiles materials and renders warm-up frames. Mutating calls after disposal throw `DISPOSED`; calling `monitor()`, `analyze()`, or `sampleGpuTiming()` after disposal also throws `DISPOSED` (or rejects for the async call).

### Budgets

`PerformanceBudgetOptions`: `frameMs?` (`0` to `1000`, default `16.67`; `0` disables), `drawCalls?` (integer `0` to `10000000`, default `0`), `triangles?` (integer `0` to `1000000000`, default `0`), and `memoryBytes?` (integer `0` to `1000000000000000`, default `0`). A value of `0` disables that limit. Each rendered frame compares measured values with the limits; the frame-time limit compares the current frame sample. `PerformanceBudgetValues`: `frameMs`, `drawCalls`, `triangles`, `memoryBytes` (renderer total plus asset cache plus pool bytes). `PerformanceBudgetViolations`: booleans for each limit. `PerformanceBudgetStatus`: `withinBudget`, `violations`, `actual`, and `budget`. A violation emits the `budget` event and increments `counters.budgetViolations`; a memory violation also trims asset caches and pool free lists. Budget checks never throw.

### Adaptive quality and dynamic resolution

`AdaptiveQualityOptions`: `enabled?` (default `false`), `targetFrameMs?` (`0.1` to `1000`, default the frame budget or `16.67`), `minQuality?` (default `low`), `maxQuality?` (default `high`), `hysteresis?` (`0` to `0.5`, default `0.1`), `downshiftFrames?` (integer `1` to `600`, default `30`), `upshiftFrames?` (integer `1` to `3600`, default `90`), and `cooldownFrames?` (integer `0` to `600`, default `30`). `DynamicResolutionOptions`: `enabled?` (default `false`), `targetFrameMs?`, `minScale?` (`0.25` to `1`, default `0.5`), `maxScale?` (`0.25` to `1`, default `1`), `step?` (`0.01` to `0.5`, default `0.05`), `hysteresis?`, `downshiftFrames?` (default `20`), `upshiftFrames?` (default `60`), and `cooldownFrames?` (default `20`).

The controller uses an exponential moving average of frame time, a hysteresis band around the target, consecutive-frame counters, and a cooldown after every change. It also remembers each level that caused a downshift: a quick return to that level is blocked until the lower level is stable for a recovery period (600 frames, doubled for each repeated failure, capped at 8×) or frame time is below 80% of the fast threshold. After a second failure, the full recovery period is required. This prevents feedback oscillation when frame time depends on quality or render scale. Dynamic resolution acts before adaptive quality: slow frames lower the render scale to `minScale` first, then quality steps down; fast frames raise the render scale to `maxScale` first, then quality steps up. Dynamic resolution sets the renderer pixel ratio to the base pixel ratio multiplied by the scale. Quality changes call `nx.pipeline.configure({ quality })`. Each change emits `qualitychange` and increments the matching counter. `AdaptiveQualityState` and `DynamicResolutionState` include the resolved settings, current `quality` or `scale`, `effectivePixelRatio`, change counts, and `lastAction`.

### Frame statistics and memory

`PerformanceFrameStats`: `samples`, `averageMs`, `minMs`, `maxMs`, `p95Ms` (recent 120-sample window), `emaMs`, and `fps`. A frame sample uses `deltaSeconds * 1000` when `deltaSeconds > 0`, otherwise the measured wall time of the frame. `PerformanceMemoryState`: `usedBytes`, `limitBytes`, `overBudget`, `rendererBytes`, `cacheBytes`, `poolBytes`, `trims`, and `freedBytes`. `PerformanceCounters`: `frames`, `budgetViolations`, `qualityChanges`, `resolutionChanges`, `memoryTrims`, and `warmUps`.

### Shader warm-up

`warmUp(options?)` returns a `WarmUpReport`. `WarmUpOptions`: `frames?` (integer `0` to `10`, default `2`), `materials?` (default `true`), `pipeline?` (default `true`), and `scene?` (default the active scene). It compiles live materials with `nx.materials.compile()`, then renders warm-up frames through the pipeline without emitting `frame` events. `WarmUpReport`: `backend`, `frames`, `durationMs`, `materials` (`MaterialCompileReport | null`), `programsBefore`, `programsAfter`, `programsAdded`, `geometries`, `textures`, `renderTargets`, and `totalBytes`. It rejects with `NO_ACTIVE_CAMERA` when the scene has no camera, `SCENE_DISPOSED` for a disposed scene, and `DISPOSED` after engine disposal. `PerformanceWarmUpState`: `runs`, `lastDurationMs`, `lastProgramsAdded`, and `lastFrames`.

### Object pools

`nx.performance.pools` is a `PoolManagerApi` with `create(options)`, `list()`, `snapshot()` (`PoolManagerSnapshot`), and `trimAll()`. `PoolOptions<T>`: `name?`, `create` (required), `reset?`, `maxSize?` (integer `0` to `100000`, default `1024`), `initialSize?` (integer `0` to `maxSize`, default `0`), and `itemBytes?` (default `0`). `NexusPool<T>`: `id`, `name`, `maxSize`, `available`, `inUse`, `created`, `acquired`, `released`, `reused`, `dropped`, `trimmed`, `bytes`, `disposed`, `acquire()`, `release(item)`, `trim(targetFree?)`, `clear()`, `snapshot()` (`PoolSnapshot`), and `dispose()`. `release()` resets the item and returns it to the free list; when the free list is full the item is dropped and counted. Releasing an item twice, releasing a dropped item, or releasing an item that was not acquired from the pool throws `INVALID_OPTION` (path `pool.release`). Pools are disposed with the engine; `acquire()`, `release()`, `trim()`, and `clear()` after disposal throw `DISPOSED`, while `snapshot()` remains readable.

### Monitoring and GPU timing

`monitor(options?)` accepts `PerformanceMonitorOptions` (`scene?`, default the active scene) and returns a `PerformanceMonitorSnapshot` with `backend`, `frame`, `scene`, `rendering`, `memory`, and `gpuTiming`. Every numeric value is a `PerformanceMetric` with `value`, `kind` (`measured`, `estimated`, or `unavailable`), `unit` (`fps`, `ms`, `count`, or `bytes`), and `source`. Passing a disposed scene throws `SCENE_DISPOSED`; a scene from another engine throws `UNKNOWN_SCENE`. With no selected scene, scene metrics are `unavailable`.

`PerformanceMonitorFrame` contains `samples` and metrics for `fps`, `averageMs`, `minMs`, `maxMs`, `p95Ms`, `emaMs`, `cpuLastMs`, `cpuAverageMs`, and `gpuMs`. CPU values measure the wall time of `Nexus.renderFrame()` on the JavaScript thread. GPU values are measured only from resolved timestamp queries; otherwise `gpuMs` is `unavailable` with the reason from `gpuTiming`. `PerformanceMonitorScene` contains `sceneId`, `sceneName`, and measured counts for objects, visible objects, shadow-casting objects, instances, lights, shadow lights, LOD groups, and particle systems. `PerformanceMonitorRendering` contains measured renderer counters (`drawCalls`, `triangles`, `geometries`, `textures`, `programs`, `renderTargets`) from the last rendered frame, including scene, shadow, and post-effect passes, plus pipeline `quality`, `enabledEffects`, and `fallbackEffects`.

Memory metrics in `PerformanceMonitorMemory`: `rendererBytes` is an estimate from Three.js `renderer.info.memory.total`; `textureBytes` estimates live textures created through `nx.textures` as `width * height * 4 * 4/3` (RGBA8 with mipmaps) and excludes asset-owned textures and render targets; `geometryBytes` estimates built-in geometry vertex and index buffers in the selected scene (32 bytes per vertex, 2 bytes per index; unavailable without a scene); `assetCacheBytes` is measured from the asset cache; `poolBytes` estimates pool free-list bytes from configured `itemBytes`; and `totalBytes` is the combined estimate. The renderer counters come from the last rendered frame and stay valid across asynchronous calls such as `sampleGpuTiming()`.

`NexusOptions.gpuTiming` (`false` by default) enables timestamp tracking on the renderer. `sampleGpuTiming()` returns a `PerformanceGpuTimingSnapshot`: `requested`, `available`, `lastMs`, `samples`, `source` (`webgpu-timestamp-query`, `webgl2-timer-query`, or `none`), and `reason`. WebGPU needs the device `timestamp-query` feature; WebGL2 uses `EXT_disjoint_timer_query_webgl2`. When a backend or device does not support timestamp queries, `available` stays `false` and `reason` explains why; no error is thrown. `resetStats()` also resets GPU samples.

### Bottleneck analysis and suggestions

`analyze(options?)` accepts `PerformanceAnalysisOptions` (`scene?` and `thresholds?`) and returns a `PerformanceAnalysisReport` with `backend`, `quality`, `sceneId`, `metrics` (a `PerformanceMonitorSnapshot`), resolved `thresholds`, `bottlenecks`, `suggestions`, and `summary`. `PerformanceThresholds` fields (each `0` disables that check where applicable): `frameMs` (default the configured frame budget or `16.67`, range `0` to `1000`), `drawCalls` (default `200`), `triangles` (default `1000000`), `shadowLights` (default `2`), `shadowMapPixels` (default `4194304`), `effects` (default `4`), `largeTextureSize` (default `2048` pixels), `memoryBytes` (default `268435456`), `unbatchedObjects` (default `12`), and `singleUseMaterials` (default `8`). `PerformanceThresholdsState` is the fully resolved numeric set.

`PerformanceBottleneckCode` values, in report order: `frame-time-high` (average frame time above `frameMs`; critical above twice the target), `excessive-draw-calls` (last-frame draw calls above `drawCalls`; critical above twice), `excessive-triangles` (triangle count above `triangles`; critical above twice), `unbatched-repeated-objects` (visible non-LOD objects sharing geometry and material at or above `unbatchedObjects`; largest group reported), `disabled-lod-groups`, `unnecessary-object-rendering` (a world attached to the selected scene has frustum or occlusion culling disabled), `excessive-shadow-rendering` (when shadows are enabled; shadow-casting light count above `shadowLights` or total shadow-map pixels above `shadowMapPixels`), `expensive-shader-configuration` (at least `effects` enabled pipeline effects at any quality preset), `large-textures` (live `nx.textures` textures with a dimension at or above `largeTextureSize`; asset textures and render targets are excluded), `excessive-resource-allocation` (total memory estimate above `memoryBytes`; critical above twice), and `unnecessary-material-changes` (single-use visible materials at or above `singleUseMaterials`). Each `PerformanceBottleneck` has `code`, `severity` (`warning` or `critical`), `summary`, `detail`, `evidence` (scalar or string-list `PerformanceEvidenceValue` entries), and `suggestionCodes`.

Each `PerformanceSuggestion` has `code` (`PerformanceSuggestionCode`), `priority` (`high`, `medium`, or `low`), `title`, `detail`, `apis` (existing API names that can apply the change), and `automatic: false`. Suggestion codes cover adaptive quality, dynamic resolution, lower quality, fewer post effects, effect fallbacks, instancing, batching, LOD, sector culling, lighter geometry, fewer shadow casters, smaller shadow maps, smaller textures, material reuse, cache trimming, releasing unused resources, and measuring effect cost. Adaptive quality and dynamic resolution are not suggested when enabled; effect fallbacks are not suggested when all enabled effects already use them; a lower quality preset is not suggested at `low`. Reports contain no timestamps and use deterministic ordering. `analyze()` is read-only: it never changes quality, effects, render scale, scene content, or resources. `PerformanceAnalysisSummary` counts `bottlenecks`, `suggestions`, `warnings`, `critical`, `highestSeverity`, and metrics by `measured`, `estimated`, and `unavailable` kinds.

Example: [performance.ts](examples/performance.ts).

## Physics (`nexus3d/physics`)

`createPhysics(options?)` lazily initializes Rapier and returns a `PhysicsWorldApi`. It rejects with `INIT_FAILED` when Rapier cannot start and with `INVALID_OPTION` for bad options. `PhysicsOptions`: `nexus?` (advance on frame events), `gravity?` (default `[0, -9.81, 0]`), `fixedStep?` (seconds, `0.0001` to `1`, default `1/60`), `maxSubSteps?` (integer `1` to `100`, default `8`), `interpolation?` (default `true`), and `autoUpdate?` (default `true` when `nexus` is set).

`PhysicsWorldApi`: `gravity`, `fixedStep`, `maxSubSteps`, `interpolation`, `disposed`, `bodyCount`, `colliderCount`, `jointCount`, `addBody(options?)`, `addJoint(options)`, `setGravity(gravity)`, `update(deltaSeconds)` (returns fixed steps run), `step()`, `sync()`, `raycast`, `raycastAll`, `queryPoint`, `queryShape`, `shapeCast`, `snapshot()`, and `dispose()`. `PhysicsSnapshot` fields: `bodies`, `colliders`, `joints`, `steps`, `fixedStep`, `maxSubSteps`, `accumulator`, `interpolation`, `disposed`. With `interpolation`, bodies with a target write blended transforms between fixed states; `step()` and `sync()` write current transforms.

### Bodies and colliders

`physics.addBody(options?)` returns a `NexusPhysicsBody`. `PhysicsBodyOptions`: `name?`, `type?` (`dynamic` default, `fixed`, `kinematicPosition`, `kinematicVelocity`), `position?`, `rotation?` (degrees), `linearVelocity?`, `angularVelocity?`, `linearDamping?`, `angularDamping?`, `gravityScale?`, `ccd?`, `canSleep?`, `enabled?`, `target?` (`NexusObject | NexusAssetInstance`), and `interpolation?`.

`NexusPhysicsBody` properties: `id`, `name`, `type`, `disposed`, `handle`, `target`, `colliderCount`, `jointCount`, `position`, `rotation` (degrees), `velocity`, and `angularVelocity` (radians per second). Methods: `setPosition(position, rotation?)`, `setRotation(rotation)`, `setLinearVelocity(velocity)`, `setAngularVelocity(velocity)`, `applyImpulse(impulse, wakeUp?)`, `applyTorqueImpulse(impulse, wakeUp?)`, `applyImpulseAtPoint(impulse, point, wakeUp?)`, `setEnabled`, `setGravityScale`, `setLinearDamping`, `setAngularDamping`, `setNextKinematicPosition(position, rotation?)`, `setNextKinematicVelocity(velocity, angularVelocity?)`, `addCollider(options)`, `removeCollider(collider)`, `colliders()`, `joints()`, and `dispose()`.

`body.addCollider(options)` returns a `NexusPhysicsCollider`. `PhysicsColliderOptions`: `name?`, `shape` (`box` with `halfExtents`, `sphere` with `radius`, `capsule`/`cylinder`/`cone` with `halfHeight` and `radius`, or `trimesh` with `vertices` and `indices`), `friction?` (`0.5`), `restitution?` (`0`), `density?` (`1`), `sensor?` (`false`), `enabled?` (`true`), `offset?`, and `rotation?` (local degrees).

`NexusPhysicsCollider` properties: `id`, `name`, `disposed`, `handle`, `body`, `shape`, `sensor`, `friction`, `restitution`, and `density`. Methods: `setFriction`, `setRestitution`, `setDensity`, `setSensor`, `setEnabled`, and `dispose()`. Values are plain read-only properties, not method calls.

### Joints

`physics.addJoint(options)` returns a `NexusPhysicsJoint`. `PhysicsJointOptions`: `name?`, `type` (`fixed`, `revolute`, `prismatic`, `spherical`, `rope`, `spring`), `bodyA`, `bodyB`, `anchorA?`, `anchorB?`, `axis?` (default `[0, 1, 0]`), `frameA?`, `frameB?` (fixed joint frame rotations in degrees), `limits?` (`[min, max]`, for revolute/prismatic), `motor?` (`PhysicsJointMotor`: `targetVelocity?`, `targetPosition?`, `stiffness?`, `damping?`, `factor?`), `length?` (rope/spring rest length, default `1`), `stiffness?` (spring, default `100`), `damping?` (spring, default `10`), and `contactsEnabled?` (default `true`).

`NexusPhysicsJoint` properties: `id`, `name`, `type`, `disposed`, `handle`, `bodyA`, and `bodyB`. Methods: `setLimits(min, max)`, `configureMotorVelocity(targetVelocity, factor)`, `configureMotorPosition(targetPosition, stiffness, damping)`, `setContactsEnabled(enabled)`, and `dispose()`.

### Queries

All queries refresh the query pipeline first and return public handles. `raycast(origin, direction, options?)` returns the closest `PhysicsRaycastHit` or `null`; `raycastAll` returns all hits sorted by distance. `queryPoint(point, options?)` and `queryShape(shape, position, rotation?, options?)` return colliders; `shapeCast(shape, position, direction, options?)` returns the closest `PhysicsShapeCastHit` or `null`. Hits have `collider`, `body` (or `null`), `distance`, `point`, and `normal`.

`PhysicsQueryOptions` filters: `excludeSensors?`, `excludeFixed?`, `excludeDynamic?`, `excludeKinematic?`, `excludeBody?`, `excludeCollider?`, and `filter?` (`(collider) => boolean`, return `true` to include). `PhysicsRaycastOptions` adds `maxDistance?` (default `1000`) and `solid?` (default `true`). `PhysicsShapeCastOptions` adds `maxDistance?`, `stopAtPenetration?` (default `true`), and `rotation?` (degrees).

Disposal is idempotent: `body.dispose()` removes its colliders and joints, and `physics.dispose()` removes the frame listener and frees the Rapier world. Calls after disposal throw `DISPOSED`.

Example: [physics.ts](examples/physics.ts).

## High-fidelity modeling, characters, surfaces, and environments

Example: [fidelity.ts](examples/fidelity.ts). The new systems are attached to the engine at `nx.textures`, `nx.materials`, `nx.modeling`, `nx.characters`, `nx.environments`, `nx.quality`, `nx.library`, `nx.generation`, and `nx.decals`. Generated models, characters, creatures, environments, lights, and attachments are runtime resources: scene documents serialize asset-instance attachments and record runtime or world attachments as a count that is not saved. Dispose runtime resources explicitly or dispose the scene or engine. Surface maps generated by `createSurface()` are runtime-only and are not written into scene documents.

### Procedural surfaces and layered materials

`nx.textures.createSurface(options)` returns a `NexusSurface` that owns six `NexusTexture` handles: sRGB `map`, linear `normalMap`, `roughnessMap` (green channel), `metalnessMap` (blue channel), `aoMap` (red channel), and `heightMap` (red channel, linear data). `SurfaceOptions`: `type` (`wood`, `concrete`, `stone`, `metal`, `rust`, `dirt`, `fabric`, `plastic`, `glass`, `organic`, `water`), `name?`, `width?` and `height?` (integers `16` to `1024`, default `256`), `seed?` (`0` to `2147483647`, default `1`), `colorA?`, `colorB?`, `repeat?` (`[u, v]`, default `[1, 1]`), `offset?`, `wrap?` (`repeat` or `clamp`), `detail?` (`0` to `4`, default `1`), `variant?`, `direction?` (`vertical` or `horizontal`), and `layers?` (up to eight). Named variants provide distinct material workflows: wood `oak`, `walnut`, `pine`, `maple`, `end-grain`; concrete `cast`, `board-formed`, `polished`, `weathered`; stone `marble`, `granite`, `slate`, `limestone`; metal `brushed`, `polished`, `painted`, `anodized`, `galvanized`; rust `light`, `heavy`; dirt `soil`, `mud`, `sand`; fabric `canvas`, `linen`, `twill`, `denim`, `leather`; plastic `gloss`, `matte`, `textured`; glass `clear`, `frosted`; organic `skin`, `hide`, `scales`; water `calm`, `rippled`. Unknown variants throw `INVALID_OPTION`. Generated surface sizes are multiplied by `QUALITY_PROFILES[pipeline quality].textureScale` and clamped to at least 16 pixels. Each layer has `type` (`wear`, `rust`, `dirt`, `scratches`, `wet`, `paint-chips`, `moss`, `cracks`, `fingerprints`, `oxidation`), optional `color`, `roughness`, `metalness`, `opacity?` (`0` to `1`, default `0.6`), `threshold?` (`0` to `1`), and `scale?` (`0.25` to `16`). Base patterns include directional wood grain and pores, worley aggregate and pores on concrete, stone veins, brushed metal with scratches, rust flakes, twill fabric weave, plastic scratches, organic pores, and water caustics. Noise uses integer frequencies so maps tile without seams. Generation is deterministic for a given seed and option set. `surface.dispose()` disposes all six map handles.

`nx.materials.createLayered(options)` generates a surface through the engine texture library and creates or reuses a built-in PBR material from it. `LayeredMaterialOptions`: `surface` (required), `name?`, `base?` (MaterialOptions), `layers?`, `seed?`, `size?` (square pixels `16` to `1024`, default `256`), `repeat?`, `normalStrength?` (`0` to `10`), `detail?`, `parallaxScale?` (`0` to `0.25`, default `0.02`), `variant?`, and `direction?` (`vertical` or `horizontal`). The generated maps are assigned to `map`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, and `heightMap`; the height map drives the two-sample steep parallax offset. Color defaults to white and roughness and metalness default to `1` so the maps drive shading, unless the base material explicitly sets those values or uses a preset. If material creation fails, the generated surface is disposed.

### Procedural modeling

`nx.modeling.create(options?)` returns a `NexusModelBuilder`. Options: `name?`, `quality?` (`standard`, `high`, `ultra`, `cinematic`; default `high`), `merge?` (default `true`), and `palette?`. Builder methods: `add(part)` for `box`, `roundedBox`, `cylinder`, `sphere`, `capsule`, `torus`, `profile` (extrude with bevel), `lathe`, `tube`, `loft` (smooth superellipse skin between `LoftSection` cross-sections, for sculpted upholstery and organic forms), and `cushion` (puffed padded block with crowned faces and rounded edges) primitives with transform, material, and shadow fields; `stitches(options)` for a row of modeled thread stitches along a seam (`StitchesOptions`: `from`, `to`, `normal?`, `spacing?`, `length?`, `thickness?`, `height?`, `material?`); `addGeometry(geometry, options?)` for an existing Three.js `BufferGeometry` kept as a separate unmerged mesh; `fasteners(options)` for bolts, screws, rivets, and nuts; `panel(options)` for a beveled inset panel with corner fasteners; `pipe(options)` for a tube run with flange rings; `hinge(options)` for knuckles, leaves, and screws; `vent(options)` for a framed louvered grille; and `brace(options)` for a structural strut. Material references accept a palette key (`wood`, `metal`, `leather`, `dark`, `accent`, `emissive`, `glass`, `fabric`, `stone`, `plastic`, `rust`, `organic`), a `NexusMaterial`, or `MaterialOptions`. Parts are merged by material into one mesh per material unless `merge: false`. Built meshes contain standard position, normal, and UV attributes; merged parts are non-indexed. `build()` returns a `NexusModel` with `stats`, `bounds`, and `instantiate(options)`. Empty builders throw `INVALID_OPTION` with path `model.parts`.

`nx.modeling.build(preset, options?)` builds one of 17 procedural presets: `table`, `desk`, `chair`, `cabinet`, `door`, `shelf`, `bed`, `workbench`, `lab-bench`, `machine`, `server-rack`, `console`, `crate`, `pipe-run`, `window`, `vehicle`, and `electronics`. The `window` preset (category `architecture`, variants `casement` and `sliding`) models wall casing, sill, wooden or metal sash frames, insulated glass panes, tracks or hinges, and metal hardware. The `vehicle` preset (category `vehicle`, variants `van` and `pickup`) models a chassis, body tub, cabin or cargo box, four wheels with rims and lug bolts, glazing, lights, grille vent, mirrors, and exhaust. The `electronics` preset (category `electronics`, variants `workstation` and `tower`) models a computer tower with glass side panel, fans, front vent, and rear panel, plus a desk, monitor, key grid keyboard, mouse, and routed cables in the workstation variant. Options: `name?`, `quality?`, `width?`, `height?`, `depth?`, `variant?`, `seed?`, `detail?` (`0.25` to `2`), and `palette?`. Quality profiles change real geometry: bevel segments, lathe and cylinder radial segments, pipe segments, hinge knuckles, fastener detail, rack tray density, and pedestal or brace detail increase from `standard` through `cinematic`; detail also scales fastener and pattern counts. Presets are built from beveled planks, reinforced aprons, shaped legs, drawers, hinges, handles, vents, grilles, pipes, gauges, displays, cables, bolts, and related construction rather than simple primitive boxes. The desk preset includes edge-banded plank tops, a stitched leather writing pad, a framed modesty panel, leveling feet, drawer slides, a cable grommet with routed cable and tray, and pedestal hardware; the chair preset includes a crowned cushion with stitch rows, lofted curved backrests, padded arm caps with bolts, corner blocks with screws, and a slatted dining variant. `nx.modeling.presets()` returns metadata (`preset`, `name`, `category`, `description`, `tags`, `defaultSize`, `materialSlots`, `variants`).

`model.instantiate(options)` places a cloned group in a scene as a runtime attachment and returns a `NexusModelInstance` with `setPosition`, `setRotation`, `setScale`, `setVisible`, and `dispose`. Instances share template geometry and engine-owned materials. Disposing a model disposes all of its live instances and its geometry; it does not dispose palette materials, which belong to the material library. Default palette materials are created lazily with layered surfaces (wood, metal, gunmetal, brass, glass, canvas, stone, polymer, rust, hide) or built-in options (emissive indicator).

### Characters and creatures

`nx.characters.createCharacter(options)` builds a skinned humanoid with real bones, skin indices, skin weights, and skinned meshes. `CharacterOptions`: `scene`, `name?`, `preset?` (`scout` or `sentinel`, default `scout`), `height?` (`1.2` to `2.6`, default `1.8`), `build?` (`slim`, `athletic`, `heavy`), `seed?`, `skinColor?`, `accentColor?`, and `placement?` (`position`, `rotation`, `scale`, `visible`, `castShadow`, `receiveShadow`). The humanoid rig has 23 bones and eight clips: `idle`, `walk`, `run`, `turn`, `reach`, `attack`, `hit`, and `fall`.

`nx.characters.createCreature(options)` builds original skinned creatures: `hollow-stalker` (elongated stance, 28 bones) and `mire-crawler` (low multi-limbed silhouette, 34 bones). Options: `scene`, `name?`, `preset?`, `seed?`, `bodyColor?`, `membraneColor?`, `eyeColor?`, and `placement?`. Both provide ten clips including `idle`, `walk`, `run`, `turn`, `stalk`, `lunge`, and `roar`.

`NexusCharacter` has `object`, `rig`, `animator`, `stats`, placement setters, `play`, `setState`, `setStateMachine`, `setLookAt`, `setIk`, `setGroundHeight`, `consumeRootMotion`, `update`, `snapshot`, and `dispose`. `NexusRigAnimator` adds `trigger`, `setAdditive`, `pause`, `resume`, and `setSpeed`. State machines use `CharacterStateDefinition`, `CharacterTransitionDefinition` (optional trigger and crossfade duration), and `CharacterStateMachineOptions`. Two-bone IK targets use `RigIkTarget` and look-at uses `CharacterLookAtOptions`. Animation supports crossfades, additive overlays, root motion accumulation, foot grounding, and secondary motion on tails, chains, or membranes. `nx.characters.snapshot()` returns live character, active animation, bone, and triangle counts. `nx.characters.list()` returns a fresh copy. Characters update automatically each rendered frame through the engine loop and `renderFrame(deltaSeconds)`; manual `character.update(deltaSeconds)` is also available. Character materials belong to the engine material library; character disposal releases skinned geometry and skeleton resources but not shared materials.

`nx.characters.importAsset(options)` wraps a loaded skinned glTF/GLB asset in the character workflow without rebuilding its skeleton. `ImportedCharacterOptions`: `scene`, `asset`, `name?`, `placement?`, `rootMotionBone?` (bone name), and `animation?` (clip name or index). The returned `NexusImportedCharacter` has `object`, `stats` (`bones`, `skinnedMeshes`, `vertices`, `triangles`, `materials`, `clips`, `morphTargets`, `uvSets`, `vertexColors`, `tangents`), `clipNames`, `morphTargets`, placement setters, `setMorphTarget(mesh, target, weight)`, `play`, `setLayer`, `setAdditive`, `setStateMachine`, `setState`, `trigger`, `setBlendTree`, `setBlendParameter`, `setAnimationEvents`, `onAnimationEvent`, `setFootPlacement`, `setSecondaryMotion`, `setLookAt`, `setIk`, `setRootMotionBone`, `consumeRootMotion`, `pause`, `resume`, `setSpeed`, `setTime`, `update`, `snapshot`, and `dispose`. Clip layers crossfade independently, additive layers use `AnimationUtils.makeClipAdditive`, look-at and two-bone IK resolve bones by imported names, and root motion accumulates the selected bone delta in character-local space. A one-dimensional blend tree (`ImportedBlendTreeOptions`: `parameter?`, `value?`, ordered `entries` of `{ clip, threshold }`, `speed?`) blends adjacent clips by weight and synchronizes normalized clip time. Animation events (`ImportedAnimationEvent`: `clip`, `name`, `normalizedTime`, `payload?`) fire through `onAnimationEvent(callback)` only when `update()` crosses their phase, not on `setTime()` seeks. Foot placement (`ImportedFootPlacementOptions`: `enabled?`, optional `feet`, `groundHeight?`, `maxStep?`, `weight?`) lifts foot or ankle bones toward the ground with two-bone IK and auto-detects names containing `foot` or `ankle`. Secondary motion (`ImportedSecondaryMotionOptions`: `enabled?`, optional `chains` of `ImportedSecondaryMotionChain`, `stiffness?`, `damping?`, `intensity?`, `gravity?`) simulates damped spring sway on child bone chains and auto-detects hair, cape, cloth, tail, skirt, ear, cable, chain, plume, tentacle, feather, and scarf bones. `snapshot()` includes `blendTree`, `animationEvents`, `footPlacement`, and `secondaryMotion`. A scene dispose listener disposes each imported character automatically. `nx.characters.listImported()` returns live imported handles and `nx.characters.snapshot().importedCharacters` counts them. The engine throttles automatic `characterManager.update` calls by `QUALITY_PROFILES[pipeline quality].animationInterval`; manual `update` remains immediate.

### Environments

`nx.environments.build(options)` constructs a modular interior. `EnvironmentBuildOptions`: `scene`, `preset?` (`room`, `laboratory`, `industrial`, `corridor`, `office`, `server-room`, `underground`, `medical`; default `room`), `name?`, `width?` (`1.5` to `60`), `height?` (`2` to `15`), `depth?` (`1.5` to `60`), `quality?`, `detail?` (`0.5` to `2`), `seed?`, `lighting?` (default `true`), `props?` (default `true`), `palette?`, `position?`, and `rotation?`. Default dimensions per preset are listed by `nx.environments.presets()` and match believable room scale (for example a room is `5 x 3 x 6` meters). Each build places a floor slab with beveled tiles, four paneled walls with wainscot, upper panels, pilasters, baseboards, cornice, and door openings, a ceiling with beams and recessed emissive fixtures, wall vents, wall signage, ceiling pipe and cable runs where appropriate, a leaning displaced panel, doors, and preset-specific furniture and equipment props built through `nx.modeling`. Stats report `walls`, `panels`, `floorTiles`, `lightFixtures`, `props`, `lights`, `triangles`, `templates`, and `doors`. Lighting uses a hemisphere fill plus up to five non-shadowed point lights sampled from fixture positions. `setLightingEnabled(boolean)` switches environment-owned lights without removing them. `dispose()` removes props, lights, templates, and the root. The room shell and its props are runtime attachments and are not written into scene documents.

## Asset quality, library, and generation adapters

### Asset quality validation

`nx.quality.validate(options)` inspects a scene without changing it. `AssetQualityOptions`: `scene`, `category?` (`furniture`, `character`, `creature`, `mechanical`, `architecture`, `prop`, `environment`, `generic`; default `generic`), `maxTriangles?`, `maxDrawCalls?`, `maxMaterials?`, `maxTextureSize?` (default `4096`), and `requireTextures?` (default `true`). Budget defaults depend on category. Each `QualityReport` contains `assetName`, `category`, `passed` (no error-severity issues), `score` (`100 - 18 * errors - 4 * warnings`, clamped to `0` to `100`), `metrics`, `issues`, and `visualReview`.

Measured checks include missing or invalid geometry, non-finite positions, missing or zero-length normals, missing UVs, degenerate triangles, zero-length or non-finite tangents, normal-mapped meshes without tangents, missing materials, duplicate materials, untextured assets, disposed textures or attachments, triangle, draw-call, and material budgets, texture edge size, implausible bounds and origin checks, furniture scale and material variety, mechanical material and detail expectations, environment scale, skinned meshes, skeleton complexity, non-Bone skeleton entries, skin attributes, unweighted and unnormalized skin weights, animation data, and LOD level count and distance ordering. Issue codes include `degenerate-triangles`, `missing-normals`, `invalid-normals`, `missing-tangents`, `invalid-tangents`, `missing-material`, `duplicate-material`, `untextured-asset`, `missing-texture`, `disposed-texture`, `disposed-attachment`, `triangle-budget-exceeded`, `draw-call-budget-exceeded`, `material-budget-exceeded`, `texture-size-exceeded`, `low-geometry-detail`, `implausible-bounds`, `bounds-origin-check`, `missing-skinned-mesh`, `skeleton-too-simple`, `invalid-skeleton`, `invalid-skeleton-bones`, `missing-skin-attributes`, `unweighted-vertices`, `unnormalized-weights`, `missing-animation-data`, `lod-insufficient-levels`, `lod-distances-unordered`, and `no-renderable-geometry`. Geometry, material, and texture checks inspect only meshes and scene materials used by the validated scene; unused engine materials, textures, and templates do not affect the report. `quality.categories()` returns supported categories. Character and creature checks read generated attachment stats for clip and bone counts. `visualReview` always has `recommended: true`, category-specific `views` and `checklist`, and a note that numeric checks cannot judge artistic quality; a `visual-inspection-required` review issue is always added. Automated validation never claims that an asset looks good: render screenshots and review the listed views before accepting an asset.

### Reusable asset library

`nx.library` catalogues 17 models (`model/<preset>`), 8 environments (`environment/<preset>`), 2 characters (`character/scout`, `character/sentinel`), and 2 creatures (`creature/hollow-stalker`, `creature/mire-crawler`). Each `AssetLibraryEntry` has `id`, `name`, `kind` (`model`, `character`, `creature`, `environment`), `category`, `description`, `tags`, `variants`, `qualityProfiles`, `dependencies`, `version`, `source` (`builtin`, `asset`, or `url`), `preview` (image URL or null), `metadata` (integration metadata), and `license` (string or null). Dependencies are entry ids such as `model/table` or capability descriptors such as `palette:wood`, `rig:stalker-28`, or `animation:ten-clips`. `list(filter?)` supports `kind`, `category`, `tag`, `variant`, `quality`, and free-text `query`; results are copies sorted by kind and name. `get(id)` and `variants(id)` throw `INVALID_OPTION` for unknown ids. `categories()` and `tags()` list distinct values. `build(id, options)` creates a live asset with `scene`, `quality?`, `variant?`, `name?`, `position?`, `rotation?`, `scale?`, `seed?`, and `palette?`; environment entries also accept palette overrides. Invalid variants throw `INVALID_OPTION` with path `library.build.variant`. Model entries return a `NexusModelInstance`, environment entries a `NexusEnvironment`, character and creature entries a `NexusCharacter`, and live-asset entries a `NexusAssetInstance` inside `AssetLibraryBuildResult` (`entryId`, `kind`, `variant`, `asset`). A library-built model keeps its hidden template alive for its instances and disposes that template when its last instance is disposed, so `nx.modeling.list()` returns to its previous size.

`register(options)` adds a custom entry from `{ asset }` (a live `NexusAsset` handle) or `{ url, format? }` (an external glTF/GLB URL). `AssetLibraryRegisterOptions`: `id` (lowercase path id), `name`, `kind`, `source`, `category?`, `description?`, `tags?`, `variants?`, `qualityProfiles?`, `dependencies?`, `version?` (semver), `preview?`, `metadata?`, and `license?`. `replace(id, options)` updates any entry, including built-ins, and can swap its source. `unregister(id)` removes custom entries only; built-ins throw `INVALID_OPTION`. `instantiate(id, options)` is the async loader for URL-backed entries: it loads the URL through `nx.assets`, creates a `NexusAssetInstance` in `scene`, and releases its temporary load handle. `validate(id)` returns `AssetLibraryValidationReport` (`entryId`, `valid`, `score`, `issues`, `asset` validation report or null, `inspection` or null) covering id, name, description, version, tags, duplicates, missing entry dependencies, live asset validation and import warnings, and disposed sources; URL content is checked when instantiated. `dependencies(id, { recursive? })` returns `AssetLibraryDependency` rows (`entryId`, `dependency`, `kind`: `entry` or `capability`, `targetEntryId`, `exists`). Custom entries are cleared when the engine is disposed.

### Generation adapter interface

`nx.generation` is a modular adapter registry for external and local asset creation tools. The engine does not contain a machine-learning generator and does not claim to sculpt or generate assets from text on its own. `register(adapter)` accepts an object with `id`, `name`, `description`, `capabilities()`, and `generate(request)`. Capabilities list supported `GenerationTaskKind` values (`text-to-3d`, `image-to-3d`, `character-generation`, `rigging`, `animation-generation`, `motion-capture`, `procedural-asset`), `available`, optional `reason`, and optional `requiresCredentials`. Adapters are optional, user-supplied modules; the core engine requires no API keys and hardcodes no paid service. `adapters()` returns `GenerationAdapterInfo` metadata. `generate(adapterId, request)` validates `GenerationRequest` (`kind`, `prompt`, optional `imageUrl`, `libraryEntryId`, `variant`, scalar `parameters`) and calls the adapter; unavailable adapters and unsupported task kinds throw `INVALID_OPTION`, and adapter failures surface with `ASSET_LOAD_FAILED` when they are not already `NexusError` values. Credentials stay in the application and must not be placed in request parameters.

`importAsset(asset, options)` accepts a `GeneratedAsset` descriptor (`id`, `name`, `kind`, `format` = `glb`, `gltf`, or `nexus-library`, `source`, scalar `metadata`). `nexus-library` descriptors build the named library entry; `glb` and `gltf` descriptors load through `nx.assets` from `source.url` or in-memory `source.data` bytes and instantiate the asset. Standalone `animation` descriptors are rejected with `ASSET_UNSUPPORTED`. `GenerationImportOptions`: `scene`, `name?`, `position?`, `rotation?`, `scale?` (applies to glTF and GLB imports), and `category?` for validation. The result contains `asset`, the imported live handle (`NexusAssetInstance`, `NexusModelInstance`, `NexusEnvironment`, or `NexusCharacter`), and a `validation` report from `nx.quality.validate()`. Bytes passed as `source.data` require `Blob` and `URL.createObjectURL` support.

The built-in `local-library` adapter is registered by default. It advertises only `procedural-asset`, requires no credentials, and selects built-in library entries by explicit `libraryEntryId` or by deterministic keyword matching against entry ids, names, categories, tags, and descriptions. It never calls a network service and its metadata says clearly that no machine-learning generation is used. It can be unregistered with `unregister('local-library')`.

## Professional asset workflow and realism

Example: [professional.ts](examples/professional.ts).

### Asset import inspection, warnings, and morph targets

`nx.assets.load()` keeps the complete glTF/GLB hierarchy, submeshes, material assignments, UV sets, vertex colors, tangents, normals, skins, animation clips, and embedded or external textures. `nx.assets.inspect(asset)` now reports `extensionsUsed`, `extensionsRequired`, `unsupportedExtensions`, `warnings`, plus per-asset `morphTargets` counts and per-mesh `morphTargets`, `uvSets`, `vertexColors`, and `tangents`. `NexusAsset.warnings` and the inspection report each `AssetImportWarning` (`code`: `unsupported-extension` or `unsupported-material-extension`, `message`, `extension?`, `suggestion`) when the source declares glTF extensions the loader does not implement; required unsupported extensions still reject with `ASSET_UNSUPPORTED`. Supported extensions include Draco, Meshopt, KTX2, WebP/AVIF textures, texture transform, lights, GPU instancing, and the KHR/EXT PBR material extensions. Instances expose `morphTargets` (`AssetMorphTargetInfo`: `mesh`, `meshPath`, `target`, `index`, `weight`) and `setMorphTarget(mesh, target, weight)`. Material inspection `features` lists clearcoat, transmission, sheen, specular, iridescence, anisotropy, dispersion, bump, vertex colors, emissive, and the corresponding map slots. Loading progress, cache sharing, instancing, and reference-counted disposal stay unchanged.

### Texture settings and professional PBR maps

Every `NexusTexture` exposes `settings` (`TextureSettings`: `repeat`, `offset`, `rotation` in degrees around the center, `anisotropy` 1 to 16, `generateMipmaps`, and `wrap`) and `configure(partial)`, which updates all active views. Color textures use sRGB; data textures use linear color space. Mipmapped textures use `LinearMipmapLinearFilter`; disabling mipmaps switches to `LinearFilter`. Procedural and loaded textures accept the same fields. Material options now support `bumpMap`, `bumpScale`, `clearcoatMap`, `clearcoatRoughnessMap`, `clearcoatNormalMap`, `clearcoatNormalScale`, `sheenColorMap`, `sheenRoughnessMap`, `specularIntensityMap`, `specularColorMap`, `iridescenceMap`, `iridescenceThicknessMap`, `anisotropyMap`, and `anisotropyRotation` (degrees, converted to radians). These fields apply to physical materials, serialize in scene documents, and round-trip through validation. Decals accept `resolution: 128 | 256 | 512`; the 128-pixel logical design grid is scaled by an integer factor to the requested pixel size, so text and symbols keep crisp pixel edges at close range.

### Imported characters and animation

See `nx.characters.importAsset()` above. Imported assets keep their own bone hierarchy and clip names, so no humanoid rig conversion is needed. Facial animation uses morph targets through `setMorphTarget`, while body motion uses base clips, named layers, additive overlays, state machines, look-at, two-bone IK, and root motion. Playback supports loop modes, speed, weight, crossfade time, pause, resume, `setTime(seconds)` (seeks the base action and every named layer, and resynchronizes root motion without adding seek displacement), and manual `update(deltaSeconds)`. Each base action and named layer owns an independent action and clip copy, so layers that use the same clip stay independent; clip names used by the base action are rejected for layers. Crossfaded-out actions are stopped and uncached after their fade completes. Secondary motion can be layered as additive clips or authored into clips. The engine never claims to generate professional monster meshes procedurally: use external DCC tools or generators to author skinned GLBs, then load and drive them with this workflow.

### Quality profiles

`QUALITY_PROFILES` maps each pipeline preset to a `QualityProfileSpec`: `low` (`renderScale` from the pipeline preset, `shadowMapSize` 512, `textureScale` 0.25, `lodDistanceScale` 1.5, `geometryProfile` `standard`, `animationInterval` 0.05 s), `medium` (1024, 0.5, 1.25, `standard`, 1/30 s), `high` (2048, 1, 1, `high`, 0), `ultra` (4096, 1, 0.85, `ultra`, 0), and `cinematic` (4096, 1, 0.75, `cinematic`, 0). `nx.quality.profiles()` returns copies. `nx.quality.applyProfile(profile, { scene?, shadows?, lods? })` validates the profile, applies the pipeline quality, disposes old shadow maps and resizes every shadow-casting light, updates every LOD group distance scale, and returns `QualityProfileApplyReport`. Without `scene`, every live scene is updated and `sceneId` reports the active scene (or the first live scene); pass `scene` to restrict the update to one scene. New surface textures created after the change use the profile's texture scale. Built library characters and creatures use their own preset geometry quality; for lower profiles pass explicit geometry quality when building models directly.

### Visual benchmark and external asset integration

The benchmark page at `/benchmark.html` (`demo/benchmark.html`, `demo/benchmark.ts`) builds one controlled strip with a wooden desk, detailed chair, industrial machine, 14 realistic material samples, an imported skinned technician GLB, an original horror creature, and an industrial laboratory interior. Eight camera views (`overview`, `desk`, `chair`, `machine`, `materials`, `character`, `creature`, `laboratory`) are driven by `window.__nexusVisualBenchmark`. The technician asset is original CC0 data generated by `scripts/generate-benchmark-character.mjs` with a 19-joint skeleton, 8 skinned primitives, vertex colors, tangents, 2 morph targets, and 4 animation clips. `tests/browser/visual-benchmark.spec.ts` checks both backends and captures review screenshots when `VISUAL_BENCHMARK_SHOTS` is set. External generators integrate by producing glTF/GLB files and registering or loading them through `nx.assets` and `nx.library`; the generation adapter interface stays unchanged and no paid service is required.

## Errors

All validation and lifecycle errors use `NexusError` (or the shared `isNexusError(value)` type guard). `NexusErrorOptions`: `path?`, `hint?`, and `cause?`. A `NexusError` has `code: NexusErrorCode`, `message`, `path?`, `hint?`, `cause?` (native `Error` cause), and `toJSON()` returning `{ name, code, message, path?, hint?, cause? }` where `cause` is converted to a string.

The 19 stable codes are: `INVALID_OPTION`, `CANVAS_NOT_FOUND`, `INVALID_CANVAS`, `INIT_FAILED`, `RENDER_FAILED`, `DISPOSED`, `SCENE_DISPOSED`, `UNKNOWN_SCENE`, `UNKNOWN_CAMERA`, `NO_ACTIVE_CAMERA`, `RESOURCE_DISPOSE_FAILED`, `TEXTURE_LOAD_FAILED`, `UNKNOWN_TEXTURE`, `UNKNOWN_MATERIAL`, `MATERIAL_COMPILE_FAILED`, `ASSET_LOAD_FAILED`, `ASSET_INVALID_FORMAT`, `ASSET_UNSUPPORTED`, and `ASSET_ABORTED`. Every code has a cause and a fix in [ERRORS.md](ERRORS.md).

Example: [errors.ts](examples/errors.ts).

## Capabilities and diagnostics

`nx.capabilities.snapshot()` returns a fresh `CapabilitiesSnapshot` and does not change engine state. Every capability has `{ status, detail }`, where status is `supported`, `conditional`, or `unsupported`; `conditional` means the feature works only under the conditions in `detail`. Reading the snapshot after disposal is safe.

Fields: `backend`, `fallbackReason`, `backends` (`webgpu`, `webgl2`), `materials` (`models`, `presets`, `features`, `customMaterials`, `compile`), `textures` (`proceduralTypes`, `wrapModes`, `maxProceduralSize`, `procedural`, `loadedImages`, `formats`), `lighting` (`lightTypes`, `environmentPresets`, `shadows`, `shadowCasters`, `shadowMapSize`, `shadowsEnabled`), `shaders` (`nodeMaterials`, `customMaterialTypes`, `compileReports`, `compileCache`), `postProcessing` (`qualityPresets`, `effects`: `{ name, status, detail, enabled, fallbackActive }[]`), `physics`, `deviceLimits`, and `restrictions`. `deviceLimits.source` is `webgpu`, `webgl2`, or `unavailable`; `deviceLimits.limits` maps WebGPU limit names or WebGL2 parameter names such as `MAX_TEXTURE_SIZE` to numbers; `deviceLimits.features` lists WebGPU device features and is empty for WebGL2. `textures.formats` describes procedural RGBA8 output, browser-decoded image formats (PNG, JPEG, WebP, GIF, AVIF when supported), and glTF Draco/KTX2 decoder support through `options.decoderPath`. `postProcessing.effects` reports current runtime state from the pipeline snapshot: `enabled` shows active effects, `fallbackActive` shows whether a fallback path is running, and `status` is `supported` for an enabled effect running its primary path without fallback (and for particles) and `conditional` otherwise because a fallback exists. For `particles`, `enabled` reflects whether the active scene has particle systems and `fallbackActive` reflects whether any active particle system uses the Points fallback. `physics` is conditional because Rapier is optional in `nexus3d/physics`. `restrictions` lists active API limits such as supported custom material types and device-size limits, plus backend notes: WebGL2 reports that WebGPU-only features are unavailable, and a WebGPU device without `rg11b10ufloat-renderable` reports the screen-space GI fallback. On a WebGL2 fallback, `backends.webgpu` reports the fallback reason.

`nx.diagnostics` records recent engine diagnostics (capacity 100 entries, oldest dropped first): `history()` returns a copy oldest first; `snapshot()` returns `{ backend, capacity, entries, counts }` with `counts: { error, warning, info, total }`; `explain(error, context?)` returns a `NexusDiagnostic` without recording it; `clear()` empties history and returns the API. History records every `NexusError` reported through the engine's error path (runtime `error` event and `onError`, plus disposal failures), errors thrown by `nx.renderFrame()`, failed `nx.materials.compile()` calls, a `BACKEND_FALLBACK` warning when `createNexus({ backend: 'auto' })` starts on WebGL2, and a `MATERIAL_UNSUPPORTED` warning for each fresh `nx.materials.compile()` result with `status: 'unsupported'` (cached results do not add a second warning). Errors thrown synchronously by other manager methods are not added automatically; pass them to `diagnoseError()` or `nx.diagnostics.explain()` to get a structured report. `history()`, `snapshot()`, `explain()`, and `clear()` remain readable after disposal.

`diagnoseError(error, context?)` converts any thrown value into a `NexusDiagnostic`. Nexus errors use their `NexusErrorCode` catalog entry; other values use `UNKNOWN_ERROR`. A `NexusDiagnostic` has `id` (for example `NEXUS3D-1001`), `code`, `category`, `severity`, `subsystem`, `summary`, `explanation`, `message`, `api`, `causes`, `solutions`, and optional `path`, `hint`, `backend`, `cause`, and `frame`. Warning codes are `BACKEND_FALLBACK` (`NEXUS3D-W001`) and `MATERIAL_UNSUPPORTED` (`NEXUS3D-W002`); unknown errors use `UNKNOWN_ERROR` (`NEXUS3D-9000`). `DiagnosticContext` can supply `backend`, `path`, and `frame`. The full code table is in [ERRORS.md](ERRORS.md#structured-diagnostics).

```ts
// excerpt: docs/examples/capabilities-diagnostics.ts
  const snapshot: CapabilitiesSnapshot = capabilities.snapshot();
  const webgpuStatus: CapabilityStatus = snapshot.backends.webgpu.status;
  const firstRestriction: Capability | undefined = snapshot.restrictions[0];
  const limits: DeviceLimitsSnapshot = snapshot.deviceLimits;
```

Example: [capabilities-diagnostics.ts](examples/capabilities-diagnostics.ts). `nexus3d-api.json` (exported as `nexus3d/api.json`) is the machine-readable API index; it is generated from the TypeScript source with `npm run api:metadata` and checked by a unit test.

## Developer tooling (not public exports)

The developer CLI, QA harness, and MCP server are internal tools built from `src/cli/` into `dist/`. They add no exports to `nexus3d` or `nexus3d/physics`, and `nexus3d-api.json` does not describe them. Their behavior is documented in the AI and tooling guides:

| Tool | Surface | Reference |
| --- | --- | --- |
| Developer CLI | `nexus3d` bin (`dist/cli.js`): `doctor`, `inspect [project]`, `inspect api`, `inspect scene`, `validate [project]`, `validate scene`, `generate scene`, `build`, `benchmark`, `qa`, `mcp`, `version`, `help`. All commands support `--json` and `--project <dir>`; exit codes are `0`, `1`, and `2`. | [docs/CLI.md](CLI.md) |
| MCP server | `nexus3d mcp` over stdio JSON-RPC 2.0 with 9 tools and 13 resources. Uses existing CLI and engine code, no second renderer, preview-first scene JSON writes inside the project root. | [docs/MCP.md](MCP.md), [docs/ai/MCP_INTEGRATION.md](ai/MCP_INTEGRATION.md) |
| Quality assurance | `nexus3d qa` runs 27 rendering, backend, shader, and visual regression tests in a browser and writes a structured report on every run. | [docs/QA.md](QA.md) |
| Shaders | Built-in materials, TSL `NodeMaterial` custom materials, compile reports and cache, GLSL limitation, and warm-up. | [docs/SHADERS.md](SHADERS.md) |
| AI documentation | Architecture, rules, workflow, examples, integration, scene format, diagnostics, performance, and MCP guides. | [docs/ai/AI_GUIDE.md](ai/AI_GUIDE.md) |

## Checking docs with the repository

- `npm run typecheck` type-checks every file in `docs/examples/`, including the guide app and `ai-workflow.ts`.
- `npm run build:guide` builds the guide app from the documented example.
- `npm run api:metadata:check` checks that `nexus3d-api.json` matches the TypeScript source.
- `npm test` runs documentation coverage tests: every public export has an index row and a compiled example that mentions it; every error code has a catalog entry with cause and fix; every documented code block matches a compiled file where marked; every local Markdown link and heading anchor resolves across README, AI_USAGE, AGENTS.md, CHANGELOG, and `docs/` (including `docs/ai/`); the AI documentation set is complete and lists every engine and CLI diagnostic code; and package metadata, `AGENTS.md`, and `docs/ai/` are shipped.
- `npm run verify` runs typecheck, unit tests, all builds, the install gate, and browser tests, including the built guide app and the runtime browser test for `ai-workflow.ts` (`tests/browser/ai-workflow.spec.ts` through `demo/ai-workflow-fixture.html`).
