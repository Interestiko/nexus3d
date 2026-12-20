import { Group, MathUtils } from 'three';
import type { AnimationClip, BufferGeometry, Material, Object3D, Texture } from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { NexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import type { MaterialLibrary } from '../materials/MaterialLibrary.js';
import type { NexusMaterial } from '../materials/types.js';
import type { Scene } from '../scene/Scene.js';
import { AssetInstance } from './AssetInstance.js';
import type { AssetFormat, AssetImportWarning, AssetStats, NexusAssetInstance } from './types.js';
import type { ResolvedAssetInstantiateOptions } from './validation.js';

export interface AssetTemplateContext {
  readonly materialLibrary: MaterialLibrary;
  onTemplateDisposed(template: AssetTemplate): void;
  onInstanceCreated(instance: AssetInstance): void;
  onInstanceDisposed(instance: AssetInstance): void;
  isManagerDisposed(): boolean;
}

export interface AssetTemplateInfo {
  readonly format: AssetFormat;
  readonly bytes: number;
  readonly url: string;
  readonly name: string;
  readonly extensionsUsed?: readonly string[];
  readonly extensionsRequired?: readonly string[];
  readonly warnings?: readonly AssetImportWarning[];
}

interface NativeResourceSet {
  readonly geometries: Set<BufferGeometry>;
  readonly materials: Set<Material>;
  readonly textures: Set<Texture>;
}

function isMaterialLike(value: unknown): value is Material {
  return value !== null && typeof value === 'object' && (value as { isMaterial?: unknown }).isMaterial === true;
}

function isTextureLike(value: unknown): value is Texture {
  return value !== null && typeof value === 'object' && (value as { isTexture?: unknown }).isTexture === true;
}

function isGeometryLike(value: unknown): value is BufferGeometry {
  return (
    value !== null &&
    typeof value === 'object' &&
    (value as { isBufferGeometry?: unknown }).isBufferGeometry === true
  );
}

function isCompressedTexture(texture: Texture): boolean {
  const candidate = texture as Texture & {
    isCompressedTexture?: boolean;
    isCompressedArrayTexture?: boolean;
    isCompressedCubeTexture?: boolean;
  };
  return (
    candidate.isCompressedTexture === true ||
    candidate.isCompressedArrayTexture === true ||
    candidate.isCompressedCubeTexture === true
  );
}

function collectTexturesFromMaterials(materials: Iterable<Material>, textures: Set<Texture>): void {
  for (const material of materials) {
    const record = material as unknown as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      const value = record[key];
      if (isTextureLike(value)) textures.add(value);
    }
  }
}

/** Collects every native geometry, material, and texture created by a GLTFLoader parse. */
export function collectGltfResources(gltf: {
  scene?: Object3D;
  scenes?: Object3D[];
  parser?: unknown;
}): NativeResourceSet {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();

  const addObject = (object: Object3D): void => {
    const candidate = object as Object3D & { geometry?: unknown; material?: unknown };
    if (isGeometryLike(candidate.geometry)) geometries.add(candidate.geometry);
    if (Array.isArray(candidate.material)) {
      for (const entry of candidate.material) {
        if (isMaterialLike(entry)) materials.add(entry);
      }
    } else if (isMaterialLike(candidate.material)) {
      materials.add(candidate.material);
    }
  };

  const roots: Object3D[] = [];
  if (gltf.scene !== undefined) roots.push(gltf.scene);
  if (Array.isArray(gltf.scenes)) {
    for (const scene of gltf.scenes) roots.push(scene);
  }
  for (const root of roots) root.traverse(addObject);

  const parser = gltf.parser as { associations?: Map<unknown, unknown> } | undefined;
  if (parser?.associations instanceof Map) {
    for (const key of parser.associations.keys()) {
      if (isTextureLike(key)) textures.add(key);
      if (isMaterialLike(key)) materials.add(key);
      if (key !== null && typeof key === 'object') addObject(key as Object3D);
    }
  }
  collectTexturesFromMaterials(materials, textures);
  return { geometries, materials, textures };
}

function disposeNativeMaterials(materials: Iterable<Material>): void {
  for (const material of materials) {
    try {
      material.dispose();
    } catch {
      // Continue disposing the remaining resources.
    }
  }
}

