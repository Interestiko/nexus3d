import type { Vec3 } from '../core/types.js';
import type {
  FastenerKind,
  ModelMaterialKey,
  ModelPreset,
  ModelPresetInfo,
  NexusModelBuilder,
  QualityProfile,
} from './types.js';

/** Fully resolved options passed to a preset builder. */
export interface PresetBuildOptions {
  width: number;
  height: number;
  depth: number;
  quality: QualityProfile;
  detail: number;
  seed: number;
  variant?: string;
}

/** Builds one preset onto a fresh model builder. */
export type PresetBuilder = (builder: NexusModelBuilder, options: PresetBuildOptions) => void;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function qualityRank(quality: QualityProfile): number {
  switch (quality) {
    case 'standard':
      return 1;
    case 'high':
      return 2;
    case 'ultra':
      return 3;
    case 'cinematic':
      return 4;
  }
}

interface Kit {
  readonly b: NexusModelBuilder;
  readonly q: number;
  readonly detail: number;
  readonly seed: number;
  readonly radial: number;
  readonly seg: number;
}

function kit(builder: NexusModelBuilder, options: PresetBuildOptions): Kit {
  const q = qualityRank(options.quality);
  return {
    b: builder,
    q,
    detail: options.detail,
    seed: options.seed,
    radial: clamp(12 + q * 4, 12, 32),
    seg: clamp(q, 1, 4),
  };
}

function box(
  k: Kit,
  size: Vec3,
  position: Vec3,
  material: ModelMaterialKey,
  radius = 0.008,
  rotation?: Vec3,
  name?: string,
): void {
  const safeRadius = Math.max(0.0004, Math.min(radius, Math.min(size[0], size[1], size[2]) * 0.43));
  k.b.add({
    shape: 'roundedBox',
    width: size[0],
    height: size[1],
    depth: size[2],
    radius: safeRadius,
    segments: k.seg,
    material,
    position,
    ...(rotation !== undefined ? { rotation } : {}),
    ...(name !== undefined ? { name } : {}),
  });
}

function cyl(
  k: Kit,
  radiusTop: number,
  radiusBottom: number,
  height: number,
  position: Vec3,
  material: ModelMaterialKey,
  rotation?: Vec3,
  radialSegments?: number,
  openEnded = false,
): void {
  k.b.add({
    shape: 'cylinder',
    radiusTop,
    radiusBottom,
    height,
    radialSegments: radialSegments ?? k.radial,
    openEnded,
    material,
    position,
    ...(rotation !== undefined ? { rotation } : {}),
  });
}

function torus(
  k: Kit,
  radius: number,
  tube: number,
  position: Vec3,
  material: ModelMaterialKey,
  rotation?: Vec3,
  arc?: number,
): void {
  k.b.add({
    shape: 'torus',
    radius,
    tube,
    radialSegments: Math.max(8, k.radial / 2),
    tubularSegments: Math.max(16, k.radial * 2),
    material,
    position,
    ...(rotation !== undefined ? { rotation } : {}),
    ...(arc !== undefined ? { arc } : {}),
  });
}

function fasteners(
  k: Kit,
  kind: FastenerKind,
  positions: Vec3[],
  normal: Vec3,
  radius = 0.01,
  height = 0.007,
  material: ModelMaterialKey = 'metal',
): void {
  if (positions.length === 0) return;
  k.b.fasteners({ kind, positions, normal, radius, height, material });
}

function cornerBolts(
  k: Kit,
  width: number,
  height: number,
  center: Vec3,
  normal: Vec3,
  material: ModelMaterialKey = 'metal',
): void {
  const margin = Math.min(width, height) * 0.08;
  const dx = width / 2 - margin;
  const dy = height / 2 - margin;
  const points: Vec3[] = [
    [center[0] - dx, center[1] - dy, center[2]],
    [center[0] + dx, center[1] - dy, center[2]],
    [center[0] - dx, center[1] + dy, center[2]],
    [center[0] + dx, center[1] + dy, center[2]],
  ];
  fasteners(k, 'bolt', points, normal, clamp(Math.min(width, height) * 0.02, 0.004, 0.014), 0.007, material);
}

interface LegSpec {
  readonly height: number;
  readonly radius: number;
  readonly material: ModelMaterialKey;
  readonly turned: boolean;
  readonly metalCap: boolean;
}

function leg(k: Kit, x: number, yBottom: number, z: number, spec: LegSpec): void {
  const h = spec.height;
  const r = spec.radius;
  if (spec.turned) {
    const profile: [number, number][] = [
      [r * 1.15, -h / 2],
      [r * 1.24, -h / 2 + h * 0.035],
      [r * 1.05, -h / 2 + h * 0.07],
      [r * 0.8, -h / 2 + h * 0.16],
      [r * 1.18, -h / 2 + h * 0.3],
      [r * 0.82, -h / 2 + h * 0.44],
      [r * 0.95, -h / 2 + h * 0.72],
      [r * 1.12, -h / 2 + h * 0.92],
      [r * 1.05, h / 2],
    ];
    k.b.add({
      shape: 'lathe',
      profile,
      segments: k.radial,
      material: spec.material,
      position: [x, yBottom + h / 2, z],
    });
  } else {
    box(k, [r * 2, h, r * 2], [x, yBottom + h / 2, z], spec.material, r * 0.18);
  }
  if (spec.metalCap) {
    cyl(k, r * 0.95, r * 0.98, 0.022, [x, yBottom + 0.011, z], 'dark');
  }
}

function barHandle(
  k: Kit,
  center: Vec3,
  width: number,
  material: ModelMaterialKey = 'metal',
  facing: 'z' | 'x' = 'z',
): void {
  if (facing === 'z') {
    box(k, [width, 0.017, 0.018], [center[0], center[1], center[2] + 0.026], material, 0.007);
    cyl(k, 0.007, 0.007, 0.03, [center[0] - width * 0.36, center[1], center[2] + 0.012], material, [90, 0, 0], 10);
    cyl(k, 0.007, 0.007, 0.03, [center[0] + width * 0.36, center[1], center[2] + 0.012], material, [90, 0, 0], 10);
  } else {
    box(k, [0.018, 0.017, width], [center[0] + 0.026, center[1], center[2]], material, 0.007);
    cyl(k, 0.007, 0.007, 0.03, [center[0] + 0.012, center[1], center[2] - width * 0.36], material, [0, 0, 90], 10);
    cyl(k, 0.007, 0.007, 0.03, [center[0] + 0.012, center[1], center[2] + width * 0.36], material, [0, 0, 90], 10);
  }
}

function plankTop(
  k: Kit,
  width: number,
  thickness: number,
  depth: number,
  y: number,
  planks: number,
  material: ModelMaterialKey,
  zOffset = 0,
  xOffset = 0,
): void {
  const gap = 0.004;
  const plankDepth = (depth - gap * (planks - 1)) / planks;
  for (let index = 0; index < planks; index += 1) {
    const z = zOffset - depth / 2 + plankDepth / 2 + index * (plankDepth + gap);
    box(k, [width, thickness, plankDepth], [xOffset, y, z], material, 0.006, undefined, `plank-${index + 1}`);
  }
}

function cushion(
  k: Kit,
  size: Vec3,
  position: Vec3,
  material: ModelMaterialKey,
  crown = 0.18,
  rotation?: Vec3,
  radius?: number,
  name?: string,
): void {
  k.b.add({
    shape: 'cushion',
    width: size[0],
    height: size[1],
    depth: size[2],
    crown,
    segments: clamp(k.q + 1, 1, 6),
    ...(radius !== undefined ? { radius } : {}),
    material,
    position,
    ...(rotation !== undefined ? { rotation } : {}),
    ...(name !== undefined ? { name } : {}),
  });
}

function drawerFront(
  k: Kit,
  center: Vec3,
  width: number,
  height: number,
  material: ModelMaterialKey,
  handleMaterial: ModelMaterialKey = 'metal',
): void {
  k.b.panel({
    center,
    size: [width, height, 0.022],
    bevel: 0.007,
    inset: true,
    fasteners: false,
    material,
  });
  barHandle(k, [center[0], center[1] + height * 0.06, center[2] + 0.014], Math.min(width * 0.46, 0.2), handleMaterial);
  cyl(
    k,
    0.011,
    0.011,
    0.008,
    [center[0], center[1] - height * 0.12, center[2] + 0.018],
    'accent',
    [90, 0, 0],
    14,
  );
}

// ---------------------------------------------------------------------------
// Furniture
// ---------------------------------------------------------------------------

const buildTable: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const farmhouse = variant === 'farmhouse' || variant === undefined;
  const topT = farmhouse ? clamp(h * 0.075, 0.045, 0.085) : clamp(h * 0.06, 0.035, 0.06);
  const topY = h - topT / 2;
  const planks = Math.max(3, Math.round((farmhouse ? 5 : 4) * (0.8 + k.detail * 0.2)));
  plankTop(k, w, topT, d, topY, planks, 'wood', 0);
  // Breadboard ends and frame rail under the top.
  const apronH = clamp(h * 0.13, 0.075, 0.14);
  const apronY = h - topT - apronH / 2 - 0.012;
  const inset = clamp(Math.min(w, d) * 0.065, 0.055, 0.12);
  const legR = clamp(Math.min(w, d) * 0.038, 0.028, 0.055);
  const legH = apronY - apronH / 2 - 0.015;
  const legX = w / 2 - inset - legR;
  const legZ = d / 2 - inset - legR;
  box(k, [w - inset * 2 - 0.04, apronH, 0.032], [0, apronY, d / 2 - inset - legR * 0.4], 'wood', 0.008);
  box(k, [w - inset * 2 - 0.04, apronH, 0.032], [0, apronY, -(d / 2 - inset - legR * 0.4)], 'wood', 0.008);
  box(k, [0.032, apronH, d - inset * 2 - legR * 1.6], [w / 2 - inset - legR * 0.4, apronY, 0], 'wood', 0.008);
  box(k, [0.032, apronH, d - inset * 2 - legR * 1.6], [-(w / 2 - inset - legR * 0.4), apronY, 0], 'wood', 0.008);
  // Corner blocks reinforce the leg-to-apron joints.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * legX;
      const z = sz * legZ;
      leg(k, x, 0, z, { height: legH, radius: legR, material: 'wood', turned: farmhouse, metalCap: true });
      box(k, [0.085, 0.055, 0.085], [x - sx * legR * 0.5, apronY - apronH / 2 - 0.028, z - sz * legR * 0.5], 'wood', 0.01);
      cyl(k, 0.012, 0.012, 0.012, [x + sx * legR * 0.92, apronY - apronH * 0.1, z + sz * legR * 0.92], 'metal', [0, 0, 90], 12);
    }
  }
  // Visible fasteners on the apron faces.
  const boltY = apronY + apronH * 0.1;
  fasteners(k, 'bolt', [
    [-legX, boltY, d / 2 - inset - legR * 0.4 + 0.019],
    [legX, boltY, d / 2 - inset - legR * 0.4 + 0.019],
    [-legX, boltY, -(d / 2 - inset - legR * 0.4) - 0.019],
    [legX, boltY, -(d / 2 - inset - legR * 0.4) - 0.019],
  ], [0, 0, 1], 0.012, 0.008);
  fasteners(k, 'bolt', [
    [-w / 2 + inset + legR * 0.4 + 0.019, boltY, -legZ],
    [-w / 2 + inset + legR * 0.4 + 0.019, boltY, legZ],
    [w / 2 - inset - legR * 0.4 - 0.019, boltY, -legZ],
    [w / 2 - inset - legR * 0.4 - 0.019, boltY, legZ],
  ], [1, 0, 0], 0.012, 0.008);
  // Underside battens with screws.
  const battenCount = 2 + (k.q >= 3 ? 1 : 0);
  for (let index = 0; index < battenCount; index += 1) {
    const t = battenCount === 1 ? 0.5 : index / (battenCount - 1);
    const x = -w * 0.3 + t * w * 0.6;
    box(k, [0.038, 0.03, d - inset * 1.5], [x, h - topT - 0.02, 0], 'wood', 0.006);
    fasteners(k, 'screw', [[x, h - topT - 0.039, d * 0.28], [x, h - topT - 0.039, -d * 0.28]], [0, -1, 0], 0.009, 0.005);
  }
  if (farmhouse || h > 0.7) {
    const stretcherY = clamp(h * 0.2, 0.12, 0.24);
    if (farmhouse) {
      box(k, [legX * 2, 0.04, 0.05], [0, stretcherY, legZ], 'wood', 0.009);
      box(k, [legX * 2, 0.04, 0.05], [0, stretcherY, -legZ], 'wood', 0.009);
      box(k, [0.05, 0.04, legZ * 2], [0, stretcherY + 0.045, 0], 'wood', 0.009);
    } else {
      box(k, [legX * 2, 0.032, 0.04], [0, stretcherY, 0], 'wood', 0.008);
      k.b.brace({ from: [-legX, 0.06, legZ], to: [-legX, stretcherY - 0.01, legZ], width: 0.022, depth: 0.022, material: 'dark' });
    }
  }
};

