import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Euler,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import {
  assertRecord,
  invalid,
  readBoolean,
  readNumber,
  readOptionalString,
  readVec3,
} from '../core/readers.js';
import type { Vec3 } from '../core/types.js';
import type { MaterialHandle } from '../materials/MaterialHandle.js';
import type { MaterialOptions, NexusMaterial } from '../materials/types.js';
import {
  applyGeometryTransform,
  createPrimitiveGeometry,
  geometryTriangles,
  mergeDetailGeometries,
  normalizeGeometry,
  strutBetween,
} from './geometry.js';
import type { GeometryTransform, PrimitiveShape } from './geometry.js';
import type {
  BraceOptions,
  FastenerKind,
  FastenerOptions,
  HingeOptions,
  ModelBounds,
  ModelMaterialKey,
  ModelPreset,
  ModelPrimitive,
  ModelStats,
  NexusModel,
  NexusModelBuilder,
  PanelOptions,
  PipeOptions,
  QualityProfile,
  RawGeometryOptions,
  StitchesOptions,
  VentOptions,
} from './types.js';

const QUALITY_PROFILES: readonly QualityProfile[] = ['standard', 'high', 'ultra', 'cinematic'];
const FASTENER_KINDS: readonly FastenerKind[] = ['bolt', 'screw', 'rivet', 'nut'];
const MATERIAL_KEYS: readonly ModelMaterialKey[] = [
  'wood',
  'metal',
  'leather',
  'dark',
  'accent',
  'emissive',
  'glass',
  'fabric',
  'stone',
  'plastic',
  'rust',
  'organic',
];

type MaterialReference = ModelMaterialKey | MaterialOptions | NexusMaterial;

function asMaterial(value: unknown, fallback: MaterialReference): MaterialReference {
  return value === undefined ? fallback : (value as MaterialReference);
}

interface PrimitiveRecord {
  readonly kind: 'primitive';
  readonly shape: PrimitiveShape;
  readonly transform: GeometryTransform;
  readonly material: unknown;
  readonly materialPath: string;
  readonly name?: string;
  readonly castShadow: boolean;
  readonly receiveShadow: boolean;
  readonly beveled: boolean;
}

interface RawRecord {
  readonly kind: 'raw';
  readonly geometry: BufferGeometry;
  readonly transform: GeometryTransform;
  readonly material: unknown;
  readonly materialPath: string;
  readonly name?: string;
  readonly castShadow: boolean;
  readonly receiveShadow: boolean;
}

type PartRecord = PrimitiveRecord | RawRecord;

/** Built mesh data handed to the modeling manager. */
export interface BuiltModelMesh {
  readonly name: string;
  readonly geometry: BufferGeometry;
  readonly handle: MaterialHandle;
  readonly castShadow: boolean;
  readonly receiveShadow: boolean;
}

/** Result handed to the modeling manager for template creation. */
export interface BuiltModelOutput {
  readonly name: string;
  readonly preset: ModelPreset | null;
  readonly quality: QualityProfile;
  readonly meshes: readonly BuiltModelMesh[];
  readonly stats: ModelStats;
}

/** Engine services needed by a model builder. */
export interface ModelBuilderHost {
  resolveMaterial(reference: unknown, path: string): MaterialHandle;
  createTemplate(output: BuiltModelOutput): NexusModel;
}

export interface ModelBuilderConfig {
  readonly name: string;
  readonly quality: QualityProfile;
  readonly merge: boolean;
  readonly preset: ModelPreset | null;
}

function readQuality(value: unknown, path: string, fallback: QualityProfile = 'high'): QualityProfile {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !QUALITY_PROFILES.includes(value as QualityProfile)) {
    throw invalid(
      path,
      `${path} must be one of: ${QUALITY_PROFILES.join(', ')}.`,
      `Use one of: ${QUALITY_PROFILES.join(', ')}.`,
    );
  }
  return value as QualityProfile;
}

function readTransform(
  record: Record<string, unknown>,
  path: string,
): GeometryTransform {
  const position = readVec3(record.position, `${path}.position`, [0, 0, 0]);
  const rotation = readVec3(record.rotation, `${path}.rotation`, [0, 0, 0]);
  let scale: Vec3;
  if (record.scale === undefined) {
    scale = [1, 1, 1];
  } else if (typeof record.scale === 'number') {
    const uniform = readNumber(record.scale, `${path}.scale`, { min: 0.0001 });
    scale = [uniform, uniform, uniform];
  } else {
    const raw = readVec3(record.scale, `${path}.scale`);
    scale = [
      readNumber(raw[0], `${path}.scale.x`, { min: 0.0001 }),
      readNumber(raw[1], `${path}.scale.y`, { min: 0.0001 }),
      readNumber(raw[2], `${path}.scale.z`, { min: 0.0001 }),
    ];
  }
  return { position, rotation, scale };
}

function validatePoints2(value: unknown, path: string): readonly (readonly [number, number])[] {
  if (!Array.isArray(value) || value.length < 3) {
    throw invalid(path, `${path} must contain at least three [x, y] points.`, 'Pass closed outline points.');
  }
  return value.map((entry, index) => {
    if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'number' || typeof entry[1] !== 'number') {
      throw invalid(`${path}[${index}]`, `${path}[${index}] must be [x, y].`, 'Pass two finite numbers.');
    }
    return [
      readNumber(entry[0], `${path}[${index}].x`),
      readNumber(entry[1], `${path}[${index}].y`),
    ] as const;
  });
}

function validatePoints3(value: unknown, path: string, minCount = 2): readonly Vec3[] {
  if (!Array.isArray(value) || value.length < minCount) {
    throw invalid(path, `${path} must contain at least ${minCount} [x, y, z] points.`, 'Pass an array of 3D points.');
  }
  return value.map((entry, index) => readVec3(entry, `${path}[${index}]`));
}

