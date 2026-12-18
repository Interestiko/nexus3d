import { createNexus, isNexusError } from 'nexus3d';
import type { Nexus, NexusObject, NexusScene } from 'nexus3d';
import { createPhysics } from 'nexus3d/physics';
import type { NexusPhysicsBody, PhysicsWorldApi } from 'nexus3d/physics';

interface GuideState {
  frames: number;
  ballY: number;
  clipTime: number;
  backend: string;
  errors: string[];
}

declare global {
  interface Window {
    __guideApp?: {
      ready: boolean;
      nx: Nexus;
      scene: NexusScene;
      cube: NexusObject;
      physics: PhysicsWorldApi;
      ball: NexusPhysicsBody;
      state: () => GuideState;
    };
  }
}

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#app');
  const hud = document.querySelector<HTMLElement>('#hud');
  if (canvas === null) throw new Error('Missing #app canvas.');

  const errors: string[] = [];

  try {
    const nx = await createNexus({
      canvas,
      backend: 'auto',
      pixelRatio: 1,
      onError: (error) => {
        errors.push(error.code);
      },
    });

    const scene = nx.scenes.create({
      name: 'Docs guide app',
      background: '#0b1220',
      environment: { preset: 'studio', intensity: 0.7 },
    });
    scene.cameras.add({ fov: 45, position: [0, 2.4, 7], lookAt: [0, 1, 0], far: 500 });
    scene.lights.add({
      type: 'directional',
      intensity: 2.6,
      position: [4, 8, 5],
      castShadow: true,
    });
    scene.lights.add({ type: 'hemisphere', intensity: 0.5 });

    const floorTexture = nx.textures.create({
      type: 'checker',
      width: 128,
      height: 128,
      cells: 8,
      colorA: '#334155',
      colorB: '#0f172a',
      repeat: [6, 6],
    });
    const floorMaterial = nx.materials.create({
      name: 'Floor',
      map: floorTexture,
      roughness: 0.7,
      metalness: 0.1,
    });
    scene.objects.add({
      name: 'Floor',
      geometry: { type: 'plane', width: 20, height: 20 },
      material: floorMaterial,
      rotation: [-90, 0, 0],
      castShadow: false,
    });

    const cubeMaterial = nx.materials.create({
      name: 'Cube',
      color: '#38bdf8',
      roughness: 0.25,
      metalness: 0.5,
      emissive: '#0ea5e9',
      emissiveIntensity: 0.35,
    });
    const cube = scene.objects.add({
      name: 'Cube',
      geometry: { type: 'box', width: 1.2, height: 1.2, depth: 1.2 },
      material: cubeMaterial,
      position: [-1.5, 1.2, 0],
    });

    const spin = nx.animations.createClip({
      name: 'Spin',
      duration: 6,
      loop: 'repeat',
      tracks: [
        {
          target: cube,
          property: 'rotation',
          keys: [
            { time: 0, value: [0, 0, 0] },
            { time: 3, value: [0, 180, 180], easing: 'easeInOut' },
            { time: 6, value: [0, 360, 360] },
          ],
        },
      ],
    });
    const player = nx.animations.createPlayer();
    player.play(spin, { speed: 1 });

    scene.particles.add({
      name: 'Dust',
      count: 180,
      position: [0, 0.4, 0],
      color: '#7dd3fc',
      opacity: 0.55,
      size: 0.07,
    });

    const physics = await createPhysics({ nexus: nx });
    const ground = physics.addBody({ type: 'fixed' });
    ground.addCollider({ shape: { type: 'box', halfExtents: [8, 0.25, 8] } });

    const ballObject = scene.objects.add({
      name: 'Ball',
      geometry: { type: 'sphere', radius: 0.55 },
      material: { color: '#f97316', roughness: 0.35, metalness: 0.2 },
      position: [1.5, 4, 0],
    });
    const ball = physics.addBody({
      name: 'Ball',
      position: [1.5, 4, 0],
      target: ballObject,
      linearDamping: 0.05,
    });
    ball.addCollider({ shape: { type: 'sphere', radius: 0.55 }, restitution: 0.65, friction: 0.4 });
    ball.applyImpulse([-0.5, 0, 0.2], true);

    nx.on('error', ({ error }) => {
      errors.push(error.code);
    });

    let frames = 0;
    nx.on('frame', () => {
      frames += 1;
      if (hud !== null && frames % 15 === 1) {
        hud.textContent = `Nexus3D ${nx.backend} - frame ${frames}`;
      }
    });

    nx.toneMapping.configure({ mode: 'agx', exposure: 1.05 });
    nx.start();

    window.__guideApp = {
      ready: true,
      nx,
      scene,
      cube,
      physics,
      ball,
      state: () => ({
        frames,
        ballY: ball.position[1],
        clipTime: player.snapshot().time,
        backend: nx.backend,
        errors: errors.slice(),
      }),
    };
  } catch (error) {
    const message = isNexusError(error)
      ? `${error.code}: ${error.message} (${error.hint ?? 'no hint'})`
      : String(error);
    if (hud !== null) hud.textContent = message;
    document.body.dataset.error = message;
    console.error(error);
  }
}

void main();
