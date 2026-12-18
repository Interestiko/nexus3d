import { createNexus } from '../src/index.js';
import type {
  AnimationEventPayload,
  Nexus,
  NexusAnimationClip,
  NexusAnimationPlayer,
  NexusObject,
  NexusScene,
  Vec3,
} from '../src/index.js';
import { createPhysics } from '../src/physics/index.js';
import type {
  NexusPhysicsBody,
  NexusPhysicsJoint,
  PhysicsWorldApi,
} from '../src/physics/index.js';

interface Crate {
  readonly body: NexusPhysicsBody;
  readonly object: NexusObject;
}

interface Ball {
  readonly body: NexusPhysicsBody;
  readonly object: NexusObject;
  readonly born: number;
}

interface Pendulum {
  readonly body: NexusPhysicsBody;
  readonly object: NexusObject;
  readonly initialPosition: Vec3;
  readonly initialVelocity: Vec3;
}

export interface PhysicsDemoSnapshot {
  readonly bodies: number;
  readonly colliders: number;
  readonly joints: number;
  readonly steps: number;
  readonly launches: number;
  readonly events: number;
  readonly balls: number;
  readonly crates: number;
  readonly clip: string | null;
  readonly clipTime: number;
  readonly paused: boolean;
  readonly autoLaunch: boolean;
  readonly backend: string;
}

export interface PhysicsDemoHandle {
  readonly nexus: Nexus;
  readonly scene: NexusScene;
  readonly physics: PhysicsWorldApi;
  readonly ready: boolean;
  readonly disposed: boolean;
  readonly state: {
    autoLaunch: boolean;
    paused: boolean;
    launches: number;
    events: number;
  };
  launch(): void;
  reset(): void;
  setAutoLaunch(enabled: boolean): void;
  setPaused(paused: boolean): void;
  snapshot(): PhysicsDemoSnapshot;
  dispose(): Promise<void>;
}

declare global {
  interface Window {
    __nexusPhysicsDemo?: PhysicsDemoHandle;
    __nexusPhysicsDemoError?: string;
  }
}

