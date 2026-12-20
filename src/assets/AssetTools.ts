import { Box3, DoubleSide, LOD, Mesh, Vector3 } from 'three';
import type { AnimationClip, BufferAttribute, BufferGeometry, Material, Object3D, SkinnedMesh, Texture } from 'three';
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { NexusError } from '../core/errors.js';
import { assertRecord, readBoolean, readNumber } from '../core/readers.js';
import { isMaterialHandle } from '../materials/MaterialHandle.js';
import type { AssetTemplate } from './AssetTemplate.js';
import { SUPPORTED_GLTF_EXTENSIONS } from './gltfInspect.js';
import type {
  AssetAnimationInfo,
  AssetBounds,
  AssetInspection,
  AssetMaterialInfo,
  AssetMeshInfo,
  AssetNodeInfo,
  AssetOptimizationReport,
  AssetOptimizationTotals,
  AssetOptimizeOptions,
  AssetTextureInfo,
  AssetValidationIssue,
  AssetValidationIssueCode,
  AssetValidationOptions,
  AssetValidationReport,
} from './types.js';

const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'displacementMap',
  'alphaMap',
  'transmissionMap',
  'thicknessMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularIntensityMap',
  'specularColorMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'anisotropyMap',
] as const;

const SEVERITY_ORDER: Record<'error' | 'warning' | 'info', number> = { error: 0, warning: 1, info: 2 };

function labelOf(object: Object3D): string {
  return object.name.length > 0 ? object.name : object.type;
}

interface WalkItem {
  readonly object: Object3D;
  readonly path: string;
}

/** Depth-first walk that follows only the first level of each LOD group. */
function activeWalk(root: Object3D): WalkItem[] {
  const items: WalkItem[] = [];
  const step = (object: Object3D, path: string): void => {
    items.push({ object, path });
    const lod = object as LOD;
    if (lod.isLOD === true && Array.isArray(lod.levels) && lod.levels.length > 0) {
      const first = lod.levels[0]?.object;
      if (first !== undefined) step(first, `${path}/${labelOf(first)}`);
      return;
    }
    for (const child of object.children) step(child, `${path}/${labelOf(child)}`);
  };
  step(root, labelOf(root));
  return items;
}

function triangleCount(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position');
  const count = geometry.index !== null ? geometry.index.count : position?.count ?? 0;
  return Math.floor(count / 3);
}

function isTextureLike(value: unknown): value is Texture {
  return value !== null && typeof value === 'object' && (value as { isTexture?: unknown }).isTexture === true;
}

function isCompressed(texture: Texture): boolean {
  const candidate = texture as Texture & { isCompressedTexture?: boolean; isCompressedArrayTexture?: boolean };
  return candidate.isCompressedTexture === true || candidate.isCompressedArrayTexture === true;
}

function imageSize(texture: Texture): { width: number; height: number } {
  const image = texture.image as { width?: number; height?: number } | null | undefined;
  const width = typeof image?.width === 'number' && Number.isFinite(image.width) ? image.width : 0;
  const height = typeof image?.height === 'number' && Number.isFinite(image.height) ? image.height : 0;
  return { width, height };
}

function materialFeatures(material: Material): string[] {
  const record = material as unknown as Record<string, unknown>;
  const features: string[] = [];
  const numberAbove = (key: string, threshold = 0): boolean => {
    const value = record[key];
    return typeof value === 'number' && Number.isFinite(value) && value > threshold;
  };
  if (numberAbove('clearcoat') || isTextureLike(record['clearcoatMap'])) features.push('clearcoat');
  if (numberAbove('transmission') || isTextureLike(record['transmissionMap'])) features.push('transmission');
  if (numberAbove('sheen') || isTextureLike(record['sheenColorMap'])) features.push('sheen');
  if (record['specularIntensity'] !== 1 || isTextureLike(record['specularIntensityMap']) || isTextureLike(record['specularColorMap'])) {
    features.push('specular');
  }
  if (numberAbove('iridescence') || isTextureLike(record['iridescenceMap'])) features.push('iridescence');
  if (numberAbove('anisotropy') || isTextureLike(record['anisotropyMap'])) features.push('anisotropy');
  if (numberAbove('dispersion')) features.push('dispersion');
  if (isTextureLike(record['bumpMap'])) features.push('bump');
  if (record['vertexColors'] === true) features.push('vertex-colors');
  // Three.js PBR materials default to emissiveIntensity 1 with a black emissive color, so intensity alone does not emit light.
  const emissive = record['emissive'] as { r?: number; g?: number; b?: number } | null | undefined;
  const hasEmissiveColor =
    emissive !== null &&
    emissive !== undefined &&
    typeof emissive === 'object' &&
    ((emissive.r ?? 0) > 0 || (emissive.g ?? 0) > 0 || (emissive.b ?? 0) > 0);
  if (numberAbove('emissiveIntensity', 0) && hasEmissiveColor) {
    features.push('emissive');
  }
  if (record['map'] !== null && record['map'] !== undefined) features.push('base-color-map');
  if (record['normalMap'] !== null && record['normalMap'] !== undefined) features.push('normal-map');
  const mapFeatures: readonly [string, string][] = [
    ['bumpMap', 'bump-map'],
    ['clearcoatMap', 'clearcoat-map'],
    ['transmissionMap', 'transmission-map'],
    ['sheenColorMap', 'sheen-map'],
    ['specularIntensityMap', 'specular-map'],
    ['iridescenceMap', 'iridescence-map'],
    ['anisotropyMap', 'anisotropy-map'],
  ];
  for (const [slot, feature] of mapFeatures) {
    if (isTextureLike(record[slot])) features.push(feature);
  }
  if (material.transparent || material.alphaTest > 0 || material.opacity < 1) features.push('alpha');
  return features;
}

