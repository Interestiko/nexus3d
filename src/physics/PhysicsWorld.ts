import RAPIER from '@dimforge/rapier3d-compat';
import type {
  Collider,
  ColliderDesc,
  ImpulseJoint,
  JointData,
  RigidBody,
  RigidBodyDesc,
  Shape,
  UnitImpulseJoint,
  World,
} from '@dimforge/rapier3d-compat';
import type { NexusAssetInstance } from '../assets/types.js';
import { NexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import { invalid, readBoolean, readNumber, readVec3 } from '../core/readers.js';
import type { Vec3 } from '../core/types.js';
import type { NexusObject } from '../scene/types.js';
import {
  eulerDegToQuat,
  lerpVec3,
  normalizeDirection,
  quatSlerp,
  quatToEulerDeg,
} from './math.js';
import type { Quat } from './math.js';
import type {
  NexusPhysicsBody,
  NexusPhysicsCollider,
  NexusPhysicsJoint,
  PhysicsBodyOptions,
  PhysicsBodyType,
  PhysicsColliderOptions,
  PhysicsJointOptions,
  PhysicsJointType,
  PhysicsQueryOptions,
  PhysicsRaycastHit,
  PhysicsRaycastOptions,
  PhysicsShape,
  PhysicsShapeCastHit,
  PhysicsShapeCastOptions,
  PhysicsSnapshot,
  PhysicsWorldApi,
} from './types.js';
import {
  validateBodyOptions,
  validateColliderOptions,
  validateDirection,
  validateJointOptions,
  validatePhysicsDelta,
  validateQueryOnlyOptions,
  validateRaycastOptions,
  validateShape,
  validateShapeCastOptions,
} from './validation.js';
import type {
  ResolvedBodyOptions,
  ResolvedColliderOptions,
  ResolvedJointOptions,
  ResolvedPhysicsOptions,
  ResolvedQueryOptions,
} from './validation.js';

function toRapierVec(v: Vec3): { x: number; y: number; z: number } {
  return { x: v[0], y: v[1], z: v[2] };
}

function isObject3DLike(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === 'object' &&
    (value as { isObject3D?: unknown }).isObject3D === true
  );
}

function getTargetObject(target: NexusObject | NexusAssetInstance): {
  position: { set(x: number, y: number, z: number): void };
  rotation: { set(x: number, y: number, z: number): void };
} | null {
  if ((target as { disposed?: unknown }).disposed === true) return null;
  const candidate = target as unknown as {
    mesh?: { position?: unknown; rotation?: unknown };
    object?: { position?: unknown; rotation?: unknown };
  };
  const object = isObject3DLike(candidate.mesh) ? candidate.mesh : candidate.object;
  if (object === undefined || !isObject3DLike(object)) return null;
  const transform = object as {
    position: { set(x: number, y: number, z: number): void };
    rotation: { set(x: number, y: number, z: number): void };
  };
  return transform;
}

function createColliderDesc(shape: PhysicsShape): ColliderDesc {
  switch (shape.type) {
    case 'box':
      return RAPIER.ColliderDesc.cuboid(
        shape.halfExtents[0],
        shape.halfExtents[1],
        shape.halfExtents[2],
      );
    case 'sphere':
      return RAPIER.ColliderDesc.ball(shape.radius);
    case 'capsule':
      return RAPIER.ColliderDesc.capsule(shape.halfHeight, shape.radius);
    case 'cylinder':
      return RAPIER.ColliderDesc.cylinder(shape.halfHeight, shape.radius);
    case 'cone':
      return RAPIER.ColliderDesc.cone(shape.halfHeight, shape.radius);
    case 'trimesh':
      return RAPIER.ColliderDesc.trimesh(
        shape.vertices as Float32Array,
        shape.indices as Uint32Array,
      );
  }
}

function createQueryShape(shape: PhysicsShape): Shape {
  switch (shape.type) {
    case 'box':
      return new RAPIER.Cuboid(shape.halfExtents[0], shape.halfExtents[1], shape.halfExtents[2]);
    case 'sphere':
      return new RAPIER.Ball(shape.radius);
    case 'capsule':
      return new RAPIER.Capsule(shape.halfHeight, shape.radius);
    case 'cylinder':
      return new RAPIER.Cylinder(shape.halfHeight, shape.radius);
    case 'cone':
      return new RAPIER.Cone(shape.halfHeight, shape.radius);
    case 'trimesh':
      return new RAPIER.TriMesh(shape.vertices as Float32Array, shape.indices as Uint32Array);
  }
}

function createJointData(options: ResolvedJointOptions): JointData {
  const anchorA = toRapierVec(options.anchorA);
  const anchorB = toRapierVec(options.anchorB);
  switch (options.type) {
    case 'fixed':
      return RAPIER.JointData.fixed(
        anchorA,
        eulerDegToQuat(options.frameA),
        anchorB,
        eulerDegToQuat(options.frameB),
      );
    case 'revolute':
      return RAPIER.JointData.revolute(
        anchorA,
        anchorB,
        toRapierVec(normalizeDirection(options.axis)),
      );
    case 'prismatic':
      return RAPIER.JointData.prismatic(
        anchorA,
        anchorB,
        toRapierVec(normalizeDirection(options.axis)),
      );
    case 'spherical':
      return RAPIER.JointData.spherical(anchorA, anchorB);
    case 'rope':
      return RAPIER.JointData.rope(options.length, anchorA, anchorB);
    case 'spring':
      return RAPIER.JointData.spring(
        options.length,
        options.stiffness,
        options.damping,
        anchorA,
        anchorB,
      );
  }
}

