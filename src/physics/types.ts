import type { NexusAssetInstance } from '../assets/types.js';
import type { Vec3 } from '../core/types.js';
import type { Nexus } from '../Nexus.js';
import type { NexusObject } from '../scene/types.js';

/** Rigid body kinds supported by the physics adapter. */
export type PhysicsBodyType = 'dynamic' | 'fixed' | 'kinematicPosition' | 'kinematicVelocity';

/** Collider shape kinds supported by the physics adapter. */
export type PhysicsShapeType = 'box' | 'sphere' | 'capsule' | 'cylinder' | 'cone' | 'trimesh';

/** A collider shape description. */
export type PhysicsShape =
  | {
      /** Box shape. */
      readonly type: 'box';
      /** Half extents along x, y, and z. */
      readonly halfExtents: Vec3;
    }
  | {
      /** Sphere shape. */
      readonly type: 'sphere';
      /** Sphere radius. */
      readonly radius: number;
    }
  | {
      /** Capsule shape aligned with the local y axis. */
      readonly type: 'capsule';
      /** Half length of the cylindrical middle section. */
      readonly halfHeight: number;
      /** Capsule radius. */
      readonly radius: number;
    }
  | {
      /** Cylinder shape aligned with the local y axis. */
      readonly type: 'cylinder';
      /** Half height of the cylinder. */
      readonly halfHeight: number;
      /** Cylinder radius. */
      readonly radius: number;
    }
  | {
      /** Cone shape aligned with the local y axis. */
      readonly type: 'cone';
      /** Half height of the cone. */
      readonly halfHeight: number;
      /** Base radius of the cone. */
      readonly radius: number;
    }
  | {
      /** Triangle mesh shape built from indexed vertices. */
      readonly type: 'trimesh';
      /** Flat array of vertex coordinates (three numbers per vertex). */
      readonly vertices: Float32Array | readonly number[];
      /** Flat array of triangle vertex indices (three indices per triangle). */
      readonly indices: Uint32Array | readonly number[];
    };

/** Joint kinds supported by the physics adapter. */
export type PhysicsJointType =
  | 'fixed'
  | 'revolute'
  | 'prismatic'
  | 'spherical'
  | 'rope'
  | 'spring';

/** Options for `createPhysics()`. */
export interface PhysicsOptions {
  /** Engine to update from. When set, `frame` events advance the simulation. */
  nexus?: Nexus;
  /** Gravity vector in meters per second squared. Default: `[0, -9.81, 0]`. */
  gravity?: Vec3;
  /** Fixed simulation step in seconds. Range 0.0001 to 1. Default: 1/60. */
  fixedStep?: number;
  /** Maximum fixed steps per update. Range 1 to 100. Default: 8. */
  maxSubSteps?: number;
  /** Blend rendered transforms between fixed steps. Default: true. */
  interpolation?: boolean;
  /** Subscribe to `nexus` frame events. Default: true when `nexus` is set. */
  autoUpdate?: boolean;
}

/** Options for `physics.addBody()`. */
export interface PhysicsBodyOptions {
  /** Display name. */
  name?: string;
  /** Default: `'dynamic'`. */
  type?: PhysicsBodyType;
  /** Initial position. Default: `[0, 0, 0]`. */
  position?: Vec3;
  /** Initial rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
  /** Initial linear velocity. */
  linearVelocity?: Vec3;
  /** Angular velocity in radians per second. */
  angularVelocity?: Vec3;
  /** Initial linear damping. */
  linearDamping?: number;
  /** Angular damping. */
  angularDamping?: number;
  /** Gravity scale multiplier. */
  gravityScale?: number;
  /** Enable continuous collision detection for fast bodies. Default: false. */
  ccd?: boolean;
  /** Allow the body to sleep when it stops moving. Default: true. */
  canSleep?: boolean;
  /** True when enabled. */
  enabled?: boolean;
  /** Scene object or asset instance that receives the simulated transform. */
  target?: NexusObject | NexusAssetInstance;
  /** Interpolate the target transform between fixed steps. Default: true. */
  interpolation?: boolean;
}

