import { Color, MathUtils, Vector3 } from 'three';
import type {
  DirectionalLight,
  HemisphereLight,
  PointLight,
  SpotLight,
} from 'three';
import type { AssetFormat, AssetInstantiateOptions, NexusAssetInstance } from '../assets/types.js';
import { toColor } from '../core/color.js';
import { NexusError, isNexusError } from '../core/errors.js';
import {
  assertRecord,
  invalid,
  readBoolean,
  readColor,
  readEnum,
  readNumber,
  readOptionalString,
  readString,
  readVec3,
} from '../core/readers.js';
import { resolveToneMappingOptions } from '../core/toneMapping.js';
import type { ColorInput, ToneMappingState, Vec3 } from '../core/types.js';
import { ENVIRONMENT_PRESET_NAMES } from '../environment/validation.js';
import type { EnvironmentOptions, EnvironmentPreset } from '../environment/types.js';
import type { ResolvedEnvironmentOptions } from '../environment/validation.js';
import { isMaterialHandle } from '../materials/MaterialHandle.js';
import type { MaterialHandle } from '../materials/MaterialHandle.js';
import type { MaterialLibrary } from '../materials/MaterialLibrary.js';
import {
  MATERIAL_PRESETS,
  MATERIAL_TYPES,
  materialOptionsFromResolved,
  validateMaterialOptions,
} from '../materials/validation.js';
import type { ResolvedMaterialOptions } from '../materials/validation.js';
import type {
  MaterialOptions,
  MaterialPreset,
  MaterialType,
  NexusMaterial,
} from '../materials/types.js';
import type { ResolvedPipelineOptions } from '../pipeline/types.js';
import { resolvePipelineOptions } from '../pipeline/validation.js';
import { validateParticleOptions } from '../particles/validation.js';
import type { ParticleBlending, ParticleOptions } from '../particles/types.js';
import {
  MAX_PROCEDURAL_TEXTURE_SIZE,
  validateProceduralTextureOptions,
  validateTextureLoadOptions,
} from '../textures/validation.js';
import type { NexusTexture, ProceduralTextureOptions, TextureWrap } from '../textures/types.js';
import type { TextureHandle } from '../textures/TextureHandle.js';
import type { CameraHandle } from './CameraHandle.js';
import type { LodGroupDescription } from './LodManager.js';
import type { Scene } from './Scene.js';
import type { SceneAttachment } from './Scene.js';
import type { SceneObject } from './SceneObject.js';
import type { SceneRuntimeContext } from './context.js';
import type {
  SceneAssetDocument,
  SceneCameraDocument,
  SceneDependency,
  SceneDocument,
  SceneEnvironmentDocument,
  SceneInspection,
  SceneInspectedCamera,
  SceneInspectedObject,
  SceneInstanceDocument,
  SceneLightDocument,
  SceneLodDocument,
  SceneMaterialDocument,
  SceneObjectDocument,
  SceneParticleDocument,
  SceneRenderingDocument,
  SceneResourcesDocument,
  SceneTextureDocument,
  SceneValidationIssue,
  SceneValidationIssueCode,
  SceneValidationReport,
  SceneValidateOptions,
} from './document.js';
import type { GeometryOptions, LightOptions, LightType, NexusObject } from './types.js';
import {
  validateCameraOptions,
  validateGeometryOptions,
  validateLightOptions,
} from './validation.js';
import type { ResolvedSceneOptions } from './validation.js';

const MATERIAL_TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'displacementMap',
  'aoMap',
  'alphaMap',
  'transmissionMap',
  'thicknessMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularIntensityMap',
  'specularColorMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'anisotropyMap',
  'bumpMap',
  'heightMap',
] as const;

const PHYSICAL_TEXTURE_SLOTS = [
  'transmissionMap',
  'thicknessMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularIntensityMap',
  'specularColorMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'anisotropyMap',
] as const;

const MATERIAL_COLOR_FIELDS = [
  'color',
  'emissive',
  'attenuationColor',
  'sheenColor',
  'specularColor',
] as const;

const LIGHT_DOCUMENT_BASE_FIELDS = ['id', 'name', 'type', 'intensity'] as const;

const LIGHT_DOCUMENT_TYPE_FIELDS: Readonly<Record<LightType, readonly string[]>> = {
  ambient: ['color'],
  hemisphere: ['skyColor', 'groundColor'],
  directional: [
    'color',
    'position',
    'target',
    'castShadow',
    'shadowMapSize',
    'shadowCameraSize',
    'shadowNear',
    'shadowFar',
    'shadowBias',
    'shadowNormalBias',
    'shadowRadius',
  ],
  point: [
    'color',
    'position',
    'distance',
    'decay',
    'castShadow',
    'shadowMapSize',
    'shadowBias',
    'shadowNormalBias',
    'shadowRadius',
  ],
  spot: [
    'color',
    'position',
    'target',
    'angle',
    'penumbra',
    'distance',
    'decay',
    'castShadow',
    'shadowMapSize',
    'shadowNear',
    'shadowFar',
    'shadowBias',
    'shadowNormalBias',
    'shadowRadius',
  ],
};

const REQUIRED_DOCUMENT_KEYS = [
  'schemaVersion',
  'name',
  'background',
  'environment',
  'rendering',
  'resources',
  'cameras',
  'activeCameraId',
  'lights',
  'objects',
  'particles',
  'lods',
  'instances',
] as const;

/** @internal Resolved deserialize options. */
export interface ResolvedDeserializeOptions {
  readonly materials?: Readonly<Record<string, NexusMaterial>>;
  readonly rendering: boolean;
  readonly activate: boolean;
  readonly name?: string;
}

interface PlanTexture {
  id: string;
  name: string;
  source: 'procedural' | 'loaded';
  width: number;
  height: number;
  procedural: ProceduralTextureOptions | null;
  url: string | null;
  repeat: readonly [number, number];
  offset: readonly [number, number];
  wrap: TextureWrap;
  rotation: number;
  anisotropy: number;
  generateMipmaps: boolean;
}

interface PlanMaterial {
  id: string;
  name: string;
  kind: 'builtin' | 'custom';
  type: string;
  preset: MaterialPreset | null;
  options: MaterialOptions | null;
  textures: Record<string, string>;
}

interface PlanCamera {
  id: string;
  name: string;
  fov: number;
  near: number;
  far: number;
  position: Vec3;
  lookAt: Vec3;
}

interface PlanLight {
  id: string;
  name: string;
  options: LightOptions;
}

interface PlanObject {
  id: string;
  name: string;
  geometry: GeometryOptions;
  materialId: string;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  castShadow: boolean;
  receiveShadow: boolean;
  visible: boolean;
}

interface PlanParticle {
  id: string;
  name: string;
  options: ParticleOptions;
  enabled: boolean;
}

interface PlanLod {
  id: string;
  name: string;
  levels: readonly { readonly distance: number; readonly objectId: string }[];
  distanceScale: number;
  hysteresis: number;
  enabled: boolean;
}

interface PlanInstance {
  id: string;
  name: string;
  assetId: string;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  visible: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
  animation: string | null;
}

interface DocumentPlan {
  name: string;
  background: ColorInput | null;
  environment: SceneEnvironmentDocument | null;
  rendering: SceneRenderingDocument;
  textures: PlanTexture[];
  materials: PlanMaterial[];
  assets: SceneAssetDocument[];
  cameras: PlanCamera[];
  activeCameraId: string | null;
  lights: PlanLight[];
  objects: PlanObject[];
  particles: PlanParticle[];
  lods: PlanLod[];
  instances: PlanInstance[];
}

/** @internal Runtime hooks for scene deserialization. */
export interface SceneDeserializationRuntime {
  readonly getAspect: () => number;
  readonly materials: MaterialLibrary | null;
  readonly context: SceneRuntimeContext | null;
  readonly createScene: (options: ResolvedSceneOptions) => Scene;
}

function makeReport(issues: SceneValidationIssue[]): SceneValidationReport {
  const errors = issues.filter((issue) => issue.severity === 'error');
  const warnings = issues.filter((issue) => issue.severity === 'warning');
  return { valid: errors.length === 0, errors, warnings, issues };
}

function errorIssue(
  code: SceneValidationIssueCode,
  path: string,
  message: string,
  hint?: string,
): SceneValidationIssue {
  return {
    severity: 'error',
    code,
    path,
    message,
    ...(hint !== undefined ? { hint } : {}),
  };
}

function warningIssue(
  code: SceneValidationIssueCode,
  path: string,
  message: string,
  hint?: string,
): SceneValidationIssue {
  return {
    severity: 'warning',
    code,
    path,
    message,
    ...(hint !== undefined ? { hint } : {}),
  };
}

function errorFromException(
  error: unknown,
  code: SceneValidationIssueCode,
  fallbackPath: string,
  rebase?: { readonly from: string; readonly to: string },
): SceneValidationIssue {
  if (isNexusError(error)) {
    let path = error.path ?? fallbackPath;
    if (rebase !== undefined) {
      if (path === rebase.from) path = rebase.to;
      else if (path.startsWith(`${rebase.from}.`)) path = `${rebase.to}${path.slice(rebase.from.length)}`;
    }
    return errorIssue(code, path, error.message, error.hint);
  }
  const message = error instanceof Error ? error.message : String(error);
  return errorIssue(code, fallbackPath, message);
}