/** A rigid body in a physics world. */
export class PhysicsBody implements NexusPhysicsBody {
  readonly id: string;
  readonly name: string;
  readonly type: PhysicsBodyType;
  readonly target: NexusObject | NexusAssetInstance | null;
  readonly interpolation: boolean;
  readonly owner: PhysicsWorld;
  private readonly raw: RigidBody;
  private readonly colliderSet = new Set<PhysicsCollider>();
  private readonly jointSet = new Set<PhysicsJoint>();
  private disposedFlag = false;
  private prevPosition: [number, number, number];
  private prevRotation: Quat;
  private currentPosition: [number, number, number];
  private currentRotation: Quat;

  constructor(owner: PhysicsWorld, raw: RigidBody, options: ResolvedBodyOptions) {
    this.owner = owner;
    this.raw = raw;
    this.id = createId('body');
    this.name = options.name ?? this.id;
    this.type = options.type;
    this.target = options.target ?? null;
    this.interpolation = options.interpolation;
    this.prevPosition = [options.position[0], options.position[1], options.position[2]];
    this.currentPosition = [options.position[0], options.position[1], options.position[2]];
    this.prevRotation = eulerDegToQuat(options.rotation);
    this.currentRotation = { ...this.prevRotation };
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  get handle(): number {
    return this.raw.handle;
  }

  get colliderCount(): number {
    return this.colliderSet.size;
  }

  get jointCount(): number {
    return this.jointSet.size;
  }

  /** @internal Native Rapier body. */
  get rawBody(): RigidBody {
    return this.raw;
  }

  get position(): Vec3 {
    this.assertAlive();
    const t = this.raw.translation();
    return [t.x, t.y, t.z];
  }

  get rotation(): Vec3 {
    this.assertAlive();
    const r = this.raw.rotation();
    return quatToEulerDeg({ x: r.x, y: r.y, z: r.z, w: r.w });
  }

  get velocity(): Vec3 {
    this.assertAlive();
    const v = this.raw.linvel();
    return [v.x, v.y, v.z];
  }

  get angularVelocity(): Vec3 {
    this.assertAlive();
    const v = this.raw.angvel();
    return [v.x, v.y, v.z];
  }

  setPosition(position: Vec3, rotation?: Vec3): this {
    this.assertAlive();
    const p = readVec3(position, 'physics.body.position');
    let q: Quat | undefined;
    if (rotation !== undefined) {
      q = eulerDegToQuat(readVec3(rotation, 'physics.body.rotation'));
    }
    this.raw.setTranslation(toRapierVec(p), true);
    if (q !== undefined) this.raw.setRotation(q, true);
    this.currentPosition = [p[0], p[1], p[2]];
    this.prevPosition = [p[0], p[1], p[2]];
    if (q !== undefined) {
      this.currentRotation = { ...q };
      this.prevRotation = { ...q };
    }
    this.owner.syncBodyImmediate(this);
    return this;
  }

  setRotation(rotation: Vec3): this {
    this.assertAlive();
    const q = eulerDegToQuat(readVec3(rotation, 'physics.body.rotation'));
    this.raw.setRotation(q, true);
    this.currentRotation = { ...q };
    this.prevRotation = { ...q };
    this.owner.syncBodyImmediate(this);
    return this;
  }

  setLinearVelocity(velocity: Vec3): this {
    this.assertAlive();
    this.raw.setLinvel(toRapierVec(readVec3(velocity, 'physics.body.linearVelocity')), true);
    return this;
  }

  setAngularVelocity(angularVelocity: Vec3): this {
    this.assertAlive();
    this.raw.setAngvel(toRapierVec(readVec3(angularVelocity, 'physics.body.angularVelocity')), true);
    return this;
  }

  applyImpulse(impulse: Vec3, wakeUp = true): this {
    this.assertAlive();
    const value = readVec3(impulse, 'physics.body.impulse');
    const wake = readBoolean(wakeUp, 'physics.body.wakeUp', true);
    this.raw.applyImpulse(toRapierVec(value), wake);
    return this;
  }

  applyTorqueImpulse(impulse: Vec3, wakeUp = true): this {
    this.assertAlive();
    const value = readVec3(impulse, 'physics.body.torqueImpulse');
    const wake = readBoolean(wakeUp, 'physics.body.wakeUp', true);
    this.raw.applyTorqueImpulse(toRapierVec(value), wake);
    return this;
  }

  applyImpulseAtPoint(impulse: Vec3, point: Vec3, wakeUp = true): this {
    this.assertAlive();
    const value = readVec3(impulse, 'physics.body.impulse');
    const at = readVec3(point, 'physics.body.point');
    const wake = readBoolean(wakeUp, 'physics.body.wakeUp', true);
    this.raw.applyImpulseAtPoint(toRapierVec(value), toRapierVec(at), wake);
    return this;
  }

  setEnabled(enabled: boolean): this {
    this.assertAlive();
    this.raw.setEnabled(readBoolean(enabled, 'physics.body.enabled', true));
    return this;
  }

  setGravityScale(scale: number): this {
    this.assertAlive();
    const value = readNumber(scale, 'physics.body.gravityScale', { min: -100, max: 100 });
    this.raw.setGravityScale(value, true);
    return this;
  }

  setLinearDamping(damping: number): this {
    this.assertAlive();
    this.raw.setLinearDamping(readNumber(damping, 'physics.body.linearDamping', { min: 0 }));
    return this;
  }

  setAngularDamping(damping: number): this {
    this.assertAlive();
    this.raw.setAngularDamping(readNumber(damping, 'physics.body.angularDamping', { min: 0 }));
    return this;
  }

  setNextKinematicPosition(position: Vec3, rotation?: Vec3): this {
    this.assertAlive();
    if (this.type !== 'kinematicPosition') {
      throw invalid(
        'physics.body.type',
        'setNextKinematicPosition requires a kinematicPosition body.',
        'Create the body with type: "kinematicPosition".',
      );
    }
    const p = readVec3(position, 'physics.body.position');
    this.raw.setNextKinematicTranslation(toRapierVec(p));
    if (rotation !== undefined) {
      this.raw.setNextKinematicRotation(eulerDegToQuat(readVec3(rotation, 'physics.body.rotation')));
    }
    return this;
  }

  setNextKinematicVelocity(velocity: Vec3, angularVelocity?: Vec3): this {
    this.assertAlive();
    if (this.type !== 'kinematicVelocity') {
      throw invalid(
        'physics.body.type',
        'setNextKinematicVelocity requires a kinematicVelocity body.',
        'Create the body with type: "kinematicVelocity".',
      );
    }
    this.raw.setLinvel(toRapierVec(readVec3(velocity, 'physics.body.linearVelocity')), true);
    if (angularVelocity !== undefined) {
      this.raw.setAngvel(
        toRapierVec(readVec3(angularVelocity, 'physics.body.angularVelocity')),
        true,
      );
    }
    return this;
  }

  addCollider(options: PhysicsColliderOptions): NexusPhysicsCollider {
    this.assertAlive();
    return this.owner.addCollider(this, options);
  }

  removeCollider(collider: NexusPhysicsCollider): void {
    this.assertAlive();
    if (!(collider instanceof PhysicsCollider) || collider.body !== this) {
      throw invalid(
        'physics.body.collider',
        'The collider does not belong to this body.',
        'Pass a collider from body.addCollider().',
      );
    }
    collider.dispose();
  }

  colliders(): readonly NexusPhysicsCollider[] {
    return [...this.colliderSet];
  }

  joints(): readonly NexusPhysicsJoint[] {
    return [...this.jointSet];
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.owner.removeBody(this);
  }

  /** @internal */
  assertAliveInternal(): void {
    if (this.disposedFlag || this.owner.disposed) {
      throw new NexusError('DISPOSED', 'This physics body is disposed.', {
        hint: 'Create a new body with physics.addBody().',
      });
    }
  }

  /** @internal */
  addColliderInternal(collider: PhysicsCollider): void {
    this.colliderSet.add(collider);
  }

  /** @internal */
  removeColliderInternal(collider: PhysicsCollider): void {
    this.colliderSet.delete(collider);
  }

  /** @internal */
  addJointInternal(joint: PhysicsJoint): void {
    this.jointSet.add(joint);
  }

  /** @internal */
  removeJointInternal(joint: PhysicsJoint): void {
    this.jointSet.delete(joint);
  }

  /** @internal */
  markDisposed(): void {
    this.disposedFlag = true;
  }

  /** @internal */
  capturePrevious(): void {
    this.prevPosition = [this.currentPosition[0], this.currentPosition[1], this.currentPosition[2]];
    this.prevRotation = { ...this.currentRotation };
  }

  /** @internal */
  captureCurrent(): void {
    const t = this.raw.translation();
    this.currentPosition = [t.x, t.y, t.z];
    const r = this.raw.rotation();
    this.currentRotation = { x: r.x, y: r.y, z: r.z, w: r.w };
  }

  /** @internal */
  getInterpolated(alpha: number): { position: Vec3; rotation: Quat } {
    if (alpha >= 1) {
      return { position: this.currentPosition, rotation: this.currentRotation };
    }
    return {
      position: lerpVec3(this.prevPosition, this.currentPosition, alpha),
      rotation: quatSlerp(this.prevRotation, this.currentRotation, alpha),
    };
  }

  private assertAlive(): void {
    this.assertAliveInternal();
  }
}

/** A collider attached to a physics body. */
export class PhysicsCollider implements NexusPhysicsCollider {
  readonly id: string;
  readonly name: string;
  readonly body: PhysicsBody;
  readonly shape: PhysicsShape;
  readonly owner: PhysicsWorld;
  private readonly raw: Collider;
  private disposedFlag = false;