function validatePrimitive(part: unknown, path: string): { shape: PrimitiveShape; beveled: boolean } {
  const record = assertRecord(part, path);
  const shapeName = record.shape;
  if (typeof shapeName !== 'string') {
    throw invalid(`${path}.shape`, `${path}.shape must name a primitive shape.`, 'Pass a supported shape.');
  }
  const shared = {
    material: record.material,
    position: record.position,
    rotation: record.rotation,
    scale: record.scale,
    name: record.name,
    castShadow: record.castShadow,
    receiveShadow: record.receiveShadow,
  };
  switch (shapeName) {
    case 'box': {
      const bevel = record.bevel === undefined ? 0 : readNumber(record.bevel, `${path}.bevel`, { min: 0, max: 1 });
      return {
        shape: {
          ...shared,
          shape: 'box',
          width: readNumber(record.width, `${path}.width`, { min: 0.0001, max: 1000 }),
          height: readNumber(record.height, `${path}.height`, { min: 0.0001, max: 1000 }),
          depth: readNumber(record.depth, `${path}.depth`, { min: 0.0001, max: 1000 }),
          bevel,
          ...(record.bevelSegments !== undefined
            ? {
                bevelSegments: readNumber(record.bevelSegments, `${path}.bevelSegments`, {
                  min: 1,
                  max: 6,
                  integer: true,
                }),
              }
            : {}),
        } as PrimitiveShape,
        beveled: bevel > 0,
      };
    }
    case 'roundedBox':
      return {
        shape: {
          ...shared,
          shape: 'roundedBox',
          width: readNumber(record.width, `${path}.width`, { min: 0.0001, max: 1000 }),
          height: readNumber(record.height, `${path}.height`, { min: 0.0001, max: 1000 }),
          depth: readNumber(record.depth, `${path}.depth`, { min: 0.0001, max: 1000 }),
          radius: readNumber(record.radius, `${path}.radius`, { min: 0, max: 100 }),
          ...(record.segments !== undefined
            ? { segments: readNumber(record.segments, `${path}.segments`, { min: 1, max: 6, integer: true }) }
            : {}),
        } as PrimitiveShape,
        beveled: true,
      };
    case 'cylinder':
      return {
        shape: {
          ...shared,
          shape: 'cylinder',
          radiusBottom: readNumber(record.radiusBottom, `${path}.radiusBottom`, {
            fallback: 0.5,
            min: 0.0001,
            max: 1000,
          }),
          ...(record.radiusTop !== undefined
            ? { radiusTop: readNumber(record.radiusTop, `${path}.radiusTop`, { min: 0, max: 1000 }) }
            : {}),
          height: readNumber(record.height, `${path}.height`, { min: 0.0001, max: 1000 }),
          ...(record.radialSegments !== undefined
            ? {
                radialSegments: readNumber(record.radialSegments, `${path}.radialSegments`, {
                  min: 3,
                  max: 128,
                  integer: true,
                }),
              }
            : {}),
          ...(record.openEnded !== undefined
            ? { openEnded: readBoolean(record.openEnded, `${path}.openEnded`, false) }
            : {}),
        } as PrimitiveShape,
        beveled: false,
      };
    case 'sphere':
      return {
        shape: {
          ...shared,
          shape: 'sphere',
          radius: readNumber(record.radius, `${path}.radius`, { min: 0.0001, max: 1000 }),
          ...(record.widthSegments !== undefined
            ? {
                widthSegments: readNumber(record.widthSegments, `${path}.widthSegments`, {
                  min: 3,
                  max: 128,
                  integer: true,
                }),
              }
            : {}),
          ...(record.heightSegments !== undefined
            ? {
                heightSegments: readNumber(record.heightSegments, `${path}.heightSegments`, {
                  min: 2,
                  max: 96,
                  integer: true,
                }),
              }
            : {}),
        } as PrimitiveShape,
        beveled: false,
      };
    case 'capsule':
      return {
        shape: {
          ...shared,
          shape: 'capsule',
          radius: readNumber(record.radius, `${path}.radius`, { min: 0.0001, max: 1000 }),
          length: readNumber(record.length, `${path}.length`, { min: 0.0001, max: 1000 }),
          ...(record.capSegments !== undefined
            ? {
                capSegments: readNumber(record.capSegments, `${path}.capSegments`, {
                  min: 2,
                  max: 64,
                  integer: true,
                }),
              }
            : {}),
          ...(record.radialSegments !== undefined
            ? {
                radialSegments: readNumber(record.radialSegments, `${path}.radialSegments`, {
                  min: 3,
                  max: 96,
                  integer: true,
                }),
              }
            : {}),
        } as PrimitiveShape,
        beveled: false,
      };
    case 'torus':
      return {
        shape: {
          ...shared,
          shape: 'torus',
          radius: readNumber(record.radius, `${path}.radius`, { min: 0.0001, max: 1000 }),
          tube: readNumber(record.tube, `${path}.tube`, { min: 0.0001, max: 1000 }),
          ...(record.radialSegments !== undefined
            ? {
                radialSegments: readNumber(record.radialSegments, `${path}.radialSegments`, {
                  min: 3,
                  max: 96,
                  integer: true,
                }),
              }
            : {}),
          ...(record.tubularSegments !== undefined
            ? {
                tubularSegments: readNumber(record.tubularSegments, `${path}.tubularSegments`, {
                  min: 3,
                  max: 256,
                  integer: true,
                }),
              }
            : {}),
          ...(record.arc !== undefined
            ? { arc: readNumber(record.arc, `${path}.arc`, { min: 0.0001, max: Math.PI * 2 }) }
            : {}),
        } as PrimitiveShape,
        beveled: false,
      };
    case 'profile': {
      const bevel = record.bevel === undefined ? 0 : readNumber(record.bevel, `${path}.bevel`, { min: 0, max: 1 });
      return {
        shape: {
          ...shared,
          shape: 'profile',
          points: validatePoints2(record.points, `${path}.points`),
          depth: readNumber(record.depth, `${path}.depth`, { min: 0.001, max: 20 }),
          bevel,
          ...(record.bevelThickness !== undefined
            ? { bevelThickness: readNumber(record.bevelThickness, `${path}.bevelThickness`, { min: 0, max: 1 }) }
            : {}),
          ...(record.bevelSegments !== undefined
            ? {
                bevelSegments: readNumber(record.bevelSegments, `${path}.bevelSegments`, {
                  min: 1,
                  max: 6,
                  integer: true,
                }),
              }
            : {}),
          ...(record.curveSegments !== undefined
            ? {
                curveSegments: readNumber(record.curveSegments, `${path}.curveSegments`, {
                  min: 1,
                  max: 32,
                  integer: true,
                }),
              }
            : {}),
        } as PrimitiveShape,
        beveled: bevel > 0,
      };
    }
    case 'loft': {
      if (!Array.isArray(record.sections) || record.sections.length < 2) {
        throw invalid(`${path}.sections`, `${path}.sections must contain at least two cross-sections.`, 'Pass [center, radiusX, radiusZ] sections.');
      }
      if (record.sections.length > 64) {
        throw invalid(`${path}.sections`, `${path}.sections can contain at most 64 cross-sections.`, 'Reduce the section count.');
      }
      const sections = record.sections.map((entry, index) => {
        const section = assertRecord(entry, `${path}.sections[${index}]`);
        return {
          center: readVec3(section.center, `${path}.sections[${index}].center`),
          radiusX: readNumber(section.radiusX, `${path}.sections[${index}].radiusX`, { min: 0.0005, max: 20 }),
          radiusZ: readNumber(section.radiusZ, `${path}.sections[${index}].radiusZ`, { min: 0.0005, max: 20 }),
          ...(section.rotation !== undefined
            ? { rotation: readVec3(section.rotation, `${path}.sections[${index}].rotation`) }
            : {}),
          ...(section.roundness !== undefined
            ? {
                roundness: readNumber(section.roundness, `${path}.sections[${index}].roundness`, {
                  min: 2,
                  max: 8,
                }),
              }
            : {}),
        };
      });
      return {
        shape: {
          ...shared,
          shape: 'loft',
          sections,
          ...(record.radialSegments !== undefined
            ? {
                radialSegments: readNumber(record.radialSegments, `${path}.radialSegments`, {
                  min: 6,
                  max: 64,
                  integer: true,
                }),
              }
            : {}),
          ...(record.caps !== undefined ? { caps: readBoolean(record.caps, `${path}.caps`, true) } : {}),
        } as PrimitiveShape,
        beveled: true,
      };
    }
    case 'cushion':
      return {
        shape: {
          ...shared,
          shape: 'cushion',
          width: readNumber(record.width, `${path}.width`, { min: 0.0001, max: 1000 }),
          height: readNumber(record.height, `${path}.height`, { min: 0.0001, max: 1000 }),
          depth: readNumber(record.depth, `${path}.depth`, { min: 0.0001, max: 1000 }),
          ...(record.radius !== undefined
            ? { radius: readNumber(record.radius, `${path}.radius`, { min: 0, max: 100 }) }
            : {}),
          ...(record.crown !== undefined
            ? { crown: readNumber(record.crown, `${path}.crown`, { min: 0, max: 0.45 }) }
            : {}),
          ...(record.segments !== undefined
            ? { segments: readNumber(record.segments, `${path}.segments`, { min: 1, max: 6, integer: true }) }
            : {}),
        } as PrimitiveShape,
        beveled: true,
      };
    case 'lathe':
      return {
        shape: {
          ...shared,
          shape: 'lathe',
          profile: validatePoints2(record.profile, `${path}.profile`),
          ...(record.segments !== undefined
            ? {
                segments: readNumber(record.segments, `${path}.segments`, {
                  min: 3,
                  max: 96,
                  integer: true,
                }),
              }
            : {}),
        } as PrimitiveShape,
        beveled: true,
      };
    case 'tube':
      return {
        shape: {
          ...shared,
          shape: 'tube',
          points: validatePoints3(record.points, `${path}.points`),
          radius: readNumber(record.radius, `${path}.radius`, { min: 0.0001, max: 100 }),
          ...(record.tubularSegments !== undefined
            ? {
                tubularSegments: readNumber(record.tubularSegments, `${path}.tubularSegments`, {
                  min: 2,
                  max: 256,
                  integer: true,
                }),
              }
            : {}),
          ...(record.radialSegments !== undefined
            ? {
                radialSegments: readNumber(record.radialSegments, `${path}.radialSegments`, {
                  min: 3,
                  max: 64,
                  integer: true,
                }),
              }
            : {}),
          ...(record.closed !== undefined
            ? { closed: readBoolean(record.closed, `${path}.closed`, false) }
            : {}),
        } as PrimitiveShape,
        beveled: false,
      };
    default:
      throw invalid(
        `${path}.shape`,
        `${path}.shape "${shapeName}" is not supported.`,
        'Use box, roundedBox, cylinder, sphere, capsule, torus, profile, lathe, loft, cushion, or tube.',
      );
  }
}