function requireKeys(
  record: Record<string, unknown>,
  path: string,
  keys: readonly string[],
  issues: SceneValidationIssue[],
): boolean {
  let ok = true;
  for (const key of keys) {
    if (record[key] === undefined) {
      issues.push(
        errorIssue(
          'invalid-field',
          `${path}.${key}`,
          `${path}.${key} is required.`,
          'Include every documented field in the scene document.',
        ),
      );
      ok = false;
    }
  }
  return ok;
}

function readArray(value: unknown, path: string, issues: SceneValidationIssue[]): unknown[] | null {
  if (!Array.isArray(value)) {
    issues.push(
      errorIssue('invalid-field', path, `${path} must be an array.`, 'Pass an array in the scene document.'),
    );
    return null;
  }
  return value;
}

function colorToHex(value: ColorInput): string {
  return `#${toColor(value).getHexString()}`;
}

function round(value: number, digits = 6): number {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function vec3ToArray(value: { x: number; y: number; z: number }): Vec3 {
  return [value.x, value.y, value.z];
}

function positionToArray(value: { x: number; y: number; z: number }): Vec3 {
  return [round(value.x, 6), round(value.y, 6), round(value.z, 6)];
}

function rotationToDegrees(value: { x: number; y: number; z: number }): Vec3 {
  return [
    round(MathUtils.radToDeg(value.x), 6),
    round(MathUtils.radToDeg(value.y), 6),
    round(MathUtils.radToDeg(value.z), 6),
  ];
}

function parseNameAndId(
  record: Record<string, unknown>,
  path: string,
  issues: SceneValidationIssue[],
  seen: Map<string, string>,
): { id: string; name: string } | null {
  if (!requireKeys(record, path, ['id', 'name'], issues)) return null;
  let id: string;
  let name: string;
  try {
    id = readString(record.id, `${path}.id`);
    name = readString(record.name, `${path}.name`);
  } catch (error) {
    issues.push(errorFromException(error, 'invalid-field', `${path}.id`));
    return null;
  }
  const failed = issues.length;
  const existing = seen.get(id);
  if (existing !== undefined) {
    issues.push(
      errorIssue(
        'duplicate-id',
        `${path}.id`,
        `Duplicate id "${id}" (first used at ${existing}).`,
        'Use unique ids across all document entries.',
      ),
    );
  } else {
    seen.set(id, `${path}.id`);
  }
  if (issues.length > failed) return null;
  return { id, name };
}

/** @internal Machine-readable summary of the scene document schema for the MCP resources. */
export function sceneSchemaReference(): {
  readonly requiredKeys: readonly string[];
  readonly materialTextureSlots: readonly string[];
  readonly lightTypeFields: Readonly<Record<LightType, readonly string[]>>;
  readonly issueCodes: readonly SceneValidationIssueCode[];
} {
  const lightTypeFields = {
    ambient: [...LIGHT_DOCUMENT_BASE_FIELDS, ...LIGHT_DOCUMENT_TYPE_FIELDS.ambient],
    hemisphere: [...LIGHT_DOCUMENT_BASE_FIELDS, ...LIGHT_DOCUMENT_TYPE_FIELDS.hemisphere],
    directional: [...LIGHT_DOCUMENT_BASE_FIELDS, ...LIGHT_DOCUMENT_TYPE_FIELDS.directional],
    point: [...LIGHT_DOCUMENT_BASE_FIELDS, ...LIGHT_DOCUMENT_TYPE_FIELDS.point],
    spot: [...LIGHT_DOCUMENT_BASE_FIELDS, ...LIGHT_DOCUMENT_TYPE_FIELDS.spot],
  } as const satisfies Record<LightType, readonly string[]>;
  return {
    requiredKeys: [...REQUIRED_DOCUMENT_KEYS],
    materialTextureSlots: [...MATERIAL_TEXTURE_SLOTS],
    lightTypeFields,
    issueCodes: [
      'invalid-document',
      'invalid-field',
      'duplicate-id',
      'missing-reference',
      'custom-material-external',
      'missing-external-material',
      'disposed-resource',
      'world-not-serialized',
      'invalid-change',
    ],
  };
}

/** Validates a scene document and returns all errors and warnings without throwing for document content. */
export function validateSceneDocument(
  document: unknown,
  options: SceneValidateOptions = {},
): SceneValidationReport {
  return analyzeSceneDocument(document, options).report;
}

/** @internal Parses a document and returns the validation report plus resolved values when valid. */
export function analyzeSceneDocument(
  input: unknown,
  options: SceneValidateOptions = {},
): { report: SceneValidationReport; plan: DocumentPlan | null } {
  const issues: SceneValidationIssue[] = [];
  let optionsMaterials: Readonly<Record<string, NexusMaterial>> | undefined;
  if (options !== undefined) {
    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
      throw invalid('options', 'options must be an object.', 'Pass an options object.');
    }
    const record = options as Record<string, unknown>;
    if (record.materials !== undefined) {
      if (
        record.materials === null ||
        typeof record.materials !== 'object' ||
        Array.isArray(record.materials)
      ) {
        throw invalid('options.materials', 'options.materials must be an object.', 'Map document material ids to material handles.');
      }
      optionsMaterials = record.materials as Readonly<Record<string, NexusMaterial>>;
    }
  }

  let document: unknown = input;
  if (typeof document === 'string') {
    try {
      document = JSON.parse(document) as unknown;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      issues.push(
        errorIssue(
          'invalid-document',
          'document',
          `Scene document is not valid JSON: ${message}`,
          'Pass a SceneDocument object or valid JSON text.',
        ),
      );
      return { report: makeReport(issues), plan: null };
    }
  }
  if (document === null || typeof document !== 'object' || Array.isArray(document)) {
    issues.push(
      errorIssue(
        'invalid-document',
        'document',
        'Scene document must be an object.',
        'Pass an object with schemaVersion and the documented scene sections.',
      ),
    );
    return { report: makeReport(issues), plan: null };
  }
  const root = document as Record<string, unknown>;
  if (root.schemaVersion !== 1) {
    issues.push(
      errorIssue(
        'invalid-document',
        'schemaVersion',
        `Unsupported scene document schemaVersion: ${String(root.schemaVersion)}. Supported version: 1.`,
        'Set schemaVersion to 1 or regenerate the document with scene.serialize().',
      ),
    );
    return { report: makeReport(issues), plan: null };
  }
  if (!requireKeys(root, 'document', REQUIRED_DOCUMENT_KEYS, issues)) {
    return { report: makeReport(issues), plan: null };
  }

  let name = '';
  try {
    name = readString(root.name, 'name');
  } catch (error) {
    issues.push(errorFromException(error, 'invalid-field', 'name'));
  }

  let background: ColorInput | null = null;
  if (root.background !== null) {
    try {
      background = readColor(root.background, 'background');
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', 'background'));
    }
  }

  let rendering: SceneRenderingDocument = {
    toneMapping: { mode: 'aces', exposure: 1 },
    pipeline: resolvePipelineOptions(),
  };
  try {
    const renderingRecord = assertRecord(root.rendering, 'rendering');
    let toneMapping: ToneMappingState = { mode: 'aces', exposure: 1 };
    try {
      toneMapping = resolveToneMappingOptions(renderingRecord.toneMapping, 'rendering.toneMapping', {
        mode: 'aces',
        exposure: 1,
      });
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', 'rendering.toneMapping'));
    }
    let pipeline: ResolvedPipelineOptions = resolvePipelineOptions();
    try {
      pipeline = resolvePipelineOptions(renderingRecord.pipeline, 'rendering.pipeline');
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', 'rendering.pipeline'));
    }
    rendering = { toneMapping, pipeline };
  } catch (error) {
    issues.push(errorFromException(error, 'invalid-field', 'rendering'));
  }

  const seen = new Map<string, string>();
  const textures: PlanTexture[] = [];
  const materials: PlanMaterial[] = [];
  const assets: SceneAssetDocument[] = [];
  const textureIds = new Set<string>();

  // Resources section.
  let resourcesRecord: Record<string, unknown> | null = null;
  try {
    resourcesRecord = assertRecord(root.resources, 'resources');
  } catch (error) {
    issues.push(errorFromException(error, 'invalid-field', 'resources'));
  }
  if (resourcesRecord !== null) {
    for (const key of ['textures', 'materials', 'assets'] as const) {
      if (resourcesRecord[key] === undefined) {
        issues.push(
          errorIssue('invalid-field', `resources.${key}`, `resources.${key} is required.`, 'Include the resource array.'),
        );
      }
    }

    const rawTextures = readArray(resourcesRecord.textures ?? [], 'resources.textures', issues) ?? [];
    rawTextures.forEach((entry, index) => {
      const path = `resources.textures[${index}]`;
      let record: Record<string, unknown>;
      try {
        record = assertRecord(entry, path);
      } catch (error) {
        issues.push(errorFromException(error, 'invalid-field', path));
        return;
      }
      const identity = parseNameAndId(record, path, issues, seen);
      if (identity === null) return;
      if (
        !requireKeys(
          record,
          path,
          ['source', 'width', 'height', 'procedural', 'url', 'repeat', 'offset', 'wrap'],
          issues,
        )
      ) {
        return;
      }
      try {
        const source = readEnum<'procedural' | 'loaded'>(
          record.source,
          `${path}.source`,
          ['procedural', 'loaded'],
          'procedural',
        );
        const maxDimension = source === 'procedural' ? MAX_PROCEDURAL_TEXTURE_SIZE : 65536;
        const width = readNumber(record.width, `${path}.width`, {
          min: 1,
          max: maxDimension,
          integer: true,
        });
        const height = readNumber(record.height, `${path}.height`, {
          min: 1,
          max: maxDimension,
          integer: true,
        });
        const loadOptions = validateTextureLoadOptions(
          {
            name: identity.name,
            repeat: record.repeat,
            offset: record.offset,
            wrap: record.wrap,
            ...(record.rotation !== undefined ? { rotation: record.rotation } : {}),
            ...(record.anisotropy !== undefined ? { anisotropy: record.anisotropy } : {}),
            ...(record.generateMipmaps !== undefined ? { generateMipmaps: record.generateMipmaps } : {}),
          },
          path,
        );
        let procedural: ProceduralTextureOptions | null = null;
        let url: string | null = null;
        if (source === 'procedural') {
          if (record.url !== null) {
            throw invalid(
              `${path}.url`,
              `${path}.url must be null for procedural textures.`,
              'Set url to null and provide procedural options.',
            );
          }
          procedural = validateProceduralTextureOptions(
            record.procedural as ProceduralTextureOptions,
            `${path}.procedural`,
          );
          delete (procedural as { name?: string }).name;
          procedural = {
            ...procedural,
            repeat: loadOptions.repeat,
            offset: loadOptions.offset,
            wrap: loadOptions.wrap,
            rotation: loadOptions.rotation,
            anisotropy: loadOptions.anisotropy,
            generateMipmaps: loadOptions.generateMipmaps,
          };
        } else {
          if (record.procedural !== null) {
            throw invalid(
              `${path}.procedural`,
              `${path}.procedural must be null for loaded textures.`,
              'Set procedural to null and provide a url.',
            );
          }
          if (typeof record.url !== 'string' || record.url.trim().length === 0) {
            throw invalid(
              `${path}.url`,
              `${path}.url must be a non-empty string for loaded textures.`,
              'Pass an image URL.',
            );
          }
          url = record.url;
        }
        textureIds.add(identity.id);
        textures.push({
          id: identity.id,
          name: identity.name,
          source,
          width,
          height,
          procedural,
          url,
          repeat: loadOptions.repeat,
          offset: loadOptions.offset,
          wrap: loadOptions.wrap,
          rotation: loadOptions.rotation,
          anisotropy: loadOptions.anisotropy,
          generateMipmaps: loadOptions.generateMipmaps,
        } as PlanTexture);
      } catch (error) {
        issues.push(errorFromException(error, 'invalid-field', path));
      }
    });

    const rawMaterials = readArray(resourcesRecord.materials ?? [], 'resources.materials', issues) ?? [];
    rawMaterials.forEach((entry, index) => {
      const path = `resources.materials[${index}]`;
      let record: Record<string, unknown>;
      try {
        record = assertRecord(entry, path);
      } catch (error) {
        issues.push(errorFromException(error, 'invalid-field', path));
        return;
      }
      const identity = parseNameAndId(record, path, issues, seen);
      if (identity === null) return;
      if (!requireKeys(record, path, ['kind', 'type', 'preset', 'options', 'textures'], issues)) return;
      try {
        const kind = readEnum<'builtin' | 'custom'>(
          record.kind,
          `${path}.kind`,
          ['builtin', 'custom'],
          'builtin',
        );
        const type = readString(record.type, `${path}.type`);
        let preset: MaterialPreset | null = null;
        if (record.preset !== null) {
          preset = readEnum<MaterialPreset>(record.preset, `${path}.preset`, MATERIAL_PRESETS, 'standard');
        }
        const texturesRecord = assertRecord(record.textures, `${path}.textures`);
        const slotMap: Record<string, string> = {};
        if (kind === 'builtin') {
          const rawOptions = assertRecord(record.options, `${path}.options`);
          for (const slot of MATERIAL_TEXTURE_SLOTS) {
            if (rawOptions[slot] !== undefined) {
              throw invalid(
                `${path}.options.${slot}`,
                `${path}.options.${slot} must be referenced through ${path}.textures.`,
                'Move texture handles into the textures map of the material resource.',
              );
            }
          }
          if (!MATERIAL_TYPES.includes(type as MaterialType)) {
            throw invalid(
              `${path}.type`,
              `${path}.type must be one of: ${MATERIAL_TYPES.join(', ')}.`,
              'Use a built-in material type.',
            );
          }
          const optionRecord: Record<string, unknown> = { ...rawOptions };
          delete optionRecord.name;
          optionRecord.type = type;
          if (preset !== null) optionRecord.preset = preset;
          else delete optionRecord.preset;
          let resolvedOptions: ResolvedMaterialOptions;
          try {
            resolvedOptions = validateMaterialOptions(optionRecord as MaterialOptions, `${path}.options`);
          } catch (error) {
            issues.push(errorFromException(error, 'invalid-field', `${path}.options`));
            return;
          }
          if ((resolvedOptions.preset ?? null) !== preset) {
            throw invalid(
              `${path}.preset`,
              `${path}.preset must match the preset inside ${path}.options.`,
              'Keep both preset values equal.',
            );
          }
          for (const [slot, target] of Object.entries(texturesRecord)) {
            if (!(MATERIAL_TEXTURE_SLOTS as readonly string[]).includes(slot)) {
              throw invalid(
                `${path}.textures.${slot}`,
                `${path}.textures.${slot} is not a material texture slot.`,
                `Use one of: ${MATERIAL_TEXTURE_SLOTS.join(', ')}.`,
              );
            }
            const textureId = readString(target, `${path}.textures.${slot}`);
            if (
              (PHYSICAL_TEXTURE_SLOTS as readonly string[]).includes(slot) &&
              resolvedOptions.type === 'standard'
            ) {
              throw invalid(
                `${path}.textures.${slot}`,
                `${path}.textures.${slot} needs a physical material.`,
                'Use type "physical" or a preset such as "glass".',
              );
            }
            if (!textureIds.has(textureId)) {
              issues.push(
                errorIssue(
                  'missing-reference',
                  `${path}.textures.${slot}`,
                  `Texture "${textureId}" is not defined in resources.textures.`,
                  'Reference an existing texture resource id.',
                ),
              );
            }
            slotMap[slot] = textureId;
          }
          materials.push({
            id: identity.id,
            name: identity.name,
            kind,
            type,
            preset,
            options: optionRecord as MaterialOptions,
            textures: slotMap,
          });
        } else {
          if (record.options !== null) {
            throw invalid(
              `${path}.options`,
              `${path}.options must be null for custom materials.`,
              'Custom material internals are not serialized; pass a handle in options.materials.',
            );
          }
          if (Object.keys(texturesRecord).length > 0) {
            throw invalid(
              `${path}.textures`,
              `${path}.textures must be empty for custom materials.`,
              'Custom materials do not serialize texture slots.',
            );
          }
          if (preset !== null) {
            throw invalid(
              `${path}.preset`,
              `${path}.preset must be null for custom materials.`,
              'Set preset to null.',
            );
          }
          materials.push({
            id: identity.id,
            name: identity.name,
            kind,
            type,
            preset: null,
            options: null,
            textures: {},
          });
          if (optionsMaterials === undefined) {
            issues.push(
              warningIssue(
                'custom-material-external',
                path,
                `Custom material "${identity.name}" (${type}) is not serialized and needs an external handle.`,
                'Pass a matching handle in options.materials keyed by this material id when deserializing.',
              ),
            );
          } else if (!Object.prototype.hasOwnProperty.call(optionsMaterials, identity.id)) {
            issues.push(
              errorIssue(
                'missing-external-material',
                path,
                `Custom material "${identity.name}" has no handle in options.materials.`,
                `Add a handle for document material id "${identity.id}" to options.materials.`,
              ),
            );
          } else {
            const handle = optionsMaterials[identity.id];
            if (!isMaterialHandle(handle)) {
              issues.push(
                errorIssue(
                  'missing-external-material',
                  path,
                  `options.materials["${identity.id}"] must be a material handle from this engine.`,
                  'Pass a handle created by nx.materials.create() or createCustom().',
                ),
              );
            } else if (handle.disposed) {
              issues.push(
                errorIssue(
                  'disposed-resource',
                  path,
                  `Material "${handle.name}" in options.materials is disposed.`,
                  'Create a new material handle before deserializing.',
                ),
              );
            }
          }
        }
      } catch (error) {
        issues.push(errorFromException(error, 'invalid-field', path));
      }
    });

    const rawAssets = readArray(resourcesRecord.assets ?? [], 'resources.assets', issues) ?? [];
    rawAssets.forEach((entry, index) => {
      const path = `resources.assets[${index}]`;
      let record: Record<string, unknown>;
      try {
        record = assertRecord(entry, path);
      } catch (error) {
        issues.push(errorFromException(error, 'invalid-field', path));
        return;
      }
      const identity = parseNameAndId(record, path, issues, seen);
      if (identity === null) return;
      if (!requireKeys(record, path, ['url', 'format'], issues)) return;
      try {
        assets.push({
          id: identity.id,
          name: identity.name,
          url: readString(record.url, `${path}.url`),
          format: readEnum<AssetFormat>(record.format, `${path}.format`, ['gltf', 'glb'], 'glb'),
        });
      } catch (error) {
        issues.push(errorFromException(error, 'invalid-field', path));
      }
    });
  }
  const materialIds = new Set(materials.map((material) => material.id));
  const assetIds = new Set(assets.map((asset) => asset.id));

  // Environment.
  let environment: SceneEnvironmentDocument | null = null;
  if (root.environment !== null) {
    try {
      const path = 'environment';
      const record = assertRecord(root.environment, path);
      requireKeys(record, path, ['preset', 'textureId', 'intensity', 'rotation'], issues);
      const preset =
        record.preset === null
          ? null
          : readEnum<EnvironmentPreset>(record.preset, `${path}.preset`, ENVIRONMENT_PRESET_NAMES, 'studio');
      let textureId: string | null = null;
      if (record.textureId !== null) {
        textureId = readString(record.textureId, `${path}.textureId`);
      }
      if ((preset === null) === (textureId === null)) {
        throw invalid(
          path,
          `${path} must set exactly one of preset or textureId.`,
          'Set one environment source and set the other to null.',
        );
      }
      if (textureId !== null && !textureIds.has(textureId)) {
        issues.push(
          errorIssue(
            'missing-reference',
            `${path}.textureId`,
            `Texture "${textureId}" is not defined in resources.textures.`,
            'Reference an existing texture resource id.',
          ),
        );
      }
      environment = {
        preset,
        textureId,
        intensity: readNumber(record.intensity, `${path}.intensity`, { min: 0, max: 20 }),
        rotation: readNumber(record.rotation, `${path}.rotation`, { min: -360, max: 360 }),
      };
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', 'environment'));
    }
  }

  // Cameras.
  const cameras: PlanCamera[] = [];
  const cameraIds = new Set<string>();
  const rawCameras = readArray(root.cameras, 'cameras', issues) ?? [];
  rawCameras.forEach((entry, index) => {
    const path = `cameras[${index}]`;
    let record: Record<string, unknown>;
    try {
      record = assertRecord(entry, path);
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', path));
      return;
    }
    const identity = parseNameAndId(record, path, issues, seen);
    if (identity === null) return;
    if (!requireKeys(record, path, ['fov', 'near', 'far', 'position', 'lookAt'], issues)) return;
    try {
      const resolved = validateCameraOptions({
        name: identity.name,
        fov: record.fov as number,
        near: record.near as number,
        far: record.far as number,
        position: record.position as Vec3,
        lookAt: record.lookAt as Vec3,
      });
      cameraIds.add(identity.id);
      cameras.push({
        id: identity.id,
        name: identity.name,
        fov: resolved.fov,
        near: resolved.near,
        far: resolved.far,
        position: resolved.position,
        lookAt: resolved.lookAt,
      });
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', path, { from: 'camera', to: path }));
    }
  });
  let activeCameraId: string | null = null;
  if (root.activeCameraId === null) {
    if (cameras.length > 0 || rawCameras.length > 0) {
      issues.push(
        errorIssue(
          'invalid-field',
          'activeCameraId',
          'activeCameraId must reference a camera when the document has cameras.',
          'Set activeCameraId to the id of one camera in cameras.',
        ),
      );
    }
  } else {
    try {
      const id = readString(root.activeCameraId, 'activeCameraId');
      activeCameraId = id;
      if (!cameraIds.has(id)) {
        issues.push(
          errorIssue(
            'missing-reference',
            'activeCameraId',
            `Camera "${id}" is not defined in cameras.`,
            'Reference an existing camera id or set activeCameraId to null when cameras is empty.',
          ),
        );
      }
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', 'activeCameraId'));
    }
  }

  // Lights.
  const lights: PlanLight[] = [];
  const rawLights = readArray(root.lights, 'lights', issues) ?? [];
  rawLights.forEach((entry, index) => {
    const path = `lights[${index}]`;
    let record: Record<string, unknown>;
    try {
      record = assertRecord(entry, path);
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', path));
      return;
    }
    const identity = parseNameAndId(record, path, issues, seen);
    if (identity === null) return;
    if (!requireKeys(record, path, ['type', 'intensity'], issues)) return;
    try {
      const type = readEnum<LightType>(
        record.type,
        `${path}.type`,
        ['ambient', 'hemisphere', 'directional', 'point', 'spot'],
        'ambient',
      );
      const allowedLightFields = new Set<string>([
        ...LIGHT_DOCUMENT_BASE_FIELDS,
        ...LIGHT_DOCUMENT_TYPE_FIELDS[type],
      ]);
      for (const key of Object.keys(record)) {
        if (!allowedLightFields.has(key)) {
          throw invalid(
            `${path}.${key}`,
            `${path}.${key} is not valid for a ${type} light.`,
            `Remove ${key} or use a light type that supports it.`,
          );
        }
      }
      const optionsInput: Record<string, unknown> = { ...record, name: identity.name, type };
      delete optionsInput.id;
      const resolved = validateLightOptions(optionsInput as unknown as LightOptions);
      lights.push({ id: identity.id, name: identity.name, options: resolved as unknown as LightOptions });
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', path, { from: 'light', to: path }));
    }
  });

  // Objects.
  const objects: PlanObject[] = [];
  const objectIds = new Set<string>();
  const rawObjects = readArray(root.objects, 'objects', issues) ?? [];
  rawObjects.forEach((entry, index) => {
    const path = `objects[${index}]`;
    let record: Record<string, unknown>;
    try {
      record = assertRecord(entry, path);
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', path));
      return;
    }
    const identity = parseNameAndId(record, path, issues, seen);
    if (identity === null) return;
    if (
      !requireKeys(
        record,
        path,
        [
          'geometry',
          'materialId',
          'position',
          'rotation',
          'scale',
          'castShadow',
          'receiveShadow',
          'visible',
        ],
        issues,
      )
    ) {
      return;
    }
    try {
      const geometry = validateGeometryOptions(record.geometry, `${path}.geometry`);
      const materialId = readString(record.materialId, `${path}.materialId`);
      if (!materialIds.has(materialId)) {
        issues.push(
          errorIssue(
            'missing-reference',
            `${path}.materialId`,
            `Material "${materialId}" is not defined in resources.materials.`,
            'Reference an existing material resource id.',
          ),
        );
      }
      const position = readVec3(record.position, `${path}.position`);
      const rotation = readVec3(record.rotation, `${path}.rotation`);
      const scale = readVec3(record.scale, `${path}.scale`);
      if (scale[0] <= 0 || scale[1] <= 0 || scale[2] <= 0) {
        throw invalid(`${path}.scale`, `${path}.scale must contain positive numbers.`, 'Use values greater than zero.');
      }
      const castShadow = readBoolean(record.castShadow, `${path}.castShadow`, true);
      const receiveShadow = readBoolean(record.receiveShadow, `${path}.receiveShadow`, true);
      const visible = readBoolean(record.visible, `${path}.visible`, true);
      objectIds.add(identity.id);
      objects.push({
        id: identity.id,
        name: identity.name,
        geometry: geometry as GeometryOptions,
        materialId,
        position,
        rotation,
        scale,
        castShadow,
        receiveShadow,
        visible,
      });
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', path));
    }
  });

  // Particles.
  const particles: PlanParticle[] = [];
  const rawParticles = readArray(root.particles, 'particles', issues) ?? [];
  rawParticles.forEach((entry, index) => {
    const path = `particles[${index}]`;
    let record: Record<string, unknown>;
    try {
      record = assertRecord(entry, path);
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', path));
      return;
    }
    const identity = parseNameAndId(record, path, issues, seen);
    if (identity === null) return;
    if (
      !requireKeys(
        record,
        path,
        [
          'count',
          'position',
          'color',
          'size',
          'speed',
          'spread',
          'height',
          'opacity',
          'blending',
          'fallback',
          'enabled',
        ],
        issues,
      )
    ) {
      return;
    }
    try {
      const optionsInput: Record<string, unknown> = { ...record, name: identity.name };
      delete optionsInput.id;
      delete optionsInput.enabled;
      const resolved = validateParticleOptions(optionsInput as ParticleOptions, path);
      const enabled = readBoolean(record.enabled, `${path}.enabled`, true);
      particles.push({ id: identity.id, name: identity.name, options: resolved, enabled });
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', path));
    }
  });

  // LOD groups.
  const lods: PlanLod[] = [];
  const lodUsedObjects = new Map<string, string>();
  const rawLods = readArray(root.lods, 'lods', issues) ?? [];
  rawLods.forEach((entry, index) => {
    const path = `lods[${index}]`;
    let record: Record<string, unknown>;
    try {
      record = assertRecord(entry, path);
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', path));
      return;
    }
    const identity = parseNameAndId(record, path, issues, seen);
    if (identity === null) return;
    if (!requireKeys(record, path, ['levels', 'distanceScale', 'hysteresis', 'enabled'], issues)) return;
    try {
      const rawLevels = readArray(record.levels, `${path}.levels`, issues);
      if (rawLevels === null) return;
      if (rawLevels.length === 0 || rawLevels.length > 8) {
        throw invalid(
          `${path}.levels`,
          `${path}.levels must contain 1 to 8 entries.`,
          'Use between one and eight detail levels.',
        );
      }
      const levels: { distance: number; objectId: string }[] = [];
      let previousDistance = 0;
      rawLevels.forEach((levelEntry, levelIndex) => {
        const levelPath = `${path}.levels[${levelIndex}]`;
        const levelRecord = assertRecord(levelEntry, levelPath);
        requireKeys(levelRecord, levelPath, ['distance', 'objectId'], issues);
        const distance = readNumber(levelRecord.distance, `${levelPath}.distance`, {
          min: 0.01,
          max: 1_000_000,
        });
        if (levelIndex > 0 && distance <= previousDistance) {
          throw invalid(
            `${levelPath}.distance`,
            `${levelPath}.distance must be greater than the previous level distance.`,
            'Order levels from nearest to farthest with increasing distances.',
          );
        }
        previousDistance = distance;
        const objectId = readString(levelRecord.objectId, `${levelPath}.objectId`);
        if (!objectIds.has(objectId)) {
          issues.push(
            errorIssue(
              'missing-reference',
              `${levelPath}.objectId`,
              `Object "${objectId}" is not defined in objects.`,
              'Reference an existing object id.',
            ),
          );
        } else {
          const existing = lodUsedObjects.get(objectId);
          if (existing !== undefined) {
            throw invalid(
              `${levelPath}.objectId`,
              `${levelPath}.objectId is already used by ${existing}.`,
              'Use each object in one LOD level only.',
            );
          }
          lodUsedObjects.set(objectId, `${path}`);
        }
        levels.push({ distance, objectId });
      });
      const distanceScale = readNumber(record.distanceScale, `${path}.distanceScale`, {
        min: 0.01,
        max: 100,
      });
      const hysteresis = readNumber(record.hysteresis, `${path}.hysteresis`, { min: 0, max: 0.5 });
      const enabled = readBoolean(record.enabled, `${path}.enabled`, true);
      lods.push({
        id: identity.id,
        name: identity.name,
        levels,
        distanceScale,
        hysteresis,
        enabled,
      });
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', path));
    }
  });

  // Instances.
  const instances: PlanInstance[] = [];
  const rawInstances = readArray(root.instances, 'instances', issues) ?? [];
  rawInstances.forEach((entry, index) => {
    const path = `instances[${index}]`;
    let record: Record<string, unknown>;
    try {
      record = assertRecord(entry, path);
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', path));
      return;
    }
    const identity = parseNameAndId(record, path, issues, seen);
    if (identity === null) return;
    if (
      !requireKeys(
        record,
        path,
        ['assetId', 'position', 'rotation', 'scale', 'visible', 'castShadow', 'receiveShadow', 'animation'],
        issues,
      )
    ) {
      return;
    }
    try {
      const assetId = readString(record.assetId, `${path}.assetId`);
      if (!assetIds.has(assetId)) {
        issues.push(
          errorIssue(
            'missing-reference',
            `${path}.assetId`,
            `Asset "${assetId}" is not defined in resources.assets.`,
            'Reference an existing asset resource id.',
          ),
        );
      }
      const position = readVec3(record.position, `${path}.position`);
      const rotation = readVec3(record.rotation, `${path}.rotation`);
      const scale = readVec3(record.scale, `${path}.scale`);
      if (scale[0] <= 0 || scale[1] <= 0 || scale[2] <= 0) {
        throw invalid(`${path}.scale`, `${path}.scale must contain positive numbers.`, 'Use values greater than zero.');
      }
      const visible = readBoolean(record.visible, `${path}.visible`, true);
      const castShadow = readBoolean(record.castShadow, `${path}.castShadow`, true);
      const receiveShadow = readBoolean(record.receiveShadow, `${path}.receiveShadow`, true);
      let animation: string | null = null;
      if (record.animation !== null) {
        animation = readString(record.animation, `${path}.animation`);
      }
      instances.push({
        id: identity.id,
        name: identity.name,
        assetId,
        position,
        rotation,
        scale,
        visible,
        castShadow,
        receiveShadow,
        animation,
      });
    } catch (error) {
      issues.push(errorFromException(error, 'invalid-field', path));
    }
  });
  const report = makeReport(issues);
  if (!report.valid) return { report, plan: null };
  return {
    report,
    plan: {
      name,
      background,
      environment,
      rendering,
      textures,
      materials,
      assets,
      cameras,
      activeCameraId,
      lights,
      objects,
      particles,
      lods,
      instances,
    },
  };
}