  constructor(owner: PhysicsWorld, raw: Collider, body: PhysicsBody, options: ResolvedColliderOptions) {
    this.owner = owner;
    this.raw = raw;
    this.body = body;
    this.id = createId('collider');
    this.name = options.name ?? this.id;
    this.shape = options.shape;
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  get handle(): number {
    return this.raw.handle;
  }

  get sensor(): boolean {
    return this.raw.isSensor();
  }

  /** @internal Native Rapier collider. */
  get rawCollider(): Collider {
    return this.raw;
  }

  get friction(): number {
    this.assertAlive();
    return this.raw.friction();
  }

  get restitution(): number {
    this.assertAlive();
    return this.raw.restitution();
  }

  get density(): number {
    this.assertAlive();
    return this.raw.density();
  }

  setFriction(value: number): this {
    this.assertAlive();
    this.raw.setFriction(readNumber(value, 'physics.collider.friction', { min: 0, max: 100 }));
    return this;
  }

  setRestitution(value: number): this {
    this.assertAlive();
    this.raw.setRestitution(
      readNumber(value, 'physics.collider.restitution', { min: 0, max: 1 }),
    );
    return this;
  }

  setDensity(value: number): this {
    this.assertAlive();
    this.raw.setDensity(readNumber(value, 'physics.collider.density', { min: 0, max: 100000 }));
    return this;
  }

  setSensor(sensor: boolean): this {
    this.assertAlive();
    this.raw.setSensor(readBoolean(sensor, 'physics.collider.sensor', false));
    return this;
  }

  setEnabled(enabled: boolean): this {
    this.assertAlive();
    this.raw.setEnabled(readBoolean(enabled, 'physics.collider.enabled', true));
    return this;
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.owner.removeCollider(this);
  }

  /** @internal */
  markDisposed(): void {
    this.disposedFlag = true;
  }

  private assertAlive(): void {
    if (this.disposedFlag || this.owner.disposed) {
      throw new NexusError('DISPOSED', 'This physics collider is disposed.', {
        hint: 'Add a new collider with body.addCollider().',
      });
    }
  }
}

/** A joint between two physics bodies. */
export class PhysicsJoint implements NexusPhysicsJoint {
  readonly id: string;
  readonly name: string;
  readonly type: PhysicsJointType;
  readonly bodyA: PhysicsBody;
  readonly bodyB: PhysicsBody;
  readonly owner: PhysicsWorld;
  private readonly raw: ImpulseJoint;
  private disposedFlag = false;

