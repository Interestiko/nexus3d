import { Group, Skeleton, SkinnedMesh, Vector3 } from 'three';
import type { CreaturePreset } from './types.js';
import type { CreatureMaterialPalette as Palette } from './CharacterMaterials.js';
import { nativeMaterialOf } from './CharacterMaterials.js';
import type { BuiltCharacterModel, FootTarget, SecondaryChain } from './modelTypes.js';
import {
  SkinnedGeometryBuilder,
  createBoneRig,
  type BoneDefinition,
  type RadiusPair,
  type SkinWeight,
} from './SkinnedBuilder.js';

/** @internal Input for the procedural creature builders. */
export interface CreatureBuildOptions {
  readonly preset: CreaturePreset;
  readonly seed: number;
  readonly prefix: string;
  readonly palette: Palette;
}

function scalePair(pair: RadiusPair, factor: number): RadiusPair {
  return [pair[0] * factor, pair[1] * factor];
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

interface RigDraft {
  readonly definitions: BoneDefinition[];
  readonly abs: Map<string, Vector3>;
}

function createRigDraft(): RigDraft & { add(name: string, parent: string, position: Vector3): void } {
  const definitions: BoneDefinition[] = [];
  const abs = new Map<string, Vector3>();
  definitions.push({ name: 'root', parent: null, position: new Vector3() });
  abs.set('root', new Vector3());
  return {
    definitions,
    abs,
    add(name: string, parent: string, position: Vector3): void {
      const parentPosition = abs.get(parent);
      if (parentPosition === undefined) {
        throw new Error(`Missing creature parent position for ${name}.`);
      }
      definitions.push({
        name,
        parent,
        position: position.clone().sub(parentPosition),
      });
      abs.set(name, position.clone());
    },
  };
}

/** @internal Builds the elongated asymmetric hollow stalker. */
function buildStalker(options: CreatureBuildOptions): BuiltCharacterModel {
  const draft = createRigDraft();
  const jitter = (Math.abs(options.seed) % 5) * 0.004;
  const hips = new Vector3(0, 1.12, 0);
  const spine = new Vector3(0, 1.34, -0.01);
  const chest = new Vector3(0, 1.59, 0.03);
  const neck1 = new Vector3(0, 1.79, 0.085);
  const neck2 = new Vector3(0, 2.01, 0.115);
  const head = new Vector3(0, 2.17, 0.17);
  const jaw = new Vector3(0, 2.135, 0.225);
  draft.add('hips', 'root', hips);
  draft.add('spine', 'hips', spine);
  draft.add('chest', 'spine', chest);
  draft.add('neck1', 'chest', neck1);
  draft.add('neck2', 'neck1', neck2);
  draft.add('head', 'neck2', head);
  draft.add('jaw', 'head', jaw);

  const sideNames = [
    { suffix: 'L', side: 1 },
    { suffix: 'R', side: -1 },
  ] as const;

  const armJoints: Record<string, { readonly fore: Vector3; readonly hand: Vector3 }> = {};
  const leftShoulder = new Vector3(0.245, 1.61, 0.035);
  const leftForearm = leftShoulder.clone().add(new Vector3(jitter, -0.46, 0.06));
  const leftHand = leftForearm.clone().add(new Vector3(0, -0.4, 0.12));
  draft.add('forelimb.L', 'chest', leftShoulder);
  draft.add('forearm.L', 'forelimb.L', leftForearm);
  draft.add('hand.L', 'forearm.L', leftHand);
  armJoints.L = { fore: leftForearm, hand: leftHand };

  const rightShoulder = new Vector3(-0.185, 1.59, 0.025);
  const rightForearm = rightShoulder.clone().add(new Vector3(0, -0.24, 0.05));
  const rightHand = rightForearm.clone().add(new Vector3(0, -0.19, 0.07));
  draft.add('forelimb.R', 'chest', rightShoulder);
  draft.add('forearm.R', 'forelimb.R', rightForearm);
  draft.add('hand.R', 'forearm.R', rightHand);
  armJoints.R = { fore: rightForearm, hand: rightHand };

  const legJoints: Record<string, { readonly shin: Vector3; readonly foot: Vector3; readonly toe: Vector3 }> = {};
  for (const { suffix, side } of sideNames) {
    const thigh = new Vector3(side * 0.145, 1.1, 0);
    const shin = thigh.clone().add(new Vector3(side * jitter, -0.43, 0.11));
    const foot = shin.clone().add(new Vector3(0, -0.46, -0.14));
    const toe = foot.clone().add(new Vector3(0, -0.15, 0.2));
    draft.add(`thigh.${suffix}`, 'hips', thigh);
    draft.add(`shin.${suffix}`, `thigh.${suffix}`, shin);
    draft.add(`foot.${suffix}`, `shin.${suffix}`, foot);
    draft.add(`toe.${suffix}`, `foot.${suffix}`, toe);
    legJoints[suffix] = { shin, foot, toe };
  }

  const tailPositions: Vector3[] = [];
  let tailCursor = new Vector3(0, 1.1, -0.1);
  tailPositions.push(tailCursor.clone());
  draft.add('tail1', 'hips', tailCursor);
  const tailOffsets: readonly Vector3[] = [
    new Vector3(0, -0.08, -0.22),
    new Vector3(0, -0.08, -0.24),
    new Vector3(0, -0.02, -0.24),
    new Vector3(0, 0.06, -0.22),
    new Vector3(0, 0.12, -0.18),
  ];
  for (let index = 0; index < tailOffsets.length; index += 1) {
    const delta = tailOffsets[index];
    if (delta === undefined) continue;
    const mother = `tail${index + 1}`;
    tailCursor = tailCursor.clone().add(delta);
    tailPositions.push(tailCursor.clone());
    draft.add(`tail${index + 2}`, mother, tailCursor);
  }
  const tailEnd = tailCursor.clone().add(new Vector3(0, 0.12, -0.16));

  const object = new Group();
  object.name = options.prefix;
  const rig = createBoneRig(object, draft.definitions);
  const index = (name: string): number => {
    const value = rig.boneIndex.get(name);
    if (value === undefined) throw new Error(`Unknown stalker bone ${name}.`);
    return value;
  };
  const single = (name: string): SkinWeight[] => [{ bone: index(name), weight: 1 }];
  const blend = (first: string, firstWeight: number, second: string): SkinWeight[] => [
    { bone: index(first), weight: firstWeight },
    { bone: index(second), weight: 1 - firstWeight },
  ];
  const geometries = new SkinnedGeometryBuilder(rig);

  // Ribcage torso and long neck.
  geometries.addChainLoft({
    material: 'body',
    joints: [
      hips.clone().add(new Vector3(0, -0.06, -0.01)),
      spine,
      chest,
      neck1,
      neck2,
      head.clone().add(new Vector3(0, 0.03, 0.02)),
    ],
    bones: ['hips', 'spine', 'chest', 'neck1', 'neck2'],
    ringsPerSegment: [3, 3, 3, 3, 2],
    radialSegments: 16,
    uTiles: 3,
    radius: (u) =>
      sampleProfile(
        [
          [0, 0.155, 0.105],
          [0.16, 0.13, 0.09],
          [0.32, 0.148, 0.115],
          [0.48, 0.2, 0.155],
          [0.62, 0.165, 0.132],
          [0.78, 0.09, 0.08],
          [0.9, 0.07, 0.066],
          [1, 0.09, 0.078],
        ],
        u,
      ),
  });
  for (let rib = 0; rib < 4; rib += 1) {
    const y = 1.43 + rib * 0.055;
    const width = 0.148 - rib * 0.008;
    for (const { side } of sideNames) {
      geometries.addEllipsoid({
        material: 'bone',
        center: new Vector3(side * width, y, 0.095),
        radii: new Vector3(0.072 - rib * 0.005, 0.016, 0.028),
        rotation: new Vector3(0, side * 20, side * -12),
        weights: blend('spine', 0.25, 'chest'),
        widthSegments: 10,
        heightSegments: 6,
      });
    }
  }

  // Dorsal spines and sensory pores.
  const spineSpots: readonly { bone: string; x: number; y: number; z: number; length: number }[] = [
    { bone: 'hips', x: 0, y: 1.26, z: -0.09, length: 0.15 },
    { bone: 'spine', x: 0.025, y: 1.37, z: -0.105, length: 0.19 },
    { bone: 'chest', x: -0.02, y: 1.53, z: -0.125, length: 0.24 },
    { bone: 'chest', x: 0.015, y: 1.69, z: -0.14, length: 0.21 },
    { bone: 'neck1', x: 0, y: 1.84, z: -0.03, length: 0.16 },
    { bone: 'neck2', x: 0, y: 2.03, z: 0, length: 0.12 },
  ];
  for (const spot of spineSpots) {
    geometries.addCone({
      material: 'bone',
      base: new Vector3(spot.x, spot.y, spot.z),
      tip: new Vector3(spot.x + spot.x * 2, spot.y + spot.length, spot.z - spot.length * 0.7),
      radius: 0.027 + spot.length * 0.06,
      radialSegments: 6,
      weights: single(spot.bone),
    });
  }
  for (let pore = 0; pore < 3; pore += 1) {
    for (const { side } of sideNames) {
      geometries.addEllipsoid({
        material: 'eye',
        center: new Vector3(side * 0.082, 1.86 + pore * 0.065, 0.07 - pore * 0.01),
        radii: new Vector3(0.013, 0.018, 0.022),
        weights: blend('neck1', 0.35, 'neck2'),
        widthSegments: 8,
        heightSegments: 6,
      });
    }
  }

  // Tattered neck and back membranes.
  geometries.addEllipsoid({
    material: 'membrane',
    center: new Vector3(0, 1.95, -0.14),
    radii: new Vector3(0.016, 0.25, 0.21),
    rotation: new Vector3(-22, 0, 0),
    weights: blend('chest', 0.45, 'neck2'),
    widthSegments: 12,
    heightSegments: 10,
  });
  geometries.addEllipsoid({
    material: 'membrane',
    center: new Vector3(0, 1.55, -0.19),
    radii: new Vector3(0.014, 0.2, 0.17),
    rotation: new Vector3(-36, 0, 0),
    weights: single('chest'),
    widthSegments: 12,
    heightSegments: 8,
  });

  // Head, split jaw, crest, fangs, and teeth.
  geometries.addEllipsoid({
    material: 'body',
    center: head.clone().add(new Vector3(0, 0.028, 0.055)),
    radii: new Vector3(0.092, 0.105, 0.17),
    weights: single('head'),
    widthSegments: 18,
    heightSegments: 14,
    deform: (x, y, z) => [
      x * (1 - 0.25 * Math.max(0, z) * Math.max(0, z)),
      y * (1 - 0.2 * Math.max(0, z)) - 0.05 * Math.max(0, z),
      z,
    ],
  });
  geometries.addEllipsoid({
    material: 'body',
    center: head.clone().add(new Vector3(0, -0.01, 0.165)),
    radii: new Vector3(0.063, 0.04, 0.102),
    weights: single('head'),
    widthSegments: 14,
    heightSegments: 10,
    deform: (x, y, z) => [x * (1 - 0.2 * Math.max(0, z)), y, z],
  });
  geometries.addEllipsoid({
    material: 'hide',
    center: jaw.clone().add(new Vector3(0, -0.018, 0.06)),
    radii: new Vector3(0.06, 0.032, 0.148),
    weights: single('jaw'),
    widthSegments: 16,
    heightSegments: 10,
    deform: (x, y, z) => [x * (1 - 0.22 * Math.max(0, z)), y, z],
  });
  for (const { side } of sideNames) {
    geometries.addEllipsoid({
      material: 'hide',
      center: jaw.clone().add(new Vector3(side * 0.064, -0.022, 0.035)),
      radii: new Vector3(0.024, 0.027, 0.12),
      rotation: new Vector3(0, side * -9, side * 4),
      weights: single('jaw'),
      widthSegments: 10,
      heightSegments: 8,
    });
  }
  // Crest spikes behind the skull.
  const crestSpecs: readonly (readonly [number, number, number, number, number])[] = [
    [0, 0.105, 0.01, 0.27, -0.16],
    [-0.055, 0.09, 0.02, 0.19, -0.11],
    [0.055, 0.09, 0.02, 0.2, -0.12],
    [-0.085, 0.055, 0.04, 0.12, -0.07],
    [0.085, 0.055, 0.04, 0.125, -0.075],
  ];
  for (const [x, y, z, rise, back] of crestSpecs) {
    geometries.addCone({
      material: 'bone',
      base: head.clone().add(new Vector3(x, y, z)),
      tip: head.clone().add(new Vector3(x * 1.15, y + rise, z + back)),
      radius: 0.024 + rise * 0.05,
      radialSegments: 6,
      weights: single('head'),
    });
  }
  geometries.addEllipsoid({
    material: 'membrane',
    center: head.clone().add(new Vector3(0, 0.16, -0.075)),
    radii: new Vector3(0.012, 0.155, 0.145),
    rotation: new Vector3(-30, 0, 0),
    weights: single('head'),
    widthSegments: 10,
    heightSegments: 8,
  });
  // Sensory slits and upper teeth.
  for (const { side } of sideNames) {
    geometries.addEllipsoid({
      material: 'eye',
      center: head.clone().add(new Vector3(side * 0.077, 0.036, 0.052)),
      radii: new Vector3(0.014, 0.01, 0.026),
      rotation: new Vector3(0, side * 18, 0),
      weights: single('head'),
      widthSegments: 8,
      heightSegments: 6,
    });
    geometries.addCone({
      material: 'teeth',
      base: head.clone().add(new Vector3(side * 0.048, -0.028, 0.19)),
      tip: head.clone().add(new Vector3(side * 0.052, -0.115, 0.2)),
      radius: 0.011,
      radialSegments: 6,
      weights: single('head'),
    });
    for (let tooth = 0; tooth < 4; tooth += 1) {
      const base = head.clone().add(
        new Vector3(side * (0.044 - tooth * 0.002), -0.025, 0.1 + tooth * 0.028),
      );
      geometries.addCone({
        material: 'teeth',
        base,
        tip: base.clone().add(new Vector3(side * 0.003, -0.042 - tooth * 0.002, 0.008)),
        radius: 0.0075,
        radialSegments: 5,
        weights: single('head'),
      });
    }
    for (let tooth = 0; tooth < 3; tooth += 1) {
      const base = jaw.clone().add(
        new Vector3(side * (0.043 - tooth * 0.002), -0.005, 0.105 + tooth * 0.032),
      );
      geometries.addCone({
        material: 'teeth',
        base,
        tip: base.clone().add(new Vector3(side * 0.004, 0.04, 0.005)),
        radius: 0.007,
        radialSegments: 5,
        weights: single('jaw'),
      });
    }
  }

  // Asymmetric forelimbs.
  for (const { suffix, side } of sideNames) {
    const shoulder = armJoints[suffix];
    if (shoulder === undefined) continue;
    const upper = absBone(draft, `forelimb.${suffix}`);
    const large = side === 1;
    const limbScale = large ? 1 : 0.66;
    const chainEnd = shoulder.hand.clone().add(new Vector3(0, -0.1, 0.04));
    geometries.addChainLoft({
      material: 'body',
      joints: [upper, shoulder.fore, shoulder.hand, chainEnd],
      bones: [`forelimb.${suffix}`, `forearm.${suffix}`, `hand.${suffix}`],
      ringsPerSegment: [4, 4, 2],
      radialSegments: 14,
      radius: (u) =>
        scalePair(
          sampleProfile(
            [
              [0, 0.108, 0.1],
              [0.24, 0.1, 0.088],
              [0.46, 0.074, 0.068],
              [0.68, 0.086, 0.076],
              [0.9, 0.062, 0.052],
              [1, 0.07, 0.05],
            ],
            u,
          ),
          limbScale,
        ),
    });
    geometries.addEllipsoid({
      material: 'body',
      center: upper.clone().add(new Vector3(side * 0.025, 0.02, -0.01)),
      radii: new Vector3(0.14 * limbScale, 0.12 * limbScale, 0.13 * limbScale),
      weights: single(`forelimb.${suffix}`),
      widthSegments: 16,
      heightSegments: 10,
    });
    geometries.addEllipsoid({
      material: 'membrane',
      center: upper.clone().add(new Vector3(side * 0.06, -0.25, -0.13)),
      radii: new Vector3(0.015, 0.25, 0.14 * limbScale),
      rotation: new Vector3(-12, side * 14, side * -8),
      weights: blend(`forelimb.${suffix}`, 0.55, `forearm.${suffix}`),
      widthSegments: 12,
      heightSegments: 8,
    });
    // Oversized three-clawed hand plus a thumb claw.
    const clawLength = large ? 0.24 : 0.13;
    for (let claw = -1; claw <= 1; claw += 1) {
      const base = shoulder.hand.clone().add(
        new Vector3(claw * 0.052 * limbScale, -0.07, 0.045),
      );
      geometries.addCone({
        material: 'claw',
        base,
        tip: base.clone().add(
          new Vector3(claw * (large ? 0.075 : 0.035), -clawLength, large ? 0.17 : 0.1),
        ),
        radius: 0.026 * limbScale,
        radialSegments: 7,
        weights: single(`hand.${suffix}`),
      });
    }
    const thumbBase = shoulder.hand.clone().add(
      new Vector3(side * 0.062 * limbScale, -0.015, 0.02),
    );
    geometries.addCone({
      material: 'claw',
      base: thumbBase,
      tip: thumbBase.clone().add(
        new Vector3(side * 0.075 * limbScale, -clawLength * 0.52, 0.105 * limbScale),
      ),
      radius: 0.021 * limbScale,
      radialSegments: 6,
      weights: single(`hand.${suffix}`),
    });
    if (large) {
      geometries.addEllipsoid({
        material: 'hide',
        center: shoulder.hand.clone().add(new Vector3(0, 0.01, 0.008)),
        radii: new Vector3(0.11, 0.065, 0.095),
        weights: single('hand.L'),
        widthSegments: 12,
        heightSegments: 8,
      });
    }
  }

  // Digitigrade hind legs and foot claws.
  for (const { suffix } of sideNames) {
    const joints = legJoints[suffix];
    if (joints === undefined) continue;
    const thigh = absBone(draft, `thigh.${suffix}`);
    const toeEnd = joints.toe.clone().add(new Vector3(0, -0.035, 0.13));
    geometries.addChainLoft({
      material: 'body',
      joints: [thigh, joints.shin, joints.foot, joints.toe, toeEnd],
      bones: [`thigh.${suffix}`, `shin.${suffix}`, `foot.${suffix}`, `toe.${suffix}`],
      ringsPerSegment: [3, 3, 3, 2],
      radialSegments: 13,
      radius: (u) =>
        sampleProfile(
          [
            [0, 0.112, 0.105],
            [0.14, 0.1, 0.095],
            [0.3, 0.068, 0.066],
            [0.48, 0.06, 0.062],
            [0.62, 0.046, 0.05],
            [0.76, 0.048, 0.055],
            [0.9, 0.062, 0.058],
            [1, 0.032, 0.028],
          ],
          u,
        ),
    });
    geometries.addEllipsoid({
      material: 'hide',
      center: joints.shin.clone().add(new Vector3(0, 0.015, 0.04)),
      radii: new Vector3(0.076, 0.095, 0.07),
      weights: blend(`thigh.${suffix}`, 0.35, `shin.${suffix}`),
      widthSegments: 12,
      heightSegments: 8,
    });
    geometries.addCone({
      material: 'bone',
      base: joints.shin.clone().add(new Vector3(0, 0.04, 0.075)),
      tip: joints.shin.clone().add(new Vector3(0, 0.12, 0.19)),
      radius: 0.026,
      radialSegments: 6,
      weights: single(`shin.${suffix}`),
    });
    for (let claw = -1; claw <= 1; claw += 1) {
      const base = joints.toe.clone().add(new Vector3(claw * 0.036, -0.012, 0.045));
      geometries.addCone({
        material: 'claw',
        base,
        tip: base.clone().add(new Vector3(claw * 0.03, -0.02, 0.18 + Math.abs(claw) * 0.02)),
        radius: 0.021,
        radialSegments: 6,
        weights: single(`toe.${suffix}`),
      });
    }
  }

  // Long tail, dorsal spikes, and membrane fin.
  const tailJoints = [...tailPositions, tailEnd];
  geometries.addChainLoft({
    material: 'hide',
    joints: tailJoints,
    bones: ['tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'tail6'],
    ringsPerSegment: [3, 3, 3, 3, 3, 3],
    radialSegments: 11,
    radius: (u) =>
      sampleProfile(
        [
          [0, 0.105, 0.1],
          [0.2, 0.088, 0.084],
          [0.42, 0.07, 0.068],
          [0.62, 0.052, 0.05],
          [0.8, 0.034, 0.032],
          [1, 0.008, 0.008],
        ],
        u,
      ),
  });
  for (let tailIndex = 1; tailIndex <= 5; tailIndex += 1) {
    const position = tailPositions[tailIndex];
    if (position === undefined) continue;
    geometries.addCone({
      material: 'bone',
      base: position.clone().add(new Vector3(0, 0.045, 0)),
      tip: position.clone().add(new Vector3(0.018, 0.15 - tailIndex * 0.015, -0.08)),
      radius: 0.024,
      radialSegments: 6,
      weights: single(`tail${tailIndex}`),
    });
  }
  geometries.addEllipsoid({
    material: 'membrane',
    center: new Vector3(0, 1.07, -0.97),
    radii: new Vector3(0.013, 0.14, 0.3),
    rotation: new Vector3(-12, 0, 0),
    weights: blend('tail4', 0.55, 'tail5'),
    widthSegments: 12,
    heightSegments: 8,
  });

  const meshMaterials: Record<string, Palette[keyof Palette]> = {
    body: options.palette.body,
    hide: options.palette.hide,
    shell: options.palette.shell,
    membrane: options.palette.membrane,
    bone: options.palette.bone,
    teeth: options.palette.teeth,
    claw: options.palette.claw,
    eye: options.palette.eye,
  };
  const built = finalizeSkinnedModel(
    object,
    rig,
    geometries,
    meshMaterials,
    options.prefix,
  );
  const footTargets: FootTarget[] = [
    { joint: 'toe.L', restOffset: 0.05 },
    { joint: 'toe.R', restOffset: 0.05 },
  ];
  const secondaryChains: SecondaryChain[] = [
    { joints: ['tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'tail6'], amplitudeDeg: 8.5, speed: 2.3, phase: 0.2, axis: 'y' },
    { joints: ['tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'tail6'], amplitudeDeg: 4.2, speed: 1.7, phase: 1.4, axis: 'x' },
  ];
  return {
    ...built,
    footTargets,
    secondaryChains,
    height: 2.25,
  };
}

/** @internal Builds the low, multi-legged mire crawler. */
function buildCrawler(options: CreatureBuildOptions): BuiltCharacterModel {
  const draft = createRigDraft();
  const body = new Vector3(0, 0.58, 0);
  const thorax = new Vector3(0, 0.62, 0.3);
  const abdomen = new Vector3(0, 0.56, -0.42);
  const head = new Vector3(0, 0.63, 0.56);
  draft.add('body', 'root', body);
  draft.add('thorax', 'body', thorax);
  draft.add('abdomen', 'body', abdomen);
  draft.add('head', 'thorax', head);
  draft.add('mandible.L', 'head', head.clone().add(new Vector3(0.12, -0.055, 0.1)));
  draft.add('mandible.R', 'head', head.clone().add(new Vector3(-0.12, -0.055, 0.1)));

  const sideNames = [
    { suffix: 'L', side: 1 },
    { suffix: 'R', side: -1 },
  ] as const;

  const feelerPositions: Record<string, Vector3[]> = {};
  for (const { suffix, side } of sideNames) {
    const first = head.clone().add(new Vector3(side * 0.09, 0.07, 0.13));
    const second = first.clone().add(new Vector3(side * 0.06, 0.12, 0.23));
    const third = second.clone().add(new Vector3(side * 0.04, 0.1, 0.23));
    draft.add(`feeler1.${suffix}`, 'head', first);
    draft.add(`feeler2.${suffix}`, `feeler1.${suffix}`, second);
    draft.add(`feeler3.${suffix}`, `feeler2.${suffix}`, third);
    feelerPositions[suffix] = [first, second, third, third.clone().add(new Vector3(side * 0.02, 0.08, 0.21))];
  }

  const tailPositions: Vector3[] = [];
  let tailCursor = new Vector3(0, 0.53, -0.66);
  tailPositions.push(tailCursor.clone());
  draft.add('tail1', 'abdomen', tailCursor);
  const tailDeltas: readonly Vector3[] = [
    new Vector3(0, 0.03, -0.26),
    new Vector3(0, 0.08, -0.22),
  ];
  for (let index = 0; index < tailDeltas.length; index += 1) {
    const delta = tailDeltas[index];
    if (delta === undefined) continue;
    const mother = `tail${index + 1}`;
    tailCursor = tailCursor.clone().add(delta);
    tailPositions.push(tailCursor.clone());
    draft.add(`tail${index + 2}`, mother, tailCursor);
  }
  const tailEnd = tailCursor.clone().add(new Vector3(0, 0.08, -0.15));

  interface LegPlacement {
    readonly suffix: 'L' | 'R';
    readonly label: 'legFront' | 'legMid' | 'legRear';
    readonly parent: 'thorax' | 'body' | 'abdomen';
    readonly attach: Vector3;
    readonly kneeDelta: Vector3;
    readonly footDelta: Vector3;
    readonly toeDelta: Vector3;
  }
  const legPlacements: LegPlacement[] = [];
  for (const { suffix, side } of sideNames) {
    const frontAsym = suffix === 'R' ? 0.94 : 1;
    const midAsym = suffix === 'R' ? 0.84 : 1;
    legPlacements.push({
      suffix,
      label: 'legFront',
      parent: 'thorax',
      attach: thorax.clone().add(new Vector3(side * 0.22, -0.02, 0.08)),
      kneeDelta: new Vector3(side * 0.22 * frontAsym, 0.06, 0.03),
      footDelta: new Vector3(side * 0.24 * frontAsym, -0.62, 0.03),
      toeDelta: new Vector3(side * 0.1, 0, 0.08),
    });
    legPlacements.push({
      suffix,
      label: 'legMid',
      parent: 'body',
      attach: body.clone().add(new Vector3(side * 0.27, 0, 0.04)),
      kneeDelta: new Vector3(side * 0.24 * midAsym, 0.1, -0.02),
      footDelta: new Vector3(side * 0.25 * midAsym, -0.64, 0),
      toeDelta: new Vector3(side * 0.1, 0.01, 0.06),
    });
    legPlacements.push({
      suffix,
      label: 'legRear',
      parent: 'abdomen',
      attach: abdomen.clone().add(new Vector3(side * 0.22, -0.03, 0.06)),
      kneeDelta: new Vector3(side * 0.22, 0.07, -0.08),
      footDelta: new Vector3(side * 0.22, -0.56, -0.04),
      toeDelta: new Vector3(side * 0.08, 0, -0.1),
    });
  }
  const legData = new Map<
    string,
    {
      readonly upper: Vector3;
      readonly knee: Vector3;
      readonly foot: Vector3;
      readonly toeEnd: Vector3;
      readonly nameUpper: string;
      readonly nameLower: string;
      readonly nameFoot: string;
    }
  >();
  for (const placement of legPlacements) {
    const upper = placement.attach.clone().add(new Vector3(0, 0.01, 0));
    const knee = upper.clone().add(placement.kneeDelta);
    const foot = knee.clone().add(placement.footDelta);
    // Keep every foot at the same ground level while retaining asymmetric reach.
    foot.y = 0.04;
    const toeEnd = foot.clone().add(placement.toeDelta);
    toeEnd.y = 0.035;
    const nameUpper = `${placement.label}Upper.${placement.suffix}`;
    const nameLower = `${placement.label}Lower.${placement.suffix}`;
    const nameFoot = `${placement.label}.${placement.suffix}`;
    draft.add(nameUpper, placement.parent, upper);
    draft.add(nameLower, nameUpper, knee);
    draft.add(nameFoot, nameLower, foot);
    legData.set(`${placement.label}.${placement.suffix}`, {
      upper,
      knee,
      foot,
      toeEnd,
      nameUpper,
      nameLower,
      nameFoot,
    });
  }

  const object = new Group();
  object.name = options.prefix;
  const rig = createBoneRig(object, draft.definitions);
  const index = (name: string): number => {
    const value = rig.boneIndex.get(name);
    if (value === undefined) throw new Error(`Unknown crawler bone ${name}.`);
    return value;
  };
  const single = (name: string): SkinWeight[] => [{ bone: index(name), weight: 1 }];
  const blend = (first: string, firstWeight: number, second: string): SkinWeight[] => [
    { bone: index(first), weight: firstWeight },
    { bone: index(second), weight: 1 - firstWeight },
  ];
  const geometries = new SkinnedGeometryBuilder(rig);

  // Segmented underbody.
  geometries.addChainLoft({
    material: 'hide',
    joints: [
      abdomen.clone().add(new Vector3(0, -0.005, -0.34)),
      abdomen,
      body,
      thorax,
    ],
    bones: ['abdomen', 'body', 'thorax'],
    ringsPerSegment: [3, 3, 3],
    radialSegments: 16,
    uTiles: 3,
    radius: (u) =>
      sampleProfile(
        [
          [0, 0.19, 0.13],
          [0.18, 0.31, 0.185],
          [0.42, 0.3, 0.18],
          [0.7, 0.34, 0.2],
          [1, 0.23, 0.145],
        ],
        u,
      ),
  });
  geometries.addEllipsoid({
    material: 'body',
    center: new Vector3(0, 0.56, -0.46),
    radii: new Vector3(0.34, 0.215, 0.4),
    weights: single('abdomen'),
    widthSegments: 18,
    heightSegments: 12,
  });
  geometries.addEllipsoid({
    material: 'hide',
    center: new Vector3(0, 0.63, 0.25),
    radii: new Vector3(0.36, 0.21, 0.43),
    weights: single('thorax'),
    widthSegments: 18,
    heightSegments: 12,
  });
  geometries.addEllipsoid({
    material: 'membrane',
    center: new Vector3(0, 0.47, 0.02),
    radii: new Vector3(0.25, 0.055, 0.25),
    weights: single('body'),
    widthSegments: 14,
    heightSegments: 8,
  });

  // Domed, layered carapace plates.
  geometries.addEllipsoid({
    material: 'shell',
    center: new Vector3(0, 0.72, 0.24),
    radii: new Vector3(0.44, 0.24, 0.5),
    weights: single('thorax'),
    widthSegments: 20,
    heightSegments: 12,
    deform: (x, y, z) => [x, y < 0 ? y * 0.42 : y, z],
  });
  geometries.addEllipsoid({
    material: 'shell',
    center: new Vector3(0, 0.68, -0.48),
    radii: new Vector3(0.375, 0.2, 0.42),
    weights: single('abdomen'),
    widthSegments: 18,
    heightSegments: 10,
    deform: (x, y, z) => [x, y < 0 ? y * 0.42 : y, z],
  });
  const plateSpecs: readonly {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly rx: number;
    readonly ry: number;
    readonly rz: number;
    readonly boneName: string;
  }[] = [
    { x: 0, y: 0.805, z: 0.3, rx: 0.35, ry: 0.075, rz: 0.19, boneName: 'thorax' },
    { x: 0, y: 0.82, z: 0.03, rx: 0.36, ry: 0.09, rz: 0.22, boneName: 'thorax' },
    { x: 0, y: 0.78, z: -0.28, rx: 0.35, ry: 0.085, rz: 0.2, boneName: 'abdomen' },
    { x: 0, y: 0.74, z: -0.58, rx: 0.31, ry: 0.072, rz: 0.18, boneName: 'abdomen' },
  ];
  for (const plate of plateSpecs) {
    geometries.addEllipsoid({
      material: 'shell',
      center: new Vector3(plate.x, plate.y, plate.z),
      radii: new Vector3(plate.rx, plate.ry, plate.rz),
      rotation: new Vector3(-6, 0, 0),
      weights: single(plate.boneName),
      widthSegments: 16,
      heightSegments: 8,
    });
  }
  // Central keel and edge spines.
  for (let spine = 0; spine < 5; spine += 1) {
    const z = 0.38 - spine * 0.23;
    const y = 0.89 - Math.abs(spine - 1.5) * 0.025;
    geometries.addCone({
      material: 'bone',
      base: new Vector3(0, y, z),
      tip: new Vector3(spine % 2 === 0 ? 0.018 : -0.018, y + 0.13, z - 0.09),
      radius: 0.036,
      radialSegments: 6,
      weights: single(spine < 2 ? 'thorax' : 'abdomen'),
    });
  }
  for (const { side } of sideNames) {
    for (const z of [-0.26, -0.52]) {
      geometries.addCone({
        material: 'bone',
        base: new Vector3(side * 0.32, 0.7, z),
        tip: new Vector3(side * 0.45, 0.83, z - 0.06),
        radius: 0.03,
        radialSegments: 6,
        weights: single('abdomen'),
      });
    }
  }

  // Head, six eyes, mouth plates, pincers, and teeth.
  geometries.addEllipsoid({
    material: 'body',
    center: head.clone().add(new Vector3(0, -0.01, 0.08)),
    radii: new Vector3(0.205, 0.125, 0.2),
    weights: single('head'),
    widthSegments: 18,
    heightSegments: 12,
    deform: (x, y, z) => [x * (1 - 0.16 * Math.max(0, z)), y, z],
  });
  geometries.addEllipsoid({
    material: 'shell',
    center: head.clone().add(new Vector3(0, 0.055, 0.035)),
    radii: new Vector3(0.212, 0.095, 0.165),
    weights: single('head'),
    widthSegments: 18,
    heightSegments: 10,
    deform: (x, y, z) => [x, y < 0 ? y * 0.4 : y, z],
  });
  for (const { suffix, side } of sideNames) {
    for (let eye = 0; eye < 3; eye += 1) {
      const radius = 0.023 - eye * 0.004;
      geometries.addEllipsoid({
        material: 'eye',
        center: head.clone().add(
          new Vector3(side * (0.125 + eye * 0.023), 0.045 + eye * 0.016, 0.17 - eye * 0.045),
        ),
        radii: new Vector3(radius, radius * 0.85, radius * 0.8),
        weights: single('head'),
        widthSegments: 10,
        heightSegments: 7,
      });
    }
    const mandible = head.clone().add(new Vector3(side * 0.12, -0.055, 0.1));
    geometries.addEllipsoid({
      material: 'shell',
      center: mandible.clone().add(new Vector3(side * 0.025, -0.002, 0.07)),
      radii: new Vector3(0.05, 0.045, 0.16),
      rotation: new Vector3(0, side * -15, 0),
      weights: single(`mandible.${suffix}`),
      widthSegments: 12,
      heightSegments: 8,
    });
    geometries.addCone({
      material: 'claw',
      base: mandible.clone().add(new Vector3(side * 0.04, -0.01, 0.16)),
      tip: mandible.clone().add(new Vector3(side * -0.02, -0.035, 0.34)),
      radius: 0.036,
      radialSegments: 8,
      weights: single(`mandible.${suffix}`),
    });
    geometries.addCone({
      material: 'claw',
      base: mandible.clone().add(new Vector3(side * 0.08, -0.015, 0.08)),
      tip: mandible.clone().add(new Vector3(side * 0.12, -0.055, 0.24)),
      radius: 0.025,
      radialSegments: 6,
      weights: single(`mandible.${suffix}`),
    });
    geometries.addCone({
      material: 'teeth',
      base: mandible.clone().add(new Vector3(side * 0.005, -0.005, 0.12)),
      tip: mandible.clone().add(new Vector3(side * -0.035, 0.01, 0.2)),
      radius: 0.012,
      radialSegments: 5,
      weights: single(`mandible.${suffix}`),
    });
  }
  for (let tooth = 0; tooth < 4; tooth += 1) {
    const side = tooth % 2 === 0 ? 1 : -1;
    const base = head.clone().add(new Vector3(side * (0.055 + Math.floor(tooth / 2) * 0.04), -0.095, 0.19));
    geometries.addCone({
      material: 'teeth',
      base,
      tip: base.clone().add(new Vector3(0, -0.055, 0.035)),
      radius: 0.012,
      radialSegments: 5,
      weights: single('head'),
    });
  }
  geometries.addEllipsoid({
    material: 'claw',
    center: head.clone().add(new Vector3(0, -0.085, 0.13)),
    radii: new Vector3(0.105, 0.035, 0.105),
    weights: single('head'),
    widthSegments: 12,
    heightSegments: 8,
  });

  // Feeler tentacles, barbs, and antenna base.
  for (const { suffix } of sideNames) {
    const points = feelerPositions[suffix];
    if (points === undefined) continue;
    geometries.addChainLoft({
      material: 'hide',
      joints: points,
      bones: [`feeler1.${suffix}`, `feeler2.${suffix}`, `feeler3.${suffix}`],
      ringsPerSegment: [3, 3, 3],
      radialSegments: 8,
      radius: (u) =>
        sampleProfile(
          [
            [0, 0.022, 0.022],
            [0.3, 0.024, 0.024],
            [0.6, 0.018, 0.018],
            [1, 0.004, 0.004],
          ],
          u,
        ),
    });
    for (let barb = 1; barb < points.length - 1; barb += 1) {
      const point = points[barb];
      if (point === undefined) continue;
      geometries.addCone({
        material: 'bone',
        base: point.clone(),
        tip: point.clone().add(new Vector3(0, 0.055, -0.045)),
        radius: 0.012,
        radialSegments: 5,
        weights: single(`feeler${barb + 1}.${suffix}`),
      });
    }
  }

  // Six articulated legs with shell knee guards and paired claws.
  for (const placement of legPlacements) {
    const data = legData.get(`${placement.label}.${placement.suffix}`);
    if (data === undefined) continue;
    const { nameUpper, nameLower, nameFoot } = data;
    geometries.addChainLoft({
      material: 'body',
      joints: [data.upper, data.knee, data.foot, data.toeEnd],
      bones: [nameUpper, nameLower, nameFoot],
      ringsPerSegment: [2, 4, 2],
      radialSegments: 10,
      radius: (u) =>
        sampleProfile(
          [
            [0, 0.066, 0.062],
            [0.16, 0.06, 0.058],
            [0.34, 0.072, 0.068],
            [0.55, 0.045, 0.044],
            [0.82, 0.038, 0.038],
            [1, 0.016, 0.015],
          ],
          u,
        ),
    });
    geometries.addEllipsoid({
      material: 'shell',
      center: data.knee.clone().add(new Vector3(0, 0.012, 0)),
      radii: new Vector3(0.09, 0.062, 0.086),
      weights: blend(nameUpper, 0.35, nameLower),
      widthSegments: 12,
      heightSegments: 8,
    });
    const clawDir = data.toeEnd.clone().sub(data.foot).normalize();
    for (const clawSide of [-1, 1]) {
      const base = data.foot.clone().add(new Vector3(0, 0.008, 0));
      const sideVec = new Vector3(-clawDir.z, 0, clawDir.x).multiplyScalar(clawSide * 0.04);
      const tip = data.toeEnd.clone().add(sideVec).add(clawDir.clone().multiplyScalar(0.06));
      tip.y = Math.max(0.012, tip.y - 0.012);
      geometries.addCone({
        material: 'claw',
        base,
        tip,
        radius: 0.019,
        radialSegments: 6,
        weights: single(nameFoot),
      });
    }
  }

  // Segmented tail and stinger.
  const tailJoints = [...tailPositions, tailEnd];
  geometries.addChainLoft({
    material: 'hide',
    joints: tailJoints,
    bones: ['tail1', 'tail2', 'tail3'],
    ringsPerSegment: [3, 3, 4],
    radialSegments: 10,
    radius: (u) =>
      sampleProfile(
        [
          [0, 0.145, 0.13],
          [0.24, 0.125, 0.115],
          [0.5, 0.098, 0.09],
          [0.76, 0.064, 0.06],
          [1, 0.014, 0.014],
        ],
        u,
      ),
  });
  for (let index = 0; index < tailPositions.length; index += 1) {
    const position = tailPositions[index];
    if (position === undefined) continue;
    geometries.addCone({
      material: 'bone',
      base: position.clone().add(new Vector3(0, 0.075, 0)),
      tip: position.clone().add(new Vector3(0, 0.16, -0.07)),
      radius: 0.024,
      radialSegments: 6,
      weights: single(`tail${index + 1}`),
    });
  }
  geometries.addCone({
    material: 'claw',
    base: tailEnd.clone(),
    tip: tailEnd.clone().add(new Vector3(0, 0.12, -0.19)),
    radius: 0.042,
    radialSegments: 8,
    weights: single('tail3'),
  });

  const meshMaterials: Record<string, Palette[keyof Palette]> = {
    body: options.palette.body,
    hide: options.palette.hide,
    shell: options.palette.shell,
    membrane: options.palette.membrane,
    bone: options.palette.bone,
    teeth: options.palette.teeth,
    claw: options.palette.claw,
    eye: options.palette.eye,
  };
  const built = finalizeSkinnedModel(
    object,
    rig,
    geometries,
    meshMaterials,
    options.prefix,
  );
  const footJoints: string[] = [];
  for (const suffix of ['L', 'R'] as const) {
    footJoints.push(`legFront.${suffix}`, `legMid.${suffix}`, `legRear.${suffix}`);
  }
  const footTargets: FootTarget[] = footJoints.map((joint) => ({ joint, restOffset: 0.04 }));
  const secondaryChains: SecondaryChain[] = [
    { joints: ['tail1', 'tail2', 'tail3'], amplitudeDeg: 10, speed: 2.1, phase: 0.4, axis: 'y' },
    { joints: ['tail1', 'tail2', 'tail3'], amplitudeDeg: 4.5, speed: 1.6, phase: 1.2, axis: 'x' },
    { joints: ['feeler1.L', 'feeler2.L', 'feeler3.L'], amplitudeDeg: 11, speed: 2.9, phase: 0.3, axis: 'y' },
    { joints: ['feeler1.R', 'feeler2.R', 'feeler3.R'], amplitudeDeg: 11, speed: 2.7, phase: 1.8, axis: 'y' },
    { joints: ['feeler1.L', 'feeler2.L', 'feeler3.L'], amplitudeDeg: 5, speed: 2.2, phase: 2.2, axis: 'x' },
    { joints: ['feeler1.R', 'feeler2.R', 'feeler3.R'], amplitudeDeg: 5, speed: 2.4, phase: 0.9, axis: 'x' },
  ];
  return {
    ...built,
    footTargets,
    secondaryChains,
    height: 1.05,
  };
}

function absBone(draft: RigDraft, name: string): Vector3 {
  const position = draft.abs.get(name);
  if (position === undefined) throw new Error(`Missing rig bone position for ${name}.`);
  return position.clone();
}

function finalizeSkinnedModel(
  object: Group,
  rig: ReturnType<typeof createBoneRig>,
  geometries: SkinnedGeometryBuilder,
  meshMaterials: Record<string, Palette[keyof Palette]>,
  prefix: string,
): Pick<BuiltCharacterModel, 'object' | 'skeleton' | 'meshes' | 'rig' | 'materials' | 'hasTexturedMaterial'> {
  const geometriesByMaterial = geometries.build();
  object.updateMatrixWorld(true);
  const skeleton = new Skeleton([...rig.bones]);
  const meshes: SkinnedMesh[] = [];
  let hasTexturedMaterial = false;
  for (const [key, geometry] of geometriesByMaterial) {
    const handle = meshMaterials[key];
    if (handle === undefined) continue;
    const native = nativeMaterialOf(handle);
    const map = (native as unknown as { map?: unknown }).map;
    if (map !== undefined && map !== null) hasTexturedMaterial = true;
    const mesh = new SkinnedMesh(geometry, native);
    mesh.name = `${prefix}-${key}`;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    object.add(mesh);
    mesh.bind(skeleton);
    meshes.push(mesh);
  }
  object.updateMatrixWorld(true);
  return {
    object,
    skeleton,
    meshes,
    rig,
    materials: Object.keys(meshMaterials),
    hasTexturedMaterial,
  };
}

/**
 * Builds one original creature rig and skinned body. The hollow stalker is a tall, gaunt,
 * asymmetric biped with oversized claws and membranes; the mire crawler is a low six-legged
 * carapaced predator with feelers, clustered eyes, and a stinger tail.
 */
export function buildCreature(options: CreatureBuildOptions): BuiltCharacterModel {
  return options.preset === 'hollow-stalker' ? buildStalker(options) : buildCrawler(options);
}