function materialPathFor(reference: unknown, path: string): string {
  return typeof reference === 'string' ? `${path}.material` : path;
}

function quaternionRotation(quaternion: Quaternion): Vec3 {
  const euler = new Euler().setFromQuaternion(quaternion, 'XYZ');
  return [(euler.x * 180) / Math.PI, (euler.y * 180) / Math.PI, (euler.z * 180) / Math.PI];
}

function eulerQuaternion(rotation: Vec3): Quaternion {
  return new Quaternion().setFromEuler(
    new Euler(
      (rotation[0] * Math.PI) / 180,
      (rotation[1] * Math.PI) / 180,
      (rotation[2] * Math.PI) / 180,
      'XYZ',
    ),
  );
}

function rotatePoint(point: Vec3, rotation: Vec3, center: Vec3): Vec3 {
  const vector = new Vector3(point[0], point[1], point[2]).applyQuaternion(eulerQuaternion(rotation));
  return [center[0] + vector.x, center[1] + vector.y, center[2] + vector.z];
}

function rotateVector(vector: Vec3, rotation: Vec3): Vec3 {
  const result = new Vector3(vector[0], vector[1], vector[2]).applyQuaternion(eulerQuaternion(rotation));
  return [result.x, result.y, result.z];
}

/** Internal material resolver type used by preset helpers. */
export interface ModelBuilderInternals {
  readonly host: ModelBuilderHost;
  readonly config: ModelBuilderConfig;
}

