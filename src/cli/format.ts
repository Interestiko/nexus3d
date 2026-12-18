import type { ApiExport, ApiMember, ApiSignature } from './api.js';
import type { CliDiagnostic } from './diagnostics.js';
import type { PeerCheck } from './project.js';
import type { SceneInspectionView } from './scene.js';
import type { SceneValidationReport } from '../scene/document.js';

/** Formats a 3D tuple for human-readable output. */
export function formatTuple(value: readonly [number, number, number] | null): string {
  return value === null ? '?' : `[${value.join(', ')}]`;
}

/** Formats one peer dependency check as a short line. */
export function formatPeerLine(peer: PeerCheck): string {
  const requirement = peer.required ? 'required' : 'optional';
  if (!peer.installed) return `${peer.name} (${requirement}): not installed`;
  const rangeStatus =
    peer.satisfied === false ? `outside ${peer.range}` : `satisfies ${peer.range}`;
  return `${peer.name} ${peer.version ?? '?'} (${requirement}): ${rangeStatus}`;
}

function formatSignature(signature: ApiSignature): string {
  const generics =
    signature.typeParameters !== undefined && signature.typeParameters.length > 0
      ? `<${signature.typeParameters
          .map((parameter) => `${parameter.name}${parameter.constraint !== undefined ? ` extends ${parameter.constraint}` : ''}`)
          .join(', ')}>`
      : '';
  const parameters = signature.parameters
    .map((parameter) => `${parameter.rest ? '...' : ''}${parameter.name}${parameter.optional ? '?' : ''}: ${parameter.type}`)
    .join(', ');
  return `${generics}(${parameters}): ${signature.returns.type}`;
}

function formatMember(member: ApiMember): readonly string[] {
  const lines: string[] = [];
  const prefix = member.kind === 'method' ? 'method' : 'property';
  const detail =
    member.kind === 'method'
      ? (member.signatures ?? []).map(formatSignature).join(' | ')
      : `${member.readonly === true ? 'readonly ' : ''}${member.type ?? 'unknown'}`;
  lines.push(
    `      ${prefix} ${member.name}${detail.length > 0 ? `: ${detail}` : ''}${member.summary !== undefined && member.summary.length > 0 ? ` - ${member.summary}` : ''}`,
  );
  return lines;
}

/** Formats one API export entry for human-readable output. */
export function formatApiExportLines(entry: ApiExport, detailed: boolean): readonly string[] {
  const lines = [`  ${entry.kind} ${entry.name} - ${entry.summary}`];
  if (!detailed) return lines;
  if (entry.type !== undefined) lines.push(`      type: ${entry.type}`);
  if (entry.extends !== undefined && entry.extends.length > 0) {
    lines.push(`      extends: ${entry.extends.join(', ')}`);
  }
  if (entry.typeParameters !== undefined && entry.typeParameters.length > 0) {
    lines.push(
      `      type parameters: ${entry.typeParameters
        .map((parameter) => `${parameter.name}${parameter.constraint !== undefined ? ` extends ${parameter.constraint}` : ''}`)
        .join(', ')}`,
    );
  }
  if (entry.signatures !== undefined) {
    for (const signature of entry.signatures) lines.push(`      ${formatSignature(signature)}`);
  }
  if (entry.constructors !== undefined) {
    for (const signature of entry.constructors) lines.push(`      constructor${formatSignature(signature)}`);
  }
  if (entry.members !== undefined) {
    for (const member of entry.members) lines.push(...formatMember(member));
  }
  return lines;
}

function sectionHeader(title: string, count: number): string {
  return `${title} (${String(count)}):`;
}

