import RAPIER from '@dimforge/rapier3d-compat';
import { NexusError } from '../core/errors.js';
import { PhysicsWorld } from './PhysicsWorld.js';
import type { PhysicsOptions, PhysicsWorldApi } from './types.js';
import { validatePhysicsOptions } from './validation.js';

let initPromise: Promise<void> | null = null;

async function ensureRapier(): Promise<void> {
  if (initPromise === null) {
    initPromise = RAPIER.init().catch((error: unknown) => {
      initPromise = null;
      throw error;
    });
  }
  await initPromise;
}

/**
 * Creates a Rapier physics world.
 *
 * This entry point is separate from `nexus3d`. Apps that do not import
 * `nexus3d/physics` do not download Rapier code.
 */
export async function createPhysics(options?: PhysicsOptions): Promise<PhysicsWorldApi> {
  const resolved = validatePhysicsOptions(options);
  try {
    await ensureRapier();
  } catch (cause) {
    throw new NexusError('INIT_FAILED', 'The physics engine could not start.', {
      hint: 'Check that WebAssembly is available in this environment.',
      cause,
    });
  }
  return new PhysicsWorld(resolved);
}

export type {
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
} from './types.js';
