import { createNexus } from '../src/index.js';
import type { Nexus, NexusScene } from '../src/index.js';
import { createPhysics } from '../src/physics/index.js';
import type { PhysicsWorldApi } from '../src/physics/index.js';

export interface AssetAnimationResult {
  readonly clipNames: readonly string[];
  readonly clip: string | null;
  readonly time: number;
  readonly duration: number;
  readonly changed: boolean;
  readonly finished: boolean;
  readonly loops: number;
  readonly actions: number;
}

export interface Phase7Lab {
  readonly nexus: Nexus;
  readonly scene: NexusScene;
  readonly physics: PhysicsWorldApi;
  readonly ready: boolean;
  readonly backend: string;
  render(deltaSeconds?: number): void;
  runAssetAnimationTest(): Promise<AssetAnimationResult>;
  dispose(): Promise<void>;
}

declare global {
  interface Window {
    __phase7Lab?: Phase7Lab;
    __phase7LabError?: string;
  }
}

function collectTransforms(root: { traverse(callback: (object: unknown) => void): void }): number[] {
  const values: number[] = [];
  root.traverse((object) => {
    const candidate = object as {
      position?: { x: number; y: number; z: number };
      rotation?: { x: number; y: number; z: number };
      scale?: { x: number; y: number; z: number };
    };
    if (candidate.position !== undefined) {
      values.push(
        candidate.position.x,
        candidate.position.y,
        candidate.position.z,
        candidate.rotation?.x ?? 0,
        candidate.rotation?.y ?? 0,
        candidate.rotation?.z ?? 0,
        candidate.scale?.x ?? 1,
        candidate.scale?.y ?? 1,
        candidate.scale?.z ?? 1,
      );
    }
  });
  return values;
}

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene');
  if (canvas === null) throw new Error('Missing #scene canvas');
  const params = new URLSearchParams(window.location.search);
  const backend = params.get('backend') === 'webgl2' ? 'webgl2' : 'auto';
  const nexus = await createNexus({
    canvas,
    backend,
    antialias: false,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1.05,
  });
  const scene = nexus.scenes.create({ name: 'Phase 7 lab scene' });
  scene.cameras.add({ position: [6, 5, 9], lookAt: [0, 1, 0], fov: 50 });
  scene.lights.add({ type: 'hemisphere', intensity: 0.8 });
  scene.lights.add({ type: 'directional', intensity: 2, position: [5, 8, 6], castShadow: true });
  const physics = await createPhysics({
    gravity: [0, -9.81, 0],
    fixedStep: 1 / 60,
    maxSubSteps: 4,
    interpolation: true,
  });

  const lab: Phase7Lab = {
    nexus,
    scene,
    physics,
    ready: true,
    backend: nexus.backend,
    render(deltaSeconds = 0) {
      nexus.renderFrame(deltaSeconds);
    },
    async runAssetAnimationTest() {
      const asset = await nexus.assets.load('/fixtures/valid/animated.glb');
      const instance = asset.instantiate({
        scene,
        position: [0, 0, 0],
        castShadow: true,
        receiveShadow: true,
      });
      const clipNames = [...instance.animationNames];
      const player = nexus.animations.createPlayer({ target: instance });
      let finished = 0;
      let loops = 0;
      player.on('finished', () => {
        finished += 1;
      });
      player.on('loop', () => {
        loops += 1;
      });
      const before = collectTransforms(instance.object);
      player.play(clipNames[0] ?? 0, { loop: 'repeat', speed: 1 });
      nexus.renderFrame(0.25);
      const after = collectTransforms(instance.object);
      let changed = false;
      for (let index = 0; index < before.length; index += 1) {
        if (Math.abs((before[index] ?? 0) - (after[index] ?? 0)) > 1e-5) {
          changed = true;
          break;
        }
      }
      const snapshot = player.snapshot();
      const result: AssetAnimationResult = {
        clipNames,
        clip: snapshot.clip,
        time: snapshot.time,
        duration: snapshot.duration,
        changed,
        finished: finished > 0,
        loops,
        actions: snapshot.actions,
      };
      player.crossFadeTo(clipNames[0] ?? 0, 0.2, { loop: 'once' });
      nexus.renderFrame(0.1);
      nexus.renderFrame(0.2);
      nexus.renderFrame(2);
      const finalSnapshot = player.snapshot();
      const finalResult: AssetAnimationResult = {
        ...result,
        clip: finalSnapshot.clip,
        time: finalSnapshot.time,
        duration: finalSnapshot.duration,
        finished: finished > 0,
        loops,
        actions: finalSnapshot.actions,
      };
      player.dispose();
      instance.dispose();
      asset.dispose();
      return finalResult;
    },
    async dispose() {
      physics.dispose();
      await nexus.dispose();
    },
  };
  window.__phase7Lab = lab;
}

void main().catch((error: unknown) => {
  window.__phase7LabError = error instanceof Error ? error.message : String(error);
  console.error(error);
});
