import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  Euler,
  Float32BufferAttribute,
  Quaternion,
  SphereGeometry,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import type { Group } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** @internal One bone influence for a vertex or ring. */
export interface SkinWeight {
  readonly bone: number;
  readonly weight: number;
}

/** @internal Bone definition in local parent coordinates. */
export interface BoneDefinition {
  readonly name: string;
  readonly parent: string | null;
  readonly position: Vector3;
}

/** @internal Bone lookup tables shared by builders and skinned mesh generation. */
export interface BoneRig {
  readonly bones: readonly Bone[];
  readonly boneByName: ReadonlyMap<string, Bone>;
  readonly boneIndex: ReadonlyMap<string, number>;
}

/** @internal Radius pair for an elliptical loft cross-section. */
export type RadiusPair = readonly [number, number];

/** @internal Options for a continuous weighted loft along a bone chain. */
export interface ChainLoftOptions {
  /** Material key. */
  readonly material: string;
  /** Joint positions from chain start to end. Length is `bones.length + 1`. */
  readonly joints: readonly Vector3[];
  /** Deforming bones from start to end. */
  readonly bones: readonly string[];
  /** Ring counts for each bone segment. */
  readonly ringsPerSegment: readonly number[];
  /** Radius profile as a function of global length fraction, segment index, and segment fraction. */
  readonly radius: (u: number, segment: number, t: number) => RadiusPair;
  /** Radial segment count. Default: 12. */
  readonly radialSegments?: number;
  /** Horizontal texture tiles. Default: 2. */
  readonly uTiles?: number;
  /** Vertical texture tiles. Default: 1. */
  readonly vTiles?: number;
  /** Add end caps. Default: true. */
  readonly caps?: boolean;
}

/** @internal Options for a transformed and weighted ellipsoid. */
export interface EllipsoidOptions {
  /** Material key. */
  readonly material: string;
  /** Center in bind space. */
  readonly center: Vector3;
  /** Radii along local X, Y, and Z. */
  readonly radii: Vector3;
  /** Rotation in degrees. */
  readonly rotation?: Vector3;
  /** Unit-sphere deformation applied before scaling. */
  readonly deform?: (x: number, y: number, z: number) => readonly [number, number, number];
  /** One or more bone influences for every vertex. */
  readonly weights: readonly SkinWeight[];
  /** Horizontal segment count. Default: 14. */
  readonly widthSegments?: number;
  /** Vertical segment count. Default: 10. */
  readonly heightSegments?: number;
}

/** @internal Options for a weighted rounded box. */
export interface RoundedBoxOptions {
  /** Material key. */
  readonly material: string;
  /** Center in bind space. */
  readonly center: Vector3;
  /** Box dimensions along local X, Y, and Z. */
  readonly size: Vector3;
  /** Rotation in degrees. */
  readonly rotation?: Vector3;
  /** Corner radius. Default: 0.02. */
  readonly radius?: number;
  /** Corner segments. Default: 2. */
  readonly segments?: number;
  /** One or more bone influences for every vertex. */
  readonly weights: readonly SkinWeight[];
}