const buildDesk: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const compact = variant === 'compact';
  const topT = 0.052;
  const topY = h - topT / 2;
  const inset = Math.min(0.085, w * 0.05);
  plankTop(k, w, topT, d, topY, compact ? 3 : 4, 'wood', 0);
  // Rounded front edge banding and a recessed shadow line below the lip.
  box(k, [w - 0.016, topT * 0.46, 0.026], [0, topY - topT * 0.27, d / 2 - 0.013], 'wood', 0.009, undefined, 'edge-banding');
  box(k, [w - 0.08, 0.012, 0.02], [0, topY - topT / 2 - 0.008, d / 2 - 0.032], 'dark', 0.004, undefined, 'edge-shadow');
  // Stitched leather writing pad.
  if (!compact) {
    const padW = Math.min(0.68, w * 0.42);
    const padD = Math.min(0.36, d * 0.44);
    const padX = 0.06;
    const padZ = d * 0.14;
    box(k, [padW, 0.006, padD], [padX, h + 0.003, padZ], 'leather', 0.004, undefined, 'writing-pad');
    const padY = h + 0.0065;
    const halfW = padW / 2 - 0.016;
    const halfD = padD / 2 - 0.016;
    k.b
      .stitches({ from: [padX - halfW, padY, padZ + halfD], to: [padX + halfW, padY, padZ + halfD], spacing: 0.03, material: 'accent' })
      .stitches({ from: [padX - halfW, padY, padZ - halfD], to: [padX + halfW, padY, padZ - halfD], spacing: 0.03, material: 'accent' })
      .stitches({ from: [padX - halfW, padY, padZ - halfD], to: [padX - halfW, padY, padZ + halfD], spacing: 0.03, material: 'accent' })
      .stitches({ from: [padX + halfW, padY, padZ - halfD], to: [padX + halfW, padY, padZ + halfD], spacing: 0.03, material: 'accent' });
  }
  // Apron rails and a framed modesty panel.
  const apronY = h - topT - 0.06;
  box(k, [w - inset * 2 - 0.05, 0.075, 0.028], [0, apronY, d / 2 - inset - 0.014], 'wood', 0.008);
  box(k, [w - inset * 2 - 0.05, 0.075, 0.028], [0, apronY, -(d / 2 - inset - 0.014)], 'wood', 0.008);
  const modestyZ = -(d / 2 - inset - 0.035);
  k.b.panel({
    center: [0.02, h - topT - 0.34, modestyZ],
    size: [w - inset * 2 - 0.16, 0.42, 0.02],
    rotation: [0, 180, 0],
    bevel: 0.007,
    material: 'wood',
    inset: true,
    fasteners: true,
    fastenerMaterial: 'metal',
  });
  const legR = 0.032;
  const legH = h - topT - 0.04;
  const rightX = w / 2 - inset - legR;
  const legZ = d / 2 - inset - legR;
  if (compact) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        leg(k, sx * rightX, 0, sz * legZ, { height: legH, radius: legR, material: 'dark', turned: false, metalCap: true });
      }
      box(k, [0.045, 0.04, legZ * 2 + legR], [sx * rightX, h - topT - 0.06, 0], 'dark', 0.009);
    }
  } else {
    for (const sz of [-1, 1]) {
      const z = sz * legZ;
      leg(k, rightX, 0, z, { height: legH, radius: legR, material: 'dark', turned: false, metalCap: true });
      box(k, [0.078, 0.022, 0.078], [rightX, 0.03, z], 'metal', 0.006);
      cyl(k, 0.022, 0.026, 0.018, [rightX, 0.009, z], 'metal', undefined, 14);
      fasteners(k, 'screw', [[rightX - 0.025, 0.043, z], [rightX + 0.025, 0.043, z]], [0, 1, 0], 0.008, 0.005);
    }
    box(k, [0.045, 0.038, legZ * 2 + legR], [rightX, h - topT - 0.06, 0], 'dark', 0.009, undefined, 'side-stretcher');
    box(k, [rightX - 0.2, 0.034, 0.04], [0.16, h - topT - 0.095, 0], 'dark', 0.008, undefined, 'apron-rail');
  }
  let pedestalW = 0.42;
  if (!compact) {
    pedestalW = clamp(w * 0.27, 0.36, 0.5);
    const pedH = h - topT - 0.03;
    const pedD = d - 0.18;
    const pedX = -(w / 2 - inset - pedestalW / 2);
    const pedZ = 0.025;
    const bodyBottom = 0.072;
    box(k, [pedestalW, pedH - bodyBottom - 0.02, pedD], [pedX, bodyBottom + (pedH - bodyBottom - 0.02) / 2, pedZ], 'wood', 0.012, undefined, 'pedestal-carcass');
    box(k, [pedestalW - 0.04, 0.05, pedD - 0.05], [pedX, 0.045, pedZ], 'dark', 0.006);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        cyl(k, 0.02, 0.024, 0.03, [pedX + sx * (pedestalW / 2 - 0.06), 0.015, pedZ + sz * (pedD / 2 - 0.06)], 'metal', undefined, 12);
      }
    }
    box(k, [pedestalW + 0.012, 0.04, pedD + 0.012], [pedX, pedH - 0.02, pedZ], 'wood', 0.008, undefined, 'pedestal-top');
    k.b.panel({
      center: [pedX - pedestalW / 2 - 0.006, bodyBottom + (pedH - bodyBottom) / 2, pedZ],
      size: [pedD - 0.12, pedH - bodyBottom - 0.12, 0.014],
      rotation: [0, -90, 0],
      bevel: 0.007,
      material: 'wood',
      inset: true,
      fasteners: false,
    });
    const drawerGap = 0.022;
    const drawerCount = 3;
    const usable = pedH - bodyBottom - 0.1;
    const drawerH = (usable - drawerGap * (drawerCount + 1)) / drawerCount;
    const frontZ = pedZ + pedD / 2 + 0.013;
    for (let index = 0; index < drawerCount; index += 1) {
      const y = bodyBottom + 0.05 + drawerGap + index * (drawerH + drawerGap) + drawerH / 2;
      drawerFront(k, [pedX, y, frontZ], pedestalW - 0.04, drawerH, 'wood', 'metal');
      for (const sx of [-1, 1]) {
        box(k, [0.012, drawerH * 0.5, 0.36], [pedX + sx * (pedestalW / 2 - 0.048), y, frontZ - 0.2], 'metal', 0.003);
      }
    }
    fasteners(k, 'bolt', [
      [pedX - pedestalW / 2 + 0.03, pedH - 0.08, frontZ + 0.012],
      [pedX + pedestalW / 2 - 0.03, pedH - 0.08, frontZ + 0.012],
    ], [0, 0, 1], 0.011, 0.007);
    fasteners(k, 'screw', [
      [pedX - 0.1, h - topT - 0.004, pedZ - 0.12],
      [pedX + 0.1, h - topT - 0.004, pedZ + 0.12],
    ], [0, -1, 0], 0.009, 0.006);
  } else {
    const drawerY = h - topT - 0.075;
    const drawerW = w * 0.5;
    const drawerX = -w * 0.12;
    const drawerZ = d / 2 - inset - 0.01;
    box(k, [drawerW, 0.115, 0.36], [drawerX, drawerY, drawerZ - 0.19], 'wood', 0.008);
    drawerFront(k, [drawerX, drawerY, drawerZ + 0.002], drawerW, 0.105, 'wood', 'metal');
  }
  // Cable grommet, routed cable, and under-top cable tray.
  const grommetX = compact ? w * 0.28 : 0.03;
  const grommetZ = -d * 0.2;
  torus(k, 0.032, 0.009, [grommetX, h + 0.003, grommetZ], 'dark', [90, 0, 0]);
  cyl(k, 0.024, 0.024, 0.01, [grommetX, h - 0.002, grommetZ], 'dark');
  box(k, [0.34, 0.012, 0.16], [grommetX + 0.16, h - topT - 0.008, grommetZ - 0.16], 'dark', 0.004, undefined, 'cable-tray');
  k.b.add({
    shape: 'tube',
    points: [
      [grommetX, h + 0.006, grommetZ],
      [grommetX + 0.015, h - 0.04, grommetZ - 0.03],
      [grommetX + 0.1, h - 0.1, grommetZ - 0.12],
      [grommetX + 0.22, h - 0.11, grommetZ - 0.16],
    ],
    radius: 0.006,
    tubularSegments: 26,
    radialSegments: 8,
    material: 'dark',
  });
  fasteners(k, 'screw', [
    [-w * 0.3, h - topT - 0.004, 0.22],
    [w * 0.28, h - topT - 0.004, 0.22],
    [w * 0.34, h - topT - 0.004, -0.2],
  ], [0, -1, 0], 0.009, 0.006);
};

const buildChair: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const armchair = variant === 'armchair';
  const seatY = clamp(h * 0.46, 0.4, 0.46);
  const legInset = 0.045;
  const legSize = 0.04;
  const legX = w / 2 - legInset - legSize / 2;
  const legZ = d / 2 - legInset - legSize / 2;
  const frameH = 0.055;
  const frameTop = seatY + frameH / 2;
  const backZ = -legZ - 0.06;
  const rearTop = h - 0.04;
  // Tapered legs with metal ferrules and felt glides.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * legX;
      const z = sz * legZ;
      leg(k, x, 0, z, { height: seatY - 0.03, radius: legSize * 0.5, material: 'wood', turned: false, metalCap: true });
      cyl(k, 0.02, 0.023, 0.016, [x, 0.008, z], 'metal', undefined, 12);
      cyl(k, 0.021, 0.021, 0.006, [x, 0.002, z], 'dark', undefined, 12);
    }
  }
  // Rear posts and crest rail form the wooden back frame.
  for (const sx of [-1, 1]) {
    k.b.add({
      shape: 'roundedBox',
      width: legSize * 0.9,
      height: rearTop - 0.02,
      depth: legSize * 0.9,
      radius: 0.01,
      segments: k.seg,
      material: 'wood',
      position: [sx * legX, rearTop / 2 + 0.01, backZ],
      rotation: [-4, 0, 0],
      name: 'back-post',
    });
  }
  box(k, [w * 0.82, 0.065, 0.036], [0, h - 0.055, backZ - 0.03], 'wood', 0.014, [-4, 0, 0], 'crest-rail');
  // Seat frame with corner blocks and screws.
  box(k, [w - 0.035, frameH, d - 0.05], [0, seatY, 0], 'wood', 0.014, undefined, 'seat-frame');
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bx = sx * (legX - 0.035);
      const bz = sz * (legZ - 0.045);
      box(k, [0.07, 0.04, 0.07], [bx, frameTop - 0.05, bz], 'wood', 0.008);
      fasteners(k, 'screw', [[bx, frameTop - 0.029, bz]], [0, 1, 0], 0.008, 0.005);
    }
  }
  // Crowned upholstered seat cushion with stitched front and back seams.
  const crown = armchair ? 0.2 : 0.13;
  const cushionW = w * 0.87;
  const cushionD = d * 0.81;
  const cushionH = armchair ? 0.115 : 0.075;
  const seatCushionY = frameTop - 0.008 + cushionH / 2;
  cushion(k, [cushionW, cushionH, cushionD], [0, seatCushionY, 0.012], 'fabric', crown, undefined, 0.05, 'seat-cushion');
  const cushionTop = frameTop - 0.008 + cushionH;
  const seamHalfW = (cushionW / 2) * (1 - crown) - 0.022;
  const seamFrontZ = 0.012 + (cushionD / 2) * (1 - crown) - 0.022;
  const seamBackZ = 0.012 - (cushionD / 2) * (1 - crown) + 0.022;
  k.b.stitches({ from: [-seamHalfW, cushionTop + 0.001, seamFrontZ], to: [seamHalfW, cushionTop + 0.001, seamFrontZ], spacing: 0.026, material: 'accent' });
  k.b.stitches({ from: [-seamHalfW, cushionTop + 0.001, seamBackZ], to: [seamHalfW, cushionTop + 0.001, seamBackZ], spacing: 0.026, material: 'accent' });
  // Stretchers tie the legs together.
  const stretcherY = clamp(seatY * 0.4, 0.1, 0.2);
  box(k, [legX * 2 + legSize, 0.028, 0.03], [0, stretcherY, legZ], 'wood', 0.007);
  box(k, [legX * 2 + legSize, 0.028, 0.03], [0, stretcherY + 0.025, -legZ], 'wood', 0.007);
  box(k, [0.032, 0.026, legZ * 2], [0, stretcherY + 0.012, 0], 'wood', 0.007);
  if (armchair) {
    // Curved upholstered back shell lofted from lumbar to crest.
    const backBaseY = frameTop + 0.03;
    const backTopY = h - 0.04;
    const sections = [];
    for (let i = 0; i < 6; i += 1) {
      const t = i / 5;
      sections.push({
        center: [0, backBaseY + (backTopY - backBaseY) * t, backZ - 0.02 + 0.02 * t] as Vec3,
        radiusX: w * (0.35 + 0.035 * Math.sin(t * Math.PI)),
        radiusZ: 0.058 - t * 0.012,
        rotation: [-6 - t * 4, 0, 0] as Vec3,
        roundness: 3.2,
      });
    }
    k.b.add({ shape: 'loft', sections, radialSegments: k.radial + 6, material: 'fabric', name: 'back-cushion' });
    // Padded arm caps with wooden rails, support posts, and stitching.
    const armY = seatY + 0.255;
    const padH = 0.05;
    for (const sx of [-1, 1]) {
      const armX = sx * legX;
      box(k, [0.064, 0.036, d * 0.78], [armX, armY, 0.015], 'wood', 0.014, undefined, 'arm-rail');
      box(k, [0.05, armY - seatY - 0.01, 0.05], [armX, (armY + seatY) / 2 - 0.005, legZ - 0.025], 'wood', 0.01, undefined, 'arm-post');
      box(k, [0.058, 0.055, 0.058], [armX, frameTop - 0.004, legZ - 0.025], 'wood', 0.01);
      cushion(k, [0.084, padH, d * 0.64], [armX, armY + 0.02 + padH / 2, 0.02], 'fabric', 0.2, undefined, 0.03, 'arm-pad');
      const padTop = armY + 0.02 + padH;
      const padHalf = ((d * 0.64) / 2) * 0.8 - 0.024;
      k.b.stitches({ from: [armX, padTop + 0.001, 0.02 - padHalf], to: [armX, padTop + 0.001, 0.02 + padHalf], spacing: 0.03, material: 'accent' });
      fasteners(k, 'bolt', [[armX, armY - 0.024, legZ - 0.025 + 0.026]], [0, 0, 1], 0.008, 0.006);
    }
  } else {
    // Slatted backrest with a lumbar rail for the dining variant.
    box(k, [w * 0.82, 0.045, 0.03], [0, frameTop + 0.14, backZ - 0.006], 'wood', 0.01, [-4, 0, 0]);
    const slats = clamp(Math.round(4 * k.detail + 1), 3, 8);
    for (let index = 0; index < slats; index += 1) {
      const t = slats === 1 ? 0.5 : index / (slats - 1);
      const x = -w * 0.33 + t * w * 0.66;
      box(k, [0.036, h - seatY - 0.25, 0.02], [x, (h - 0.12 + frameTop + 0.17) / 2, backZ - 0.02], 'wood', 0.008, [-4, 0, 0]);
    }
  }
};

const buildCabinet: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const drawers = variant === 'drawers';
  const plinthH = 0.085;
  const topT = 0.045;
  const carcassW = w - 0.06;
  const carcassD = d - 0.04;
  const carcassH = h - plinthH - topT;
  const frontZ = d / 2 - 0.01;
  box(k, [w, topT, d], [0, h - topT / 2, 0], 'wood', 0.014);
  box(k, [w - 0.08, plinthH, d - 0.08], [0, plinthH / 2, 0], 'dark', 0.008);
  box(k, [carcassW, carcassH, carcassD], [0, plinthH + carcassH / 2, 0], 'wood', 0.012);
  box(k, [carcassW - 0.03, carcassH - 0.05, 0.018], [0, plinthH + carcassH / 2, -(carcassD / 2 - 0.016)], 'dark', 0.004);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      cyl(k, 0.032, 0.026, 0.05, [sx * (w / 2 - 0.09), 0.025, sz * (d / 2 - 0.09)], 'metal', undefined, 16);
    }
  }
  fasteners(k, 'bolt', [
    [-w * 0.38, h - topT - 0.02, frontZ + 0.012],
    [w * 0.38, h - topT - 0.02, frontZ + 0.012],
  ], [0, 0, 1], 0.011, 0.007);
  const bottomSectionH = drawers ? carcassH * 0.26 : 0;
  const doorTop = carcassH - 0.045;
  const doorBottom = drawers ? bottomSectionH + 0.04 : 0.045;
  const doorH = doorTop - doorBottom;
  const doorW = carcassW / 2 - 0.018;
  if (!drawers) {
    for (const sx of [-1, 1]) {
      const cx = sx * (doorW / 2 + 0.006);
      k.b.panel({
        center: [cx, plinthH + doorBottom + doorH / 2, frontZ + 0.012],
        size: [doorW, doorH, 0.03],
        bevel: 0.008,
        inset: true,
        fasteners: false,
        material: 'wood',
      });
      barHandle(k, [sx * 0.075, plinthH + doorBottom + doorH * 0.55, frontZ + 0.03], 0.2, 'metal');
      for (const hy of [plinthH + 0.28, plinthH + carcassH - 0.3]) {
        k.b.hinge({
          position: [sx * (carcassW / 2 - 0.045), hy, frontZ + 0.03],
          length: 0.12,
          radius: 0.011,
          material: 'metal',
        });
      }
    }
  } else {
    // Upper double doors and lower wide drawers.
    const upperTop = carcassH - 0.045;
    const upperBottom = bottomSectionH + 0.05;
    const upperH = upperTop - upperBottom;
    for (const sx of [-1, 1]) {
      const cx = sx * (doorW / 2 + 0.006);
      k.b.panel({
        center: [cx, plinthH + upperBottom + upperH / 2, frontZ + 0.012],
        size: [doorW, upperH, 0.03],
        bevel: 0.008,
        inset: true,
        fasteners: false,
        material: 'wood',
      });
      cyl(k, 0.014, 0.014, 0.024, [sx * 0.07, plinthH + upperBottom + upperH * 0.55, frontZ + 0.042], 'metal', [90, 0, 0], 14);
      k.b.hinge({ position: [sx * (carcassW / 2 - 0.045), plinthH + upperBottom + upperH * 0.25, frontZ + 0.03], length: 0.12, radius: 0.011, material: 'metal' });
      k.b.hinge({ position: [sx * (carcassW / 2 - 0.045), plinthH + upperBottom + upperH * 0.75, frontZ + 0.03], length: 0.12, radius: 0.011, material: 'metal' });
    }
    const drawerH = (bottomSectionH - 0.04) / 2;
    for (let index = 0; index < 2; index += 1) {
      const y = plinthH + 0.035 + drawerH / 2 + index * (drawerH + 0.02);
      drawerFront(k, [0, y, frontZ + 0.016], carcassW - 0.06, drawerH - 0.02, 'wood', 'metal');
    }
  }
};

