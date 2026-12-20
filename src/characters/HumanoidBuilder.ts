import { Group, Skeleton, SkinnedMesh, Vector3 } from 'three';
import type { CharacterMaterialPalette as Palette } from './CharacterMaterials.js';
import { offset } from './modelTypes.js';
import type { BuiltCharacterModel, FootTarget, SecondaryChain } from './modelTypes.js';
import {
  SkinnedGeometryBuilder,
  createBoneRig,
  type RadiusPair,
  type SkinWeight,
} from './SkinnedBuilder.js';
import { nativeMaterialOf } from './CharacterMaterials.js';
import type { CharacterBuild } from './types.js';

/** @internal Input for the procedural humanoid builder. */
export interface HumanoidBuildOptions {
  readonly preset: 'scout' | 'sentinel';
  readonly height: number;
  readonly build: CharacterBuild;
  readonly seed: number;
  readonly prefix: string;
  readonly palette: Palette;
}

function sampleProfile(
  controls: readonly (readonly [number, number, number])[],
  u: number,
): RadiusPair {
  const t = Math.max(0, Math.min(1, u));
  let previous = controls[0];
  let next = controls[controls.length - 1];
  if (previous === undefined || next === undefined) return [0.05, 0.05];
  if (t <= previous[0]) return [previous[1], previous[2]];
  for (let index = 1; index < controls.length; index += 1) {
    const candidate = controls[index];
    if (candidate === undefined) continue;
    if (t <= candidate[0]) {
      next = candidate;
      break;
    }
    previous = candidate;
  }
  const span = next[0] - previous[0];
  const local = span <= 0 ? 0 : (t - previous[0]) / span;
  const smooth = local * local * (3 - 2 * local);
  return [
    previous[1] + (next[1] - previous[1]) * smooth,
    previous[2] + (next[2] - previous[2]) * smooth,
  ];
}

/**
 * Builds a stylized but deliberately shaped skinned humanoid with layered clothing, armor,
 * hands, feet, head, and facial features. Origin is at the soles.
 */
