import type { NexusAssetInstance } from '../assets/types.js';
import { invalid, assertRecord, readBoolean, readEnum, readNumber, readOptionalString, readVec3 } from '../core/readers.js';
import type { Vec3 } from '../core/types.js';
import type { Nexus } from '../Nexus.js';
import type { NexusObject } from '../scene/types.js';
import type {
  NexusPhysicsBody,
  NexusPhysicsCollider,
  PhysicsBodyType,
  PhysicsJointType,
  PhysicsShape,
  PhysicsShapeType,
} from './types.js';

export const PHYSICS_BODY_TYPES: readonly PhysicsBodyType[] = [
  'dynamic',
  'fixed',
  'kinematicPosition',
  'kinematicVelocity',
];
export const PHYSICS_SHAPE_TYPES: readonly PhysicsShapeType[] = [
  'box',
  'sphere',
  'capsule',
  'cylinder',
  'cone',
  'trimesh',
];
export const PHYSICS_JOINT_TYPES: readonly PhysicsJointType[] = [
  'fixed',
  'revolute',
  'prismatic',
  'spherical',
  'rope',
  'spring',
];

export interface ResolvedPhysicsOptions {
  readonly nexus: Nexus | undefined;
  readonly gravity: Vec3;
  readonly fixedStep: number;
  readonly maxSubSteps: number;
  readonly interpolation: boolean;
  readonly autoUpdate: boolean;
}

export interface ResolvedBodyOptions {
  readonly name: string | undefined;
  readonly type: PhysicsBodyType;
  readonly position: Vec3;
  readonly rotation: Vec3;
  readonly linearVelocity: Vec3;
  readonly angularVelocity: Vec3;
  readonly linearDamping: number;
  readonly angularDamping: number;
  readonly gravityScale: number;
  readonly ccd: boolean;
  readonly canSleep: boolean;
  readonly enabled: boolean;
  readonly target: NexusObject | NexusAssetInstance | undefined;
  readonly interpolation: boolean;
}

export interface ResolvedColliderOptions {
  readonly name: string | undefined;
  readonly shape: PhysicsShape;
  readonly friction: number;
  readonly restitution: number;
  readonly density: number;
  readonly sensor: boolean;
  readonly enabled: boolean;
  readonly offset: Vec3;
  readonly rotation: Vec3;
}

export interface ResolvedJointMotor {
  readonly targetVelocity: number | undefined;
  readonly targetPosition: number | undefined;
  readonly stiffness: number | undefined;
  readonly damping: number | undefined;
  readonly factor: number | undefined;
}

export interface ResolvedJointOptions {
  readonly name: string | undefined;
  readonly type: PhysicsJointType;
  readonly bodyA: NexusPhysicsBody;
  readonly bodyB: NexusPhysicsBody;
  readonly anchorA: Vec3;
  readonly anchorB: Vec3;
  readonly axis: Vec3;
  readonly frameA: Vec3;
  readonly frameB: Vec3;
  readonly limits: readonly [number, number] | undefined;
  readonly motor: ResolvedJointMotor | undefined;
  readonly length: number;
  readonly stiffness: number;
  readonly damping: number;
  readonly contactsEnabled: boolean;
}

export interface ResolvedQueryOptions {
  readonly excludeSensors: boolean;
  readonly excludeFixed: boolean;
  readonly excludeDynamic: boolean;
  readonly excludeKinematic: boolean;
  readonly excludeBody: NexusPhysicsBody | undefined;
  readonly excludeCollider: NexusPhysicsCollider | undefined;
  readonly filter: ((collider: NexusPhysicsCollider) => boolean) | undefined;
}

export interface ResolvedRaycastOptions extends ResolvedQueryOptions {
  readonly maxDistance: number;
  readonly solid: boolean;
}

export interface ResolvedShapeCastOptions extends ResolvedQueryOptions {
  readonly maxDistance: number;
  readonly stopAtPenetration: boolean;
  readonly rotation: Vec3;
}