/** @internal Options for a weighted cone or claw. */
export interface ConeOptions {
  /** Material key. */
  readonly material: string;
  /** Base center in bind space. */
  readonly base: Vector3;
  /** Tip position in bind space. */
  readonly tip: Vector3;
  /** Base radius. */
  readonly radius: number;
  /** Radial segment count. Default: 8. */
  readonly radialSegments?: number;
  /** One or more bone influences for every vertex. */
  readonly weights: readonly SkinWeight[];
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function eulerQuaternion(rotation: Vector3 | undefined): Quaternion {
  const quaternion = new Quaternion();
  if (rotation !== undefined) {
    quaternion.setFromEuler(
      new Euler(
        (rotation.x * Math.PI) / 180,
        (rotation.y * Math.PI) / 180,
        (rotation.z * Math.PI) / 180,
      ),
    );
  }
  return quaternion;
}

function normalizeWeights(weights: readonly SkinWeight[]): SkinWeight[] {
  const sorted = [...weights]
    .filter((entry) => Number.isFinite(entry.weight) && entry.weight > 0)
    .sort((left, right) => right.weight - left.weight)
    .slice(0, 4);
  const total = sorted.reduce((sum, entry) => sum + entry.weight, 0);
  if (total <= 0) return [{ bone: 0, weight: 1 }];
  return sorted.map((entry) => ({ bone: entry.bone, weight: entry.weight / total }));
}

function defaultUvAttribute(): Float32BufferAttribute {
  return new Float32BufferAttribute(new Float32Array(2), 2);
}

/** @internal Creates a Three.js bone hierarchy under a root group. */
export function createBoneRig(group: Group, definitions: readonly BoneDefinition[]): BoneRig {
  const bones: Bone[] = [];
  const boneByName = new Map<string, Bone>();
  const boneIndex = new Map<string, number>();
  for (const definition of definitions) {
    const bone = new Bone();
    bone.name = definition.name;
    bone.position.copy(definition.position);
    if (definition.parent === null) {
      if (boneByName.size > 0) {
        throw new Error(`Only the first bone may have no parent (${definition.name}).`);
      }
      group.add(bone);
    } else {
      const parentBone = boneByName.get(definition.parent);
      if (parentBone === undefined) {
        throw new Error(`Unknown bone parent "${definition.parent}" for "${definition.name}".`);
      }
      parentBone.add(bone);
    }
    boneIndex.set(definition.name, bones.length);
    boneByName.set(definition.name, bone);
    bones.push(bone);
  }
  return { bones, boneByName, boneIndex };
}

interface RingDescriptor {
  readonly center: Vector3;
  readonly weights: readonly SkinWeight[];
  readonly u: number;
}

/**
 * Collects weighted primitive geometry and merges it into one geometry per material key.
 * All generators write valid normals, UVs, skin indices, and normalized skin weights.
 */
export class SkinnedGeometryBuilder {
  private readonly rig: BoneRig;
  private readonly parts = new Map<string, BufferGeometry[]>();

  constructor(rig: BoneRig) {
    this.rig = rig;
  }

