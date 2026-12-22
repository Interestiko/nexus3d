import { createNexus } from 'nexus3d';
import type {
  AssetAnimationInfo,
  AssetBounds,
  AssetCategory,
  AssetInspection,
  AssetLibraryApi,
  AssetLibraryBuildOptions,
  AssetLibraryBuildResult,
  AssetLibraryEntry,
  AssetLibraryKind,
  AssetLibrarySearch,
  AssetMaterialInfo,
  AssetMeshInfo,
  AssetNodeInfo,
  AssetOptimizationReport,
  AssetOptimizationTotals,
  AssetOptimizeOptions,
  AssetQualityOptions,
  AssetTextureInfo,
  AssetValidationIssue,
  AssetValidationIssueCode,
  AssetValidationOptions,
  AssetValidationReport,
  BraceOptions,
  CharacterAnimatorSnapshot,
  CharacterBuild,
  CharacterKind,
  CharacterLookAtOptions,
  CharacterLoopMode,
  CharacterManagerApi,
  CharacterManagerSnapshot,
  CharacterOptions,
  CharacterPlacement,
  CharacterPlayOptions,
  CharacterPreset,
  CharacterSnapshot,
  CharacterState,
  CharacterStateDefinition,
  CharacterStateMachineOptions,
  CharacterStats,
  CharacterTransitionDefinition,
  CreatureOptions,
  CreaturePreset,
  DecalDesign,
  DecalManagerApi,
  DecalManagerSnapshot,
  DecalOptions,
  DecalTarget,
  EnvironmentBuildOptions,
  EnvironmentManagerApi,
  EnvironmentPresetInfo,
  EnvironmentStats,
  FastenerKind,
  FastenerOptions,
  GeneratedAsset,
  GeneratedAssetSource,
  GenerationAdapter,
  GenerationAdapterCapabilities,
  GenerationAdapterInfo,
  GenerationImportOptions,
  GenerationImportResult,
  GenerationManagerApi,
  GenerationRequest,
  GenerationTaskKind,
  HingeOptions,
  InteriorPreset,
  LayeredMaterialOptions,
  LoftSection,
  ModelBounds,
  ModelBuilderOptions,
  ModelInstanceOptions,
  ModelMaterialKey,
  ModelMaterialPalette,
  ModelingApi,
  ModelPreset,
  ModelPresetCategory,
  ModelPresetInfo,
  ModelPresetOptions,
  ModelPrimitive,
  ModelStats,
  NexusAsset,
  NexusCharacter,
  NexusDecal,
  NexusEnvironment,
  Nexus,
  NexusModel,
  NexusModelBuilder,
  NexusModelInstance,
  NexusRig,
  NexusRigAnimator,
  NexusSurface,
  PanelOptions,
  PipeOptions,
  QualityIssue,
  QualityIssueCategory,
  QualityIssueSeverity,
  QualityMetrics,
  QualityProfile,
  QualityReport,
  QualityValidatorApi,
  RawGeometryOptions,
  RigIkTarget,
  StitchesOptions,
  RigSnapshot,
  SurfaceLayerOptions,
  SurfaceLayerType,
  SurfaceOptions,
  SurfaceType,
  VentOptions,
  VisualReviewGuidance,
} from 'nexus3d';