function isObject3DLike(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === 'object' &&
    (value as { isObject3D?: unknown }).isObject3D === true
  );
}

function isPhysicsTarget(value: unknown): value is NexusObject | NexusAssetInstance {
  if (value === null || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return isObject3DLike(record.mesh) || isObject3DLike(record.object);
}

function isPhysicsBodyLike(value: unknown): value is NexusPhysicsBody {
  if (value === null || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    typeof record.handle === 'number' &&
    typeof record.disposed === 'boolean' &&
    typeof record.addCollider === 'function'
  );
}

function isPhysicsColliderLike(value: unknown): value is NexusPhysicsCollider {
  if (value === null || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    typeof record.handle === 'number' &&
    typeof record.disposed === 'boolean' &&
    typeof record.dispose === 'function'
  );
}

function readRequiredEnum<T extends string>(
  value: unknown,
  path: string,
  allowed: readonly T[],
): T {
  if (value === undefined) {
    throw invalid(path, `${path} is required.`, `Use one of: ${allowed.join(', ')}.`);
  }
  return readEnum(value, path, allowed, allowed[0] as T);
}

function readPositiveNumber(value: unknown, path: string, fallback?: number): number {
  return readNumber(value, path, {
    ...(fallback !== undefined ? { fallback } : {}),
    min: 0.0001,
  });
}

/** Validates `createPhysics()` options. */
export function validatePhysicsOptions(value: unknown): ResolvedPhysicsOptions {
  if (value === undefined) {
    return {
      nexus: undefined,
      gravity: [0, -9.81, 0],
      fixedStep: 1 / 60,
      maxSubSteps: 8,
      interpolation: true,
      autoUpdate: false,
    };
  }
  const record = assertRecord(value, 'physics');
  let nexus: Nexus | undefined;
  if (record.nexus !== undefined) {
    const candidate = record.nexus;
    if (
      candidate === null ||
      typeof candidate !== 'object' ||
      typeof (candidate as { on?: unknown }).on !== 'function'
    ) {
      throw invalid(
        'physics.nexus',
        'physics.nexus must be a Nexus3D engine.',
        'Pass the value returned by createNexus().',
      );
    }
    nexus = candidate as Nexus;
  }
  const gravity = readVec3(record.gravity, 'physics.gravity', [0, -9.81, 0]);
  const fixedStep = readNumber(record.fixedStep, 'physics.fixedStep', {
    fallback: 1 / 60,
    min: 0.0001,
    max: 1,
  });
  const maxSubSteps = readNumber(record.maxSubSteps, 'physics.maxSubSteps', {
    fallback: 8,
    min: 1,
    max: 100,
    integer: true,
  });
  const interpolation = readBoolean(record.interpolation, 'physics.interpolation', true);
  const autoUpdate = readBoolean(record.autoUpdate, 'physics.autoUpdate', nexus !== undefined);
  if (autoUpdate && nexus === undefined) {
    throw invalid(
      'physics.autoUpdate',
      'physics.autoUpdate requires physics.nexus.',
      'Pass the Nexus3D engine or set autoUpdate to false.',
    );
  }
  return { nexus, gravity, fixedStep, maxSubSteps, interpolation, autoUpdate };
}

/** Validates `physics.addBody()` options. */
export function validateBodyOptions(value: unknown): ResolvedBodyOptions {
  if (value === undefined) {
    return {
      name: undefined,
      type: 'dynamic',
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
      linearDamping: 0,
      angularDamping: 0,
      gravityScale: 1,
      ccd: false,
      canSleep: true,
      enabled: true,
      target: undefined,
      interpolation: true,
    };
  }
  const record = assertRecord(value, 'physics.body');
  const name = readOptionalString(record.name, 'physics.body.name');
  if (name !== undefined && name.trim().length === 0) {
    throw invalid('physics.body.name', 'physics.body.name must not be empty.', 'Pass a non-empty name.');
  }
  const type = readEnum<PhysicsBodyType>(
    record.type,
    'physics.body.type',
    PHYSICS_BODY_TYPES,
    'dynamic',
  );
  const position = readVec3(record.position, 'physics.body.position', [0, 0, 0]);
  const rotation = readVec3(record.rotation, 'physics.body.rotation', [0, 0, 0]);
  const linearVelocity = readVec3(record.linearVelocity, 'physics.body.linearVelocity', [0, 0, 0]);
  const angularVelocity = readVec3(record.angularVelocity, 'physics.body.angularVelocity', [0, 0, 0]);
  const linearDamping = readNumber(record.linearDamping, 'physics.body.linearDamping', {
    fallback: 0,
    min: 0,
  });
  const angularDamping = readNumber(record.angularDamping, 'physics.body.angularDamping', {
    fallback: 0,
    min: 0,
  });
  const gravityScale = readNumber(record.gravityScale, 'physics.body.gravityScale', {
    fallback: 1,
    min: -100,
    max: 100,
  });
  const ccd = readBoolean(record.ccd, 'physics.body.ccd', false);
  const canSleep = readBoolean(record.canSleep, 'physics.body.canSleep', true);
  const enabled = readBoolean(record.enabled, 'physics.body.enabled', true);
  const interpolation = readBoolean(record.interpolation, 'physics.body.interpolation', true);
  let target: NexusObject | NexusAssetInstance | undefined;
  if (record.target !== undefined) {
    if (!isPhysicsTarget(record.target)) {
      throw invalid(
        'physics.body.target',
        'physics.body.target must be a scene object or asset instance.',
        'Pass a handle from scene.objects.add() or asset.instantiate().',
      );
    }
    if ((record.target as { disposed?: unknown }).disposed === true) {
      throw invalid(
        'physics.body.target',
        'physics.body.target is disposed.',
        'Pass a live scene object or asset instance.',
      );
    }
    target = record.target;
  }
  return {
    name,
    type,
    position,
    rotation,
    linearVelocity,
    angularVelocity,
    linearDamping,
    angularDamping,
    gravityScale,
    ccd,
    canSleep,
    enabled,
    target,
    interpolation,
  };
}

/** Validates a collider shape description. */
export function validateShape(value: unknown, path = 'physics.shape'): PhysicsShape {
  const record = assertRecord(value, path);
  const type = readRequiredEnum<PhysicsShapeType>(record.type, `${path}.type`, PHYSICS_SHAPE_TYPES);
  switch (type) {
    case 'box': {
      const halfExtents = readVec3(record.halfExtents, `${path}.halfExtents`);
      if (halfExtents[0] <= 0 || halfExtents[1] <= 0 || halfExtents[2] <= 0) {
        throw invalid(
          `${path}.halfExtents`,
          `${path}.halfExtents must contain three positive numbers.`,
          'Pass half sizes such as [1, 0.5, 1].',
        );
      }
      return { type, halfExtents };
    }
    case 'sphere':
      return { type, radius: readPositiveNumber(record.radius, `${path}.radius`) };
    case 'capsule':
    case 'cylinder':
    case 'cone':
      return {
        type,
        halfHeight: readPositiveNumber(record.halfHeight, `${path}.halfHeight`),
        radius: readPositiveNumber(record.radius, `${path}.radius`),
      };
    case 'trimesh': {
      const rawVertices = record.vertices;
      const rawIndices = record.indices;
      const verticesAreArray = Array.isArray(rawVertices) || rawVertices instanceof Float32Array;
      const indicesAreArray = Array.isArray(rawIndices) || rawIndices instanceof Uint32Array;
      if (!verticesAreArray || !indicesAreArray) {
        throw invalid(
          `${path}.vertices`,
          `${path} trimesh needs vertices and indices arrays.`,
          'Pass vertices as [x, y, z, ...] and indices as [a, b, c, ...].',
        );
      }
      const verticesList = Array.from(rawVertices as ArrayLike<number>);
      const indicesList = Array.from(rawIndices as ArrayLike<number>);
      if (verticesList.length < 9 || verticesList.length % 3 !== 0) {
        throw invalid(
          `${path}.vertices`,
          `${path}.vertices must contain at least three points.`,
          'Pass a flat array of x, y, z values.',
        );
      }
      for (const coordinate of verticesList) {
        if (typeof coordinate !== 'number' || !Number.isFinite(coordinate)) {
          throw invalid(
            `${path}.vertices`,
            `${path}.vertices must contain finite numbers.`,
            'Pass finite coordinates.',
          );
        }
      }
      if (indicesList.length < 3 || indicesList.length % 3 !== 0) {
        throw invalid(
          `${path}.indices`,
          `${path}.indices must contain at least one triangle.`,
          'Pass a flat array of triangle indices.',
        );
      }
      const vertexCount = verticesList.length / 3;
      for (const index of indicesList) {
        if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= vertexCount) {
          throw invalid(
            `${path}.indices`,
            `${path}.indices contains an invalid vertex index.`,
            `Use whole numbers from 0 to ${vertexCount - 1}.`,
          );
        }
      }
      return {
        type,
        vertices: new Float32Array(verticesList),
        indices: new Uint32Array(indicesList),
      };
    }
  }
}