/** Default material key used by detail helpers. */
const DEFAULT_DETAIL_MATERIAL: ModelMaterialKey = 'metal';

/** Creates a mutable builder bound to a modeling manager. */
export class ModelBuilderImpl implements NexusModelBuilder {
  readonly name: string;
  readonly quality: QualityProfile;
  private readonly host: ModelBuilderHost;
  private readonly mergeParts: boolean;
  private readonly preset: ModelPreset | null;
  private readonly parts: PartRecord[] = [];
  private readonly detailKinds = new Set<string>();
  private fastenerCount = 0;
  private bevelParts = 0;

  constructor(host: ModelBuilderHost, config: ModelBuilderConfig) {
    this.host = host;
    this.name = config.name;
    this.quality = config.quality;
    this.mergeParts = config.merge;
    this.preset = config.preset;
  }

  add(part: ModelPrimitive): this {
    const path = `model.part[${this.parts.length}]`;
    const validated = validatePrimitive(part, path);
    const record = assertRecord(part, path);
    const transform = readTransform(record, path);
    const material = record.material === undefined ? 'metal' : record.material;
    this.parts.push({
      kind: 'primitive',
      shape: validated.shape,
      transform,
      material,
      materialPath: materialPathFor(material, path),
      ...(record.name !== undefined ? { name: readOptionalString(record.name, `${path}.name`) ?? '' } : {}),
      castShadow: readBoolean(record.castShadow, `${path}.castShadow`, true),
      receiveShadow: readBoolean(record.receiveShadow, `${path}.receiveShadow`, true),
      beveled: validated.beveled,
    });
    if (validated.beveled) this.bevelParts += 1;
    return this;
  }

  addGeometry(geometry: BufferGeometry, options: RawGeometryOptions = {}): this {
    const path = 'model.rawGeometry';
    if (geometry === null || typeof geometry !== 'object' || (geometry as { isBufferGeometry?: unknown }).isBufferGeometry !== true) {
      throw invalid(path, 'model.rawGeometry must be a Three.js BufferGeometry.', 'Pass a BufferGeometry such as BoxGeometry.');
    }
    const record = assertRecord(options, 'model.rawGeometry.options');
    const material = record.material === undefined ? 'dark' : record.material;
    const transform = readTransform(record, 'model.rawGeometry');
    this.parts.push({
      kind: 'raw',
      geometry: geometry.clone(),
      transform,
      material,
      materialPath: materialPathFor(material, 'model.rawGeometry'),
      castShadow: readBoolean(record.castShadow, 'model.rawGeometry.castShadow', true),
      receiveShadow: readBoolean(record.receiveShadow, 'model.rawGeometry.receiveShadow', true),
      ...(record.name !== undefined ? { name: readOptionalString(record.name, 'model.rawGeometry.name') ?? '' } : {}),
    });
    return this;
  }

