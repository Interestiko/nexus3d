import { Box3, BufferAttribute, BufferGeometry, Material, Mesh, SkinnedMesh, Texture, Vector3 } from 'three';
import type { Object3D } from 'three';
import { NexusError } from '../core/errors.js';
import { assertRecord, invalid, readBoolean, readEnum, readNumber } from '../core/readers.js';
import type { Vec3 } from '../core/types.js';
import type { QualityPreset } from '../pipeline/types.js';
import { QUALITY_PROFILE_NAMES, QUALITY_PROFILES } from './profiles.js';
import type { QualityProfileApplyOptions, QualityProfileApplyReport, QualityProfileSpec } from './profiles.js';
import { isMaterialHandle } from '../materials/MaterialHandle.js';
import type { MaterialLibrary } from '../materials/MaterialLibrary.js';
import type { Scene } from '../scene/Scene.js';
import type { NexusScene } from '../scene/types.js';
import type {
  AssetCategory,
  AssetQualityOptions,
  QualityIssue,
  QualityIssueCategory,
  QualityIssueSeverity,
  QualityMetrics,
  QualityReport,
  QualityValidatorApi,
  VisualReviewGuidance,
} from './types.js';

/** @internal Dependencies for the quality validator. */
/** @internal Dependencies for the quality validator. */
export interface QualityManagerOptions {
  readonly isEngineDisposed: () => boolean;
  readonly resolveScene: (scene: NexusScene) => Scene;
  readonly getActiveScene?: () => Scene | null;
  readonly getAllScenes?: () => readonly Scene[];
  readonly applyPipelineQuality?: (quality: QualityPreset) => void;
  readonly materials: MaterialLibrary;
}

const CATEGORIES: readonly AssetCategory[] = [
  'furniture',
  'character',
  'creature',
  'mechanical',
  'architecture',
  'prop',
  'environment',
  'generic',
];

interface CategoryBudgets {
  readonly triangles: number;
  readonly drawCalls: number;
  readonly materials: number;
  readonly minDetailTriangles: number;
}

const BUDGETS: Record<AssetCategory, CategoryBudgets> = {
  furniture: { triangles: 300_000, drawCalls: 64, materials: 12, minDetailTriangles: 150 },
  character: { triangles: 350_000, drawCalls: 48, materials: 16, minDetailTriangles: 400 },
  creature: { triangles: 450_000, drawCalls: 64, materials: 18, minDetailTriangles: 600 },
  mechanical: { triangles: 420_000, drawCalls: 96, materials: 18, minDetailTriangles: 250 },
  architecture: { triangles: 500_000, drawCalls: 128, materials: 16, minDetailTriangles: 100 },
  prop: { triangles: 180_000, drawCalls: 40, materials: 10, minDetailTriangles: 80 },
  environment: { triangles: 1_500_000, drawCalls: 600, materials: 28, minDetailTriangles: 500 },
  generic: { triangles: 600_000, drawCalls: 200, materials: 24, minDetailTriangles: 40 },
};

const SEVERITY_ORDER: Record<QualityIssueSeverity, number> = {
  error: 0,
  warning: 1,
  info: 2,
  review: 3,
};

interface GeometryFacts {
  triangles: number;
  degenerate: number;
  missingNormals: boolean;
  invalidNormals: number;
  missingUv: boolean;
  invalidPositions: boolean;
  hasTangents: boolean;
  invalidTangents: number;
}

function geometryFacts(geometry: BufferGeometry): GeometryFacts {
  const position = geometry.getAttribute('position') as BufferAttribute | undefined;
  if (position === undefined) {
    return {
      triangles: 0,
      degenerate: 0,
      missingNormals: true,
      invalidNormals: 0,
      missingUv: true,
      invalidPositions: true,
      hasTangents: false,
      invalidTangents: 0,
    };
  }
  const index = geometry.index;
  const triangleCount = Math.floor((index !== null ? index.count : position.count) / 3);
  const normal = geometry.getAttribute('normal') as BufferAttribute | undefined;
  const uv = geometry.getAttribute('uv') as BufferAttribute | undefined;
  let invalidPositions = false;
  for (let i = 0; i < position.count * 3; i += 1) {
    const value = position.array[i] as number;
    if (!Number.isFinite(value)) {
      invalidPositions = true;
      break;
    }
  }
  let invalidNormals = 0;
  if (normal !== undefined) {
    for (let i = 0; i < normal.count; i += 1) {
      const nx = normal.getX(i);
      const ny = normal.getY(i);
      const nz = normal.getZ(i);
      const lengthSq = nx * nx + ny * ny + nz * nz;
      if (!Number.isFinite(lengthSq) || lengthSq < 0.000001) invalidNormals += 1;
    }
  }
  const tangent = geometry.getAttribute('tangent') as BufferAttribute | undefined;
  let invalidTangents = 0;
  if (tangent !== undefined) {
    for (let i = 0; i < tangent.count; i += 1) {
      const tx = tangent.getX(i);
      const ty = tangent.getY(i);
      const tz = tangent.getZ(i);
      const tw = tangent.itemSize > 3 ? tangent.getW(i) : 1;
      const lengthSq = tx * tx + ty * ty + tz * tz;
      if (!Number.isFinite(lengthSq) || !Number.isFinite(tw) || lengthSq < 0.000001) invalidTangents += 1;
    }
  }
  let degenerate = 0;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();
  const cross = new Vector3();
  const maxSamples = 60_000;
  const step = Math.max(1, Math.ceil(triangleCount / maxSamples));
  for (let triangle = 0; triangle < triangleCount; triangle += step) {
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
    cross.crossVectors(ab, ac);
    const areaSq = cross.lengthSq() * 0.25;
    if (!Number.isFinite(areaSq) || areaSq < 1e-16) degenerate += 1;
  }
  return {
    triangles: triangleCount,
    degenerate,
    missingNormals: normal === undefined,
    invalidNormals,
    missingUv: uv === undefined,
    invalidPositions,
    hasTangents: tangent !== undefined,
    invalidTangents,
  };
}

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

