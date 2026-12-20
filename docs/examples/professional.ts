import { createNexus, QUALITY_PROFILES } from 'nexus3d';
import type {
  AssetImportWarning,
  AssetImportWarningCode,
  AssetLibraryDependency,
  AssetLibraryDependencyOptions,
  AssetLibraryRegisterOptions,
  AssetLibrarySource,
  AssetLibrarySourceInput,
  AssetLibraryUpdateOptions,
  AssetLibraryValidationIssue,
  AssetLibraryValidationReport,
  AssetMorphTargetInfo,
  ImportedCharacterLayerSnapshot,
  ImportedCharacterOptions,
  ImportedCharacterSnapshot,
  ImportedCharacterStateDefinition,
  ImportedCharacterStateMachineOptions,
  ImportedCharacterStats,
  ImportedCharacterTransitionDefinition,
  ImportedClipPlayOptions,
  NexusImportedCharacter,
  QualityProfileApplyOptions,
  QualityProfileApplyReport,
  QualityProfileSpec,
  TextureSettings,
} from 'nexus3d';

// This exported type references every new public type so the example fails typecheck if any name disappears.
export interface ProfessionalTypeCheck {
  textures: TextureSettings;
  assets: [AssetImportWarningCode, AssetImportWarning, AssetMorphTargetInfo];
  importedCharacter: [
    ImportedCharacterOptions,
    ImportedClipPlayOptions,
    ImportedCharacterStateDefinition,
    ImportedCharacterTransitionDefinition,
    ImportedCharacterStateMachineOptions,
    ImportedCharacterStats,
    ImportedCharacterLayerSnapshot,
    ImportedCharacterSnapshot,
    NexusImportedCharacter,
  ];
  quality: [QualityProfileSpec, QualityProfileApplyOptions, QualityProfileApplyReport];
  library: [
    AssetLibrarySource,
    AssetLibrarySourceInput,
    AssetLibraryRegisterOptions,
    AssetLibraryUpdateOptions,
    AssetLibraryValidationIssue,
    AssetLibraryValidationReport,
    AssetLibraryDependency,
    AssetLibraryDependencyOptions,
  ];
}