/** Validates `body.addCollider()` options. */
export function validateColliderOptions(value: unknown): ResolvedColliderOptions {
  const record = assertRecord(value, 'physics.collider');
  if (record.shape === undefined) {
    throw invalid('physics.collider.shape', 'physics.collider.shape is required.', 'Pass a shape description.');
  }
  const shape = validateShape(record.shape, 'physics.collider.shape');
  const name = readOptionalString(record.name, 'physics.collider.name');
  if (name !== undefined && name.trim().length === 0) {
    throw invalid('physics.collider.name', 'physics.collider.name must not be empty.', 'Pass a non-empty name.');
  }
  const friction = readNumber(record.friction, 'physics.collider.friction', {
    fallback: 0.5,
    min: 0,
    max: 100,
  });
  const restitution = readNumber(record.restitution, 'physics.collider.restitution', {
    fallback: 0,
    min: 0,
    max: 1,
  });
  const density = readNumber(record.density, 'physics.collider.density', {
    fallback: 1,
    min: 0,
    max: 100000,
  });
  const sensor = readBoolean(record.sensor, 'physics.collider.sensor', false);
  const enabled = readBoolean(record.enabled, 'physics.collider.enabled', true);
  const offset = readVec3(record.offset, 'physics.collider.offset', [0, 0, 0]);
  const rotation = readVec3(record.rotation, 'physics.collider.rotation', [0, 0, 0]);
  return { name, shape, friction, restitution, density, sensor, enabled, offset, rotation };
}