function disposeNativeGeometryAndTextures(resources: NativeResourceSet): void {
  for (const geometry of resources.geometries) {
    try {
      geometry.dispose();
    } catch {
      // Continue disposing the remaining resources.
    }
  }
  for (const texture of resources.textures) {
    try {
      texture.dispose();
    } catch {
      // Continue disposing the remaining resources.
    }
    const image = texture.image as { close?: () => void } | null | undefined;
    if (image !== null && image !== undefined && typeof image.close === 'function') {
      try {
        image.close();
      } catch {
        // The image bitmap may already be closed.
      }
    }
  }
}

/** Disposes resources from a parse that failed before a template was built. */
export function disposeGltfResources(gltf: {
  scene?: Object3D;
  scenes?: Object3D[];
  parser?: unknown;
}): void {
  const resources = collectGltfResources(gltf);
  disposeNativeMaterials(resources.materials);
  disposeNativeGeometryAndTextures(resources);
}

function countTriangles(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position');
  const count = geometry.index !== null ? geometry.index.count : position !== undefined ? position.count : 0;
  return Math.floor(count / 3);
}

function wrapDisposeError(message: string, cause: unknown): NexusError {
  return new NexusError('RESOURCE_DISPOSE_FAILED', message, {
    cause,
    hint: 'Check the asset resources for errors.',
  });
}

/** Owns the parsed scene, geometries, materials, textures, and clips shared by asset instances. */
export class AssetTemplate {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly format: AssetFormat;
  readonly materials: readonly NexusMaterial[];
  readonly animations: readonly AnimationClip[];
  readonly animationNames: readonly string[];
  readonly extensionsUsed: readonly string[];
  readonly extensionsRequired: readonly string[];
  readonly warnings: readonly AssetImportWarning[];
  readonly root: Group;
  private readonly geometries: Set<BufferGeometry>;
  private readonly textures: Set<Texture>;
  private readonly passiveMaterials: Set<Material>;
  private readonly materialHandles: NexusMaterial[];
  private readonly context: AssetTemplateContext;
  private statsValue: AssetStats;
  private leaseCount = 0;
  private instanceCount = 0;
  private disposedFlag = false;

  private constructor(
    root: Group,
    materials: readonly NexusMaterial[],
    geometries: Set<BufferGeometry>,
    textures: Set<Texture>,
    passiveMaterials: Set<Material>,
    animations: readonly AnimationClip[],
    animationNames: readonly string[],
    stats: AssetStats,
    info: AssetTemplateInfo,
    context: AssetTemplateContext,
  ) {
    this.id = createId('asset');
    this.name = info.name;
    this.url = info.url;
    this.format = info.format;
    this.root = root;
    this.materials = materials;
    this.materialHandles = [...materials];
    this.geometries = geometries;
    this.textures = textures;
    this.passiveMaterials = passiveMaterials;
    this.animations = animations;
    this.animationNames = animationNames;
    this.extensionsUsed = Object.freeze([...(info.extensionsUsed ?? [])]);
    this.extensionsRequired = Object.freeze([...(info.extensionsRequired ?? [])]);
    this.warnings = Object.freeze((info.warnings ?? []).map((warning) => ({ ...warning })));
    this.statsValue = stats;
    this.context = context;
  }

  /** Current static statistics for the template hierarchy. */
  get stats(): AssetStats {
    return this.statsValue;
  }

  /** @internal Returns a copy of the geometry set owned by this template. */
  geometryList(): readonly BufferGeometry[] {
    return [...this.geometries];
  }

  /** @internal Registers a geometry created by an in-place template optimization. */
  registerGeometry(geometry: BufferGeometry): void {
    this.geometries.add(geometry);
  }

  /** @internal Recomputes statistics from the current template hierarchy. LOD groups count only their first level. */
  refreshStats(): AssetStats {
    let nodes = 0;
    let meshes = 0;
    let triangles = 0;
    const activeGeometries = new Set<BufferGeometry>();
    const activeMaterials = new Set<Material>();
    const visit = (object: Object3D): void => {
      nodes += 1;
      const candidate = object as Object3D & {
        isMesh?: boolean;
        geometry?: unknown;
        material?: unknown;
        isLOD?: boolean;
        levels?: Array<{ object?: Object3D }>;
      };
      if (isGeometryLike(candidate.geometry)) activeGeometries.add(candidate.geometry);
      if (candidate.isMesh === true) {
        meshes += 1;
        if (isGeometryLike(candidate.geometry)) triangles += countTriangles(candidate.geometry);
      }
      if (Array.isArray(candidate.material)) {
        for (const entry of candidate.material) if (isMaterialLike(entry)) activeMaterials.add(entry);
      } else if (isMaterialLike(candidate.material)) {
        activeMaterials.add(candidate.material);
      }
      if (candidate.isLOD === true && Array.isArray(candidate.levels) && candidate.levels.length > 0) {
        const first = candidate.levels[0]?.object;
        if (first !== undefined) visit(first);
        return;
      }
      for (const child of object.children) visit(child);
    };
    visit(this.root);
    const activeTextures = new Set<Texture>();
    collectTexturesFromMaterials(activeMaterials, activeTextures);
    let compressedTextures = 0;
    for (const texture of activeTextures) {
      if (isCompressedTexture(texture)) compressedTextures += 1;
    }
    this.statsValue = Object.freeze({
      ...this.statsValue,
      nodes,
      meshes,
      geometries: activeGeometries.size,
      materials: activeMaterials.size,
      textures: activeTextures.size,
      compressedTextures,
      triangles,
    });
    return this.statsValue;
  }