function textureProperties(material: Material): Texture[] {
  const record = material as unknown as Record<string, unknown>;
  const textures: Texture[] = [];
  for (const key of TEXTURE_SLOTS) {
    const value = record[key];
    if (value !== null && typeof value === 'object' && (value as Texture).isTexture === true) {
      textures.push(value as Texture);
    }
  }
  return textures;
}

function colorValue(value: unknown): string {
  return (value as { getHexString?: () => string } | undefined)?.getHexString?.() ?? '';
}

function scalarValue(value: unknown): string {
  return typeof value === 'number' ? String(value) : typeof value === 'boolean' ? String(value) : '';
}

function materialSignature(material: Material): string {
  const record = material as unknown as Record<string, unknown>;
  const maps = textureProperties(material).map((texture) => texture.uuid).join(',');
  const vector = (value: unknown): string => {
    const candidate = value as { x?: number; y?: number } | undefined;
    return candidate !== undefined && typeof candidate.x === 'number'
      ? `${candidate.x},${candidate.y ?? ''}`
      : '';
  };
  return [
    material.type,
    colorValue(record.color),
    colorValue(record.emissive),
    colorValue(record.sheenColor),
    colorValue(record.specularColor),
    colorValue(record.attenuationColor),
    vector(record.normalScale),
    scalarValue(record.roughness),
    scalarValue(record.metalness),
    scalarValue(record.opacity),
    scalarValue(record.transparent),
    scalarValue(record.alphaTest),
    scalarValue(record.depthWrite),
    scalarValue(record.side),
    scalarValue(record.flatShading),
    scalarValue(record.vertexColors),
    scalarValue(record.emissiveIntensity),
    scalarValue(record.aoMapIntensity),
    scalarValue(record.clearcoat),
    scalarValue(record.clearcoatRoughness),
    scalarValue(record.sheen),
    scalarValue(record.sheenRoughness),
    scalarValue(record.specularIntensity),
    scalarValue(record.iridescence),
    scalarValue(record.iridescenceIOR),
    scalarValue(record.anisotropy),
    scalarValue(record.anisotropyRotation),
    scalarValue(record.transmission),
    scalarValue(record.thickness),
    scalarValue(record.ior),
    scalarValue(record.attenuationDistance),
    scalarValue(record.dispersion),
    maps,
  ].join('|');
}

function boxToBounds(box: Box3): { min: Vec3; max: Vec3; size: Vec3 } {
  if (box.isEmpty()) {
    return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0] };
  }
  const min: Vec3 = [box.min.x, box.min.y, box.min.z];
  const max: Vec3 = [box.max.x, box.max.y, box.max.z];
  return {
    min,
    max,
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
  };
}

