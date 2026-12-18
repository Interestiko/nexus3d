import type {
  MaterialOptions,
  Nexus,
  NexusAssetInstance,
  NexusLight,
  NexusMaterial,
  NexusObject,
  NexusParticles,
  NexusScene,
} from '../../src/index.js';
import type {
  CameraPreset,
  ShowcaseEffects,
  ShowcaseExtras,
  ShowcaseQuality,
  ShowcaseSceneRuntime,
  ShowcaseSceneSnapshot,
} from './types.js';
import {
  AssetTracker,
  TextureCache,
  effectPipelineOptions,
  effectsWith,
  liveStats,
} from './common.js';

type MaterialInput = MaterialOptions | NexusMaterial;

const PRESETS: readonly CameraPreset[] = [
  {
    id: 'overview',
    label: 'Overview',
    position: [8.2, 3.5, 11.8],
    lookAt: [-1.4, 2.2, -4.2],
    fov: 55,
  },
  {
    id: 'shuttle',
    label: 'Shuttle',
    position: [-8.6, 2.0, 5.2],
    lookAt: [-3.4, 1.35, -0.6],
    fov: 44,
  },
  {
    id: 'reactor',
    label: 'Reactor',
    position: [0.6, 2.6, 3.4],
    lookAt: [4.9, 2.5, -10.4],
    fov: 44,
  },
  {
    id: 'hangar',
    label: 'Hangar',
    position: [-9.3, 2.7, 8.8],
    lookAt: [1.2, 2.2, -7.4],
    fov: 54,
  },
];

const DEFAULT_EFFECTS: ShowcaseEffects = effectsWith({
  ao: true,
  bloom: true,
  fog: true,
  colorGrading: true,
  antiAliasing: true,
});

function shadowMapSize(quality: ShowcaseQuality): number {
  if (quality === 'low') return 512;
  if (quality === 'medium') return 1024;
  return 2048;
}