const buildDoor: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const fireExit = variant === 'fire-exit';
  const jamb = 0.07;
  const frameD = d + 0.04;
  box(k, [jamb, h, frameD], [-(w / 2 - jamb / 2), h / 2, 0], 'dark', 0.008);
  box(k, [jamb, h, frameD], [w / 2 - jamb / 2, h / 2, 0], 'dark', 0.008);
  box(k, [w, 0.085, frameD], [0, h - 0.0425, 0], 'dark', 0.008);
  const leafW = w - jamb * 2 - 0.012;
  const leafH = h - 0.1;
  const leafT = 0.045;
  const leafY = leafH / 2 + 0.006;
  const leafZ = d / 2 - leafT / 2 - 0.015;
  box(k, [leafW, leafH, leafT], [0, leafY, leafZ], 'wood', 0.008, undefined, 'door-leaf');
  // Raised stiles and rails around inset panels.
  const panelW = leafW - 0.16;
  k.b.panel({ center: [0, leafY + leafH * 0.22, leafZ + leafT / 2 + 0.006], size: [panelW, leafH * 0.42, 0.02], bevel: 0.007, inset: true, fasteners: false, material: 'wood' });
  k.b.panel({ center: [0, leafY - leafH * 0.22, leafZ + leafT / 2 + 0.006], size: [panelW, leafH * 0.36, 0.02], bevel: 0.007, inset: true, fasteners: false, material: 'wood' });
  // Kick plate.
  box(k, [leafW - 0.05, 0.18, 0.008], [0, 0.14, leafZ + leafT / 2 + 0.004], 'metal', 0.004);
  fasteners(k, 'screw', [
    [-leafW / 2 + 0.06, 0.2, leafZ + leafT / 2 + 0.008],
    [leafW / 2 - 0.06, 0.2, leafZ + leafT / 2 + 0.008],
    [-leafW / 2 + 0.06, 0.08, leafZ + leafT / 2 + 0.008],
    [leafW / 2 - 0.06, 0.08, leafZ + leafT / 2 + 0.008],
  ], [0, 0, 1], 0.009, 0.005);
  // Lever handle, rosette, and lock cylinder.
  const handleX = leafW / 2 - 0.09;
  const handleY = clamp(h * 0.5, 0.9, 1.12);
  const rosetteZ = leafZ + leafT / 2 + 0.006;
  cyl(k, 0.033, 0.033, 0.016, [handleX, handleY, rosetteZ + 0.008], 'accent', [90, 0, 0]);
  cyl(k, 0.014, 0.014, 0.05, [handleX, handleY, rosetteZ + 0.026], 'accent', [90, 0, 0]);
  box(k, [0.13, 0.024, 0.022], [handleX - 0.05, handleY, rosetteZ + 0.052], 'accent', 0.008);
  cyl(k, 0.022, 0.022, 0.014, [handleX, handleY - 0.14, leafZ + leafT / 2 + 0.01], 'dark', [90, 0, 0]);
  // Hinges along the left edge.
  for (const hy of [0.32, leafH * 0.52, h - 0.32]) {
    k.b.hinge({
      position: [-leafW / 2 - 0.004, hy, leafZ + leafT / 2 + 0.008],
      length: 0.13,
      radius: 0.012,
      material: 'metal',
    });
  }
  if (fireExit) {
    box(k, [leafW - 0.12, 0.055, 0.045], [0, handleY, leafZ + leafT / 2 + 0.075], 'metal', 0.014);
    for (const sx of [-1, 1]) {
      box(k, [0.05, 0.07, 0.055], [sx * (leafW / 2 - 0.11), handleY, leafZ + leafT / 2 + 0.04], 'dark', 0.008);
    }
    box(k, [0.22, 0.09, 0.012], [0, h * 0.74, leafZ + leafT / 2 + 0.014], 'accent', 0.006);
  } else {
    box(k, [0.1, 0.06, 0.01], [0, h * 0.74, leafZ + leafT / 2 + 0.014], 'accent', 0.005);
  }
  // Frame anchors.
  cornerBolts(k, jamb - 0.025, 0.04, [-(w / 2 - jamb / 2), 0.18, frameD / 2], [0, 0, 1], 'metal');
  cornerBolts(k, jamb - 0.025, 0.04, [w / 2 - jamb / 2, 0.18, frameD / 2], [0, 0, 1], 'metal');
};

const buildShelf: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const braced = variant !== 'open';
  const sideT = 0.04;
  const sideX = w / 2 - sideT / 2;
  box(k, [sideT, h, d], [-sideX, h / 2, 0], 'wood', 0.012);
  box(k, [sideT, h, d], [sideX, h / 2, 0], 'wood', 0.012);
  box(k, [w - sideT * 2, 0.028, d - 0.012], [0, h - 0.014, 0], 'wood', 0.008);
  box(k, [w - sideT * 2, 0.03, 0.018], [0, 0.06, -(d / 2 - 0.014)], 'dark', 0.004);
  const shelfCount = clamp(Math.round(4 + k.detail * 1) + (h > 1.8 ? 1 : 0), 4, 7);
  const shelfData: [number, number][] = [];
  for (let index = 0; index < shelfCount; index += 1) {
    const t = shelfCount === 1 ? 0.5 : index / (shelfCount - 1);
    const y = 0.11 + t * (h - 0.2);
    const shelfW = w - sideT * 2 - 0.008;
    box(k, [shelfW, 0.028, d - 0.026], [0, y, 0], 'wood', 0.007, undefined, `shelf-${index + 1}`);
    shelfData.push([y, shelfW]);
    // Steel shelf pins visible through the side panels.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        cyl(k, 0.007, 0.007, 0.014, [sx * (sideX + 0.004), y - 0.022, sz * (d * 0.26)], 'metal', [0, 0, 90], 10);
      }
    }
  }
  // Top wall brackets and anchors.
  for (const sx of [-1, 1]) {
    box(k, [0.04, 0.16, 0.018], [sx * (sideX - 0.008), h - 0.1, -(d / 2 - 0.03)], 'metal', 0.006);
    fasteners(k, 'bolt', [[sx * (sideX - 0.008), h - 0.07, -(d / 2 - 0.012)], [sx * (sideX - 0.008), h - 0.15, -(d / 2 - 0.012)]], [0, 0, -1], 0.01, 0.007);
  }
  if (braced) {
    const topY = shelfData[shelfData.length - 1]?.[0] ?? h - 0.2;
    for (const sz of [-1, 1]) {
      k.b.brace({
        from: [-sideX + 0.03, 0.08, sz * (d / 2 - 0.03)],
        to: [sideX - 0.03, topY - 0.03, sz * (d / 2 - 0.03)],
        width: 0.022,
        depth: 0.012,
        material: 'metal',
      });
      k.b.brace({
        from: [sideX - 0.03, 0.08, sz * (d / 2 - 0.045)],
        to: [-sideX + 0.03, topY - 0.03, sz * (d / 2 - 0.045)],
        width: 0.022,
        depth: 0.012,
        material: 'metal',
      });
    }
  }
};

const buildBed: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d } = options;
  const post = 0.075;
  const headZ = -d / 2 + 0.04;
  const footZ = d / 2 - 0.04;
  for (const sx of [-1, 1]) {
    const x = sx * (w / 2 - post / 2 - 0.01);
    box(k, [post, h, post], [x, h / 2, headZ], 'wood', 0.016);
    box(k, [post, h * 0.62, post], [x, h * 0.31, footZ], 'wood', 0.016);
    cyl(k, post * 0.64, post * 0.7, 0.035, [x, h + 0.0175, headZ], 'metal');
    cyl(k, post * 0.62, post * 0.68, 0.03, [x, h * 0.62 + 0.015, footZ], 'metal');
    fasteners(k, 'bolt', [[x, h * 0.78, headZ + post / 2 + 0.008], [x, h * 0.62 - 0.1, footZ + post / 2 + 0.008]], [0, 0, 1], 0.012, 0.008);
    // Side rails.
    box(k, [0.04, 0.17, d - 0.16], [x, 0.29, 0], 'wood', 0.01);
  }
  // Headboard and footboard infill panels.
  box(k, [w - 0.06, h * 0.36, 0.045], [0, h - h * 0.18 - 0.035, headZ], 'wood', 0.014);
  k.b.panel({ center: [0, h - h * 0.18 - 0.035, headZ + 0.026], size: [w - 0.24, h * 0.26, 0.02], bevel: 0.007, inset: true, fasteners: false, material: 'wood' });
  box(k, [w - 0.06, h * 0.24, 0.04], [0, h * 0.36, footZ], 'wood', 0.013);
  k.b.panel({ center: [0, h * 0.36, footZ + 0.024], size: [w - 0.24, h * 0.15, 0.02], bevel: 0.006, inset: true, fasteners: false, material: 'wood' });
  // Slatted base and center support.
  const slatCount = clamp(Math.round((d - 0.22) / 0.09 * clamp(k.detail, 0.7, 1.4)), 8, 24);
  for (let index = 0; index < slatCount; index += 1) {
    const t = slatCount === 1 ? 0.5 : index / (slatCount - 1);
    const z = -d / 2 + 0.14 + t * (d - 0.28);
    box(k, [w - 0.13, 0.024, 0.065], [0, 0.365, z], 'wood', 0.006);
  }
  box(k, [0.055, 0.085, d - 0.2], [0, 0.325, 0], 'wood', 0.008);
  for (const z of [-d * 0.28, d * 0.28]) {
    cyl(k, 0.032, 0.038, 0.11, [0, 0.055, z], 'dark');
  }
  // Mattress, pillows, folded blanket.
  box(k, [w - 0.14, 0.22, d - 0.26], [0, 0.49, 0.02], 'fabric', 0.045);
  for (const sx of [-1, 1]) {
    box(k, [w * 0.38, 0.105, 0.36], [sx * w * 0.21, 0.635, -d / 2 + 0.4], 'fabric', 0.048, [sx * 2, 0, 0]);
  }
  box(k, [w - 0.1, 0.055, 0.5], [0, 0.625, d / 2 - 0.44], 'fabric', 0.025);
  box(k, [w - 0.07, 0.03, 0.16], [0, 0.66, d / 2 - 0.64], 'accent', 0.012);
};

const buildWorkbench: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const pegboard = variant !== 'flat';
  const topT = 0.065;
  const topY = h - topT / 2;
  plankTop(k, w, topT, d, topY, clamp(Math.round(3 + k.detail), 3, 5), 'wood', 0, 0);
  // Steel edge trim around the front of the top.
  box(k, [w, 0.045, 0.018], [0, h - 0.03, d / 2 + 0.002], 'metal', 0.007);
  const leg = 0.058;
  const legInset = 0.055;
  const legX = w / 2 - legInset - leg / 2;
  const legZ = d / 2 - legInset - leg / 2;
  const lowerY = clamp(h * 0.25, 0.18, 0.3);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * legX;
      const z = sz * legZ;
      box(k, [leg, h - 0.09, leg], [x, (h - 0.09) / 2 + 0.02, z], 'dark', 0.009);
      cyl(k, leg * 0.72, leg * 0.82, 0.025, [x, 0.0125, z], 'metal');
      cyl(k, leg * 0.82, leg * 0.82, 0.012, [x, h - 0.075, z], 'metal');
      fasteners(k, 'bolt', [[x, h - 0.1, z + sz * (leg / 2 + 0.006)]], [0, 0, sz], 0.011, 0.007);
    }
  }
  // Rails and lower shelf.
  for (const sz of [-1, 1]) {
    box(k, [legX * 2, 0.045, 0.035], [0, lowerY + 0.03, sz * legZ], 'dark', 0.007);
    k.b.brace({ from: [-legX, lowerY - 0.05, sz * legZ], to: [legX, h - 0.14, sz * legZ], width: 0.022, depth: 0.022, material: 'dark' });
  }
  for (const sx of [-1, 1]) {
    box(k, [0.035, 0.045, legZ * 2], [sx * legX, lowerY + 0.03, 0], 'dark', 0.007);
    k.b.brace({ from: [sx * legX, lowerY - 0.05, -legZ], to: [sx * legX, h - 0.14, legZ], width: 0.022, depth: 0.022, material: 'dark' });
  }
  box(k, [w - 0.16, 0.032, d - 0.14], [0, lowerY, 0], 'wood', 0.009);
  // Drawer under the top.
  const drawerW = clamp(w * 0.34, 0.4, 0.7);
  const drawerX = w * 0.22;
  const drawerY = h - topT - 0.075;
  box(k, [drawerW, 0.115, d - 0.2], [drawerX, drawerY, -0.025], 'dark', 0.007);
  drawerFront(k, [drawerX, drawerY, d / 2 - 0.1 + 0.012], drawerW, 0.105, 'metal', 'metal');
  if (pegboard) {
    const panelH = clamp(h * 0.48, 0.4, 0.7);
    const boardZ = -d / 2 + 0.055;
    box(k, [w - 0.06, panelH, 0.026], [0, h + panelH / 2 + 0.01, boardZ], 'dark', 0.006);
    box(k, [0.035, panelH, 0.05], [-(w / 2 - 0.04), h + panelH / 2 + 0.01, boardZ], 'wood', 0.008);
    box(k, [0.035, panelH, 0.05], [w / 2 - 0.04, h + panelH / 2 + 0.01, boardZ], 'wood', 0.008);
    box(k, [w - 0.04, 0.035, 0.055], [0, h + panelH + 0.02, boardZ], 'wood', 0.009);
    const holeCols = clamp(Math.round(((w - 0.3) / 0.06) * clamp(k.detail, 0.7, 1.5)), 6, 30);
    const holeRows = clamp(Math.round(((panelH - 0.12) / 0.06) * clamp(k.detail, 0.7, 1.5)), 4, 12);
    for (let col = 0; col < holeCols; col += 1) {
      for (let row = 0; row < holeRows; row += 1) {
        const x = -(w - 0.3) / 2 + (col / Math.max(1, holeCols - 1)) * (w - 0.3);
        const y = h + 0.07 + (row / Math.max(1, holeRows - 1)) * (panelH - 0.14);
        cyl(k, 0.006, 0.006, 0.008, [x, y, boardZ + 0.016], 'metal', [90, 0, 0], 6);
      }
    }
    // Power strip with outlets and switch.
    const stripY = h + 0.055;
    box(k, [0.3, 0.05, 0.055], [w * 0.28, stripY, boardZ + 0.036], 'plastic', 0.008);
    for (let index = 0; index < 3; index += 1) {
      box(k, [0.045, 0.03, 0.008], [w * 0.28 - 0.07 + index * 0.06, stripY, boardZ + 0.067], 'dark', 0.003);
    }
    box(k, [0.022, 0.022, 0.014], [w * 0.28 + 0.12, stripY, boardZ + 0.07], 'emissive', 0.005);
    for (const sx of [-1, 1]) {
      fasteners(k, 'screw', [[sx * (w / 2 - 0.08), h + panelH + 0.02, boardZ + 0.035]], [0, 0, 1], 0.01, 0.006);
    }
  }
};

// ---------------------------------------------------------------------------
// Laboratory and industrial
// ---------------------------------------------------------------------------

