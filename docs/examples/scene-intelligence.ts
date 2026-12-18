import { createNexus, validateSceneDocument } from 'nexus3d';
import type {
  SceneAssetDocument,
  SceneCameraChanges,
  SceneCameraDocument,
  SceneCameraModificationSummary,
  SceneCameraUpdate,
  SceneChanges,
  SceneDependency,
  SceneDependencyKind,
  SceneDeserializeOptions,
  SceneDocument,
  SceneDuplicatedObject,
  SceneEnvironmentDocument,
  SceneInspection,
  SceneInspectionSummary,
  SceneInspectedCamera,
  SceneInspectedObject,
  SceneInstanceDocument,
  SceneLightChanges,
  SceneLightDocument,
  SceneLightModificationSummary,
  SceneLightUpdate,
  SceneLodDocument,
  SceneLodLevelDocument,
  SceneMaterialDocument,
  SceneModificationReport,
  SceneObjectChanges,
  SceneObjectDocument,
  SceneObjectDuplicate,
  SceneObjectMaterialReplacement,
  SceneObjectModificationSummary,
  SceneObjectUpdate,
  SceneParticleDocument,
  SceneRenderingChanges,
  SceneRenderingDocument,
  SceneResourcesDocument,
  SceneTextureDocument,
  SceneValidationIssue,
  SceneValidationIssueCode,
  SceneValidationIssueSeverity,
  SceneValidationReport,
  SceneValidateOptions,
} from 'nexus3d';

export interface SceneIntelligenceResult {
  readonly document: SceneDocument;
  readonly report: SceneValidationReport;
  readonly inspection: SceneInspection;
  readonly modification: SceneModificationReport;
}

export async function runSceneIntelligence(
  canvas: HTMLCanvasElement | string,
): Promise<SceneIntelligenceResult> {
  const nx = await createNexus({ canvas, backend: 'auto' });
  const scene = nx.scenes.create({ name: 'Intelligence demo', background: '#0b1220' });
  scene.cameras.add({ name: 'Main' });
  const object = scene.objects.add({
    name: 'Cube',
    geometry: { type: 'box' },
    material: { color: '#4f8cff' },
  });
  const light = scene.lights.add({ type: 'point', name: 'Lamp' });

  // Serialize and read the versioned document sections.
  const document: SceneDocument = scene.serialize();
  const environmentDoc: SceneEnvironmentDocument | null = document.environment;
  const renderingDoc: SceneRenderingDocument = document.rendering;
  const resources: SceneResourcesDocument = document.resources;
  const textureDoc: SceneTextureDocument | undefined = resources.textures[0];
  const materialDoc: SceneMaterialDocument | undefined = resources.materials[0];
  const assetDoc: SceneAssetDocument | undefined = resources.assets[0];
  const cameraDoc: SceneCameraDocument | undefined = document.cameras[0];
  const lightDoc: SceneLightDocument | undefined = document.lights[0];
  const objectDoc: SceneObjectDocument | undefined = document.objects[0];
  const particleDoc: SceneParticleDocument | undefined = document.particles[0];
  const lodDoc: SceneLodDocument | undefined = document.lods[0];
  const lodLevel: SceneLodLevelDocument | undefined = lodDoc?.levels[0];
  const instanceDoc: SceneInstanceDocument | undefined = document.instances[0];
  console.log(
    environmentDoc,
    renderingDoc,
    textureDoc,
    materialDoc,
    assetDoc,
    cameraDoc,
    lightDoc,
    objectDoc,
    particleDoc,
    lodLevel,
    instanceDoc,
  );

  // Validate the document without creating a scene.
  const validateOptions: SceneValidateOptions = {};
  const report: SceneValidationReport = validateSceneDocument(document, validateOptions);
  const issue: SceneValidationIssue | undefined = report.issues[0];
  const issueCode: SceneValidationIssueCode | undefined = issue?.code;
  const severity: SceneValidationIssueSeverity | undefined = issue?.severity;
  console.log('Validation', report.valid, issueCode, severity);

  // Inspect the live scene without changing it.
  const inspection: SceneInspection = scene.inspect();
  const summary: SceneInspectionSummary = inspection.summary;
  const inspectedCamera: SceneInspectedCamera | undefined = inspection.cameras[0];
  const inspectedObject: SceneInspectedObject | undefined = inspection.objects[0];
  const dependency: SceneDependency | undefined = inspection.dependencies[0];
  const dependencyKind: SceneDependencyKind | undefined = dependency?.kind;
  console.log(summary, inspectedCamera, inspectedObject, dependencyKind);

  // Apply partial changes atomically.
  const objectUpdate: SceneObjectUpdate = {
    id: object.id,
    position: [1, 0, 0],
    rotation: [0, 45, 0],
  };
  const replacement: SceneObjectMaterialReplacement = {
    id: object.id,
    material: { preset: 'glass' },
  };
  const duplicate: SceneObjectDuplicate = { id: object.id, name: 'Cube copy' };
  const objectChanges: SceneObjectChanges = {
    update: [objectUpdate],
    replaceMaterial: [replacement],
    duplicate: [duplicate],
  };
  const lightUpdate: SceneLightUpdate = { id: light.id, intensity: 2 };
  const lightChanges: SceneLightChanges = { update: [lightUpdate] };
  const cameraUpdate: SceneCameraUpdate = { id: scene.cameras.list()[0]!.id, fov: 55 };
  const cameraChanges: SceneCameraChanges = { update: [cameraUpdate] };
  const renderingChanges: SceneRenderingChanges = {
    toneMapping: { mode: 'agx', exposure: 1.1 },
    pipeline: { quality: 'medium' },
  };
  const changes: SceneChanges = {
    background: '#101820',
    objects: objectChanges,
    lights: lightChanges,
    cameras: cameraChanges,
    rendering: renderingChanges,
  };
  const modification: SceneModificationReport = scene.apply(changes);
  const objectSummary: SceneObjectModificationSummary = modification.objects;
  const lightSummary: SceneLightModificationSummary = modification.lights;
  const cameraSummary: SceneCameraModificationSummary = modification.cameras;
  const duplicated: SceneDuplicatedObject | undefined = objectSummary.duplicated[0];
  console.log(lightSummary, cameraSummary, duplicated);

  // Deserialize the original document into a new scene.
  const deserializeOptions: SceneDeserializeOptions = {
    rendering: true,
    activate: true,
    name: 'Restored',
  };
  const restored = await nx.scenes.deserialize(document, deserializeOptions);
  console.log('Restored', restored.name, nx.scenes.validate(document).valid);

  await nx.dispose();
  return { document, report, inspection, modification };
}
