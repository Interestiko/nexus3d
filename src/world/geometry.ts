import {
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Vec3 } from '../core/types.js';
import type { WorldGeometryKind } from './types.js';

/** Creates a unit-sized geometry centered at the origin. */
export function createUnitGeometry(kind: WorldGeometryKind): BufferGeometry {
  switch (kind) {
    case 'box':
      return new BoxGeometry(1, 1, 1);
    case 'sphere':
      return new SphereGeometry(0.5, 12, 8);
    case 'cylinder':
      return new CylinderGeometry(0.5, 0.5, 1, 12, 1);
    case 'cone':
      return new ConeGeometry(0.5, 1, 12, 1);
  }
}

export function composeWorldMatrix(
  position: Vec3,
  rotationDegrees: Vec3,
  scale: Vec3,
  target = new Matrix4(),
): Matrix4 {
  const quaternion = new Quaternion().setFromEuler(
    new Euler(
      (rotationDegrees[0] * Math.PI) / 180,
      (rotationDegrees[1] * Math.PI) / 180,
      (rotationDegrees[2] * Math.PI) / 180,
      'XYZ',
    ),
  );
  return target.compose(
    new Vector3(position[0], position[1], position[2]),
    quaternion,
    new Vector3(scale[0], scale[1], scale[2]),
  );
}

/** Adds a solid color attribute to a geometry. */
export function setGeometryColor(geometry: BufferGeometry, color: Color): void {
  const position = geometry.getAttribute('position');
  const data = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    data[i * 3] = color.r;
    data[i * 3 + 1] = color.g;
    data[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new Float32BufferAttribute(data, 3));
}

/** Total byte size of geometry attributes and index data. */
export function geometryBytes(geometry: BufferGeometry): number {
  let bytes = 0;
  for (const attribute of Object.values(geometry.attributes)) {
    const interleaved = attribute as unknown as {
      isInterleavedBufferAttribute?: boolean;
      data?: { array: ArrayLike<number> & { byteLength?: number } };
      array?: ArrayLike<number> & { byteLength?: number };
      itemSize: number;
      count: number;
    };
    if (interleaved.isInterleavedBufferAttribute === true && interleaved.data !== undefined) {
      bytes += interleaved.data.array.byteLength ?? interleaved.data.array.length * 4;
    } else if (interleaved.array !== undefined && interleaved.array.byteLength !== undefined) {
      bytes += interleaved.array.byteLength;
    } else {
      bytes += interleaved.itemSize * interleaved.count * 4;
    }
  }
  if (geometry.index !== null) {
    bytes += geometry.index.array.byteLength;
  }
  return bytes;
}