function materialUsesTextures(material: Material): boolean {
  const record = material as unknown as Record<string, unknown>;
  return TEXTURE_SLOTS.some((slot) => isTextureLike(record[slot]));
}

/** Node names and uuids referenced by animation tracks. Track names use `nodeName.property`. */
function animatedNodeKeys(animations: readonly AnimationClip[]): Set<string> {
  const keys = new Set<string>();
  for (const clip of animations) {
    for (const track of clip.tracks) {
      const raw = typeof track.name === 'string' ? track.name : '';
      const dot = raw.indexOf('.');
      const target = dot > 0 ? raw.slice(0, dot) : raw;
      if (target.length > 0) keys.add(target);
    }
  }
  return keys;
}

/** Nodes that optimization must not merge, wrap, or hide: animated, instanced, batched, or invisible nodes. */
function isProtectedMesh(object: Object3D, animated: ReadonlySet<string>): boolean {
  const candidate = object as Object3D & { isInstancedMesh?: boolean; isBatchedMesh?: boolean; uuid?: string };
  if (candidate.isInstancedMesh === true || candidate.isBatchedMesh === true) return true;
  if (object.visible === false) return true;
  if (object.name.length > 0 && animated.has(object.name)) return true;
  return candidate.uuid !== undefined && animated.has(candidate.uuid);
}

function collectTextureSlots(material: Material, target: Map<string, { texture: Texture; slots: Set<string> }>): string[] {
  const record = material as unknown as Record<string, unknown>;
  const slots: string[] = [];
  for (const slot of TEXTURE_SLOTS) {
    const value = record[slot];
    if (!isTextureLike(value)) continue;
    slots.push(slot);
    const existing = target.get(value.uuid) ?? { texture: value, slots: new Set<string>() };
    existing.slots.add(slot);
    target.set(value.uuid, existing);
  }
  return slots;
}

function boundsOf(root: Object3D): AssetBounds {
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root);
  if (box.isEmpty()) return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0] };
  const min: [number, number, number] = [box.min.x, box.min.y, box.min.z];
  const max: [number, number, number] = [box.max.x, box.max.y, box.max.z];
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

