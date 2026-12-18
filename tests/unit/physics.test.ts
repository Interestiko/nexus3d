import { BoxGeometry, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import type { Nexus } from '../../src/index.js';
import { createPhysics } from '../../src/physics/index.js';
import type { NexusPhysicsCollider, NexusPhysicsJoint } from '../../src/physics/index.js';
import type { NexusObject } from '../../src/index.js';

function makeTarget(): { target: NexusObject; mesh: Mesh } {
  const mesh = new Mesh(new BoxGeometry(1, 1, 1));
  const target = {
    id: 'object-1',
    name: 'object-1',
    disposed: false,
    mesh,
  } as unknown as NexusObject;
  return { target, mesh };
}

describe('physics world', () => {
  it('steps dynamic bodies with gravity and fixed timestep accumulation', async () => {
    const physics = await createPhysics({ fixedStep: 1 / 60, maxSubSteps: 4 });
    expect(physics.fixedStep).toBeCloseTo(1 / 60);
    expect(physics.maxSubSteps).toBe(4);
    expect(physics.gravity).toEqual([0, -9.81, 0]);

    const body = physics.addBody({ position: [0, 10, 0] });
    body.addCollider({ shape: { type: 'sphere', radius: 1 } });
    expect(physics.bodyCount).toBe(1);
    expect(physics.colliderCount).toBe(1);
    expect(body.colliderCount).toBe(1);

    expect(physics.update(1 / 120)).toBe(0);
    expect(physics.snapshot().steps).toBe(0);
    expect(physics.update(1 / 120)).toBe(1);
    expect(physics.snapshot().steps).toBe(1);
    expect(body.position[1]).toBeLessThan(10);
    expect(body.velocity[1]).toBeLessThan(0);

    expect(physics.update(1 / 60)).toBe(1);
    expect(physics.update(0.5)).toBe(4);
    expect(physics.snapshot().accumulator).toBeLessThan(physics.fixedStep);

    physics.dispose();
    expect(physics.disposed).toBe(true);
    expect(() => physics.addBody()).toThrowError(expect.objectContaining({ code: 'DISPOSED' }));
    expect(() => body.position).toThrowError(expect.objectContaining({ code: 'DISPOSED' }));
  });

  it('interpolates target transforms between fixed steps', async () => {
    const physics = await createPhysics({ fixedStep: 1 / 60, interpolation: true });
    const { target, mesh } = makeTarget();
    const body = physics.addBody({ position: [0, 10, 0], target });
    body.addCollider({ shape: { type: 'sphere', radius: 1 } });
    expect(mesh.position.y).toBe(10);

    physics.update(1 / 60);
    const afterStep = body.position[1];
    expect(afterStep).toBeLessThan(10);
    // At an exact step boundary the interpolated render transform is the previous state.
    expect(mesh.position.y).toBeCloseTo(10);

    physics.update(1 / 120);
    expect(mesh.position.y).toBeGreaterThan(afterStep);
    expect(mesh.position.y).toBeLessThan(10);

    physics.step();
    expect(mesh.position.y).toBeCloseTo(body.position[1]);
    physics.dispose();
  });

  it('supports all collider shapes and trimesh data', async () => {
    const physics = await createPhysics();
    const body = physics.addBody({ type: 'fixed' });
    const shapes = [
      { type: 'box', halfExtents: [1, 2, 3] },
      { type: 'sphere', radius: 1 },
      { type: 'capsule', halfHeight: 1, radius: 0.5 },
      { type: 'cylinder', halfHeight: 1, radius: 0.5 },
      { type: 'cone', halfHeight: 1, radius: 0.5 },
      {
        type: 'trimesh',
        vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0],
        indices: [0, 1, 2],
      },
    ] as const;
    const colliders = shapes.map((shape) => body.addCollider({ shape }));
    expect(body.colliderCount).toBe(6);
    expect(physics.colliderCount).toBe(6);
    expect(colliders[0]?.shape).toEqual({ type: 'box', halfExtents: [1, 2, 3] });
    expect(colliders[5]?.shape.type).toBe('trimesh');
    expect(colliders[0]?.friction).toBe(0.5);
    colliders[0]?.setFriction(0.2).setRestitution(0.4).setDensity(2).setSensor(true);
    expect(colliders[0]?.friction).toBeCloseTo(0.2, 5);
    expect(colliders[0]?.restitution).toBeCloseTo(0.4, 5);
    expect(colliders[0]?.density).toBe(2);
    expect(colliders[0]?.sensor).toBe(true);
    colliders[0]?.setEnabled(false);
    colliders[0]?.dispose();
    expect(colliders[0]?.disposed).toBe(true);
    expect(body.colliderCount).toBe(5);
    expect(() => colliders[0]?.friction).toThrowError(
      expect.objectContaining({ code: 'DISPOSED' }),
    );
    physics.dispose();
  });

  it('creates joints, applies limits and motors, and cleans up with bodies', async () => {
    const physics = await createPhysics();
    const anchor = physics.addBody({ type: 'fixed', position: [0, 5, 0] });
    const arm = physics.addBody({ position: [0, 4, 0] });
    arm.addCollider({ shape: { type: 'box', halfExtents: [0.5, 0.5, 0.5] } });
    const joints: NexusPhysicsJoint[] = [];
    joints.push(
      physics.addJoint({
        type: 'revolute',
        bodyA: anchor,
        bodyB: arm,
        anchorA: [0, -1, 0],
        anchorB: [0, 1, 0],
        axis: [0, 0, 1],
        limits: [-0.5, 0.5],
      }),
    );
    joints.push(
      physics.addJoint({
        type: 'prismatic',
        bodyA: anchor,
        bodyB: arm,
        axis: [0, 1, 0],
        motor: { targetVelocity: 0.5, factor: 1 },
      }),
    );
    joints.push(physics.addJoint({ type: 'spherical', bodyA: anchor, bodyB: arm }));
    joints.push(physics.addJoint({ type: 'fixed', bodyA: anchor, bodyB: arm }));
    joints.push(physics.addJoint({ type: 'rope', bodyA: anchor, bodyB: arm, length: 2 }));
    joints.push(
      physics.addJoint({
        type: 'spring',
        bodyA: anchor,
        bodyB: arm,
        length: 1,
        stiffness: 50,
        damping: 5,
      }),
    );
    expect(physics.jointCount).toBe(6);
    expect(arm.jointCount).toBe(6);
    expect(joints[0]?.setLimits(-1, 1)).toBe(joints[0]);
    expect(joints[0]?.configureMotorPosition(0, 10, 1)).toBe(joints[0]);
    expect(joints[0]?.configureMotorVelocity(1, 0.5)).toBe(joints[0]);
    expect(joints[0]?.setContactsEnabled(false)).toBe(joints[0]);
    expect(() => joints[2]?.setLimits(-1, 1)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION' }),
    );
    expect(() => joints[2]?.configureMotorVelocity(1, 1)).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION' }),
    );
    joints[0]?.dispose();
    expect(physics.jointCount).toBe(5);
    expect(arm.jointCount).toBe(5);

    arm.dispose();
    expect(arm.disposed).toBe(true);
    expect(physics.bodyCount).toBe(1);
    expect(physics.jointCount).toBe(0);
    expect(physics.colliderCount).toBe(0);
    expect(() => physics.addJoint({ type: 'spherical', bodyA: anchor, bodyB: arm })).toThrowError(
      expect.objectContaining({ code: 'DISPOSED' }),
    );
    physics.dispose();
  });

  it('runs raycasts, point queries, shape queries, and shape casts with filters', async () => {
    const physics = await createPhysics({ gravity: [0, 0, 0] });
    const ground = physics.addBody({ type: 'fixed', position: [0, 0, 0] });
    const groundCollider = ground.addCollider({
      shape: { type: 'box', halfExtents: [10, 0.5, 10] },
    });
    const ball = physics.addBody({ type: 'fixed', position: [0, 3, 0] });
    const ballCollider = ball.addCollider({ shape: { type: 'sphere', radius: 1 } });
    const sensorBody = physics.addBody({ type: 'fixed', position: [0, 6, 0] });
    const sensorCollider = sensorBody.addCollider({
      shape: { type: 'sphere', radius: 0.5 },
      sensor: true,
    });

    const hit = physics.raycast([0, 10, 0], [0, -1, 0]);
    expect(hit?.collider).toBe(sensorCollider);
    expect(hit?.body).toBe(sensorBody);
    expect(hit?.distance).toBeCloseTo(3.5);
    expect(hit?.normal[1]).toBeCloseTo(1);

    const all = physics.raycastAll([0, 10, 0], [0, -1, 0]);
    expect(all.map((entry) => entry.collider)).toEqual([sensorCollider, ballCollider, groundCollider]);
    expect(all[1]?.distance).toBeCloseTo(6);
    expect(all[2]?.distance).toBeCloseTo(9.5);

    const noSensors = physics.raycast([0, 10, 0], [0, -1, 0], { excludeSensors: true });
    expect(noSensors?.collider).toBe(ballCollider);
    const excluded = physics.raycast([0, 10, 0], [0, -1, 0], {
      excludeSensors: true,
      excludeBody: ball,
    });
    expect(excluded?.collider).toBe(groundCollider);
    const filtered = physics.raycast([0, 10, 0], [0, -1, 0], {
      filter: (collider) => collider === groundCollider,
    });
    expect(filtered?.collider).toBe(groundCollider);
    expect(physics.raycast([0, 10, 0], [0, -1, 0], { maxDistance: 1 })).toBeNull();

    const pointHits = physics.queryPoint([0, 3, 0]);
    expect(pointHits).toEqual([ballCollider]);
    const shapeHits = physics.queryShape({ type: 'box', halfExtents: [0.5, 0.5, 0.5] }, [0, 3, 0]);
    expect(shapeHits).toEqual([ballCollider]);

    const cast = physics.shapeCast({ type: 'sphere', radius: 0.5 }, [0, 10, 0], [0, -1, 0], {
      excludeSensors: true,
    });
    expect(cast?.collider).toBe(ballCollider);
    expect(cast?.distance).toBeCloseTo(5.5);
    expect(cast?.point[1]).toBeCloseTo(4);
    expect(cast?.normal[1]).toBeCloseTo(1);

    physics.dispose();
  });

  it('supports kinematic bodies, impulses, and body controls', async () => {
    const physics = await createPhysics({ gravity: [0, 0, 0] });
    const kinematic = physics.addBody({ type: 'kinematicPosition', position: [0, 0, 0] });
    kinematic.addCollider({ shape: { type: 'box', halfExtents: [1, 1, 1] } });
    kinematic.setNextKinematicPosition([2, 0, 0]);
    physics.step();
    expect(kinematic.position[0]).toBeCloseTo(2);
    expect(() => kinematic.setNextKinematicVelocity([1, 0, 0])).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION' }),
    );

    const velocityBody = physics.addBody({ type: 'kinematicVelocity' });
    velocityBody.setNextKinematicVelocity([1, 0, 0]);
    physics.step();
    expect(velocityBody.position[0]).toBeGreaterThan(0);

    const dynamic = physics.addBody({ position: [0, 0, 0] });
    dynamic.addCollider({ shape: { type: 'sphere', radius: 1 } });
    dynamic.setLinearVelocity([1, 0, 0]);
    expect(dynamic.velocity[0]).toBeCloseTo(1);
    dynamic.applyImpulse([2, 0, 0]);
    expect(dynamic.velocity[0]).toBeGreaterThan(1);
    dynamic.setGravityScale(0).setLinearDamping(0.5).setAngularDamping(0.25);
    dynamic.setEnabled(false);
    dynamic.setEnabled(true);
    dynamic.setPosition([5, 5, 5], [0, 90, 0]);
    expect(dynamic.position).toEqual([5, 5, 5]);
    expect(dynamic.rotation[1]).toBeCloseTo(90);
    dynamic.setRotation([0, 0, 0]);
    expect(dynamic.rotation[1]).toBeCloseTo(0);
    physics.dispose();
  });

  it('auto-updates from nexus frame events and disposes with the engine', async () => {
    const listeners = new Map<string, (payload: unknown) => void>();
    const fakeNexus = {
      on(event: string, listener: (payload: unknown) => void) {
        listeners.set(event, listener);
        return () => {
          listeners.delete(event);
        };
      },
    } as unknown as Nexus;
    const physics = await createPhysics({ nexus: fakeNexus, fixedStep: 1 / 60 });
    const body = physics.addBody({ position: [0, 10, 0] });
    body.addCollider({ shape: { type: 'sphere', radius: 1 } });
    expect(listeners.has('frame')).toBe(true);
    expect(listeners.has('dispose')).toBe(true);
    listeners.get('frame')?.({ delta: 1 / 60 });
    expect(physics.snapshot().steps).toBe(1);
    expect(body.position[1]).toBeLessThan(10);
    listeners.get('dispose')?.(undefined);
    expect(physics.disposed).toBe(true);
    expect(listeners.size).toBe(0);
  });

  it('validates options and rejects invalid joints and queries', async () => {
    await expect(createPhysics({ autoUpdate: true })).rejects.toMatchObject({
      code: 'INVALID_OPTION',
    });
    await expect(createPhysics({ fixedStep: 0 })).rejects.toMatchObject({
      code: 'INVALID_OPTION',
    });
    const physics = await createPhysics();
    expect(() => physics.addBody({ type: 'bad' as never })).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION' }),
    );
    const body = physics.addBody();
    expect(() => body.addCollider({ shape: { type: 'sphere', radius: 0 } })).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION' }),
    );
    expect(() =>
      body.addCollider({
        shape: { type: 'trimesh', vertices: [0, 0, 0], indices: [0, 1, 2] },
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_OPTION' }));
    expect(() => physics.addJoint({ type: 'spherical', bodyA: body, bodyB: body })).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION' }),
    );
    const other = physics.addBody();
    expect(() =>
      physics.addJoint({
        type: 'spherical',
        bodyA: body,
        bodyB: other,
        limits: [-1, 1],
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_OPTION' }));
    expect(() => physics.raycast([0, 0, 0], [0, 0, 0])).toThrowError(
      expect.objectContaining({ code: 'INVALID_OPTION' }),
    );
    expect(() => physics.queryShape({ type: 'sphere', radius: 1 }, [0, 0, 0], [0, 0, 0], {
      excludeBody: body,
    })).not.toThrow();
    physics.dispose();
    expect(() => physics.dispose()).not.toThrow();
    expect(() => physics.update(1 / 60)).toThrowError(expect.objectContaining({ code: 'DISPOSED' }));
    expect(() => body.addCollider({ shape: { type: 'sphere', radius: 1 } })).toThrowError(
      expect.objectContaining({ code: 'DISPOSED' }),
    );
  });

  it('removes colliders and joints when bodies are disposed', async () => {
    const physics = await createPhysics();
    const a = physics.addBody();
    const b = physics.addBody();
    const collider: NexusPhysicsCollider = a.addCollider({ shape: { type: 'sphere', radius: 1 } });
    const joint: NexusPhysicsJoint = physics.addJoint({ type: 'spherical', bodyA: a, bodyB: b });
    expect(physics.snapshot()).toMatchObject({ bodies: 2, colliders: 1, joints: 1 });
    a.removeCollider(collider);
    expect(collider.disposed).toBe(true);
    expect(physics.colliderCount).toBe(0);
    joint.dispose();
    expect(joint.disposed).toBe(true);
    expect(physics.jointCount).toBe(0);
    b.dispose();
    expect(b.disposed).toBe(true);
    expect(physics.bodyCount).toBe(1);
    physics.dispose();
    expect(physics.snapshot()).toMatchObject({
      bodies: 0,
      colliders: 0,
      joints: 0,
      disposed: true,
    });
  });
});