function visualGuidance(category: AssetCategory): VisualReviewGuidance {
  const views: Record<AssetCategory, string[]> = {
    furniture: ['three-quarter front view', 'close-up of the top edge and joinery', 'underside and fasteners', 'rear view'],
    character: ['front full-body view', 'three-quarter face and hands close-up', 'side silhouette', 'deformed pose at maximum limb bend'],
    creature: ['three-quarter full-body view', 'head and mouth close-up', 'side silhouette', 'locomotion mid-stride and turning pose'],
    mechanical: ['three-quarter front view', 'access panel and fastener close-up', 'side mechanisms', 'rear pipe and cable routing'],
    architecture: ['interior three-quarter view', 'wall panel and trim close-up', 'door threshold and joints', 'overhead or floor plan view'],
    prop: ['three-quarter view', 'close-up of the main detail', 'back and underside'],
    environment: ['eye-level establishing view', 'corner and ceiling detail', 'floor material close-up', 'alternate angle showing lighting balance'],
    generic: ['three-quarter view', 'side view', 'close-up of the most detailed area', 'rear view'],
  };
  const checklist: Record<AssetCategory, string[]> = {
    furniture: ['Does the silhouette read as real furniture?', 'Are edges beveled and legs attached structurally?', 'Is wood grain scale believable?', 'Are fasteners visible only where construction needs them?'],
    character: ['Do proportions and silhouette read clearly?', 'Do joints keep volume in extreme poses?', 'Are skin, cloth, and eye materials distinct?', 'Does idle and locomotion have weight and secondary motion?'],
    creature: ['Is the silhouette original and recognizable?', 'Are anatomy and joints coherent along the whole body?', 'Do membranes, hide, and eyes respond differently to light?', 'Do limbs, spine, head, and tail move as one coordinated body?'],
    mechanical: ['Does construction look engineered?', 'Are panels, fasteners, vents, and couplings aligned?', 'Do metal surfaces show wear and roughness variation?', 'Do moving parts have clear pivots and clearance?'],
    architecture: ['Do wall panels, baseboards, and doors meet cleanly?', 'Is the floor plan and scale believable?', 'Do light fixtures and vents belong to the room?', 'Are worn areas placed where people and equipment touch?'],
    prop: ['Is the main shape readable at a distance?', 'Are materials appropriate for the object?', 'Does detail density match the viewing distance?'],
    environment: ['Does the space read as one intentional location?', 'Are props grounded and scaled correctly?', 'Do materials and lights support each other?', 'Are signs of use placed logically?'],
    generic: ['Does the silhouette read clearly?', 'Are materials and textures plausible?', 'Are there obvious intersections or floating parts?'],
  };
  return {
    recommended: true,
    views: views[category],
    checklist: checklist[category],
    note: 'Numeric checks cannot judge artistic quality. Render the asset, inspect it from several views, and review the screenshots against the checklist. Human or agent visual review is required before calling an asset final.',
  };
}

/** Technical asset validator with category-specific rules and visual review guidance. */
export class QualityManager implements QualityValidatorApi {
  private readonly isEngineDisposed: () => boolean;
  private readonly resolveScene: (scene: NexusScene) => Scene;
  private readonly materials: MaterialLibrary;
  private readonly getActiveScene: () => Scene | null;
  private readonly getAllScenes: () => readonly Scene[];
  private readonly applyPipelineQuality: (quality: QualityPreset) => void;

  constructor(options: QualityManagerOptions) {
    this.isEngineDisposed = options.isEngineDisposed;
    this.resolveScene = options.resolveScene;
    this.materials = options.materials;
    this.getActiveScene = options.getActiveScene ?? (() => null);
    this.getAllScenes = options.getAllScenes ?? (() => []);
    this.applyPipelineQuality = options.applyPipelineQuality ?? (() => undefined);
  }

  categories(): readonly AssetCategory[] {
    return CATEGORIES;
  }

  profiles(): readonly QualityProfileSpec[] {
    return QUALITY_PROFILE_NAMES.map((name) => ({ ...QUALITY_PROFILES[name] }));
  }