/** Builds the sci-fi docking bay with a procedural shuttle, reactor, CC0 props and textures. */
export async function createBayScene(
  nx: Nexus,
  textures: TextureCache,
): Promise<ShowcaseSceneRuntime> {
  const scene: NexusScene = nx.scenes.create({
    name: 'Showcase sci-fi bay',
    background: '#05070b',
    environment: { preset: 'night', intensity: 0.45 },
  });
  const camera = scene.cameras.add({
    name: 'Bay camera',
    position: PRESETS[0]!.position,
    lookAt: PRESETS[0]!.lookAt,
    fov: PRESETS[0]!.fov,
    near: 0.05,
    far: 90,
  });

  const [floorDiff, floorNor, floorArm, wallDiff, wallNor, wallArm] = await Promise.all([
    textures.load('/showcase-assets/textures/concrete_floor_worn_001_diff.jpg', {
      name: 'Bay floor color',
      repeat: [5, 6],
    }),
    textures.load('/showcase-assets/textures/concrete_floor_worn_001_nor_gl.jpg', {
      name: 'Bay floor normal',
      repeat: [5, 6],
    }),
    textures.load('/showcase-assets/textures/concrete_floor_worn_001_arm.jpg', {
      name: 'Bay floor arm',
      repeat: [5, 6],
    }),
    textures.load('/showcase-assets/textures/metal_plate_02_diff.jpg', {
      name: 'Bay wall color',
      repeat: [5, 2],
    }),
    textures.load('/showcase-assets/textures/metal_plate_02_nor_gl.jpg', {
      name: 'Bay wall normal',
      repeat: [5, 2],
    }),
    textures.load('/showcase-assets/textures/metal_plate_02_arm.jpg', {
      name: 'Bay wall arm',
      repeat: [5, 2],
    }),
  ]);

  const floorMat = nx.materials.create({
    name: 'Bay concrete floor',
    map: floorDiff,
    normalMap: floorNor,
    roughnessMap: floorArm,
    aoMap: floorArm,
    normalScale: 0.9,
    roughness: 0.95,
    metalness: 0.05,
    color: '#aebac6',
  });
  const wallMat = nx.materials.create({
    name: 'Bay metal wall',
    map: wallDiff,
    normalMap: wallNor,
    roughnessMap: wallArm,
    aoMap: wallArm,
    normalScale: 0.85,
    roughness: 0.8,
    metalness: 0.55,
    color: '#93a5b8',
  });
  const ceilingMat = nx.materials.create({
    name: 'Bay ceiling',
    color: '#161d26',
    roughness: 0.85,
    metalness: 0.35,
  });
  const beamMat = nx.materials.create({
    name: 'Bay structure beams',
    color: '#2a3441',
    roughness: 0.48,
    metalness: 0.72,
  });
  const darkMetalMat = nx.materials.create({
    name: 'Bay dark metal',
    color: '#1c242e',
    roughness: 0.42,
    metalness: 0.78,
  });
  const padMat = nx.materials.create({
    name: 'Bay landing pad',
    color: '#222c37',
    roughness: 0.5,
    metalness: 0.7,
  });
  const hazardMat = nx.materials.create({
    name: 'Bay hazard orange',
    color: '#ef8a24',
    emissive: '#ff6a00',
    emissiveIntensity: 0.12,
    roughness: 0.55,
    metalness: 0.25,
  });
  const crateMat = nx.materials.create({
    name: 'Bay cargo crate',
    color: '#3c4a59',
    roughness: 0.52,
    metalness: 0.62,
  });
  const consoleMat = nx.materials.create({
    name: 'Bay console body',
    color: '#222c38',
    roughness: 0.45,
    metalness: 0.7,
  });
  const glowCyan = nx.materials.create({
    name: 'Bay cyan strip',
    preset: 'emissive',
    color: '#a8f1ff',
    emissive: '#3fdcff',
    emissiveIntensity: 3.4,
  });
  const glowWhite = nx.materials.create({
    name: 'Bay white strip',
    preset: 'emissive',
    color: '#e6f1ff',
    emissive: '#9fc9ff',
    emissiveIntensity: 2.6,
  });
  const glowWarm = nx.materials.create({
    name: 'Bay warm lamp',
    preset: 'emissive',
    color: '#ffe2bd',
    emissive: '#ffb25c',
    emissiveIntensity: 3.2,
  });
  const glowRed = nx.materials.create({
    name: 'Bay red beacon',
    preset: 'emissive',
    color: '#ff8a70',
    emissive: '#ff4a2e',
    emissiveIntensity: 3.6,
  });
  const screenMat = nx.materials.create({
    name: 'Bay console screen',
    preset: 'emissive',
    color: '#9be7ff',
    emissive: '#3ec8ff',
    emissiveIntensity: 1.8,
  });

  const addBox = (
    name: string,
    width: number,
    height: number,
    depth: number,
    position: [number, number, number],
    material: MaterialInput,
    options: { rotation?: [number, number, number]; castShadow?: boolean; receiveShadow?: boolean } = {},
  ): NexusObject =>
    scene.objects.add({
      name,
      geometry: { type: 'box', width, height, depth },
      material,
      position,
      rotation: options.rotation ?? [0, 0, 0],
      castShadow: options.castShadow ?? true,
      receiveShadow: options.receiveShadow ?? true,
    });

  const addStrip = (
    name: string,
    width: number,
    height: number,
    depth: number,
    position: [number, number, number],
    material: MaterialInput,
    options: { rotation?: [number, number, number] } = {},
  ): NexusObject => addBox(name, width, height, depth, position, material, { ...options, castShadow: false, receiveShadow: false });

  // Shell: 22 m wide, 24 m deep, 8 m high.
  scene.objects.add({
    name: 'Bay floor',
    geometry: { type: 'plane', width: 22, height: 24 },
    material: floorMat,
    rotation: [-90, 0, 0],
    castShadow: false,
    receiveShadow: true,
  });
  scene.objects.add({
    name: 'Bay back wall',
    geometry: { type: 'plane', width: 22, height: 8 },
    material: wallMat,
    position: [0, 4, -12],
    receiveShadow: true,
  });
  scene.objects.add({
    name: 'Bay left wall',
    geometry: { type: 'plane', width: 24, height: 8 },
    material: wallMat,
    position: [-11, 4, 0],
    rotation: [0, 90, 0],
    receiveShadow: true,
  });
  scene.objects.add({
    name: 'Bay right wall',
    geometry: { type: 'plane', width: 24, height: 8 },
    material: wallMat,
    position: [11, 4, 0],
    rotation: [0, -90, 0],
    receiveShadow: true,
  });
  scene.objects.add({
    name: 'Bay ceiling',
    geometry: { type: 'plane', width: 22, height: 24 },
    material: ceilingMat,
    position: [0, 8, 0],
    rotation: [90, 0, 0],
    castShadow: false,
    receiveShadow: false,
  });

  // Structural ribs and ceiling trusses.
  for (const z of [-9, -4.5, 0, 4.5, 9]) {
    addBox(`Left rib ${z}`, 0.55, 7.6, 0.5, [-10.7, 4.1, z], beamMat);
    addBox(`Right rib ${z}`, 0.55, 7.6, 0.5, [10.7, 4.1, z], beamMat);
    addBox(`Ceiling truss ${z}`, 21.4, 0.45, 0.45, [0, 7.55, z], beamMat, { castShadow: false });
  }
  // Wall base trims and wall glow strips.
  addBox('Left base trim', 0.35, 0.45, 24, [-10.78, 0.22, 0], darkMetalMat, { castShadow: false });
  addBox('Right base trim', 0.35, 0.45, 24, [10.78, 0.22, 0], darkMetalMat, { castShadow: false });
  addBox('Back base trim', 22, 0.45, 0.35, [0, 0.22, -11.78], darkMetalMat, { castShadow: false });
  addStrip('Left floor glow', 0.06, 0.05, 22, [-10.56, 0.36, 0], glowCyan);
  addStrip('Right floor glow', 0.06, 0.05, 22, [10.56, 0.36, 0], glowCyan);
  addStrip('Back floor glow', 20.5, 0.05, 0.06, [0, 0.36, -11.56], glowCyan);
  // Ceiling light strips.
  addStrip('Ceiling strip left outer', 0.16, 0.05, 19, [-7.2, 7.9, -0.5], glowWhite);
  addStrip('Ceiling strip left inner', 0.16, 0.05, 19, [-2.4, 7.9, -0.5], glowWhite);
  addStrip('Ceiling strip right inner', 0.16, 0.05, 19, [2.4, 7.9, -0.5], glowWhite);
  addStrip('Ceiling strip right outer', 0.16, 0.05, 19, [7.2, 7.9, -0.5], glowWhite);

  // Landing pad under the shuttle.
  scene.objects.add({
    name: 'Landing pad',
    geometry: { type: 'plane', width: 9.6, height: 9.6 },
    material: padMat,
    position: [-3.4, 0.016, -0.4],
    rotation: [-90, 0, 0],
    castShadow: false,
    receiveShadow: true,
  });
  const padX = -3.4;
  const padZ = -0.4;
  const padHalf = 4.78;
  addStrip('Pad border left', 0.2, 0.035, 9.6, [padX - padHalf, 0.035, padZ], hazardMat);
  addStrip('Pad border right', 0.2, 0.035, 9.6, [padX + padHalf, 0.035, padZ], hazardMat);
  addStrip('Pad border front', 9.6, 0.035, 0.2, [padX, 0.035, padZ + padHalf], hazardMat);
  addStrip('Pad border back', 9.6, 0.035, 0.2, [padX, 0.035, padZ - padHalf], hazardMat);
  addStrip('Pad centre stripe a', 2.4, 0.035, 0.18, [padX, 0.035, padZ + 2.9], hazardMat, { rotation: [0, 30, 0] });
  addStrip('Pad centre stripe b', 2.4, 0.035, 0.18, [padX, 0.035, padZ + 2.9], hazardMat, { rotation: [0, -30, 0] });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    addStrip(`Pad corner ${sx} ${sz}`, 0.55, 0.05, 0.16, [padX + sx * 3.9, 0.04, padZ + sz * 3.9], glowCyan);
  }

  // Hangar bay door on the back wall (left side) and reactor frame (right side).
  addBox('Hangar door', 6.2, 5.4, 0.22, [-5.4, 2.9, -11.84], beamMat);
  for (let index = 0; index < 7; index += 1) {
    addBox(`Hangar slat ${index + 1}`, 5.9, 0.1, 0.08, [-5.4, 0.75 + index * 0.72, -11.7], darkMetalMat, { castShadow: false });
  }
  addStrip('Hangar door hazard', 6.1, 0.22, 0.08, [-5.4, 0.28, -11.7], hazardMat);
  addStrip('Hangar door marker left', 0.09, 4.6, 0.08, [-8.55, 2.95, -11.68], glowCyan);
  addStrip('Hangar door marker right', 0.09, 4.6, 0.08, [-2.25, 2.95, -11.68], glowCyan);

  addBox('Reactor frame', 6.4, 6.0, 0.26, [4.9, 3.1, -11.84], darkMetalMat);
  addStrip('Reactor frame strip left', 0.09, 5.2, 0.08, [1.95, 3.1, -11.66], glowCyan);
  addStrip('Reactor frame strip right', 0.09, 5.2, 0.08, [7.85, 3.1, -11.66], glowCyan);
  addStrip('Reactor frame strip top', 6.0, 0.09, 0.08, [4.9, 5.95, -11.66], glowCyan);
  addBox('Reactor plinth', 4.8, 0.3, 3.6, [4.9, 0.15, -10.3], beamMat);

  // High-detail wall details and far-side decor.
  const mediumDetail: NexusObject[] = [];
  const highDetail: NexusObject[] = [];
  mediumDetail.push(addStrip('Hangar top beacon', 0.24, 0.12, 0.12, [0.2, 5.8, -11.6], glowWarm));
  mediumDetail.push(addStrip('Left upper conduit', 0.09, 0.09, 21, [-10.6, 5.6, 0], darkMetalMat));
  mediumDetail.push(addStrip('Right upper conduit', 0.09, 0.09, 21, [10.6, 5.6, 0], darkMetalMat));
  highDetail.push(addStrip('Ceiling accent left', 0.08, 0.05, 14, [-9.4, 7.94, -1.5], glowCyan));
  highDetail.push(addStrip('Ceiling accent right', 0.08, 0.05, 14, [9.4, 7.94, -1.5], glowCyan));
  highDetail.push(addBox('Back vent box', 2.2, 1.0, 0.3, [-9.2, 6.3, -11.8], beamMat));
  for (let index = 0; index < 4; index += 1) {
    highDetail.push(addBox(`Back vent fin ${index + 1}`, 0.16, 0.86, 0.36, [-10.0 + index * 0.52, 6.3, -11.62], darkMetalMat, { castShadow: false }));
  }
  highDetail.push(addStrip('Red beacon left', 0.16, 0.16, 0.16, [-10.5, 6.9, -11.5], glowRed));
  highDetail.push(addStrip('Red beacon right', 0.16, 0.16, 0.16, [10.5, 6.9, -11.5], glowRed));

  // Cargo crates (procedural boxes).
  const addCrate = (
    name: string,
    x: number,
    baseY: number,
    z: number,
    size: number,
    rotationY: number,
  ): NexusObject[] => {
    const created: NexusObject[] = [];
    const height = size * 0.86;
    created.push(
      addBox(name, size, height, size, [x, baseY + height / 2, z], crateMat, { rotation: [0, rotationY, 0] }),
    );
    created.push(
      addStrip(`${name} hazard band`, size * 1.01, height * 0.16, size * 1.01, [x, baseY + height * 0.72, z], hazardMat, {
        rotation: [0, rotationY, 0],
      }),
    );
    created.push(
      addStrip(`${name} glow latch`, size * 0.36, height * 0.08, size * 0.06, [x, baseY + height * 0.32, z + size * 0.52], glowCyan, {
        rotation: [0, rotationY, 0],
      }),
    );
    return created;
  };

  // Always visible crates near the entrance.
  for (const object of addCrate('Crate stack a base', 8.0, 0, 5.0, 1.5, 14)) mediumDetail.push(object);
  for (const object of addCrate('Crate stack a top', 8.05, 1.3, 5.05, 1.05, -8)) highDetail.push(object);
  for (const object of addCrate('Crate stack b base', -8.7, 0, -6.4, 1.8, -18)) highDetail.push(object);
  for (const object of addCrate('Crate stack b top', -8.5, 1.56, -6.1, 1.2, 12)) highDetail.push(object);

  // Consoles along the right wall.
  const addConsole = (name: string, z: number): NexusObject[] => {
    const created: NexusObject[] = [];
    created.push(addBox(`${name} base`, 0.8, 0.95, 1.8, [9.7, 0.475, z], consoleMat));
    created.push(addBox(`${name} keyboard`, 0.52, 0.08, 1.5, [9.28, 1.02, z], beamMat, { castShadow: false }));
    created.push(
      scene.objects.add({
        name: `${name} screen`,
        geometry: { type: 'plane', width: 1.5, height: 0.56 },
        material: screenMat,
        position: [9.29, 1.42, z],
        rotation: [-8, -90, 0],
        castShadow: false,
        receiveShadow: false,
      }),
    );
    created.push(addStrip(`${name} status`, 0.05, 0.06, 1.4, [9.27, 0.72, z], glowCyan));
    return created;
  };
  for (const object of addConsole('Console 1', -5.6)) mediumDetail.push(object);
  for (const object of addConsole('Console 2', -7.8)) highDetail.push(object);

  // CC0 and generated assets: shuttle, reactor, hanging lamps, barrels.
  const tracker = new AssetTracker(nx, scene);
  const mediumInstances: NexusAssetInstance[] = [];
  const highInstances: NexusAssetInstance[] = [];
  const [
    ,
    ,
    lamp1,
    barrel1,
    barrel2,
    barrel3,
    lamp2,
    barrel4,
    barrel5,
  ] = await Promise.all([
    tracker.place('/showcase-assets/models/generated/showcase-bay-shuttle.glb', {
      name: 'Bay shuttle',
      position: [-3.4, 0.32, -0.4],
      rotation: [0, 32, 0],
      scale: 1.35,
    }),
    tracker.place('/showcase-assets/models/generated/showcase-bay-reactor.glb', {
      name: 'Bay reactor',
      position: [4.9, 0.3, -10.3],
      rotation: [0, 0, 0],
      scale: 1.12,
    }),
    tracker.place('/showcase-assets/models/caged_hanging_light/caged_hanging_light_1k.gltf', {
      name: 'Hanging lamp 1',
      position: [-5.6, 7.98, 2.0],
      rotation: [0, 24, 0],
      scale: 1.55,
    }),
    tracker.place('/showcase-assets/models/Barrel_01/Barrel_01_1k.gltf', {
      name: 'Explosive barrel 1',
      position: [8.3, 0, 2.0],
      rotation: [0, 15, 0],
      scale: 1.15,
    }),
    tracker.place('/showcase-assets/models/Barrel_01/Barrel_01_1k.gltf', {
      name: 'Explosive barrel 2',
      position: [8.9, 0, 3.3],
      rotation: [0, 52, 0],
      scale: 1.15,
    }),
    tracker.place('/showcase-assets/models/barrel_03/barrel_03_1k.gltf', {
      name: 'Steel barrel',
      position: [8.6, 0, -1.0],
      rotation: [0, -22, 0],
      scale: 1.1,
    }),
    tracker.place('/showcase-assets/models/caged_hanging_light/caged_hanging_light_1k.gltf', {
      name: 'Hanging lamp 2',
      position: [2.6, 7.98, 3.6],
      rotation: [0, -18, 0],
      scale: 1.55,
    }),
    tracker.place('/showcase-assets/models/barrel_03/barrel_03_1k.gltf', {
      name: 'Steel barrel high',
      position: [-8.7, 0, 5.4],
      rotation: [0, 34, 0],
      scale: 1.1,
    }),
    tracker.place('/showcase-assets/models/Barrel_01/Barrel_01_1k.gltf', {
      name: 'Explosive barrel high',
      position: [8.7, 0, 4.6],
      rotation: [0, -35, 0],
      scale: 1.1,
    }),
  ]);
  void lamp1;
  void barrel1;
  void barrel3;
  if (lamp2 !== undefined) mediumInstances.push(lamp2);
  if (barrel2 !== undefined) mediumInstances.push(barrel2);
  if (barrel4 !== undefined) highInstances.push(barrel4);
  if (barrel5 !== undefined) highInstances.push(barrel5);

  // Hanging lamp glow spheres.
  const lampBulbs: NexusObject[] = [];
  for (const [x, z] of [[-5.6, 2.0], [2.6, 3.6]] as const) {
    lampBulbs.push(
      scene.objects.add({
        name: `Hanging bulb ${x}`,
        geometry: { type: 'sphere', radius: 0.12, widthSegments: 14, heightSegments: 8 },
        material: glowWarm,
        position: [x, 7.12, z],
        castShadow: false,
        receiveShadow: false,
      }),
    );
  }
  mediumDetail.push(lampBulbs[0]!);
  mediumDetail.push(lampBulbs[1]!);

  // Lights.
  const sun = (quality: ShowcaseQuality): NexusLight =>
    scene.lights.add({
      type: 'directional',
      name: 'Bay key light',
      color: '#bfd9ff',
      intensity: 1.9,
      position: [-6, 10, 8],
      target: [-1, 1, -3],
      castShadow: true,
      shadowMapSize: shadowMapSize(quality),
      shadowCameraSize: 13,
      shadowNear: 0.5,
      shadowFar: 42,
      shadowBias: -0.0005,
      shadowNormalBias: 0.03,
    });
  let quality: ShowcaseQuality = 'medium';
  let keyLight = sun(quality);
  scene.lights.add({
    type: 'hemisphere',
    name: 'Bay fill',
    skyColor: '#9cc4ff',
    groundColor: '#1a2230',
    intensity: 0.5,
  });
  const reactorLight = scene.lights.add({
    type: 'point',
    name: 'Reactor core light',
    color: '#5fe4ff',
    intensity: 30,
    position: [4.9, 2.75, -9.7],
    distance: 22,
    decay: 2,
  });
  scene.lights.add({
    type: 'point',
    name: 'Lamp warm light 1',
    color: '#ffd2a0',
    intensity: 20,
    position: [-5.6, 6.6, 2.0],
    distance: 17,
    decay: 2,
  });
  scene.lights.add({
    type: 'point',
    name: 'Lamp cool light 2',
    color: '#cfe4ff',
    intensity: 18,
    position: [3.2, 6.6, 2.6],
    distance: 17,
    decay: 2,
  });

  const motes: NexusParticles = scene.particles.add({
    name: 'Reactor motes',
    count: 80,
    position: [4.9, 1.2, -9.4],
    color: '#86ecff',
    opacity: 0.65,
    size: 0.05,
    speed: 0.34,
    spread: 1.8,
    height: 3.8,
    blending: 'additive',
  });

  let captured = false;
  let disposed = false;

  const applyDetail = (): void => {
    for (const object of mediumDetail) object.setVisible(quality !== 'low');
    for (const object of highDetail) object.setVisible(quality === 'high');
    for (const instance of mediumInstances) instance.setVisible(quality !== 'low');
    for (const instance of highInstances) instance.setVisible(quality === 'high');
    motes.setEnabled(!captured && quality !== 'low');
  };

  const setQuality = (next: ShowcaseQuality): void => {
    if (quality === next) {
      applyDetail();
      return;
    }
    quality = next;
    keyLight.dispose();
    keyLight = sun(quality);
    applyDetail();
  };

  const runtime: ShowcaseSceneRuntime = {
    id: 'bay',
    title: 'Docking bay 07',
    eyebrow: 'Scene 03 · Sci-fi bay',
    description:
      'A 22 × 24 m service bay with a faceted landing craft, a glowing reactor ring, cargo crates, consoles and industrial lamps. Metal and concrete surfaces use CC0 Poly Haven textures; the shuttle, reactor and architecture are procedural.',
    scene,
    camera,
    presets: PRESETS,
    defaultPreset: 'overview',
    defaultEffects: DEFAULT_EFFECTS,
    extraControl: null,
    orbitLimits: {
      minRadius: 2.4,
      maxRadius: 16,
      minElevation: -0.12,
      maxElevation: 1.15,
    },
    setQuality,
    extras: (): ShowcaseExtras => ({}),
    pipelineOptions: (effects, tier) =>
      effectPipelineOptions(effects, {
        ao: {
          radius: 0.8,
          thickness: 1.1,
          intensity: tier === 'low' ? 0.95 : 1.25,
          samples: tier === 'high' ? 16 : 12,
          resolutionScale: tier === 'high' ? 0.6 : 0.5,
        },
        bloom: { strength: 0.5, radius: 0.62, threshold: 0.82 },
        fog: {
          density: 0.014,
          color: '#6fb7d6',
          scattering: 0.75,
          height: 0.4,
          falloff: 0.3,
          maxDistance: 36,
        },
        dof: { focusDistance: 6.5, focalLength: 4.5, bokehScale: 1.5 },
        colorGrading: {
          brightness: 1.02,
          contrast: 1.09,
          saturation: 1.1,
          temperature: -0.05,
          tint: 0.01,
        },
        ssr: { intensity: 0.9, maxDistance: 7, thickness: 0.5, quality: 0.5 },
        gi: { intensity: 0.8, radius: 7, thickness: 1.2, slices: 2, steps: 8 },
      }),
    update(_deltaSeconds: number, elapsed: number, context): void {
      if (context.capture) return;
      reactorLight.setIntensity(30 + Math.sin(elapsed * 1.7) * 5);
    },
    prepareCapture(): void {
      captured = true;
      reactorLight.setIntensity(30);
      applyDetail();
    },
    prepareLive(): void {
      captured = false;
      applyDetail();
    },
    snapshot(): ShowcaseSceneSnapshot {
      const stats = liveStats(nx);
      return {
        id: 'bay',
        quality,
        objects: scene.objects.list().length,
        assets: tracker.count(),
        lights: scene.lights.list().length,
        triangles: stats.triangles,
        drawCalls: stats.drawCalls,
        extras: {
          mediumDetail: quality !== 'low' ? mediumDetail.length : 0,
          highDetail: quality === 'high' ? highDetail.length : 0,
          particles: motes.enabled,
        },
      };
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      tracker.dispose();
      scene.dispose();
    },
  };

  applyDetail();
  return runtime;
}