const CRATE_COLORS = ['#ffb454', '#ff8a5c', '#7fe3ff', '#b78cff', '#8fe0c2', '#ffd166'];
const CRATE_POSITIONS: readonly Vec3[] = [
  [-1.05, 0.55, 0],
  [0, 0.55, 0],
  [1.05, 0.55, 0],
  [-0.52, 1.65, 0],
  [0.52, 1.65, 0],
  [0, 2.75, 0],
];
const LAUNCH_SPEED = 11;
const MAX_BALLS = 8;

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id} element`);
  return element as T;
}

async function main(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#stage');
  if (canvas === null) throw new Error('Missing #stage canvas');
  const params = new URLSearchParams(window.location.search);
  const backend = params.get('backend') === 'webgl2' ? 'webgl2' : 'auto';

  const fatal = byId<HTMLDivElement>('fatal');
  const fatalMessage = byId<HTMLParagraphElement>('fatal-message');
  const showFatal = (message: string): void => {
    document.body.dataset['state'] = 'error';
    fatalMessage.textContent = message;
    fatal.hidden = false;
  };
  byId<HTMLButtonElement>('fatal-reload').addEventListener('click', () => window.location.reload());

  const nexus = await createNexus({
    canvas,
    backend,
    antialias: true,
    shadows: true,
    toneMapping: 'aces',
    exposure: 1.1,
  });
  const scene = nexus.scenes.create({
    name: 'Nexus3D physics playground',
    background: '#070b12',
    environment: { preset: 'studio', intensity: 0.85 },
  });
  scene.cameras.add({
    position: [9, 7.5, 13],
    lookAt: [0, 1.6, 0],
    fov: 48,
    near: 0.1,
    far: 200,
  });

  scene.lights.add({
    type: 'hemisphere',
    skyColor: '#bcd8ff',
    groundColor: '#1a2233',
    intensity: 0.7,
  });
  scene.lights.add({
    type: 'directional',
    color: '#fff1d6',
    intensity: 2.2,
    position: [8, 14, 8],
    target: [0, 1, 0],
    castShadow: true,
    shadowMapSize: 1024,
    shadowCameraSize: 18,
  });
  scene.lights.add({
    type: 'point',
    color: '#ff9a62',
    intensity: 35,
    position: [0, 3.2, 4.5],
    distance: 18,
    decay: 2,
  });

  const badge = byId<HTMLDivElement>('backend-badge');
  badge.dataset['backend'] = nexus.backend;
  badge.textContent = nexus.backend === 'webgpu' ? 'WebGPU' : 'WebGL2 fallback';

  const liveStats = byId<HTMLDivElement>('live-stats');
  const statusLine = byId<HTMLParagraphElement>('status-line');
  const metricBodies = byId<HTMLElement>('m-bodies');
  const metricJoints = byId<HTMLElement>('m-joints');
  const metricSteps = byId<HTMLElement>('m-steps');
  const metricClip = byId<HTMLElement>('m-clip');
  const metricEvents = byId<HTMLElement>('m-events');
  const metricLaunches = byId<HTMLElement>('m-launches');
  const metricDraw = byId<HTMLElement>('m-draw');
  const autoButton = byId<HTMLButtonElement>('auto-button');
  const pauseButton = byId<HTMLButtonElement>('pause-button');

  const physics = await createPhysics({
    nexus,
    gravity: [0, -9.81, 0],
    fixedStep: 1 / 60,
    maxSubSteps: 4,
    interpolation: true,
  });

  const state = {
    autoLaunch: true,
    paused: false,
    launches: 0,
    events: 0,
  };
  let disposedFlag = false;
  let disposed = false;
  let elapsed = 0;
  let uiClock = 0;
  const crates: Crate[] = [];
  const balls: Ball[] = [];
  const pendulums: Pendulum[] = [];
  const joints: NexusPhysicsJoint[] = [];

  const ground = scene.objects.add({
    name: 'Ground',
    geometry: { type: 'box', width: 26, height: 1, depth: 26 },
    material: { color: '#1b2638', roughness: 0.85, metalness: 0.1 },
    position: [0, -0.5, 0],
    receiveShadow: true,
  });
  const groundBody = physics.addBody({ name: 'Ground', type: 'fixed', position: [0, -0.5, 0], target: ground });
  groundBody.addCollider({ shape: { type: 'box', halfExtents: [13, 0.5, 13] }, friction: 0.8 });

  const backstop = scene.objects.add({
    name: 'Backstop',
    geometry: { type: 'box', width: 12, height: 3, depth: 1 },
    material: { color: '#22304a', roughness: 0.7, metalness: 0.2 },
    position: [0, 1.5, -5],
    castShadow: true,
    receiveShadow: true,
  });
  const backstopBody = physics.addBody({ name: 'Backstop', type: 'fixed', position: [0, 1.5, -5], target: backstop });
  backstopBody.addCollider({ shape: { type: 'box', halfExtents: [6, 1.5, 0.5] }, friction: 0.6 });

  const createCrate = (index: number): void => {
    const position = CRATE_POSITIONS[index % CRATE_POSITIONS.length] as Vec3;
    const color = CRATE_COLORS[index % CRATE_COLORS.length] as string;
    const object = scene.objects.add({
      name: `Crate ${index + 1}`,
      geometry: { type: 'box', width: 1, height: 1, depth: 1 },
      material: { color, roughness: 0.45, metalness: 0.25 },
      position,
      castShadow: true,
      receiveShadow: true,
    });
    const body = physics.addBody({
      name: `Crate ${index + 1}`,
      position,
      target: object,
      linearDamping: 0.05,
      angularDamping: 0.1,
    });
    body.addCollider({
      shape: { type: 'box', halfExtents: [0.5, 0.5, 0.5] },
      friction: 0.7,
      restitution: 0.1,
      density: 1,
    });
    crates.push({ body, object });
  };

  const buildCrates = (): void => {
    for (let index = 0; index < CRATE_POSITIONS.length; index += 1) createCrate(index);
  };
  buildCrates();

  const addPendulum = (
    name: string,
    anchorPosition: Vec3,
    bobPosition: Vec3,
    bobGeometry: { type: 'sphere'; radius: number } | { type: 'box'; width: number; height: number; depth: number },
    bobColor: string,
    jointOptions: {
      type: 'revolute' | 'rope';
      anchorA: Vec3;
      anchorB: Vec3;
      axis?: Vec3;
      length?: number;
    },
    initialVelocity: Vec3,
  ): void => {
    const anchorObject = scene.objects.add({
      name: `${name} anchor`,
      geometry: { type: 'sphere', radius: 0.22, widthSegments: 16, heightSegments: 12 },
      material: { color: '#8fe0c2', emissive: '#8fe0c2', emissiveIntensity: 1.2, roughness: 0.3 },
      position: anchorPosition,
      castShadow: true,
    });
    const anchorBody = physics.addBody({
      name: `${name} anchor`,
      type: 'fixed',
      position: anchorPosition,
      target: anchorObject,
    });
    anchorBody.addCollider({ shape: { type: 'sphere', radius: 0.22 } });

    const bobObject = scene.objects.add({
      name,
      geometry: bobGeometry,
      material: { color: bobColor, roughness: 0.35, metalness: 0.35 },
      position: bobPosition,
      castShadow: true,
      receiveShadow: true,
    });
    const bobBody = physics.addBody({
      name,
      position: bobPosition,
      target: bobObject,
      linearDamping: 0.02,
      angularDamping: 0.05,
    });
    if (bobGeometry.type === 'sphere') {
      bobBody.addCollider({ shape: { type: 'sphere', radius: bobGeometry.radius }, friction: 0.5, restitution: 0.2 });
    } else {
      bobBody.addCollider({
        shape: { type: 'box', halfExtents: [bobGeometry.width / 2, bobGeometry.height / 2, bobGeometry.depth / 2] },
        friction: 0.5,
        restitution: 0.2,
      });
    }
    bobBody.setLinearVelocity(initialVelocity);
    const joint = physics.addJoint({
      name: `${name} joint`,
      type: jointOptions.type,
      bodyA: anchorBody,
      bodyB: bobBody,
      anchorA: jointOptions.anchorA,
      anchorB: jointOptions.anchorB,
      ...(jointOptions.axis !== undefined ? { axis: jointOptions.axis } : {}),
      ...(jointOptions.length !== undefined ? { length: jointOptions.length } : {}),
    });
    joints.push(joint);
    pendulums.push({ body: bobBody, object: bobObject, initialPosition: bobPosition, initialVelocity });
  };

  addPendulum(
    'Revolute pendulum',
    [4.5, 4.7, -1.5],
    [4.5, 3.2, -1.5],
    { type: 'sphere', radius: 0.5 },
    '#ffb454',
    { type: 'revolute', anchorA: [0, -1, 0], anchorB: [0, 0.5, 0], axis: [0, 0, 1] },
    [3, 0, 0],
  );
  addPendulum(
    'Rope swing',
    [-4.5, 4.7, -1.5],
    [-4.5, 3.2, -1.5],
    { type: 'box', width: 0.8, height: 0.8, depth: 0.8 },
    '#b78cff',
    { type: 'rope', anchorA: [0, 0, 0], anchorB: [0, 0, 0], length: 1.5 },
    [2.5, 0, 0],
  );

  const launcher = scene.objects.add({
    name: 'Launcher',
    geometry: { type: 'sphere', radius: 0.45, widthSegments: 24, heightSegments: 16 },
    material: {
      color: '#ffd9b0',
      emissive: '#ff9a62',
      emissiveIntensity: 2.4,
      roughness: 0.25,
      metalness: 0.3,
    },
    position: [0, 1.4, 4.8],
    castShadow: true,
  });

  const launcherClip: NexusAnimationClip = nexus.animations.createClip({
    name: 'launcher',
    duration: 2.4,
    loop: 'repeat',
    tracks: [
      {
        target: launcher,
        property: 'position',
        keys: [
          { time: 0, value: [0, 1.4, 4.8], easing: 'easeIn' },
          { time: 0.5, value: [0, 1.4, 3.2] },
          { time: 1.0, value: [0, 1.4, 4.8], easing: 'easeInOut' },
          { time: 2.4, value: [0, 1.4, 4.8] },
        ],
      },
      {
        target: launcher,
        property: 'scale',
        keys: [
          { time: 0, value: [1, 1, 1], easing: 'easeOut' },
          { time: 0.5, value: [1.3, 1.3, 1.3], easing: 'easeInOut' },
          { time: 1.0, value: [1, 1, 1] },
          { time: 2.4, value: [1, 1, 1] },
        ],
      },
    ],
    events: [{ name: 'launch', time: 0.5, payload: { speed: LAUNCH_SPEED } }],
  });
  const launcherPlayer: NexusAnimationPlayer = nexus.animations.createPlayer({ name: 'launcher' });

  const disposeBall = (ball: Ball): void => {
    ball.body.dispose();
    ball.object.dispose();
  };

  const launch = (): void => {
    if (disposed || physics.disposed) return;
    const index = state.launches;
    state.launches += 1;
    const offset = ((index % 3) - 1) * 0.35;
    const position: Vec3 = [offset, 1.4, 3.3];
    const object = scene.objects.add({
      name: `Ball ${state.launches}`,
      geometry: { type: 'sphere', radius: 0.35, widthSegments: 20, heightSegments: 14 },
      material: {
        color: '#c9f4ff',
        emissive: '#7fe3ff',
        emissiveIntensity: 1.8,
        roughness: 0.25,
        metalness: 0.2,
      },
      position,
      castShadow: true,
      receiveShadow: true,
    });
    const body = physics.addBody({
      name: `Ball ${state.launches}`,
      position,
      target: object,
      ccd: true,
      linearDamping: 0.02,
      angularDamping: 0.05,
    });
    body.addCollider({
      shape: { type: 'sphere', radius: 0.35 },
      restitution: 0.35,
      friction: 0.4,
      density: 1.2,
    });
    body.setLinearVelocity([-offset * 1.4, 0.6, -LAUNCH_SPEED]);
    balls.push({ body, object, born: elapsed });
    while (balls.length > MAX_BALLS) {
      const oldest = balls.shift();
      if (oldest !== undefined) disposeBall(oldest);
    }
    refreshUi();
  };

  launcherPlayer.on('event', (event: AnimationEventPayload) => {
    if (event.name !== 'launch') return;
    state.events += 1;
    if (state.autoLaunch && !disposed) launch();
  });
  launcherPlayer.play(launcherClip);

  const reset = (): void => {
    if (disposed || physics.disposed) return;
    for (const ball of balls) disposeBall(ball);
    balls.length = 0;
    for (const crate of crates) {
      crate.body.dispose();
      crate.object.dispose();
    }
    crates.length = 0;
    buildCrates();
    for (const pendulum of pendulums) {
      pendulum.body.setPosition(pendulum.initialPosition, [0, 0, 0]);
      pendulum.body.setLinearVelocity(pendulum.initialVelocity);
      pendulum.body.setAngularVelocity([0, 0, 0]);
    }
    state.launches = 0;
    state.events = 0;
    launcherPlayer.seek(0);
    refreshUi();
  };

  const setAutoLaunch = (enabled: boolean): void => {
    if (disposed) return;
    state.autoLaunch = enabled;
    autoButton.setAttribute('aria-pressed', String(enabled));
    statusLine.textContent = enabled ? 'Auto launch armed' : 'Auto launch off';
  };

  const setPaused = (paused: boolean): void => {
    if (disposed) return;
    if (state.paused === paused) return;
    state.paused = paused;
    if (paused) nexus.stop();
    else nexus.start();
    pauseButton.setAttribute('aria-pressed', String(paused));
    pauseButton.textContent = paused ? 'Resume' : 'Pause';
    statusLine.textContent = paused ? 'Simulation paused' : 'Simulation running';
  };

  const refreshUi = (): void => {
    if (disposed) return;
    const physicsSnapshot = physics.snapshot();
    const playerSnapshot = launcherPlayer.snapshot();
    const stats = nexus.stats.snapshot();
    metricBodies.textContent = `${physicsSnapshot.bodies} / ${physicsSnapshot.colliders}`;
    metricJoints.textContent = String(physicsSnapshot.joints);
    metricSteps.textContent = String(physicsSnapshot.steps);
    metricClip.textContent = `${playerSnapshot.clip ?? '—'} · ${playerSnapshot.time.toFixed(2)}s`;
    metricEvents.textContent = String(state.events);
    metricLaunches.textContent = String(state.launches);
    metricDraw.textContent = String(stats.drawCalls);
    liveStats.textContent = `${physicsSnapshot.bodies} bodies · ${physicsSnapshot.joints} joints · ${physicsSnapshot.steps} steps`;
  };

  const snapshot = (): PhysicsDemoSnapshot => {
    const physicsSnapshot = physics.snapshot();
    const playerSnapshot = launcherPlayer.snapshot();
    return {
      bodies: physicsSnapshot.bodies,
      colliders: physicsSnapshot.colliders,
      joints: physicsSnapshot.joints,
      steps: physicsSnapshot.steps,
      launches: state.launches,
      events: state.events,
      balls: balls.length,
      crates: crates.length,
      clip: playerSnapshot.clip,
      clipTime: playerSnapshot.time,
      paused: state.paused,
      autoLaunch: state.autoLaunch,
      backend: nexus.backend,
    };
  };

  const handle: PhysicsDemoHandle = {
    nexus,
    scene,
    physics,
    ready: true,
    get disposed() {
      return disposed;
    },
    state,
    launch,
    reset,
    setAutoLaunch,
    setPaused,
    snapshot,
    async dispose() {
      if (disposedFlag) return;
      disposedFlag = true;
      disposed = true;
      launcherPlayer.dispose();
      launcherClip.dispose();
      physics.dispose();
      document.body.dataset['state'] = 'disposed';
      await nexus.dispose();
      liveStats.textContent = 'Disposed';
      statusLine.textContent = 'Disposed';
    },
  };
  window.__nexusPhysicsDemo = handle;

  byId<HTMLButtonElement>('launch-button').addEventListener('click', () => launch());
  byId<HTMLButtonElement>('reset-button').addEventListener('click', () => reset());
  autoButton.addEventListener('click', () => setAutoLaunch(!state.autoLaunch));
  pauseButton.addEventListener('click', () => setPaused(!state.paused));

  nexus.on('frame', (frame) => {
    if (disposed) return;
    elapsed += frame.delta;
    for (const ball of [...balls]) {
      const position = ball.body.position;
      if (position[1] < -4 || elapsed - ball.born > 14) {
        const index = balls.indexOf(ball);
        if (index >= 0) balls.splice(index, 1);
        disposeBall(ball);
      }
    }
    uiClock += frame.delta;
    if (uiClock >= 0.2) {
      uiClock = 0;
      refreshUi();
    }
  });
  nexus.on('error', (event) => {
    showFatal(event.error.message);
  });

  nexus.start();
  document.body.dataset['state'] = 'ready';
  fatal.hidden = true;
  refreshUi();

  window.addEventListener('pagehide', () => {
    if (!disposedFlag) void handle.dispose();
  });
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  window.__nexusPhysicsDemoError = message;
  document.body.dataset['state'] = 'error';
  const fatal = document.getElementById('fatal');
  const fatalMessage = document.getElementById('fatal-message');
  if (fatal !== null) fatal.hidden = false;
  if (fatalMessage !== null) fatalMessage.textContent = message;
  const reload = document.getElementById('fatal-reload');
  reload?.addEventListener('click', () => window.location.reload());
  console.error(error);
});