/** Shows the professional material, imported-character, quality-profile, and asset-library workflow. */
export async function startProfessionalAssetApp(canvas: HTMLCanvasElement | string): Promise<{
  assetName: string;
  clip: string | null;
}> {
  const nx = await createNexus({ canvas, backend: 'auto', shadows: true, antialias: true });
  const scene = nx.scenes.create({
    name: 'Professional workflow example',
    background: '#0b0d12',
    environment: { preset: 'studio', intensity: 0.6 },
  });
  scene.cameras.add({ position: [2.6, 1.45, 3.4], lookAt: [0, 1, 0], fov: 40 });
  scene.lights.add({ type: 'directional', position: [3, 5, 4], intensity: 2.6, castShadow: true });

  // Texture settings control UV transform, anisotropic filtering, and mipmap generation.
  const bumpSettings: TextureSettings = {
    repeat: [2, 2],
    offset: [0, 0],
    rotation: 15,
    anisotropy: 8,
    generateMipmaps: true,
    wrap: 'repeat',
  };
  const bumpTexture = nx.textures.create({
    type: 'noise',
    name: 'Coating bump',
    width: 128,
    height: 128,
    ...bumpSettings,
  });
  bumpTexture.configure({ rotation: 30, anisotropy: 4 });
  const clearcoatTexture = nx.textures.create({ type: 'noise', name: 'Coating clearcoat', width: 64, height: 64 });
  const paint = nx.materials.create({
    name: 'Professional coating',
    type: 'physical',
    color: '#2f4054',
    bumpMap: bumpTexture,
    bumpScale: 0.2,
    clearcoat: 0.55,
    clearcoatMap: clearcoatTexture,
    anisotropy: 0.4,
    anisotropyRotation: 20,
  });
  const walnut = nx.materials.createLayered({
    surface: 'wood',
    variant: 'walnut',
    direction: 'horizontal',
    seed: 4,
    base: { name: 'Walnut panel' },
  });
  scene.objects.add({ name: 'Coated block', geometry: { type: 'box', width: 0.4, height: 0.4, depth: 0.4 }, material: paint, position: [-0.8, 0.2, 0] });
  scene.objects.add({ name: 'Walnut block', geometry: { type: 'box', width: 0.4, height: 0.4, depth: 0.4 }, material: walnut, position: [-1.4, 0.2, 0] });

  // Register an external asset in the premium library and inspect its metadata.
  const registerOptions: AssetLibraryRegisterOptions = {
    id: 'custom/production-character',
    name: 'Production character',
    kind: 'character',
    category: 'characters',
    description: 'Skinned production character loaded from an external generator or digital content tool.',
    source: { url: '/assets/production-character.glb', format: 'glb' },
    tags: ['rigged', 'production'],
    variants: [],
    qualityProfiles: ['high', 'ultra'],
    version: '1.0.0',
    preview: '/assets/previews/production-character.png',
    metadata: { pipeline: 'external' },
    license: 'CC0-1.0',
  };
  const entry = nx.library.register(registerOptions);
  const update: AssetLibraryUpdateOptions = { version: '1.0.1', tags: ['rigged', 'production', 'reviewed'] };
  const updatedEntry = nx.library.replace(entry.id, update);
  const source: AssetLibrarySource = nx.library.get(entry.id).source;
  const sourceInput: AssetLibrarySourceInput = { url: '/assets/production-character.glb', format: 'glb' };
  const validation: AssetLibraryValidationReport = nx.library.validate(entry.id);
  const firstIssue: AssetLibraryValidationIssue | undefined = validation.issues[0];
  const dependencyOptions: AssetLibraryDependencyOptions = { recursive: true };
  const dependencies: readonly AssetLibraryDependency[] = nx.library.dependencies(entry.id, dependencyOptions);
  console.log(source, sourceInput, updatedEntry.version, firstIssue?.code, dependencies.length);

  // Load a skinned glTF/GLB asset and drive it through the imported-character workflow.
  const asset = await nx.assets.load('/assets/production-character.glb');
  const firstWarning: AssetImportWarning | undefined = asset.warnings[0];
  const warningCode: AssetImportWarningCode = firstWarning?.code ?? 'unsupported-extension';
  const characterOptions: ImportedCharacterOptions = {
    scene,
    asset,
    name: 'Hero technician',
    placement: { position: [0.3, 0, 0], rotation: [0, -20, 0], castShadow: true },
    rootMotionBone: 'Hips',
    animation: 'Idle',
  };
  const character: NexusImportedCharacter = nx.characters.importAsset(characterOptions);
  const idleState: ImportedCharacterStateDefinition = { clip: 'Idle', loop: 'repeat' };
  const walkTransition: ImportedCharacterTransitionDefinition = { from: 'idle', to: 'walk', trigger: 'move', durationSeconds: 0.2 };
  const machineOptions: ImportedCharacterStateMachineOptions = {
    initial: 'idle',
    states: { idle: idleState, walk: { clip: 'Walk' } },
    transitions: [walkTransition],
  };
  character.setStateMachine(machineOptions);
  character.trigger('move');
  const playOptions: ImportedClipPlayOptions = { loop: 'repeat', speed: 1, weight: 1, fadeSeconds: 0.2 };
  character.play('Wave', playOptions);
  character.setLayer('breathing', 'Idle', { ...playOptions, weight: 0.25, additive: true });
  character.setLookAt([0.3, 1.5, 2], { joint: 'Head', weight: 0.6, maxAngle: 35 });
  character.update(1 / 60);
  const snapshot: ImportedCharacterSnapshot = character.snapshot();
  const stats: ImportedCharacterStats = snapshot.stats;
  const upperLayer: ImportedCharacterLayerSnapshot | undefined = snapshot.layers['breathing'];
  const morphTargets: readonly AssetMorphTargetInfo[] = character.morphTargets;
  console.log(stats.bones, stats.clips, upperLayer?.weight, morphTargets.length, warningCode);

  // Apply one of the five quality profiles. The profile changes rendering, shadows, LOD distances, and future texture sizes.
  const profiles: readonly QualityProfileSpec[] = nx.quality.profiles();
  const highProfile: QualityProfileSpec = QUALITY_PROFILES.high;
  const applyOptions: QualityProfileApplyOptions = { scene };
  const report: QualityProfileApplyReport = nx.quality.applyProfile(highProfile.profile, applyOptions);
  console.log(profiles.length, report.lightsUpdated, report.shadowMapSize, report.animationInterval);

  nx.start();
  return { assetName: character.name, clip: snapshot.clip };
}