/** Options for `body.addCollider()`. */
export interface PhysicsColliderOptions {
  /** Display name. */
  name?: string;
  /** Collider shape description. */
  shape: PhysicsShape;
  /** Default: 0.5. */
  friction?: number;
  /** Default: 0. */
  restitution?: number;
  /** Default: 1. */
  density?: number;
  /** Default: false. */
  sensor?: boolean;
  /** Default: true. */
  enabled?: boolean;
  /** Local translation from the body origin. Default: `[0, 0, 0]`. */
  offset?: Vec3;
  /** Local rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
}

/** Motor settings for a revolute or prismatic joint. */
export interface PhysicsJointMotor {
  /** Target motor velocity. */
  targetVelocity?: number;
  /** Target motor position. */
  targetPosition?: number;
  /** Spring or motor stiffness. */
  stiffness?: number;
  /** Spring or motor damping. */
  damping?: number;
  /** Motor factor. */
  factor?: number;
}

/** Options for `physics.addJoint()`. */
export interface PhysicsJointOptions {
  /** Display name. */
  name?: string;
  /** Joint kind. */
  type: PhysicsJointType;
  /** First body of the joint. */
  bodyA: NexusPhysicsBody;
  /** Second body of the joint. */
  bodyB: NexusPhysicsBody;
  /** Local anchor on body A. Default: `[0, 0, 0]`. */
  anchorA?: Vec3;
  /** Local anchor on body B. Default: `[0, 0, 0]`. */
  anchorB?: Vec3;
  /** Local axis for revolute and prismatic joints. Default: `[0, 1, 0]`. */
  axis?: Vec3;
  /** Local frame rotation in degrees for fixed joints. Default: `[0, 0, 0]`. */
  frameA?: Vec3;
  /** Local frame rotation on body B in degrees. */
  frameB?: Vec3;
  /** Limits for revolute and prismatic joints. */
  limits?: readonly [number, number];
  /** Motor settings for revolute and prismatic joints. */
  motor?: PhysicsJointMotor;
  /** Rope length or spring rest length. Default: 1. */
  length?: number;
  /** Spring stiffness. Default: 100. */
  stiffness?: number;
  /** Spring damping. Default: 10. */
  damping?: number;
  /** Enable contacts between the connected bodies. Default: true. */
  contactsEnabled?: boolean;
}

/** Filters shared by physics queries. */
export interface PhysicsQueryOptions {
  /** Skip sensor colliders. */
  excludeSensors?: boolean;
  /** Skip colliders on fixed bodies. */
  excludeFixed?: boolean;
  /** Skip colliders on dynamic bodies. */
  excludeDynamic?: boolean;
  /** Skip colliders on kinematic bodies. */
  excludeKinematic?: boolean;
  /** Skip colliders attached to this body. */
  excludeBody?: NexusPhysicsBody;
  /** Skip this collider. */
  excludeCollider?: NexusPhysicsCollider;
  /** Custom collider filter. Return true to keep a collider. */
  filter?: (collider: NexusPhysicsCollider) => boolean;
}

/** Options for ray queries. */
export interface PhysicsRaycastOptions extends PhysicsQueryOptions {
  /** Maximum distance. Default: 1000. */
  maxDistance?: number;
  /** Treat colliders as solid. Default: true. */
  solid?: boolean;
}

/** Options for shape casts. */
export interface PhysicsShapeCastOptions extends PhysicsQueryOptions {
  /** Maximum distance. Default: 1000. */
  maxDistance?: number;
  /** Stop at an initial penetration. Default: true. */
  stopAtPenetration?: boolean;
  /** Shape rotation in degrees. Default: `[0, 0, 0]`. */
  rotation?: Vec3;
}

/** One ray hit. */
export interface PhysicsRaycastHit {
  /** Collider that was hit. */
  readonly collider: NexusPhysicsCollider;
  /** Body that owns the hit collider, or null. */
  readonly body: NexusPhysicsBody | null;
  /** Distance along the ray. */
  readonly distance: number;
  /** Hit point in world space. */
  readonly point: Vec3;
  /** Surface normal at the hit. */
  readonly normal: Vec3;
}

/** One shape cast hit. */
export interface PhysicsShapeCastHit {
  /** Collider that was hit. */
  readonly collider: NexusPhysicsCollider;
  /** Body that owns the hit collider, or null. */
  readonly body: NexusPhysicsBody | null;
  /** Distance along the cast. */
  readonly distance: number;
  /** Hit point in world space. */
  readonly point: Vec3;
  /** Surface normal at the hit. */
  readonly normal: Vec3;
}

/** Counters returned by `physics.snapshot()`. */
export interface PhysicsSnapshot {
  /** Live body count. */
  readonly bodies: number;
  /** Live collider count. */
  readonly colliders: number;
  /** Live joint count. */
  readonly joints: number;
  /** Fixed simulation steps run. */
  readonly steps: number;
  /** Fixed simulation step in seconds. */
  readonly fixedStep: number;
  /** Maximum fixed steps per update. */
  readonly maxSubSteps: number;
  /** Fixed-step accumulator in seconds. */
  readonly accumulator: number;
  /** True when transforms blend between fixed steps. */
  readonly interpolation: boolean;
  /** True after disposal. */
  readonly disposed: boolean;
}

/** A rigid body handle. */
export interface NexusPhysicsBody {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Rigid body kind. */
  readonly type: PhysicsBodyType;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Native Rapier body handle. */
  readonly handle: number;
  /** Scene object or asset instance that receives the simulated transform, or null. */
  readonly target: NexusObject | NexusAssetInstance | null;
  /** Number of colliders attached to this body. */
  readonly colliderCount: number;
  /** Number of joints attached to this body. */
  readonly jointCount: number;
  /** Current world position. */
  readonly position: Vec3;
  /** Current rotation in degrees. */
  readonly rotation: Vec3;
  /** Current linear velocity. */
  readonly velocity: Vec3;
  /** Current angular velocity in radians per second. */
  readonly angularVelocity: Vec3;
  /** Moves the body and optionally sets rotation in degrees. */
  setPosition(position: Vec3, rotation?: Vec3): this;
  /** Sets rotation in degrees. */
  setRotation(rotation: Vec3): this;
  /** Sets the linear velocity. */
  setLinearVelocity(velocity: Vec3): this;
  /** Sets the angular velocity. */
  setAngularVelocity(velocity: Vec3): this;
  /** Adds a linear impulse, optionally waking the body. */
  applyImpulse(impulse: Vec3, wakeUp?: boolean): this;
  /** Adds an angular impulse, optionally waking the body. */
  applyTorqueImpulse(impulse: Vec3, wakeUp?: boolean): this;
  /** Adds a linear impulse at a world point, optionally waking the body. */
  applyImpulseAtPoint(impulse: Vec3, point: Vec3, wakeUp?: boolean): this;
  /** Enables or disables the body and returns this handle for chaining. */
  setEnabled(enabled: boolean): this;
  /** Sets the gravity scale and returns this handle for chaining. */
  setGravityScale(scale: number): this;
  /** Sets linear damping and returns this handle for chaining. */
  setLinearDamping(damping: number): this;
  /** Sets angular damping and returns this handle for chaining. */
  setAngularDamping(damping: number): this;
  /** Sets the target pose for a kinematic position body. */
  setNextKinematicPosition(position: Vec3, rotation?: Vec3): this;
  /** Sets the target velocity for a kinematic velocity body. */
  setNextKinematicVelocity(velocity: Vec3, angularVelocity?: Vec3): this;
  /** Adds a collider to the body. */
  addCollider(options: PhysicsColliderOptions): NexusPhysicsCollider;
  /** Removes and disposes a collider of this body. */
  removeCollider(collider: NexusPhysicsCollider): void;
  /** Returns a copy of the collider handles of this body. */
  colliders(): readonly NexusPhysicsCollider[];
  /** Returns a copy of the joint handles of this body. */
  joints(): readonly NexusPhysicsJoint[];
  /** Disposes the body and all of its colliders. */
  dispose(): void;
}

/** A collider handle. */
export interface NexusPhysicsCollider {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Native Rapier collider handle. */
  readonly handle: number;
  /** Body that owns the collider, or null after removal. */
  readonly body: NexusPhysicsBody | null;
  /** Collider shape description. */
  readonly shape: PhysicsShape;
  /** True when the collider is a sensor. */
  readonly sensor: boolean;
  /** Coulomb friction coefficient. */
  readonly friction: number;
  /** Restitution (bounciness). */
  readonly restitution: number;
  /** Density used to derive mass. */
  readonly density: number;
  /** Sets friction and returns this handle for chaining. */
  setFriction(value: number): this;
  /** Sets restitution from 0 to 1 and returns this handle for chaining. */
  setRestitution(value: number): this;
  /** Sets density and returns this handle for chaining. */
  setDensity(value: number): this;
  /** Sets the sensor flag and returns this handle for chaining. */
  setSensor(sensor: boolean): this;
  /** Enables or disables the collider and returns this handle for chaining. */
  setEnabled(enabled: boolean): this;
  /** Removes and disposes the collider. */
  dispose(): void;
}

/** A joint handle. */
export interface NexusPhysicsJoint {
  /** Unique id. */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Joint kind. */
  readonly type: PhysicsJointType;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Native Rapier joint handle. */
  readonly handle: number;
  /** First body of the joint. */
  readonly bodyA: NexusPhysicsBody;
  /** Second body of the joint. */
  readonly bodyB: NexusPhysicsBody;
  /** Sets limits for a revolute or prismatic joint. */
  setLimits(min: number, max: number): this;
  /** Configures a velocity motor. */
  configureMotorVelocity(targetVelocity: number, factor: number): this;
  /** Configures a position motor. */
  configureMotorPosition(targetPosition: number, stiffness: number, damping: number): this;
  /** Enables or disables contacts between the connected bodies. */
  setContactsEnabled(enabled: boolean): this;
  /** Removes and disposes the joint. */
  dispose(): void;
}

/** The physics world surface returned by `createPhysics()`. */
export interface PhysicsWorldApi {
  /** Current gravity vector. */
  readonly gravity: Vec3;
  /** Fixed simulation step in seconds. */
  readonly fixedStep: number;
  /** Maximum fixed steps per update. */
  readonly maxSubSteps: number;
  /** True when transforms blend between fixed steps. */
  readonly interpolation: boolean;
  /** True after disposal. */
  readonly disposed: boolean;
  /** Number of live bodies. */
  readonly bodyCount: number;
  /** Number of live colliders. */
  readonly colliderCount: number;
  /** Number of live joints. */
  readonly jointCount: number;
  /** Creates a rigid body and returns its handle. */
  addBody(options?: PhysicsBodyOptions): NexusPhysicsBody;
  /** Connects two bodies with a joint. */
  addJoint(options: PhysicsJointOptions): NexusPhysicsJoint;
  /** Sets world gravity and returns this world for chaining. */
  setGravity(gravity: Vec3): this;
  /** Advances the simulation with a frame delta and returns the number of fixed steps run. */
  update(deltaSeconds: number): number;
  /** Runs exactly one fixed step and writes current transforms. */
  step(): this;
  /** Writes current transforms to all targets. */
  sync(): this;
  /** Returns the first ray hit, or null. */
  raycast(origin: Vec3, direction: Vec3, options?: PhysicsRaycastOptions): PhysicsRaycastHit | null;
  /** Returns all ray hits sorted by distance. */
  raycastAll(origin: Vec3, direction: Vec3, options?: PhysicsRaycastOptions): PhysicsRaycastHit[];
  /** Returns colliders that contain a point. */
  queryPoint(point: Vec3, options?: PhysicsQueryOptions): NexusPhysicsCollider[];
  /** Returns colliders that overlap a shape. */
  queryShape(
    shape: PhysicsShape,
    position: Vec3,
    rotation?: Vec3,
    options?: PhysicsQueryOptions,
  ): NexusPhysicsCollider[];
  /** Casts a shape and returns the first hit, or null. */
  shapeCast(
    shape: PhysicsShape,
    position: Vec3,
    direction: Vec3,
    options?: PhysicsShapeCastOptions,
  ): PhysicsShapeCastHit | null;
  /** Returns a copy of the physics counters. */
  snapshot(): PhysicsSnapshot;
  /** Disposes the world and all bodies, colliders, and joints. */
  dispose(): void;
}