const buildLabBench: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const withSink = variant !== 'dry';
  const topT = 0.042;
  box(k, [w, topT, d], [0, h - topT / 2, 0], 'stone', 0.012);
  box(k, [w, 0.085, 0.025], [0, h + 0.04, -d / 2 + 0.016], 'stone', 0.007);
  const legSize = 0.05;
  const inset = 0.045;
  const legX = w / 2 - inset - legSize / 2;
  const legZ = d / 2 - inset - legSize / 2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * legX;
      const z = sz * legZ;
      box(k, [legSize, h - 0.08, legSize], [x, (h - 0.08) / 2 + 0.02, z], 'dark', 0.008);
      cyl(k, 0.032, 0.038, 0.025, [x, 0.0125, z], 'metal');
      fasteners(k, 'bolt', [[x, h - 0.09, z + sz * (legSize / 2 + 0.006)]], [0, 0, sz], 0.011, 0.007);
    }
  }
  for (const sz of [-1, 1]) {
    box(k, [legX * 2, 0.05, 0.03], [0, h - 0.085, sz * legZ], 'dark', 0.007);
    box(k, [legX * 2, 0.035, 0.03], [0, 0.22, sz * legZ], 'dark', 0.006);
  }
  for (const sx of [-1, 1]) {
    box(k, [0.03, 0.05, legZ * 2], [sx * legX, h - 0.085, 0], 'dark', 0.007);
    box(k, [0.03, 0.035, legZ * 2], [sx * legX, 0.22, 0], 'dark', 0.006);
  }
  box(k, [w - 0.14, 0.028, d - 0.14], [0, 0.255, 0], 'plastic', 0.007);
  // Under-counter cabinet on the right.
  const cabW = clamp(w * 0.42, 0.55, 0.9);
  const cabH = h - topT - 0.24;
  const cabD = d - 0.12;
  const cabX = cabW / 2 + 0.02;
  const cabY = 0.26 + cabH / 2;
  box(k, [cabW, cabH, cabD], [cabX, cabY, 0], 'dark', 0.01);
  const doorW = cabW / 2 - 0.02;
  for (const sx of [-1, 1]) {
    const cx = cabX + sx * (doorW / 2 + 0.005);
    k.b.panel({ center: [cx, cabY, cabD / 2 + 0.012], size: [doorW, cabH - 0.05, 0.025], bevel: 0.007, inset: true, fasteners: false, material: 'plastic' });
    barHandle(k, [cabX + sx * 0.065, cabY + cabH * 0.18, cabD / 2 + 0.03], 0.16, 'metal');
    k.b.hinge({ position: [cabX + sx * (cabW / 2 - 0.035), cabY + cabH * 0.24, cabD / 2 + 0.03], length: 0.11, radius: 0.01, material: 'metal' });
    k.b.hinge({ position: [cabX + sx * (cabW / 2 - 0.035), cabY - cabH * 0.24, cabD / 2 + 0.03], length: 0.11, radius: 0.01, material: 'metal' });
  }
  // Electrical outlets on the backsplash.
  for (const index of [-1, 1]) {
    const x = cabX + index * cabW * 0.25;
    box(k, [0.11, 0.07, 0.016], [x, h + 0.045, -d / 2 + 0.038], 'plastic', 0.006);
    box(k, [0.06, 0.036, 0.006], [x, h + 0.045, -d / 2 + 0.048], 'dark', 0.003);
    box(k, [0.012, 0.012, 0.008], [x + 0.03, h + 0.07, -d / 2 + 0.048], 'emissive', 0.003);
  }
  fasteners(k, 'bolt', [
    [-legX + 0.06, h - topT - 0.065, -legZ + 0.02],
    [legX - 0.06, h - topT - 0.065, -legZ + 0.02],
  ], [0, 0, 1], 0.011, 0.007);
  const sinkX = -w * 0.24;
  if (withSink) {
    const sinkW = clamp(w * 0.26, 0.36, 0.58);
    const sinkD = clamp(d * 0.46, 0.28, 0.44);
    const sinkZ = -0.02;
    // Rim, dark basin, and drain.
    box(k, [sinkW, 0.014, sinkD], [sinkX, h + 0.006, sinkZ], 'metal', 0.014);
    box(k, [sinkW - 0.08, 0.04, sinkD - 0.08], [sinkX, h - 0.014, sinkZ], 'dark', 0.018);
    cyl(k, 0.032, 0.032, 0.012, [sinkX, h - 0.03, sinkZ], 'metal', undefined, 16);
    // Faucet.
    k.b.pipe({
      points: [
        [sinkX, h + 0.012, -d / 2 + 0.1],
        [sinkX, h + 0.24, -d / 2 + 0.1],
        [sinkX, h + 0.31, -d / 2 + 0.14],
        [sinkX, h + 0.29, -d / 2 + 0.23],
        [sinkX, h + 0.2, -d / 2 + 0.26],
      ],
      radius: 0.014,
      material: 'metal',
      flanges: false,
    });
    cyl(k, 0.03, 0.036, 0.035, [sinkX, h + 0.022, -d / 2 + 0.1], 'metal');
    for (const sx of [-1, 1]) {
      cyl(k, 0.018, 0.022, 0.035, [sinkX + sx * 0.11, h + 0.022, -d / 2 + 0.1], 'accent', undefined, 14);
      box(k, [0.07, 0.014, 0.018], [sinkX + sx * 0.11, h + 0.047, -d / 2 + 0.1], 'accent', 0.006, [0, sx * 25, 0]);
    }
  }
  // Glassware on the left or open counter.
  const glassX = withSink ? -w / 2 + 0.14 : -w * 0.24;
  const glassZ = 0.06;
  const vesselCount = 3;
  for (let index = 0; index < vesselCount; index += 1) {
    const r = 0.036 + index * 0.012;
    const hh = 0.11 + index * 0.045;
    const x = glassX + (withSink ? 0 : index * 0.12);
    const z = glassZ + (index % 2 === 0 ? -0.05 : 0.06);
    cyl(k, r, r, hh, [x, h + hh / 2 + 0.004, z], 'glass', undefined, 20, true);
    cyl(k, r, r, 0.008, [x, h + 0.008, z], 'glass', undefined, 20);
    torus(k, r, 0.004, [x, h + hh + 0.004, z], 'glass', [90, 0, 0]);
  }
};

const buildMachine: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const tower = variant === 'tower';
  const baseH = clamp(h * 0.085, 0.1, 0.16);
  const topH = tower ? clamp(h * 0.17, 0.18, 0.32) : clamp(h * 0.12, 0.14, 0.22);
  const bodyH = h - baseH - topH - 0.05;
  const bodyY = baseH + bodyH / 2;
  const bodyW = w - 0.1;
  const bodyD = d - 0.1;
  const frontZ = d / 2 - 0.05;
  // Plinth, feet, and leveling bolts.
  box(k, [w + 0.06, baseH, d + 0.06], [0, baseH / 2, 0], 'dark', 0.018);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * (w / 2 - 0.08);
      const z = sz * (d / 2 - 0.08);
      cyl(k, 0.055, 0.07, 0.03, [x, 0.015, z], 'metal');
      cyl(k, 0.02, 0.02, 0.05, [x, 0.04, z], 'accent', undefined, 10);
      fasteners(k, 'bolt', [[x + sx * 0.085, baseH * 0.6, z + sz * 0.085]], [sx, 0, sz], 0.014, 0.009);
    }
  }
  // Main enclosure.
  box(k, [bodyW, bodyH, bodyD], [0, bodyY, 0], 'dark', 0.024, undefined, 'housing');
  // Front access door with hinges, handle, and fasteners.
  const doorW = bodyW * 0.52;
  const doorH = bodyH * 0.7;
  const doorX = -bodyW * 0.16;
  const doorY = bodyY + bodyH * 0.06;
  k.b.panel({ center: [doorX, doorY, frontZ + 0.018], size: [doorW, doorH, 0.036], bevel: 0.01, inset: true, fasteners: true, material: 'accent', fastenerMaterial: 'metal' });
  for (const hy of [doorY - doorH * 0.3, doorY + doorH * 0.3]) {
    k.b.hinge({ position: [doorX - doorW / 2 - 0.005, hy, frontZ + 0.036], length: 0.15, radius: 0.013, material: 'metal' });
  }
  box(k, [0.05, 0.15, 0.035], [doorX + doorW / 2 - 0.06, doorY, frontZ + 0.048], 'metal', 0.012);
  // Ventilation grille on the right side of the front.
  box(k, [bodyW * 0.28, bodyH * 0.36, 0.012], [bodyW * 0.3, bodyY - bodyH * 0.17, frontZ + 0.005], 'dark', 0.006);
  k.b.vent({
    position: [bodyW * 0.3, bodyY - bodyH * 0.17, frontZ + 0.018],
    width: bodyW * 0.25,
    height: bodyH * 0.32,
    slats: clamp(Math.round(7 * k.detail), 5, 12),
    material: 'metal',
  });
  // Side service panels.
  for (const sx of [-1, 1]) {
    k.b.panel({
      center: [sx * (bodyW / 2 + 0.017), bodyY, 0],
      size: [bodyD * 0.7, bodyH * 0.62, 0.028],
      rotation: [0, 90, 0],
      bevel: 0.009,
      inset: true,
      fasteners: true,
      material: 'accent',
    });
  }
  // Upper drive housing with cooling fins.
  const topBaseY = baseH + bodyH;
  box(k, [bodyW * 0.9, topH, bodyD * 0.86], [0, topBaseY + topH / 2, 0], 'dark', 0.022);
  const motorR = clamp(topH * 0.34, 0.07, 0.2);
  const motorX = tower ? 0 : -bodyW * 0.22;
  cyl(k, motorR * 0.86, motorR, topH * 0.94, [motorX, topBaseY + topH * 0.5, 0], 'metal');
  cyl(k, motorR * 0.55, motorR * 0.62, 0.04, [motorX, topBaseY + topH + 0.018, 0], 'accent');
  const finCount = clamp(5 + k.q * 2, 5, 13);
  for (let index = 0; index < finCount; index += 1) {
    const y = topBaseY + topH * 0.2 + (index / Math.max(1, finCount - 1)) * topH * 0.62;
    torus(k, motorR * 1.06, 0.014, [motorX, y, 0], 'metal');
  }
  // Exhaust pipe and side coolant line.
  const pipeR = clamp(min3(w, h, d) * 0.035, 0.025, 0.06);
  k.b.pipe({
    points: [
      [motorX, topBaseY + topH * 0.75, 0.02],
      [motorX, h + 0.12, 0.02],
      [motorX, h + 0.18, 0.12],
      [w * 0.18, h + 0.18, 0.12],
      [w * 0.24, h + 0.12, 0.12],
      [w * 0.24, h + 0.04, 0.12],
    ],
    radius: pipeR,
    material: 'metal',
    flanges: true,
    flangeMaterial: 'accent',
  });
  // Control console with screen, buttons, and gauges.
  const consoleY = bodyY + bodyH * 0.2;
  const consoleX = bodyW * 0.26;
  box(k, [bodyW * 0.34, 0.22, 0.045], [consoleX, consoleY, frontZ + 0.035], 'dark', 0.013, [8, 0, 0]);
  box(k, [bodyW * 0.24, 0.13, 0.014], [consoleX, consoleY + 0.015, frontZ + 0.062], 'emissive', 0.008, [8, 0, 0]);
  const buttonY = consoleY - 0.115;
  for (let index = 0; index < 4; index += 1) {
    const bx = consoleX - bodyW * 0.12 + (index / 3) * bodyW * 0.24;
    cyl(k, 0.018, 0.018, 0.016, [bx, buttonY, frontZ + 0.038], index === 3 ? 'emissive' : 'accent', [90, 0, 0], 14);
  }
  // Gauge with bezel, glass, and needle.
  const gaugeX = -bodyW * 0.11;
  const gaugeY = bodyY + bodyH * 0.18;
  const gaugeZ = frontZ + 0.028;
  torus(k, 0.06, 0.012, [gaugeX, gaugeY, gaugeZ], 'metal', [0, 0, 0]);
  cyl(k, 0.056, 0.056, 0.01, [gaugeX, gaugeY, gaugeZ - 0.004], 'plastic', [90, 0, 0]);
  cyl(k, 0.054, 0.054, 0.006, [gaugeX, gaugeY, gaugeZ + 0.011], 'glass', [90, 0, 0], 20);
  box(k, [0.008, 0.042, 0.006], [gaugeX + 0.012, gaugeY + 0.008, gaugeZ + 0.018], 'emissive', 0.002, [0, 0, -32]);
  // Drive wheel on the right side.
  const wheelX = bodyW / 2 + 0.055;
  torus(k, clamp(bodyH * 0.18, 0.12, 0.24), 0.028, [wheelX, bodyY - bodyH * 0.12, 0], 'metal', [0, 0, 90]);
  cyl(k, 0.045, 0.045, 0.065, [wheelX, bodyY - bodyH * 0.12, 0], 'accent', [0, 0, 90]);
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI;
    box(k, [0.022, clamp(bodyH * 0.32, 0.2, 0.42), 0.018], [wheelX + 0.008, bodyY - bodyH * 0.12, 0], 'dark', 0.007, [(angle * 180) / Math.PI, 0, 0]);
  }
  // Side junction box and cable run on the left.
  box(k, [0.06, 0.3, 0.24], [-(bodyW / 2 + 0.045), bodyY + bodyH * 0.08, 0.04], 'accent', 0.012);
  k.b.fasteners({
    kind: 'screw',
    positions: [
      [-(bodyW / 2 + 0.077), bodyY + bodyH * 0.08 + 0.12, 0.04],
      [-(bodyW / 2 + 0.077), bodyY + bodyH * 0.08 - 0.12, 0.04],
    ],
    normal: [-1, 0, 0],
    radius: 0.011,
    height: 0.007,
    material: 'metal',
  });
  if (tower) {
    // Coolant reservoir on the rear of the top housing.
    const tankX = bodyW * 0.22;
    cyl(k, 0.13, 0.13, topH * 1.35, [tankX, topBaseY + topH * 0.75, -bodyD * 0.12], 'metal');
    cyl(k, 0.06, 0.085, 0.05, [tankX, topBaseY + topH * 1.44, -bodyD * 0.12], 'accent');
    k.b.pipe({
      points: [
        [tankX, topBaseY + topH * 0.2, -bodyD * 0.12],
        [tankX, topBaseY - 0.02, -bodyD * 0.12],
        [tankX - 0.18, topBaseY - 0.04, -bodyD * 0.12],
        [tankX - 0.24, topBaseY - 0.1, -bodyD * 0.12],
      ],
      radius: 0.02,
      material: 'metal',
      flanges: true,
      flangeMaterial: 'accent',
    });
    torus(k, 0.13, 0.018, [tankX, topBaseY + topH * 1.3, -bodyD * 0.12], 'dark');
  }
  fasteners(k, 'bolt', [
    [-bodyW / 2 + 0.04, baseH + bodyH - 0.06, frontZ + 0.012],
    [bodyW / 2 - 0.04, baseH + bodyH - 0.06, frontZ + 0.012],
  ], [0, 0, 1], 0.012, 0.008);
};