function validateMotor(value: unknown, path: string): ResolvedJointMotor {
  const record = assertRecord(value, path);
  const targetVelocity =
    record.targetVelocity === undefined
      ? undefined
      : readNumber(record.targetVelocity, `${path}.targetVelocity`);
  const targetPosition =
    record.targetPosition === undefined
      ? undefined
      : readNumber(record.targetPosition, `${path}.targetPosition`);
  const stiffness =
    record.stiffness === undefined
      ? undefined
      : readNumber(record.stiffness, `${path}.stiffness`, { min: 0 });
  const damping =
    record.damping === undefined
      ? undefined
      : readNumber(record.damping, `${path}.damping`, { min: 0 });
  const factor =
    record.factor === undefined
      ? undefined
      : readNumber(record.factor, `${path}.factor`, { min: 0 });
  return { targetVelocity, targetPosition, stiffness, damping, factor };
}

/** Validates `physics.addJoint()` options. */
export function validateJointOptions(value: unknown): ResolvedJointOptions {
  const record = assertRecord(value, 'physics.joint');
  const type = readRequiredEnum<PhysicsJointType>(record.type, 'physics.joint.type', PHYSICS_JOINT_TYPES);
  if (!isPhysicsBodyLike(record.bodyA)) {
    throw invalid(
      'physics.joint.bodyA',
      'physics.joint.bodyA must be a physics body.',
      'Pass a handle from physics.addBody().',
    );
  }
  if (!isPhysicsBodyLike(record.bodyB)) {
    throw invalid(
      'physics.joint.bodyB',
      'physics.joint.bodyB must be a physics body.',
      'Pass a handle from physics.addBody().',
    );
  }
  const name = readOptionalString(record.name, 'physics.joint.name');
  if (name !== undefined && name.trim().length === 0) {
    throw invalid('physics.joint.name', 'physics.joint.name must not be empty.', 'Pass a non-empty name.');
  }
  const anchorA = readVec3(record.anchorA, 'physics.joint.anchorA', [0, 0, 0]);
  const anchorB = readVec3(record.anchorB, 'physics.joint.anchorB', [0, 0, 0]);
  const axis = readVec3(record.axis, 'physics.joint.axis', [0, 1, 0]);
  const frameA = readVec3(record.frameA, 'physics.joint.frameA', [0, 0, 0]);
  const frameB = readVec3(record.frameB, 'physics.joint.frameB', [0, 0, 0]);
  const length = readNumber(record.length, 'physics.joint.length', {
    fallback: 1,
    min: 0.0001,
  });
  const stiffness = readNumber(record.stiffness, 'physics.joint.stiffness', {
    fallback: 100,
    min: 0,
  });
  const damping = readNumber(record.damping, 'physics.joint.damping', {
    fallback: 10,
    min: 0,
  });
  const contactsEnabled = readBoolean(record.contactsEnabled, 'physics.joint.contactsEnabled', true);

  let limits: readonly [number, number] | undefined;
  if (record.limits !== undefined) {
    if (!Array.isArray(record.limits) || record.limits.length !== 2) {
      throw invalid(
        'physics.joint.limits',
        'physics.joint.limits must be [min, max].',
        'Pass two numbers.',
      );
    }
    const min = readNumber(record.limits[0], 'physics.joint.limits[0]');
    const max = readNumber(record.limits[1], 'physics.joint.limits[1]');
    if (min > max) {
      throw invalid(
        'physics.joint.limits',
        'physics.joint.limits min must not be greater than max.',
        'Pass [min, max] with min <= max.',
      );
    }
    limits = [min, max];
  }
  const motor = record.motor === undefined ? undefined : validateMotor(record.motor, 'physics.joint.motor');

  if ((type === 'revolute' || type === 'prismatic') && Math.hypot(axis[0], axis[1], axis[2]) === 0) {
    throw invalid(
      'physics.joint.axis',
      'physics.joint.axis must not be zero for revolute or prismatic joints.',
      'Pass a non-zero axis such as [0, 1, 0].',
    );
  }
  if (limits !== undefined && type !== 'revolute' && type !== 'prismatic') {
    throw invalid(
      'physics.joint.limits',
      'Limits are only supported by revolute and prismatic joints.',
      'Remove limits or use a revolute or prismatic joint.',
    );
  }
  if (motor !== undefined && type !== 'revolute' && type !== 'prismatic') {
    throw invalid(
      'physics.joint.motor',
      'Motors are only supported by revolute and prismatic joints.',
      'Remove the motor or use a revolute or prismatic joint.',
    );
  }

  return {
    name,
    type,
    bodyA: record.bodyA,
    bodyB: record.bodyB,
    anchorA,
    anchorB,
    axis,
    frameA,
    frameB,
    limits,
    motor,
    length,
    stiffness,
    damping,
    contactsEnabled,
  };
}