  constructor(
    owner: PhysicsWorld,
    raw: ImpulseJoint,
    options: ResolvedJointOptions,
    bodyA: PhysicsBody,
    bodyB: PhysicsBody,
  ) {
    this.owner = owner;
    this.raw = raw;
    this.bodyA = bodyA;
    this.bodyB = bodyB;
    this.id = createId('joint');
    this.name = options.name ?? this.id;
    this.type = options.type;
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  get handle(): number {
    return this.raw.handle;
  }

  /** @internal Native Rapier joint. */
  get rawJoint(): ImpulseJoint {
    return this.raw;
  }

  setLimits(min: number, max: number): this {
    this.assertAlive();
    this.assertUnitJoint('limits');
    const lo = readNumber(min, 'physics.joint.limits.min');
    const hi = readNumber(max, 'physics.joint.limits.max');
    if (lo > hi) {
      throw invalid(
        'physics.joint.limits',
        'physics.joint.limits min must not be greater than max.',
        'Pass [min, max] with min <= max.',
      );
    }
    (this.raw as UnitImpulseJoint).setLimits(lo, hi);
    return this;
  }

  configureMotorVelocity(targetVelocity: number, factor: number): this {
    this.assertAlive();
    this.assertUnitJoint('motors');
    const velocity = readNumber(targetVelocity, 'physics.joint.motor.targetVelocity');
    const gain = readNumber(factor, 'physics.joint.motor.factor', { min: 0 });
    (this.raw as UnitImpulseJoint).configureMotorVelocity(velocity, gain);
    return this;
  }

  configureMotorPosition(targetPosition: number, stiffness: number, damping: number): this {
    this.assertAlive();
    this.assertUnitJoint('motors');
    const position = readNumber(targetPosition, 'physics.joint.motor.targetPosition');
    const k = readNumber(stiffness, 'physics.joint.motor.stiffness', { min: 0 });
    const d = readNumber(damping, 'physics.joint.motor.damping', { min: 0 });
    (this.raw as UnitImpulseJoint).configureMotorPosition(position, k, d);
    return this;
  }

  setContactsEnabled(enabled: boolean): this {
    this.assertAlive();
    this.raw.setContactsEnabled(readBoolean(enabled, 'physics.joint.contactsEnabled', true));
    return this;
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.owner.removeJoint(this);
  }

  /** @internal */
  markDisposed(): void {
    this.disposedFlag = true;
  }

  private assertUnitJoint(feature: string): void {
    if (this.type !== 'revolute' && this.type !== 'prismatic') {
      throw invalid(
        'physics.joint.type',
        `${feature} are only supported by revolute and prismatic joints.`,
        'Use a revolute or prismatic joint.',
      );
    }
  }

  private assertAlive(): void {
    if (this.disposedFlag || this.owner.disposed) {
      throw new NexusError('DISPOSED', 'This physics joint is disposed.', {
        hint: 'Create a new joint with physics.addJoint().',
      });
    }
  }
}

/** Owns one Rapier world with fixed-step updates and transform interpolation. */
export class PhysicsWorld implements PhysicsWorldApi {
  private readonly world: World;
  private readonly fixedStepValue: number;
  private readonly maxSubStepsValue: number;
  private readonly interpolationValue: boolean;
  private readonly bodies = new Map<string, PhysicsBody>();
  private readonly bodyByHandle = new Map<number, PhysicsBody>();
  private readonly colliders = new Map<string, PhysicsCollider>();
  private readonly colliderByHandle = new Map<number, PhysicsCollider>();
  private readonly joints = new Map<string, PhysicsJoint>();
  private accumulatorValue = 0;
  private stepsValue = 0;
  private disposedFlag = false;
  private unsubscribeFrame: (() => void) | null = null;
  private unsubscribeDispose: (() => void) | null = null;