const buildServerRack: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const network = variant === 'network';
  const frame = 0.055;
  const legX = w / 2 - frame / 2;
  const legZ = d / 2 - frame / 2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(k, [frame, h, frame], [sx * legX, h / 2, sz * legZ], 'dark', 0.008);
      cyl(k, 0.04, 0.045, 0.035, [sx * legX, 0.0175, sz * legZ], 'metal', undefined, 14);
      fasteners(k, 'bolt', [[sx * legX, 0.06, sz * (legZ + frame / 2 + 0.006)]], [0, 0, sz], 0.012, 0.008);
    }
  }
  // Top and side panels.
  box(k, [w, 0.055, d], [0, h - 0.0275, 0], 'dark', 0.012);
  for (const sx of [-1, 1]) {
    k.b.panel({
      center: [sx * (w / 2 - 0.01), h / 2, 0],
      size: [d - 0.14, h - 0.2, 0.028],
      rotation: [0, 90, 0],
      bevel: 0.008,
      inset: true,
      fasteners: true,
      material: 'metal',
    });
  }
  k.b.vent({ position: [0, h + 0.002, 0], rotation: [-90, 0, 0], width: w * 0.7, height: d * 0.6, slats: 6, material: 'dark' });
  const bottomY = 0.075;
  const usableH = h - bottomY - 0.08;
  const unitH = 0.078;
  const pitch = 0.09;
  const count = clamp(Math.floor(usableH / pitch), 6, 14);
  const trayW = w - 0.14;
  const trayD = d - 0.14;
  for (let index = 0; index < count; index += 1) {
    const y = bottomY + unitH / 2 + index * pitch;
    const populated = !network || index % 2 === 0;
    // Chassis body and faceplate.
    box(k, [trayW, unitH * 0.86, trayD], [0, y, 0], 'dark', 0.007);
    box(k, [trayW, unitH * 0.86, 0.03], [0, y, d / 2 - 0.085], 'metal', 0.008);
    if (populated) {
      // Drive bays and ventilation slots.
      box(k, [trayW * 0.22, unitH * 0.56, 0.018], [-trayW * 0.3, y, d / 2 - 0.064], 'dark', 0.005);
      box(k, [trayW * 0.22, unitH * 0.56, 0.018], [-trayW * 0.04, y, d / 2 - 0.064], 'dark', 0.005);
      for (let slot = 0; slot < 4; slot += 1) {
        box(k, [trayW * 0.035, unitH * 0.52, 0.014], [trayW * 0.14 + slot * trayW * 0.05, y, d / 2 - 0.064], 'dark', 0.003);
      }
      // Status LEDs and release latches.
      const ledCount = 2 + (index % 3);
      for (let led = 0; led < ledCount; led += 1) {
        box(k, [0.018, 0.014, 0.012], [trayW * 0.36 + led * 0.028, y + unitH * 0.16, d / 2 - 0.06], led === 0 && index % 4 === 0 ? 'accent' : 'emissive', 0.004);
      }
      for (const sx of [-1, 1]) {
        box(k, [0.018, unitH * 0.46, 0.03], [sx * (trayW / 2 - 0.03), y, d / 2 - 0.058], 'accent', 0.005);
      }
    } else {
      // Patch panel with ports and cable loops.
      for (let port = 0; port < 8; port += 1) {
        box(k, [trayW * 0.07, unitH * 0.42, 0.016], [-trayW * 0.36 + port * trayW * 0.092, y, d / 2 - 0.064], 'dark', 0.004);
        if (port % 3 === 0) {
          box(k, [0.016, 0.014, 0.014], [-trayW * 0.36 + port * trayW * 0.092 + 0.018, y + unitH * 0.16, d / 2 - 0.058], 'emissive', 0.003);
        }
      }
      if (index % 4 === 1) {
        k.b.pipe({
          points: [
            [-trayW * 0.25, y - 0.02, d / 2 - 0.05],
            [-trayW * 0.28, y - 0.1, d / 2 - 0.015],
            [-trayW * 0.12, y - 0.15, d / 2 - 0.01],
            [trayW * 0.1, y - 0.13, d / 2 - 0.015],
            [trayW * 0.26, y - 0.04, d / 2 - 0.025],
          ],
          radius: 0.011,
          material: 'accent',
          flanges: false,
        });
      }
    }
  }
  // Vertical rail with cage-nut holes.
  for (const sx of [-1, 1]) {
    box(k, [0.03, usableH, 0.03], [sx * (trayW / 2 + 0.02), bottomY + usableH / 2, d / 2 - 0.07], 'accent', 0.006);
    for (let hole = 0; hole < count; hole += 3) {
      cyl(k, 0.008, 0.008, 0.008, [sx * (trayW / 2 + 0.02), bottomY + 0.1 + hole * pitch, d / 2 - 0.053], 'dark', [90, 0, 0], 10);
    }
  }
  // Rear cable bundle drops to the floor.
  k.b.pipe({
    points: [
      [w * 0.3, h * 0.8, -d / 2 + 0.02],
      [w * 0.36, h * 0.6, -d / 2 - 0.02],
      [w * 0.38, h * 0.25, -d / 2 - 0.02],
      [w * 0.38, 0.12, -d / 2 + 0.02],
      [w * 0.3, 0.04, -d / 2 + 0.06],
    ],
    radius: 0.018,
    material: 'dark',
    flanges: false,
  });
  k.b.pipe({
    points: [
      [w * 0.24, h * 0.82, -d / 2 + 0.02],
      [w * 0.2, h * 0.5, -d / 2 - 0.015],
      [w * 0.2, 0.15, -d / 2 + 0.0],
    ],
    radius: 0.013,
    material: 'accent',
    flanges: false,
  });
};

const buildConsole: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const industrial = variant === 'industrial';
  const baseH = 0.11;
  const baseW = w * 0.7;
  const baseD = d * 0.62;
  box(k, [baseW, baseH, baseD], [0, baseH / 2, 0], 'dark', 0.02);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      cyl(k, 0.04, 0.048, 0.025, [sx * (baseW / 2 - 0.07), 0.0125, sz * (baseD / 2 - 0.07)], 'metal');
      fasteners(k, 'bolt', [[sx * (baseW / 2 + 0.006), baseH * 0.55, sz * (baseD / 2 - 0.04)]], [sx, 0, 0], 0.012, 0.008);
    }
  }
  const colH = h * 0.55;
  box(k, [w * 0.38, colH, d * 0.38], [0, baseH + colH / 2, 0], 'dark', 0.02);
  k.b.panel({ center: [0, baseH + colH * 0.52, d * 0.19 + 0.018], size: [w * 0.25, colH * 0.55, 0.025], bevel: 0.008, inset: true, fasteners: true, material: 'accent' });
  box(k, [w * 0.3, 0.07, 0.04], [0, baseH + 0.1, d * 0.2], 'dark', 0.01);
  // Angled console deck.
  const tilt = -22;
  const deckT = 0.085;
  const deckCenter: Vec3 = [0, h - 0.33, 0.02];
  box(k, [w, deckT, d * 0.92], deckCenter, 'dark', 0.02, [tilt, 0, 0], 'console-deck');
  box(k, [w - 0.06, 0.04, d * 0.86], [deckCenter[0], deckCenter[1] - 0.07, deckCenter[2] - 0.01], 'metal', 0.012, [tilt, 0, 0]);
  // Helper to map points on the tilted deck plane.
  const rad = (tilt * Math.PI) / 180;
  const onDeck = (lx: number, ly: number, lz: number): Vec3 => [
    deckCenter[0] + lx,
    deckCenter[1] + ly * Math.cos(rad) - lz * Math.sin(rad),
    deckCenter[2] + ly * Math.sin(rad) + lz * Math.cos(rad),
  ];
  const deckRot: Vec3 = [tilt, 0, 0];
  const screenCount = industrial ? 1 : 2;
  const screenW = screenCount === 2 ? w * 0.34 : w * 0.52;
  for (let index = 0; index < screenCount; index += 1) {
    const x = screenCount === 2 ? (index === 0 ? -w * 0.21 : w * 0.21) : -w * 0.12;
    const z = 0.06;
    box(k, [screenW, 0.012, d * 0.2], onDeck(x, deckT / 2 + 0.006, z), 'dark', 0.009, deckRot);
    const screenCenter = onDeck(x, deckT / 2 + 0.02, z);
    box(k, [screenW - 0.04, 0.012, d * 0.16], screenCenter, 'emissive', 0.008, deckRot);
    box(k, [screenW * 0.34, 0.014, 0.022], onDeck(x - screenW * 0.2, deckT / 2 + 0.03, z - d * 0.04), 'accent', 0.006, deckRot);
    box(k, [screenW * 0.22, 0.014, 0.018], onDeck(x + screenW * 0.1, deckT / 2 + 0.03, z + d * 0.05), 'glass', 0.006, deckRot);
    box(k, [screenW * 0.12, 0.014, 0.014], onDeck(x + screenW * 0.24, deckT / 2 + 0.03, z), 'accent', 0.005, deckRot);
  }
  // Front strip of buttons, switches, and knobs.
  const controlZ = -d * 0.33;
  const controlY = deckT / 2 + 0.012;
  const buttonCount = clamp(Math.round((industrial ? 8 : 6) * k.detail), 6, 12);
  for (let index = 0; index < buttonCount; index += 1) {
    const t = (index + 0.5) / buttonCount;
    const x = -w * 0.4 + t * w * 0.8;
    if (index % 3 === 2 && industrial) {
      // Toggle lever.
      box(k, [0.024, 0.05, 0.024], onDeck(x, controlY + 0.025, controlZ), 'metal', 0.007, [tilt - 20, 0, 0]);
      cyl(k, 0.018, 0.022, 0.03, onDeck(x, controlY + 0.01, controlZ), 'dark', deckRot, 12);
    } else {
      cyl(k, 0.026, 0.03, 0.022, onDeck(x, controlY + 0.005, controlZ), index % 4 === 0 ? 'emissive' : 'accent', deckRot, 16);
    }
  }
  // Side handles and warning light.
  for (const sx of [-1, 1]) {
    barHandle(k, [sx * (w / 2 + 0.035), deckCenter[1] - 0.02, 0], d * 0.2, 'metal', 'x');
  }
  const lampX = w * 0.32;
  const lampBase = onDeck(lampX, deckT / 2 + 0.02, -0.02);
  cyl(k, 0.055, 0.065, 0.04, lampBase, 'dark', deckRot, 20);
  k.b.add({
    shape: 'sphere',
    radius: 0.045,
    widthSegments: 20,
    heightSegments: 12,
    material: 'emissive',
    position: onDeck(lampX, deckT / 2 + 0.065, -0.02),
  });
  // Footrest and cable trunk.
  box(k, [w * 0.6, 0.035, 0.14], [0, 0.05, d / 2 - 0.02], 'metal', 0.012);
  for (const sx of [-1, 1]) {
    k.b.pipe({
      points: [
        [sx * w * 0.12, baseH * 0.5, -baseD / 2 + 0.02],
        [sx * w * 0.12, 0.04, -baseD / 2 - 0.12],
        [sx * w * 0.2, 0.025, -baseD / 2 - 0.28],
      ],
      radius: 0.02,
      material: 'dark',
      flanges: false,
    });
  }
};

const buildCrate: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const reinforced = variant !== 'light';
  const innerW = w - 0.05;
  const innerH = h - 0.045;
  const innerD = d - 0.05;
  box(k, [innerW, innerH, innerD], [0, innerH / 2 + 0.02, 0], 'wood', 0.012);
  const boardT = 0.028;
  const gap = 0.012;
  const sideBoards = clamp(Math.round(3 * clamp(k.detail, 0.75, 1.4)), 2, 5);
  const boardH = (innerH - gap * (sideBoards - 1)) / sideBoards;
  for (let index = 0; index < sideBoards; index += 1) {
    const y = 0.02 + boardH / 2 + index * (boardH + gap);
    for (const sz of [-1, 1]) {
      box(k, [w, boardH, boardT], [0, y, sz * (d / 2 - boardT / 2)], 'wood', 0.007, undefined, 'crate-front');
    }
    for (const sx of [-1, 1]) {
      box(k, [boardT, boardH, d - boardT * 2 - 0.006], [sx * (w / 2 - boardT / 2), y, 0], 'wood', 0.007);
    }
  }
  // Lid boards run across the depth.
  const lidBoards = clamp(Math.round(4 * clamp(k.detail, 0.75, 1.4)), 3, 6);
  const lidW = (w - gap * (lidBoards - 1)) / lidBoards;
  for (let index = 0; index < lidBoards; index += 1) {
    const x = -w / 2 + lidW / 2 + index * (lidW + gap);
    box(k, [lidW, boardT + 0.004, d], [x, h - boardT / 2, 0], 'wood', 0.007);
  }
  // Bottom skids.
  for (const sz of [-1, 1]) {
    box(k, [w - 0.1, 0.04, 0.075], [0, 0.02, sz * (d / 2 - 0.11)], 'dark', 0.008);
  }
  // Steel corner straps and rivets.
  const strapT = 0.012;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * (w / 2 - 0.012);
      const z = sz * (d / 2 - 0.012);
      box(k, [0.085, h, strapT], [sx * (w / 2 - 0.045), h / 2, z], 'metal', 0.005);
      box(k, [strapT, h, 0.085], [x, h / 2, sz * (d / 2 - 0.045)], 'metal', 0.005);
      const rivets: Vec3[] = [
        [sx * (w / 2 - 0.01), 0.07, z + sz * 0.02],
        [sx * (w / 2 - 0.01), h * 0.5, z + sz * 0.02],
        [sx * (w / 2 - 0.01), h - 0.07, z + sz * 0.02],
      ];
      fasteners(k, 'rivet', rivets, [sx, 0, 0], 0.011, 0.007);
      fasteners(k, 'rivet', [
        [x + sx * 0.02, 0.07, sz * (d / 2 - 0.01)],
        [x + sx * 0.02, h - 0.07, sz * (d / 2 - 0.01)],
      ], [0, 0, sz], 0.011, 0.007);
    }
  }
  // Front latch plates.
  for (const sx of [-1, 1]) {
    const x = sx * w * 0.26;
    box(k, [0.08, 0.13, 0.022], [x, h - 0.12, d / 2 + 0.012], 'metal', 0.007);
    box(k, [0.05, 0.055, 0.03], [x, h - 0.145, d / 2 + 0.026], 'accent', 0.008);
    fasteners(k, 'rivet', [[x - 0.02, h - 0.075, d / 2 + 0.024], [x + 0.02, h - 0.075, d / 2 + 0.024]], [0, 0, 1], 0.008, 0.005);
  }
  // Side handles and rear hinges.
  for (const sx of [-1, 1]) {
    box(k, [0.024, 0.16, 0.19], [sx * (w / 2 + 0.01), h * 0.58, 0], 'metal', 0.008);
    box(k, [0.04, 0.032, 0.13], [sx * (w / 2 + 0.04), h * 0.58, 0], 'dark', 0.011);
  }
  for (const sx of [-1, 1]) {
    k.b.hinge({ position: [sx * w * 0.24, h - 0.075, -d / 2 - 0.012], rotation: [0, 180, 0], length: 0.12, radius: 0.012, material: 'metal' });
  }
  // Stencil plate on the front.
  box(k, [w * 0.28, w * 0.14, 0.012], [0, h * 0.48, d / 2 + 0.016], 'accent', 0.006);
  box(k, [w * 0.18, 0.022, 0.01], [0, h * 0.48, d / 2 + 0.024], 'dark', 0.004);
  if (reinforced) {
    for (const sz of [-1, 1]) {
      k.b.brace({ from: [-w * 0.38, 0.08, sz * (d / 2 + 0.026)], to: [w * 0.38, h - 0.1, sz * (d / 2 + 0.026)], width: 0.035, depth: 0.016, material: 'dark' });
    }
  }
};