function validateQueryOptions(value: unknown, path: string): ResolvedQueryOptions {
  if (value === undefined) {
    return {
      excludeSensors: false,
      excludeFixed: false,
      excludeDynamic: false,
      excludeKinematic: false,
      excludeBody: undefined,
      excludeCollider: undefined,
      filter: undefined,
    };
  }
  const record = assertRecord(value, path);
  const excludeSensors = readBoolean(record.excludeSensors, `${path}.excludeSensors`, false);
  const excludeFixed = readBoolean(record.excludeFixed, `${path}.excludeFixed`, false);
  const excludeDynamic = readBoolean(record.excludeDynamic, `${path}.excludeDynamic`, false);
  const excludeKinematic = readBoolean(record.excludeKinematic, `${path}.excludeKinematic`, false);
  let excludeBody: NexusPhysicsBody | undefined;
  if (record.excludeBody !== undefined) {
    if (!isPhysicsBodyLike(record.excludeBody)) {
      throw invalid(
        `${path}.excludeBody`,
        `${path}.excludeBody must be a physics body.`,
        'Pass a handle from physics.addBody().',
      );
    }
    excludeBody = record.excludeBody;
  }
  let excludeCollider: NexusPhysicsCollider | undefined;
  if (record.excludeCollider !== undefined) {
    if (!isPhysicsColliderLike(record.excludeCollider)) {
      throw invalid(
        `${path}.excludeCollider`,
        `${path}.excludeCollider must be a physics collider.`,
        'Pass a handle from body.addCollider().',
      );
    }
    excludeCollider = record.excludeCollider;
  }
  let filter: ((collider: NexusPhysicsCollider) => boolean) | undefined;
  if (record.filter !== undefined) {
    if (typeof record.filter !== 'function') {
      throw invalid(`${path}.filter`, `${path}.filter must be a function.`, 'Pass a filter function.');
    }
    filter = record.filter as (collider: NexusPhysicsCollider) => boolean;
  }
  return {
    excludeSensors,
    excludeFixed,
    excludeDynamic,
    excludeKinematic,
    excludeBody,
    excludeCollider,
    filter,
  };
}

