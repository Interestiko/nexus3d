import { LIGHTING_PRESETS, createNexus, getLightingPreset } from 'nexus3d';
import type {
  AssetRegistryApi,
  LightingPresetInfo,
  LightingPresetName,
  MaterialPresetInfo,
  MaterialValidationIssue,
  MaterialValidationIssueCode,
  MaterialValidationReport,
  RegistryAsset,
  RegistryAssetKind,
  RegistryAssetSource,
  RegistryAssetStatus,
  RegistryCounts,
  RegistryDependency,
  RegistryMetadata,
  RegistryMetadataValue,
  RegistrySnapshot,
  ResourceValidationIssue,
  ResourceValidationIssueCode,
  ResourceValidationReport,
} from 'nexus3d';

export interface AssetIntelligenceResult {
  readonly snapshot: RegistrySnapshot;
  readonly report: ResourceValidationReport;
  readonly materialReport: MaterialValidationReport;
}

export async function runAssetIntelligence(
  canvas: HTMLCanvasElement | string,
): Promise<AssetIntelligenceResult> {
  const nx = await createNexus({ canvas, backend: 'auto' });
  const scene = nx.scenes.create({ name: 'Asset intelligence demo' });

  // Material presets and non-throwing validation.
  const presets: readonly MaterialPresetInfo[] = nx.materials.presets();
  const firstPreset: MaterialPresetInfo | undefined = presets[0];
  const materialReport: MaterialValidationReport = nx.materials.validate({ preset: 'rusty-metal' });
  const materialIssue: MaterialValidationIssue | undefined = materialReport.issues[0];
  const materialIssueCode: MaterialValidationIssueCode | undefined = materialIssue?.code;
  console.log(firstPreset, materialIssueCode);

  // Lighting presets are definitions applied manually to a scene.
  const lightingPreset: LightingPresetInfo = getLightingPreset('studio');
  const lightingName: LightingPresetName = lightingPreset.id;
  scene.setEnvironment(lightingPreset.environment);
  for (const light of lightingPreset.lights) {
    scene.lights.add(light);
  }
  console.log(lightingName, LIGHTING_PRESETS.length);

  // Create live resources and inspect the central registry.
  const texture = nx.textures.create({ type: 'checker', width: 16, height: 16, name: 'Checkers' });
  const material = nx.materials.create({ preset: 'wet-concrete', map: texture, name: 'Wet concrete' });
  scene.objects.add({ name: 'Block', geometry: { type: 'box' }, material });

  const registry: AssetRegistryApi = nx.registry;
  const snapshot: RegistrySnapshot = registry.snapshot();
  const counts: RegistryCounts = snapshot.counts;
  const entry: RegistryAsset | undefined = snapshot.entries.find((item) => item.kind === 'material');
  const kind: RegistryAssetKind | undefined = entry?.kind;
  const status: RegistryAssetStatus | undefined = entry?.status;
  const source: RegistryAssetSource | undefined = entry?.source;
  const metadata: RegistryMetadata | undefined = entry?.metadata;
  const metadataValue: RegistryMetadataValue | undefined = metadata?.preset;
  const dependencies: readonly RegistryDependency[] = registry.dependencies(material.id);
  const dependents: readonly RegistryDependency[] = registry.dependents(texture.id);
  console.log(counts, kind, status, source, metadataValue, dependencies, dependents);

  const report: ResourceValidationReport = registry.validate();
  const issue: ResourceValidationIssue | undefined = report.issues[0];
  const issueCode: ResourceValidationIssueCode | undefined = issue?.code;
  console.log('Registry validation', report.valid, issueCode, registry.get(material.id)?.name);

  await nx.dispose();
  return { snapshot, report, materialReport };
}