const buildPipeRun: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const single = variant === 'single';
  const skidY = 0.06;
  // Skid frame and support frames.
  for (const sz of [-1, 1]) {
    box(k, [w, 0.07, 0.07], [0, skidY, sz * d * 0.3], 'dark', 0.01);
    for (const sx of [-1, 1]) {
      box(k, [0.055, 0.06, 0.075], [sx * w * 0.4, 0.03, sz * d * 0.3], 'metal', 0.008);
    }
  }
  const postX = w * 0.32;
  for (const sx of [-1, 1]) {
    box(k, [0.065, h * 0.82, 0.065], [sx * postX, skidY + h * 0.41, -d * 0.16], 'dark', 0.01);
    box(k, [0.2, 0.035, 0.15], [sx * postX, 0.0175, -d * 0.16 + 0.1], 'metal', 0.01);
    fasteners(k, 'bolt', [
      [sx * postX, skidY + 0.35, -d * 0.16 + 0.04],
      [sx * postX, skidY + h * 0.62, -d * 0.16 + 0.04],
    ], [0, 0, 1], 0.014, 0.009);
  }
  box(k, [postX * 2, 0.06, 0.06], [0, skidY + h * 0.84, -d * 0.16], 'dark', 0.009);
  // Main feed pipe with sweeping path.
  const rMain = clamp(Math.min(w, h) * 0.045, 0.03, 0.075);
  const mainY = skidY + h * 0.62;
  k.b.pipe({
    points: [
      [-w * 0.34, 0.06, 0.02],
      [-w * 0.34, h * 0.32, 0.02],
      [-w * 0.29, mainY - 0.05, 0.02],
      [-w * 0.16, mainY, 0.02],
      [w * 0.14, mainY, 0.02],
      [w * 0.28, mainY - 0.03, 0.02],
      [w * 0.34, h * 0.36, 0.02],
      [w * 0.34, 0.06, 0.02],
    ],
    radius: rMain,
    material: 'metal',
    flanges: true,
    flangeMaterial: 'accent',
  });
  if (!single) {
    const secondY = mainY - 0.2;
    k.b.pipe({
      points: [
        [-w * 0.34, h * 0.2, 0.16],
        [-w * 0.34, secondY - 0.04, 0.16],
        [-w * 0.27, secondY, 0.16],
        [w * 0.2, secondY, 0.16],
        [w * 0.34, secondY + 0.04, 0.16],
        [w * 0.34, h * 0.22, 0.16],
      ],
      radius: rMain * 0.68,
      material: 'metal',
      flanges: true,
      flangeMaterial: 'accent',
    });
    // Crossover link and clamp brackets.
    k.b.pipe({
      points: [
        [-w * 0.14, mainY, 0.02],
        [-w * 0.14, mainY - 0.05, 0.09],
        [-w * 0.14, secondY + 0.06, 0.15],
        [-w * 0.14, secondY, 0.16],
      ],
      radius: rMain * 0.42,
      material: 'accent',
      flanges: false,
    });
    for (const x of [-w * 0.27, w * 0.2]) {
      box(k, [0.045, 0.04, 0.26], [x, mainY, 0.09], 'dark', 0.008);
      fasteners(k, 'bolt', [[x - 0.06, mainY, 0.215], [x + 0.06, mainY, 0.215]], [0, 0, 1], 0.012, 0.008);
    }
  }
  // Valve assembly: body, stem, handwheel, and gauge.
  const valveX = single ? w * 0.08 : -w * 0.02;
  cyl(k, rMain * 1.5, rMain * 1.5, rMain * 3.2, [valveX, mainY, 0.02], 'dark', [0, 0, 90], 20);
  cyl(k, rMain * 0.75, rMain * 0.9, rMain * 2.6, [valveX, mainY + rMain * 1.9, 0.02], 'accent', undefined, 16);
  torus(k, rMain * 2.1, rMain * 0.36, [valveX, mainY + rMain * 3.7, 0.02], 'accent', [90, 0, 0]);
  for (let spoke = 0; spoke < 4; spoke += 1) {
    const angle = (spoke / 4) * Math.PI * 2;
    box(k, [rMain * 3.8, rMain * 0.22, rMain * 0.3], [valveX, mainY + rMain * 3.7, 0.02], 'accent', 0.005, [0, 0, (angle * 180) / Math.PI]);
  }
  // Gauge dial facing the viewer on the right support.
  const gaugeX = w * 0.24;
  const gaugeY = mainY + 0.14;
  cyl(k, rMain * 1.7, rMain * 1.7, 0.055, [gaugeX, gaugeY, 0.06], 'dark', [90, 0, 0], 24);
  cyl(k, rMain * 1.42, rMain * 1.42, 0.012, [gaugeX, gaugeY, 0.094], 'plastic', [90, 0, 0], 24);
  cyl(k, rMain * 1.36, rMain * 1.36, 0.01, [gaugeX, gaugeY, 0.104], 'glass', [90, 0, 0], 24);
  box(k, [0.012, rMain * 1.1, 0.006], [gaugeX + rMain * 0.32, gaugeY + rMain * 0.24, 0.112], 'emissive', 0.002, [0, 0, -38]);
  k.b.pipe({ points: [[gaugeX, gaugeY, 0.06], [gaugeX, gaugeY - 0.04, 0.06], [gaugeX, mainY + rMain * 1.5, 0.04]], radius: rMain * 0.22, material: 'metal', flanges: false });
  fasteners(k, 'bolt', [
    [-postX - 0.045, skidY + h * 0.84, -d * 0.16],
    [postX + 0.045, skidY + h * 0.84, -d * 0.16],
  ], [-1, 0, 0], 0.013, 0.009);
};

// ---------------------------------------------------------------------------
// Windows, vehicles, and electronics
// ---------------------------------------------------------------------------

const buildWindow: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const sliding = variant === 'sliding';
  const frame = clamp(Math.min(w, h) * 0.07, 0.05, 0.1);
  const frameDepth = Math.max(d, 0.06);
  const innerW = Math.max(0.1, w - frame * 2);
  const innerH = Math.max(0.1, h - frame * 2);
  const midY = h / 2;
  // Outer frame, wall casing, head, bottom rail, and sill ledge.
  for (const sx of [-1, 1]) {
    box(k, [frame, h, frameDepth], [sx * (w / 2 - frame / 2), midY, 0], 'wood', 0.012, undefined, 'jamb');
    box(k, [frame * 0.5, h, 0.024], [sx * (w / 2 + frame * 0.12), midY, frameDepth / 2 - 0.012], 'dark', 0.006, undefined, 'casing');
  }
  box(k, [w, frame, frameDepth], [0, h - frame / 2, 0], 'wood', 0.012, undefined, 'head');
  box(k, [w * 0.94, frame, frameDepth], [0, frame / 2, 0], 'wood', 0.012, undefined, 'bottom-rail');
  box(k, [w + frame * 0.5, frame * 0.55, frameDepth + 0.08], [0, frame * 0.3, 0.035], 'dark', 0.012, undefined, 'sill');
  box(k, [w + frame * 0.5, frame * 0.5, 0.024], [0, h - frame * 0.25, frameDepth / 2 - 0.012], 'dark', 0.006, undefined, 'casing-head');
  if (sliding) {
    // Twin overlapping sashes on bottom and top tracks.
    box(k, [innerW, 0.035, frameDepth * 0.72], [0, frame + 0.02, 0], 'dark', 0.006, undefined, 'track');
    box(k, [innerW, 0.02, frameDepth * 0.2], [0, frame + 0.045, 0], 'metal', 0.005, undefined, 'guide');
    box(k, [innerW, frame * 0.5, frameDepth * 0.62], [0, h - frame * 1.25, 0], 'dark', 0.008, undefined, 'head-track');
    for (const sx of [-1, 1]) {
      const sashW = innerW * 0.54;
      const sashH = innerH - frame * 0.4;
      const cx = sx * (innerW * 0.25 + frame * 0.1);
      const cz = sx * (frameDepth * 0.12);
      const rail = frame * 0.45;
      box(k, [sashW, rail, 0.034], [cx, midY + sashH / 2 - rail / 2, cz], 'metal', 0.008, undefined, 'sash-top');
      box(k, [sashW, rail, 0.034], [cx, midY - sashH / 2 + rail / 2, cz], 'metal', 0.008, undefined, 'sash-bottom');
      for (const lx of [-1, 1]) {
        box(k, [rail, sashH, 0.034], [cx + lx * (sashW / 2 - rail / 2), midY, cz], 'metal', 0.008, undefined, 'sash-stile');
      }
      box(k, [Math.max(0.02, sashW - rail * 1.6), Math.max(0.02, sashH - rail * 1.6), 0.012], [cx, midY, cz], 'glass', 0.004, undefined, 'sash-glass');
      box(k, [0.02, clamp(h * 0.07, 0.08, 0.16), 0.024], [cx + sx * (sashW / 2 - rail * 1.4), midY, cz + frameDepth * 0.14], 'dark', 0.007, undefined, 'sash-pull');
      fasteners(k, 'screw', [
        [cx - sashW / 2 + 0.05, midY + sashH / 2 - 0.028, cz + 0.02],
        [cx + sashW / 2 - 0.05, midY + sashH / 2 - 0.028, cz + 0.02],
      ], [0, 0, 1], 0.008, 0.005, 'metal');
    }
    box(k, [0.03, 0.1, 0.02], [innerW * 0.08, midY, frameDepth * 0.26], 'metal', 0.007, undefined, 'latch');
  } else {
    // Fixed central mullion, transom, and two casement sashes with hinges and a lever handle.
    box(k, [frame * 0.8, innerH, frameDepth * 0.82], [0, midY, 0], 'wood', 0.012, undefined, 'mullion');
    box(k, [innerW, frame * 0.55, frameDepth * 0.62], [0, midY, 0], 'wood', 0.01, undefined, 'transom');
    for (const sx of [-1, 1]) {
      const paneW = Math.max(0.05, innerW / 2 - frame * 0.7);
      const paneH = Math.max(0.05, innerH - frame * 0.7);
      const cx = sx * (innerW / 4 + frame * 0.2);
      box(k, [paneW, paneH, 0.012], [cx, midY, 0], 'glass', 0.004, undefined, 'pane');
      box(k, [0.016, paneH, 0.03], [cx + sx * (paneW / 2 + frame * 0.28), midY, 0], 'wood', 0.008, undefined, 'sash-stile');
      box(k, [paneW, 0.016, 0.03], [cx, midY + paneH / 2 + frame * 0.28, 0], 'wood', 0.008, undefined, 'sash-rail');
      box(k, [paneW, 0.016, 0.03], [cx, midY - paneH / 2 - frame * 0.28, 0], 'wood', 0.008, undefined, 'sash-rail');
      for (const hy of [h * 0.26, h * 0.72]) {
        k.b.hinge({
          position: [sx * (w / 2 - frame * 0.15), hy, frameDepth / 2 + 0.008],
          rotation: [0, sx > 0 ? 0 : 180, 0],
          length: clamp(h * 0.09, 0.08, 0.18),
          radius: 0.012,
          material: 'metal',
        });
      }
      fasteners(k, 'screw', [
        [cx - paneW / 2 + 0.045, midY + paneH / 2 + frame * 0.28, 0.022],
        [cx + paneW / 2 - 0.045, midY + paneH / 2 + frame * 0.28, 0.022],
      ], [0, 0, 1], 0.008, 0.005, 'metal');
    }
    box(k, [0.028, 0.11, 0.016], [0.015, midY, frameDepth / 2 + 0.012], 'metal', 0.007, undefined, 'escutcheon');
    box(k, [0.13, 0.02, 0.026], [0.075, midY + 0.03, frameDepth / 2 + 0.034], 'metal', 0.008, undefined, 'lever');
    fasteners(k, 'screw', [
      [-w / 2 + frame * 0.5, frame * 0.75, frameDepth / 2 + 0.004],
      [w / 2 - frame * 0.5, frame * 0.75, frameDepth / 2 + 0.004],
      [-w / 2 + frame * 0.5, h - frame * 0.75, frameDepth / 2 + 0.004],
      [w / 2 - frame * 0.5, h - frame * 0.75, frameDepth / 2 + 0.004],
    ], [0, 0, 1], 0.011, 0.007, 'metal');
  }
};