/** @internal Builds detailed mesh, material, texture, animation, and hierarchy facts for one template. */
export function inspectAssetTemplate(template: AssetTemplate): AssetInspection {
  const items = activeWalk(template.root);
  const nodes: AssetNodeInfo[] = [];
  const meshes: AssetMeshInfo[] = [];
  const materialByUuid = new Map<string, Material>();
  const skeletons = new Set<string>();
  const bones = new Set<string>();
  const textures = new Map<string, { texture: Texture; slots: Set<string> }>();
  let triangles = 0;
  let vertices = 0;
  let drawCalls = 0;
  let lodGroups = 0;
  let uvSets = 0;
  let morphTargetsTotal = 0;
  let anyVertexColors = false;
  let anyTangents = false;
  for (const item of items) {
    const object = item.object;
    nodes.push({ path: item.path, name: labelOf(object), type: object.type, children: object.children.length });
    const lod = object as LOD;
    if (lod.isLOD === true) lodGroups += 1;
    const mesh = object as Mesh;
    if (mesh.isMesh !== true) continue;
    const geometry = mesh.geometry as BufferGeometry | undefined;
    const attributes = geometry !== undefined && geometry !== null ? Object.keys(geometry.attributes).sort() : [];
    const vertexCount = geometry?.getAttribute('position')?.count ?? 0;
    const triCount = geometry !== undefined && geometry !== null ? triangleCount(geometry) : 0;
    const meshUvSets = attributes.filter((name) => name === 'uv' || /^uv\d+$/.test(name)).length;
    const meshVertexColors = attributes.includes('color');
    const meshTangents = attributes.includes('tangent');
    let meshMorphTargets = 0;
    if (geometry !== undefined && geometry !== null) {
      for (const entry of Object.values(geometry.morphAttributes)) {
        if (Array.isArray(entry)) meshMorphTargets = Math.max(meshMorphTargets, entry.length);
      }
    }
    uvSets = Math.max(uvSets, meshUvSets);
    morphTargetsTotal += meshMorphTargets;
    anyVertexColors = anyVertexColors || meshVertexColors;
    anyTangents = anyTangents || meshTangents;
    const rawMaterials: Material[] = Array.isArray(mesh.material)
      ? mesh.material.filter((entry): entry is Material => entry !== null && entry !== undefined)
      : mesh.material !== undefined && mesh.material !== null
        ? [mesh.material as Material]
        : [];
    for (const material of rawMaterials) materialByUuid.set(material.uuid, material);
    meshes.push({
      path: item.path,
      name: mesh.name.length > 0 ? mesh.name : 'unnamed',
      skinned: (mesh as SkinnedMesh).isSkinnedMesh === true,
      vertices: vertexCount,
      triangles: triCount,
      indexed: geometry !== undefined && geometry !== null && geometry.index !== null,
      attributes,
      materials: rawMaterials.map((material) => material.name.length > 0 ? material.name : 'unnamed'),
      morphTargets: meshMorphTargets,
      uvSets: meshUvSets,
      vertexColors: meshVertexColors,
      tangents: meshTangents,
    });
    triangles += triCount;
    vertices += vertexCount;
    drawCalls += Math.max(1, rawMaterials.length);
    const skinned = mesh as SkinnedMesh;
    if (skinned.isSkinnedMesh === true && skinned.skeleton !== undefined) {
      skeletons.add(skinned.skeleton.uuid);
      for (const bone of skinned.skeleton.bones) bones.add(bone.uuid);
    }
  }
  const materials: AssetMaterialInfo[] = [];
  for (const handle of template.materials) {
    if (!isMaterialHandle(handle)) continue;
    const native = handle.nativeMaterial;
    const slots = collectTextureSlots(native, textures);
    materials.push({
      name: handle.name,
      type: native.type,
      textureSlots: slots,
      doubleSided: native.side === DoubleSide,
      transparent: native.transparent || native.alphaTest > 0 || native.opacity < 1,
      features: materialFeatures(native),
    });
  }
  const textureInfos: AssetTextureInfo[] = [];
  for (const entry of textures.values()) {
    const size = imageSize(entry.texture);
    textureInfos.push({
      name: entry.texture.name.length > 0 ? entry.texture.name : 'unnamed',
      width: size.width,
      height: size.height,
      compressed: isCompressed(entry.texture),
      slots: [...entry.slots].sort(),
    });
  }
  const names = new Set<string>();
  for (const item of items) {
    const object = item.object;
    if (object.name.length > 0) names.add(object.name);
    if (object.uuid.length > 0) names.add(object.uuid);
  }
  const animations: AssetAnimationInfo[] = template.animations.map((clip, index) => {
    let unresolved = 0;
    for (const track of clip.tracks) {
      const dot = track.name.indexOf('.');
      const target = dot > 0 ? track.name.slice(0, dot) : track.name;
      if (!names.has(target)) unresolved += 1;
    }
    return {
      name: template.animationNames[index] ?? clip.name,
      duration: clip.duration,
      tracks: clip.tracks.length,
      unresolvedTracks: unresolved,
    };
  });
  return {
    id: template.id,
    name: template.name,
    url: template.url,
    format: template.format,
    bytes: template.stats.bytes,
    bounds: boundsOf(template.root),
    nodes,
    meshes,
    materials,
    textures: textureInfos,
    animations,
    skeletons: skeletons.size,
    bones: bones.size,
    triangles,
    vertices,
    drawCalls,
    lodGroups,
    uvSets,
    morphTargets: morphTargetsTotal,
    vertexColors: anyVertexColors,
    tangents: anyTangents,
    extensionsUsed: template.extensionsUsed,
    extensionsRequired: template.extensionsRequired,
    unsupportedExtensions: template.extensionsUsed.filter((name) => !SUPPORTED_GLTF_EXTENSIONS.includes(name)),
    warnings: template.warnings,
  };
}

