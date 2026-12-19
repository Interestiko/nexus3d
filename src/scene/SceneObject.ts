import {
  BoxGeometry,
  MathUtils,
  Mesh,
  PlaneGeometry,
  SphereGeometry,
} from 'three';
import type { BufferGeometry, Material } from 'three';
import { NexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import { invalid, readNumber } from '../core/validation.js';
import type { MaterialHandle } from '../materials/MaterialHandle.js';
import type { MaterialOptions, NexusMaterial } from '../materials/types.js';
import type { NexusObject } from './types.js';
import { validateObjectMaterial } from './validation.js';
import type {
  ResolvedGeometryOptions,
  ResolvedMaterialOptions,
  ResolvedObjectOptions,
} from './validation.js';

/** Internal material assignment for one scene object. */
export interface SceneMaterialBinding {
  readonly material: Material;
  readonly handle: MaterialHandle | null;
  readonly owned: boolean;
  readonly options: ResolvedMaterialOptions | null;
}

function createGeometry(options: ResolvedGeometryOptions): BufferGeometry {
  switch (options.type) {
    case 'box':
      return new BoxGeometry(options.width, options.height, options.depth);
    case 'sphere':
      return new SphereGeometry(options.radius, options.widthSegments, options.heightSegments);
    case 'plane':
      return new PlaneGeometry(options.width, options.height, options.widthSegments, options.heightSegments);
  }
}

/** Owns one mesh and its geometry and material binding. */
export class SceneObject implements NexusObject {
  readonly id: string;
  readonly mesh: Mesh;
  /** @internal Resolved geometry used to build the mesh. */
  readonly geometryOptions: ResolvedGeometryOptions;
  private nameValue: string;
  private binding: SceneMaterialBinding;
  private readonly resolveMaterial: (
    input: ResolvedMaterialOptions | NexusMaterial,
    path: string,
  ) => SceneMaterialBinding;
  private disposedFlag = false;
  private readonly onDispose: (object: SceneObject) => void;

  constructor(
    options: ResolvedObjectOptions,
    initialMaterial: SceneMaterialBinding,
    resolveMaterial: (input: ResolvedMaterialOptions | NexusMaterial, path: string) => SceneMaterialBinding,
    onDispose: (object: SceneObject) => void,
  ) {
    this.id = createId('object');
    this.nameValue = options.name ?? this.id;
    this.geometryOptions = options.geometry;
    this.onDispose = onDispose;
    this.binding = initialMaterial;
    this.resolveMaterial = resolveMaterial;

    this.mesh = new Mesh(createGeometry(options.geometry), initialMaterial.material);
    this.mesh.name = this.name;
    this.mesh.userData.nexusId = this.id;
    this.mesh.position.set(...options.position);
    this.mesh.rotation.set(
      MathUtils.degToRad(options.rotation[0]),
      MathUtils.degToRad(options.rotation[1]),
      MathUtils.degToRad(options.rotation[2]),
    );
    this.mesh.scale.set(...options.scale);
    this.mesh.castShadow = options.castShadow;
    this.mesh.receiveShadow = options.receiveShadow;
    this.mesh.visible = options.visible;
  }

  get name(): string {
    return this.nameValue;
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  get material(): NexusMaterial | null {
    return this.binding.handle;
  }

  /** @internal Updates the display name during a partial scene change. */
  setName(name: string): void {
    this.nameValue = name;
    this.mesh.name = name;
  }

  /** @internal Returns the current material binding. */
  getMaterialBinding(): SceneMaterialBinding {
    return this.binding;
  }

  setPosition(x: number, y: number, z: number): this {
    this.assertAlive();
    this.mesh.position.set(
      readNumber(x, 'object.position.x'),
      readNumber(y, 'object.position.y'),
      readNumber(z, 'object.position.z'),
    );
    return this;
  }

  setRotation(x: number, y: number, z: number): this {
    this.assertAlive();
    this.mesh.rotation.set(
      MathUtils.degToRad(readNumber(x, 'object.rotation.x')),
      MathUtils.degToRad(readNumber(y, 'object.rotation.y')),
      MathUtils.degToRad(readNumber(z, 'object.rotation.z')),
    );
    return this;
  }

  setScale(x: number, y: number, z: number): this {
    this.assertAlive();
    this.mesh.scale.set(
      readNumber(x, 'object.scale.x', { min: 0.0001 }),
      readNumber(y, 'object.scale.y', { min: 0.0001 }),
      readNumber(z, 'object.scale.z', { min: 0.0001 }),
    );
    return this;
  }

  setVisible(visible: boolean): this {
    this.assertAlive();
    if (typeof visible !== 'boolean') {
      throw invalid('object.visible', 'object.visible must be true or false.', 'Pass a boolean value.');
    }
    this.mesh.visible = visible;
    return this;
  }

  setMaterial(material: MaterialOptions | NexusMaterial): this {
    this.assertAlive();
    if (material === undefined) {
      throw invalid(
        'object.material',
        'object.material must be material options or a material handle.',
        'Pass an object with material fields or a handle from nx.materials.create().',
      );
    }
    const validated = validateObjectMaterial(material, 'object.material');
    const next = this.resolveMaterial(validated, 'object.material');
    const previous = this.binding;
    this.binding = next;
    this.mesh.material = next.material;
    if (previous.owned && previous.material !== next.material) {
      previous.material.dispose();
    }
    return this;
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    if (this.binding.owned) {
      this.binding.material.dispose();
    }
    this.onDispose(this);
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This object is disposed.', {
        hint: 'Add a new object with scene.objects.add().',
      });
    }
  }
}