// This exported type references every new public type so the example fails typecheck if any name disappears.
export interface FidelityTypeCheck {
  surface: [SurfaceType, SurfaceLayerType, SurfaceLayerOptions, SurfaceOptions, NexusSurface];
  layered: LayeredMaterialOptions;
  modeling: [
    QualityProfile,
    ModelMaterialKey,
    ModelMaterialPalette,
    ModelPreset,
    ModelPresetCategory,
    ModelPresetInfo,
    ModelBounds,
    ModelStats,
    ModelPresetOptions,
    ModelBuilderOptions,
    FastenerKind,
    FastenerOptions,
    PanelOptions,
    PipeOptions,
    HingeOptions,
    VentOptions,
    BraceOptions,
    RawGeometryOptions,
    ModelPrimitive,
    NexusModelBuilder,
    ModelInstanceOptions,
    NexusModelInstance,
    NexusModel,
    ModelingApi,
  ];
  characters: [
    CharacterKind,
    CreaturePreset,
    CharacterPreset,
    CharacterBuild,
    CharacterStats,
    CharacterPlacement,
    CharacterOptions,
    CreatureOptions,
    RigIkTarget,
    CharacterLookAtOptions,
    CharacterState,
    CharacterLoopMode,
    CharacterPlayOptions,
    CharacterStateDefinition,
    CharacterTransitionDefinition,
    CharacterStateMachineOptions,
    RigSnapshot,
    CharacterAnimatorSnapshot,
    CharacterSnapshot,
    NexusRig,
    NexusRigAnimator,
    NexusCharacter,
    CharacterManagerSnapshot,
    CharacterManagerApi,
  ];
  environments: [InteriorPreset, EnvironmentPresetInfo, EnvironmentStats, EnvironmentBuildOptions, NexusEnvironment, EnvironmentManagerApi];
  quality: [
    AssetCategory,
    QualityIssueSeverity,
    QualityIssueCategory,
    QualityIssue,
    QualityMetrics,
    VisualReviewGuidance,
    QualityReport,
    AssetQualityOptions,
    QualityValidatorApi,
  ];
  library: [AssetLibraryKind, AssetLibraryEntry, AssetLibrarySearch, AssetLibraryBuildOptions, AssetLibraryBuildResult, AssetLibraryApi];
  assetPipeline: [
    NexusAsset,
    AssetInspection,
    AssetBounds,
    AssetNodeInfo,
    AssetMeshInfo,
    AssetMaterialInfo,
    AssetTextureInfo,
    AssetAnimationInfo,
    AssetValidationIssueCode,
    AssetValidationIssue,
    AssetValidationOptions,
    AssetValidationReport,
    AssetOptimizeOptions,
    AssetOptimizationTotals,
    AssetOptimizationReport,
  ];
  decals: [DecalDesign, DecalOptions, DecalTarget, NexusDecal, DecalManagerSnapshot, DecalManagerApi];
  sculpting: [LoftSection, StitchesOptions];
  generation: [
    GenerationTaskKind,
    GenerationAdapterCapabilities,
    GenerationAdapterInfo,
    GenerationRequest,
    GeneratedAssetSource,
    GeneratedAsset,
    GenerationAdapter,
    GenerationImportOptions,
    GenerationImportResult,
    GenerationManagerApi,
  ];
}

