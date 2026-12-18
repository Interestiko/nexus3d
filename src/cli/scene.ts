import { existsSync, readFileSync, statSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { resolvePipelineOptions } from '../pipeline/validation.js';
import type { SceneDocument, SceneValidationIssue, SceneValidationReport } from '../scene/document.js';
import { diagnostic, sceneIssueDiagnostic } from './diagnostics.js';
import type { CliDiagnostic } from './diagnostics.js';

/** Built-in scene templates available from `nexus3d generate scene`. */
export const SCENE_TEMPLATES = ['minimal', 'lit'] as const;
export type SceneTemplateName = (typeof SCENE_TEMPLATES)[number];

type Vec3Tuple = readonly [number, number, number];

/** Projection of one scene camera for inspection. */
export interface SceneInspectedCameraView {
  readonly id: string | null;
  readonly name: string | null;
  readonly fov: number | null;
  readonly near: number | null;
  readonly far: number | null;
  readonly position: Vec3Tuple | null;
  readonly lookAt: Vec3Tuple | null;
  readonly active: boolean;
}

/** Projection of one scene light for inspection. */
export interface SceneInspectedLightView {
  readonly id: string | null;
  readonly name: string | null;
  readonly type: string | null;
  readonly intensity: number | null;
  readonly color: string | number | null;
  readonly skyColor: string | number | null;
  readonly groundColor: string | number | null;
  readonly position: Vec3Tuple | null;
  readonly target: Vec3Tuple | null;
  readonly castShadow: boolean | null;
  readonly shadowMapSize: number | null;
}

/** Projection of one scene geometry object for inspection. */
export interface SceneInspectedObjectView {
  readonly id: string | null;
  readonly name: string | null;
  readonly geometry: Readonly<Record<string, string | number>>;
  readonly materialId: string | null;
  readonly materialName: string | null;
  readonly position: Vec3Tuple | null;
  readonly rotation: Vec3Tuple | null;
  readonly scale: Vec3Tuple | null;
  readonly castShadow: boolean | null;
  readonly receiveShadow: boolean | null;
  readonly visible: boolean | null;
  readonly lodGroups: readonly { readonly id: string | null; readonly name: string | null }[];
}

/** Projection of one LOD group for inspection. */
export interface SceneInspectedLodView {
  readonly id: string | null;
  readonly name: string | null;
  readonly levels: readonly {
    readonly distance: number | null;
    readonly objectId: string | null;
    readonly objectName: string | null;
  }[];
  readonly distanceScale: number | null;
  readonly hysteresis: number | null;
  readonly enabled: boolean | null;
}

/** Projection of one particle system for inspection. */
export interface SceneInspectedParticleView {
  readonly id: string | null;
  readonly name: string | null;
  readonly count: number | null;
  readonly position: Vec3Tuple | null;
  readonly blending: string | null;
  readonly enabled: boolean | null;
}

/** Projection of one asset instance for inspection. */
export interface SceneInspectedInstanceView {
  readonly id: string | null;
  readonly name: string | null;
  readonly assetId: string | null;
  readonly assetName: string | null;
  readonly assetUrl: string | null;
  readonly position: Vec3Tuple | null;
  readonly rotation: Vec3Tuple | null;
  readonly scale: Vec3Tuple | null;
  readonly visible: boolean | null;
  readonly animation: string | null;
}

/** Projection of a scene document's resources for inspection. */
export interface SceneInspectedResourcesView {
  readonly textures: readonly {
    readonly id: string | null;
    readonly name: string | null;
    readonly source: string | null;
    readonly width: number | null;
    readonly height: number | null;
    readonly url: string | null;
  }[];
  readonly materials: readonly {
    readonly id: string | null;
    readonly name: string | null;
    readonly kind: string | null;
    readonly type: string | null;
    readonly preset: string | null;
    readonly textureSlots: readonly string[];
  }[];
  readonly assets: readonly {
    readonly id: string | null;
    readonly name: string | null;
    readonly url: string | null;
    readonly format: string | null;
  }[];
}

/** Resource dependency edge derived from a scene document. */
export interface SceneInspectedDependency {
  readonly from: string;
  readonly to: string;
  readonly kind: 'material' | 'texture' | 'asset';
}

/** Read-only view of a scene document used by `nexus3d inspect scene`. */
export interface SceneInspectionView {
  readonly schemaVersion: number | null;
  readonly name: string | null;
  readonly background: string | number | null;
  readonly activeCameraId: string | null;
  readonly environment: {
    readonly preset: string | null;
    readonly textureId: string | null;
    readonly intensity: number | null;
    readonly rotation: number | null;
  } | null;
  readonly rendering: {
    readonly toneMapping: { readonly mode: string | null; readonly exposure: number | null };
    readonly quality: string | null;
    readonly enabledEffects: readonly string[];
    readonly activeFallbacks: readonly string[];
  };
  readonly counts: {
    readonly cameras: number;
    readonly lights: number;
    readonly objects: number;
    readonly particles: number;
    readonly lods: number;
    readonly instances: number;
    readonly textures: number;
    readonly materials: number;
    readonly assets: number;
  };
  readonly cameras: readonly SceneInspectedCameraView[];
  readonly lights: readonly SceneInspectedLightView[];
  readonly objects: readonly SceneInspectedObjectView[];
  readonly lods: readonly SceneInspectedLodView[];
  readonly particles: readonly SceneInspectedParticleView[];
  readonly instances: readonly SceneInspectedInstanceView[];
  readonly resources: SceneInspectedResourcesView;
  readonly dependencies: readonly SceneInspectedDependency[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

function recordList(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is Record<string, unknown> => isRecord(entry));
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function booleanOrNull(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function colorOrNull(value: unknown): string | number | null {
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

function vec3OrNull(value: unknown): Vec3Tuple | null {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const x = numberOrNull(value[0]);
  const y = numberOrNull(value[1]);
  const z = numberOrNull(value[2]);
  return x !== null && y !== null && z !== null ? [x, y, z] : null;
}

function arrayLength(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

/** Builds a safe inspection view from parsed scene document JSON. */
export function inspectSceneDocument(document: Record<string, unknown>): SceneInspectionView {
  const resourcesRecord = asRecord(document.resources);
  const textureRecords = recordList(resourcesRecord?.textures);
  const materialRecords = recordList(resourcesRecord?.materials);
  const assetRecords = recordList(resourcesRecord?.assets);

  const materialNames = new Map<string, string>();
  for (const material of materialRecords) {
    const id = stringOrNull(material.id);
    const name = stringOrNull(material.name);
    if (id !== null && name !== null) materialNames.set(id, name);
  }
  const assetInfo = new Map<string, { readonly name: string; readonly url: string }>();
  for (const asset of assetRecords) {
    const id = stringOrNull(asset.id);
    if (id !== null) {
      assetInfo.set(id, { name: stringOrNull(asset.name) ?? id, url: stringOrNull(asset.url) ?? '' });
    }
  }
  const objectNames = new Map<string, string>();
  for (const object of recordList(document.objects)) {
    const id = stringOrNull(object.id);
    const name = stringOrNull(object.name);
    if (id !== null && name !== null) objectNames.set(id, name);
  }

  const lodGroupsByObject = new Map<string, { readonly id: string | null; readonly name: string | null }[]>();
  const lods: SceneInspectedLodView[] = recordList(document.lods).map((lod) => {
    const lodId = stringOrNull(lod.id);
    const lodName = stringOrNull(lod.name);
    const levels = recordList(lod.levels).map((level) => {
      const objectId = stringOrNull(level.objectId);
      if (objectId !== null) {
        const memberships = lodGroupsByObject.get(objectId) ?? [];
        memberships.push({ id: lodId, name: lodName });
        lodGroupsByObject.set(objectId, memberships);
      }
      return {
        distance: numberOrNull(level.distance),
        objectId,
        objectName: objectId === null ? null : objectNames.get(objectId) ?? null,
      };
    });
    return {
      id: lodId,
      name: lodName,
      levels,
      distanceScale: numberOrNull(lod.distanceScale),
      hysteresis: numberOrNull(lod.hysteresis),
      enabled: booleanOrNull(lod.enabled),
    };
  });

  const activeCameraId = stringOrNull(document.activeCameraId);
  const cameras: SceneInspectedCameraView[] = recordList(document.cameras).map((camera) => {
    const id = stringOrNull(camera.id);
    return {
      id,
      name: stringOrNull(camera.name),
      fov: numberOrNull(camera.fov),
      near: numberOrNull(camera.near),
      far: numberOrNull(camera.far),
      position: vec3OrNull(camera.position),
      lookAt: vec3OrNull(camera.lookAt),
      active: id !== null && id === activeCameraId,
    };
  });

  const lights: SceneInspectedLightView[] = recordList(document.lights).map((light) => ({
    id: stringOrNull(light.id),
    name: stringOrNull(light.name),
    type: stringOrNull(light.type),
    intensity: numberOrNull(light.intensity),
    color: colorOrNull(light.color),
    skyColor: colorOrNull(light.skyColor),
    groundColor: colorOrNull(light.groundColor),
    position: vec3OrNull(light.position),
    target: vec3OrNull(light.target),
    castShadow: booleanOrNull(light.castShadow),
    shadowMapSize: numberOrNull(light.shadowMapSize),
  }));

  const objects: SceneInspectedObjectView[] = recordList(document.objects).map((object) => {
    const geometryRecord = asRecord(object.geometry);
    const geometry: Record<string, string | number> = {};
    if (geometryRecord !== null) {
      for (const key of ['type', 'width', 'height', 'depth', 'radius', 'widthSegments', 'heightSegments']) {
        const value = geometryRecord[key];
        if (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) {
          geometry[key] = value;
        }
      }
    }
    const id = stringOrNull(object.id);
    const materialId = stringOrNull(object.materialId);
    return {
      id,
      name: stringOrNull(object.name),
      geometry,
      materialId,
      materialName: materialId === null ? null : materialNames.get(materialId) ?? null,
      position: vec3OrNull(object.position),
      rotation: vec3OrNull(object.rotation),
      scale: vec3OrNull(object.scale),
      castShadow: booleanOrNull(object.castShadow),
      receiveShadow: booleanOrNull(object.receiveShadow),
      visible: booleanOrNull(object.visible),
      lodGroups: id === null ? [] : lodGroupsByObject.get(id) ?? [],
    };
  });

  const particles: SceneInspectedParticleView[] = recordList(document.particles).map((particles) => ({
    id: stringOrNull(particles.id),
    name: stringOrNull(particles.name),
    count: numberOrNull(particles.count),
    position: vec3OrNull(particles.position),
    blending: stringOrNull(particles.blending),
    enabled: booleanOrNull(particles.enabled),
  }));

  const instances: SceneInspectedInstanceView[] = recordList(document.instances).map((instance) => {
    const assetId = stringOrNull(instance.assetId);
    const asset = assetId === null ? undefined : assetInfo.get(assetId);
    return {
      id: stringOrNull(instance.id),
      name: stringOrNull(instance.name),
      assetId,
      assetName: asset?.name ?? null,
      assetUrl: asset?.url ?? null,
      position: vec3OrNull(instance.position),
      rotation: vec3OrNull(instance.rotation),
      scale: vec3OrNull(instance.scale),
      visible: booleanOrNull(instance.visible),
      animation: stringOrNull(instance.animation),
    };
  });

  const environmentRecord = asRecord(document.environment);
  const environment =
    environmentRecord === null
      ? null
      : {
          preset: stringOrNull(environmentRecord.preset),
          textureId: stringOrNull(environmentRecord.textureId),
          intensity: numberOrNull(environmentRecord.intensity),
          rotation: numberOrNull(environmentRecord.rotation),
        };

  const renderingRecord = asRecord(document.rendering);
  const toneMappingRecord = asRecord(renderingRecord?.toneMapping);
  const pipelineRecord = asRecord(renderingRecord?.pipeline);
  const enabledEffects: string[] = [];
  const activeFallbacks: string[] = [];
  if (pipelineRecord !== null) {
    for (const [key, value] of Object.entries(pipelineRecord)) {
      if (key === 'quality' || !isRecord(value)) continue;
      if (value.enabled === true) enabledEffects.push(key);
      if (value.fallback === true) activeFallbacks.push(key);
    }
  }

  const dependencies: SceneInspectedDependency[] = [];
  for (const object of recordList(document.objects)) {
    const from = stringOrNull(object.id);
    const to = stringOrNull(object.materialId);
    if (from !== null && to !== null) dependencies.push({ from, to, kind: 'material' });
  }
  for (const material of materialRecords) {
    const from = stringOrNull(material.id);
    const textures = asRecord(material.textures);
    if (from === null || textures === null) continue;
    for (const target of Object.values(textures)) {
      if (typeof target === 'string') {
        dependencies.push({ from, to: target, kind: 'texture' });
      }
    }
  }
  for (const instance of recordList(document.instances)) {
    const from = stringOrNull(instance.id);
    const to = stringOrNull(instance.assetId);
    if (from !== null && to !== null) dependencies.push({ from, to, kind: 'asset' });
  }
  if (environment?.textureId !== null && environment?.textureId !== undefined) {
    dependencies.push({ from: 'environment', to: environment.textureId, kind: 'texture' });
  }

  return {
    schemaVersion: numberOrNull(document.schemaVersion),
    name: stringOrNull(document.name),
    background: colorOrNull(document.background),
    activeCameraId,
    environment,
    rendering: {
      toneMapping: {
        mode: stringOrNull(toneMappingRecord?.mode),
        exposure: numberOrNull(toneMappingRecord?.exposure),
      },
      quality: stringOrNull(pipelineRecord?.quality),
      enabledEffects,
      activeFallbacks,
    },
    counts: {
      cameras: arrayLength(document.cameras),
      lights: arrayLength(document.lights),
      objects: arrayLength(document.objects),
      particles: arrayLength(document.particles),
      lods: arrayLength(document.lods),
      instances: arrayLength(document.instances),
      textures: arrayLength(resourcesRecord?.textures),
      materials: arrayLength(resourcesRecord?.materials),
      assets: arrayLength(resourcesRecord?.assets),
    },
    cameras,
    lights,
    objects,
    lods,
    particles,
    instances,
    resources: {
      textures: textureRecords.map((texture) => ({
        id: stringOrNull(texture.id),
        name: stringOrNull(texture.name),
        source: stringOrNull(texture.source),
        width: numberOrNull(texture.width),
        height: numberOrNull(texture.height),
        url: stringOrNull(texture.url),
      })),
      materials: materialRecords.map((material) => ({
        id: stringOrNull(material.id),
        name: stringOrNull(material.name),
        kind: stringOrNull(material.kind),
        type: stringOrNull(material.type),
        preset: stringOrNull(material.preset),
        textureSlots: Object.keys(asRecord(material.textures) ?? {}),
      })),
      assets: assetRecords.map((asset) => ({
        id: stringOrNull(asset.id),
        name: stringOrNull(asset.name),
        url: stringOrNull(asset.url),
        format: stringOrNull(asset.format),
      })),
    },
    dependencies,
  };
}

/** Result of reading a scene document from a file or stdin. */
export interface SceneReadResult {
  readonly ok: boolean;
  readonly raw: string;
  readonly label: string;
  readonly diagnostics: readonly CliDiagnostic[];
}

function sceneDisplayPath(projectRoot: string, file: string): string {
  const absolute = resolve(projectRoot, file);
  const rel = relative(projectRoot, absolute);
  if (rel.length === 0) return '.';
  if (rel.startsWith('..') || resolve(projectRoot, rel) !== absolute) {
    return absolute.split(sep).join('/');
  }
  return rel.split(sep).join('/');
}

/** Reads scene JSON from a file path or `-` for stdin. Never throws for file content. */
export function readSceneText(
  projectRoot: string,
  file: string,
  readStdin: () => string,
  allowStdin = true,
): SceneReadResult {
  if (file === '-' && allowStdin) {
    try {
      return { ok: true, raw: readStdin(), label: '<stdin>', diagnostics: [] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        raw: '',
        label: '<stdin>',
        diagnostics: [
          diagnostic('CLI_SCENE_UNREADABLE', `Cannot read scene JSON from stdin: ${message}`, {
            hint: 'Pipe a scene document into the command or pass a file path.',
          }),
        ],
      };
    }
  }
  const absolute = resolve(projectRoot, file);
  const label = sceneDisplayPath(projectRoot, file);
  if (!existsSync(absolute)) {
    return {
      ok: false,
      raw: '',
      label,
      diagnostics: [
        diagnostic('CLI_SCENE_NOT_FOUND', `Scene file "${file}" does not exist.`, {
          file: label,
          hint: 'Check the path or generate a template with "nexus3d generate scene <file>".',
        }),
      ],
    };
  }
  let isFile = false;
  try {
    isFile = statSync(absolute).isFile();
  } catch {
    isFile = false;
  }
  if (!isFile) {
    return {
      ok: false,
      raw: '',
      label,
      diagnostics: [
        diagnostic('CLI_SCENE_UNREADABLE', `Scene path "${file}" is not a file.`, {
          file: label,
          hint: 'Pass a JSON scene document file or "-" for stdin.',
        }),
      ],
    };
  }
  try {
    return { ok: true, raw: readFileSync(absolute, 'utf8'), label, diagnostics: [] };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      raw: '',
      label,
      diagnostics: [
        diagnostic('CLI_SCENE_UNREADABLE', `Cannot read scene file: ${message}`, {
          file: label,
          hint: 'Check file permissions.',
        }),
      ],
    };
  }
}

type SerializationModule = typeof import('../scene/serialization.js');
let serializationModule: Promise<SerializationModule> | null = null;

/** Error thrown when the bundled scene validator cannot load its Three.js peer. */
export class SceneValidatorUnavailableError extends Error {
  constructor(cause: unknown) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    super(`The bundled scene validator could not load its Three.js peer: ${detail}`);
    this.name = 'SceneValidatorUnavailableError';
  }
}

/** Loads the engine's scene validation implementation on demand. */
export async function loadSceneValidation(): Promise<SerializationModule> {
  try {
    serializationModule ??= import('../scene/serialization.js');
    return await serializationModule;
  } catch (error) {
    serializationModule = null;
    throw new SceneValidatorUnavailableError(error);
  }
}

/** Builds the CLI diagnostic for a scene validator load failure. */
export function sceneValidatorDiagnostic(error: unknown): CliDiagnostic {
  const message = error instanceof Error ? error.message : String(error);
  return diagnostic('CLI_SCENE_VALIDATOR_UNAVAILABLE', message, {
    file: 'package.json',
    hint: 'Install the required "three" peer dependency for this Nexus3D version, then run the command again.',
  });
}

/** Result of validating scene JSON text. */
export interface ValidatedSceneText {
  readonly report: SceneValidationReport;
  readonly document: Record<string, unknown> | null;
}

/** Validates scene JSON text with the engine's own scene document validator. */
export async function validateSceneText(raw: string): Promise<ValidatedSceneText> {
  let parsed: unknown;
  let parsedOk = false;
  try {
    parsed = JSON.parse(raw) as unknown;
    parsedOk = true;
  } catch {
    parsedOk = false;
  }
  const { validateSceneDocument } = await loadSceneValidation();
  const report = parsedOk ? validateSceneDocument(parsed) : validateSceneDocument(raw);
  const document = parsedOk && isRecord(parsed) ? parsed : null;
  return { report, document };
}

/** Converts a scene validation report into CLI diagnostics for one file label. */
export function sceneDiagnostics(label: string, issues: readonly SceneValidationIssue[]): readonly CliDiagnostic[] {
  return issues.map((issue) => sceneIssueDiagnostic(label, issue));
}

/** Creates one documented scene template using only supported scene document fields. */
export function createSceneTemplate(template: SceneTemplateName, name: string): SceneDocument {
  const rendering = {
    toneMapping: { mode: 'aces' as const, exposure: 1 },
    pipeline: resolvePipelineOptions(),
  };
  const base = {
    schemaVersion: 1 as const,
    name,
    background: '#101820',
    rendering,
    cameras: [
      {
        id: 'camera-1',
        name: 'Main Camera',
        fov: template === 'lit' ? 45 : 50,
        near: 0.1,
        far: 200,
        position: template === 'lit' ? ([4.5, 3, 6] as Vec3Tuple) : ([3, 2, 4] as Vec3Tuple),
        lookAt: template === 'lit' ? ([0, 0.8, 0] as Vec3Tuple) : ([0, 0.5, 0] as Vec3Tuple),
      },
    ],
    activeCameraId: 'camera-1',
    particles: [],
    lods: [],
    instances: [],
  };

  if (template === 'minimal') {
    return {
      ...base,
      environment: { preset: 'studio', textureId: null, intensity: 0.8, rotation: 0 },
      resources: {
        textures: [],
        materials: [
          {
            id: 'material-1',
            name: 'Floor Material',
            kind: 'builtin',
            type: 'standard',
            preset: null,
            options: { type: 'standard', color: '#2f3b4d', roughness: 0.85, metalness: 0.05 },
            textures: {},
          },
          {
            id: 'material-2',
            name: 'Cube Material',
            kind: 'builtin',
            type: 'standard',
            preset: null,
            options: { type: 'standard', color: '#4f8cff', roughness: 0.4, metalness: 0.15 },
            textures: {},
          },
        ],
        assets: [],
      },
      lights: [
        {
          id: 'light-1',
          name: 'Key Light',
          type: 'directional',
          intensity: 2,
          color: '#fff4e6',
          position: [4, 6, 3],
          target: [0, 0.5, 0],
          castShadow: true,
          shadowMapSize: 1024,
          shadowCameraSize: 12,
          shadowNear: 0.1,
          shadowFar: 40,
          shadowBias: -0.0005,
          shadowNormalBias: 0.02,
        },
        {
          id: 'light-2',
          name: 'Fill Light',
          type: 'hemisphere',
          intensity: 0.6,
          skyColor: '#bcd7ff',
          groundColor: '#1a2233',
        },
      ],
      objects: [
        {
          id: 'object-1',
          name: 'Floor',
          geometry: { type: 'plane', width: 8, height: 8 },
          materialId: 'material-1',
          position: [0, 0, 0],
          rotation: [-90, 0, 0],
          scale: [1, 1, 1],
          castShadow: false,
          receiveShadow: true,
          visible: true,
        },
        {
          id: 'object-2',
          name: 'Cube',
          geometry: { type: 'box', width: 1.5, height: 1.5, depth: 1.5 },
          materialId: 'material-2',
          position: [0, 0.75, 0],
          rotation: [0, 30, 0],
          scale: [1, 1, 1],
          castShadow: true,
          receiveShadow: true,
          visible: true,
        },
      ],
    };
  }

  return {
    ...base,
    environment: { preset: 'studio', textureId: null, intensity: 0.9, rotation: 20 },
    resources: {
      textures: [],
      materials: [
        {
          id: 'material-1',
          name: 'Rough Stone Floor',
          kind: 'builtin',
          type: 'standard',
          preset: 'rough-stone',
          options: { preset: 'rough-stone' },
          textures: {},
        },
        {
          id: 'material-2',
          name: 'Rusty Metal Cube',
          kind: 'builtin',
          type: 'standard',
          preset: 'rusty-metal',
          options: { preset: 'rusty-metal' },
          textures: {},
        },
        {
          id: 'material-3',
          name: 'Polished Glass Sphere',
          kind: 'builtin',
          type: 'physical',
          preset: 'polished-glass',
          options: { preset: 'polished-glass' },
          textures: {},
        },
      ],
      assets: [],
    },
    lights: [
      {
        id: 'light-1',
        name: 'Key Light',
        type: 'directional',
        intensity: 2.4,
        color: '#fff4e6',
        position: [5, 8, 4],
        target: [0, 0.8, 0],
        castShadow: true,
        shadowMapSize: 1024,
        shadowCameraSize: 14,
        shadowNear: 0.1,
        shadowFar: 50,
        shadowBias: -0.0005,
        shadowNormalBias: 0.02,
      },
      {
        id: 'light-2',
        name: 'Fill Light',
        type: 'hemisphere',
        intensity: 0.5,
        skyColor: '#bcd7ff',
        groundColor: '#1a2233',
      },
    ],
    objects: [
      {
        id: 'object-1',
        name: 'Floor',
        geometry: { type: 'plane', width: 12, height: 12 },
        materialId: 'material-1',
        position: [0, 0, 0],
        rotation: [-90, 0, 0],
        scale: [1, 1, 1],
        castShadow: false,
        receiveShadow: true,
        visible: true,
      },
      {
        id: 'object-2',
        name: 'Cube',
        geometry: { type: 'box', width: 1.6, height: 1.6, depth: 1.6 },
        materialId: 'material-2',
        position: [0, 0.8, 0],
        rotation: [0, 25, 0],
        scale: [1, 1, 1],
        castShadow: true,
        receiveShadow: true,
        visible: true,
      },
      {
        id: 'object-3',
        name: 'Glass Sphere',
        geometry: { type: 'sphere', radius: 0.7 },
        materialId: 'material-3',
        position: [-1.8, 0.7, 0.6],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        castShadow: true,
        receiveShadow: true,
        visible: true,
      },
    ],
  };
}

/** Serializes a scene document with stable two-space indentation and a trailing newline. */
export function serializeSceneDocument(document: SceneDocument): string {
  return `${JSON.stringify(document, null, 2)}\n`;
}