function degenerateTriangles(geometry: BufferGeometry): { sampled: number; total: number; degenerate: number } {
  const position = geometry.getAttribute('position') as BufferAttribute | undefined;
  if (position === undefined) return { sampled: 0, total: 0, degenerate: 0 };
  const index = geometry.index;
  const total = Math.floor((index !== null ? index.count : position.count) / 3);
  const step = Math.max(1, Math.ceil(total / 60_000));
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();
  let degenerate = 0;
  let sampled = 0;
  for (let triangle = 0; triangle < total; triangle += step) {
    sampled += 1;
    const base = triangle * 3;
    const ia = index !== null ? index.getX(base) : base;
    const ib = index !== null ? index.getX(base + 1) : base + 1;
    const ic = index !== null ? index.getX(base + 2) : base + 2;
    if (ia >= position.count || ib >= position.count || ic >= position.count) {
      degenerate += 1;
      continue;
    }
    a.fromBufferAttribute(position, ia);
    b.fromBufferAttribute(position, ib);
    c.fromBufferAttribute(position, ic);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    const areaSq = ab.cross(ac).lengthSq() * 0.25;
    if (!Number.isFinite(areaSq) || areaSq < 1e-16) degenerate += 1;
  }
  return { sampled, total, degenerate };
}

/** @internal Validates geometry, materials, textures, skeletons, weights, clips, and bounds of one template. */
export function validateAssetTemplate(template: AssetTemplate, options?: AssetValidationOptions): AssetValidationReport {
  const record = assertRecord(options === undefined ? {} : options, 'asset.validate');
  const maxTextureSize = readNumber(record.maxTextureSize, 'asset.validate.maxTextureSize', {
    fallback: 4096,
    min: 64,
    max: 16_384,
    integer: true,
  });
  const requireAnimations = readBoolean(record.requireAnimations, 'asset.validate.requireAnimations', false);
  const maxMaterialFeatures = readNumber(record.maxMaterialFeatures, 'asset.validate.maxMaterialFeatures', {
    fallback: 8,
    min: 1,
    max: 20,
    integer: true,
  });
  const inspection = inspectAssetTemplate(template);
  const issues: AssetValidationIssue[] = [];
  const add = (
    code: AssetValidationIssueCode,
    severity: 'error' | 'warning' | 'info',
    message: string,
    suggestion: string,
    extra: { path?: string; metric?: number } = {},
  ): void => {
    issues.push({ code, severity, message, suggestion, ...extra });
  };
  for (const texture of inspection.textures) {
    if (texture.width === 0 || texture.height === 0) {
      add(
        'missing-texture-image',
        'warning',
        `Texture "${texture.name}" has no decoded image data.`,
        'Re-export the asset with embedded images or check the decoder path.',
        { path: texture.name },
      );
    }
    const edge = Math.max(texture.width, texture.height);
    if (edge > maxTextureSize) {
      add(
        'texture-size-anomaly',
        'warning',
        `Texture "${texture.name}" is ${texture.width} x ${texture.height}px, above the ${maxTextureSize}px limit.`,
        'Downscale the texture for its on-screen size or raise maxTextureSize.',
        { path: texture.name, metric: edge },
      );
    }
  }
  for (const material of inspection.materials) {
    const complexity = material.features.length + material.textureSlots.length;
    if (complexity > maxMaterialFeatures) {
      add(
        'material-complexity',
        'info',
        `Material "${material.name}" combines ${material.features.length} features and ${material.textureSlots.length} texture slots.`,
        'Check that every feature and texture slot is needed for the intended look and target hardware.',
        { path: material.name, metric: complexity },
      );
    }
  }
  for (const item of activeWalk(template.root)) {
    const mesh = item.object as Mesh;
    if (mesh.isMesh !== true) continue;
    const geometry = mesh.geometry as BufferGeometry | undefined;
    if (geometry === undefined || geometry === null) {
      add('missing-geometry', 'error', `Mesh "${item.path}" has no geometry.`, 'Export the mesh with a valid primitive.', { path: item.path });
      continue;
    }
    const position = geometry.getAttribute('position') as BufferAttribute | undefined;
    if (position === undefined || position.count === 0) {
      add('missing-geometry', 'error', `Mesh "${item.path}" has no vertex positions.`, 'Export the mesh with a valid POSITION accessor.', { path: item.path });
      continue;
    }
    let invalidPositions = false;
    for (let index = 0; index < position.count * 3; index += 1) {
      const value = position.array[index] as number;
      if (!Number.isFinite(value)) {
        invalidPositions = true;
        break;
      }
    }
    if (invalidPositions) {
      add('invalid-positions', 'error', `Mesh "${item.path}" contains NaN or infinite positions.`, 'Remove invalid vertices or re-export with float32 positions.', { path: item.path });
    }
    const degenerate = degenerateTriangles(geometry);
    if (degenerate.degenerate > 0) {
      const severe = degenerate.degenerate > Math.max(4, degenerate.sampled * 0.02);
      add(
        'degenerate-triangles',
        severe ? 'error' : 'warning',
        `Mesh "${item.path}" has ${degenerate.degenerate} near-zero-area triangles.`,
        'Weld close vertices and remove zero-area faces before export.',
        { path: item.path, metric: degenerate.degenerate },
      );
    }
    const normal = geometry.getAttribute('normal') as BufferAttribute | undefined;
    if (normal === undefined) {
      add('missing-normals', 'warning', `Mesh "${item.path}" has no normal attribute.`, 'Export normals from the modeling tool or run optimize() with tangents enabled.', { path: item.path });
    } else {
      let invalidNormals = 0;
      for (let index = 0; index < normal.count; index += 1) {
        const lengthSq = normal.getX(index) ** 2 + normal.getY(index) ** 2 + normal.getZ(index) ** 2;
        if (!Number.isFinite(lengthSq) || lengthSq < 1e-6) invalidNormals += 1;
      }
      if (invalidNormals > 0) {
        add('invalid-normals', 'warning', `Mesh "${item.path}" has ${invalidNormals} zero-length or non-finite normals.`, 'Recompute normals and remove degenerate faces.', { path: item.path, metric: invalidNormals });
      }
    }
    const rawMaterials = (Array.isArray(mesh.material) ? mesh.material : mesh.material !== undefined && mesh.material !== null ? [mesh.material] : []).filter(
      (entry): entry is Material =>
        entry !== null && entry !== undefined && (entry as { isMaterial?: boolean }).isMaterial === true,
    );
    if (rawMaterials.length === 0) {
      add('missing-material', 'error', `Mesh "${item.path}" has no material.`, 'Assign or export a material for every primitive.', { path: item.path });
    } else if (rawMaterials.some((material) => materialUsesTextures(material)) && geometry.getAttribute('uv') === undefined) {
      add('missing-uvs', 'warning', `Mesh "${item.path}" has a textured material but no UV coordinates.`, 'Unwrap the mesh and export TEXCOORD_0, or use an untextured material on this mesh.', { path: item.path });
    }
    const skinned = mesh as SkinnedMesh;
    if (skinned.isSkinnedMesh === true) {
      const skinIndex = geometry.getAttribute('skinIndex') as BufferAttribute | undefined;
      const skinWeight = geometry.getAttribute('skinWeight') as BufferAttribute | undefined;
      const boneCount = skinned.skeleton?.bones.length ?? 0;
      if (skinned.skeleton === undefined || boneCount === 0) {
        add('broken-skeleton', 'error', `Skinned mesh "${item.path}" has no skeleton bones.`, 'Re-skin the mesh and export the skin joints and inverse bind matrices.', { path: item.path });
      } else {
        let brokenBone = false;
        for (const bone of skinned.skeleton.bones) {
          const p = bone.position;
          if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) brokenBone = true;
        }
        if (brokenBone) {
          add('broken-skeleton', 'error', `Skinned mesh "${item.path}" has a bone with non-finite transform values.`, 'Check the joint hierarchy in the source file.', { path: item.path });
        }
      }
      if (skinIndex === undefined || skinWeight === undefined) {
        add('invalid-skin-weights', 'error', `Skinned mesh "${item.path}" has no skinIndex or skinWeight attributes.`, 'Export JOINTS_0 and WEIGHTS_0 with the skin.', { path: item.path });
      } else if (boneCount > 0) {
        const step = Math.max(1, Math.ceil(skinIndex.count / 60_000));
        let invalidVertices = 0;
        for (let vertex = 0; vertex < skinIndex.count; vertex += step) {
          let sum = 0;
          let bad = false;
          for (let channel = 0; channel < 4; channel += 1) {
            const weight = skinWeight.getComponent(vertex, channel);
            const bone = skinIndex.getComponent(vertex, channel);
            if (!Number.isFinite(weight) || weight < 0 || !Number.isInteger(bone) || bone < 0 || bone >= boneCount) bad = true;
            sum += Number.isFinite(weight) ? weight : 0;
          }
          if (bad || sum <= 0 || Math.abs(sum - 1) > 0.05) invalidVertices += 1;
        }
        if (invalidVertices > 0) {
          add('invalid-skin-weights', 'warning', `Skinned mesh "${item.path}" has ${invalidVertices} vertices with invalid or unnormalized bone weights.`, 'Limit each vertex to four normalized weights that reference existing joints.', { path: item.path, metric: invalidVertices });
        }
      }
    }
  }
  const unresolved = inspection.animations.reduce((sum, clip) => sum + clip.unresolvedTracks, 0);
  if (unresolved > 0) {
    add('unresolved-animation-track', 'warning', `${unresolved} animation tracks target nodes that are missing from the asset.`, 'Check that clips and animated nodes belong to the same export.', { metric: unresolved });
  }
  if (requireAnimations && inspection.animations.length === 0) {
    add('missing-animation-clips', 'warning', 'The asset has no animation clips. This category expects at least one clip.', 'Export clips with the asset or disable requireAnimations.');
  }
  const maxDim = Math.max(inspection.bounds.size[0], inspection.bounds.size[1], inspection.bounds.size[2]);
  if (inspection.meshes.length > 0 && (maxDim < 0.001 || maxDim > 1000)) {
    add('implausible-bounds', 'warning', `Asset bounds are ${maxDim.toFixed(4)} units across, which suggests a wrong export scale.`, 'Export in meters and apply object scale before export.', { metric: maxDim });
  }
  issues.sort((left, right) => SEVERITY_ORDER[left.severity] - SEVERITY_ORDER[right.severity]);
  const counts = {
    error: issues.filter((issue) => issue.severity === 'error').length,
    warning: issues.filter((issue) => issue.severity === 'warning').length,
    info: issues.filter((issue) => issue.severity === 'info').length,
  };
  return {
    assetName: template.name,
    passed: counts.error === 0,
    score: Math.max(0, Math.min(100, 100 - counts.error * 18 - counts.warning * 4)),
    issues,
    counts,
  };
}

