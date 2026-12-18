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
    position: [3.55, 2.0, 3.15],
    lookAt: [-0.45, 0.98, -1.35],
    fov: 54,
  },
  {
    id: 'sofa',
    label: 'Sofa',
    position: [-3.35, 1.5, 2.25],
    lookAt: [0.25, 0.92, -1.75],
    fov: 47,
  },
  {
    id: 'window',
    label: 'Window',
    position: [1.2, 1.6, 2.65],
    lookAt: [-4.2, 1.75, -0.6],
    fov: 52,
  },
  {
    id: 'shelf',
    label: 'Shelf corner',
    position: [1.2, 1.78, 1.65],
    lookAt: [2.95, 1.18, -2.6],
    fov: 50,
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

/** Builds the realistic interior: a sunlit living room with CC0 models and textures. */
export async function createInteriorScene(
  nx: Nexus,
  textures: TextureCache,
): Promise<ShowcaseSceneRuntime> {
  const scene: NexusScene = nx.scenes.create({
    name: 'Showcase interior',
    background: '#0c0d10',
    environment: { preset: 'neutral', intensity: 0.55 },
  });
  const camera = scene.cameras.add({
    name: 'Interior camera',
    position: PRESETS[0]!.position,
    lookAt: PRESETS[0]!.lookAt,
    fov: PRESETS[0]!.fov,
    near: 0.05,
    far: 80,
  });

  const [floorDiff, floorNor, floorArm, wallDiff, wallNor, wallArm, rugNor, rugArm] =
    await Promise.all([
      textures.load('/showcase-assets/textures/herringbone_parquet_diff.jpg', {
        name: 'Parquet color',
        repeat: [3.2, 2.4],
      }),
      textures.load('/showcase-assets/textures/herringbone_parquet_nor_gl.jpg', {
        name: 'Parquet normal',
        repeat: [3.2, 2.4],
      }),
      textures.load('/showcase-assets/textures/herringbone_parquet_arm.jpg', {
        name: 'Parquet arm',
        repeat: [3.2, 2.4],
      }),
      textures.load('/showcase-assets/textures/plastered_wall_04_diff.jpg', {
        name: 'Plaster color',
        repeat: [4, 1.7],
      }),
      textures.load('/showcase-assets/textures/plastered_wall_04_nor_gl.jpg', {
        name: 'Plaster normal',
        repeat: [4, 1.7],
      }),
      textures.load('/showcase-assets/textures/plastered_wall_04_arm.jpg', {
        name: 'Plaster arm',
        repeat: [4, 1.7],
      }),
      textures.load('/showcase-assets/textures/quatrefoil_jacquard_fabric_nor_gl.jpg', {
        name: 'Rug normal',
        repeat: [2.4, 1.65],
      }),
      textures.load('/showcase-assets/textures/quatrefoil_jacquard_fabric_arm.jpg', {
        name: 'Rug arm',
        repeat: [2.4, 1.65],
      }),
    ]);

  const floorMat = nx.materials.create({
    name: 'Interior oak parquet',
    map: floorDiff,
    normalMap: floorNor,
    roughnessMap: floorArm,
    aoMap: floorArm,
    aoMapIntensity: 0.5,
    normalScale: 0.7,
    roughness: 0.62,
    metalness: 0,
    color: '#f2e8dc',
  });
  const wallMat = nx.materials.create({
    name: 'Interior plaster wall',
    map: wallDiff,
    normalMap: wallNor,
    roughnessMap: wallArm,
    aoMap: wallArm,
    aoMapIntensity: 0.4,
    normalScale: 0.5,
    roughness: 0.92,
    metalness: 0,
    color: '#f3ede4',
  });
  const rugMat = nx.materials.create({
    name: 'Interior woven rug',
    normalMap: rugNor,
    roughnessMap: rugArm,
    aoMap: rugArm,
    aoMapIntensity: 0.6,
    normalScale: 0.9,
    roughness: 0.96,
    metalness: 0,
    color: '#3f5f63',
  });
  const ceilingMat = nx.materials.create({
    name: 'Interior ceiling',
    color: '#efe9df',
    roughness: 0.95,
    metalness: 0,
  });
  const trimMat = nx.materials.create({
    name: 'Interior dark trim',
    color: '#2b2520',
    roughness: 0.55,
    metalness: 0.25,
  });
  const frameMat = nx.materials.create({
    name: 'Interior picture frame',
    color: '#3a2c1f',
    roughness: 0.5,
    metalness: 0.15,
  });
  const curtainMat = nx.materials.create({
    name: 'Interior sheer curtain',
    color: '#f3e2cc',
    roughness: 0.9,
    metalness: 0,
    transparent: true,
    opacity: 0.3,
    side: 'double',
    depthWrite: false,
  });
  const bulbMat = nx.materials.create({
    name: 'Interior pendant bulb',
    preset: 'emissive',
    color: '#ffe0b5',
    emissive: '#ffc98a',
    emissiveIntensity: 4,
  });
  const brassMat = nx.materials.create({
    name: 'Interior brass decor',
    preset: 'metal',
    color: '#c9964a',
    roughness: 0.28,
    metalness: 1,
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

  // Room shell: 9 m wide, 6.6 m deep, 3.4 m high. Left wall has a 3 m window opening.
  scene.objects.add({
    name: 'Floor',
    geometry: { type: 'plane', width: 9, height: 6.6 },
    material: floorMat,
    rotation: [-90, 0, 0],
    castShadow: false,
    receiveShadow: true,
  });
  scene.objects.add({
    name: 'Back wall',
    geometry: { type: 'plane', width: 9, height: 3.4 },
    material: wallMat,
    position: [0, 1.7, -3.3],
    receiveShadow: true,
  });
  scene.objects.add({
    name: 'Right wall',
    geometry: { type: 'plane', width: 6.6, height: 3.4 },
    material: wallMat,
    position: [4.5, 1.7, 0],
    rotation: [0, -90, 0],
    receiveShadow: true,
  });
  scene.objects.add({
    name: 'Front wall',
    geometry: { type: 'plane', width: 9, height: 3.4 },
    material: wallMat,
    position: [0, 1.7, 3.3],
    rotation: [0, 180, 0],
    receiveShadow: true,
  });
  scene.objects.add({
    name: 'Ceiling',
    geometry: { type: 'plane', width: 9, height: 6.6 },
    material: ceilingMat,
    position: [0, 3.4, 0],
    rotation: [90, 0, 0],
    castShadow: false,
    receiveShadow: false,
  });
  // Left wall segments around the window: z in [-1.5, 1.5], y in [0.9, 2.95].
  scene.objects.add({
    name: 'Left wall back',
    geometry: { type: 'plane', width: 1.8, height: 3.4 },
    material: wallMat,
    position: [-4.5, 1.7, -2.4],
    rotation: [0, 90, 0],
    receiveShadow: true,
  });
  scene.objects.add({
    name: 'Left wall front',
    geometry: { type: 'plane', width: 1.8, height: 3.4 },
    material: wallMat,
    position: [-4.5, 1.7, 2.4],
    rotation: [0, 90, 0],
    receiveShadow: true,
  });
  scene.objects.add({
    name: 'Left wall below window',
    geometry: { type: 'plane', width: 3.0, height: 0.9 },
    material: wallMat,
    position: [-4.5, 0.45, 0],
    rotation: [0, 90, 0],
    receiveShadow: true,
  });
  scene.objects.add({
    name: 'Left wall above window',
    geometry: { type: 'plane', width: 3.0, height: 0.45 },
    material: wallMat,
    position: [-4.5, 3.175, 0],
    rotation: [0, 90, 0],
    receiveShadow: true,
  });

  // Window frame and mullions.
  addBox('Window sill', 0.2, 0.07, 3.25, [-4.4, 0.9, 0], trimMat);
  addBox('Window head', 0.14, 0.08, 3.2, [-4.42, 2.95, 0], trimMat);
  for (const z of [-1.48, 0, 1.48]) {
    addBox(`Window mullion ${z}`, 0.09, 2.08, 0.09, [-4.43, 1.925, z], trimMat);
  }
  addBox('Window transom', 0.07, 0.06, 3.02, [-4.43, 2.02, 0], trimMat);

  // Bright sky card outside the window and sheer curtains.
  const skyTexture = nx.textures.create({
    type: 'gradient',
    name: 'Window sky gradient',
    width: 64,
    height: 64,
    colorA: '#ffe8c2',
    colorB: '#79aee4',
    cells: 5,
  });
  const skyMat = nx.materials.create({
    name: 'Window sky glow',
    map: skyTexture,
    emissive: '#ffffff',
    emissiveMap: skyTexture,
    emissiveIntensity: 1.0,
    roughness: 1,
    metalness: 0,
  });
  scene.objects.add({
    name: 'Window sky card',
    geometry: { type: 'plane', width: 4.0, height: 2.6 },
    material: skyMat,
    position: [-5.7, 1.95, 0],
    rotation: [0, 90, 0],
    castShadow: false,
    receiveShadow: false,
  });
  const hillMat = nx.materials.create({
    name: 'Garden hill haze',
    color: '#9db9b4',
    emissive: '#6b8b88',
    emissiveIntensity: 0.5,
    roughness: 1,
    metalness: 0,
  });
  const gardenMat = nx.materials.create({
    name: 'Garden treeline',
    color: '#5f8568',
    emissive: '#314c39',
    emissiveIntensity: 0.35,
    roughness: 1,
    metalness: 0,
  });
  scene.objects.add({
    name: 'Distant hill',
    geometry: { type: 'plane', width: 4.8, height: 1.6 },
    material: hillMat,
    position: [-5.55, 1.25, 0.1],
    rotation: [0, 90, 0],
    castShadow: false,
    receiveShadow: false,
  });
  scene.objects.add({
    name: 'Garden treeline',
    geometry: { type: 'plane', width: 4.0, height: 0.95 },
    material: gardenMat,
    position: [-5.42, 1.02, -0.35],
    rotation: [0, 90, 0],
    castShadow: false,
    receiveShadow: false,
  });
  addBox('Curtain rod', 0.06, 0.06, 3.72, [-4.34, 3.12, 0], trimMat, { castShadow: false });
  for (const side of [-1, 1]) {
    scene.objects.add({
      name: `Sheer curtain ${side}`,
      geometry: { type: 'plane', width: 0.46, height: 2.5 },
      material: curtainMat,
      position: [-4.33, 1.83, side * 1.56],
      rotation: [0, 90, 0],
      castShadow: false,
      receiveShadow: false,
    });
  }

  // Baseboards.
  addBox('Baseboard back', 9, 0.12, 0.05, [0, 0.06, -3.275], trimMat, { castShadow: false });
  addBox('Baseboard right', 0.05, 0.12, 6.6, [4.475, 0.06, 0], trimMat, { castShadow: false });
  addBox('Baseboard left', 0.05, 0.12, 6.6, [-4.475, 0.06, 0], trimMat, { castShadow: false });

  // Rug.
  scene.objects.add({
    name: 'Woven rug',
    geometry: { type: 'plane', width: 4.7, height: 3.15 },
    material: rugMat,
    position: [-0.35, 0.014, -1.05],
    rotation: [-90, 0, 0],
    castShadow: false,
    receiveShadow: true,
  });

  // Wall art above the sofa: layered geometric print built from procedural shapes.
  const paperMat = nx.materials.create({
    name: 'Print paper',
    color: '#efe4d2',
    roughness: 0.9,
    metalness: 0,
  });
  const tealMat = nx.materials.create({
    name: 'Print teal',
    color: '#2c5a68',
    roughness: 0.85,
    metalness: 0,
  });
  const ochreMat = nx.materials.create({
    name: 'Print ochre',
    color: '#d59a4b',
    roughness: 0.8,
    metalness: 0,
  });
  const rustMat = nx.materials.create({
    name: 'Print rust',
    color: '#b5553d',
    roughness: 0.85,
    metalness: 0,
  });
  const inkMat = nx.materials.create({
    name: 'Print navy',
    color: '#1d3247',
    roughness: 0.8,
    metalness: 0,
  });
  addBox('Picture frame', 1.86, 1.28, 0.06, [-0.45, 2.32, -3.26], frameMat);
  addBox('Picture mat', 1.74, 1.16, 0.012, [-0.45, 2.32, -3.225], paperMat, { castShadow: false });
  const addPrintPlane = (
    name: string,
    width: number,
    height: number,
    position: [number, number, number],
    material: MaterialInput,
  ): NexusObject =>
    scene.objects.add({
      name,
      geometry: { type: 'plane', width, height },
      material,
      position,
      castShadow: false,
      receiveShadow: false,
    });
  addPrintPlane('Print teal field', 0.72, 0.74, [-0.88, 2.32, -3.216], tealMat);
  scene.objects.add({
    name: 'Print ochre sun',
    geometry: { type: 'sphere', radius: 0.25, widthSegments: 28, heightSegments: 14 },
    material: ochreMat,
    scale: [1, 1, 0.04],
    position: [-0.12, 2.52, -3.214],
    castShadow: false,
    receiveShadow: false,
  });
  addPrintPlane('Print rust block', 0.3, 0.72, [0.22, 2.17, -3.216], rustMat);
  addPrintPlane('Print navy line', 0.5, 0.065, [-0.86, 1.99, -3.214], inkMat);
  addPrintPlane('Print navy dot', 0.14, 0.14, [0.22, 2.69, -3.214], inkMat);

  // CC0 furniture and decor.
  const tracker = new AssetTracker(nx, scene);
  const loaders: Promise<NexusAssetInstance>[] = [
    tracker.place('/showcase-assets/models/Sofa_01/Sofa_01_1k.gltf', {
      name: 'Sofa',
      position: [-0.55, 0, -2.52],
      rotation: [0, 0, 0],
      scale: 1.45,
    }),
    tracker.place('/showcase-assets/models/CoffeeTable_01/CoffeeTable_01_1k.gltf', {
      name: 'Coffee table',
      position: [-0.35, 0, -0.72],
      rotation: [0, 8, 0],
      scale: 1.06,
    }),
    tracker.place('/showcase-assets/models/ArmChair_01/ArmChair_01_1k.gltf', {
      name: 'Armchair',
      position: [-2.75, 0, -0.15],
      rotation: [0, 32, 0],
      scale: 1.12,
    }),
    tracker.place('/showcase-assets/models/Shelf_01/Shelf_01_1k.gltf', {
      name: 'Shelf',
      position: [2.95, 0, -3.28],
      rotation: [0, 0, 0],
      scale: 1.0,
    }),
    tracker.place('/showcase-assets/models/ceramic_vase_01/ceramic_vase_01_1k.gltf', {
      name: 'Ceramic vase',
      position: [-0.84, 0.55, -0.86],
      rotation: [0, 20, 0],
      scale: 1.35,
    }),
    tracker.place('/showcase-assets/models/calathea_orbifolia_01/calathea_orbifolia_01_1k.gltf', {
      name: 'Calathea cluster',
      position: [3.42, 0.21, -2.28],
      rotation: [0, -32, 0],
      scale: 1.0,
    }),
    tracker.place('/showcase-assets/models/caged_hanging_light/caged_hanging_light_1k.gltf', {
      name: 'Pendant lamp',
      position: [-0.35, 3.38, -0.86],
      rotation: [0, 22, 0],
      scale: 1.15,
    }),
  ];
  await Promise.all(loaders);

  // Low walnut planter for the calathea bed in the right corner.
  const planterMat = nx.materials.create({
    name: 'Interior planter walnut',
    color: '#4b3729',
    roughness: 0.62,
    metalness: 0.05,
  });
  const soilMat = nx.materials.create({
    name: 'Interior planter soil',
    color: '#33261a',
    roughness: 1,
    metalness: 0,
  });
  addBox('Plant planter', 1.95, 0.2, 0.92, [3.22, 0.1, -1.92], planterMat, { rotation: [0, -32, 0] });
  addBox('Plant planter soil', 1.82, 0.03, 0.78, [3.22, 0.205, -1.92], soilMat, {
    rotation: [0, -32, 0],
    castShadow: false,
  });

  // Pendant bulb glow.
  scene.objects.add({
    name: 'Pendant bulb',
    geometry: { type: 'sphere', radius: 0.085, widthSegments: 16, heightSegments: 10 },
    material: bulbMat,
    position: [-0.35, 2.74, -0.86],
    castShadow: false,
    receiveShadow: false,
  });

  // Medium and high detail accessories are toggled by quality.
  const mediumDetail: NexusObject[] = [];
  const highDetail: NexusObject[] = [];

  const cushionColors = ['#c96a4a', '#2f6f75', '#dfbb7a'];
  const cushionSpots: Array<[number, number, number, [number, number, number]]> = [
    [-1.28, 0.9, -2.66, [-14, 24, 10]],
    [0.1, 0.9, -2.68, [-14, -18, -8]],
    [0.62, 0.92, -2.6, [-10, -28, 12]],
  ];
  cushionSpots.forEach(([x, y, z, rotation], index) => {
    mediumDetail.push(
      addBox(`Cushion ${index + 1}`, 0.42, 0.42, 0.15, [x, y, z], nx.materials.create({
        name: `Cushion fabric ${index + 1}`,
        color: cushionColors[index] ?? '#c96a4a',
        roughness: 0.92,
        metalness: 0,
      }), { rotation }),
    );
  });

  const bookColors = ['#41616f', '#b45a42', '#d8bf8f', '#334a3e', '#7a3f55', '#c9a35e'];
  for (let index = 0; index < 2; index += 1) {
    mediumDetail.push(
      addBox(
        `Table book ${index + 1}`,
        0.34 - index * 0.04,
        0.045,
        0.24 - index * 0.02,
        [-0.02 + index * 0.03, 0.574 + index * 0.046, -0.58 - index * 0.03],
        nx.materials.create({
          name: `Book cover ${index + 1}`,
          color: bookColors[index] ?? '#41616f',
          roughness: 0.75,
          metalness: 0,
        }),
        { rotation: [0, -10 + index * 16, 0] },
      ),
    );
  }
  // Shelf-top books and a small brass bowl.
  for (let index = 0; index < 4; index += 1) {
    mediumDetail.push(
      addBox(
        `Shelf book ${index + 1}`,
        0.34,
        0.05,
        0.25,
        [2.55 + index * 0.025, 2.108 + index * 0.05, -3.14],
        nx.materials.create({
          name: `Shelf book cover ${index + 1}`,
          color: bookColors[(index + 2) % bookColors.length] ?? '#41616f',
          roughness: 0.78,
          metalness: 0,
        }),
        { rotation: [0, index * 9 - 8, 0] },
      ),
    );
  }
  mediumDetail.push(
    scene.objects.add({
      name: 'Brass bowl',
      geometry: { type: 'sphere', radius: 0.16, widthSegments: 20, heightSegments: 10 },
      material: brassMat,
      scale: [1, 0.42, 1],
      position: [3.25, 2.14, -3.1],
    }),
  );
  // Books and a brass bowl on the shelf boards.
  const boardY = (index: number): number => 0.33 + index * 0.265;
  for (let index = 0; index < 4; index += 1) {
    mediumDetail.push(
      addBox(
        `Shelf row a book ${index + 1}`,
        0.032,
        0.16 + (index % 2) * 0.025,
        0.17,
        [2.6 + index * 0.042, boardY(1) + 0.085, -3.11],
        nx.materials.create({
          name: `Shelf row a cover ${index + 1}`,
          color: bookColors[(index + 1) % bookColors.length] ?? '#41616f',
          roughness: 0.78,
          metalness: 0,
        }),
        { rotation: [0, 0, index === 3 ? -8 : 0] },
      ),
    );
  }
  for (let index = 0; index < 3; index += 1) {
    mediumDetail.push(
      addBox(
        `Shelf row b book ${index + 1}`,
        0.03,
        0.17,
        0.17,
        [3.12 - index * 0.04, boardY(4) + 0.09, -3.11],
        nx.materials.create({
          name: `Shelf row b cover ${index + 1}`,
          color: bookColors[(index + 3) % bookColors.length] ?? '#b45a42',
          roughness: 0.78,
          metalness: 0,
        }),
      ),
    );
  }
  mediumDetail.push(
    scene.objects.add({
      name: 'Shelf brass bowl',
      geometry: { type: 'sphere', radius: 0.085, widthSegments: 18, heightSegments: 10 },
      material: brassMat,
      scale: [1, 0.45, 1],
      position: [2.72, boardY(3) + 0.045, -3.11],
    }),
  );

  // High detail extras: more books, cushions and two framed prints on the right wall.
  for (let index = 0; index < 5; index += 1) {
    highDetail.push(
      addBox(
        `High book ${index + 1}`,
        0.3,
        0.045,
        0.22,
        [3.12 + (index % 2) * 0.02, 2.105 + index * 0.046, -3.12 - (index % 2) * 0.05],
        nx.materials.create({
          name: `High shelf book ${index + 1}`,
          color: bookColors[(index + 1) % bookColors.length] ?? '#b45a42',
          roughness: 0.78,
          metalness: 0,
        }),
        { rotation: [0, 6 - index * 5, 0] },
      ),
    );
  }
  highDetail.push(
    scene.objects.add({
      name: 'Armchair throw pillow',
      geometry: { type: 'box', width: 0.34, height: 0.34, depth: 0.12 },
      material: nx.materials.create({
        name: 'Throw pillow terracotta',
        color: '#b95b3d',
        roughness: 0.92,
        metalness: 0,
      }),
      position: [-2.63, 0.8, -0.26],
      rotation: [-12, 36, 6],
    }),
  );
  highDetail.push(
    addBox('Side stack base book', 0.32, 0.06, 0.25, [2.15, 0.03, 2.0], nx.materials.create({
      name: 'Side book cover',
      color: '#354c5c',
      roughness: 0.78,
      metalness: 0,
    }), { rotation: [0, 22, 0] }),
  );
  // Two small wall prints above the armchair side.
  for (let index = 0; index < 2; index += 1) {
    const z = 1.0 + index * 0.72;
    highDetail.push(addBox(`Right print frame ${index + 1}`, 0.05, 0.82, 0.6, [4.45, 2.1, z], frameMat, { rotation: [0, 0, 0] }));
    highDetail.push(
      scene.objects.add({
        name: `Right print ${index + 1}`,
        geometry: { type: 'plane', width: 0.5, height: 0.7 },
        material: nx.materials.create({
          name: `Right print color ${index + 1}`,
          color: index === 0 ? '#c98458' : '#5a7b8c',
          roughness: 0.8,
          metalness: 0,
        }),
        position: [4.42, 2.1, z],
        rotation: [0, -90, 0],
        castShadow: false,
      }),
    );
  }

  // Lights.
  const sun = (quality: ShowcaseQuality): NexusLight =>
    scene.lights.add({
      type: 'directional',
      name: 'Window sun',
      color: '#ffe0ba',
      intensity: 3.4,
      position: [-9.5, 8.5, 3.2],
      target: [1.5, 0, -1.1],
      castShadow: true,
      shadowMapSize: shadowMapSize(quality),
      shadowCameraSize: 8.5,
      shadowNear: 0.5,
      shadowFar: 32,
      shadowBias: -0.0006,
      shadowNormalBias: 0.03,
    });
  let quality: ShowcaseQuality = 'medium';
  let sunLight = sun(quality);
  scene.lights.add({
    type: 'hemisphere',
    name: 'Room ambient',
    skyColor: '#dfe8ff',
    groundColor: '#6b5745',
    intensity: 0.55,
  });
  scene.lights.add({
    type: 'point',
    name: 'Pendant warm light',
    color: '#ffd0a0',
    intensity: 18,
    position: [-0.35, 2.72, -0.86],
    distance: 9,
    decay: 2,
  });
  scene.lights.add({
    type: 'point',
    name: 'Shelf warm light',
    color: '#ffc78f',
    intensity: 6,
    position: [2.7, 2.2, -1.5],
    distance: 7,
    decay: 2,
  });

  // Dust motes are visible in live mode and disabled in capture mode for repeatable images.
  const dust: NexusParticles = scene.particles.add({
    name: 'Sunlit dust',
    count: 120,
    position: [0.2, 0.6, -0.6],
    color: '#ffe6c4',
    opacity: 0.5,
    size: 0.035,
    speed: 0.22,
    spread: 2.3,
    height: 2.2,
    blending: 'additive',
  });

  let captured = false;
  let disposed = false;

  const applyDetail = (): void => {
    for (const object of mediumDetail) object.setVisible(quality !== 'low');
    for (const object of highDetail) object.setVisible(quality === 'high');
    dust.setEnabled(!captured && quality !== 'low');
  };

  const setQuality = (next: ShowcaseQuality): void => {
    if (quality === next) {
      applyDetail();
      return;
    }
    quality = next;
    sunLight.dispose();
    sunLight = sun(quality);
    applyDetail();
  };

  const runtime: ShowcaseSceneRuntime = {
    id: 'interior',
    title: 'Sunlit lounge',
    eyebrow: 'Scene 01 · Realistic interior',
    description:
      'A 9 × 6.6 m living room with a herringbone oak floor, plaster walls, a 3 m window and warm afternoon light. Furniture and decor are CC0 Poly Haven models; the room shell, window, frames and accessories are procedural.',
    scene,
    camera,
    presets: PRESETS,
    defaultPreset: 'overview',
    defaultEffects: DEFAULT_EFFECTS,
    extraControl: null,
    orbitLimits: {
      minRadius: 1.4,
      maxRadius: 8.2,
      minElevation: -0.12,
      maxElevation: 1.15,
    },
    setQuality,
    extras: (): ShowcaseExtras => ({}),
    pipelineOptions: (effects, tier) =>
      effectPipelineOptions(effects, {
        ao: {
          radius: 0.55,
          intensity: tier === 'low' ? 0.85 : 1.1,
          samples: tier === 'high' ? 16 : 12,
          resolutionScale: tier === 'high' ? 0.6 : 0.5,
        },
        bloom: { strength: 0.26, radius: 0.62, threshold: 0.92 },
        fog: {
          density: 0.016,
          color: '#ffe2c2',
          scattering: 0.65,
          height: 0.2,
          falloff: 0.25,
          maxDistance: 26,
        },
        dof: { focusDistance: 4.6, focalLength: 2.6, bokehScale: 1.3 },
        colorGrading: {
          brightness: 1.02,
          contrast: 1.05,
          saturation: 1.08,
          temperature: 0.07,
          tint: 0.01,
        },
        ssr: { intensity: 0.55, maxDistance: 4.5, thickness: 0.4, quality: 0.5 },
        gi: { intensity: 0.75, radius: 5, thickness: 1.2, slices: 2, steps: 8 },
      }),
    update: () => undefined,
    prepareCapture(): void {
      captured = true;
      dust.setEnabled(false);
    },
    prepareLive(): void {
      captured = false;
      applyDetail();
    },
    snapshot(): ShowcaseSceneSnapshot {
      const stats = liveStats(nx);
      return {
        id: 'interior',
        quality,
        objects: scene.objects.list().length,
        assets: tracker.count(),
        lights: scene.lights.list().length,
        triangles: stats.triangles,
        drawCalls: stats.drawCalls,
        extras: {
          mediumDetail: quality !== 'low' ? mediumDetail.length : 0,
          highDetail: quality === 'high' ? highDetail.length : 0,
          particles: dust.enabled,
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