/** Validates raycast options. */
export function validateRaycastOptions(value: unknown): ResolvedRaycastOptions {
  const base = validateQueryOptions(value, 'physics.raycast');
  if (value === undefined) {
    return { ...base, maxDistance: 1000, solid: true };
  }
  const record = assertRecord(value, 'physics.raycast');
  const maxDistance = readNumber(record.maxDistance, 'physics.raycast.maxDistance', {
    fallback: 1000,
    min: 0.0001,
  });
  const solid = readBoolean(record.solid, 'physics.raycast.solid', true);
  return { ...base, maxDistance, solid };
}

/** Validates shape cast options. */
export function validateShapeCastOptions(value: unknown): ResolvedShapeCastOptions {
  const base = validateQueryOptions(value, 'physics.shapeCast');
  if (value === undefined) {
    return { ...base, maxDistance: 1000, stopAtPenetration: true, rotation: [0, 0, 0] };
  }
  const record = assertRecord(value, 'physics.shapeCast');
  const maxDistance = readNumber(record.maxDistance, 'physics.shapeCast.maxDistance', {
    fallback: 1000,
    min: 0.0001,
  });
  const stopAtPenetration = readBoolean(
    record.stopAtPenetration,
    'physics.shapeCast.stopAtPenetration',
    true,
  );
  const rotation = readVec3(record.rotation, 'physics.shapeCast.rotation', [0, 0, 0]);
  return { ...base, maxDistance, stopAtPenetration, rotation };
}

/** Validates query-only options. */
export function validateQueryOnlyOptions(value: unknown): ResolvedQueryOptions {
  return validateQueryOptions(value, 'physics.query');
}

/** Validates a direction vector and rejects zero vectors. */
export function validateDirection(value: unknown, path: string): Vec3 {
  const direction = readVec3(value, path);
  if (Math.hypot(direction[0], direction[1], direction[2]) === 0) {
    throw invalid(path, `${path} must not be zero.`, 'Pass a non-zero direction such as [0, -1, 0].');
  }
  return direction;
}

/** Validates a physics update delta. */
export function validatePhysicsDelta(value: unknown): number {
  return readNumber(value, 'physics.update.delta', { min: 0 });
}