  fasteners(options: FastenerOptions): this {
    const path = 'model.fasteners';
    const record = assertRecord(options, path);
    const rawKind = record.kind ?? 'bolt';
    if (typeof rawKind !== 'string' || !FASTENER_KINDS.includes(rawKind as FastenerKind)) {
      throw invalid(`${path}.kind`, `${path}.kind must be one of: ${FASTENER_KINDS.join(', ')}.`, 'Use a supported fastener kind.');
    }
    const kind = rawKind as FastenerKind;
    if (!Array.isArray(record.positions) || record.positions.length === 0) {
      throw invalid(`${path}.positions`, `${path}.positions must contain at least one point.`, 'Pass an array of [x, y, z].');
    }
    if (record.positions.length > 512) {
      throw invalid(`${path}.positions`, `${path}.positions can contain at most 512 points.`, 'Split the pattern into smaller groups.');
    }
    const positions = record.positions.map((entry, index) => readVec3(entry, `${path}.positions[${index}]`));
    const normal = readVec3(record.normal, `${path}.normal`, [0, 1, 0]);
    const normalLength = Math.hypot(normal[0], normal[1], normal[2]);
    if (normalLength < 0.0001) {
      throw invalid(`${path}.normal`, `${path}.normal must not be zero.`, 'Pass a non-zero direction.');
    }
    const unitNormal = new Vector3(normal[0] / normalLength, normal[1] / normalLength, normal[2] / normalLength);
    const radius = readNumber(record.radius, `${path}.radius`, { fallback: 0.012, min: 0.002, max: 0.2 });
    const height = readNumber(record.height, `${path}.height`, { fallback: 0.008, min: 0.001, max: 0.2 });
    const material = record.material === undefined ? 'metal' : record.material;
    const head = this.fastenerTemplate(kind, radius, height);
    const quaternion = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), unitNormal);
    const rotation = quaternionRotation(quaternion);
    for (const position of positions) {
      this.parts.push({
        kind: 'raw',
        geometry: head.clone(),
        transform: { position, rotation, scale: [1, 1, 1] },
        material,
        materialPath: materialPathFor(material, path),
        castShadow: true,
        receiveShadow: true,
      });
    }
    this.fastenerCount += positions.length;
    this.detailKinds.add('fastener');
    this.detailKinds.add(kind);
    return this;
  }

  panel(options: PanelOptions): this {
    const path = 'model.panel';
    const record = assertRecord(options, path);
    const center = readVec3(record.center, `${path}.center`);
    const size = readVec3(record.size, `${path}.size`);
    const width = readNumber(size[0], `${path}.size.0`, { min: 0.005, max: 100 });
    const height = readNumber(size[1], `${path}.size.1`, { min: 0.005, max: 100 });
    const thickness = readNumber(size[2], `${path}.size.2`, { min: 0.002, max: 10 });
    const rotation = readVec3(record.rotation, `${path}.rotation`, [0, 0, 0]);
    const bevel = readNumber(record.bevel, `${path}.bevel`, {
      fallback: 0.006,
      min: 0,
      max: 0.1,
    });
    const material = asMaterial(record.material, DEFAULT_DETAIL_MATERIAL);
    const inset = readBoolean(record.inset, `${path}.inset`, true);
    const addFasteners = readBoolean(record.fasteners, `${path}.fasteners`, true);
    const safeBevel = Math.min(bevel, Math.min(width, height, thickness) * 0.45);
    this.add({
      shape: 'roundedBox',
      width,
      height,
      depth: thickness,
      radius: Math.max(0.0005, safeBevel),
      segments: Math.max(1, this.qualityRank()),
      material,
      position: center,
      rotation,
    } as ModelPrimitive);
    if (inset) {
      const margin = Math.min(width, height) * 0.09;
      if (width - margin * 2 > 0.004 && height - margin * 2 > 0.004) {
        this.add({
          shape: 'roundedBox',
          width: width - margin * 2,
          height: height - margin * 2,
          depth: Math.max(0.002, thickness * 0.35),
          radius: Math.max(0.0005, safeBevel * 0.7),
          segments: Math.max(1, this.qualityRank()),
          material,
          position: rotatePoint([0, 0, thickness * 0.48], rotation, center),
          rotation,
        } as ModelPrimitive);
      }
    }
    this.detailKinds.add('panel');
    if (addFasteners) {
      const margin = Math.min(width, height) * 0.07;
      const z = thickness * 0.58;
      const positions: Vec3[] = [
        rotatePoint([-width / 2 + margin, -height / 2 + margin, z], rotation, center),
        rotatePoint([width / 2 - margin, -height / 2 + margin, z], rotation, center),
        rotatePoint([-width / 2 + margin, height / 2 - margin, z], rotation, center),
        rotatePoint([width / 2 - margin, height / 2 - margin, z], rotation, center),
      ];
      const fastenerMaterial = asMaterial(record.fastenerMaterial, 'metal');
      this.fasteners({
        kind: 'bolt',
        positions,
        normal: rotateVector([0, 0, 1], rotation),
        radius: Math.max(0.004, Math.min(width, height) * 0.018),
        height: Math.max(0.002, Math.min(width, height) * 0.012),
        material: fastenerMaterial,
      });
    }
    return this;
  }

  pipe(options: PipeOptions): this {
    const path = 'model.pipe';
    const record = assertRecord(options, path);
    const points = validatePoints3(record.points, `${path}.points`);
    const radius = readNumber(record.radius, `${path}.radius`, { fallback: 0.03, min: 0.004, max: 1 });
    const material = asMaterial(record.material, 'metal');
    const flanges = readBoolean(record.flanges, `${path}.flanges`, true);
    const flangeMaterial = record.flangeMaterial === undefined ? 'accent' : record.flangeMaterial;
    let length = 0;
    for (let index = 1; index < points.length; index += 1) {
      const a = points[index - 1] as Vec3;
      const b = points[index] as Vec3;
      length += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    }
    this.add({
      shape: 'tube',
      points,
      radius,
      material,
      tubularSegments: Math.max(12, Math.min(128, Math.round(length * (10 + this.qualityRank() * 4)))),
      radialSegments: 8 + this.qualityRank() * 4,
    } as ModelPrimitive);
    this.detailKinds.add('pipe');
    if (flanges) {
      const indices = new Set<number>();
      for (let index = 0; index < points.length; index += 1) {
        if (index === 0 || index === points.length - 1 || Math.abs(
          (points[index]?.[0] ?? 0) - (points[index - 1]?.[0] ?? 0),
        ) + Math.abs((points[index]?.[1] ?? 0) - (points[index - 1]?.[1] ?? 0)) + Math.abs(
          (points[index]?.[2] ?? 0) - (points[index - 1]?.[2] ?? 0),
        ) > 0) {
          indices.add(index);
        }
      }
      for (const index of indices) {
        const here = points[index] as Vec3;
        const previous = points[Math.max(0, index - 1)] as Vec3;
        const next = points[Math.min(points.length - 1, index + 1)] as Vec3;
        let dx = next[0] - previous[0];
        let dy = next[1] - previous[1];
        let dz = next[2] - previous[2];
        if (index === 0) {
          dx = next[0] - here[0];
          dy = next[1] - here[1];
          dz = next[2] - here[2];
        } else if (index === points.length - 1) {
          dx = here[0] - previous[0];
          dy = here[1] - previous[1];
          dz = here[2] - previous[2];
        }
        const lengthValue = Math.hypot(dx, dy, dz) || 1;
        const direction = new Vector3(dx / lengthValue, dy / lengthValue, dz / lengthValue);
        const quaternion = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction);
        this.add({
          shape: 'cylinder',
          radiusBottom: radius * 1.65,
          radiusTop: radius * 1.65,
          height: radius * 0.7,
          radialSegments: 12 + this.qualityRank() * 4,
          material: flangeMaterial,
          position: here,
          rotation: quaternionRotation(quaternion),
        } as ModelPrimitive);
        this.fastenerCount += 2;
      }
      this.detailKinds.add('flange');
    }
    return this;
  }

  hinge(options: HingeOptions): this {
    const path = 'model.hinge';
    const record = assertRecord(options, path);
    const position = readVec3(record.position, `${path}.position`);
    const rotation = readVec3(record.rotation, `${path}.rotation`, [0, 0, 0]);
    const length = readNumber(record.length, `${path}.length`, { fallback: 0.12, min: 0.02, max: 2 });
    const radius = readNumber(record.radius, `${path}.radius`, { fallback: 0.012, min: 0.003, max: 0.1 });
    const material = asMaterial(record.material, 'metal');
    const knuckles = 3 + this.qualityRank();
    const knuckleLength = length / (knuckles + 0.8);
    for (let index = 0; index < knuckles; index += 1) {
      const y = -length / 2 + knuckleLength * (index + 0.9);
      this.add({
        shape: 'cylinder',
        radiusBottom: radius,
        radiusTop: radius,
        height: knuckleLength,
        radialSegments: 10 + this.qualityRank() * 4,
        material,
        position: rotatePoint([0, y, 0], rotation, position),
        rotation,
      } as ModelPrimitive);
    }
    for (const side of [-1, 1]) {
      const leafX = side * length * 0.36;
      this.add({
        shape: 'roundedBox',
        width: length * 0.62,
        height: length * 0.88,
        depth: radius * 0.42,
        radius: radius * 0.18,
        segments: Math.max(1, this.qualityRank()),
        material,
        position: rotatePoint([leafX, 0, 0], rotation, position),
        rotation,
      } as ModelPrimitive);
    }
    const screws: Vec3[] = [
      rotatePoint([-length * 0.34, length * 0.28, radius * 0.28], rotation, position),
      rotatePoint([-length * 0.34, -length * 0.28, radius * 0.28], rotation, position),
      rotatePoint([length * 0.34, length * 0.28, radius * 0.28], rotation, position),
      rotatePoint([length * 0.34, -length * 0.28, radius * 0.28], rotation, position),
    ];
    this.fasteners({
      kind: 'screw',
      positions: screws,
      normal: rotateVector([0, 0, 1], rotation),
      radius: Math.max(0.0022, radius * 0.32),
      height: Math.max(0.002, radius * 0.2),
      material,
    });
    this.detailKinds.add('hinge');
    return this;
  }

  vent(options: VentOptions): this {
    const path = 'model.vent';
    const record = assertRecord(options, path);
    const position = readVec3(record.position, `${path}.position`);
    const rotation = readVec3(record.rotation, `${path}.rotation`, [0, 0, 0]);
    const width = readNumber(record.width, `${path}.width`, { fallback: 0.5, min: 0.05, max: 4 });
    const height = readNumber(record.height, `${path}.height`, { fallback: 0.3, min: 0.05, max: 4 });
    const slats = readNumber(record.slats, `${path}.slats`, { fallback: 8, min: 2, max: 30, integer: true });
    const material = asMaterial(record.material, 'metal');
    const bar = Math.max(0.008, Math.min(width, height) * 0.055);
    const frameMaterial = material;
    const bars: Array<{ x: number; y: number; w: number; h: number }> = [
      { x: 0, y: height / 2 - bar / 2, w: width, h: bar },
      { x: 0, y: -height / 2 + bar / 2, w: width, h: bar },
      { x: -width / 2 + bar / 2, y: 0, w: bar, h: height },
      { x: width / 2 - bar / 2, y: 0, w: bar, h: height },
    ];
    for (const entry of bars) {
      this.add({
        shape: 'roundedBox',
        width: entry.w,
        height: entry.h,
        depth: bar * 1.1,
        radius: bar * 0.22,
        segments: Math.max(1, this.qualityRank()),
        material: frameMaterial,
        position: rotatePoint([entry.x, entry.y, 0], rotation, position),
        rotation,
      } as ModelPrimitive);
    }
    const innerHeight = height - bar * 2;
    const innerWidth = width - bar * 2;
    const slatMaterial = record.material === undefined ? 'dark' : record.material;
    for (let index = 0; index < slats; index += 1) {
      const t = slats === 1 ? 0.5 : index / (slats - 1);
      const y = -innerHeight / 2 + innerHeight * (0.08 + 0.84 * t);
      const localRotation: Vec3 = [rotation[0] - 28, rotation[1], rotation[2]];
      this.add({
        shape: 'roundedBox',
        width: innerWidth,
        height: Math.max(0.006, innerHeight / slats * 0.52),
        depth: bar * 0.55,
        radius: bar * 0.12,
        segments: 1,
        material: slatMaterial,
        position: rotatePoint([0, y, 0.004], rotation, position),
        rotation: localRotation,
      } as ModelPrimitive);
    }
    this.fastenerCount += 4;
    this.fasteners({
      kind: 'screw',
      positions: [
        rotatePoint([-width / 2 + bar * 0.5, height / 2 - bar * 0.5, bar * 0.62], rotation, position),
        rotatePoint([width / 2 - bar * 0.5, height / 2 - bar * 0.5, bar * 0.62], rotation, position),
        rotatePoint([-width / 2 + bar * 0.5, -height / 2 + bar * 0.5, bar * 0.62], rotation, position),
        rotatePoint([width / 2 - bar * 0.5, -height / 2 + bar * 0.5, bar * 0.62], rotation, position),
      ],
      normal: rotateVector([0, 0, 1], rotation),
      radius: Math.max(0.0024, bar * 0.24),
      height: Math.max(0.002, bar * 0.18),
      material: frameMaterial,
    });
    this.detailKinds.add('vent');
    return this;
  }

  stitches(options: StitchesOptions): this {
    const path = 'model.stitches';
    const record = assertRecord(options, path);
    const from = readVec3(record.from, `${path}.from`);
    const to = readVec3(record.to, `${path}.to`);
    const normal = readVec3(record.normal, `${path}.normal`, [0, 1, 0]);
    const normalLength = Math.hypot(normal[0], normal[1], normal[2]);
    if (normalLength < 0.0001) {
      throw invalid(`${path}.normal`, `${path}.normal must not be zero.`, 'Pass a non-zero outward direction.');
    }
    const unitNormal = new Vector3(normal[0] / normalLength, normal[1] / normalLength, normal[2] / normalLength);
    const delta = new Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const seamLength = delta.length();
    if (seamLength < 0.002) {
      throw invalid(`${path}.to`, 'model.stitches endpoints are too close.', 'Pass two points at least 2 mm apart.');
    }
    const direction = delta.clone().divideScalar(seamLength);
    const up = unitNormal.clone().addScaledVector(direction, -unitNormal.dot(direction));
    if (up.lengthSq() < 1e-8) {
      up.set(0, 1, 0).addScaledVector(direction, -direction.y);
      if (up.lengthSq() < 1e-8) up.set(1, 0, 0).addScaledVector(direction, -direction.x);
    }
    up.normalize();
    const side = new Vector3().crossVectors(direction, up).normalize();
    const spacing = readNumber(record.spacing, `${path}.spacing`, { fallback: 0.018, min: 0.004, max: 0.2 });
    const length = readNumber(record.length, `${path}.length`, {
      fallback: spacing * 0.62,
      min: 0.002,
      max: 0.2,
    });
    const thickness = readNumber(record.thickness, `${path}.thickness`, {
      fallback: spacing * 0.14,
      min: 0.0005,
      max: 0.05,
    });
    const proud = readNumber(record.height, `${path}.height`, { fallback: thickness * 0.6, min: 0, max: 0.05 });
    const material = asMaterial(record.material, 'fabric');
    const count = Math.max(1, Math.floor(seamLength / spacing));
    if (count > 400) {
      throw invalid(`${path}.spacing`, `${path}.spacing produces more than 400 stitches.`, 'Increase spacing or shorten the seam.');
    }
    const rotation = quaternionRotation(new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(direction, up, side)));
    const startPad = (seamLength - (count - 1) * spacing) / 2;
    for (let index = 0; index < count; index += 1) {
      const t = count === 1 ? seamLength / 2 : startPad + index * spacing;
      const position: Vec3 = [
        from[0] + direction.x * t + up.x * proud,
        from[1] + direction.y * t + up.y * proud,
        from[2] + direction.z * t + up.z * proud,
      ];
      this.add({
        shape: 'box',
        width: length,
        height: thickness,
        depth: thickness * 1.35,
        bevel: 0,
        material,
        position,
        rotation,
      } as ModelPrimitive);
    }
    this.detailKinds.add('stitches');
    return this;
  }

  brace(options: BraceOptions): this {
    const path = 'model.brace';
    const record = assertRecord(options, path);
    const from = readVec3(record.from, `${path}.from`);
    const to = readVec3(record.to, `${path}.to`);
    const width = readNumber(record.width, `${path}.width`, { fallback: 0.04, min: 0.005, max: 0.5 });
    const depth = readNumber(record.depth, `${path}.depth`, { fallback: 0.03, min: 0.005, max: 0.5 });
    const material = asMaterial(record.material, DEFAULT_DETAIL_MATERIAL);
    const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    if (length < 0.001) {
      throw invalid(`${path}.to`, 'model.brace endpoints must differ.', 'Pass two different points.');
    }
    const strut = strutBetween(from, to, width, depth);
    this.add({
      shape: 'roundedBox',
      width,
      height: length,
      depth,
      radius: Math.min(width, depth) * 0.22,
      segments: Math.max(1, this.qualityRank()),
      material,
      position: strut.position,
      rotation: strut.rotation,
    } as ModelPrimitive);
    this.detailKinds.add('brace');
    return this;
  }

  build(): NexusModel {
    if (this.parts.length === 0) {
      throw invalid('model.parts', 'A model needs at least one part before build().', 'Add geometry with add(), addGeometry(), panel(), or a detail helper.');
    }
    const resolvedMaterials = new Map<PartRecord, MaterialHandle>();
    for (const part of this.parts) {
      if (!resolvedMaterials.has(part)) {
        resolvedMaterials.set(part, this.host.resolveMaterial(part.material, part.materialPath));
      }
    }

    interface PendingMesh {
      name: string;
      geometry: BufferGeometry;
      handle: MaterialHandle;
      castShadow: boolean;
      receiveShadow: boolean;
    }
    const pending: PendingMesh[] = [];
    const rawParts = this.parts.filter((part): part is RawRecord => part.kind === 'raw');
    const primitiveParts = this.parts.filter((part): part is PrimitiveRecord => part.kind === 'primitive');
    try {
      if (this.mergeParts) {
        const groups = new Map<string, { handle: MaterialHandle; geometries: BufferGeometry[]; castShadow: boolean; receiveShadow: boolean }>();
        for (const part of primitiveParts) {
          const handle = resolvedMaterials.get(part) as MaterialHandle;
          const group = groups.get(handle.id) ?? {
            handle,
            geometries: [],
            castShadow: part.castShadow,
            receiveShadow: part.receiveShadow,
          };
          const geometry = applyGeometryTransform(createPrimitiveGeometry(part.shape), part.transform);
          group.geometries.push(normalizeGeometry(geometry));
          group.castShadow = group.castShadow && part.castShadow;
          group.receiveShadow = group.receiveShadow && part.receiveShadow;
          groups.set(handle.id, group);
        }
        for (const group of groups.values()) {
          const merged = mergeGeometries(group.geometries, false);
          if (merged === null) {
            throw new NexusError('INVALID_OPTION', `Model "${this.name}" could not merge geometry for material "${group.handle.name}".`, {
              path: 'model.parts',
              hint: 'Ensure all primitive parts share standard position, normal, and UV attributes.',
            });
          }
          for (const source of group.geometries) source.dispose();
          finalizeGeometry(merged);
          pending.push({
            name: group.handle.name,
            geometry: merged,
            handle: group.handle,
            castShadow: group.castShadow,
            receiveShadow: group.receiveShadow,
          });
        }
      } else {
        for (const part of primitiveParts) {
          const handle = resolvedMaterials.get(part) as MaterialHandle;
          const geometry = normalizeGeometry(
            applyGeometryTransform(createPrimitiveGeometry(part.shape), part.transform),
          );
          finalizeGeometry(geometry);
          pending.push({
            name: part.name ?? handle.name,
            geometry,
            handle,
            castShadow: part.castShadow,
            receiveShadow: part.receiveShadow,
          });
        }
      }
      for (const part of rawParts) {
        const handle = resolvedMaterials.get(part) as MaterialHandle;
        const geometry = applyGeometryTransform(part.geometry.clone(), part.transform);
        if (geometry.getAttribute('normal') === undefined) geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        pending.push({
          name: part.name ?? handle.name,
          geometry,
          handle,
          castShadow: part.castShadow,
          receiveShadow: part.receiveShadow,
        });
      }

      for (const mesh of pending) {
        mesh.geometry.computeBoundingBox();
        mesh.geometry.computeBoundingSphere();
      }
      const bounds = boundsOf(pending.map((mesh) => mesh.geometry));
      let vertices = 0;
      let triangles = 0;
      const handles = new Set<string>();
      for (const mesh of pending) {
        const position = mesh.geometry.getAttribute('position');
        vertices += position?.count ?? 0;
        triangles += geometryTriangles(mesh.geometry);
        handles.add(mesh.handle.id);
      }
      const stats: ModelStats = {
        parts: this.parts.length,
        meshes: pending.length,
        vertices,
        triangles,
        materials: handles.size,
        bevelParts: this.bevelParts,
        fastenerCount: this.fastenerCount,
        detailKinds: Object.freeze([...this.detailKinds].sort()),
        bounds,
      };
      return this.host.createTemplate({
        name: this.name,
        preset: this.preset,
        quality: this.quality,
        meshes: pending.map((mesh) => ({ ...mesh })),
        stats,
      });
    } catch (error) {
      for (const mesh of pending) mesh.geometry.dispose();
      throw error;
    }
  }

  private qualityRank(): number {
    switch (this.quality) {
      case 'standard':
        return 1;
      case 'high':
        return 2;
      case 'ultra':
        return 3;
      case 'cinematic':
        return 4;
    }
  }

  private fastenerTemplate(kind: FastenerKind, radius: number, height: number): BufferGeometry {
    const parts: BufferGeometry[] = [];
    if (kind === 'rivet') {
      const dome = new SphereGeometry(radius * 1.15, 10 + this.qualityRank() * 2, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      dome.translate(0, height * 0.15, 0);
      parts.push(normalizeGeometry(dome));
    } else if (kind === 'nut') {
      const ring = new TorusGeometry(radius * 0.72, radius * 0.34, 6 + this.qualityRank(), 6);
      ring.rotateX(Math.PI / 2);
      parts.push(normalizeGeometry(ring));
    } else {
      const sides = kind === 'bolt' ? 6 : 12 + this.qualityRank() * 2;
      const body = new CylinderGeometry(radius, radius, height, sides);
      body.translate(0, height / 2, 0);
      parts.push(normalizeGeometry(body));
      if (kind === 'bolt') {
        const washer = new CylinderGeometry(radius * 1.25, radius * 1.25, height * 0.25, sides);
        washer.translate(0, height * 0.125, 0);
        parts.push(normalizeGeometry(washer));
      } else if (kind === 'screw') {
        const slotA = new BoxGeometry(radius * 1.25, height * 0.18, radius * 0.22);
        slotA.translate(0, height + height * 0.08, 0);
        const slotB = new BoxGeometry(radius * 0.22, height * 0.18, radius * 1.25);
        slotB.translate(0, height + height * 0.08, 0);
        parts.push(normalizeGeometry(slotA), normalizeGeometry(slotB));
      }
    }
    const merged = mergeDetailGeometries(parts);
    for (const part of parts) if (part !== merged) part.dispose();
    return merged;
  }
}

