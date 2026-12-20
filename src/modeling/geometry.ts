import {
  BoxGeometry,
  BufferAttribute,
  CapsuleGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  LatheGeometry,
  Matrix4,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Vec3 } from '../core/types.js';
import type { ModelPrimitive } from './types.js';

/** Internal primitive description without transform or material fields. */
export type PrimitiveShape = ModelPrimitive;

function positive(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function segments(value: number | undefined, fallback: number, min = 1, max = 96): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** Builds a Three.js geometry for one primitive shape. */
export function createPrimitiveGeometry(shape: PrimitiveShape): BufferGeometry {
  switch (shape.shape) {
    case 'box': {
      const width = positive(shape.width, 1);
      const height = positive(shape.height, 1);
      const depth = positive(shape.depth, 1);
      const bevel = Math.min(Math.max(0, shape.bevel ?? 0), Math.min(width, height, depth) * 0.49);
      if (bevel > 0.0001) {
        return new RoundedBoxGeometry(
          width,
          height,
          depth,
          segments(shape.bevelSegments, 2, 1, 6),
          bevel,
        );
      }
      return new BoxGeometry(width, height, depth);
    }
    case 'roundedBox': {
      const width = positive(shape.width, 1);
      const height = positive(shape.height, 1);
      const depth = positive(shape.depth, 1);
      const radius = Math.min(Math.max(0.0001, shape.radius), Math.min(width, height, depth) * 0.49);
      return new RoundedBoxGeometry(
        width,
        height,
        depth,
        segments(shape.segments, 2, 1, 6),
        radius,
      );
    }
    case 'cylinder': {
      const bottom = positive(shape.radiusBottom ?? 0.5, 0.5);
      const top = shape.radiusTop === undefined ? bottom : Math.max(0, shape.radiusTop);
      return new CylinderGeometry(
        top,
        bottom,
        positive(shape.height, 1),
        segments(shape.radialSegments, 16, 3, 128),
        1,
        shape.openEnded === true,
      );
    }
    case 'sphere':
      return new SphereGeometry(
        positive(shape.radius, 1),
        segments(shape.widthSegments, 24, 3, 128),
        segments(shape.heightSegments, 16, 2, 96),
      );
    case 'capsule':
      return new CapsuleGeometry(
        positive(shape.radius, 0.5),
        positive(shape.length, 1),
        segments(shape.capSegments, 8, 2, 64),
        segments(shape.radialSegments, 16, 3, 96),
      );
    case 'torus':
      return new TorusGeometry(
        positive(shape.radius, 1),
        positive(shape.tube, 0.2),
        segments(shape.radialSegments, 12, 3, 96),
        segments(shape.tubularSegments, 32, 3, 256),
        shape.arc ?? Math.PI * 2,
      );
    case 'profile': {
      const outline = shape.points.filter((point) => point.length === 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]));
      const safe = outline.length >= 3 ? outline : [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] as const;
      const contour = new Shape();
      contour.moveTo(safe[0]?.[0] ?? -0.5, safe[0]?.[1] ?? -0.5);
      for (let index = 1; index < safe.length; index += 1) {
        contour.lineTo(safe[index]?.[0] ?? 0, safe[index]?.[1] ?? 0);
      }
      contour.closePath();
      const depth = positive(shape.depth, 0.1);
      const bevel = Math.max(0, Math.min(shape.bevel ?? 0, depth * 0.45));
      const geometry = new ExtrudeGeometry(contour, {
        depth,
        bevelEnabled: bevel > 0,
        bevelSize: bevel,
        bevelThickness: Math.max(0, shape.bevelThickness ?? bevel),
        bevelSegments: segments(shape.bevelSegments, 1, 1, 6),
        curveSegments: segments(shape.curveSegments, 8, 1, 32),
        steps: 1,
      });
      geometry.translate(0, 0, -depth / 2);
      return geometry;
    }
    case 'lathe': {
      const profile = shape.profile.filter((point) => point.length === 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]));
      const safe = profile.length >= 2 ? profile : [[0.01, -0.5], [0.5, -0.5], [0.5, 0.5], [0.01, 0.5]] as const;
      const points = safe.map(([radius, y]) => new Vector2(Math.max(0, radius), y));
      return new LatheGeometry(points, segments(shape.segments, 24, 3, 96));
    }
    case 'tube': {
      const points = shape.points.map((point) => new Vector3(point[0], point[1], point[2]));
      const curvePoints = points.length >= 2 ? points : [new Vector3(0, -0.5, 0), new Vector3(0, 0.5, 0)];
      const curve = new CatmullRomCurve3(curvePoints, shape.closed === true, 'centripetal');
      return new TubeGeometry(
        curve,
        segments(shape.tubularSegments, Math.max(8, curvePoints.length * 12), 2, 256),
        positive(shape.radius, 0.05),
        segments(shape.radialSegments, 10, 3, 64),
        shape.closed === true,
      );
    }
  }
}