  applyProfile(profile: QualityPreset, options?: QualityProfileApplyOptions): QualityProfileApplyReport {
    if (this.isEngineDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
    if (typeof profile !== 'string' || !QUALITY_PROFILE_NAMES.includes(profile)) {
      throw invalid(
        'quality.applyProfile.profile',
        `quality.applyProfile.profile must be one of: ${QUALITY_PROFILE_NAMES.join(', ')}.`,
        'Pass low, medium, high, ultra, or cinematic.',
      );
    }
    const record = options === undefined ? {} : assertRecord(options, 'quality.applyProfile');
    const spec = QUALITY_PROFILES[profile];
    const updateShadows = readBoolean(record.shadows, 'quality.applyProfile.shadows', true);
    const updateLods = readBoolean(record.lods, 'quality.applyProfile.lods', true);
    let reportScene: Scene | null;
    let scenes: Scene[];
    if (record.scene !== undefined) {
      if (record.scene === null || typeof record.scene !== 'object') {
        throw invalid('quality.applyProfile.scene', 'quality.applyProfile.scene must be a scene handle from nx.scenes.create().', 'Pass a scene or omit scene to update all live scenes.');
      }
      const resolved = this.resolveScene(record.scene as NexusScene);
      scenes = resolved.disposed ? [] : [resolved];
      reportScene = resolved.disposed ? null : resolved;
    } else {
      const active = this.getActiveScene();
      scenes = this.getAllScenes().filter((entry) => !entry.disposed);
      if (active !== null && !active.disposed && !scenes.includes(active)) scenes.push(active);
      reportScene = active !== null && !active.disposed ? active : scenes[0] ?? null;
    }
    this.applyPipelineQuality(profile);
    let lightsUpdated = 0;
    let lodsUpdated = 0;
    for (const scene of scenes) {
      if (updateShadows) {
        scene.nativeScene.traverse((object) => {
          const light = object as unknown as {
            isLight?: boolean;
            castShadow?: boolean;
            shadow?: { mapSize?: { set(x: number, y: number): void }; map?: { dispose(): void } | null };
          };
          if (light.isLight !== true || light.castShadow !== true) return;
          const shadow = light.shadow;
          if (shadow === undefined || shadow.mapSize === undefined) return;
          if (shadow.map !== null && shadow.map !== undefined) {
            try {
              shadow.map.dispose();
            } catch {
              // A shadow map that is already released must not stop the profile change.
            }
          }
          shadow.map = null;
          shadow.mapSize.set(spec.shadowMapSize, spec.shadowMapSize);
          lightsUpdated += 1;
        });
      }
      if (updateLods) {
        for (const lod of scene.lods.list()) {
          if ((lod as { disposed?: boolean }).disposed === true) continue;
          lod.setDistanceScale(spec.lodDistanceScale);
          lodsUpdated += 1;
        }
      }
    }
    const scene = reportScene;
    return {
      profile: spec.profile,
      pipelineQuality: spec.profile,
      renderScale: spec.renderScale,
      bloomResolutionScale: spec.bloomResolutionScale,
      shadowMapSize: spec.shadowMapSize,
      lightsUpdated,
      lodDistanceScale: spec.lodDistanceScale,
      lodsUpdated,
      textureScale: spec.textureScale,
      geometryProfile: spec.geometryProfile,
      animationInterval: spec.animationInterval,
      sceneId: scene !== null && !scene.disposed ? scene.id : null,
    };
  }

  validate(options: AssetQualityOptions): QualityReport {
    if (this.isEngineDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
    const record = assertRecord(options, 'quality');
    const sceneValue = record.scene;
    if (sceneValue === null || typeof sceneValue !== 'object') {
      throw invalid('quality.scene', 'quality.scene must be a scene handle from nx.scenes.create().', 'Pass a scene.');
    }
    const scene = this.resolveScene(sceneValue as NexusScene);
    const category = readEnum<AssetCategory>(record.category, 'quality.category', CATEGORIES, 'generic');
    const budget = BUDGETS[category];
    const maxTriangles = readNumber(record.maxTriangles, 'quality.maxTriangles', {
      fallback: budget.triangles,
      min: 1,
      max: 20_000_000,
      integer: true,
    });
    const maxDrawCalls = readNumber(record.maxDrawCalls, 'quality.maxDrawCalls', {
      fallback: budget.drawCalls,
      min: 1,
      max: 20_000,
      integer: true,
    });
    const maxMaterials = readNumber(record.maxMaterials, 'quality.maxMaterials', {
      fallback: budget.materials,
      min: 1,
      max: 2000,
      integer: true,
    });
    const allowedTextureSize = readNumber(record.maxTextureSize, 'quality.maxTextureSize', {
      fallback: 4096,
      min: 64,
      max: 16_384,
      integer: true,
    });
    const requireTextures = readBoolean(record.requireTextures, 'quality.requireTextures', true);
    const issues: QualityIssue[] = [];
    const add = (
      code: string,
      issueCategory: QualityIssueCategory,
      severity: QualityIssueSeverity,
      message: string,
      extra: { path?: string; suggestion?: string; metric?: number } = {},
    ): void => {
      issues.push({ code, category: issueCategory, severity, message, ...extra });
    };

    let triangles = 0;
    let meshCount = 0;
    let drawCallCount = 0;
    let degenerateTriangles = 0;
    let missingMaterials = 0;
    let invalidNormalMeshes = 0;
    let missingUvMeshes = 0;
    let skinnedMeshes = 0;
    let lodGroups = 0;
    let lightCount = 0;
    let attachmentBones = 0;
    let attachmentAnimations = 0;
    let attachmentSkinned = 0;
    let attachmentTextured = false;
    const nativeMaterials = new Set<Material>();
    const textureIds = new Map<string, Texture>();
    const bones = new Set<string>();

    const root = scene.nativeScene;
    root.traverse((object: Object3D) => {
      const lightLike = object as unknown as { isLight?: boolean; isLOD?: boolean; levels?: Array<{ distance: number; object?: Object3D }> };
      if (lightLike.isLight === true) lightCount += 1;
      if (lightLike.isLOD === true) {
        lodGroups += 1;
        const levels = lightLike.levels ?? [];
        if (levels.length < 2) {
          add('lod-insufficient-levels', 'lod', 'warning', `LOD "${object.name || 'unnamed'}" has fewer than two levels.`, {
            path: object.name,
            suggestion: 'Add at least two explicit distance levels with compatible materials.',
          });
        }
        for (let index = 1; index < levels.length; index += 1) {
          if ((levels[index]?.distance ?? 0) <= (levels[index - 1]?.distance ?? 0)) {
            add('lod-distances-unordered', 'lod', 'warning', `LOD "${object.name || 'unnamed'}" has non-increasing level distances.`, {
              path: object.name,
              suggestion: 'Sort LOD level distances from nearest to farthest.',
            });
            break;
          }
        }
      }
      const meshLike = object as Mesh;
      if (meshLike.isMesh !== true) return;
      meshCount += 1;
      drawCallCount += 1;
      const mesh = meshLike;
      const geometry = mesh.geometry;
      if (geometry === undefined || geometry === null) {
        add('missing-geometry', 'geometry', 'error', `Mesh "${mesh.name || 'unnamed'}" has no geometry.`, {
          path: mesh.name,
          suggestion: 'Assign a valid BufferGeometry and rebuild the mesh.',
        });
        return;
      }
      const facts = geometryFacts(geometry);
      triangles += facts.triangles;
      degenerateTriangles += facts.degenerate;
      if (facts.invalidPositions) {
        add('invalid-positions', 'geometry', 'error', `Mesh "${mesh.name || 'unnamed'}" has non-finite vertex positions.`, {
          path: mesh.name,
          suggestion: 'Remove NaN or infinite coordinates from the geometry.',
        });
      }
      if (facts.missingNormals) {
        invalidNormalMeshes += 1;
        add('missing-normals', 'normals', 'warning', `Mesh "${mesh.name || 'unnamed'}" has no normal attribute.`, {
          path: mesh.name,
          suggestion: 'Call computeVertexNormals() or export normals from the modeling tool.',
        });
      } else if (facts.invalidNormals > 0) {
        invalidNormalMeshes += 1;
        add('invalid-normals', 'normals', 'warning', `Mesh "${mesh.name || 'unnamed'}" has ${facts.invalidNormals} zero-length or non-finite normals.`, {
          path: mesh.name,
          metric: facts.invalidNormals,
          suggestion: 'Recompute normals and remove degenerate faces.',
        });
      }
      if (facts.hasTangents && facts.invalidTangents > 0) {
        add('invalid-tangents', 'normals', 'warning', `Mesh "${mesh.name || 'unnamed'}" has ${facts.invalidTangents} zero-length or non-finite tangents.`, {
          path: mesh.name,
          metric: facts.invalidTangents,
          suggestion: 'Call computeTangents() after UVs and normals are final, or export tangents from the modeling tool.',
        });
      }
      if (facts.missingUv) missingUvMeshes += 1;
      if (facts.degenerate > 0) {
        add('degenerate-triangles', 'geometry', facts.degenerate > Math.max(4, facts.triangles * 0.02) ? 'error' : 'warning', `Mesh "${mesh.name || 'unnamed'}" has ${facts.degenerate} near-zero-area triangles.`, {
          path: mesh.name,
          metric: facts.degenerate,
          suggestion: 'Weld close vertices and remove zero-area faces before export.',
        });
      }
      const materialValue = mesh.material as Material | Material[] | undefined;
      const materials = Array.isArray(materialValue) ? materialValue : materialValue !== undefined && materialValue !== null ? [materialValue] : [];
      const usable = materials.filter((entry) => entry !== null && entry !== undefined && (entry as { isMaterial?: boolean }).isMaterial === true);
      if (usable.length === 0) {
        missingMaterials += 1;
        add('missing-material', 'materials', 'error', `Mesh "${mesh.name || 'unnamed'}" has no usable material.`, {
          path: mesh.name,
          suggestion: 'Assign a Nexus material with nx.materials.create() or a preset material.',
        });
      }
      for (const material of usable) {
        nativeMaterials.add(material);
        for (const texture of textureProperties(material)) {
          textureIds.set(texture.uuid, texture);
        }
      }
      const usesNormalMap = usable.some((entry) => {
        const map = (entry as unknown as { normalMap?: unknown }).normalMap;
        return map !== null && map !== undefined;
      });
      if (usesNormalMap && !facts.hasTangents) {
        add('missing-tangents', 'normals', 'info', `Mesh "${mesh.name || 'unnamed'}" uses a normal map without a tangent attribute.`, {
          path: mesh.name,
          suggestion: 'Run nx.assets.optimize() with tangents enabled for imported meshes that rely on normal maps.',
        });
      }
      drawCallCount += usable.length > 1 ? usable.length - 1 : 0;
      const skinned = mesh as SkinnedMesh;
      if (skinned.isSkinnedMesh === true) {
        skinnedMeshes += 1;
        const skin = geometry.getAttribute('skinIndex');
        const weight = geometry.getAttribute('skinWeight');
        if (skin === undefined || weight === undefined) {
          add('missing-skin-attributes', 'skin', 'error', `Skinned mesh "${mesh.name || 'unnamed'}" has no skinIndex or skinWeight attributes.`, {
            path: mesh.name,
            suggestion: 'Bind the mesh with real bone indices and weights.',
          });
        }
        if (skin !== undefined && weight !== undefined) {
          const weightCount = Math.min(skin.count, weight.count);
          let unweighted = 0;
          let unnormalized = 0;
          for (let vertex = 0; vertex < weightCount; vertex += 1) {
            let sum = 0;
            for (let channel = 0; channel < weight.itemSize; channel += 1) {
              const value = (weight.array as ArrayLike<number>)[vertex * weight.itemSize + channel] ?? 0;
              if (Number.isFinite(value) && value > 0) sum += value;
            }
            if (sum < 0.0001) unweighted += 1;
            else if (Math.abs(sum - 1) > 0.05) unnormalized += 1;
          }
          if (unweighted > 0) {
            add('unweighted-vertices', 'skin', 'error', `Skinned mesh "${mesh.name || 'unnamed'}" has ${unweighted} vertices without any bone weight.`, {
              path: mesh.name,
              metric: unweighted,
              suggestion: 'Assign every vertex to at least one bone and export normalized skin weights.',
            });
          }
          if (unnormalized > 0) {
            add('unnormalized-weights', 'skin', 'warning', `Skinned mesh "${mesh.name || 'unnamed'}" has ${unnormalized} vertices whose weights do not sum to 1.`, {
              path: mesh.name,
              metric: unnormalized,
              suggestion: 'Normalize skin weights before export or run nx.assets.optimize().',
            });
          }
        }
        const skeleton = skinned.skeleton;
        if (skeleton === undefined || skeleton.bones.length === 0) {
          add('invalid-skeleton', 'skin', 'error', `Skinned mesh "${mesh.name || 'unnamed'}" has no skeleton bones.`, {
            path: mesh.name,
            suggestion: 'Create a Skeleton with a valid root bone and bind the mesh to it.',
          });
        } else {
          let nonBones = 0;
          for (const bone of skeleton.bones) {
            if ((bone as { isBone?: boolean }).isBone !== true) nonBones += 1;
            bones.add(bone.uuid);
          }
          if (nonBones > 0) {
            add('invalid-skeleton-bones', 'skin', 'error', `Skinned mesh "${mesh.name || 'unnamed'}" has ${nonBones} skeleton entries that are not Bone objects.`, {
              path: mesh.name,
              metric: nonBones,
              suggestion: 'Build skeletons from THREE.Bone instances so skinning matrices stay valid.',
            });
          }
        }
      }
    });

    // Runtime attachments: generated characters and creatures carry skeleton and clip metadata.
    let runtimeCharacters = 0;
    let runtimeCreatures = 0;
    for (const attachment of scene.listAttachments()) {
      const candidate = attachment as unknown as {
        disposed?: boolean;
        kind?: string;
        stats?: { bones?: number; clips?: number; skinnedMeshes?: number; textured?: boolean; triangles?: number };
      };
      if (candidate.disposed === true) {
        add('disposed-attachment', 'resources', 'error', `Scene attachment "${attachment.name}" is disposed but still attached.`, {
          path: attachment.name,
          suggestion: 'Dispose attachments through their public handle before removing resources.',
        });
      }
      if (candidate.stats !== undefined && typeof candidate.stats.clips === 'number') {
        attachmentAnimations += candidate.stats.clips;
        attachmentBones += candidate.stats.bones ?? 0;
        attachmentSkinned += candidate.stats.skinnedMeshes ?? 0;
        if (candidate.stats.textured === true) attachmentTextured = true;
        if (candidate.kind === 'character') runtimeCharacters += 1;
        if (candidate.kind === 'creature') runtimeCreatures += 1;
      }
    }
    const boneCount = Math.max(bones.size, attachmentBones);

    // Material definition checks through the engine material library.
    let missingTextures = 0;
    let maxTextureSize = 0;
    for (const texture of textureIds.values()) {
      const image = texture.image as { width?: number; height?: number } | undefined;
      const edge = Math.max(image?.width ?? 0, image?.height ?? 0);
      if (Number.isFinite(edge)) maxTextureSize = Math.max(maxTextureSize, edge);
      if ((texture as unknown as { disposed?: boolean }).disposed === true) {
        add('disposed-texture', 'textures', 'error', `Material texture "${texture.name || 'unnamed'}" is disposed.`, {
          path: texture.name,
          suggestion: 'Create or load a new texture and reassign it to the material.',
        });
      }
    }
    // Only materials actually used by this scene count toward its texture report.
    const libraryHandles = this.materials.list();
    for (const handle of libraryHandles) {
      if (!isMaterialHandle(handle) || !nativeMaterials.has(handle.nativeMaterial)) continue;
      const maps = [
        handle.options?.map,
        handle.options?.normalMap,
        handle.options?.roughnessMap,
        handle.options?.metalnessMap,
        handle.options?.aoMap,
        handle.options?.emissiveMap,
      ];
      for (const map of maps) {
        if (map === null || map === undefined) continue;
        if (map.disposed) {
          missingTextures += 1;
          add('missing-texture', 'textures', 'error', `Material "${handle.name}" references disposed texture "${map.name}".`, {
            path: handle.name,
            suggestion: 'Replace the disposed texture or dispose the material and create a new one.',
          });
        } else {
          maxTextureSize = Math.max(maxTextureSize, Math.max(map.width, map.height));
        }
      }
    }

    const materialCount = nativeMaterials.size;
    const textureCount = textureIds.size;

    // Unnecessary material duplication.
    const signatures = new Map<string, string>();
    for (const material of nativeMaterials) {
      const signature = materialSignature(material);
      const existing = signatures.get(signature);
      if (existing !== undefined) {
        add('duplicate-material', 'materials', 'warning', `Material "${material.name || 'unnamed'}" duplicates "${existing}" on the same asset.`, {
          path: material.name,
          suggestion: 'Reuse one material handle or palette entry instead of creating identical copies.',
        });
      } else {
        signatures.set(signature, material.name || 'unnamed');
      }
    }
    if (requireTextures && materialCount > 0 && textureCount === 0 && !attachmentTextured) {
      add('untextured-asset', 'textures', 'warning', 'No texture maps are used on this asset.', {
        suggestion: 'Use nx.materials.createLayered() or nx.textures.createSurface() so surfaces show physical detail.',
      });
    }
    if (materialCount === 0 && meshCount === 0) {
      add('no-renderable-geometry', 'geometry', 'error', 'The scene contains no meshes to validate.', {
        suggestion: 'Add a modeled asset or character before running quality validation.',
      });
    }

    // Budgets.
    if (triangles > maxTriangles) {
      add(
        'triangle-budget-exceeded',
        'performance',
        triangles > maxTriangles * 2 ? 'error' : 'warning',
        `Asset uses ${triangles} triangles; the ${category} budget is ${maxTriangles}.`,
        { metric: triangles, suggestion: 'Use a lower quality profile, merge parts, or add explicit LOD levels.' },
      );
    } else if (triangles > 0 && triangles < budget.minDetailTriangles) {
      add('low-geometry-detail', 'geometry', 'warning', `Asset uses only ${triangles} triangles for category "${category}", which risks a placeholder look.`, {
        metric: triangles,
        suggestion: 'Use a higher quality profile or add modeled construction detail such as bevels, joints, and hardware.',
      });
    }
    if (drawCallCount > maxDrawCalls) {
      add(
        'draw-call-budget-exceeded',
        'performance',
        drawCallCount > maxDrawCalls * 2 ? 'error' : 'warning',
        `Asset uses ${drawCallCount} estimated draw calls; the ${category} budget is ${maxDrawCalls}.`,
        { metric: drawCallCount, suggestion: 'Merge parts by material, instance repeated props, or add LOD groups.' },
      );
    }
    if (materialCount > maxMaterials) {
      add('material-budget-exceeded', 'materials', 'warning', `Asset uses ${materialCount} materials; the ${category} budget is ${maxMaterials}.`, {
        metric: materialCount,
        suggestion: 'Reuse palette materials and merge regions that share a material.',
      });
    }
    if (maxTextureSize > allowedTextureSize) {
      add('texture-size-exceeded', 'textures', 'warning', `A texture edge of ${maxTextureSize}px exceeds the allowed ${allowedTextureSize}px.`, {
        metric: maxTextureSize,
        suggestion: 'Reduce texture resolution for background assets or set a higher maxTextureSize explicitly.',
      });
    }

    // Object bounds and scale.
    const box = new Box3().setFromObject(root);
    const bounds = boxToBounds(box);
    const maxDim = Math.max(bounds.size[0], bounds.size[1], bounds.size[2]);
    if (meshCount > 0 && (maxDim < 0.005 || maxDim > 500)) {
      add('implausible-bounds', 'bounds', 'error', `Scene bounds are ${maxDim.toFixed(3)}m across, which is implausible for a real asset.`, {
        metric: maxDim,
        suggestion: 'Check unit scale, transforms, and stray geometry coordinates.',
      });
    } else if (bounds.size[1] > 0 && (bounds.min[1] < -0.5 || bounds.min[1] > 2)) {
      add('bounds-origin-check', 'bounds', 'warning', `Scene bounds start at Y=${bounds.min[1].toFixed(2)}. Check that the asset sits on its intended origin.`, {
        metric: bounds.min[1],
        suggestion: 'Place floor-standing assets with min Y near 0, or document a deliberate pivot.',
      });
    }
    if (category === 'furniture' && meshCount > 0) {
      const { size } = bounds;
      if (size[1] < 0.15 || size[1] > 4 || size[0] > 6 || size[2] > 5) {
        add('furniture-scale', 'scale', 'warning', `Furniture bounds ${size[0].toFixed(2)} x ${size[1].toFixed(2)} x ${size[2].toFixed(2)}m are outside common furniture proportions.`, {
          suggestion: 'Use meters: tables about 0.7-0.8m tall, chairs 0.8-1.1m, cabinets 0.8-2.4m.',
        });
      }
      if (materialCount < 2) {
        add('furniture-material-variety', 'materials', 'info', 'Furniture uses fewer than two materials; mixed wood, metal, and fabric usually reads better.', {
          suggestion: 'Add a secondary material for hardware, frame, or upholstery.',
        });
      }
    }
    if (category === 'mechanical' && meshCount > 0) {
      if (materialCount < 3) {
        add('mechanical-material-variety', 'materials', 'warning', 'Mechanical assets usually need distinct housing, bare-metal, and accent surfaces.', {
          suggestion: 'Add at least three material roles and real fasteners or moving parts.',
        });
      }
      if (meshCount < 4) {
        add('mechanical-detail-low', 'geometry', 'info', 'Mechanical asset has few distinct mesh regions; check that housing, panels, and mechanisms are really modeled.', {
          suggestion: 'Use nx.modeling.build("machine") or add panels, vents, pipes, and fasteners.',
        });
      }
    }
    if (category === 'environment' && meshCount > 0 && maxDim < 1.2) {
      add('environment-scale', 'scale', 'warning', 'Environment is smaller than a believable room.', {
        suggestion: 'Use nx.environments.build() with dimensions in meters.',
      });
    }

    // Character and creature checks.
    const effectiveSkinned = Math.max(skinnedMeshes, attachmentSkinned);
    if (category === 'character' || category === 'creature') {
      if (effectiveSkinned === 0) {
        add('missing-skinned-mesh', 'skin', 'error', `${category === 'creature' ? 'Creature' : 'Character'} has no skinned mesh.`, {
          suggestion: 'Use nx.characters.createCharacter() or createCreature() for real skinned meshes, or import a rigged glTF.',
        });
      }
      const minBones = category === 'creature' ? 12 : 10;
      if (boneCount < minBones && effectiveSkinned > 0) {
        add('skeleton-too-simple', 'skin', 'warning', `Skeleton has ${boneCount} bones; a detailed ${category} needs at least ${minBones}.`, {
          metric: boneCount,
          suggestion: 'Add finger, spine, limb, and secondary-motion bones.',
        });
      }
      if (attachmentAnimations === 0) {
        const isRuntime = runtimeCharacters + runtimeCreatures > 0;
        add('missing-animation-data', 'animation', isRuntime ? 'error' : 'warning', `No skeletal animation clips were detected for this ${category}.`, {
          suggestion: 'Use a Nexus character preset with clips, or import animations with the rigged glTF.',
        });
      } else if (attachmentAnimations < 4 && runtimeCharacters + runtimeCreatures > 0) {
        add('animation-set-small', 'animation', 'info', `Only ${attachmentAnimations} animation clips were detected.`, {
          suggestion: 'Provide idle, locomotion, turning, and interaction clips.',
        });
      }
      if (triangles < budget.minDetailTriangles && triangles > 0) {
        add('low-character-detail', 'geometry', 'warning', `Character geometry has only ${triangles} triangles. Placeholder-level meshes rarely deform or read well.`, {
          metric: triangles,
          suggestion: 'Raise quality or use a more detailed generated preset or imported asset.',
        });
      }
    }
    if (category === 'creature' && runtimeCreatures === 0 && effectiveSkinned > 0) {
      add('creature-identity-review', 'visual-review', 'review', 'Imported skinned meshes were found, but creature anatomy cannot be validated numerically.', {
        suggestion: 'Inspect silhouette, joints, secondary motion, and facial structure in screenshots.',
      });
    }

    // Visual review is always part of the result.
    add(
      'visual-inspection-required',
      'visual-review',
      'review',
      'Automated checks measure technical quality only. Render and inspect screenshots before accepting the asset.',
      { suggestion: 'Use the visualReview.views and visualReview.checklist with a browser capture.' },
    );

   issues.sort((left, right) => SEVERITY_ORDER[left.severity] - SEVERITY_ORDER[right.severity]);
    const errors = issues.filter((issue) => issue.severity === 'error').length;
    const warnings = issues.filter((issue) => issue.severity === 'warning').length;
    const score = Math.max(0, Math.min(100, 100 - errors * 18 - warnings * 4));
    const metrics: QualityMetrics = {
      triangles,
      meshCount,
      drawCalls: drawCallCount,
      materialCount,
      textureCount,
      missingTextures,
      missingMaterials,
      degenerateTriangles,
      invalidNormalMeshes,
      missingUvMeshes,
      skinnedMeshes: effectiveSkinned,
      boneCount,
      animationCount: attachmentAnimations,
      lodGroups,
      maxTextureSize,
      bounds,
      lightCount,
    };
    return {
      assetName: scene.name,
      category,
      passed: errors === 0,
      score,
      metrics,
      issues,
      visualReview: visualGuidance(category),
    };
  }
}