interface BuildResult {
  document: SceneDocument;
  issues: SceneValidationIssue[];
  worldAttachmentCount: number;
}

/** @internal Returns true for asset instance attachments with serialization metadata. */
function isAssetAttachment(attachment: SceneAttachment): attachment is SceneAttachment & {
  readonly attachmentKind: 'asset';
  readonly templateInfo: {
    readonly id: string;
    readonly name: string;
    readonly url: string;
    readonly format: AssetFormat;
  };
  readonly documentCastShadow: boolean;
  readonly documentReceiveShadow: boolean;
  readonly activeAnimation: string | null;
} {
  return attachment.attachmentKind === 'asset';
}

/** @internal Builds a scene document plus runtime issues. Works on disposed scenes. */
export function buildSceneDocument(scene: Scene): BuildResult {
  const issues: SceneValidationIssue[] = [];
  const textures: SceneTextureDocument[] = [];
  const materials: SceneMaterialDocument[] = [];
  const assets: SceneAssetDocument[] = [];
  const textureIds = new Map<TextureHandle, string>();
  const materialIds = new Map<object, string>();

  const addTexture = (texture: TextureHandle, usagePath: string): string => {
    const existing = textureIds.get(texture);
    if (existing !== undefined) return existing;
    const id = `texture-${textures.length + 1}`;
    textureIds.set(texture, id);
    if (texture.disposed) {
      issues.push(
        errorIssue(
          'disposed-resource',
          usagePath,
          `Texture "${texture.name}" is disposed.`,
          'Create or load a new texture with nx.textures and update the material or environment.',
        ),
      );
    }
    const info = texture.getDocumentInfo();
    if (info.source === 'procedural' && info.procedural !== null) {
      const procedural = info.procedural;
      const docProcedural: ProceduralTextureOptions = {
        type: procedural.type,
        width: procedural.width,
        height: procedural.height,
        cells: procedural.cells,
        colorA: colorToHex(procedural.colorA),
        colorB: colorToHex(procedural.colorB),
        strength: procedural.strength,
        repeat: [procedural.repeat[0], procedural.repeat[1]],
        offset: [procedural.offset[0], procedural.offset[1]],
        wrap: procedural.wrap,
        rotation: procedural.rotation,
        anisotropy: procedural.anisotropy,
        generateMipmaps: procedural.generateMipmaps,
      };
      textures.push({
        id,
        name: texture.name,
        source: 'procedural',
        width: info.width,
        height: info.height,
        procedural: docProcedural,
        url: null,
        repeat: [info.repeat[0], info.repeat[1]],
        offset: [info.offset[0], info.offset[1]],
        wrap: info.wrap,
        rotation: info.rotation,
        anisotropy: info.anisotropy,
        generateMipmaps: info.generateMipmaps,
      });
    } else {
      if (info.url === null) {
        issues.push(
          errorIssue(
            'invalid-document',
            usagePath,
            `Loaded texture "${texture.name}" has no source URL.`,
            'Load textures with nx.textures.load(url) so the URL can be serialized.',
          ),
        );
      }
      textures.push({
        id,
        name: texture.name,
        source: 'loaded',
        width: info.width,
        height: info.height,
        procedural: null,
        url: info.url ?? '',
        repeat: [info.repeat[0], info.repeat[1]],
        offset: [info.offset[0], info.offset[1]],
        wrap: info.wrap,
        rotation: info.rotation,
        anisotropy: info.anisotropy,
        generateMipmaps: info.generateMipmaps,
      });
    }
    return id;
  };

  const ensureMaterial = (
    binding: ReturnType<SceneObject['getMaterialBinding']>,
    usagePath: string,
  ): string => {
    const key = binding.handle ?? binding.options;
    if (key !== null) {
      const existing = materialIds.get(key);
      if (existing !== undefined) return existing;
    }
    const id = `material-${materials.length + 1}`;
    if (key !== null) materialIds.set(key, id);
    if (binding.handle !== null && binding.handle.disposed) {
      issues.push(
        errorIssue(
          'disposed-resource',
          usagePath,
          `Material "${binding.handle.name}" is disposed.`,
          'Create a new material and assign it with setMaterial() or scene.apply().',
        ),
      );
    }
    const custom = binding.handle !== null && binding.handle.custom;
    const resolved: ResolvedMaterialOptions | null = binding.options ?? binding.handle?.options ?? null;
    if (custom || resolved === null) {
      const type =
        binding.handle !== null && typeof binding.handle.nativeMaterial.type === 'string'
          ? binding.handle.nativeMaterial.type
          : 'custom';
      materials.push({
        id,
        name: binding.handle?.name ?? `material-${materials.length + 1}`,
        kind: 'custom',
        type: type.length > 0 ? type : 'custom',
        preset: null,
        options: null,
        textures: {},
      });
      return id;
    }

    const slotTextures: Record<string, string> = {};
    for (const slot of MATERIAL_TEXTURE_SLOTS) {
      const texture = resolved[slot];
      if (texture === undefined) continue;
      const index = materials.length;
      slotTextures[slot] = addTexture(texture, `resources.materials[${index}].textures.${slot}`);
    }
    const clean = materialOptionsFromResolved(resolved);
    const optionRecord: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(clean)) {
      if (value === undefined) continue;
      if ((MATERIAL_TEXTURE_SLOTS as readonly string[]).includes(field)) continue;
      if (field === 'name') continue;
      if ((MATERIAL_COLOR_FIELDS as readonly string[]).includes(field)) {
        optionRecord[field] = colorToHex(value as ColorInput);
      } else if (field === 'subsurface' && value !== null && typeof value === 'object') {
        const sub = value as Record<string, unknown>;
        optionRecord.subsurface = { ...sub, color: colorToHex(sub.color as ColorInput) };
      } else {
        optionRecord[field] = value;
      }
    }
    materials.push({
      id,
      name: binding.handle?.name ?? resolved.name ?? id,
      kind: 'builtin',
      type: resolved.type,
      preset: resolved.preset ?? null,
      options: optionRecord as MaterialOptions,
      textures: slotTextures,
    });
    return id;
  };

  const objectHandles = scene.objects.listObjects();
  const objectDocIds = new Map<SceneObject, string>();
  const objectDocs: SceneObjectDocument[] = [];
  objectHandles.forEach((object, index) => {
    const id = `object-${index + 1}`;
    objectDocIds.set(object, id);
    const binding = object.getMaterialBinding();
    const materialId = ensureMaterial(binding, `objects[${index}]`);
    objectDocs.push({
      id,
      name: object.name,
      geometry: { ...object.geometryOptions },
      materialId,
      position: vec3ToArray(object.mesh.position),
      rotation: rotationToDegrees(object.mesh.rotation),
      scale: vec3ToArray(object.mesh.scale),
      castShadow: object.mesh.castShadow,
      receiveShadow: object.mesh.receiveShadow,
      visible: object.mesh.visible,
    });
  });

  // Cameras.
  const cameraHandles = scene.cameras.listHandles();
  const cameraDocs: SceneCameraDocument[] = [];
  const cameraDocIds = new Map<CameraHandle, string>();
  cameraHandles.forEach((handle, index) => {
    const id = `camera-${index + 1}`;
    cameraDocIds.set(handle, id);
    const native = handle.camera;
    const forward = new Vector3(0, 0, -1).applyQuaternion(native.quaternion);
    cameraDocs.push({
      id,
      name: handle.name,
      fov: native.fov,
      near: native.near,
      far: native.far,
      position: positionToArray(native.position),
      lookAt: [
        round(native.position.x + forward.x, 6),
        round(native.position.y + forward.y, 6),
        round(native.position.z + forward.z, 6),
      ],
    });
  });
  const activeCamera = scene.cameras.active;
  const activeCameraId =
    activeCamera === null ? null : (cameraDocIds.get(activeCamera as CameraHandle) ?? null);

  // Lights.
  const lightDocs: SceneLightDocument[] = [];
  scene.lights.listHandles().forEach((handle, index) => {
    const id = `light-${index + 1}`;
    const native = handle.light;
    const base = {
      id,
      name: handle.name,
      type: handle.type,
      intensity: native.intensity,
    };
    const color = `#${native.color.getHexString()}`;
    switch (handle.type) {
      case 'ambient':
        lightDocs.push({ ...base, color });
        break;
      case 'hemisphere': {
        const hemi = native as HemisphereLight;
        lightDocs.push({
          ...base,
          skyColor: `#${hemi.color.getHexString()}`,
          groundColor: `#${hemi.groundColor.getHexString()}`,
        });
        break;
      }
      case 'directional': {
        const light = native as DirectionalLight;
        lightDocs.push({
          ...base,
          color,
          position: positionToArray(light.position),
          target: handle.target === null ? [0, 0, 0] : positionToArray(handle.target.position),
          castShadow: light.castShadow,
          shadowMapSize: light.shadow.mapSize.x,
          shadowCameraSize: round(Math.abs(light.shadow.camera.right), 6),
          shadowNear: light.shadow.camera.near,
          shadowFar: light.shadow.camera.far,
          shadowBias: light.shadow.bias,
          shadowNormalBias: light.shadow.normalBias,
          shadowRadius: light.shadow.radius,
        });
        break;
      }
      case 'point': {
        const light = native as PointLight;
        lightDocs.push({
          ...base,
          color,
          position: positionToArray(light.position),
          distance: light.distance,
          decay: light.decay,
          castShadow: light.castShadow,
          shadowMapSize: light.shadow.mapSize.x,
          shadowBias: light.shadow.bias,
          shadowNormalBias: light.shadow.normalBias,
          shadowRadius: light.shadow.radius,
        });
        break;
      }
      case 'spot': {
        const light = native as SpotLight;
        lightDocs.push({
          ...base,
          color,
          position: positionToArray(light.position),
          target: handle.target === null ? [0, 0, 0] : positionToArray(handle.target.position),
          angle: round(MathUtils.radToDeg(light.angle), 6),
          penumbra: light.penumbra,
          distance: light.distance,
          decay: light.decay,
          castShadow: light.castShadow,
          shadowMapSize: light.shadow.mapSize.x,
          shadowNear: light.shadow.camera.near,
          shadowFar: light.shadow.camera.far,
          shadowBias: light.shadow.bias,
          shadowNormalBias: light.shadow.normalBias,
          shadowRadius: light.shadow.radius,
        });
        break;
      }
    }
  });

  // Particles.
  const particleDocs: SceneParticleDocument[] = [];
  scene.particles.listSystems().forEach((system, index) => {
    const described = system.describe();
    const options = described.options;
    particleDocs.push({
      id: `particles-${index + 1}`,
      name: system.name,
      count: options.count ?? system.count,
      position: options.position ?? [...system.position],
      color: options.color ?? '#9fd4ff',
      size: options.size ?? 0.12,
      speed: options.speed ?? 0.6,
      spread: options.spread ?? 1.5,
      height: options.height ?? 3,
      opacity: options.opacity ?? 0.85,
      blending: (options.blending ?? 'additive') as ParticleBlending,
      fallback: options.fallback ?? system.fallbackActive,
      enabled: described.enabled,
    });
  });

  // LOD groups.
  const lodDocs: SceneLodDocument[] = [];
  const lodDescriptions: readonly LodGroupDescription[] = scene.lods.describeAll();
  lodDescriptions.forEach((description, index) => {
    const id = `lod-${index + 1}`;
    const levels = description.levels.map((level, levelIndex) => {
      const objectId = objectDocIds.get(level.object as SceneObject);
      if (objectId === undefined) {
        issues.push(
          errorIssue(
            'missing-reference',
            `lods[${index}].levels[${levelIndex}].objectId`,
            'LOD level references an object that is not in the scene.',
            'Dispose the LOD group before removing its objects.',
          ),
        );
      }
      return { distance: level.distance, objectId: objectId ?? 'missing' };
    });
    lodDocs.push({
      id,
      name: description.name,
      levels,
      distanceScale: description.distanceScale,
      hysteresis: description.hysteresis,
      enabled: description.enabled,
    });
  });

  // Attachments: asset instances and world attachments.
  const attachments = scene.listAttachments();
  const assetResourceIds = new Map<string, string>();
  let worldAttachmentCount = 0;
  const instanceDocs: SceneInstanceDocument[] = [];
  for (const attachment of attachments) {
    if (attachment.attachmentKind === 'world' || attachment.attachmentKind === 'runtime') {
      worldAttachmentCount += 1;
      continue;
    }
    if (!isAssetAttachment(attachment)) continue;
    const info = attachment.templateInfo;
    let assetId = assetResourceIds.get(info.id);
    if (assetId === undefined) {
      assetId = `asset-${assets.length + 1}`;
      assetResourceIds.set(info.id, assetId);
      const assetDoc: SceneAssetDocument = {
        id: assetId,
        name: info.name,
        url: info.url,
        format: info.format,
      };
      assets.push(assetDoc);
    }
    instanceDocs.push({
      id: `instance-${instanceDocs.length + 1}`,
      name: attachment.name,
      assetId,
      position: positionToArray(attachment.object.position),
      rotation: rotationToDegrees(attachment.object.rotation),
      scale: vec3ToArray(attachment.object.scale),
      visible: attachment.object.visible,
      castShadow: attachment.documentCastShadow,
      receiveShadow: attachment.documentReceiveShadow,
      animation: attachment.activeAnimation,
    });
  }
  if (worldAttachmentCount > 0) {
    issues.push(
      warningIssue(
        'world-not-serialized',
        'attachments',
        `${worldAttachmentCount} runtime or world attachment(s) are not part of the scene document.`,
        'Recreate worlds, generated models, characters, and environments in game code after deserializing the scene.',
      ),
    );
  }

  // Environment.
  let environmentDoc: SceneEnvironmentDocument | null = null;
  const envState = scene.environment;
  if (envState !== null) {
    let textureId: string | null = null;
    if (envState.textureId !== null) {
      const texture = scene.environmentTexture;
      if (texture !== null) textureId = addTexture(texture, 'environment.textureId');
    }
    environmentDoc = {
      preset: envState.preset,
      textureId,
      intensity: envState.intensity,
      rotation: envState.rotation,
    };
  }

  // Background.
  const nativeBackground = scene.nativeScene.background;
  let backgroundDoc: string | null = null;
  if (nativeBackground !== null && (nativeBackground as Color).isColor === true) {
    backgroundDoc = `#${(nativeBackground as Color).getHexString()}`;
  }

  // Rendering.
  const context = scene.getRuntimeContext();
  const toneMapping: ToneMappingState = context !== null ? context.getToneMapping() : { mode: 'aces', exposure: 1 };
  const pipeline: ResolvedPipelineOptions =
    context !== null ? context.getPipeline() : resolvePipelineOptions();
  const renderingDoc: SceneRenderingDocument = {
    toneMapping: { mode: toneMapping.mode, exposure: toneMapping.exposure },
    pipeline: {
      quality: pipeline.quality,
      bloom: { ...pipeline.bloom },
      vignette: { ...pipeline.vignette },
      ao: { ...pipeline.ao },
      ssr: { ...pipeline.ssr },
      gi: { ...pipeline.gi },
      fog: { ...pipeline.fog },
      dof: { ...pipeline.dof },
      colorGrading: { ...pipeline.colorGrading },
      antiAliasing: { ...pipeline.antiAliasing },
    },
  };

  const resources: SceneResourcesDocument = { textures, materials, assets };
  const document: SceneDocument = {
    schemaVersion: 1,
    name: scene.name,
    background: backgroundDoc,
    environment: environmentDoc,
    rendering: renderingDoc,
    resources,
    cameras: cameraDocs,
    activeCameraId,
    lights: lightDocs,
    objects: objectDocs,
    particles: particleDocs,
    lods: lodDocs,
    instances: instanceDocs,
  };
  return { document, issues, worldAttachmentCount };
}

