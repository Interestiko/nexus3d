import { createPhysics } from 'nexus3d/physics';
import type {
  Nexus,
  NexusObject,
  NexusScene,
} from 'nexus3d';
import type {
  NexusPhysicsBody,
  NexusPhysicsCollider,
  NexusPhysicsJoint,
  PhysicsBodyOptions,
  PhysicsBodyType,
  PhysicsColliderOptions,
  PhysicsJointMotor,
  PhysicsJointOptions,
  PhysicsJointType,
  PhysicsOptions,
  PhysicsQueryOptions,
  PhysicsRaycastHit,
  PhysicsRaycastOptions,
  PhysicsShape,
  PhysicsShapeCastHit,
  PhysicsShapeCastOptions,
  PhysicsShapeType,
  PhysicsSnapshot,
  PhysicsWorldApi,
} from 'nexus3d/physics';

export async function setupPhysics(nx: Nexus, scene: NexusScene): Promise<PhysicsWorldApi> {
  const options: PhysicsOptions = {
    nexus: nx,
    gravity: [0, -9.81, 0],
    fixedStep: 1 / 60,
    maxSubSteps: 8,
    interpolation: true,
    autoUpdate: true,
  };
  const physics: PhysicsWorldApi = await createPhysics(options);

  const groundedType: PhysicsBodyType = 'fixed';
  const groundOptions: PhysicsBodyOptions = { name: 'Ground', type: groundedType, position: [0, 0, 0] };
  const ground: NexusPhysicsBody = physics.addBody(groundOptions);
  const groundShape: PhysicsShape = { type: 'box', halfExtents: [10, 0.5, 10] };
  const groundColliderOptions: PhysicsColliderOptions = { name: 'Ground collider', shape: groundShape };
  const groundCollider: NexusPhysicsCollider = ground.addCollider(groundColliderOptions);
  console.log(groundCollider.id, groundCollider.name, groundCollider.handle, groundCollider.shape, groundCollider.body);

  const ballObject: NexusObject = scene.objects.add({
    name: 'Ball',
    geometry: { type: 'sphere', radius: 0.5 },
    material: { color: '#f97316' },
  });
  const ballType: PhysicsBodyType = 'dynamic';
  const ballOptions: PhysicsBodyOptions = {
    name: 'Ball',
    type: ballType,
    position: [0, 5, 0],
    rotation: [0, 0, 0],
    linearVelocity: [0, 0, 0],
    angularVelocity: [0, 0, 0],
    linearDamping: 0.05,
    angularDamping: 0.1,
    gravityScale: 1,
    ccd: true,
    canSleep: true,
    enabled: true,
    target: ballObject,
    interpolation: true,
  };
  const ball: NexusPhysicsBody = physics.addBody(ballOptions);
  const shapeTypes: readonly PhysicsShapeType[] = ['box', 'sphere', 'capsule', 'cylinder', 'cone', 'trimesh'];
  console.log(shapeTypes.length);
  const shapes: readonly PhysicsShape[] = [
    { type: 'box', halfExtents: [0.5, 0.5, 0.5] },
    { type: 'sphere', radius: 0.5 },
    { type: 'capsule', halfHeight: 0.5, radius: 0.25 },
    { type: 'cylinder', halfHeight: 0.5, radius: 0.25 },
    { type: 'cone', halfHeight: 0.5, radius: 0.25 },
    {
      type: 'trimesh',
      vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0],
      indices: [0, 1, 2],
    },
  ];
  for (const shape of shapes) {
    const shapeOptions: PhysicsColliderOptions = {
      name: shape.type,
      shape,
      friction: 0.5,
      restitution: 0,
      density: 1,
      sensor: false,
      enabled: true,
      offset: [0, 0, 0],
      rotation: [0, 0, 0],
    };
    ball.addCollider(shapeOptions);
  }
  for (const extra of ball.colliders()) extra.dispose();

  const sphereShape: PhysicsShape = { type: 'sphere', radius: 0.5 };
  const colliderOptions: PhysicsColliderOptions = {
    name: 'Ball surface',
    shape: sphereShape,
    friction: 0.4,
    restitution: 0.65,
    density: 1,
    sensor: false,
    enabled: true,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
  };
  const collider: NexusPhysicsCollider = ball.addCollider(colliderOptions);
  collider
    .setFriction(0.45)
    .setRestitution(0.6)
    .setDensity(2)
    .setSensor(false)
    .setEnabled(true);
  const owner: NexusPhysicsBody | null = collider.body;
  console.log(
    collider.friction,
    collider.restitution,
    collider.density,
    collider.sensor,
    owner,
    ball.id,
    ball.name,
    ball.type,
    ball.disposed,
    ball.handle,
    ball.target,
    ball.colliderCount,
    ball.jointCount,
  );

  ball
    .setPosition([0, 6, 0], [0, 0, 0])
    .setRotation([0, 30, 0])
    .setLinearVelocity([0, 0, 0])
    .setAngularVelocity([0, 0, 0])
    .applyImpulse([0.2, 0, 0], true)
    .applyTorqueImpulse([0, 0.1, 0], true)
    .applyImpulseAtPoint([0, 0, 0], [0, 1, 0], true)
    .setEnabled(true)
    .setGravityScale(1)
    .setLinearDamping(0.05)
    .setAngularDamping(0.1);
  const position: readonly [number, number, number] = ball.position;
  const rotation = ball.rotation;
  const velocity = ball.velocity;
  const angularVelocity = ball.angularVelocity;
  console.log(position, rotation, velocity, angularVelocity);

  const moverType: PhysicsBodyType = 'kinematicPosition';
  const mover: NexusPhysicsBody = physics.addBody({ type: moverType, position: [0, 2, 0] });
  mover.setNextKinematicPosition([1, 2, 0], [0, 0, 0]);
  const pusherType: PhysicsBodyType = 'kinematicVelocity';
  const pusher: NexusPhysicsBody = physics.addBody({ type: pusherType, position: [2, 1, 0] });
  pusher.setNextKinematicVelocity([0.5, 0, 0], [0, 0, 0]);
  mover.dispose();
  pusher.dispose();

  const anchorType: PhysicsBodyType = 'fixed';
  const anchor: NexusPhysicsBody = physics.addBody({ type: anchorType, position: [0, 4, 0] });
  const jointType: PhysicsJointType = 'revolute';
  const motor: PhysicsJointMotor = {
    targetVelocity: 1,
    targetPosition: 0,
    stiffness: 10,
    damping: 1,
    factor: 1,
  };
  const jointOptions: PhysicsJointOptions = {
    name: 'Hinge',
    type: jointType,
    bodyA: anchor,
    bodyB: ball,
    anchorA: [0, 0, 0],
    anchorB: [0, 1, 0],
    axis: [0, 0, 1],
    frameA: [0, 0, 0],
    frameB: [0, 0, 0],
    limits: [-0.5, 0.5],
    motor,
    length: 1,
    stiffness: 100,
    damping: 10,
    contactsEnabled: true,
  };
  const joint: NexusPhysicsJoint = physics.addJoint(jointOptions);
  joint
    .setLimits(-0.5, 0.5)
    .configureMotorVelocity(1, 1)
    .configureMotorPosition(0, 10, 1)
    .setContactsEnabled(true);
  console.log(joint.id, joint.name, joint.type, joint.disposed, joint.handle, joint.bodyA, joint.bodyB, ball.joints().length);
  joint.dispose();
  anchor.dispose();

  const queryOptions: PhysicsQueryOptions = {
    excludeSensors: true,
    excludeFixed: true,
    excludeDynamic: false,
    excludeKinematic: true,
    excludeBody: ground,
    excludeCollider: groundCollider,
    filter: (hitCollider) => !hitCollider.sensor,
  };
  const rayOptions: PhysicsRaycastOptions = { ...queryOptions, maxDistance: 100, solid: true };
  const hit: PhysicsRaycastHit | null = physics.raycast([0, 8, 0], [0, -1, 0], rayOptions);
  if (hit !== null) {
    console.log(hit.collider, hit.body, hit.distance, hit.point, hit.normal);
  }
  const hits: PhysicsRaycastHit[] = physics.raycastAll([0, 8, 0], [0, -1, 0], rayOptions);
  console.log(physics.queryPoint([0, 1, 0], queryOptions), physics.queryShape(sphereShape, [0, 1, 0], [0, 0, 0], queryOptions));
  const shapeCastOptions: PhysicsShapeCastOptions = {
    ...queryOptions,
    maxDistance: 50,
    stopAtPenetration: true,
    rotation: [0, 0, 0],
  };
  const castHit: PhysicsShapeCastHit | null = physics.shapeCast(sphereShape, [0, 5, 0], [0, -1, 0], shapeCastOptions);
  if (castHit !== null) {
    console.log(castHit.collider, castHit.body, castHit.distance, castHit.point, castHit.normal);
  }
  console.log(hits.length);

  physics.setGravity([0, -9.81, 0]);
  const steps: number = physics.update(1 / 60);
  physics.step();
  physics.sync();
  const snapshot: PhysicsSnapshot = physics.snapshot();
  console.log(
    steps,
    physics.gravity,
    physics.fixedStep,
    physics.maxSubSteps,
    physics.interpolation,
    physics.disposed,
    physics.bodyCount,
    physics.colliderCount,
    physics.jointCount,
    snapshot.bodies,
    snapshot.colliders,
    snapshot.joints,
    snapshot.steps,
    snapshot.fixedStep,
    snapshot.maxSubSteps,
    snapshot.accumulator,
    snapshot.interpolation,
    snapshot.disposed,
  );
  return physics;
}

export function disposePhysics(physics: PhysicsWorldApi): void {
  physics.dispose();
}