const buildVehicle: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const pickup = variant === 'pickup';
  const wheelR = clamp(h * 0.2, 0.24, 0.4);
  const wheelW = clamp(d * 0.13, 0.14, 0.28);
  const wheelX = w / 2 - wheelW * 0.6;
  const axleZ = d * 0.3;
  const bodyBottom = wheelR * 0.92;
  const lowerH = pickup ? clamp(h * 0.3, 0.3, 0.6) : clamp(h * 0.36, 0.35, 0.72);
  const baseTop = bodyBottom + lowerH;
  const cabH = Math.max(0.2, h - baseTop - 0.045);
  const cabW = w * 0.92;

  // Chassis, body tub, bumpers, and skid plates.
  box(k, [w * 0.82, wheelR * 0.42, d * 0.92], [0, wheelR * 0.86, 0], 'dark', 0.02, undefined, 'chassis');
  box(k, [w * 0.9, lowerH, d * 0.98], [0, bodyBottom + lowerH / 2, 0], 'accent', 0.05, undefined, 'body');
  for (const sz of [-1, 1]) {
    const z = sz * (d / 2 + 0.015);
    box(k, [w * 0.94, Math.max(0.06, lowerH * 0.22), 0.1], [0, bodyBottom + lowerH * 0.2, z], 'plastic', 0.02, undefined, sz > 0 ? 'bumper-front' : 'bumper-rear');
    box(k, [w * 0.6, Math.max(0.04, lowerH * 0.12), 0.07], [0, bodyBottom + lowerH * 0.08, z + sz * 0.05], 'dark', 0.015, undefined, 'skid-plate');
  }
  // Grille, headlights, and taillights.
  k.b.vent({ position: [0, bodyBottom + lowerH * 0.58, d / 2 + 0.008], width: Math.max(0.1, w * 0.4), height: Math.max(0.06, lowerH * 0.3), slats: 6, material: 'dark' });
  for (const sx of [-1, 1]) {
    const lampY = bodyBottom + lowerH * 0.64;
    box(k, [w * 0.14, Math.max(0.05, lowerH * 0.2), 0.035], [sx * w * 0.34, lampY, d / 2 + 0.004], 'dark', 0.015, undefined, 'lamp-bezel');
    box(k, [w * 0.1, Math.max(0.035, lowerH * 0.13), 0.024], [sx * w * 0.34, lampY, d / 2 + 0.026], 'emissive', 0.01, undefined, 'headlight');
    box(k, [w * 0.11, Math.max(0.03, lowerH * 0.1), 0.024], [sx * w * 0.36, lampY + 0.02, -d / 2 - 0.004], 'emissive', 0.008, undefined, 'taillight');
  }

  if (pickup) {
    // Pickup cab with roof panel, glass, and interior seats.
    const cabLen = Math.max(0.5, d * 0.32);
    const cabZ = d * 0.15;
    box(k, [cabW, cabH, cabLen], [0, baseTop + cabH / 2, cabZ], 'accent', 0.045, undefined, 'cab');
    k.b.panel({
      center: [0, baseTop + cabH + 0.012, cabZ],
      size: [cabW * 0.86, cabLen * 0.8, 0.03],
      rotation: [-90, 0, 0],
      bevel: 0.012,
      inset: true,
      fasteners: false,
      material: 'accent',
    });
    box(k, [cabW * 0.78, cabH * 0.42, 0.03], [0, baseTop + cabH * 0.6, cabZ + cabLen / 2 + 0.012], 'glass', 0.012, [-14, 0, 0], 'windshield');
    box(k, [cabW * 0.7, cabH * 0.36, 0.03], [0, baseTop + cabH * 0.62, cabZ - cabLen / 2 - 0.012], 'glass', 0.01, undefined, 'rear-glass');
    for (const sx of [-1, 1]) {
      box(k, [0.025, cabH * 0.38, cabLen * 0.52], [sx * (cabW / 2 + 0.004), baseTop + cabH * 0.6, cabZ], 'glass', 0.012, undefined, 'side-glass');
      box(k, [0.03, 0.03, cabLen * 0.68], [sx * (cabW / 2 + 0.018), baseTop + cabH * 0.42, cabZ], 'dark', 0.01, undefined, 'belt-trim');
      box(k, [cabW * 0.28, cabH * 0.34, cabLen * 0.3], [sx * cabW * 0.22, baseTop + cabH * 0.32, cabZ - cabLen * 0.12], 'leather', 0.04, undefined, 'seat');
      box(k, [cabW * 0.28, cabH * 0.3, cabLen * 0.1], [sx * cabW * 0.22, baseTop + cabH * 0.58, cabZ - cabLen * 0.3], 'leather', 0.035, undefined, 'seat-back');
      box(k, [0.02, 0.02, cabLen * 0.24], [sx * (cabW / 2 + 0.02), baseTop + cabH * 0.44, cabZ + cabLen * 0.24], 'metal', 0.008, undefined, 'door-handle');
    }
    box(k, [cabW * 0.8, cabH * 0.14, 0.08], [0, baseTop + cabH * 0.34, cabZ + cabLen * 0.42], 'dark', 0.02, undefined, 'dashboard');
    // Open cargo bed with side walls, tailgate panel, handle, and ribs.
    const bedLen = Math.max(0.5, d * 0.44);
    const bedZ = -d * 0.25;
    const bedWallH = Math.max(0.22, cabH * 0.62);
    box(k, [w * 0.86, 0.06, bedLen], [0, baseTop + 0.035, bedZ], 'dark', 0.012, undefined, 'bed-floor');
    box(k, [w * 0.86, 0.055, 0.05], [0, baseTop + bedWallH, bedZ + bedLen / 2 + 0.02], 'accent', 0.012, undefined, 'bed-front');
    for (const sx of [-1, 1]) {
      box(k, [0.065, bedWallH, bedLen], [sx * (w * 0.43 - 0.033), baseTop + bedWallH / 2, bedZ], 'accent', 0.016, undefined, 'bed-side');
      box(k, [0.09, 0.035, bedLen], [sx * (w * 0.43 - 0.033), baseTop + bedWallH + 0.012, bedZ], 'dark', 0.01, undefined, 'bed-rail');
    }
    k.b.panel({
      center: [0, baseTop + bedWallH / 2, bedZ - bedLen / 2 - 0.02],
      size: [w * 0.8, bedWallH * 0.8, 0.025],
      rotation: [0, 180, 0],
      bevel: 0.01,
      inset: true,
      fasteners: false,
      material: 'accent',
    });
    box(k, [0.16, 0.035, 0.035], [0, baseTop + bedWallH * 0.86, bedZ - bedLen / 2 - 0.045], 'metal', 0.008, undefined, 'tailgate-handle');
    for (let index = 0; index < 4; index += 1) {
      box(k, [w * 0.72, 0.016, 0.045], [0, baseTop + 0.075, bedZ - bedLen * 0.3 + index * bedLen * 0.2], 'dark', 0.006, undefined, 'bed-rib');
    }
  } else {
    // Van body with tall cargo box, sliding side panels, roof rack, and rear doors.
    const bodyLen = Math.max(0.8, d * 0.88);
    const bodyZ = -d * 0.03;
    box(k, [cabW, cabH, bodyLen], [0, baseTop + cabH / 2, bodyZ], 'accent', 0.05, undefined, 'van-box');
    box(k, [cabW * 0.82, cabH * 0.42, 0.035], [0, baseTop + cabH * 0.58, bodyZ + bodyLen / 2 + 0.018], 'glass', 0.014, [-16, 0, 0], 'windshield');
    for (const sx of [-1, 1]) {
      box(k, [0.025, cabH * 0.36, bodyLen * 0.22], [sx * (cabW / 2 + 0.004), baseTop + cabH * 0.6, bodyZ + bodyLen * 0.32], 'glass', 0.012, undefined, 'cab-glass');
      box(k, [0.025, cabH * 0.3, bodyLen * 0.16], [sx * (cabW / 2 + 0.004), baseTop + cabH * 0.6, bodyZ - bodyLen * 0.06], 'glass', 0.012, undefined, 'cargo-glass');
      k.b.panel({
        center: [sx * (cabW / 2 + 0.016), baseTop + cabH * 0.46, bodyZ + bodyLen * 0.06],
        size: [bodyLen * 0.34, cabH * 0.72, 0.022],
        rotation: [0, sx * 90, 0],
        bevel: 0.01,
        inset: true,
        fasteners: false,
        material: 'accent',
      });
      box(k, [0.025, 0.025, bodyLen * 0.3], [sx * (cabW / 2 + 0.03), baseTop + cabH * 0.46, bodyZ + bodyLen * 0.06], 'metal', 0.008, undefined, 'door-track');
      box(k, [0.026, 0.04, 0.14], [sx * (cabW / 2 + 0.032), baseTop + cabH * 0.5, bodyZ + bodyLen * 0.16], 'dark', 0.008, undefined, 'door-handle');
    }
    const roofY = baseTop + cabH + 0.015;
    for (const sx of [-1, 1]) {
      box(k, [0.045, 0.03, bodyLen * 0.7], [sx * cabW * 0.32, roofY, bodyZ - bodyLen * 0.08], 'metal', 0.01, undefined, 'rack-rail');
      for (const sz of [-1, 1]) {
        box(k, [0.04, 0.05, 0.04], [sx * cabW * 0.32, baseTop + cabH + 0.005, bodyZ - bodyLen * 0.08 + sz * bodyLen * 0.3], 'dark', 0.01, undefined, 'rack-foot');
      }
    }
    for (let index = 0; index < 4; index += 1) {
      box(k, [cabW * 0.68, 0.028, 0.04], [0, roofY + 0.004, bodyZ - bodyLen * 0.34 + index * bodyLen * 0.18], 'metal', 0.008, undefined, 'rack-bar');
    }
    box(k, [cabW * 0.9, cabH * 0.86, 0.03], [0, baseTop + cabH * 0.5, bodyZ - bodyLen / 2 - 0.016], 'accent', 0.012, undefined, 'rear-door');
    for (const sx of [-1, 1]) {
      box(k, [cabW * 0.34, cabH * 0.34, 0.018], [sx * cabW * 0.22, baseTop + cabH * 0.66, bodyZ - bodyLen / 2 - 0.036], 'glass', 0.008, undefined, 'rear-glass');
      box(k, [0.025, 0.12, 0.026], [sx * cabW * 0.04, baseTop + cabH * 0.46, bodyZ - bodyLen / 2 - 0.038], 'metal', 0.007, undefined, 'rear-handle');
      k.b.hinge({
        position: [sx * cabW * 0.45, baseTop + cabH * 0.78, bodyZ - bodyLen / 2 - 0.036],
        rotation: [0, 180, 0],
        length: clamp(cabH * 0.16, 0.1, 0.22),
        radius: 0.013,
        material: 'metal',
      });
      box(k, [cabW * 0.26, cabH * 0.3, bodyLen * 0.1], [sx * cabW * 0.22, baseTop + cabH * 0.32, bodyZ + bodyLen * 0.34], 'leather', 0.04, undefined, 'seat');
      box(k, [cabW * 0.26, cabH * 0.3, bodyLen * 0.06], [sx * cabW * 0.22, baseTop + cabH * 0.56, bodyZ + bodyLen * 0.28], 'leather', 0.035, undefined, 'seat-back');
    }
    box(k, [cabW * 0.8, cabH * 0.12, 0.08], [0, baseTop + cabH * 0.34, bodyZ + bodyLen * 0.42], 'dark', 0.02, undefined, 'dashboard');
  }

  // Four wheels with rims, hub caps, and lug bolts.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * wheelX;
      const z = sz * axleZ;
      cyl(k, wheelR, wheelR, wheelW, [x, wheelR, z], 'dark', [0, 0, 90], 20, false);
      cyl(k, wheelR * 0.62, wheelR * 0.62, wheelW + 0.018, [x, wheelR, z], 'metal', [0, 0, 90], 18, false);
      cyl(k, wheelR * 0.26, wheelR * 0.3, wheelW + 0.04, [x, wheelR, z], 'accent', [0, 0, 90], 16, false);
      const faceX = sx * (wheelX + wheelW / 2 + 0.022);
      const bolts: Vec3[] = [];
      for (let bolt = 0; bolt < 5; bolt += 1) {
        const angle = (bolt / 5) * Math.PI * 2;
        bolts.push([faceX, wheelR + Math.sin(angle) * wheelR * 0.4, z + Math.cos(angle) * wheelR * 0.4]);
      }
      fasteners(k, 'bolt', bolts, [sx, 0, 0], 0.013, 0.008, 'metal');
    }
  }
  // Mirrors, running boards, and fender trims.
  for (const sx of [-1, 1]) {
    const mirrorZ = pickup ? d * 0.32 : d * 0.3;
    box(k, [0.1, 0.07, 0.06], [sx * (w / 2 + 0.07), baseTop + 0.12, mirrorZ], 'plastic', 0.018, undefined, 'mirror');
    box(k, [0.08, 0.025, 0.025], [sx * (w / 2 + 0.035), baseTop + 0.11, mirrorZ], 'dark', 0.008, undefined, 'mirror-arm');
    box(k, [0.12, 0.035, d * 0.46], [sx * (w / 2 + 0.025), bodyBottom - 0.01, 0], 'metal', 0.01, undefined, 'running-board');
    for (const sz of [-1, 1]) {
      box(k, [0.05, Math.max(0.05, wheelR * 0.34), wheelR * 2.1], [sx * (w / 2 + 0.012), wheelR * 1.32, sz * axleZ], 'dark', 0.014, undefined, 'fender-trim');
    }
  }
  // Exhaust pipe under the rear floor.
  k.b.pipe({
    points: [
      [-w * 0.28, wheelR * 0.55, -d * 0.36],
      [-w * 0.3, wheelR * 0.42, -d / 2 + 0.08],
      [-w * 0.3, wheelR * 0.42, -d / 2 - 0.03],
    ],
    radius: Math.max(0.02, wheelR * 0.08),
    material: 'metal',
    flanges: false,
  });
};