/** Serializes a live scene and throws when referenced resources are disposed. */
export function serializeScene(scene: Scene): SceneDocument {
  const { document, issues } = buildSceneDocument(scene);
  const firstError = issues.find((issue) => issue.severity === 'error');
  if (firstError !== undefined) {
    throw new NexusError(
      firstError.code === 'disposed-resource' ? 'DISPOSED' : 'INVALID_OPTION',
      firstError.message,
      {
        path: firstError.path,
        ...(firstError.hint !== undefined ? { hint: firstError.hint } : {}),
      },
    );
  }
  return document;
}

/** Validates a live scene including runtime resource state. */
export function validateScene(scene: Scene): SceneValidationReport {
  const { document, issues: runtimeIssues } = buildSceneDocument(scene);
  const docReport = analyzeSceneDocument(document, {}).report;
  return makeReport([...docReport.issues, ...runtimeIssues]);
}

/** Builds a read-only inspection view of a scene. */
export function inspectScene(scene: Scene): SceneInspection {
  const { document, issues: runtimeIssues, worldAttachmentCount } = buildSceneDocument(scene);
  const docReport = analyzeSceneDocument(document, {}).report;
  const issues = [...docReport.issues, ...runtimeIssues];
  const materialById = new Map(document.resources.materials.map((material) => [material.id, material]));
  const lodByObject = new Map<string, string>();
  for (const lod of document.lods) {
    for (const level of lod.levels) {
      if (!lodByObject.has(level.objectId)) lodByObject.set(level.objectId, lod.id);
    }
  }
  const cameras: SceneInspectedCamera[] = document.cameras.map((camera) => ({
    ...camera,
    position: [...camera.position] as Vec3,
    lookAt: [...camera.lookAt] as Vec3,
    active: camera.id === document.activeCameraId,
  }));
  const objects: SceneInspectedObject[] = document.objects.map((object) => {
    const material = materialById.get(object.materialId);
    return {
      ...object,
      geometry: { ...object.geometry },
      position: [...object.position] as Vec3,
      rotation: [...object.rotation] as Vec3,
      scale: [...object.scale] as Vec3,
      materialName: material?.name ?? '',
      materialResolved: material?.kind === 'builtin',
      materialCustom: material?.kind === 'custom',
      textureIds: material !== undefined ? Object.values(material.textures) : [],
      lodId: lodByObject.get(object.id) ?? null,
    };
  });
  const dependencies: SceneDependency[] = [];
  for (const object of document.objects) {
    dependencies.push({ from: object.id, to: object.materialId, kind: 'material' });
  }
  for (const material of document.resources.materials) {
    for (const textureId of Object.values(material.textures)) {
      dependencies.push({ from: material.id, to: textureId, kind: 'texture' });
    }
  }
  if (document.environment !== null && document.environment.textureId !== null) {
    dependencies.push({
      from: scene.id,
      to: document.environment.textureId,
      kind: 'environment',
    });
  }
  for (const instance of document.instances) {
    dependencies.push({ from: instance.id, to: instance.assetId, kind: 'asset' });
  }
  return {
    sceneId: scene.id,
    name: scene.name,
    disposed: scene.disposed,
    background: typeof document.background === 'string' ? document.background : null,
    environment: document.environment,
    rendering: document.rendering,
    cameras,
    activeCameraId: document.activeCameraId,
    lights: document.lights.map((light) => ({ ...light })),
    objects,
    particles: document.particles.map((particles) => ({ ...particles })),
    lods: document.lods.map((lod) => ({
      ...lod,
      levels: lod.levels.map((level) => ({ ...level })),
    })),
    instances: document.instances.map((instance) => ({ ...instance })),
    resources: document.resources,
    dependencies,
    worldAttachmentCount,
    issues,
    summary: {
      objects: document.objects.length,
      cameras: document.cameras.length,
      lights: document.lights.length,
      particles: document.particles.length,
      lods: document.lods.length,
      materials: document.resources.materials.length,
      textures: document.resources.textures.length,
      assets: document.resources.assets.length,
      instances: document.instances.length,
      dependencies: dependencies.length,
    },
  };
}