/** Internal transform values applied to a primitive. */
export interface GeometryTransform {
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
}

/** Applies a local transform in degrees and meters to a geometry. */
export function applyGeometryTransform(geometry: BufferGeometry, transform: GeometryTransform): BufferGeometry {
  const quaternion = new Quaternion().setFromEuler(
    new Euler(
      (transform.rotation[0] * Math.PI) / 180,
      (transform.rotation[1] * Math.PI) / 180,
      (transform.rotation[2] * Math.PI) / 180,
      'XYZ',
    ),
  );
  const matrix = new Matrix4().compose(
    new Vector3(transform.position[0], transform.position[1], transform.position[2]),
    quaternion,
    new Vector3(transform.scale[0], transform.scale[1], transform.scale[2]),
  );
  geometry.applyMatrix4(matrix);
  return geometry;
}

/** Ensures standard attributes exist for merging and tangent generation. */
export function normalizeGeometry(geometry: BufferGeometry): BufferGeometry {
  const result = geometry.index !== null ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(result.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      result.deleteAttribute(name);
    }
  }
  const position = result.getAttribute('position');
  const count = position?.count ?? 0;
  if (result.getAttribute('normal') === undefined) {
    result.computeVertexNormals();
  }
  if (result.getAttribute('uv') === undefined) {
    result.setAttribute('uv', new BufferAttribute(new Float32Array(count * 2), 2));
  }
  result.morphAttributes = {};
  return result;
}

/** Merges shifted copies of one detail geometry into a single geometry. */
export function mergeDetailGeometries(geometries: readonly BufferGeometry[]): BufferGeometry {
  if (geometries.length === 0) return new BoxGeometry(0.001, 0.001, 0.001);
  if (geometries.length === 1) return geometries[0] as BufferGeometry;
  const merged = mergeGeometries([...geometries], false);
  if (merged !== null) return merged;
  const fallback = geometries[0] as BufferGeometry;
  return fallback;
}

/** Builds a tapered strut geometry between two points. */
export function strutBetween(
  from: Vec3,
  to: Vec3,
  width: number,
  depth: number,
): { geometry: BufferGeometry; position: Vec3; rotation: Vec3 } {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const length = Math.hypot(dx, dy, dz);
  const geometry = new RoundedBoxGeometry(width, Math.max(0.001, length), depth, 2, Math.min(width, depth) * 0.22);
  const position: Vec3 = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
  const yaw = Math.atan2(dx, dz);
  const pitch = Math.atan2(Math.hypot(dx, dz), dy);
  const rotation: Vec3 = [(pitch * 180) / Math.PI, (yaw * 180) / Math.PI, 0];
  return { geometry, position, rotation };
}

/** Counts triangles in one geometry. */
export function geometryTriangles(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position');
  const count = geometry.index !== null ? geometry.index.count : position?.count ?? 0;
  return Math.floor(count / 3);
}