const buildElectronics: PresetBuilder = (builder, options) => {
  const k = kit(builder, options);
  const { width: w, height: h, depth: d, variant } = options;
  const towerOnly = variant === 'tower';
  const footH = clamp(h * 0.02, 0.012, 0.03);
  if (towerOnly) {
    // Standalone desktop tower with glass side panel, front vent, fans, and rear panel.
    const caseW = Math.min(w * 0.94, 0.42);
    const caseH = Math.max(0.2, Math.min(h * 0.94 - footH * 2, 0.8));
    const caseD = Math.min(d * 0.94, 0.68);
    const caseY = footH + caseH / 2;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(k, [caseW * 0.12, footH, caseD * 0.14], [sx * (caseW / 2 - caseW * 0.1), footH / 2, sz * (caseD / 2 - caseD * 0.12)], 'dark', footH * 0.25, undefined, 'foot');
      }
    }
    box(k, [caseW, caseH, caseD], [0, caseY, 0], 'dark', 0.02, undefined, 'case');
    box(k, [0.012, caseH * 0.84, caseD * 0.8], [caseW / 2 + 0.004, caseY, 0], 'glass', 0.005, undefined, 'glass-panel');
    for (const sz of [-1, 1]) {
      box(k, [0.02, caseH * 0.9, 0.03], [caseW / 2 + 0.008, caseY, sz * caseD * 0.42], 'metal', 0.007, undefined, 'glass-frame');
    }
    k.b.panel({
      center: [0, caseY, caseD / 2 + 0.012],
      size: [caseW * 0.9, caseH * 0.92, 0.024],
      bevel: 0.008,
      inset: true,
      fasteners: true,
      material: 'accent',
    });
    k.b.vent({ position: [0, caseY + caseH * 0.06, caseD / 2 + 0.03], width: Math.max(0.06, caseW * 0.58), height: Math.max(0.06, caseH * 0.42), slats: 8, material: 'metal' });
    cyl(k, Math.max(0.014, caseW * 0.045), Math.max(0.014, caseW * 0.045), 0.018, [caseW * 0.28, caseY + caseH * 0.36, caseD / 2 + 0.032], 'emissive', [90, 0, 0], 16);
    for (let port = 0; port < 3; port += 1) {
      box(k, [caseW * 0.07, 0.028, 0.016], [caseW * (0.1 + port * 0.11), caseY + caseH * 0.3, caseD / 2 + 0.03], 'dark', 0.004, undefined, 'port');
    }
    for (const sz of [-1, 1]) {
      const fanR = Math.max(0.04, Math.min(caseD * 0.16, caseH * 0.13));
      const fanY = caseY + caseH * 0.18;
      const fanZ = sz * caseD * 0.2;
      torus(k, fanR, Math.max(0.008, fanR * 0.14), [caseW / 2 - 0.04, fanY, fanZ], 'metal', [0, 90, 0]);
      cyl(k, Math.max(0.012, fanR * 0.28), Math.max(0.012, fanR * 0.28), 0.014, [caseW / 2 - 0.04, fanY, fanZ], 'emissive', [0, 0, 90], 14);
      for (let blade = 0; blade < 3; blade += 1) {
        const angle = (blade / 3) * Math.PI * 2;
        box(k, [0.008, Math.max(0.02, fanR * 0.9), Math.max(0.01, fanR * 0.2)], [caseW / 2 - 0.04, fanY + Math.sin(angle) * fanR * 0.4, fanZ + Math.cos(angle) * fanR * 0.4], 'dark', 0.003, [(angle * 180) / Math.PI, 0, 0], 'fan-blade');
      }
    }
    box(k, [caseW * 0.86, caseH * 0.86, 0.028], [0, caseY, -caseD / 2 - 0.012], 'metal', 0.008, undefined, 'rear-panel');
    k.b.vent({ position: [0, caseY + caseH * 0.16, -caseD / 2 - 0.03], rotation: [0, 180, 0], width: Math.max(0.06, caseW * 0.42), height: Math.max(0.06, caseH * 0.3), slats: 6, material: 'dark' });
    k.b.pipe({
      points: [
        [caseW * 0.26, caseY - caseH * 0.32, -caseD / 2 - 0.03],
        [caseW * 0.3, 0.12, -caseD / 2 - 0.08],
        [caseW * 0.34, footH, -caseD / 2 - 0.16],
        [caseW * 0.24, footH * 0.4, -caseD / 2 - 0.26],
      ],
      radius: Math.max(0.014, Math.min(caseW, caseD) * 0.03),
      material: 'dark',
      flanges: false,
    });
    fasteners(k, 'screw', [
      [-caseW / 2 + 0.035, caseY - caseH / 2 + 0.04, caseD / 2 + 0.026],
      [caseW / 2 - 0.035, caseY - caseH / 2 + 0.04, caseD / 2 + 0.026],
    ], [0, 0, 1], 0.01, 0.007, 'metal');
    return;
  }

  // Workstation: desk, tower, monitor, keyboard, mouse, and cable runs.
  const deskH = clamp(h * 0.56, 0.62, 0.78);
  const topT = 0.035;
  const legH = deskH - topT;
  const deskW = w * 0.94;
  const deskD = d * 0.86;
  const topY = deskH - topT / 2;
  box(k, [deskW, topT, deskD], [0, topY, 0], 'wood', 0.012, undefined, 'desk-top');
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(k, [0.045, legH, 0.045], [sx * (deskW / 2 - 0.065), legH / 2, sz * (deskD / 2 - 0.06)], 'metal', 0.01, undefined, 'desk-leg');
      cyl(k, 0.022, 0.026, 0.018, [sx * (deskW / 2 - 0.065), 0.009, sz * (deskD / 2 - 0.06)], 'dark', undefined, 12);
    }
    box(k, [0.03, 0.03, deskD * 0.72], [sx * (deskW / 2 - 0.065), legH - 0.06, 0], 'metal', 0.008, undefined, 'apron');
  }
  fasteners(k, 'screw', [
    [-deskW * 0.34, deskH - topT - 0.002, -deskD * 0.28],
    [deskW * 0.34, deskH - topT - 0.002, -deskD * 0.28],
    [-deskW * 0.34, deskH - topT - 0.002, deskD * 0.28],
    [deskW * 0.34, deskH - topT - 0.002, deskD * 0.28],
  ], [0, -1, 0], 0.011, 0.007, 'metal');
  const surfaceY = deskH;
  const towerW = clamp(w * 0.24, 0.17, 0.3);
  const towerD = Math.max(0.3, deskD * 0.56);
  const towerH = Math.max(0.3, deskH - topT - 0.06);
  const towerX = deskW / 2 - towerW / 2 - 0.09;
  const towerZ = -deskD * 0.06;
  const towerY = 0.02 + towerH / 2;
  box(k, [towerW, towerH, towerD], [towerX, towerY, towerZ], 'dark', 0.016, undefined, 'tower-case');
  k.b.panel({
    center: [towerX, towerY, towerZ + towerD / 2 + 0.011],
    size: [towerW * 0.9, towerH * 0.92, 0.022],
    bevel: 0.007,
    inset: true,
    fasteners: true,
    material: 'accent',
  });
  k.b.vent({ position: [towerX, towerY + towerH * 0.06, towerZ + towerD / 2 + 0.026], width: Math.max(0.06, towerW * 0.62), height: Math.max(0.08, towerH * 0.44), slats: 8, material: 'metal' });
  cyl(k, Math.max(0.012, towerW * 0.06), Math.max(0.012, towerW * 0.06), 0.014, [towerX + towerW * 0.24, towerY + towerH * 0.37, towerZ + towerD / 2 + 0.028], 'emissive', [90, 0, 0], 14);
  box(k, [0.016, towerH * 0.82, towerD * 0.78], [towerX - towerW / 2 - 0.012, towerY, towerZ], 'glass', 0.004, undefined, 'tower-glass');
  fasteners(k, 'bolt', [
    [towerX - towerW / 2 + 0.03, 0.06, towerZ - towerD / 2 - 0.004],
    [towerX + towerW / 2 - 0.03, 0.06, towerZ - towerD / 2 - 0.004],
  ], [0, 0, -1], 0.011, 0.007, 'metal');

  const matW = Math.min(deskW * 0.58, 0.72);
  box(k, [matW, 0.005, deskD * 0.24], [-w * 0.06, surfaceY + 0.004, deskD * 0.27], 'dark', 0.002, undefined, 'desk-mat');
  const monW = clamp(deskW * 0.48, 0.44, 0.68);
  const monH = clamp(h * 0.33, 0.28, 0.44);
  const monX = -deskW * 0.14;
  const monZ = -deskD * 0.06;
  box(k, [monW * 0.42, 0.024, monW * 0.28], [monX, surfaceY + 0.012, monZ + 0.01], 'dark', 0.01, undefined, 'monitor-stand');
  const neckBottom = surfaceY + 0.024;
  const neckTop = Math.max(neckBottom + 0.06, h - monH - 0.01);
  const neckH = Math.max(0.05, neckTop - neckBottom);
  box(k, [monW * 0.12, neckH, 0.035], [monX, neckBottom + neckH / 2, monZ - 0.005], 'metal', 0.01, undefined, 'monitor-neck');
  const panelCenterY = neckTop + monH / 2;
  box(k, [monW, monH, 0.04], [monX, panelCenterY, monZ], 'dark', 0.016, undefined, 'monitor-bezel');
  box(k, [monW * 0.93, monH * 0.87, 0.014], [monX, panelCenterY + monH * 0.015, monZ + 0.024], 'emissive', 0.006, undefined, 'monitor-screen');
  box(k, [monW * 0.3, monH * 0.42, 0.04], [monX, panelCenterY, monZ - 0.035], 'accent', 0.014, undefined, 'monitor-back');
  box(k, [0.028, Math.max(0.012, monH * 0.05), 0.01], [monX, panelCenterY + monH * 0.46, monZ + 0.022], 'dark', 0.004, undefined, 'webcam');
  fasteners(k, 'screw', [
    [monX - monW * 0.42, panelCenterY - monH * 0.42, monZ + 0.024],
    [monX + monW * 0.42, panelCenterY - monH * 0.42, monZ + 0.024],
  ], [0, 0, 1], 0.008, 0.005, 'metal');

  const kbW = Math.min(deskW * 0.42, 0.46);
  const kbD = Math.min(deskD * 0.17, 0.15);
  const kbX = monX;
  const kbZ = deskD * 0.2;
  const kbY = surfaceY + 0.012;
  box(k, [kbW, 0.02, kbD], [kbX, kbY, kbZ], 'dark', 0.008, undefined, 'keyboard');
  const cols = 8;
  const rows = 3;
  const keyGap = 0.006;
  const keyW = (kbW * 0.88 - keyGap * (cols - 1)) / cols;
  const keyD = (kbD * 0.78 - keyGap * (rows - 1)) / rows;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const kx = kbX - (kbW * 0.88) / 2 + keyW / 2 + col * (keyW + keyGap);
      const kz = kbZ - (kbD * 0.78) / 2 + keyD / 2 + row * (keyD + keyGap);
      box(k, [Math.max(0.006, keyW), 0.007, Math.max(0.006, keyD)], [kx, kbY + 0.013, kz], 'plastic', 0.002, undefined, 'key');
    }
  }
  box(k, [kbW * 0.34, 0.008, Math.max(0.01, keyD * 0.8)], [kbX, kbY + 0.014, kbZ + kbD * 0.42], 'accent', 0.0025, undefined, 'spacebar');

  const mouseX = kbX + kbW * 0.78;
  const mouseZ = deskD * 0.26;
  box(k, [0.065, 0.035, 0.105], [mouseX, surfaceY + 0.018, mouseZ], 'dark', 0.03, undefined, 'mouse');
  cyl(k, 0.011, 0.011, 0.008, [mouseX, surfaceY + 0.038, mouseZ + 0.015], 'accent', [90, 0, 0], 12);

  // Monitor, keyboard, and tower cables.
  k.b.pipe({
    points: [
      [monX, panelCenterY - monH * 0.2, monZ - 0.055],
      [monX - 0.06, deskH - topT - 0.02, monZ - 0.09],
      [towerX - towerW * 0.2, towerY + towerH * 0.3, towerZ - towerD / 2 - 0.03],
      [towerX, towerY + towerH * 0.16, towerZ - towerD / 2 - 0.02],
    ],
    radius: 0.012,
    material: 'dark',
    flanges: false,
  });
  k.b.pipe({
    points: [
      [towerX, towerY - towerH * 0.36, towerZ - towerD / 2 - 0.02],
      [towerX + 0.02, 0.09, towerZ - towerD / 2 - 0.08],
      [towerX - 0.08, 0.02, towerZ - towerD / 2 - 0.16],
    ],
    radius: 0.016,
    material: 'dark',
    flanges: false,
  });
  k.b.pipe({
    points: [
      [kbX + kbW * 0.1, kbY + 0.01, kbZ - kbD * 0.5],
      [kbX + kbW * 0.22, deskH - topT - 0.025, kbZ - kbD * 0.9],
      [towerX - towerW * 0.2, towerY + towerH * 0.1, towerZ - towerD * 0.2],
    ],
    radius: 0.008,
    material: 'dark',
    flanges: false,
  });
};

function min3(a: number, b: number, c: number): number {
  return Math.min(a, Math.min(b, c));
}

/** Preset catalog and builders keyed by preset id. */
export const PRESET_INFO: Record<ModelPreset, ModelPresetInfo> = {
  table: {
    preset: 'table',
    name: 'Dining table',
    category: 'furniture',
    description: 'Plank-top table with shaped legs, aprons, corner blocks, visible bolts, and a stretcher frame.',
    tags: ['furniture', 'wood', 'dining', 'table'],
    defaultSize: [1.8, 0.76, 0.9],
    materialSlots: ['wood', 'metal', 'dark'],
    variants: ['farmhouse', 'standard'],
  },
  desk: {
    preset: 'desk',
    name: 'Executive desk',
    category: 'furniture',
    description: 'Plank-top desk with a three-drawer pedestal, steel legs, cable grommet, and drawer hardware.',
    tags: ['furniture', 'office', 'wood', 'desk'],
    defaultSize: [1.6, 0.78, 0.8],
    materialSlots: ['wood', 'leather', 'dark', 'metal', 'accent'],
    variants: ['executive', 'compact'],
  },
  chair: {
    preset: 'chair',
    name: 'Dining chair',
    category: 'furniture',
    description: 'Framed chair with upholstered cushion, slatted back, stretchers, and optional armrests.',
    tags: ['furniture', 'seating', 'wood', 'chair'],
    defaultSize: [0.54, 0.92, 0.56],
    materialSlots: ['wood', 'fabric', 'metal'],
    variants: ['dining', 'armchair'],
  },
  cabinet: {
    preset: 'cabinet',
    name: 'Cabinet',
    category: 'furniture',
    description: 'Paneled cabinet with plinth, overhanging top, inset doors or drawers, hinges, and handles.',
    tags: ['furniture', 'storage', 'wood', 'cabinet'],
    defaultSize: [1.1, 2.0, 0.5],
    materialSlots: ['wood', 'dark', 'metal'],
    variants: ['double', 'drawers'],
  },
  door: {
    preset: 'door',
    name: 'Panel door',
    category: 'architecture',
    description: 'Framed panel door with lever handle, lock, three hinges, kick plate, and optional push bar.',
    tags: ['architecture', 'door', 'interior', 'wood'],
    defaultSize: [0.95, 2.05, 0.12],
    materialSlots: ['wood', 'dark', 'metal', 'accent'],
    variants: ['panel', 'fire-exit'],
  },
  shelf: {
    preset: 'shelf',
    name: 'Bookshelf',
    category: 'furniture',
    description: 'Tall open shelf with thick sides, shelf pins, wall brackets, and optional cross bracing.',
    tags: ['furniture', 'storage', 'shelf', 'wood'],
    defaultSize: [1.0, 1.9, 0.32],
    materialSlots: ['wood', 'metal', 'dark'],
    variants: ['braced', 'open'],
  },
  bed: {
    preset: 'bed',
    name: 'Panel bed',
    category: 'furniture',
    description: 'Bed with high headboard, footboard, slatted base, mattress, pillows, and folded blanket.',
    tags: ['furniture', 'bedroom', 'wood', 'fabric'],
    defaultSize: [1.5, 0.95, 2.05],
    materialSlots: ['wood', 'fabric', 'metal', 'dark', 'accent'],
    variants: ['standard'],
  },
  workbench: {
    preset: 'workbench',
    name: 'Workshop bench',
    category: 'industrial',
    description: 'Heavy bench with plank top, steel frame, lower shelf, drawer, and optional pegboard with power strip.',
    tags: ['industrial', 'workshop', 'workbench', 'tools'],
    defaultSize: [1.8, 0.95, 0.75],
    materialSlots: ['wood', 'dark', 'metal', 'plastic', 'emissive'],
    variants: ['pegboard', 'flat'],
  },
  'lab-bench': {
    preset: 'lab-bench',
    name: 'Laboratory bench',
    category: 'laboratory',
    description: 'Stone-top lab bench with steel frame, under-counter cabinet, outlets, glassware, and optional sink and faucet.',
    tags: ['laboratory', 'science', 'bench', 'glassware'],
    defaultSize: [1.8, 0.9, 0.8],
    materialSlots: ['stone', 'dark', 'metal', 'plastic', 'glass', 'accent', 'emissive'],
    variants: ['sink', 'dry'],
  },
  machine: {
    preset: 'machine',
    name: 'Industrial machine',
    category: 'industrial',
    description: 'Engineered machine with plinth, paneled housing, service door, vent, control console, gauge, drive wheel, and pipework.',
    tags: ['industrial', 'machine', 'mechanical', 'equipment'],
    defaultSize: [1.4, 1.6, 0.9],
    materialSlots: ['dark', 'accent', 'metal', 'emissive', 'plastic', 'glass'],
    variants: ['cabinet', 'tower'],
  },
  'server-rack': {
    preset: 'server-rack',
    name: 'Server rack',
    category: 'electronics',
    description: 'Equipment rack with framed cabinet, populated server trays, status lights, patch ports, vents, and cable runs.',
    tags: ['electronics', 'server', 'rack', 'infrastructure'],
    defaultSize: [0.8, 2.0, 1.0],
    materialSlots: ['dark', 'metal', 'accent', 'emissive'],
    variants: ['compute', 'network'],
  },
  console: {
    preset: 'console',
    name: 'Control console',
    category: 'electronics',
    description: 'Pedestal control console with angled deck, emissive displays, backlit buttons, toggles, beacon lamp, and floor cables.',
    tags: ['electronics', 'console', 'control', 'science'],
    defaultSize: [1.2, 1.05, 0.75],
    materialSlots: ['dark', 'metal', 'accent', 'emissive', 'glass'],
    variants: ['science', 'industrial'],
  },
  crate: {
    preset: 'crate',
    name: 'Industrial crate',
    category: 'storage',
    description: 'Slatted wooden shipping crate with steel corner straps, rivets, latches, hinges, handles, and stencil plate.',
    tags: ['storage', 'crate', 'industrial', 'wood'],
    defaultSize: [0.8, 0.6, 0.6],
    materialSlots: ['wood', 'metal', 'dark', 'accent'],
    variants: ['reinforced', 'light'],
  },
  'pipe-run': {
    preset: 'pipe-run',
    name: 'Pipe manifold',
    category: 'industrial',
    description: 'Skid-mounted pipe manifold with curved feeds, flanges, clamp brackets, valve handwheel, and pressure gauge.',
    tags: ['industrial', 'pipes', 'manifold', 'mechanical'],
    defaultSize: [1.6, 1.2, 0.5],
    materialSlots: ['metal', 'dark', 'accent', 'glass', 'plastic', 'emissive'],
    variants: ['manifold', 'single'],
  },
  window: {
    preset: 'window',
    name: 'Architectural window',
    category: 'architecture',
    description: 'Framed window with wall casing, sill, insulated glass panes, sashes, track or hinges, and metal hardware.',
    tags: ['architecture', 'window', 'interior', 'glass'],
    defaultSize: [1.2, 1.45, 0.16],
    materialSlots: ['wood', 'dark', 'metal', 'glass'],
    variants: ['casement', 'sliding'],
  },
  vehicle: {
    preset: 'vehicle',
    name: 'Utility vehicle',
    category: 'vehicle',
    description: 'Road vehicle with sculpted body, cabin or cargo box, four wheels with rims and lug bolts, glazing, lights, grille vent, mirrors, and exhaust.',
    tags: ['vehicle', 'transport', 'van', 'pickup'],
    defaultSize: [4.2, 1.9, 1.85],
    materialSlots: ['accent', 'dark', 'metal', 'glass', 'plastic', 'emissive', 'leather'],
    variants: ['van', 'pickup'],
  },
  electronics: {
    preset: 'electronics',
    name: 'Computer workstation',
    category: 'electronics',
    description: 'Desktop computer setup with tower case, glass side panel, fans, monitor, keyboard with key grid, mouse, desk, and routed cables.',
    tags: ['electronics', 'computer', 'workstation', 'tower'],
    defaultSize: [1.3, 1.35, 0.78],
    materialSlots: ['wood', 'metal', 'dark', 'plastic', 'glass', 'emissive', 'accent'],
    variants: ['workstation', 'tower'],
  },
};

export const PRESET_BUILDERS: Record<ModelPreset, PresetBuilder> = {
  table: buildTable,
  desk: buildDesk,
  chair: buildChair,
  cabinet: buildCabinet,
  door: buildDoor,
  shelf: buildShelf,
  bed: buildBed,
  workbench: buildWorkbench,
  'lab-bench': buildLabBench,
  machine: buildMachine,
  'server-rack': buildServerRack,
  console: buildConsole,
  crate: buildCrate,
  'pipe-run': buildPipeRun,
  window: buildWindow,
  vehicle: buildVehicle,
  electronics: buildElectronics,
};
