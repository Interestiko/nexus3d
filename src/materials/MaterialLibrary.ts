import {
  AmbientLight,
  Mesh,
  PerspectiveCamera,
  Scene as ThreeScene,
  SphereGeometry,
} from 'three';
import type { Material } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { NexusError, isNexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import { assertRecord, invalid, readOptionalString } from '../core/readers.js';
import type { Backend } from '../core/types.js';
import { MaterialHandle, isMaterialHandle } from './MaterialHandle.js';
import { MATERIAL_PRESET_CATALOG } from './presets.js';
import { createNativeMaterial } from './materialFactory.js';
import { layeredBaseOptions, resolveLayeredMaterialOptions } from './layered.js';
import type { LayeredMaterialOptions } from './layered.js';
import type { NexusSurface, SurfaceOptions } from '../textures/surfaceTypes.js';
import type { TextureHandle } from '../textures/TextureHandle.js';
import type {
  CustomMaterialOptions,
  MaterialCompileReport,
  MaterialCompileResult,
  MaterialLibraryApi,
  MaterialLibrarySnapshot,
  MaterialOptions,
  MaterialPresetInfo,
  MaterialValidationIssue,
  MaterialValidationIssueCode,
  MaterialValidationReport,
  NexusMaterial,
} from './types.js';
import {
  SUPPORTED_CUSTOM_MATERIAL_TYPES,
  serializeMaterialOptions,
  validateMaterialOptions,
} from './validation.js';
import type { ResolvedMaterialOptions } from './validation.js';

/** Active scene context used when compiling probe materials. */
export interface MaterialCompileContext {
  scene: ThreeScene | null;
  camera: PerspectiveCamera | null;
}

const MATERIAL_MAP_FIELDS = [
  'map',
  'normalMap',
  'bumpMap',
  'heightMap',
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
] as const;

function materialValidationIssue(error: unknown): MaterialValidationIssue {
  if (isNexusError(error)) {
    const path = error.path ?? 'material';
    let code: MaterialValidationIssueCode = 'invalid-value';
    if (error.code === 'DISPOSED') {
      code = 'disposed-resource';
    } else if (error.code === 'UNKNOWN_TEXTURE') {
      code = 'invalid-texture';
    } else if (error.code === 'INVALID_OPTION') {
      const field = path.slice(path.lastIndexOf('.') + 1);
      if (
        (MATERIAL_MAP_FIELDS as readonly string[]).includes(field) &&
        error.message.toLowerCase().includes('texture')
      ) {
        code = 'invalid-texture';
      } else if (
        error.message.includes('needs a physical material') ||
        error.message.includes('needs a subsurface material')
      ) {
        code = 'unsupported-feature';
      }
    }
    return {
      severity: 'error',
      code,
      path,
      message: error.message,
      ...(error.hint !== undefined ? { hint: error.hint } : {}),
    };
  }
  return {
    severity: 'error',
    code: 'invalid-value',
    path: 'material',
    message: error instanceof Error ? error.message : 'Material options are invalid.',
    hint: 'Pass valid material options or a preset name.',
  };
}

/** Owns built-in and custom materials, the material cache, and compile results. */
export class MaterialLibrary implements MaterialLibraryApi {
  private readonly renderer: WebGPURenderer;
  private readonly backend: Backend;
  private readonly getContext: () => MaterialCompileContext;
  private readonly isEngineDisposed: () => boolean;
  private readonly handles: MaterialHandle[] = [];
  private readonly byId = new Map<string, MaterialHandle>();
  private readonly byCacheKey = new Map<string, MaterialHandle>();
  private readonly customByMaterial = new Map<Material, MaterialHandle>();
  private readonly disposedCustomIds = new Set<string>();
  private readonly compileCache = new Map<
    string,
    Omit<MaterialCompileResult, 'cached'> & { version: number }
  >();
  private readonly isTextureOwned: ((texture: TextureHandle) => boolean) | null;
  private readonly onCompileWarning: ((result: MaterialCompileResult) => void) | null;
  private readonly onCompileError: ((error: NexusError) => void) | null;
  private readonly createSurface: ((options: SurfaceOptions) => NexusSurface) | null;
  private readonly probeGeometry = new SphereGeometry(0.5, 8, 4);
  private readonly probeCamera = new PerspectiveCamera(50, 1, 0.1, 10);
  private cacheHits = 0;
  private compileCacheHits = 0;
  private disposedFlag = false;

  constructor(
    renderer: WebGPURenderer,
    backend: Backend,
    getContext: () => MaterialCompileContext,
    isEngineDisposed: () => boolean,
    isTextureOwned: ((texture: TextureHandle) => boolean) | null = null,
    onCompileWarning: ((result: MaterialCompileResult) => void) | null = null,
    onCompileError: ((error: NexusError) => void) | null = null,
    createSurface: ((options: SurfaceOptions) => NexusSurface) | null = null,
  ) {
    this.renderer = renderer;
    this.backend = backend;
    this.getContext = getContext;
    this.isEngineDisposed = isEngineDisposed;
    this.isTextureOwned = isTextureOwned;
    this.onCompileWarning = onCompileWarning;
    this.onCompileError = onCompileError;
    this.createSurface = createSurface;
    this.probeCamera.position.set(0, 0, 3);
    this.probeCamera.lookAt(0, 0, 0);
  }

  /** @internal Validates that resolved material textures belong to this engine. */
  validateResolvedMaterial(resolved: ResolvedMaterialOptions, path = 'material'): void {
    this.assertAlive();
    this.assertResolvedTexturesOwned(resolved, path);
  }

  /** @internal Checks that a texture belongs to the engine that owns this library. */
  assertTextureOwned(texture: TextureHandle, path = 'texture'): void {
    if (this.isTextureOwned !== null && !this.isTextureOwned(texture)) {
      throw new NexusError('UNKNOWN_TEXTURE', `Texture "${texture.name}" does not belong to this engine.`, {
        path,
        hint: 'Use a texture returned by nexus.textures.create() or nexus.textures.load() from the same engine.',
      });
    }
  }

  create(options: MaterialOptions = {}): NexusMaterial {
    this.assertAlive();
    const resolved = validateMaterialOptions(options, 'material');
    return this.createFromResolved(resolved);
  }

  createLayered(options: LayeredMaterialOptions): NexusMaterial {
    this.assertAlive();
    if (this.createSurface === null) {
      throw invalid(
        'material.layered',
        'Layered materials need the engine texture library.',
        'Create the material with nexus.materials.createLayered() on an engine instance.',
      );
    }
    const resolved = resolveLayeredMaterialOptions(options);
    const surface = this.createSurface({
      type: resolved.surface,
      ...(resolved.base.name !== undefined ? { name: `${resolved.base.name} maps` } : {}),
      width: resolved.size,
      height: resolved.size,
      seed: resolved.seed,
      repeat: resolved.repeat,
      detail: resolved.detail,
      variant: resolved.variant,
      direction: resolved.direction,
      layers: resolved.layers,
    });
    try {
      return this.create({
        ...layeredBaseOptions(resolved),
        map: surface.map,
        normalMap: surface.normalMap,
        normalScale: [resolved.normalStrength, resolved.normalStrength],
        roughnessMap: surface.roughnessMap,
        metalnessMap: surface.metalnessMap,
        aoMap: surface.aoMap,
        aoMapIntensity: 1,
        heightMap: surface.heightMap,
        parallaxScale: resolved.parallaxScale,
      });
    } catch (error) {
      surface.dispose();
      throw error;
    }
  }

  presets(): readonly MaterialPresetInfo[] {
    return MATERIAL_PRESET_CATALOG.map((info) => ({ ...info, tags: info.tags.slice() }));
  }

  validate(options: MaterialOptions = {}): MaterialValidationReport {
    try {
      const resolved = validateMaterialOptions(options, 'material');
      this.assertResolvedTexturesOwned(resolved, 'material');
      return { valid: true, issues: [] };
    } catch (error) {
      return { valid: false, issues: [materialValidationIssue(error)] };
    }
  }

  /** @internal Creates or reuses a built-in material from validated options. */
  createFromResolved(
    resolved: ResolvedMaterialOptions,
    path = 'material',
    created?: MaterialHandle[],
  ): MaterialHandle {
    this.assertAlive();
    this.assertResolvedTexturesOwned(resolved, path);
    const key = serializeMaterialOptions(resolved);
    const existing = this.byCacheKey.get(key);
    if (existing !== undefined) {
      this.cacheHits += 1;
      return existing;
    }

    const id = createId('material');
    const nativeMaterial = createNativeMaterial(resolved);
    const name = resolved.name ?? id;
    nativeMaterial.name = name;
    const handle = new MaterialHandle(
      id,
      name,
      resolved.type,
      resolved.preset ?? null,
      false,
      nativeMaterial,
      resolved,
    );
    this.handles.push(handle);
    this.byId.set(id, handle);
    this.byCacheKey.set(key, handle);
    created?.push(handle);
    return handle;
  }

  /** @internal Removes and disposes a material created during a failed operation. */
  discard(handle: MaterialHandle): void {
    if (handle.disposed) return;
    const index = this.handles.indexOf(handle);
    if (index >= 0) this.handles.splice(index, 1);
    this.byId.delete(handle.id);
    for (const [key, existing] of [...this.byCacheKey]) {
      if (existing === handle) this.byCacheKey.delete(key);
    }
    for (const key of [...this.compileCache.keys()]) {
      if (key.endsWith(`:${handle.id}`)) this.compileCache.delete(key);
    }
    try {
      handle.nativeMaterial.dispose();
    } finally {
      handle.markDisposed();
    }
  }

  createCustom(material: Material, options: CustomMaterialOptions = {}): NexusMaterial {
    this.assertAlive();
    if (
      material === null ||
      typeof material !== 'object' ||
      (material as { isMaterial?: unknown }).isMaterial !== true
    ) {
      throw invalid(
        'material',
        'material must be a Three.js material for createCustom().',
        'Pass a material such as MeshStandardMaterial or a TSL NodeMaterial.',
      );
    }
    const record = options === undefined ? {} : assertRecord(options, 'material');
    const requestedName = readOptionalString(record.name, 'material.name');

    const existing = this.customByMaterial.get(material);
    if (existing !== undefined) {
      this.cacheHits += 1;
      return existing;
    }

    const id = createId('material');
    const materialName =
      typeof material.name === 'string' && material.name.length > 0 ? material.name : undefined;
    const name = requestedName ?? materialName ?? id;
    material.name = name;
    const handle = new MaterialHandle(id, name, 'custom', null, true, material, null);
    this.handles.push(handle);
    this.byId.set(id, handle);
    this.customByMaterial.set(material, handle);
    return handle;
  }

  /** @internal Validates that a handle belongs to this live library. */
  requireHandle(value: NexusMaterial, path = 'material'): MaterialHandle {
    if (!isMaterialHandle(value)) {
      throw invalid(
        path,
        `${path} must be a material handle.`,
        'Use a handle returned by nx.materials.create() or nx.materials.createCustom().',
      );
    }
    if (this.byId.get(value.id) !== value) {
      throw new NexusError('UNKNOWN_MATERIAL', 'The material does not belong to this engine.', {
        path,
        hint: 'Use a material returned by nexus.materials.create() or createCustom().',
      });
    }
    if (value.disposed) {
      throw new NexusError('DISPOSED', `Material "${value.name}" is disposed.`, {
        path,
        hint: 'Create a new material with nexus.materials.create().',
      });
    }
    return value;
  }

  /** Releases one custom material handle and its Three.js material. */
  disposeCustom(handle: NexusMaterial): void {
    this.assertAlive();
    if (!isMaterialHandle(handle)) {
      throw invalid(
        'material',
        'material must be a custom material handle for disposeCustom().',
        'Pass a handle returned by nx.materials.createCustom().',
      );
    }
    if (!handle.custom) {
      throw invalid(
        'material',
        'material must be a custom material handle for disposeCustom().',
        'Pass a handle returned by nx.materials.createCustom(). Built-in materials are owned by the engine.',
      );
    }
    if (handle.disposed) {
      if (this.disposedCustomIds.has(handle.id)) return;
      throw new NexusError('UNKNOWN_MATERIAL', 'The material does not belong to this engine.', {
        path: 'material',
        hint: 'Dispose only custom material handles created by this engine.',
      });
    }
    if (this.byId.get(handle.id) !== handle) {
      throw new NexusError('UNKNOWN_MATERIAL', 'The material does not belong to this engine.', {
        path: 'material',
        hint: 'Dispose only custom material handles created by this engine.',
      });
    }
    const index = this.handles.indexOf(handle);
    if (index >= 0) this.handles.splice(index, 1);
    this.byId.delete(handle.id);
    this.customByMaterial.delete(handle.nativeMaterial);
    for (const key of [...this.compileCache.keys()]) {
      if (key.endsWith(`:${handle.id}`)) this.compileCache.delete(key);
    }
    try {
      handle.nativeMaterial.dispose();
    } finally {
      handle.markDisposed();
      this.disposedCustomIds.add(handle.id);
    }
  }

  list(): readonly NexusMaterial[] {
    return this.handles.slice();
  }

  snapshot(): MaterialLibrarySnapshot {
    const live = this.handles.filter((handle) => !handle.disposed);
    let compiled = 0;
    let unsupported = 0;
    for (const result of this.compileCache.values()) {
      if (result.status === 'compiled') compiled += 1;
      else unsupported += 1;
    }
    return {
      materials: live.length,
      builtIn: live.filter((handle) => !handle.custom).length,
      custom: live.filter((handle) => handle.custom).length,
      cacheHits: this.cacheHits,
      shaderCache: {
        backend: this.backend,
        entries: this.compileCache.size,
        compiled,
        unsupported,
        hits: this.compileCacheHits,
      },
    };
  }

  async compile(target?: NexusMaterial | readonly NexusMaterial[]): Promise<MaterialCompileReport> {
    this.assertAlive();
    const targets = this.selectCompileTargets(target);
    const results: MaterialCompileResult[] = [];
    for (const handle of targets) {
      results.push(await this.compileHandle(handle));
    }
    return {
      backend: this.backend,
      results,
      compiled: results.filter((result) => result.status === 'compiled').length,
      unsupported: results.filter((result) => result.status === 'unsupported').length,
    };
  }

  /** @internal Disposes every material and reports failures. */
  disposeAll(): NexusError[] {
    if (this.disposedFlag) return [];
    this.disposedFlag = true;
    const errors: NexusError[] = [];
    for (const handle of this.handles) {
      if (handle.disposed) continue;
      try {
        handle.nativeMaterial.dispose();
      } catch (cause) {
        errors.push(
          new NexusError('RESOURCE_DISPOSE_FAILED', `Material "${handle.name}" could not be disposed.`, {
            cause,
            hint: 'Check the material state for errors.',
          }),
        );
      }
      handle.markDisposed();
    }
    this.probeGeometry.dispose();
    this.handles.length = 0;
    this.byId.clear();
    this.byCacheKey.clear();
    this.customByMaterial.clear();
    this.disposedCustomIds.clear();
    this.compileCache.clear();
    this.cacheHits = 0;
    this.compileCacheHits = 0;
    return errors;
  }

  private selectCompileTargets(
    target?: NexusMaterial | readonly NexusMaterial[],
  ): MaterialHandle[] {
    if (target === undefined) {
      return this.handles.filter((handle) => !handle.disposed);
    }
    const items: readonly NexusMaterial[] = Array.isArray(target) ? target : [target as NexusMaterial];
    const seen = new Set<string>();
    const handles: MaterialHandle[] = [];
    for (const item of items) {
      const handle = this.requireHandle(item, 'material');
      if (!seen.has(handle.id)) {
        seen.add(handle.id);
        handles.push(handle);
      }
    }
    return handles;
  }

  private async compileHandle(handle: MaterialHandle): Promise<MaterialCompileResult> {
    this.assertAlive();
    this.assertHandleAlive(handle);
    const cacheKey = `${this.backend}:${handle.id}`;
    const version = this.getCompileVersion(handle);
    const cached = this.compileCache.get(cacheKey);
    if (cached !== undefined && cached.version === version) {
      this.compileCacheHits += 1;
      const { version: _version, ...result } = cached;
      return { ...result, cached: true };
    }

    const limit = this.getUnsupportedLimit(handle);
    let result: Omit<MaterialCompileResult, 'cached'>;
    if (limit !== null) {
      result = {
        materialId: handle.id,
        name: handle.name,
        type: handle.type,
        backend: this.backend,
        status: 'unsupported',
        limit,
      };
    } else {
      await this.compileWithRenderer(handle);
      this.assertAlive();
      this.assertHandleAlive(handle);
      result = {
        materialId: handle.id,
        name: handle.name,
        type: handle.type,
        backend: this.backend,
        status: 'compiled',
      };
    }
    this.compileCache.set(cacheKey, { ...result, version });
    const fresh: MaterialCompileResult = { ...result, cached: false };
    if (fresh.status === 'unsupported') {
      this.onCompileWarning?.(fresh);
    }
    return fresh;
  }

  private getCompileVersion(handle: MaterialHandle): number {
    if (!handle.custom) return 0;
    const version = (handle.nativeMaterial as Material & { version?: unknown }).version;
    return typeof version === 'number' && Number.isFinite(version) ? version : 0;
  }

  private assertResolvedTexturesOwned(resolved: ResolvedMaterialOptions, path: string): void {
    for (const field of MATERIAL_MAP_FIELDS) {
      const texture = resolved[field];
      if (texture !== undefined) {
        this.assertTextureOwned(texture, `${path}.${field}`);
      }
    }
  }

  private getUnsupportedLimit(handle: MaterialHandle): string | null {
    const material = handle.nativeMaterial as Material & { isNodeMaterial?: boolean };
    if (material.isNodeMaterial === true) return null;
    if (SUPPORTED_CUSTOM_MATERIAL_TYPES.includes(material.type)) return null;
    const type = material.type.length > 0 ? material.type : 'custom';
    return (
      `The ${type} material is not supported on the ${this.backend} backend. ` +
      'WebGPURenderer compiles node materials on both backends. Use a TSL NodeMaterial ' +
      'such as MeshStandardNodeMaterial, or a supported Three.js material such as MeshStandardMaterial.'
    );
  }

  private async compileWithRenderer(handle: MaterialHandle): Promise<void> {
    const context = this.getContext();
    const probeScene = new ThreeScene();
    let addedProbeLight = false;
    if (context.scene !== null) {
      probeScene.environment = context.scene.environment;
      probeScene.environmentIntensity = context.scene.environmentIntensity;
      probeScene.environmentRotation.copy(context.scene.environmentRotation);
    } else {
      probeScene.add(new AmbientLight('#ffffff', 0.5));
      addedProbeLight = true;
    }

    const probeMesh = new Mesh(this.probeGeometry, handle.nativeMaterial);
    probeMesh.castShadow = false;
    probeMesh.receiveShadow = true;
    probeScene.add(probeMesh);
    const camera = context.camera ?? this.probeCamera;
    const targetScene = context.scene ?? probeScene;

    try {
      await this.renderer.compileAsync(probeScene, camera, targetScene);
    } catch (cause) {
      if (this.isEngineDisposed() || this.disposedFlag) {
        throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
          hint: 'Create a new instance with createNexus().',
        });
      }
      if (handle.disposed) {
        throw new NexusError('DISPOSED', `Material "${handle.name}" is disposed.`, {
          path: 'material',
          hint: 'Create a new material with nexus.materials.create().',
        });
      }
      const error = new NexusError(
        'MATERIAL_COMPILE_FAILED',
        `Material "${handle.name}" (${handle.id}) failed to compile on the ${this.backend} backend.`,
        {
          path: 'material',
          hint: 'Check the material settings, textures, and browser console for shader errors.',
          cause,
        },
      );
      this.onCompileError?.(error);
      throw error;
    } finally {
      probeScene.remove(probeMesh);
      if (addedProbeLight) {
        probeScene.clear();
      } else {
        probeScene.environment = null;
      }
    }
  }

  private assertAlive(): void {
    if (this.isEngineDisposed() || this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
  }

  private assertHandleAlive(handle: MaterialHandle): void {
    if (handle.disposed) {
      throw new NexusError('DISPOSED', `Material "${handle.name}" is disposed.`, {
        path: 'material',
        hint: 'Create a new material with nexus.materials.create().',
      });
    }
  }
}