export async function startFidelityApp(canvas: HTMLCanvasElement | string): Promise<{
  report: QualityReport;
  libraryEntry: AssetLibraryEntry;
  generated: GeneratedAsset;
}> {
  const nx = await createNexus({ canvas, backend: 'auto', shadows: true, antialias: true });
  const scene = nx.scenes.create({
    name: 'Fidelity example',
    background: '#0b0d12',
    environment: { preset: 'studio', intensity: 0.6 },
  });
  scene.cameras.add({ position: [4.5, 2.6, 5.5], lookAt: [0, 1.1, 0], fov: 45 });
  scene.lights.add({ type: 'directional', position: [4, 7, 5], intensity: 2.4, castShadow: true });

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

  // Detailed custom model with reusable mechanical details.
  const builderOptions: ModelBuilderOptions = { name: 'Service pedestal', quality: 'high', palette };
  const builder: NexusModelBuilder = nx.modeling.create(builderOptions);
  const boxPart: ModelPrimitive = {
    shape: 'roundedBox',
    width: 0.5,
    height: 0.08,
    depth: 0.4,
    radius: 0.015,
    segments: 2,
    material: 'accent',
    position: [0, 0.04, 0],
  };
  const fastenerKind: FastenerKind = 'bolt';
  const fastenerOptions: FastenerOptions = {
    kind: fastenerKind,
    positions: [[-0.2, 0.08, 0.15], [0.2, 0.08, 0.15]],
    normal: [0, 1, 0],
    radius: 0.012,
    height: 0.008,
  };
  const panelOptions: PanelOptions = { center: [0, 0.3, 0], size: [0.42, 0.44, 0.03], material: 'accent', fasteners: true };
  const pipeOptions: PipeOptions = { points: [[-0.25, 0.08, -0.1], [-0.25, 0.5, -0.1], [0.05, 0.56, -0.1]], radius: 0.025 };
  const hingeOptions: HingeOptions = { position: [0.21, 0.3, 0.02], length: 0.14 };
  const ventOptions: VentOptions = { position: [0, 0.27, 0.02], width: 0.22, height: 0.14, slats: 6 };
  const braceOptions: BraceOptions = { from: [-0.2, 0.08, -0.16], to: [0.2, 0.5, -0.16], width: 0.03, depth: 0.02 };
  const rawOptions: RawGeometryOptions = { material: 'accent', position: [0, 0.56, 0] };
  void rawOptions;
  // Sculpted primitives: lofted skins, upholstery cushions, and modeled stitch rows.
  const lowerLoft: LoftSection = { center: [0, 0.62, 0], radiusX: 0.14, radiusZ: 0.05 };
  const upperLoft: LoftSection = { center: [0, 0.7, -0.02], radiusX: 0.1, radiusZ: 0.035, roundness: 3 };
  const stitchOptions: StitchesOptions = { from: [-0.14, 0.09, 0.12], to: [0.14, 0.09, 0.12], spacing: 0.02 };
  builder
    .add(boxPart)
    .fasteners(fastenerOptions)
    .panel(panelOptions)
    .pipe(pipeOptions)
    .hinge(hingeOptions)
    .vent(ventOptions)
    .brace(braceOptions)
    .add({ shape: 'cushion', width: 0.3, height: 0.04, depth: 0.18, material: 'accent', position: [0, 0.1, 0] })
    .add({ shape: 'loft', sections: [lowerLoft, upperLoft], radialSegments: 12, material: 'accent' })
    .stitches(stitchOptions);
  const pedestal: NexusModel = builder.build();
  const instanceOptions: ModelInstanceOptions = { scene, position: [-1.6, 0, -0.6], rotation: [0, 20, 0] };
  const pedestalInstance: NexusModelInstance = pedestal.instantiate(instanceOptions);

  // Preset builders return reusable model templates.
  const presetOptions: ModelPresetOptions = {
    name: 'Hero desk',
    quality: 'cinematic',
    variant: 'executive',
    palette,
    seed: 4,
  };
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
  const lookAtOptions: CharacterLookAtOptions = { joint: 'head', weight: 0.8, maxAngle: 50 };
  character.setLookAt([1.5, 1.4, -1.2], lookAtOptions);
  const ikTargets: RigIkTarget[] = [{ joint: 'hand.R', target: [0.4, 1.05, 0.2], weight: 0.6 }];
  character.setIk(ikTargets);
  character.animator.trigger('move');
  character.update(1 / 60);
  const rig: NexusRig = character.rig;
  const rigAnimator: NexusRigAnimator = character.animator;
  const rigSnapshot: RigSnapshot = rig.snapshot();
  const animatorSnapshot: CharacterAnimatorSnapshot = rigAnimator.snapshot();
  const characterSnapshot: CharacterSnapshot = character.snapshot();
  const loopMode: CharacterLoopMode = 'repeat';
  void loopMode;

  // Original multi-limbed creature with secondary motion and IK.
  const creatureOptions: CreatureOptions = {
    scene,
    preset: 'mire-crawler',
    seed: 3,
    placement: { position: [-0.9, 0, 1.3], rotation: [0, 35, 0] },
  };
  const creature: NexusCharacter = nx.characters.createCreature(creatureOptions);
  const creatureState: CharacterState = 'stalk';
  creature.play(creatureState, { loop: 'repeat', fadeSeconds: 0.4 });
  creature.setLookAt([0.2, 1.1, 0.7], { joint: 'head', weight: 0.7, maxAngle: 60 });
  creature.update(1 / 60);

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
  const metrics: QualityMetrics = report.metrics;
  const issues: readonly QualityIssue[] = report.issues;
  const review: VisualReviewGuidance = report.visualReview;
  const firstIssueSeverity: QualityIssueSeverity | undefined = issues[0]?.severity;
  const firstIssueCategory: QualityIssueCategory | undefined = issues[0]?.category;
  console.log(metrics.triangles, report.score, firstIssueSeverity, firstIssueCategory, review.views);

  // Reusable asset library search and build.
  const library: AssetLibraryApi = nx.library;
  const search: AssetLibrarySearch = { kind: 'model', category: 'furniture', query: 'desk' };
  const matches: readonly AssetLibraryEntry[] = library.list(search);
  const libraryEntry: AssetLibraryEntry = library.get('model/machine');
  const libraryKind: AssetLibraryKind = libraryEntry.kind;
  const buildOptions: AssetLibraryBuildOptions = {
    scene,
    quality: 'high',
    variant: 'tower',
    position: [2.2, 0, 0.8],
    rotation: [0, -30, 0],
    palette,
  };
  const libraryResult: AssetLibraryBuildResult = library.build('model/machine', buildOptions);
  console.log(matches.length, libraryKind, libraryResult.kind, library.categories(), library.tags());

  // Optional external generation adapter: describe real capabilities, never fake AI generation.
  const cloudCapabilities: GenerationAdapterCapabilities = {
    kinds: ['text-to-3d'],
    available: false,
    reason: 'No external endpoint is configured in this example.',
    requiresCredentials: true,
  };
  const externalAdapter: GenerationAdapter = {
    id: 'example-external-service',
    name: 'Example external generator',
    description: 'Template adapter showing how an external text-to-3D service plugs in when the app configures an endpoint.',
    capabilities: () => cloudCapabilities,
    generate: async (request: GenerationRequest): Promise<GeneratedAsset> => {
      const source: GeneratedAssetSource = { url: `https://example.invalid/generated/${encodeURIComponent(request.prompt)}.glb` };
      return {
        id: 'external-1',
        name: 'External generated model',
        kind: 'model',
        format: 'glb',
        source,
        metadata: { generator: 'external-example', prompt: request.prompt },
      };
    },
  };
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
  console.log(adapterInfo.length, importResult.validation.passed);

  // Surface and builder types are used by the engine at runtime.
  void surface;
  void environmentStats;
  void rigSnapshot;
  void animatorSnapshot;
  void characterSnapshot;
  void pedestalInstance;
  void windowInstance;

  nx.start();
  return { report, libraryEntry, generated };
}

/** Inspects, validates, and optimizes a loaded asset through the public asset pipeline. */
export async function optimizeImportedAsset(
  nx: Nexus,
  asset: NexusAsset,
): Promise<{ inspection: AssetInspection; validation: AssetValidationReport; optimization: AssetOptimizationReport }> {
  const validationOptions: AssetValidationOptions = { maxTextureSize: 4096, requireAnimations: false };
  const optimizeOptions: AssetOptimizeOptions = { tangents: true, mergeStatic: true, lods: true, lodLevels: 1 };
  const inspection: AssetInspection = nx.assets.inspect(asset);
  const validation: AssetValidationReport = nx.assets.validate(asset, validationOptions);
  const optimization: AssetOptimizationReport = await nx.assets.optimize(asset, optimizeOptions);
  const bounds: AssetBounds = inspection.bounds;
  const firstIssue: AssetValidationIssue | undefined = validation.issues[0];
  const issueCode: AssetValidationIssueCode | undefined = firstIssue?.code;
  const after: AssetOptimizationTotals = optimization.after;
  console.log(bounds.size, issueCode, after.triangles);
  return { inspection, validation, optimization };
}