  /** Adds a continuous tapered loft along a chain of bones. */
  addChainLoft(options: ChainLoftOptions): void {
    const { joints, bones, ringsPerSegment } = options;
    if (joints.length !== bones.length + 1 || bones.length !== ringsPerSegment.length) {
      throw new Error('Loft joints, bones, and ring counts do not match.');
    }
    if (bones.length === 0) return;

    const radialSegments = Math.max(3, Math.floor(options.radialSegments ?? 12));
    const uTiles = options.uTiles ?? 2;
    const vTiles = options.vTiles ?? Math.max(1, Math.round(this.approximateLength(joints) * 1.4));
    const caps = options.caps ?? true;

    const rings: RingDescriptor[] = [];
    for (let segment = 0; segment < bones.length; segment += 1) {
      const count = Math.max(1, Math.floor(ringsPerSegment[segment] ?? 2));
      const start = joints[segment];
      const end = joints[segment + 1];
      if (start === undefined || end === undefined) continue;
      for (let k = 0; k <= count; k += 1) {
        if (segment > 0 && k === 0) continue;
        const t = k / count;
        const center = start.clone().lerp(end, t);

        const currentBoneName = bones[segment] ?? '';
        const currentIndex = this.rig.boneIndex.get(currentBoneName);
        if (currentIndex === undefined) {
          throw new Error(`Unknown loft bone "${currentBoneName}".`);
        }
        const previousName = segment > 0 ? bones[segment - 1] : undefined;
        const nextName = segment < bones.length - 1 ? bones[segment + 1] : undefined;
        let previousIndex =
          previousName !== undefined ? this.rig.boneIndex.get(previousName) : undefined;
        if (previousIndex === undefined && segment === 0) {
          const parent = this.rig.boneByName.get(currentBoneName)?.parent;
          if (parent instanceof Bone) {
            previousIndex = this.rig.boneIndex.get(parent.name);
          }
        }
        const nextIndex = nextName !== undefined ? this.rig.boneIndex.get(nextName) : undefined;

        let weights: SkinWeight[];
        if (t < 0.25 && previousIndex !== undefined) {
          const blend = 0.35 * (1 - smoothstep(0, 0.25, t));
          weights = normalizeWeights([
            { bone: previousIndex, weight: blend },
            { bone: currentIndex, weight: 1 - blend },
          ]);
        } else if (t > 0.65 && nextIndex !== undefined) {
          const blend = 0.45 * smoothstep(0.65, 1, t);
          weights = normalizeWeights([
            { bone: currentIndex, weight: 1 - blend },
            { bone: nextIndex, weight: blend },
          ]);
        } else {
          weights = [{ bone: currentIndex, weight: 1 }];
        }
        rings.push({ center, weights, u: 0 });
      }
    }

    const cumulative: number[] = [];
    let totalLength = 0;
    for (let index = 0; index < rings.length; index += 1) {
      if (index > 0) {
        const previous = rings[index - 1];
        const current = rings[index];
        if (previous !== undefined && current !== undefined) {
          totalLength += previous.center.distanceTo(current.center);
        }
      }
      cumulative.push(totalLength);
    }
    const lengthDenominator = totalLength > 0 ? totalLength : 1;

    interface BuiltRing {
      readonly center: Vector3;
      readonly tangent: Vector3;
      readonly axisX: Vector3;
      readonly axisZ: Vector3;
      readonly radiusX: number;
      readonly radiusZ: number;
      readonly weights: readonly SkinWeight[];
      readonly distance: number;
    }

    const builtRings: BuiltRing[] = rings.map((ring, index) => {
      const previous = rings[Math.max(0, index - 1)]?.center ?? ring.center;
      const next = rings[Math.min(rings.length - 1, index + 1)]?.center ?? ring.center;
      const tangent = next.clone().sub(previous);
      if (tangent.lengthSq() < 1e-10) tangent.set(0, 1, 0);
      tangent.normalize();
      const reference =
        Math.abs(tangent.y) > 0.92 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
      const axisX = new Vector3().crossVectors(reference, tangent);
      if (axisX.lengthSq() < 1e-8) axisX.set(1, 0, 0);
      axisX.normalize();
      const axisZ = new Vector3().crossVectors(tangent, axisX).normalize();
      const distance = cumulative[index] ?? 0;
      const uGlobal = distance / lengthDenominator;
      const radius = options.radius(uGlobal, 0, 0);
      const radiusX = Math.max(0.001, radius[0]);
      const radiusZ = Math.max(0.001, radius[1]);
      return { ...ring, tangent, axisX, axisZ, radiusX, radiusZ, distance };
    });

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const skinIndices: number[] = [];
    const skinWeights: number[] = [];
    const indices: number[] = [];
    const ringVertexCount = radialSegments + 1;

    const pushWeights = (weights: readonly SkinWeight[]): void => {
      const normalized = normalizeWeights(weights);
      for (let slot = 0; slot < 4; slot += 1) {
        const entry = normalized[slot];
        skinIndices.push(entry?.bone ?? 0);
        skinWeights.push(entry?.weight ?? 0);
      }
    };

    for (let ringIndex = 0; ringIndex < builtRings.length; ringIndex += 1) {
      const ring = builtRings[ringIndex];
      if (ring === undefined) continue;
      for (let j = 0; j <= radialSegments; j += 1) {
        const angle = (j / radialSegments) * Math.PI * 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const offset = ring.axisX
          .clone()
          .multiplyScalar(cos * ring.radiusX)
          .add(ring.axisZ.clone().multiplyScalar(sin * ring.radiusZ));
        const position = ring.center.clone().add(offset);
        positions.push(position.x, position.y, position.z);
        const normal = ring.axisX
          .clone()
          .multiplyScalar(cos / ring.radiusX)
          .add(ring.axisZ.clone().multiplyScalar(sin / ring.radiusZ));
        if (normal.lengthSq() < 1e-10) normal.copy(ring.axisX);
        normal.normalize();
        normals.push(normal.x, normal.y, normal.z);
        uvs.push((j / radialSegments) * uTiles, (ring.distance / lengthDenominator) * vTiles);
        pushWeights(ring.weights);
      }
    }

    for (let ringIndex = 0; ringIndex < builtRings.length - 1; ringIndex += 1) {
      const rowA = ringIndex * ringVertexCount;
      const rowB = (ringIndex + 1) * ringVertexCount;
      for (let j = 0; j < radialSegments; j += 1) {
        const a = rowA + j;
        const b = rowA + j + 1;
        const c = rowB + j;
        const d = rowB + j + 1;
        indices.push(a, b, c, b, d, c);
      }
    }

    if (caps && builtRings.length > 0) {
      const first = builtRings[0];
      const last = builtRings[builtRings.length - 1];
      if (first !== undefined && last !== undefined) {
        const startCenterIndex = positions.length / 3;
        positions.push(first.center.x, first.center.y, first.center.z);
        normals.push(-first.tangent.x, -first.tangent.y, -first.tangent.z);
        uvs.push(0.5, 0);
        pushWeights(first.weights);
        for (let j = 0; j < radialSegments; j += 1) {
          indices.push(startCenterIndex, j + 1, j);
        }

        const endCenterIndex = positions.length / 3;
        const endRow = (builtRings.length - 1) * ringVertexCount;
        positions.push(last.center.x, last.center.y, last.center.z);
        normals.push(last.tangent.x, last.tangent.y, last.tangent.z);
        uvs.push(0.5, vTiles);
        pushWeights(last.weights);
        for (let j = 0; j < radialSegments; j += 1) {
          indices.push(endCenterIndex, endRow + j, endRow + j + 1);
        }
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndices, 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(skinWeights, 4));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    this.push(options.material, geometry);
  }

  /** Adds a smooth ellipsoid with optional deterministic deformation. */
  addEllipsoid(options: EllipsoidOptions): void {
    const geometry = new SphereGeometry(
      1,
      Math.max(4, Math.floor(options.widthSegments ?? 14)),
      Math.max(2, Math.floor(options.heightSegments ?? 10)),
    );
    const position = geometry.getAttribute('position');
    const quaternion = eulerQuaternion(options.rotation);
    const vertex = new Vector3();
    for (let index = 0; index < position.count; index += 1) {
      let x = position.getX(index);
      let y = position.getY(index);
      let z = position.getZ(index);
      if (options.deform !== undefined) {
        const deformed = options.deform(x, y, z);
        x = deformed[0];
        y = deformed[1];
        z = deformed[2];
      }
      vertex.set(x * options.radii.x, y * options.radii.y, z * options.radii.z);
      vertex.applyQuaternion(quaternion).add(options.center);
      position.setXYZ(index, vertex.x, vertex.y, vertex.z);
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    this.applyWeights(geometry, options.weights);
    this.push(options.material, geometry);
  }

  /** Adds a rounded box rigidly or smoothly weighted to bones. */
  addRoundedBox(options: RoundedBoxOptions): void {
    const radius = Math.max(0.0005, options.radius ?? 0.02);
    const segments = Math.max(1, Math.floor(options.segments ?? 2));
    const geometry = new RoundedBoxGeometry(
      options.size.x,
      options.size.y,
      options.size.z,
      segments,
      Math.min(radius, Math.min(options.size.x, options.size.y, options.size.z) * 0.49),
    );
    const quaternion = eulerQuaternion(options.rotation);
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const vertex = new Vector3();
    const normalVector = new Vector3();
    for (let index = 0; index < position.count; index += 1) {
      vertex.fromBufferAttribute(position, index).applyQuaternion(quaternion).add(options.center);
      position.setXYZ(index, vertex.x, vertex.y, vertex.z);
      normalVector.fromBufferAttribute(normal, index).applyQuaternion(quaternion).normalize();
      normal.setXYZ(index, normalVector.x, normalVector.y, normalVector.z);
    }
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    this.applyWeights(geometry, options.weights);
    this.push(options.material, geometry);
  }

  /** Adds a cone, spike, tooth, or claw between two points. */
  addCone(options: ConeOptions): void {
    const direction = options.tip.clone().sub(options.base);
    const length = direction.length();
    if (length < 1e-6) return;
    const geometry = new ConeGeometry(
      Math.max(0.001, options.radius),
      length,
      Math.max(4, Math.floor(options.radialSegments ?? 8)),
      1,
      false,
    );
    geometry.translate(0, length / 2, 0);
    const quaternion = new Quaternion().setFromUnitVectors(
      new Vector3(0, 1, 0),
      direction.clone().normalize(),
    );
    geometry.applyQuaternion(quaternion);
    geometry.translate(options.base.x, options.base.y, options.base.z);
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    this.applyWeights(geometry, options.weights);
    this.push(options.material, geometry);
  }

  /** Merges all collected parts into one indexed geometry per material key. */
  build(): Map<string, BufferGeometry> {
    const merged = new Map<string, BufferGeometry>();
    for (const [material, geometries] of this.parts) {
      const geometry = this.mergeGeometries(geometries);
      for (const part of geometries) part.dispose();
      merged.set(material, geometry);
    }
    this.parts.clear();
    return merged;
  }

  private approximateLength(joints: readonly Vector3[]): number {
    let total = 0;
    for (let index = 1; index < joints.length; index += 1) {
      const previous = joints[index - 1];
      const current = joints[index];
      if (previous !== undefined && current !== undefined) total += previous.distanceTo(current);
    }
    return total;
  }

  private applyWeights(geometry: BufferGeometry, weights: readonly SkinWeight[]): void {
    if (geometry.getAttribute('normal') === undefined) geometry.computeVertexNormals();
    if (geometry.getAttribute('uv') === undefined) geometry.setAttribute('uv', defaultUvAttribute());
    const position = geometry.getAttribute('position');
    const normalized = normalizeWeights(weights);
    const boneSlots = [0, 0, 0, 0];
    const weightSlots = [0, 0, 0, 0];
    for (let slot = 0; slot < 4; slot += 1) {
      const entry = normalized[slot];
      boneSlots[slot] = entry?.bone ?? 0;
      weightSlots[slot] = entry?.weight ?? 0;
    }
    const skinIndices = new Uint16Array(position.count * 4);
    const skinWeights = new Float32Array(position.count * 4);
    for (let index = 0; index < position.count; index += 1) {
      skinIndices.set(boneSlots, index * 4);
      skinWeights.set(weightSlots, index * 4);
    }
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndices, 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(skinWeights, 4));
  }

  private push(material: string, geometry: BufferGeometry): void {
    const list = this.parts.get(material);
    if (list === undefined) {
      this.parts.set(material, [geometry]);
    } else {
      list.push(geometry);
    }
  }

  private mergeGeometries(geometries: readonly BufferGeometry[]): BufferGeometry {
    let vertexCount = 0;
    let indexCount = 0;
    for (const geometry of geometries) {
      const position = geometry.getAttribute('position');
      vertexCount += position.count;
      indexCount += geometry.index !== null ? geometry.index.count : position.count;
    }
    const positions = new Float32Array(vertexCount * 3);
    const normals = new Float32Array(vertexCount * 3);
    const uvs = new Float32Array(vertexCount * 2);
    const skinIndices = new Uint16Array(vertexCount * 4);
    const skinWeights = new Float32Array(vertexCount * 4);
    const indices = vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
    let vertexOffset = 0;
    let indexOffset = 0;
    for (const geometry of geometries) {
      const position = geometry.getAttribute('position');
      const normal = geometry.getAttribute('normal');
      const uv = geometry.getAttribute('uv');
      const skinIndex = geometry.getAttribute('skinIndex');
      const skinWeight = geometry.getAttribute('skinWeight');
      if (normal === undefined || uv === undefined || skinIndex === undefined || skinWeight === undefined) {
        throw new Error('Every skinned geometry part needs normal, uv, skinIndex, and skinWeight.');
      }
      for (let index = 0; index < position.count; index += 1) {
        const target = vertexOffset + index;
        positions[target * 3] = position.getX(index);
        positions[target * 3 + 1] = position.getY(index);
        positions[target * 3 + 2] = position.getZ(index);
        normals[target * 3] = normal.getX(index);
        normals[target * 3 + 1] = normal.getY(index);
        normals[target * 3 + 2] = normal.getZ(index);
        uvs[target * 2] = uv.getX(index);
        uvs[target * 2 + 1] = uv.getY(index);
        for (let slot = 0; slot < 4; slot += 1) {
          skinIndices[target * 4 + slot] = skinIndex.getComponent(index, slot);
          skinWeights[target * 4 + slot] = skinWeight.getComponent(index, slot);
        }
      }
      if (geometry.index !== null) {
        for (let index = 0; index < geometry.index.count; index += 1) {
          indices[indexOffset + index] = geometry.index.getX(index) + vertexOffset;
        }
        indexOffset += geometry.index.count;
      } else {
        for (let index = 0; index < position.count; index += 1) {
          indices[indexOffset + index] = vertexOffset + index;
        }
        indexOffset += position.count;
      }
      vertexOffset += position.count;
    }
    this.repairInvalidNormals(positions, normals, indices, vertexCount);
    const merged = new BufferGeometry();
    merged.setAttribute('position', new Float32BufferAttribute(positions, 3));
    merged.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    merged.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    merged.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndices, 4));
    merged.setAttribute('skinWeight', new Float32BufferAttribute(skinWeights, 4));
    merged.setIndex(new BufferAttribute(indices, 1));
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    return merged;
  }

