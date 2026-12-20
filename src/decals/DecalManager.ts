import { Color, Euler, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { BufferGeometry, Object3D } from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { NexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import { assertRecord, invalid, readColor, readNumber, readOptionalString, readVec3 } from '../core/readers.js';
import type { ColorInput } from '../core/types.js';
import type { Scene } from '../scene/Scene.js';
import type { NexusScene } from '../scene/types.js';
import { TextureHandle, isTextureHandle } from '../textures/TextureHandle.js';
import type { TextureManager } from '../textures/TextureManager.js';
import type { NexusTexture } from '../textures/types.js';
import { generateDecalData, normalizeDecalText } from './proceduralDecals.js';
import type {
  DecalDesign,
  DecalManagerApi,
  DecalManagerSnapshot,
  DecalOptions,
  DecalTarget,
  NexusDecal,
} from './types.js';

const DESIGNS: readonly DecalDesign[] = [
  'stain',
  'scratch',
  'rust',
  'dirt',
  'fingerprint',
  'paint-chips',
  'label',
  'warning',
  'text',
];

/** @internal Dependencies of the decal manager. */
export interface DecalManagerOptions {
  readonly isEngineDisposed: () => boolean;
  readonly resolveScene: (scene: NexusScene) => Scene;
  readonly textures: TextureManager;
}

class DecalHandle implements NexusDecal {
  readonly id: string;
  readonly name: string;
  readonly design: DecalDesign | null;
  readonly ownsTexture: boolean;
  readonly object: Group;
  readonly triangles: number;
  private readonly geometries: readonly BufferGeometry[];
  private readonly material: MeshStandardMaterial;
  private readonly ownedTexture: NexusTexture | null;
  private readonly onDispose: (handle: DecalHandle) => void;
  private disposedFlag = false;

  constructor(options: {
    name: string;
    design: DecalDesign | null;
    ownsTexture: boolean;
    object: Group;
    geometries: readonly BufferGeometry[];
    material: MeshStandardMaterial;
    ownedTexture: NexusTexture | null;
    triangles: number;
    onDispose: (handle: DecalHandle) => void;
  }) {
    this.id = createId('decal');
    this.name = options.name;
    this.design = options.design;
    this.ownsTexture = options.ownsTexture;
    this.object = options.object;
    this.geometries = options.geometries;
    this.material = options.material;
    this.ownedTexture = options.ownedTexture;
    this.triangles = options.triangles;
    this.onDispose = options.onDispose;
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  setOpacity(opacity: number): this {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', `Decal "${this.name}" is disposed.`, { hint: 'Add a new decal with nx.decals.add().' });
    }
    this.material.opacity = readNumber(opacity, 'decal.opacity', { min: 0, max: 1 });
    return this;
  }

  setVisible(visible: boolean): this {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', `Decal "${this.name}" is disposed.`, { hint: 'Add a new decal with nx.decals.add().' });
    }
    if (typeof visible !== 'boolean') {
      throw invalid('decal.visible', 'decal.visible must be true or false.', 'Pass true or false.');
    }
    this.object.visible = visible;
    return this;
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    this.object.removeFromParent();
    for (const geometry of this.geometries) geometry.dispose();
    this.material.map = null;
    this.material.dispose();
    if (this.ownedTexture !== null) {
      try {
        this.ownedTexture.dispose();
      } catch {
        // The texture manager already disposed the generated texture.
      }
    }
    this.onDispose(this);
  }
}

/** Projects decal meshes onto placed target objects and owns their resources. */
export class DecalManager implements DecalManagerApi {
  private readonly isEngineDisposed: () => boolean;
  private readonly resolveScene: (scene: NexusScene) => Scene;
  private readonly textures: TextureManager;
  private readonly handles = new Set<DecalHandle>();
  private readonly ownerToken: object = {};

  constructor(options: DecalManagerOptions) {
    this.isEngineDisposed = options.isEngineDisposed;
    this.resolveScene = options.resolveScene;
    this.textures = options.textures;
  }

  add(options: DecalOptions): NexusDecal {
    this.assertAlive();
    const record = assertRecord(options, 'decal');
    const sceneValue = record.scene;
    if (sceneValue === null || typeof sceneValue !== 'object') {
      throw invalid('decal.scene', 'decal.scene must be a scene handle from nx.scenes.create().', 'Pass the scene that contains the target.');
    }
    const scene = this.resolveScene(sceneValue as NexusScene);
    const targetValue = record.target as Partial<DecalTarget> | null | undefined;
    const targetRoot = targetValue?.object as Object3D | undefined;
    if (
      targetRoot === undefined ||
      targetRoot === null ||
      typeof targetRoot !== 'object' ||
      (targetRoot as { isObject3D?: unknown }).isObject3D !== true
    ) {
      throw invalid('decal.target', 'decal.target must be a placed handle with a native object group.', 'Pass a model instance, asset instance, character, environment, or similar handle.');
    }
    let owned = false;
    let cursor: Object3D | null = targetRoot;
    while (cursor !== null) {
      if (cursor === scene.nativeScene) {
        owned = true;
        break;
      }
      cursor = cursor.parent;
    }
    if (!owned) {
      throw invalid('decal.target', 'decal.target does not belong to decal.scene.', 'Use a target instance created in the same scene.');
    }
    const textValue = readOptionalString(record.text, 'decal.text') ?? '';
    const text = normalizeDecalText(textValue);
    let design: DecalDesign | null;
    if (record.texture !== undefined) {
      const texture = record.texture as NexusTexture;
      if (!isTextureHandle(texture) || !this.textures.owns(texture)) {
        throw invalid('decal.texture', 'decal.texture must be a texture created by nx.textures in this engine.', 'Pass a NexusTexture handle or omit texture to use a design.');
      }
      if (texture.disposed) {
        throw invalid('decal.texture', 'decal.texture is disposed.', 'Create or load a new texture.');
      }
      design = null;
    } else {
      const designValue = record.design ?? (textValue.length > 0 ? 'label' : 'stain');
      if (typeof designValue !== 'string' || !DESIGNS.includes(designValue as DecalDesign)) {
        throw invalid('decal.design', `decal.design must be one of: ${DESIGNS.join(', ')}.`, 'Use a supported decal design or provide decal.texture.');
      }
      design = designValue as DecalDesign;
    }
    const position = readVec3(record.position, 'decal.position');
    const normalRaw = readVec3(record.normal, 'decal.normal', [0, 0, 1]);
    const normalLength = Math.hypot(normalRaw[0], normalRaw[1], normalRaw[2]);
    if (normalLength < 0.0001) {
      throw invalid('decal.normal', 'decal.normal must not be zero.', 'Pass the outward surface direction.');
    }
    const normal = new Vector3(normalRaw[0] / normalLength, normalRaw[1] / normalLength, normalRaw[2] / normalLength);
    const upRaw = readVec3(record.up, 'decal.up', [0, 1, 0]);
    const rotation = readNumber(record.rotation, 'decal.rotation', { fallback: 0, min: -360, max: 360 });
    let size: readonly [number, number] = [0.24, 0.24];
    if (record.size !== undefined) {
      if (!Array.isArray(record.size) || record.size.length !== 2) {
        throw invalid('decal.size', 'decal.size must be [width, height].', 'Pass two positive numbers in meters.');
      }
      size = [
        readNumber(record.size[0], 'decal.size.0', { min: 0.01, max: 5 }),
        readNumber(record.size[1], 'decal.size.1', { min: 0.01, max: 5 }),
      ];
    }
    const depth = readNumber(record.depth, 'decal.depth', { fallback: 0.25, min: 0.01, max: 2 });
    const offset = readNumber(record.offset, 'decal.offset', { fallback: 0.0015, min: 0, max: 0.01 });
    const color = readColor(record.color, 'decal.color', '#ffffff');
    const opacity = readNumber(record.opacity, 'decal.opacity', { fallback: 0.9, min: 0, max: 1 });
    const roughness = readNumber(record.roughness, 'decal.roughness', { fallback: 0.75, min: 0, max: 1 });
    const metalness = readNumber(record.metalness, 'decal.metalness', { fallback: 0, min: 0, max: 1 });
    const seed = readNumber(record.seed, 'decal.seed', { fallback: 1, min: 0, max: 2147483647, integer: true });
    const resolutionValue = record.resolution;
    let resolution: 128 | 256 | 512 = 128;
    if (resolutionValue !== undefined) {
      const candidate = readNumber(resolutionValue, 'decal.resolution', { min: 128, max: 512, integer: true });
      if (candidate !== 128 && candidate !== 256 && candidate !== 512) {
        throw invalid('decal.resolution', 'decal.resolution must be 128, 256, or 512.', 'Use 128, 256, or 512 pixels.');
      }
      resolution = candidate;
    }
    const name = readOptionalString(record.name, 'decal.name') ?? (design !== null ? `${design}-${seed}` : 'decal');

    // Right-handed projector basis: local X is the decal width, local Y its up axis, local Z the surface normal.
    const upVector = new Vector3(upRaw[0], upRaw[1], upRaw[2]);
    upVector.addScaledVector(normal, -upVector.dot(normal));
    if (upVector.lengthSq() < 1e-8) {
      upVector.set(0, 1, 0).addScaledVector(normal, -normal.y);
      if (upVector.lengthSq() < 1e-8) upVector.set(1, 0, 0).addScaledVector(normal, -normal.x);
    }
    upVector.normalize();
    const xAxis = new Vector3().crossVectors(upVector, normal).normalize();
    const orientation = new Quaternion()
      .setFromRotationMatrix(new Matrix4().makeBasis(xAxis, upVector, normal))
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (rotation * Math.PI) / 180));
    const euler = new Euler().setFromQuaternion(orientation, 'XYZ');

    scene.nativeScene.updateMatrixWorld(true);
    targetRoot.updateMatrixWorld(true);
    const rootInverse = new Matrix4().copy(targetRoot.matrixWorld).invert();
    const projectorPosition = new Vector3(position[0], position[1], position[2]);
    const projectorSize = new Vector3(size[0], size[1], depth);
    const targetMeshes: Mesh[] = [];
    targetRoot.traverse((object) => {
      const mesh = object as Mesh;
      if (mesh.isMesh !== true || mesh.visible === false) return;
      // Do not project onto decal meshes that earlier calls attached to the same target.
      if (mesh.userData['nexusDecalMesh'] === true) return;
      targetMeshes.push(mesh);
    });
    const geometries: BufferGeometry[] = [];
    let triangles = 0;
    for (const mesh of targetMeshes) {
      if (mesh.geometry === undefined || mesh.geometry === null) continue;
      let decalGeometry: BufferGeometry;
      try {
        decalGeometry = new DecalGeometry(mesh, projectorPosition, euler, projectorSize);
      } catch {
        continue;
      }
      const positions = decalGeometry.getAttribute('position');
      const count = positions?.count ?? 0;
      if (count === 0) {
        decalGeometry.dispose();
        continue;
      }
      const normals = decalGeometry.getAttribute('normal');
      if (offset > 0 && normals !== undefined) {
        for (let index = 0; index < count; index += 1) {
          positions.setXYZ(
            index,
            positions.getX(index) + normals.getX(index) * offset,
            positions.getY(index) + normals.getY(index) * offset,
            positions.getZ(index) + normals.getZ(index) * offset,
          );
        }
        positions.needsUpdate = true;
      }
      decalGeometry.applyMatrix4(rootInverse);
      decalGeometry.computeBoundingSphere();
      geometries.push(decalGeometry);
      triangles += Math.floor(count / 3);
    }
    if (geometries.length === 0) {
      throw invalid(
        'decal.position',
        'decal.position does not intersect any mesh of decal.target.',
        'Move the position onto the target surface, aim the normal at it, and check size and depth.',
      );
    }

    let ownsTexture = false;
    let texture: NexusTexture;
    if (record.texture !== undefined) {
      texture = record.texture as NexusTexture;
    } else {
      const data = generateDecalData({ design: design ?? 'stain', text, seed, resolution });
      texture = TextureHandle.generated(
        createId('texture'),
        `decal-${design ?? 'stain'}-${seed}`,
        data.data,
        data.width,
        data.height,
        { repeat: [1, 1], offset: [0, 0], wrap: 'clamp', rotation: 0, anisotropy: 1, generateMipmaps: true },
        this.ownerToken,
      );
      ownsTexture = true;
    }
    if (!isTextureHandle(texture)) {
      for (const geometry of geometries) geometry.dispose();
      throw invalid('decal.texture', 'decal.texture is not a Nexus texture handle.', 'Pass a NexusTexture handle.');
    }
    let nativeTexture;
    try {
      nativeTexture = texture.getNativeTexture('color');
    } catch (error) {
      for (const geometry of geometries) geometry.dispose();
      if (ownsTexture) texture.dispose();
      throw error;
    }
    const material = new MeshStandardMaterial({
      map: nativeTexture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      roughness,
      metalness,
      color: new Color(color as ColorInput),
    });
    material.name = name;
    material.opacity = opacity;
    const group = new Group();
    group.name = name;
    for (const geometry of geometries) {
      const mesh = new Mesh(geometry, material);
      mesh.name = `${name}-mesh`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 2;
      mesh.userData['nexusDecalMesh'] = true;
      group.add(mesh);
    }
    targetRoot.add(group);
    const handle = new DecalHandle({
      name,
      design,
      ownsTexture,
      object: group,
      geometries,
      material,
      ownedTexture: ownsTexture ? texture : null,
      triangles,
      onDispose: (disposed) => {
        this.handles.delete(disposed);
      },
    });
    this.handles.add(handle);
    return handle;
  }

  list(): readonly NexusDecal[] {
    return [...this.handles];
  }

  snapshot(): DecalManagerSnapshot {
    let meshes = 0;
    let textures = 0;
    for (const handle of this.handles) {
      meshes += handle.object.children.length;
      if (handle.ownsTexture) textures += 1;
    }
    return { decals: this.handles.size, meshes, textures };
  }

  /** @internal Disposes every live decal. Called during engine disposal. */
  disposeAll(): void {
    for (const handle of [...this.handles]) {
      try {
        handle.dispose();
      } catch {
        // Continue disposing the remaining decals.
      }
    }
    this.handles.clear();
  }

  private assertAlive(): void {
    if (this.isEngineDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
  }
}