/** Formats a scene inspection view and validation report for human-readable output. */
export function formatSceneInspection(
  label: string,
  inspection: SceneInspectionView,
  report: SceneValidationReport | null,
  diagnostics: readonly CliDiagnostic[],
): string {
  const lines: string[] = [];
  const status = report === null ? 'unparsed' : report.valid ? 'valid' : 'invalid';
  lines.push(
    `Scene ${inspection.name !== null ? `"${inspection.name}" ` : ''}(${label}) [${status}]`,
  );
  if (inspection.schemaVersion !== null || inspection.activeCameraId !== null) {
    lines.push(
      `Schema: ${inspection.schemaVersion === null ? '?' : String(inspection.schemaVersion)}; active camera: ${inspection.activeCameraId ?? 'none'}`,
    );
  }
  if (inspection.environment === null) {
    lines.push('Environment: none');
  } else {
    lines.push(
      `Environment: ${inspection.environment.preset !== null ? `preset ${inspection.environment.preset}` : `texture ${inspection.environment.textureId ?? '?'}`} (intensity ${String(inspection.environment.intensity ?? '?')}, rotation ${String(inspection.environment.rotation ?? '?')})`,
    );
  }
  lines.push(
    `Rendering: tone mapping ${inspection.rendering.toneMapping.mode ?? '?'} (exposure ${String(inspection.rendering.toneMapping.exposure ?? '?')}), quality ${inspection.rendering.quality ?? '?'}, enabled effects: ${inspection.rendering.enabledEffects.length > 0 ? inspection.rendering.enabledEffects.join(', ') : 'none'}${inspection.rendering.activeFallbacks.length > 0 ? `, fallbacks: ${inspection.rendering.activeFallbacks.join(', ')}` : ''}`,
  );
  lines.push(
    `Counts: ${String(inspection.counts.cameras)} cameras, ${String(inspection.counts.lights)} lights, ${String(inspection.counts.objects)} objects, ${String(inspection.counts.lods)} LOD groups, ${String(inspection.counts.particles)} particles, ${String(inspection.counts.instances)} instances, ${String(inspection.counts.textures)} textures, ${String(inspection.counts.materials)} materials, ${String(inspection.counts.assets)} assets`,
  );

  lines.push(sectionHeader('Resources', inspection.counts.textures + inspection.counts.materials + inspection.counts.assets));
  if (inspection.resources.materials.length === 0 && inspection.resources.textures.length === 0 && inspection.resources.assets.length === 0) {
    lines.push('  (none)');
  }
  for (const texture of inspection.resources.textures) {
    lines.push(
      `  texture [${texture.id ?? '?'}] ${texture.name ?? '(unnamed)'} (${texture.source ?? '?'}, ${String(texture.width ?? '?')}x${String(texture.height ?? '?')}${texture.url !== null ? `, ${texture.url}` : ''})`,
    );
  }
  for (const material of inspection.resources.materials) {
    lines.push(
      `  material [${material.id ?? '?'}] ${material.name ?? '(unnamed)'} (${material.kind ?? '?'} ${material.type ?? '?'}${material.preset !== null ? `, preset ${material.preset}` : ''}${material.textureSlots.length > 0 ? `, textures: ${material.textureSlots.join(', ')}` : ''})`,
    );
  }
  for (const asset of inspection.resources.assets) {
    lines.push(
      `  asset [${asset.id ?? '?'}] ${asset.name ?? '(unnamed)'} (${asset.format ?? '?'}, ${asset.url ?? '?'})`,
    );
  }

  lines.push(sectionHeader('Cameras', inspection.cameras.length));
  if (inspection.cameras.length === 0) lines.push('  (none)');
  for (const camera of inspection.cameras) {
    lines.push(
      `  ${camera.active ? '* ' : ''}[${camera.id ?? '?'}] ${camera.name ?? '(unnamed)'} (fov ${String(camera.fov ?? '?')}, near ${String(camera.near ?? '?')}, far ${String(camera.far ?? '?')}, position ${formatTuple(camera.position)}, lookAt ${formatTuple(camera.lookAt)})`,
    );
  }

  lines.push(sectionHeader('Lights', inspection.lights.length));
  if (inspection.lights.length === 0) lines.push('  (none)');
  for (const light of inspection.lights) {
    const extras: string[] = [];
    if (light.position !== null) extras.push(`position ${formatTuple(light.position)}`);
    if (light.target !== null) extras.push(`target ${formatTuple(light.target)}`);
    if (light.color !== null) extras.push(`color ${String(light.color)}`);
    if (light.skyColor !== null) extras.push(`sky ${String(light.skyColor)}`);
    if (light.groundColor !== null) extras.push(`ground ${String(light.groundColor)}`);
    if (light.castShadow !== null) extras.push(`castShadow ${String(light.castShadow)}`);
    if (light.shadowMapSize !== null) extras.push(`shadowMapSize ${String(light.shadowMapSize)}`);
    lines.push(
      `  [${light.id ?? '?'}] ${light.name ?? '(unnamed)'} (${light.type ?? '?'}, intensity ${String(light.intensity ?? '?')}${extras.length > 0 ? `, ${extras.join(', ')}` : ''})`,
    );
  }

  lines.push(sectionHeader('Objects', inspection.objects.length));
  if (inspection.objects.length === 0) lines.push('  (none)');
  for (const object of inspection.objects) {
    const geometryText = Object.entries(object.geometry)
      .map(([key, value]) => `${key}=${String(value)}`)
      .join(' ');
    const lodText = object.lodGroups.length > 0
      ? `, LOD: ${object.lodGroups.map((group) => group.name ?? group.id ?? '?').join(', ')}`
      : '';
    lines.push(
      `  [${object.id ?? '?'}] ${object.name ?? '(unnamed)'} (${geometryText.length > 0 ? geometryText : 'geometry ?'}, material ${object.materialId !== null ? `[${object.materialId}] ${object.materialName ?? '?'}` : 'none'}, position ${formatTuple(object.position)}, rotation ${formatTuple(object.rotation)}${lodText})`,
    );
  }

  lines.push(sectionHeader('LOD Groups', inspection.lods.length));
  if (inspection.lods.length === 0) lines.push('  (none)');
  for (const lod of inspection.lods) {
    const levels = lod.levels
      .map((level) => `${level.objectId ?? '?'} (${level.objectName ?? '?'}) <= ${String(level.distance ?? '?')}`)
      .join(', ');
    lines.push(
      `  [${lod.id ?? '?'}] ${lod.name ?? '(unnamed)'} (enabled ${String(lod.enabled ?? '?')}, distanceScale ${String(lod.distanceScale ?? '?')}, hysteresis ${String(lod.hysteresis ?? '?')}; levels: ${levels.length > 0 ? levels : 'none'})`,
    );
  }

  lines.push(sectionHeader('Particles', inspection.particles.length));
  if (inspection.particles.length === 0) lines.push('  (none)');
  for (const particle of inspection.particles) {
    lines.push(
      `  [${particle.id ?? '?'}] ${particle.name ?? '(unnamed)'} (count ${String(particle.count ?? '?')}, blending ${particle.blending ?? '?'}, enabled ${String(particle.enabled ?? '?')}, position ${formatTuple(particle.position)})`,
    );
  }

  lines.push(sectionHeader('Instances', inspection.instances.length));
  if (inspection.instances.length === 0) lines.push('  (none)');
  for (const instance of inspection.instances) {
    lines.push(
      `  [${instance.id ?? '?'}] ${instance.name ?? '(unnamed)'} (asset ${instance.assetId !== null ? `[${instance.assetId}] ${instance.assetName ?? '?'}` : 'none'}, position ${formatTuple(instance.position)}, animation ${instance.animation ?? 'none'})`,
    );
  }

  lines.push(`Dependencies (${String(inspection.dependencies.length)}):`);
  if (inspection.dependencies.length === 0) lines.push('  (none)');
  for (const dependency of inspection.dependencies) {
    lines.push(`  ${dependency.from} -> ${dependency.to} [${dependency.kind}]`);
  }

  if (report !== null) {
    lines.push(
      `Validation: ${report.valid ? 'valid' : 'invalid'} (${String(report.errors.length)} errors, ${String(report.warnings.length)} warnings)`,
    );
  }
  if (diagnostics.length > 0) {
    lines.push('Issues:');
    for (const entry of diagnostics) {
      const prefix = entry.file !== undefined ? `${entry.file}${entry.path !== undefined ? ` (${entry.path})` : ''}: ` : '';
      lines.push(`  ${entry.severity} [${entry.code}] ${prefix}${entry.message}`);
      if (entry.hint !== undefined) lines.push(`    hint: ${entry.hint}`);
    }
  }
  return `${lines.join('\n')}\n`;
}