  static create(
    root: Group,
    resources: NativeResourceSet,
    animations: readonly AnimationClip[],
    info: AssetTemplateInfo,
    context: AssetTemplateContext,
  ): AssetTemplate {
    const animationNames = animations.map((clip, index) =>
      typeof clip.name === 'string' && clip.name.length > 0 ? clip.name : `Animation ${index}`,
    );

    let nodes = 0;
    let meshes = 0;
    let triangles = 0;
    const activeGeometries = new Set<BufferGeometry>();
    const activeMaterials = new Set<Material>();
    root.traverse((object) => {
      nodes += 1;
      const candidate = object as Object3D & {
        isMesh?: boolean;
        geometry?: unknown;
        material?: unknown;
      };
      if (isGeometryLike(candidate.geometry)) activeGeometries.add(candidate.geometry);
      if (candidate.isMesh === true) {
        meshes += 1;
        if (isGeometryLike(candidate.geometry)) triangles += countTriangles(candidate.geometry);
      }
      if (Array.isArray(candidate.material)) {
        for (const entry of candidate.material) {
          if (isMaterialLike(entry)) activeMaterials.add(entry);
        }
      } else if (isMaterialLike(candidate.material)) {
        activeMaterials.add(candidate.material);
      }
    });
    const activeTextures = new Set<Texture>();
    collectTexturesFromMaterials(activeMaterials, activeTextures);

    const handles: NexusMaterial[] = [];
    const registeredNatives = new Set<Material>();
    try {
      let index = 0;
      for (const material of activeMaterials) {
        const baseName =
          typeof material.name === 'string' && material.name.trim().length > 0
            ? material.name
            : `AssetMaterial${index}`;
        material.name = baseName;
        const handle = context.materialLibrary.createCustom(material, { name: baseName });
        handles.push(handle);
        registeredNatives.add(material);
        index += 1;
      }
    } catch (cause) {
      for (const handle of handles) {
        try {
          context.materialLibrary.disposeCustom(handle);
        } catch {
          // Best effort cleanup on a failed template build.
        }
      }
      for (const material of resources.materials) {
        if (!registeredNatives.has(material)) {
          try {
            material.dispose();
          } catch {
            // Best effort cleanup on a failed template build.
          }
        }
      }
      disposeNativeGeometryAndTextures(resources);
      throw cause;
    }
    const passiveMaterials = new Set<Material>();
    for (const material of resources.materials) {
      if (!registeredNatives.has(material)) passiveMaterials.add(material);
    }

    let compressedTextures = 0;
    for (const texture of activeTextures) {
      if (isCompressedTexture(texture)) compressedTextures += 1;
    }
    const stats: AssetStats = Object.freeze({
      format: info.format,
      bytes: info.bytes,
      nodes,
      meshes,
      geometries: activeGeometries.size,
      materials: activeMaterials.size,
      textures: activeTextures.size,
      compressedTextures,
      animations: animations.length,
      animationNames: Object.freeze([...animationNames]),
      triangles,
    });

    return new AssetTemplate(
      root,
      handles,
      resources.geometries,
      resources.textures,
      passiveMaterials,
      animations,
      animationNames,
      stats,
      info,
      context,
    );
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  /** @internal Adds one asset load lease. */
  lease(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This asset is disposed.', {
        hint: 'Load the asset again with nexus.assets.load().',
      });
    }
    this.leaseCount += 1;
  }

  /** @internal Releases one asset load lease. */
  releaseLease(): NexusError[] {
    this.leaseCount = Math.max(0, this.leaseCount - 1);
    return this.maybeDispose();
  }

  /** @internal Creates one instance in a scene. Caller must validate options and scene first. */
  instantiate(options: ResolvedAssetInstantiateOptions, scene: Scene): NexusAssetInstance {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This asset is disposed.', {
        hint: 'Load the asset again with nexus.assets.load().',
      });
    }
    if (this.context.isManagerDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
    if (scene.disposed) {
      throw new NexusError('SCENE_DISPOSED', 'This scene is disposed.', {
        hint: 'Create a new scene with nexus.scenes.create().',
      });
    }
    if (!scene.isOwnedBy(this.context.materialLibrary)) {
      throw new NexusError('UNKNOWN_SCENE', 'The scene belongs to another Nexus3D instance.', {
        path: 'asset.instantiate.scene',
        hint: 'Instantiate the asset in a scene created by the same engine.',
      });
    }

    this.instanceCount += 1;
    let cloned: Group;
    try {
      cloned = cloneSkinned(this.root) as Group;
    } catch (cause) {
      this.instanceCount = Math.max(0, this.instanceCount - 1);
      const errors = this.maybeDispose();
      throw errors[0] ?? cause;
    }

    const wrapper = new Group();
    wrapper.name = options.name ?? this.name;
    wrapper.add(cloned);
    wrapper.position.set(...options.position);
    wrapper.rotation.set(
      MathUtils.degToRad(options.rotation[0]),
      MathUtils.degToRad(options.rotation[1]),
      MathUtils.degToRad(options.rotation[2]),
    );
    wrapper.scale.set(...options.scale);
    wrapper.visible = options.visible;

    cloned.traverse((object) => {
      const mesh = object as Object3D & { isMesh?: boolean };
      if (mesh.isMesh === true) {
        mesh.castShadow = options.castShadow;
        mesh.receiveShadow = options.receiveShadow;
      }
    });

    let instance: AssetInstance | null = null;
    try {
      instance = new AssetInstance(
        createId('instance'),
        wrapper.name,
        this,
        wrapper,
        cloned,
        scene,
        { onInstanceDisposed: (disposed) => this.context.onInstanceDisposed(disposed) },
        options.castShadow,
        options.receiveShadow,
      );
      if (options.autoplay !== undefined && options.autoplay !== false) {
        instance.playAnimation(options.autoplay === true ? 0 : options.autoplay);
      }
      this.context.onInstanceCreated(instance);
      scene.attachAssetInstance(instance);
      return instance;
    } catch (error) {
      if (instance !== null) {
        try {
          instance.dispose();
        } catch {
          // The original instantiation error is more useful.
        }
      } else {
        this.instanceCount = Math.max(0, this.instanceCount - 1);
        this.maybeDispose();
      }
      throw error;
    }
  }

  /** @internal Releases one instance reference. */
  releaseInstance(): NexusError[] {
    this.instanceCount = Math.max(0, this.instanceCount - 1);
    return this.maybeDispose();
  }

  /** @internal Disposes the template even if internal counts are inconsistent. */
  forceDispose(): NexusError[] {
    this.leaseCount = 0;
    this.instanceCount = 0;
    return this.disposeResources();
  }

  private maybeDispose(): NexusError[] {
    if (this.leaseCount > 0 || this.instanceCount > 0) return [];
    return this.disposeResources();
  }

  private disposeResources(): NexusError[] {
    if (this.disposedFlag) return [];
    this.disposedFlag = true;
    this.context.onTemplateDisposed(this);
    const errors: NexusError[] = [];

    for (const handle of this.materialHandles) {
      try {
        this.context.materialLibrary.disposeCustom(handle);
      } catch (cause) {
        errors.push(wrapDisposeError(`Material "${handle.name}" could not be disposed.`, cause));
      }
    }
    this.materialHandles.length = 0;

    for (const material of this.passiveMaterials) {
      try {
        material.dispose();
      } catch (cause) {
        errors.push(wrapDisposeError('An unused asset material could not be disposed.', cause));
      }
    }
    this.passiveMaterials.clear();

    for (const geometry of this.geometries) {
      try {
        geometry.dispose();
      } catch (cause) {
        errors.push(wrapDisposeError('An asset geometry could not be disposed.', cause));
      }
    }
    this.geometries.clear();

    for (const texture of this.textures) {
      try {
        texture.dispose();
      } catch (cause) {
        errors.push(wrapDisposeError('An asset texture could not be disposed.', cause));
      }
      const image = texture.image as { close?: () => void } | null | undefined;
      if (image !== null && image !== undefined && typeof image.close === 'function') {
        try {
          image.close();
        } catch {
          // The image bitmap may already be closed.
        }
      }
    }
    this.textures.clear();
    this.root.clear();
    return errors;
  }
}