export function buildHumanoid(options: HumanoidBuildOptions): BuiltCharacterModel {
  const s = options.height / 1.72;
  const buildFactor =
    options.build === 'slim' ? 0.88 : options.build === 'heavy' ? 1.16 : 1.0;
  const limbFactor =
    options.build === 'slim' ? 0.9 : options.build === 'heavy' ? 1.16 : 1.03;
  const shoulderFactor = options.build === 'slim' ? 0.94 : options.build === 'heavy' ? 1.1 : 1.02;
  const hipFactor = options.build === 'slim' ? 0.94 : options.build === 'heavy' ? 1.1 : 1.0;
  const variant = Math.abs(Math.trunc(options.seed)) % 4;
  const strapSide = variant % 2 === 0 ? 1 : -1;
  const pouchSide = variant < 2 ? 1 : -1;

  const definitions: import('./SkinnedBuilder.js').BoneDefinition[] = [];
  const abs = new Map<string, Vector3>();
  const bone = (name: string, parent: string | null, position: Vector3): void => {
    const parentPosition = parent === null ? new Vector3() : abs.get(parent);
    if (parent !== null && parentPosition === undefined) {
      throw new Error(`Missing parent position for ${name}.`);
    }
    definitions.push({
      name,
      parent,
      position: position.clone().sub(parentPosition ?? new Vector3()),
    });
    abs.set(name, position.clone());
  };

  const hipsPos = new Vector3(0, 0.955 * s, 0);
  const spinePos = new Vector3(0, 1.09 * s, 0);
  const chestPos = new Vector3(0, 1.27 * s, 0);
  const neckPos = new Vector3(0, 1.45 * s, 0);
  const headPos = new Vector3(0, 1.55 * s, 0);
  const jawPos = new Vector3(0, 1.565 * s, 0.05 * s);
  bone('root', null, new Vector3(0, 0, 0));
  bone('hips', 'root', hipsPos);
  bone('spine', 'hips', spinePos);
  bone('chest', 'spine', chestPos);
  bone('neck', 'chest', neckPos);
  bone('head', 'neck', headPos);
  bone('jaw', 'head', jawPos);

  const sideNames = [
    { suffix: 'L', side: 1 },
    { suffix: 'R', side: -1 },
  ] as const;
  const hands = new Map<string, Vector3>();
  const fingers = new Map<string, Vector3>();
  const feet = new Map<string, Vector3>();
  const toes = new Map<string, Vector3>();
  for (const { suffix, side } of sideNames) {
    const upperArm = new Vector3(side * 0.2 * shoulderFactor * s, 1.37 * s, 0);
    const forearm = upperArm.clone().add(new Vector3(0, -0.285 * s, 0.012 * s));
    const hand = forearm.clone().add(new Vector3(0, -0.255 * s, 0));
    const finger = hand.clone().add(new Vector3(0, -0.085 * s, 0.014 * s));
    bone(`upperArm.${suffix}`, 'chest', upperArm);
    bone(`forearm.${suffix}`, `upperArm.${suffix}`, forearm);
    bone(`hand.${suffix}`, `forearm.${suffix}`, hand);
    bone(`fingers.${suffix}`, `hand.${suffix}`, finger);
    hands.set(suffix, hand);
    fingers.set(suffix, finger);

    const thigh = new Vector3(side * 0.095 * hipFactor * s, 0.93 * s, 0);
    const shin = thigh.clone().add(new Vector3(0, -0.43 * s, 0.006 * s));
    const foot = shin.clone().add(new Vector3(0, -0.42 * s, 0.008 * s));
    const toe = foot.clone().add(new Vector3(0, -0.045 * s, 0.11 * s));
    bone(`thigh.${suffix}`, 'hips', thigh);
    bone(`shin.${suffix}`, `thigh.${suffix}`, shin);
    bone(`foot.${suffix}`, `shin.${suffix}`, foot);
    bone(`toe.${suffix}`, `foot.${suffix}`, toe);
    feet.set(suffix, foot);
    toes.set(suffix, toe);
  }

  const object = new Group();
  object.name = options.prefix;
  const rig = createBoneRig(object, definitions);
  const index = (name: string): number => {
    const value = rig.boneIndex.get(name);
    if (value === undefined) throw new Error(`Unknown humanoid bone ${name}.`);
    return value;
  };
  const single = (name: string): SkinWeight[] => [{ bone: index(name), weight: 1 }];
  const pair = (first: string, firstWeight: number, second: string): SkinWeight[] => [
    { bone: index(first), weight: firstWeight },
    { bone: index(second), weight: 1 - firstWeight },
  ];
  const geometries = new SkinnedGeometryBuilder(rig);

  // Torso: continuous weighted surface from pelvis to the base of the neck.
  geometries.addChainLoft({
    material: 'cloth',
    joints: [
      offset(hipsPos, 0, -0.06 * s, 0),
      spinePos,
      chestPos,
      offset(neckPos, 0, -0.025 * s, 0),
    ],
    bones: ['hips', 'spine', 'chest'],
    ringsPerSegment: [3, 3, 3],
    radialSegments: 16,
    uTiles: 3,
    radius: (u) => {
      const [x, z] = sampleProfile(
        [
          [0, 0.13, 0.095],
          [0.18, 0.15, 0.105],
          [0.38, 0.125, 0.09],
          [0.62, 0.15, 0.105],
          [0.82, 0.192, 0.12],
          [1, 0.105, 0.08],
        ],
        u,
      );
      return [x * buildFactor * s, z * buildFactor * s];
    },
  });

  // Neck and lower jaw.
  geometries.addChainLoft({
    material: 'skin',
    joints: [offset(neckPos, 0, -0.015 * s, 0), headPos, offset(headPos, 0, 0.055 * s, 0)],
    bones: ['neck', 'head'],
    ringsPerSegment: [2, 1],
    radialSegments: 12,
    radius: (u) => {
      const [x, z] = sampleProfile(
        [
          [0, 0.054, 0.05],
          [0.45, 0.049, 0.046],
          [1, 0.062, 0.055],
        ],
        u,
      );
      return [x * buildFactor * 0.9 * s, z * buildFactor * 0.9 * s];
    },
  });

  // Head, jaw, nose, ears, brows, and eyes.
  const headCenter = offset(headPos, 0, 0.055 * s, 0.012 * s);
  geometries.addEllipsoid({
    material: 'skin',
    center: headCenter,
    radii: new Vector3(0.097 * s, 0.115 * s, 0.105 * s),
    weights: single('head'),
    widthSegments: 18,
    heightSegments: 14,
    deform: (x, y, z) => [x * (1 + 0.08 * y), y, z * (0.92 + 0.06 * y)],
  });
  geometries.addEllipsoid({
    material: 'skin',
    center: offset(headPos, 0, -0.032 * s, 0.073 * s),
    radii: new Vector3(0.067 * s, 0.048 * s, 0.075 * s),
    weights: single('jaw'),
    widthSegments: 14,
    heightSegments: 10,
    deform: (x, y, z) => [x * (1 - 0.18 * Math.max(0, -y)), y, z],
  });
  geometries.addEllipsoid({
    material: 'skin',
    center: offset(headPos, 0, 0.045 * s, 0.119 * s),
    radii: new Vector3(0.018 * s, 0.034 * s, 0.028 * s),
    weights: single('head'),
    widthSegments: 10,
    heightSegments: 8,
  });
  for (const { side } of sideNames) {
    geometries.addEllipsoid({
      material: 'skin',
      center: offset(headPos, side * 0.097 * s, 0.048 * s, 0),
      radii: new Vector3(0.017 * s, 0.034 * s, 0.024 * s),
      weights: single('head'),
      widthSegments: 8,
      heightSegments: 6,
    });
    geometries.addEllipsoid({
      material: 'eye',
      center: offset(headPos, side * 0.035 * s, 0.066 * s, 0.1 * s),
      radii: new Vector3(0.0125 * s, 0.0085 * s, 0.006 * s),
      weights: single('head'),
      widthSegments: 10,
      heightSegments: 6,
    });
    geometries.addRoundedBox({
      material: 'skin',
      center: offset(headPos, side * 0.037 * s, 0.089 * s, 0.098 * s),
      size: new Vector3(0.052 * s, 0.015 * s, 0.02 * s),
      rotation: new Vector3(0, 0, side * -5),
      radius: 0.006 * s,
      weights: single('head'),
    });
  }
  const hairMaterial = options.preset === 'sentinel' ? 'metal' : 'accent';
  geometries.addEllipsoid({
    material: hairMaterial,
    center: offset(headPos, 0, 0.105 * s, -0.018 * s),
    radii: new Vector3(0.102 * s, 0.072 * s, 0.107 * s),
    rotation: new Vector3(-10, 0, 0),
    weights: single('head'),
    widthSegments: 18,
    heightSegments: 10,
  });
  if (options.preset === 'sentinel') {
    geometries.addRoundedBox({
      material: 'metal',
      center: offset(headPos, 0, 0.082 * s, 0.101 * s),
      size: new Vector3(0.135 * s, 0.026 * s, 0.02 * s),
      radius: 0.008 * s,
      weights: single('head'),
    });
    geometries.addCone({
      material: 'metal',
      base: offset(headPos, 0, 0.155 * s, -0.01 * s),
      tip: offset(headPos, 0, 0.215 * s, -0.055 * s),
      radius: 0.02 * s,
      weights: single('head'),
      radialSegments: 6,
    });
  }

  // Layered chest armor, harness, collar, belt, and boots.
  geometries.addRoundedBox({
    material: 'accent',
    center: offset(chestPos, 0, 0.048 * s, 0.088 * s * buildFactor),
    size: new Vector3(0.27 * s * buildFactor, 0.205 * s, 0.072 * s),
    radius: 0.045 * s,
    segments: 3,
    weights: single('chest'),
  });
  geometries.addRoundedBox({
    material: 'trim',
    center: offset(chestPos, 0, 0.03 * s, 0.126 * s * buildFactor),
    size: new Vector3(0.044 * s, 0.35 * s, 0.026 * s),
    rotation: new Vector3(0, 0, strapSide * 34),
    radius: 0.012 * s,
    weights: single('chest'),
  });
  geometries.addRoundedBox({
    material: 'metal',
    center: offset(chestPos, 0, 0.035 * s, 0.14 * s * buildFactor),
    size: new Vector3(0.05 * s, 0.05 * s, 0.018 * s),
    radius: 0.01 * s,
    weights: single('chest'),
  });
  geometries.addEllipsoid({
    material: 'accent',
    center: offset(neckPos, 0, -0.01 * s, -0.015 * s),
    radii: new Vector3(0.115 * s * shoulderFactor, 0.046 * s, 0.1 * buildFactor * s),
    weights: pair('chest', 0.65, 'neck'),
    widthSegments: 16,
    heightSegments: 8,
  });
  geometries.addRoundedBox({
    material: 'trim',
    center: offset(hipsPos, 0, 0.045 * s, 0),
    size: new Vector3(0.33 * s * hipFactor, 0.065 * s, 0.24 * buildFactor * s),
    radius: 0.026 * s,
    weights: single('hips'),
  });
  geometries.addRoundedBox({
    material: 'metal',
    center: offset(hipsPos, 0, 0.045 * s, 0.128 * s * buildFactor),
    size: new Vector3(0.06 * s, 0.052 * s, 0.022 * s),
    radius: 0.008 * s,
    weights: single('hips'),
  });
  geometries.addRoundedBox({
    material: 'trim',
    center: offset(hipsPos, pouchSide * 0.165 * hipFactor * s, 0.005 * s, 0.025 * s),
    size: new Vector3(0.074 * s, 0.125 * s, 0.105 * s),
    radius: 0.02 * s,
    weights: single('hips'),
  });
  geometries.addRoundedBox({
    material: 'metal',
    center: offset(hipsPos, pouchSide * 0.165 * hipFactor * s, 0.055 * s, 0.082 * s),
    size: new Vector3(0.045 * s, 0.022 * s, 0.016 * s),
    radius: 0.006 * s,
    weights: single('hips'),
  });

  // Arms, hands, fingers, and shoulder guards.
  for (const { suffix, side } of sideNames) {
    const upper = abs.get(`upperArm.${suffix}`);
    const fore = abs.get(`forearm.${suffix}`);
    const hand = hands.get(suffix);
    const finger = fingers.get(suffix);
    if (upper === undefined || fore === undefined || hand === undefined || finger === undefined) {
      continue;
    }
    geometries.addChainLoft({
      material: 'cloth',
      joints: [upper, fore, hand, finger],
      bones: [`upperArm.${suffix}`, `forearm.${suffix}`, `hand.${suffix}`],
      ringsPerSegment: [3, 3, 2],
      radialSegments: 12,
      radius: (u) => {
        const [x, z] = sampleProfile(
          [
            [0, 0.066, 0.064],
            [0.25, 0.063, 0.06],
            [0.5, 0.046, 0.046],
            [0.72, 0.057, 0.055],
            [1, 0.038, 0.036],
          ],
          u,
        );
        return [x * limbFactor * s, z * limbFactor * s];
      },
    });
    geometries.addEllipsoid({
      material: 'accent',
      center: offset(upper, side * 0.014 * s, 0.006 * s, 0),
      radii: new Vector3(0.085 * s * buildFactor, 0.064 * s, 0.093 * s * buildFactor),
      weights: single(`upperArm.${suffix}`),
      widthSegments: 14,
      heightSegments: 9,
    });
    if (options.build === 'heavy') {
      geometries.addRoundedBox({
        material: 'metal',
        center: offset(upper, side * 0.035 * s, 0.035 * s, 0),
        size: new Vector3(0.11 * s, 0.03 * s, 0.135 * s),
        radius: 0.012 * s,
        rotation: new Vector3(0, 0, side * -14),
        weights: single(`upperArm.${suffix}`),
      });
    }
    geometries.addRoundedBox({
      material: options.preset === 'sentinel' ? 'metal' : 'trim',
      center: offset(fore, 0, -0.13 * s, 0.008 * s),
      size: new Vector3(0.125 * s * limbFactor, 0.125 * s, 0.122 * s * limbFactor),
      radius: 0.025 * s,
      segments: 2,
      weights: single(`forearm.${suffix}`),
    });
    geometries.addEllipsoid({
      material: 'skin',
      center: offset(hand, 0, -0.047 * s, 0.008 * s),
      radii: new Vector3(0.041 * s, 0.058 * s, 0.03 * s),
      weights: single(`hand.${suffix}`),
      widthSegments: 12,
      heightSegments: 8,
    });
    const fingerOffsets = [-0.027, -0.009, 0.009, 0.027];
    fingerOffsets.forEach((offsetX, fingerIndex) => {
      const length = (fingerIndex === 1 || fingerIndex === 2 ? 0.045 : 0.04) * s;
      geometries.addEllipsoid({
        material: 'skin',
        center: new Vector3(
          finger.x + offsetX * s,
          finger.y - 0.004 * s,
          finger.z + 0.012 * s,
        ),
        radii: new Vector3(0.0105 * s, length, 0.012 * s),
        rotation: new Vector3(8, 0, offsetX * 160),
        weights: single(`fingers.${suffix}`),
        widthSegments: 8,
        heightSegments: 6,
      });
    });
    geometries.addEllipsoid({
      material: 'skin',
      center: offset(hand, side * 0.043 * s, -0.023 * s, 0.03 * s),
      radii: new Vector3(0.014 * s, 0.037 * s, 0.016 * s),
      rotation: new Vector3(18, 0, side * -24),
      weights: single(`hand.${suffix}`),
      widthSegments: 8,
      heightSegments: 6,
    });
  }

  // Legs, knee guards, boots, and toe caps.
  for (const { suffix } of sideNames) {
    const thigh = abs.get(`thigh.${suffix}`);
    const shin = abs.get(`shin.${suffix}`);
    const foot = feet.get(suffix);
    const toe = toes.get(suffix);
    if (thigh === undefined || shin === undefined || foot === undefined || toe === undefined) {
      continue;
    }
    geometries.addChainLoft({
      material: 'cloth',
      joints: [thigh, shin, foot, toe],
      bones: [`thigh.${suffix}`, `shin.${suffix}`, `foot.${suffix}`],
      ringsPerSegment: [3, 4, 2],
      radialSegments: 13,
      radius: (u) => {
        const [x, z] = sampleProfile(
          [
            [0, 0.088, 0.09],
            [0.22, 0.083, 0.086],
            [0.46, 0.063, 0.066],
            [0.7, 0.075, 0.078],
            [1, 0.048, 0.05],
          ],
          u,
        );
        return [x * limbFactor * s, z * limbFactor * s];
      },
    });
    geometries.addEllipsoid({
      material: 'accent',
      center: offset(shin, 0, 0.022 * s, 0.042 * s),
      radii: new Vector3(0.067 * s * limbFactor, 0.075 * s, 0.045 * s),
      weights: pair(`thigh.${suffix}`, 0.35, `shin.${suffix}`),
      widthSegments: 12,
      heightSegments: 8,
    });
    geometries.addEllipsoid({
      material: 'trim',
      center: offset(foot, 0, -0.012 * s, 0.048 * s),
      radii: new Vector3(0.062 * s * limbFactor, 0.06 * s, 0.125 * s),
      weights: single(`foot.${suffix}`),
      widthSegments: 14,
      heightSegments: 9,
      deform: (x, y, z) => [x, y < 0 ? y * 0.68 : y, z],
    });
    geometries.addRoundedBox({
      material: 'sole',
      center: offset(foot, 0, -0.062 * s, 0.047 * s),
      size: new Vector3(0.128 * s * limbFactor, 0.036 * s, 0.27 * s),
      radius: 0.014 * s,
      segments: 2,
      weights: single(`foot.${suffix}`),
    });
    geometries.addEllipsoid({
      material: 'trim',
      center: offset(toe, 0, -0.015 * s, 0.024 * s),
      radii: new Vector3(0.058 * s * limbFactor, 0.039 * s, 0.068 * s),
      weights: single(`toe.${suffix}`),
      widthSegments: 12,
      heightSegments: 8,
      deform: (x, y, z) => [x, y < 0 ? y * 0.72 : y, z],
    });
    geometries.addRoundedBox({
      material: 'metal',
      center: offset(shin, 0, -0.31 * s, 0.045 * s),
      size: new Vector3(0.09 * s, 0.034 * s, 0.035 * s),
      radius: 0.01 * s,
      weights: single(`shin.${suffix}`),
    });
  }

  const meshMaterials: Record<string, Palette[keyof Palette]> = {
    skin: options.palette.skin,
    cloth: options.palette.cloth,
    accent: options.palette.accent,
    trim: options.palette.trim,
    metal: options.palette.metal,
    eye: options.palette.eye,
    sole: options.palette.sole,
  };
  const geometriesByMaterial = geometries.build();
  object.updateMatrixWorld(true);
  const skeleton = new Skeleton([...rig.bones]);
  const meshes: SkinnedMesh[] = [];
  let hasTexturedMaterial = false;
  for (const [key, geometry] of geometriesByMaterial) {
    const handle = meshMaterials[key];
    if (handle === undefined) continue;
    const native = nativeMaterialOf(handle);
    if ((native as unknown as { map?: unknown }).map !== undefined && (native as unknown as { map?: unknown }).map !== null) {
      hasTexturedMaterial = true;
    }
    const mesh = new SkinnedMesh(geometry, native);
    mesh.name = `${options.prefix}-${key}`;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    object.add(mesh);
    mesh.bind(skeleton);
    meshes.push(mesh);
  }
  object.updateMatrixWorld(true);

  const footTargets: FootTarget[] = [
    { joint: 'foot.L', restOffset: 0.08 * s },
    { joint: 'foot.R', restOffset: 0.08 * s },
  ];
  const secondaryChains: SecondaryChain[] = [];
  return {
    object,
    skeleton,
    meshes,
    rig,
    footTargets,
    secondaryChains,
    height: options.height,
    materials: Object.keys(meshMaterials),
    hasTexturedMaterial,
  };
}