function finalizeGeometry(geometry: BufferGeometry): void {
  // Three.js only derives MikkTSpace tangents for indexed geometry. Merged parts are
  // non-indexed, so the renderer uses derivative-based tangent frames without warnings.
  if (geometry.index !== null && geometry.getAttribute('uv') !== undefined && geometry.getAttribute('normal') !== undefined) {
    geometry.computeTangents();
  }
}

function boundsOf(geometries: readonly BufferGeometry[]): ModelBounds {
  const min: [number, number, number] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  const max: [number, number, number] = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (const geometry of geometries) {
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    if (box === null) continue;
    min[0] = Math.min(min[0], box.min.x);
    min[1] = Math.min(min[1], box.min.y);
    min[2] = Math.min(min[2], box.min.z);
    max[0] = Math.max(max[0], box.max.x);
    max[1] = Math.max(max[1], box.max.y);
    max[2] = Math.max(max[2], box.max.z);
  }
  if (!Number.isFinite(min[0])) {
    return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0] };
  }
  return {
    min: [min[0], min[1], min[2]],
    max: [max[0], max[1], max[2]],
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
  };
}

export { QUALITY_PROFILES, MATERIAL_KEYS, readQuality };

/** Creates a builder and returns both the public handle and manager internals. */
export function createModelBuilder(
  host: ModelBuilderHost,
  options: {
    name?: string;
    quality?: QualityProfile;
    merge?: boolean;
    preset?: ModelPreset | null;
    palette?: unknown;
  },
): { builder: ModelBuilderImpl; id: string } {
  const config: ModelBuilderConfig = {
    name: options.name ?? createId('model'),
    quality: options.quality ?? 'high',
    merge: options.merge ?? true,
    preset: options.preset ?? null,
  };
  return { builder: new ModelBuilderImpl(host, config), id: config.name };
}