/** @internal Validates deserialize options and applies defaults. */
export function resolveDeserializeOptions(value: unknown): ResolvedDeserializeOptions {
  if (value === undefined) return { rendering: true, activate: true };
  const record = assertRecord(value, 'options');
  let materials: Readonly<Record<string, NexusMaterial>> | undefined;
  if (record.materials !== undefined) {
    const map = assertRecord(record.materials, 'options.materials');
    materials = map as Readonly<Record<string, NexusMaterial>>;
  }
  const rendering = readBoolean(record.rendering, 'options.rendering', true);
  const activate = readBoolean(record.activate, 'options.activate', true);
  const name = readOptionalString(record.name, 'options.name');
  return {
    ...(materials !== undefined ? { materials } : {}),
    rendering,
    activate,
    ...(name !== undefined ? { name } : {}),
  };
}

/** @internal Rebuilds a scene from a validated document. */
export async function deserializeSceneDocument(
  input: SceneDocument | string,
  options: ResolvedDeserializeOptions,
  runtime: SceneDeserializationRuntime,
): Promise<Scene> {
  const { report, plan } = analyzeSceneDocument(input, {
    ...(options.materials !== undefined ? { materials: options.materials } : {}),
  });
  if (!report.valid || plan === null) {
    const first = report.errors[0];
    if (first === undefined) {
      throw new NexusError('INVALID_OPTION', 'Scene document is invalid.', { path: 'document' });
    }
    const extra =
      report.errors.length > 1 ? ` (${report.errors.length - 1} more issue(s))` : '';
    const details = {
      path: first.path,
      ...(first.hint !== undefined ? { hint: first.hint } : {}),
    };
    if (first.code === 'disposed-resource') {
      throw new NexusError('DISPOSED', `Scene document cannot be restored: ${first.message}${extra}`, details);
    }
    throw new NexusError('INVALID_OPTION', `Scene document is invalid: ${first.message}${extra}`, details);
  }
  const context = runtime.context;
  const needsTextures = plan.textures.length > 0;
  if (needsTextures && (context === null || context.textures === null)) {
    throw new NexusError(
      'INVALID_OPTION',
      'Scene document contains textures but this engine has no texture support.',
      {
        path: 'resources.textures',
        hint: 'Deserialize the scene with nx.scenes.deserialize() on a full engine.',
      },
    );
  }
  const needsAssets = plan.instances.length > 0;
  if (needsAssets && (context === null || context.loadAsset === null)) {
    throw new NexusError(
      'INVALID_OPTION',
      'Scene document contains asset instances but this engine has no asset loader.',
      {
        path: 'instances',
        hint: 'Deserialize the scene with nx.scenes.deserialize() on a full engine.',
      },
    );
  }
  if (options.rendering && context === null) {
    throw new NexusError(
      'INVALID_OPTION',
      'Rendering settings need an engine context.',
      {
        path: 'options.rendering',
        hint: 'Pass rendering: false or use nx.scenes.deserialize().',
      },
    );
  }
  // Preflight external custom material ownership before any resource is created.
  for (let index = 0; index < plan.materials.length; index += 1) {
    const material = plan.materials[index];
    if (material === undefined || material.kind !== 'custom') continue;
    const handle = options.materials?.[material.id];
    if (handle === undefined) {
      throw new NexusError(
        'INVALID_OPTION',
        `Custom material "${material.name}" needs a handle in options.materials.`,
        {
          path: `resources.materials[${index}]`,
          hint: `Add a handle for document material id "${material.id}" to options.materials.`,
        },
      );
    }
    if (runtime.materials !== null) {
      runtime.materials.requireHandle(handle, `resources.materials[${index}]`);
    } else if (handle.disposed) {
      throw new NexusError('DISPOSED', `Material "${handle.name}" is disposed.`, {
        path: `resources.materials[${index}]`,
        hint: 'Create a new material handle before deserializing.',
      });
    }
  }

  const sceneOptions: ResolvedSceneOptions = {
    name: options.name ?? plan.name,
    ...(plan.background !== null ? { background: plan.background } : { background: null }),
  };
  const scene = runtime.createScene(sceneOptions);
  const createdTextures: { dispose(): void; disposed: boolean }[] = [];
  const createdMaterials: MaterialHandle[] = [];
  const createdAssets: { dispose(): void }[] = [];
  const assetDisposed = { done: false };
  const disposeAssetHandles = (): void => {
    if (assetDisposed.done) return;
    assetDisposed.done = true;
    for (const handle of createdAssets.splice(0)) {
      try {
        handle.dispose();
      } catch {
        // Cleanup continues for remaining handles.
      }
    }
  };
  try {
    // Textures.
    const resolvedTextures = new Map<string, NexusTexture>();
    const textureProvider = context?.textures ?? null;
    for (const texture of plan.textures) {
      if (textureProvider === null) {
        throw new NexusError('INVALID_OPTION', 'Texture support is not available.', {
          path: 'resources.textures',
        });
      }
      let handle: NexusTexture;
      if (texture.source === 'procedural' && texture.procedural !== null) {
        const options = {
          ...texture.procedural,
          name: texture.name,
          repeat: texture.repeat,
          offset: texture.offset,
          wrap: texture.wrap,
          rotation: texture.rotation ?? texture.procedural.rotation,
          anisotropy: texture.anisotropy ?? texture.procedural.anisotropy,
          generateMipmaps: texture.generateMipmaps ?? texture.procedural.generateMipmaps,
        };
        handle = textureProvider.create(options);
      } else {
        handle = await textureProvider.load(texture.url ?? '', {
          name: texture.name,
          repeat: texture.repeat,
          offset: texture.offset,
          wrap: texture.wrap,
          ...(texture.rotation !== undefined ? { rotation: texture.rotation } : {}),
          ...(texture.anisotropy !== undefined ? { anisotropy: texture.anisotropy } : {}),
          ...(texture.generateMipmaps !== undefined ? { generateMipmaps: texture.generateMipmaps } : {}),
        });
      }
      createdTextures.push(handle as unknown as { dispose(): void; disposed: boolean });
      resolvedTextures.set(texture.id, handle);
    }

    // Assets.
    const assetHandles = new Map<
      string,
      { instantiate: (options: AssetInstantiateOptions) => NexusAssetInstance; dispose(): void }
    >();
    const loadAsset = context?.loadAsset ?? null;
    for (const asset of plan.assets) {
      if (loadAsset === null) {
        throw new NexusError('INVALID_OPTION', 'Asset loading is not available.', {
          path: 'resources.assets',
        });
      }
      const handle = await loadAsset(asset.url);
      createdAssets.push(handle);
      assetHandles.set(asset.id, handle);
    }

    // Materials.
    const materialArguments = new Map<string, MaterialOptions | NexusMaterial>();
    for (let index = 0; index < plan.materials.length; index += 1) {
      const material = plan.materials[index];
      if (material === undefined) continue;
      const path = `resources.materials[${index}]`;
      if (material.kind === 'custom') {
        const handle = options.materials?.[material.id];
        if (handle === undefined) {
          throw new NexusError('INVALID_OPTION', `Custom material "${material.name}" needs a handle.`, {
            path,
          });
        }
        materialArguments.set(material.id, handle);
        continue;
      }
      const optionsInput: Record<string, unknown> = {
        ...(material.options ?? {}),
        name: material.name,
      };
      for (const [slot, textureId] of Object.entries(material.textures)) {
        const handle = resolvedTextures.get(textureId);
        if (handle === undefined) {
          throw new NexusError('INVALID_OPTION', `Texture "${textureId}" is missing.`, {
            path: `${path}.textures.${slot}`,
          });
        }
        optionsInput[slot] = handle;
      }
      const resolved = validateMaterialOptions(optionsInput as MaterialOptions, `${path}.options`);
      if (runtime.materials !== null) {
        const handle = runtime.materials.createFromResolved(resolved, path, createdMaterials);
        materialArguments.set(material.id, handle);
      } else {
        materialArguments.set(material.id, materialOptionsFromResolved(resolved));
      }
    }

    // Cameras.
    const cameraHandles = new Map<string, ReturnType<Scene['cameras']['add']>>();
    for (const camera of plan.cameras) {
      const handle = scene.cameras.add({
        name: camera.name,
        fov: camera.fov,
        near: camera.near,
        far: camera.far,
        position: camera.position,
        lookAt: camera.lookAt,
      });
      cameraHandles.set(camera.id, handle);
    }
    if (plan.activeCameraId !== null) {
      const active = cameraHandles.get(plan.activeCameraId);
      if (active === undefined) {
        throw new NexusError('INVALID_OPTION', `Camera "${plan.activeCameraId}" is missing.`, {
          path: 'activeCameraId',
        });
      }
      scene.cameras.setActive(active);
    }

    // Lights.
    for (const light of plan.lights) {
      scene.lights.add(light.options);
    }

    // Objects.
    const objectHandles = new Map<string, NexusObject>();
    for (const object of plan.objects) {
      const material = materialArguments.get(object.materialId);
      if (material === undefined) {
        throw new NexusError('INVALID_OPTION', `Material "${object.materialId}" is missing.`, {
          path: 'resources.materials',
        });
      }
      const handle = scene.objects.add({
        name: object.name,
        geometry: object.geometry,
        material,
        position: object.position,
        rotation: object.rotation,
        scale: object.scale,
        castShadow: object.castShadow,
        receiveShadow: object.receiveShadow,
        visible: object.visible,
      });
      objectHandles.set(object.id, handle);
    }

    // Particles.
    for (const particles of plan.particles) {
      const system = scene.particles.add(particles.options);
      if (!particles.enabled) system.setEnabled(false);
    }

    // LOD groups.
    for (const lod of plan.lods) {
      const levels: { distance: number; object: NexusObject }[] = [];
      for (const level of lod.levels) {
        const target = objectHandles.get(level.objectId);
        if (target === undefined) {
          throw new NexusError('INVALID_OPTION', `LOD object "${level.objectId}" is missing.`, {
            path: 'lods',
          });
        }
        levels.push({ distance: level.distance, object: target });
      }
      scene.lods.add({
        name: lod.name,
        levels,
        distanceScale: lod.distanceScale,
        hysteresis: lod.hysteresis,
        enabled: lod.enabled,
      });
    }

    // Asset instances.
    for (const instance of plan.instances) {
      const asset = assetHandles.get(instance.assetId);
      if (asset === undefined) {
        throw new NexusError('INVALID_OPTION', `Asset "${instance.assetId}" is missing.`, {
          path: 'resources.assets',
        });
      }
      asset.instantiate({
        scene,
        name: instance.name,
        position: instance.position,
        rotation: instance.rotation,
        scale: instance.scale,
        visible: instance.visible,
        castShadow: instance.castShadow,
        receiveShadow: instance.receiveShadow,
        ...(instance.animation !== null ? { autoplay: instance.animation } : {}),
      });
    }

    // Environment.
    if (plan.environment !== null) {
      const env = plan.environment;
      if (env.preset !== null) {
        scene.setEnvironment({ preset: env.preset, intensity: env.intensity, rotation: env.rotation });
      } else if (env.textureId !== null) {
        const texture = resolvedTextures.get(env.textureId);
        if (texture === undefined) {
          throw new NexusError('INVALID_OPTION', `Texture "${env.textureId}" is missing.`, {
            path: 'environment.textureId',
          });
        }
        scene.setEnvironment({ texture, intensity: env.intensity, rotation: env.rotation });
      }
    }

    // Rendering settings.
    if (options.rendering && context !== null) {
      context.configureToneMapping({
        mode: plan.rendering.toneMapping.mode,
        exposure: plan.rendering.toneMapping.exposure,
      });
      context.configurePipeline(plan.rendering.pipeline);
    }

    // Release load leases; instances keep their templates alive.
    disposeAssetHandles();
    return scene;
  } catch (error) {
    try {
      scene.dispose();
    } catch {
      // The original deserialization error is more useful.
    }
    disposeAssetHandles();
    if (runtime.materials !== null) {
      const library = runtime.materials;
      for (const material of createdMaterials) {
        try {
          library.discard(material);
        } catch {
          // Cleanup continues for remaining materials.
        }
      }
    }
    for (const texture of createdTextures) {
      try {
        if (!texture.disposed) texture.dispose();
      } catch {
        // Cleanup continues for remaining textures.
      }
    }
    throw error;
  }
}

/** @internal Collects validation environment options for scene.apply() preflight. */
export function currentEnvironmentBase(scene: Scene): ResolvedEnvironmentOptions | null {
  const state = scene.environment;
  if (state === null) return null;
  return {
    preset: state.preset,
    texture: scene.environmentTexture,
    intensity: state.intensity,
    rotation: state.rotation,
  };
}

/** @internal Re-validates environment options for a setEnvironment call. */
export function toEnvironmentOptions(resolved: ResolvedEnvironmentOptions): EnvironmentOptions {
  if (resolved.texture !== null) {
    return { texture: resolved.texture, intensity: resolved.intensity, rotation: resolved.rotation };
  }
  return {
    preset: resolved.preset ?? 'studio',
    intensity: resolved.intensity,
    rotation: resolved.rotation,
  };
}

/** @internal Validates color input for change values. */
export function validateChangeColor(value: unknown, path: string): ColorInput {
  return readColor(value, path);
}