function measure(template: AssetTemplate): AssetOptimizationTotals {
  const geometries = new Set<BufferGeometry>();
  let triangles = 0;
  let vertices = 0;
  let drawCalls = 0;
  let lodGroups = 0;
  for (const item of activeWalk(template.root)) {
    const object = item.object;
    if ((object as LOD).isLOD === true) lodGroups += 1;
    const mesh = object as Mesh;
    if (mesh.isMesh !== true) continue;
    const geometry = mesh.geometry as BufferGeometry | undefined;
    if (geometry === undefined || geometry === null) continue;
    geometries.add(geometry);
    triangles += triangleCount(geometry);
    vertices += geometry.getAttribute('position')?.count ?? 0;
    const count = Array.isArray(mesh.material) ? mesh.material.length : 1;
    drawCalls += Math.max(1, count);
  }
  return { triangles, vertices, drawCalls, geometries: geometries.size, lodGroups };
}

/** @internal Optimizes a template in place and returns measured before and after totals. */
export async function optimizeAssetTemplate(template: AssetTemplate, options?: AssetOptimizeOptions): Promise<AssetOptimizationReport> {
  const record = assertRecord(options === undefined ? {} : options, 'asset.optimize');
  const wantTangents = readBoolean(record.tangents, 'asset.optimize.tangents', true);
  const wantWeld = readBoolean(record.weld, 'asset.optimize.weld', false);
  const weldTolerance = readNumber(record.weldTolerance, 'asset.optimize.weldTolerance', { fallback: 0.0001, min: 0.000001, max: 0.1 });
  const wantMerge = readBoolean(record.mergeStatic, 'asset.optimize.mergeStatic', true);
  const wantLods = readBoolean(record.lods, 'asset.optimize.lods', false);
  const lodLevels = readNumber(record.lodLevels, 'asset.optimize.lodLevels', { fallback: 1, min: 1, max: 3, integer: true });
  const lodRatio = readNumber(record.lodRatio, 'asset.optimize.lodRatio', { fallback: 0.5, min: 0.1, max: 0.9 });
  const lodDistance = readNumber(record.lodDistance, 'asset.optimize.lodDistance', { fallback: 25, min: 0.01, max: 10_000 });
  const lodMinTriangles = readNumber(record.lodMinTriangles, 'asset.optimize.lodMinTriangles', { fallback: 800, min: 200, max: 5_000_000, integer: true });
  if (template.disposed) {
    throw new NexusError('DISPOSED', 'This asset is disposed.', { hint: 'Load the asset again with nx.assets.load().' });
  }
  const root = template.root;
  const animated = animatedNodeKeys(template.animations);
  const before = measure(template);
  let tangentsGenerated = 0;
  let weldedGeometries = 0;
  let mergedMeshes = 0;
  let lodChains = 0;
  let lodMeshes = 0;

  if (wantTangents) {
    for (const geometry of template.geometryList()) {
      if (
        geometry.index === null ||
        geometry.index.count % 3 !== 0 ||
        geometry.getAttribute('position') === undefined ||
        geometry.getAttribute('normal') === undefined ||
        geometry.getAttribute('uv') === undefined ||
        geometry.getAttribute('tangent') !== undefined
      ) {
        continue;
      }
      try {
        geometry.computeTangents();
        tangentsGenerated += 1;
      } catch {
        // The index contains non-triangle primitives; keep derivative tangents instead.
      }
    }
  }

  if (wantWeld) {
    const replacements = new Map<BufferGeometry, BufferGeometry>();
    for (const geometry of template.geometryList()) {
      if (geometry.getAttribute('position') === undefined) continue;
      if (Object.keys(geometry.morphAttributes).length > 0) continue;
      try {
        const welded = mergeVertices(geometry, weldTolerance);
        const beforeCount = geometry.getAttribute('position').count;
        const afterCount = welded.getAttribute('position').count;
        if (afterCount < beforeCount) {
          template.registerGeometry(welded);
          replacements.set(geometry, welded);
          weldedGeometries += 1;
        } else {
          welded.dispose();
        }
      } catch {
        // Unsupported attribute layout; leave this geometry untouched.
      }
    }
    if (replacements.size > 0) {
      for (const item of activeWalk(root)) {
        const mesh = item.object as Mesh;
        if (mesh.isMesh !== true) continue;
        const replacement = replacements.get(mesh.geometry as BufferGeometry);
        if (replacement !== undefined) mesh.geometry = replacement;
      }
    }
  }

  if (wantMerge) {
    const parents: Object3D[] = [];
    for (const item of activeWalk(root)) parents.push(item.object);
    for (const parent of parents) {
      const groups = new Map<string, Mesh[]>();
      for (const child of parent.children) {
        const mesh = child as Mesh;
        if (mesh.isMesh !== true) continue;
        if ((mesh as SkinnedMesh).isSkinnedMesh === true) continue;
        if ((mesh as unknown as { isLOD?: boolean }).isLOD === true) continue;
        if (isProtectedMesh(mesh, animated)) continue;
        if (mesh.children.length > 0) continue;
        if (mesh.morphTargetInfluences !== undefined && mesh.morphTargetInfluences.length > 0) continue;
        if (Array.isArray(mesh.material) || mesh.material === undefined || mesh.material === null) continue;
        const geometry = mesh.geometry as BufferGeometry | undefined;
        if (geometry === undefined || geometry === null) continue;
        const attributes = Object.keys(geometry.attributes).sort().join(',');
        if (!attributes.includes('position') || !attributes.includes('normal')) continue;
        if (Object.keys(geometry.morphAttributes).length > 0) continue;
        const key = `${(mesh.material as Material).uuid}|${attributes}|${geometry.index !== null ? 'i' : 'n'}|${mesh.castShadow ? 1 : 0}${mesh.receiveShadow ? 1 : 0}`;
        const group = groups.get(key) ?? [];
        group.push(mesh);
        groups.set(key, group);
      }
      for (const group of groups.values()) {
        if (group.length < 2) continue;
        if (group.some((mesh) => isProtectedMesh(mesh, animated))) continue;
        const first = group[0] as Mesh;
        const clones: BufferGeometry[] = [];
        const mergedGeometry = ((): BufferGeometry | null => {
          for (const mesh of group) {
            const source = mesh.geometry as BufferGeometry;
            const clone = source.clone();
            mesh.updateMatrix();
            clone.applyMatrix4(mesh.matrix);
            clones.push(clone);
          }
          return mergeGeometries(clones, false);
        })();
        if (mergedGeometry === null) {
          for (const clone of clones) clone.dispose();
          continue;
        }
        for (const clone of clones) clone.dispose();
        const mergedMesh = new Mesh(mergedGeometry, first.material);
        mergedMesh.name = first.name;
        mergedMesh.castShadow = first.castShadow;
        mergedMesh.receiveShadow = first.receiveShadow;
        template.registerGeometry(mergedGeometry);
        parent.add(mergedMesh);
        for (const mesh of group) parent.remove(mesh);
        mergedMeshes += group.length - 1;
      }
    }
  }

  if (wantLods) {
    const targets: Mesh[] = [];
    for (const item of activeWalk(root)) {
      const mesh = item.object as Mesh;
      if (mesh.isMesh !== true) continue;
      if ((mesh as SkinnedMesh).isSkinnedMesh === true) continue;
      if (isProtectedMesh(mesh, animated)) continue;
      if (mesh.parent === null || (mesh.parent as unknown as { isLOD?: boolean }).isLOD === true) continue;
      if (mesh.children.length > 0 || Array.isArray(mesh.material)) continue;
      if (mesh.morphTargetInfluences !== undefined && mesh.morphTargetInfluences.length > 0) continue;
      const geometry = mesh.geometry as BufferGeometry | undefined;
      if (geometry === undefined || geometry === null) continue;
      if (geometry.getAttribute('position') === undefined) continue;
      if (Object.keys(geometry.morphAttributes).length > 0) continue;
      if (Object.keys(geometry.attributes).some((name) => name === 'skinIndex' || name === 'skinWeight')) continue;
      if (triangleCount(geometry) < lodMinTriangles) continue;
      targets.push(mesh);
    }
    const modifier = new SimplifyModifier();
    for (const mesh of targets) {
      const geometry = mesh.geometry as BufferGeometry;
      const baseTriangles = triangleCount(geometry);
      const baseVertices = geometry.getAttribute('position').count;
      const levels: { geometry: BufferGeometry; distance: number }[] = [];
      let previousTriangles = baseTriangles;
      for (let level = 1; level <= lodLevels; level += 1) {
        const keepRatio = Math.pow(lodRatio, level);
        const removeCount = Math.max(1, Math.round(baseVertices * (1 - keepRatio)));
        try {
          const simplified = (await modifier.modify(geometry, removeCount)) as BufferGeometry;
          if (template.disposed) {
            simplified.dispose();
            throw new NexusError('DISPOSED', 'This asset is disposed.', { hint: 'Load the asset again with nx.assets.load().' });
          }
          const simplifiedTriangles = triangleCount(simplified);
          if (simplifiedTriangles <= 0 || simplifiedTriangles >= previousTriangles) {
            simplified.dispose();
            continue;
          }
          previousTriangles = simplifiedTriangles;
          template.registerGeometry(simplified);
          levels.push({ geometry: simplified, distance: lodDistance * level });
        } catch {
          // The simplifier cannot process this geometry layout; keep the earlier levels.
          break;
        }
      }
      if (levels.length === 0) continue;
      const parent = mesh.parent;
      if (parent === null) continue;
      const lod = new LOD();
      lod.name = mesh.name;
      lod.position.copy(mesh.position);
      lod.quaternion.copy(mesh.quaternion);
      lod.scale.copy(mesh.scale);
      mesh.position.set(0, 0, 0);
      mesh.quaternion.identity();
      mesh.scale.set(1, 1, 1);
      mesh.updateMatrix();
      lod.addLevel(mesh, 0);
      for (const level of levels) {
        const simplifiedMesh = new Mesh(level.geometry, mesh.material);
        simplifiedMesh.name = `${mesh.name}-lod${level}`;
        simplifiedMesh.castShadow = mesh.castShadow;
        simplifiedMesh.receiveShadow = mesh.receiveShadow;
        lod.addLevel(simplifiedMesh, level.distance);
      }
      parent.add(lod);
      parent.remove(mesh);
      lod.updateMatrixWorld(true);
      lodChains += 1;
      lodMeshes += levels.length;
    }
  }

  template.refreshStats();
  const after = measure(template);
  return {
    assetName: template.name,
    before,
    after,
    tangentsGenerated,
    weldedGeometries,
    mergedMeshes,
    lodChains,
    lodMeshes,
    unchanged: tangentsGenerated === 0 && weldedGeometries === 0 && mergedMeshes === 0 && lodChains === 0,
  };
}
