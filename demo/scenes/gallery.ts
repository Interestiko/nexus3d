import type {
  MaterialOptions,
  Nexus,
  NexusMaterial,
  NexusObject,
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
    position: [0, 2.55, 8.2],
    lookAt: [0, 1.55, -1.8],
    fov: 52,
  },
  {
    id: 'glass',
    label: 'Glass',
    position: [-1.6, 1.76, 4.0],
    lookAt: [-1.6, 1.4, 1.5],
    fov: 34,
  },
  {
    id: 'metals',
    label: 'Metals',
    position: [-0.4, 1.85, 0.2],
    lookAt: [-3.4, 1.55, -2.6],
    fov: 42,
  },
  {
    id: 'jade',
    label: 'Jade & marble',
    position: [3.1, 1.72, -0.2],
    lookAt: [1.5, 1.42, -2.6],
    fov: 40,
  },
];

const DEFAULT_EFFECTS: ShowcaseEffects = effectsWith({
  ao: true,
  bloom: true,
  colorGrading: true,
  antiAliasing: true,
});

interface Exhibit {
  readonly name: string;
  readonly x: number;
  readonly z: number;
  readonly orb: NexusObject;
}

/** Builds the material gallery: eight material orbs and a hero sphere on lit plinths. */
export async function createGalleryScene(
  nx: Nexus,
  textures: TextureCache,
): Promise<ShowcaseSceneRuntime> {
  const scene: NexusScene = nx.scenes.create({
    name: 'Showcase material gallery',
    background: '#05070a',
    environment: { preset: 'studio', intensity: 0.72 },
  });
  const camera = scene.cameras.add({
    name: 'Gallery camera',
    position: PRESETS[0]!.position,
    lookAt: PRESETS[0]!.lookAt,
    fov: PRESETS[0]!.fov,
    near: 0.05,
    far: 60,
  });

  const [marbleFloorDiff, marbleFloorNor, marbleFloorArm, marbleOrbDiff, marbleOrbNor, marbleOrbArm, woodDiff, woodNor, woodArm, fabricDiff, fabricNor, fabricArm] =
    await Promise.all([
      textures.load('/showcase-assets/textures/marble_01_diff.jpg', {
        name: 'Gallery marble floor color',
        repeat: [4, 3.5],
      }),
      textures.load('/showcase-assets/textures/marble_01_nor_gl.jpg', {
        name: 'Gallery marble floor normal',
        repeat: [4, 3.5],
      }),
      textures.load('/showcase-assets/textures/marble_01_arm.jpg', {
        name: 'Gallery marble floor arm',
        repeat: [4, 3.5],
      }),
      textures.load('/showcase-assets/textures/marble_01_diff.jpg', {
        name: 'Marble orb color',
        repeat: [1, 1],
      }),
      textures.load('/showcase-assets/textures/marble_01_nor_gl.jpg', {
        name: 'Marble orb normal',
        repeat: [1, 1],
      }),
      textures.load('/showcase-assets/textures/marble_01_arm.jpg', {
        name: 'Marble orb arm',
        repeat: [1, 1],
      }),
      textures.load('/showcase-assets/textures/herringbone_parquet_diff.jpg', {
        name: 'Parquet orb color',
        repeat: [1, 1],
      }),
      textures.load('/showcase-assets/textures/herringbone_parquet_nor_gl.jpg', {
        name: 'Parquet orb normal',
        repeat: [1, 1],
      }),
      textures.load('/showcase-assets/textures/herringbone_parquet_arm.jpg', {
        name: 'Parquet orb arm',
        repeat: [1, 1],
      }),
      textures.load('/showcase-assets/textures/quatrefoil_jacquard_fabric_diff.jpg', {
        name: 'Fabric orb color',
        repeat: [1, 1],
      }),
      textures.load('/showcase-assets/textures/quatrefoil_jacquard_fabric_nor_gl.jpg', {
        name: 'Fabric orb normal',
        repeat: [1, 1],
      }),
      textures.load('/showcase-assets/textures/quatrefoil_jacquard_fabric_arm.jpg', {
        name: 'Fabric orb arm',
        repeat: [1, 1],
      }),
    ]);

  const floorMat = nx.materials.create({
    name: 'Gallery polished marble floor',
    map: marbleFloorDiff,
    normalMap: marbleFloorNor,
    roughnessMap: marbleFloorArm,
    aoMap: marbleFloorArm,
    normalScale: 0.45,
    roughness: 0.52,
    metalness: 0.05,
    color: '#9aa4b4',
  });
  const wallMat = nx.materials.create({
    name: 'Gallery dark wall',
    color: '#111824',
    roughness: 0.82,
    metalness: 0.25,
  });
  const ceilingMat = nx.materials.create({
    name: 'Gallery ceiling',
    color: '#080b10',
    roughness: 0.9,
    metalness: 0.1,
  });
  const pedestalMat = nx.materials.create({
    name: 'Gallery plinth',
    color: '#1c2530',
    roughness: 0.55,
    metalness: 0.3,
  });
  const brassMat = nx.materials.create({
    name: 'Gallery plinth cap',
    preset: 'metal',
    color: '#c29a5c',
    roughness: 0.3,
    metalness: 1,
  });
  const plaqueMat = nx.materials.create({
    name: 'Gallery plaque',
    color: '#0a0f16',
    roughness: 0.4,
    metalness: 0.5,
  });
  const glowBlue = nx.materials.create({
    name: 'Gallery blue strip',
    preset: 'emissive',
    color: '#a9cbff',
    emissive: '#5b9dff',
    emissiveIntensity: 2.4,
  });
  const glowAmber = nx.materials.create({
    name: 'Gallery amber strip',
    preset: 'emissive',
    color: '#ffe2ad',
    emissive: '#ffb75e',
    emissiveIntensity: 2.2,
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
  ): NexusObject => addBox(name, width, height, depth, position, material, { castShadow: false, receiveShadow: false });

  // Shell: 16 m wide, 14 m deep, 6.5 m high.
  scene.objects.add({
    name: 'Gallery floor',
    geometry: { type: 'plane', width: 16, height: 14 },
    material: floorMat,
    position: [0, 0, 1],
    rotation: [-90, 0, 0],
    castShadow: false,
    receiveShadow: true,
  });
  scene.objects.add({
    name: 'Gallery back wall',
    geometry: { type: 'plane', width: 16, height: 6.5 },
    material: wallMat,
    position: [0, 3.25, -5.6],
    receiveShadow: true,
  });
  scene.objects.add({
    name: 'Gallery left wall',
    geometry: { type: 'plane', width: 14, height: 6.5 },
    material: wallMat,
    position: [-8, 3.25, 1],
    rotation: [0, 90, 0],
    receiveShadow: true,
  });
  scene.objects.add({
    name: 'Gallery right wall',
    geometry: { type: 'plane', width: 14, height: 6.5 },
    material: wallMat,
    position: [8, 3.25, 1],
    rotation: [0, -90, 0],
    receiveShadow: true,
  });
  scene.objects.add({
    name: 'Gallery ceiling',
    geometry: { type: 'plane', width: 16, height: 14 },
    material: ceilingMat,
    position: [0, 6.5, 1],
    rotation: [90, 0, 0],
    castShadow: false,
    receiveShadow: false,
  });

  const mediumDetail: NexusObject[] = [];
  const highDetail: NexusObject[] = [];
  const exhibits: Exhibit[] = [];

  const orbGeometry = (radius: number): { type: 'sphere'; radius: number; widthSegments: number; heightSegments: number } => ({
    type: 'sphere',
    radius,
    widthSegments: 40,
    heightSegments: 24,
  });

  const addPlinth = (
    name: string,
    x: number,
    z: number,
    width: number,
    height: number,
    withPlaque: boolean,
  ): number => {
    addBox(`${name} body`, width, height, width, [x, height / 2, z], pedestalMat);
    addBox(`${name} cap`, width + 0.14, 0.07, width + 0.14, [x, height + 0.035, z], brassMat);
    if (withPlaque) {
      mediumDetail.push(addBox(`${name} plaque`, 0.5, 0.12, 0.025, [x, 0.7, z + width / 2 + 0.014], plaqueMat, { castShadow: false }));
      mediumDetail.push(addStrip(`${name} plaque glow`, 0.26, 0.018, 0.03, [x, 0.7, z + width / 2 + 0.032], glowAmber));
    }
    return height + 0.07;
  };

  const woodMat = nx.materials.create({
    name: 'Gallery parquet wood',
    type: 'physical',
    map: woodDiff,
    normalMap: woodNor,
    roughnessMap: woodArm,
    aoMap: woodArm,
    normalScale: 0.55,
    roughness: 0.75,
    metalness: 0,
    clearcoat: 0.5,
    clearcoatRoughness: 0.18,
    color: '#f0e4d6',
  });
  const glassMat = nx.materials.create({
    name: 'Gallery clear glass',
    type: 'physical',
    color: '#f0fbff',
    roughness: 0.05,
    metalness: 0,
    transmission: 1,
    thickness: 0.35,
    ior: 1.45,
    attenuationColor: '#bfe8ff',
    attenuationDistance: 3.2,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    specularIntensity: 1,
  });
  const emissiveMat = nx.materials.create({
    name: 'Gallery lava emissive',
    preset: 'emissive',
    color: '#ff9a5e',
    emissive: '#ff4b1f',
    emissiveIntensity: 1.15,
  });
  const fabricMat = nx.materials.create({
    name: 'Gallery woven jacquard',
    type: 'physical',
    map: fabricDiff,
    normalMap: fabricNor,
    roughnessMap: fabricArm,
    aoMap: fabricArm,
    normalScale: 0.7,
    roughness: 0.95,
    metalness: 0,
    sheen: 1,
    sheenColor: '#ffe2cf',
    sheenRoughness: 0.5,
    color: '#ffffff',
  });
  const goldMat = nx.materials.create({
    name: 'Gallery brushed gold',
    type: 'physical',
    preset: 'metal',
    color: '#f2b14c',
    metalness: 1,
    roughness: 0.2,
    anisotropy: 0.55,
    clearcoat: 0.25,
    clearcoatRoughness: 0.2,
  });
  const iridescentMat = nx.materials.create({
    name: 'Gallery iridescent clearcoat',
    type: 'physical',
    color: '#243b66',
    metalness: 0.75,
    roughness: 0.16,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    iridescence: 1,
    dispersion: 0.35,
  });
  const jadeMat = nx.materials.create({
    name: 'Gallery jade subsurface',
    preset: 'subsurface',
    color: '#42b98d',
    roughness: 0.3,
    metalness: 0,
    subsurface: {
      color: '#129468',
      distortion: 0.35,
      ambient: 0.1,
      attenuation: 1.15,
      power: 2.2,
      scale: 6,
    },
  });
  const marbleMat = nx.materials.create({
    name: 'Gallery polished marble',
    type: 'physical',
    map: marbleOrbDiff,
    normalMap: marbleOrbNor,
    roughnessMap: marbleOrbArm,
    aoMap: marbleOrbArm,
    normalScale: 0.5,
    roughness: 0.45,
    metalness: 0,
    clearcoat: 0.25,
    clearcoatRoughness: 0.25,
    color: '#ffffff',
  });
  const heroMat = nx.materials.create({
    name: 'Gallery cobalt clearcoat',
    type: 'physical',
    color: '#2456c9',
    metalness: 0.88,
    roughness: 0.14,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    iridescence: 0.35,
  });

  const orbRadius = 0.36;
  const addExhibit = (
    name: string,
    x: number,
    z: number,
    material: NexusMaterial,
  ): void => {
    const top = addPlinth(name, x, z, 1.05, 0.95, true);
    const orbY = top + orbRadius + 0.01;
    const orb = scene.objects.add({
      name: `${name} orb`,
      geometry: orbGeometry(orbRadius),
      material,
      position: [x, orbY, z],
      receiveShadow: true,
    });
    exhibits.push({ name, x, z, orb });
  };

  // Front row.
  addExhibit('Parquet wood', -4.8, 1.5, woodMat);
  addExhibit('Clear glass', -1.6, 1.5, glassMat);
  addExhibit('Lava emissive', 1.6, 1.5, emissiveMat);
  addExhibit('Woven jacquard', 4.8, 1.5, fabricMat);
  // Back row.
  addExhibit('Brushed gold', -4.0, -2.6, goldMat);
  addExhibit('Iridescent clearcoat', -1.35, -2.6, iridescentMat);
  addExhibit('Jade subsurface', 1.35, -2.6, jadeMat);
  addExhibit('Polished marble', 4.0, -2.6, marbleMat);

  // Hero centrepiece on a taller plinth.
  const heroHeight = 1.15;
  addBox('Hero plinth body', 1.7, heroHeight, 1.7, [0, heroHeight / 2, -4.35], pedestalMat);
  addBox('Hero plinth cap', 1.9, 0.09, 1.9, [0, heroHeight + 0.045, -4.35], brassMat);
  mediumDetail.push(addBox('Hero plaque', 0.7, 0.14, 0.03, [0, 0.86, -3.485], plaqueMat, { castShadow: false }));
  mediumDetail.push(addStrip('Hero plaque glow', 0.38, 0.02, 0.035, [0, 0.86, -3.466], glowAmber));
  const heroOrb = scene.objects.add({
    name: 'Cobalt hero orb',
    geometry: orbGeometry(0.56),
    material: heroMat,
    position: [0, heroHeight + 0.09 + 0.56 + 0.015, -4.35],
    receiveShadow: true,
  });
  void heroOrb;

  // Back wall niche strips behind the back row.
  for (const x of [-4.0, -1.35, 1.35, 4.0]) {
    addStrip(`Niche strip ${x}`, 0.07, 2.9, 0.05, [x, 2.65, -5.54], glowBlue);
  }
  highDetail.push(addStrip('Back wall top bar', 11.2, 0.055, 0.05, [0, 4.55, -5.54], glowBlue));

  // Floor frame strips around the exhibit area (medium detail).
  mediumDetail.push(addStrip('Floor frame front', 11.6, 0.02, 0.06, [0, 0.022, 3.4], glowBlue));
  mediumDetail.push(addStrip('Floor frame back', 11.6, 0.02, 0.06, [0, 0.022, -5.0], glowBlue));
  mediumDetail.push(addStrip('Floor frame left', 0.06, 0.02, 8.4, [-5.8, 0.022, -0.8], glowBlue));
  mediumDetail.push(addStrip('Floor frame right', 0.06, 0.02, 8.4, [5.8, 0.022, -0.8], glowBlue));

  // High detail: four corner light posts.
  for (const x of [-7.3, 7.3]) {
    for (const z of [-4.8, 4.7]) {
      addBox(`Corner post ${x} ${z}`, 0.18, 4.9, 0.18, [x, 2.45, z], pedestalMat, { castShadow: false });
      highDetail.push(addStrip(`Corner post glow ${x} ${z}`, 0.06, 4.3, 0.05, [x, 2.45, z + 0.105], glowBlue));
    }
  }

  // Lights: studio environment, a soft directional fill, seven spotlights.
  scene.lights.add({
    type: 'hemisphere',
    name: 'Gallery ambient',
    skyColor: '#cfdcff',
    groundColor: '#1c2028',
    intensity: 0.24,
  });
  scene.lights.add({
    type: 'directional',
    name: 'Gallery fill',
    color: '#bcd2ff',
    intensity: 0.7,
    position: [3, 7, 7],
    target: [0, 1.5, -1.5],
    castShadow: false,
  });
  for (const x of [-4.8, -1.6, 1.6, 4.8]) {
    scene.lights.add({
      type: 'spot',
      name: `Front spotlight ${x}`,
      color: '#fff1df',
      intensity: 58,
      position: [x, 5.6, 3.4],
      target: [x, 1.35, 1.5],
      angle: 27,
      penumbra: 0.65,
      distance: 16,
      decay: 2,
    });
  }
  for (const x of [-2.7, 2.7]) {
    scene.lights.add({
      type: 'spot',
      name: `Back spotlight ${x}`,
      color: '#dfeaff',
      intensity: 58,
      position: [x, 5.6, 0.0],
      target: [x, 1.35, -2.6],
      angle: 34,
      penumbra: 0.7,
      distance: 16,
      decay: 2,
    });
  }
  scene.lights.add({
    type: 'spot',
    name: 'Hero spotlight',
    color: '#ffffff',
    intensity: 78,
    position: [0, 5.9, -0.6],
    target: [0, 1.75, -4.35],
    angle: 26,
    penumbra: 0.55,
    distance: 18,
    decay: 2,
  });

  const woodOrb = exhibits.find((exhibit) => exhibit.name === 'Parquet wood')?.orb;
  const glassOrb = exhibits.find((exhibit) => exhibit.name === 'Clear glass')?.orb;
  const emissiveOrb = exhibits.find((exhibit) => exhibit.name === 'Lava emissive')?.orb;
  const fabricOrb = exhibits.find((exhibit) => exhibit.name === 'Woven jacquard')?.orb;
  const iridescentOrb = exhibits.find((exhibit) => exhibit.name === 'Iridescent clearcoat')?.orb;
  const jadeOrb = exhibits.find((exhibit) => exhibit.name === 'Jade subsurface')?.orb;
  const marbleOrb = exhibits.find((exhibit) => exhibit.name === 'Polished marble')?.orb;
  void woodOrb;
  void glassOrb;

  const FABRIC_CAPTURE_ROTATION: [number, number, number] = [0, 35, 0];
  const MARBLE_CAPTURE_ROTATION: [number, number, number] = [0, -22, 0];
  const IRIDESCENT_CAPTURE_ROTATION: [number, number, number] = [12, 28, 0];

  let quality: ShowcaseQuality = 'medium';
  let captured = false;
  let disposed = false;

  const applyDetail = (): void => {
    for (const object of mediumDetail) object.setVisible(quality !== 'low');
    for (const object of highDetail) object.setVisible(quality === 'high');
  };

  const setQuality = (next: ShowcaseQuality): void => {
    quality = next;
    applyDetail();
  };

  const applyStaticPose = (): void => {
    fabricOrb?.setRotation(FABRIC_CAPTURE_ROTATION[0], FABRIC_CAPTURE_ROTATION[1], FABRIC_CAPTURE_ROTATION[2]);
    marbleOrb?.setRotation(MARBLE_CAPTURE_ROTATION[0], MARBLE_CAPTURE_ROTATION[1], MARBLE_CAPTURE_ROTATION[2]);
    iridescentOrb?.setRotation(IRIDESCENT_CAPTURE_ROTATION[0], IRIDESCENT_CAPTURE_ROTATION[1], IRIDESCENT_CAPTURE_ROTATION[2]);
  };

  const runtime: ShowcaseSceneRuntime = {
    id: 'gallery',
    title: 'Material gallery',
    eyebrow: 'Scene 04 · Material gallery',
    description:
      'Eight studio-lit material orbs plus a cobalt clearcoat centrepiece: parquet wood, clear glass, lava emissive, woven jacquard, brushed gold, iridescent clearcoat, jade subsurface and polished marble. Floor and orb maps are CC0 Poly Haven textures.',
    scene,
    camera,
    presets: PRESETS,
    defaultPreset: 'overview',
    defaultEffects: DEFAULT_EFFECTS,
    extraControl: null,
    orbitLimits: {
      minRadius: 1.6,
      maxRadius: 13,
      minElevation: -0.08,
      maxElevation: 1.15,
    },
    setQuality,
    extras: (): ShowcaseExtras => ({}),
    pipelineOptions: (effects, tier) =>
      effectPipelineOptions(effects, {
        ao: {
          radius: 0.45,
          intensity: tier === 'low' ? 1.0 : 1.35,
          samples: tier === 'high' ? 16 : 12,
          resolutionScale: tier === 'high' ? 0.6 : 0.5,
        },
        bloom: { strength: 0.4, radius: 0.56, threshold: 0.86 },
        fog: {
          density: 0.009,
          color: '#8fa8d8',
          scattering: 0.6,
          height: 0.5,
          falloff: 0.3,
          maxDistance: 26,
        },
        dof: { focusDistance: 8.6, focalLength: 3.4, bokehScale: 1.6 },
        colorGrading: {
          brightness: 1.03,
          contrast: 1.09,
          saturation: 1.1,
          temperature: 0.03,
          tint: 0.0,
        },
        ssr: { intensity: 1.0, maxDistance: 6.5, thickness: 0.45, quality: 0.5 },
        gi: { intensity: 0.9, radius: 5.5, thickness: 1.2, slices: 2, steps: 8 },
      }),
    update(_deltaSeconds: number, elapsed: number, context): void {
      if (context.capture) return;
      fabricOrb?.setRotation(0, 35 + elapsed * 14, 0);
      marbleOrb?.setRotation(0, -22 - elapsed * 10, 0);
      iridescentOrb?.setRotation(12, 28 + elapsed * 12, 0);
      void emissiveOrb;
      void jadeOrb;
    },
    prepareCapture(): void {
      captured = true;
      applyStaticPose();
    },
    prepareLive(): void {
      captured = false;
    },
    snapshot(): ShowcaseSceneSnapshot {
      const stats = liveStats(nx);
      return {
        id: 'gallery',
        quality,
        objects: scene.objects.list().length,
        assets: 0,
        lights: scene.lights.list().length,
        triangles: stats.triangles,
        drawCalls: stats.drawCalls,
        extras: {
          exhibits: exhibits.length,
          mediumDetail: quality !== 'low' ? mediumDetail.length : 0,
          highDetail: quality === 'high' ? highDetail.length : 0,
          captured,
        },
      };
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      scene.dispose();
    },
  };

  applyStaticPose();
  applyDetail();
  return runtime;
}