  constructor(options: ResolvedPhysicsOptions) {
    this.world = new RAPIER.World(toRapierVec(options.gravity));
    this.world.timestep = options.fixedStep;
    this.fixedStepValue = options.fixedStep;
    this.maxSubStepsValue = options.maxSubSteps;
    this.interpolationValue = options.interpolation;
    if (options.nexus !== undefined && options.autoUpdate) {
      const nexus = options.nexus;
      this.unsubscribeFrame = nexus.on('frame', ({ delta }) => {
        if (!this.disposedFlag) this.update(delta);
      });
      this.unsubscribeDispose = nexus.on('dispose', () => {
        if (!this.disposedFlag) this.dispose();
      });
    }
  }

  get gravity(): Vec3 {
    const g = this.world.gravity;
    return [g.x, g.y, g.z];
  }

  get fixedStep(): number {
    return this.fixedStepValue;
  }

  get maxSubSteps(): number {
    return this.maxSubStepsValue;
  }

  get interpolation(): boolean {
    return this.interpolationValue;
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  get bodyCount(): number {
    return this.bodies.size;
  }

  get colliderCount(): number {
    return this.colliders.size;
  }

  get jointCount(): number {
    return this.joints.size;
  }

  addBody(options?: PhysicsBodyOptions): NexusPhysicsBody {
    this.assertAlive();
    const resolved = validateBodyOptions(options);
    const desc = this.createRigidBodyDesc(resolved);
    const raw = this.world.createRigidBody(desc);
    const body = new PhysicsBody(this, raw, resolved);
    this.bodies.set(body.id, body);
    this.bodyByHandle.set(raw.handle, body);
    if (body.target !== null) this.syncBody(body, 1);
    return body;
  }

  addJoint(options: PhysicsJointOptions): NexusPhysicsJoint {
    this.assertAlive();
    const resolved = validateJointOptions(options);
    const bodyA = resolved.bodyA;
    const bodyB = resolved.bodyB;
    if (!(bodyA instanceof PhysicsBody) || !(bodyB instanceof PhysicsBody)) {
      throw invalid(
        'physics.joint.bodyA',
        'Joint bodies must come from physics.addBody().',
        'Pass body handles from the same physics world.',
      );
    }
    if (bodyA.owner !== this || bodyB.owner !== this) {
      throw invalid(
        'physics.joint.bodyA',
        'Joint bodies belong to another physics world.',
        'Pass body handles from the same physics world.',
      );
    }
    bodyA.assertAliveInternal();
    bodyB.assertAliveInternal();
    if (bodyA === bodyB) {
      throw invalid(
        'physics.joint.bodyB',
        'A joint needs two different bodies.',
        'Pass a different body for bodyB.',
      );
    }
    const data = createJointData(resolved);
    const raw = this.world.createImpulseJoint(data, bodyA.rawBody, bodyB.rawBody, true);
    const joint = new PhysicsJoint(this, raw, resolved, bodyA, bodyB);
    this.joints.set(joint.id, joint);
    bodyA.addJointInternal(joint);
    bodyB.addJointInternal(joint);
    joint.setContactsEnabled(resolved.contactsEnabled);
    if (resolved.limits !== undefined) {
      joint.setLimits(resolved.limits[0], resolved.limits[1]);
    }
    const motor = resolved.motor;
    if (motor !== undefined) {
      if (motor.targetPosition !== undefined && motor.targetVelocity !== undefined) {
        (raw as UnitImpulseJoint).configureMotor(
          motor.targetPosition,
          motor.targetVelocity,
          motor.stiffness ?? 0,
          motor.damping ?? 0,
        );
      } else if (motor.targetPosition !== undefined) {
        joint.configureMotorPosition(
          motor.targetPosition,
          motor.stiffness ?? 0,
          motor.damping ?? 0,
        );
      } else if (motor.targetVelocity !== undefined) {
        joint.configureMotorVelocity(motor.targetVelocity, motor.factor ?? 1);
      }
    }
    return joint;
  }

  setGravity(gravity: Vec3): this {
    this.assertAlive();
    const value = readVec3(gravity, 'physics.gravity');
    this.world.gravity.x = value[0];
    this.world.gravity.y = value[1];
    this.world.gravity.z = value[2];
    return this;
  }

  update(deltaSeconds: number): number {
    this.assertAlive();
    const delta = validatePhysicsDelta(deltaSeconds);
    if (delta === 0) {
      this.syncInterpolated();
      return 0;
    }
    const maxDelta = this.fixedStepValue * this.maxSubStepsValue;
    this.accumulatorValue = Math.min(this.accumulatorValue + delta, maxDelta);
    let steps = 0;
    while (
      this.accumulatorValue + 1e-9 >= this.fixedStepValue &&
      steps < this.maxSubStepsValue
    ) {
      this.stepInternal();
      this.accumulatorValue = Math.max(0, this.accumulatorValue - this.fixedStepValue);
      steps += 1;
    }
    this.syncInterpolated();
    return steps;
  }

  step(): this {
    this.assertAlive();
    this.stepInternal();
    this.accumulatorValue = 0;
    this.syncAll(1);
    return this;
  }

  sync(): this {
    this.assertAlive();
    this.syncAll(1);
    return this;
  }

  raycast(origin: Vec3, direction: Vec3, options?: PhysicsRaycastOptions): PhysicsRaycastHit | null {
    this.assertAlive();
    const originVec = readVec3(origin, 'physics.raycast.origin');
    const dirVec = normalizeDirection(validateDirection(direction, 'physics.raycast.direction'));
    const resolved = validateRaycastOptions(options);
    this.updateQueryPipeline();
    const ray = new RAPIER.Ray(toRapierVec(originVec), toRapierVec(dirVec));
    const filter = this.buildFilter(resolved);
    const hit = this.world.castRayAndGetNormal(
      ray,
      resolved.maxDistance,
      resolved.solid,
      filter.flags,
      undefined,
      filter.excludeCollider,
      filter.excludeBody,
      filter.predicate,
    );
    if (hit === null) return null;
    const collider = this.colliderByHandle.get(hit.collider.handle);
    if (collider === undefined || collider.disposed) return null;
    return {
      collider,
      body: collider.body,
      distance: hit.toi,
      point: [
        originVec[0] + dirVec[0] * hit.toi,
        originVec[1] + dirVec[1] * hit.toi,
        originVec[2] + dirVec[2] * hit.toi,
      ],
      normal: [hit.normal.x, hit.normal.y, hit.normal.z],
    };
  }

  raycastAll(origin: Vec3, direction: Vec3, options?: PhysicsRaycastOptions): PhysicsRaycastHit[] {
    this.assertAlive();
    const originVec = readVec3(origin, 'physics.raycast.origin');
    const dirVec = normalizeDirection(validateDirection(direction, 'physics.raycast.direction'));
    const resolved = validateRaycastOptions(options);
    this.updateQueryPipeline();
    const ray = new RAPIER.Ray(toRapierVec(originVec), toRapierVec(dirVec));
    const filter = this.buildFilter(resolved);
    const hits: PhysicsRaycastHit[] = [];
    this.world.intersectionsWithRay(
      ray,
      resolved.maxDistance,
      resolved.solid,
      (intersect) => {
        const collider = this.colliderByHandle.get(intersect.collider.handle);
        if (collider !== undefined && !collider.disposed) {
          hits.push({
            collider,
            body: collider.body,
            distance: intersect.toi,
            point: [
              originVec[0] + dirVec[0] * intersect.toi,
              originVec[1] + dirVec[1] * intersect.toi,
              originVec[2] + dirVec[2] * intersect.toi,
            ],
            normal: [intersect.normal.x, intersect.normal.y, intersect.normal.z],
          });
        }
        return true;
      },
      filter.flags,
      undefined,
      filter.excludeCollider,
      filter.excludeBody,
      filter.predicate,
    );
    hits.sort((a, b) => a.distance - b.distance);
    return hits;
  }

  queryPoint(point: Vec3, options?: PhysicsQueryOptions): NexusPhysicsCollider[] {
    this.assertAlive();
    const pointVec = readVec3(point, 'physics.query.point');
    const resolved = validateQueryOnlyOptions(options);
    this.updateQueryPipeline();
    const filter = this.buildFilter(resolved);
    const result: NexusPhysicsCollider[] = [];
    this.world.intersectionsWithPoint(
      toRapierVec(pointVec),
      (rawCollider) => {
        const collider = this.colliderByHandle.get(rawCollider.handle);
        if (collider !== undefined && !collider.disposed) result.push(collider);
        return true;
      },
      filter.flags,
      undefined,
      filter.excludeCollider,
      filter.excludeBody,
      filter.predicate,
    );
    return result;
  }

  queryShape(
    shape: PhysicsShape,
    position: Vec3,
    rotation?: Vec3,
    options?: PhysicsQueryOptions,
  ): NexusPhysicsCollider[] {
    this.assertAlive();
    const resolvedShape = validateShape(shape, 'physics.query.shape');
    const positionVec = readVec3(position, 'physics.query.position');
    const rotationVec = readVec3(rotation, 'physics.query.rotation', [0, 0, 0]);
    const resolved = validateQueryOnlyOptions(options);
    this.updateQueryPipeline();
    const filter = this.buildFilter(resolved);
    const queryShape = createQueryShape(resolvedShape);
    const result: NexusPhysicsCollider[] = [];
    this.world.intersectionsWithShape(
      toRapierVec(positionVec),
      eulerDegToQuat(rotationVec),
      queryShape,
      (rawCollider) => {
        const collider = this.colliderByHandle.get(rawCollider.handle);
        if (collider !== undefined && !collider.disposed) result.push(collider);
        return true;
      },
      filter.flags,
      undefined,
      filter.excludeCollider,
      filter.excludeBody,
      filter.predicate,
    );
    return result;
  }

  shapeCast(
    shape: PhysicsShape,
    position: Vec3,
    direction: Vec3,
    options?: PhysicsShapeCastOptions,
  ): PhysicsShapeCastHit | null {
    this.assertAlive();
    const resolvedShape = validateShape(shape, 'physics.shapeCast.shape');
    const positionVec = readVec3(position, 'physics.shapeCast.position');
    const dirVec = normalizeDirection(validateDirection(direction, 'physics.shapeCast.direction'));
    const resolved = validateShapeCastOptions(options);
    this.updateQueryPipeline();
    const filter = this.buildFilter(resolved);
    const queryShape = createQueryShape(resolvedShape);
    const rotationQuat = eulerDegToQuat(resolved.rotation);
    const hit = this.world.castShape(
      toRapierVec(positionVec),
      rotationQuat,
      toRapierVec(dirVec),
      queryShape,
      resolved.maxDistance,
      resolved.stopAtPenetration,
      filter.flags,
      undefined,
      filter.excludeCollider,
      filter.excludeBody,
      filter.predicate,
    );
    if (hit === null) return null;
    const collider = this.colliderByHandle.get(hit.collider.handle);
    if (collider === undefined || collider.disposed) return null;
    return {
      collider,
      body: collider.body,
      distance: hit.toi,
      point: [hit.witness1.x, hit.witness1.y, hit.witness1.z],
      normal: [hit.normal1.x, hit.normal1.y, hit.normal1.z],
    };
  }

  snapshot(): PhysicsSnapshot {
    return {
      bodies: this.bodies.size,
      colliders: this.colliders.size,
      joints: this.joints.size,
      steps: this.stepsValue,
      fixedStep: this.fixedStepValue,
      maxSubSteps: this.maxSubStepsValue,
      accumulator: this.accumulatorValue,
      interpolation: this.interpolationValue,
      disposed: this.disposedFlag,
    };
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    this.unsubscribeFrame?.();
    this.unsubscribeFrame = null;
    this.unsubscribeDispose?.();
    this.unsubscribeDispose = null;
    for (const joint of [...this.joints.values()]) {
      try {
        this.removeJoint(joint);
      } catch {
        // Continue releasing the remaining resources.
      }
    }
    for (const collider of [...this.colliders.values()]) {
      try {
        this.removeCollider(collider);
      } catch {
        // Continue releasing the remaining resources.
      }
    }
    for (const body of [...this.bodies.values()]) {
      try {
        this.removeBody(body);
      } catch {
        // Continue releasing the remaining resources.
      }
    }
    this.joints.clear();
    this.colliders.clear();
    this.bodies.clear();
    this.bodyByHandle.clear();
    this.colliderByHandle.clear();
    try {
      this.world.free();
    } catch {
      // The native world may already be released.
    }
  }

  /** @internal */
  addCollider(body: PhysicsBody, options: PhysicsColliderOptions): PhysicsCollider {
    this.assertAlive();
    body.assertAliveInternal();
    const resolved = validateColliderOptions(options);
    const desc = createColliderDesc(resolved.shape);
    desc
      .setFriction(resolved.friction)
      .setRestitution(resolved.restitution)
      .setDensity(resolved.density)
      .setSensor(resolved.sensor)
      .setEnabled(resolved.enabled)
      .setTranslation(resolved.offset[0], resolved.offset[1], resolved.offset[2])
      .setRotation(eulerDegToQuat(resolved.rotation));
    const raw = this.world.createCollider(desc, body.rawBody);
    const collider = new PhysicsCollider(this, raw, body, resolved);
    body.addColliderInternal(collider);
    this.colliders.set(collider.id, collider);
    this.colliderByHandle.set(raw.handle, collider);
    return collider;
  }

  /** @internal */
  removeBody(body: PhysicsBody): void {
    if (body.disposed) return;
    for (const joint of [...body.joints()]) {
      if (joint instanceof PhysicsJoint) joint.dispose();
    }
    for (const collider of [...body.colliders()]) {
      if (collider instanceof PhysicsCollider) collider.dispose();
    }
    const handle = body.rawBody.handle;
    this.world.removeRigidBody(body.rawBody);
    this.bodies.delete(body.id);
    this.bodyByHandle.delete(handle);
    body.markDisposed();
  }

  /** @internal */
  removeCollider(collider: PhysicsCollider): void {
    if (collider.disposed) return;
    const handle = collider.rawCollider.handle;
    this.world.removeCollider(collider.rawCollider, true);
    this.colliders.delete(collider.id);
    this.colliderByHandle.delete(handle);
    collider.body.removeColliderInternal(collider);
    collider.markDisposed();
  }

  /** @internal */
  removeJoint(joint: PhysicsJoint): void {
    if (joint.disposed) return;
    this.world.removeImpulseJoint(joint.rawJoint, true);
    this.joints.delete(joint.id);
    joint.bodyA.removeJointInternal(joint);
    joint.bodyB.removeJointInternal(joint);
    joint.markDisposed();
  }

  /** @internal */
  syncBodyImmediate(body: PhysicsBody): void {
    this.syncBody(body, 1);
  }

  private createRigidBodyDesc(options: ResolvedBodyOptions): RigidBodyDesc {
    let desc: RigidBodyDesc;
    switch (options.type) {
      case 'dynamic':
        desc = RAPIER.RigidBodyDesc.dynamic();
        break;
      case 'fixed':
        desc = RAPIER.RigidBodyDesc.fixed();
        break;
      case 'kinematicPosition':
        desc = RAPIER.RigidBodyDesc.kinematicPositionBased();
        break;
      case 'kinematicVelocity':
        desc = RAPIER.RigidBodyDesc.kinematicVelocityBased();
        break;
    }
    desc
      .setTranslation(options.position[0], options.position[1], options.position[2])
      .setRotation(eulerDegToQuat(options.rotation))
      .setLinvel(options.linearVelocity[0], options.linearVelocity[1], options.linearVelocity[2])
      .setAngvel(toRapierVec(options.angularVelocity))
      .setLinearDamping(options.linearDamping)
      .setAngularDamping(options.angularDamping)
      .setGravityScale(options.gravityScale)
      .setCcdEnabled(options.ccd)
      .setCanSleep(options.canSleep)
      .setEnabled(options.enabled);
    return desc;
  }

  private updateQueryPipeline(): void {
    this.world.queryPipeline.update(this.world.bodies, this.world.colliders);
  }

  private stepInternal(): void {
    for (const body of this.bodies.values()) body.capturePrevious();
    this.world.step();
    this.stepsValue += 1;
    for (const body of this.bodies.values()) body.captureCurrent();
  }

  private syncInterpolated(): void {
    const alpha = this.interpolationValue
      ? Math.max(0, Math.min(1, this.accumulatorValue / this.fixedStepValue))
      : 1;
    this.syncAll(alpha);
  }

  private syncAll(alpha: number): void {
    for (const body of this.bodies.values()) {
      if (body.target !== null) this.syncBody(body, alpha);
    }
  }

  private syncBody(body: PhysicsBody, alpha: number): void {
    const target = body.target;
    if (target === null) return;
    const object = getTargetObject(target);
    if (object === null) return;
    const useAlpha = this.interpolationValue && body.interpolation ? alpha : 1;
    const transform = body.getInterpolated(useAlpha);
    object.position.set(transform.position[0], transform.position[1], transform.position[2]);
    const euler = quatToEulerDeg(transform.rotation);
    object.rotation.set(
      (euler[0] * Math.PI) / 180,
      (euler[1] * Math.PI) / 180,
      (euler[2] * Math.PI) / 180,
    );
  }

  private buildFilter(options: ResolvedQueryOptions): {
    flags: undefined;
    excludeCollider: undefined;
    excludeBody: undefined;
    predicate: ((collider: Collider) => boolean) | undefined;
  } {
    const hasFilter =
      options.excludeSensors ||
      options.excludeFixed ||
      options.excludeDynamic ||
      options.excludeKinematic ||
      options.excludeBody !== undefined ||
      options.excludeCollider !== undefined ||
      options.filter !== undefined;
    let predicate: ((collider: Collider) => boolean) | undefined;
    if (hasFilter) {
      const excludeBody = options.excludeBody;
      const excludeCollider = options.excludeCollider;
      const userFilter = options.filter;
      predicate = (rawCollider: Collider) => {
        const collider = this.colliderByHandle.get(rawCollider.handle);
        if (collider === undefined || collider.disposed) return false;
        if (options.excludeSensors && collider.sensor) return false;
        const body = collider.body;
        if (options.excludeFixed && body.type === 'fixed') return false;
        if (options.excludeDynamic && body.type === 'dynamic') return false;
        if (
          options.excludeKinematic &&
          (body.type === 'kinematicPosition' || body.type === 'kinematicVelocity')
        ) {
          return false;
        }
        if (excludeBody !== undefined && body === excludeBody) return false;
        if (excludeCollider !== undefined && collider === excludeCollider) return false;
        if (userFilter !== undefined && !userFilter(collider)) return false;
        return true;
      };
    }
    return { flags: undefined, excludeCollider: undefined, excludeBody: undefined, predicate };
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This physics world is disposed.', {
        hint: 'Create a new world with createPhysics().',
      });
    }
  }
}