  /**
   * Replaces zero-length or non-finite normals left by degenerate source triangles or unused vertices.
   * Invalid vertices take the area-weighted normal of their adjacent faces, or a radial fallback.
   */
  private repairInvalidNormals(
    positions: Float32Array,
    normals: Float32Array,
    indices: Uint16Array | Uint32Array,
    vertexCount: number,
  ): void {
    const invalid = new Uint8Array(vertexCount);
    let invalidCount = 0;
    for (let index = 0; index < vertexCount; index += 1) {
      const offset = index * 3;
      const nx = normals[offset] ?? 0;
      const ny = normals[offset + 1] ?? 0;
      const nz = normals[offset + 2] ?? 0;
      const lengthSq = nx * nx + ny * ny + nz * nz;
      if (!Number.isFinite(lengthSq) || lengthSq < 1e-6) {
        invalid[index] = 1;
        invalidCount += 1;
      }
    }
    if (invalidCount === 0) return;

    const accumulated = new Float32Array(vertexCount * 3);
    for (let index = 0; index + 2 < indices.length; index += 3) {
      const ia = indices[index] ?? 0;
      const ib = indices[index + 1] ?? 0;
      const ic = indices[index + 2] ?? 0;
      if (ia >= vertexCount || ib >= vertexCount || ic >= vertexCount) continue;
      if (invalid[ia] !== 1 && invalid[ib] !== 1 && invalid[ic] !== 1) continue;
      const ax = positions[ia * 3] ?? 0;
      const ay = positions[ia * 3 + 1] ?? 0;
      const az = positions[ia * 3 + 2] ?? 0;
      const abx = (positions[ib * 3] ?? 0) - ax;
      const aby = (positions[ib * 3 + 1] ?? 0) - ay;
      const abz = (positions[ib * 3 + 2] ?? 0) - az;
      const acx = (positions[ic * 3] ?? 0) - ax;
      const acy = (positions[ic * 3 + 1] ?? 0) - ay;
      const acz = (positions[ic * 3 + 2] ?? 0) - az;
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      if (!Number.isFinite(nx + ny + nz) || nx * nx + ny * ny + nz * nz < 1e-16) continue;
      for (const target of [ia, ib, ic]) {
        if (invalid[target] !== 1) continue;
        const offset = target * 3;
        accumulated[offset] = (accumulated[offset] ?? 0) + nx;
        accumulated[offset + 1] = (accumulated[offset + 1] ?? 0) + ny;
        accumulated[offset + 2] = (accumulated[offset + 2] ?? 0) + nz;
      }
    }

    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let index = 0; index < vertexCount; index += 1) {
      const x = positions[index * 3] ?? 0;
      const y = positions[index * 3 + 1] ?? 0;
      const z = positions[index * 3 + 2] ?? 0;
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        cx += x;
        cy += y;
        cz += z;
      }
    }
    cx /= Math.max(1, vertexCount);
    cy /= Math.max(1, vertexCount);
    cz /= Math.max(1, vertexCount);

    for (let index = 0; index < vertexCount; index += 1) {
      if (invalid[index] !== 1) continue;
      let nx = accumulated[index * 3] ?? 0;
      let ny = accumulated[index * 3 + 1] ?? 0;
      let nz = accumulated[index * 3 + 2] ?? 0;
      let length = Math.hypot(nx, ny, nz);
      if (!Number.isFinite(length) || length < 1e-8) {
        nx = (positions[index * 3] ?? 0) - cx;
        ny = (positions[index * 3 + 1] ?? 0) - cy;
        nz = (positions[index * 3 + 2] ?? 0) - cz;
        length = Math.hypot(nx, ny, nz);
      }
      if (!Number.isFinite(length) || length < 1e-8) {
        nx = 0;
        ny = 1;
        nz = 0;
        length = 1;
      }
      normals[index * 3] = nx / length;
      normals[index * 3 + 1] = ny / length;
      normals[index * 3 + 2] = nz / length;
    }
  }
}
