// Generates the original CC0 skinned GLB technician used by the visual benchmark.
// Usage: node scripts/generate-benchmark-character.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'demo', 'showcase-assets', 'models', 'generated', 'benchmark-technician.glb');

const FLOAT = 5126;
const UINT16 = 5123;
const UINT8 = 5121;
const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;

const TAU = Math.PI * 2;
const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  length: (a) => Math.hypot(a[0], a[1], a[2]),
  normalize: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
};

// Bone indices.
const HIPS = 0;
const SPINE = 1;
const CHEST = 2;
const NECK = 3;
const HEAD = 4;
const SH_L = 5;
const UA_L = 6;
const LA_L = 7;
const HAND_L = 8;
const SH_R = 9;
const UA_R = 10;
const LA_R = 11;
const HAND_R = 12;
const UL_L = 13;
const LL_L = 14;
const FOOT_L = 15;
const UL_R = 16;
const LL_R = 17;
const FOOT_R = 18;

// World-space bone rest positions with parent indices.
const BONES = [
  ['Hips', [0, 0.95, 0], -1],
  ['Spine', [0, 1.08, 0], HIPS],
  ['Chest', [0, 1.26, 0], SPINE],
  ['Neck', [0, 1.45, 0], CHEST],
  ['Head', [0, 1.58, 0], NECK],
  ['Shoulder.L', [0.19, 1.39, 0], CHEST],
  ['UpperArm.L', [0.28, 1.36, 0], SH_L],
  ['LowerArm.L', [0.46, 1.12, 0], UA_L],
  ['Hand.L', [0.6, 0.9, 0], LA_L],
  ['Shoulder.R', [-0.19, 1.39, 0], CHEST],
  ['UpperArm.R', [-0.28, 1.36, 0], SH_R],
  ['LowerArm.R', [-0.46, 1.12, 0], UA_R],
  ['Hand.R', [-0.6, 0.9, 0], LA_R],
  ['UpperLeg.L', [0.1, 0.9, 0], HIPS],
  ['LowerLeg.L', [0.1, 0.48, 0], UL_L],
  ['Foot.L', [0.1, 0.08, 0], LL_L],
  ['UpperLeg.R', [-0.1, 0.9, 0], HIPS],
  ['LowerLeg.R', [-0.1, 0.48, 0], UL_R],
  ['Foot.R', [-0.1, 0.08, 0], LL_R],
];
const MESH_NODE = BONES.length + 1;

class GlbWriter {
  constructor() {
    this.chunks = [];
    this.byteLength = 0;
    this.bufferViews = [];
    this.accessors = [];
  }

  align() {
    const pad = (4 - (this.byteLength % 4)) % 4;
    if (pad > 0) {
      this.chunks.push(Buffer.alloc(pad));
      this.byteLength += pad;
    }
  }

  accessor(typed, type, options = {}) {
    this.align();
    const bytes = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
    this.bufferViews.push({
      buffer: 0,
      byteOffset: this.byteLength,
      byteLength: bytes.length,
      ...(options.target !== undefined ? { target: options.target } : {}),
    });
    this.chunks.push(bytes);
    this.byteLength += bytes.length;
    const componentType =
      options.componentType ??
      (typed instanceof Float32Array ? FLOAT : typed instanceof Uint16Array ? UINT16 : typed instanceof Uint8Array ? UINT8 : 5125);
    const width = type === 'SCALAR' ? 1 : type === 'VEC2' ? 2 : type === 'VEC3' ? 3 : type === 'VEC4' ? 4 : 16;
    const count = options.count ?? typed.length / width;
    const accessor = { bufferView: this.bufferViews.length - 1, componentType, count, type };
    if (options.normalized === true) accessor.normalized = true;
    if (options.min !== undefined) accessor.min = options.min;
    if (options.max !== undefined) accessor.max = options.max;
    this.accessors.push(accessor);
    return this.accessors.length - 1;
  }

  finish(json) {
    this.align();
    const bin = Buffer.concat(this.chunks);
    const document = {
      ...json,
      buffers: [{ byteLength: bin.length }],
      bufferViews: this.bufferViews,
      accessors: this.accessors,
    };
    const jsonBuffer = Buffer.from(JSON.stringify(document), 'utf8');
    const jsonPad = (4 - (jsonBuffer.length % 4)) % 4;
    const jsonChunk = Buffer.concat([jsonBuffer, Buffer.alloc(jsonPad, 0x20)]);
    const total = 12 + 8 + jsonChunk.length + 8 + bin.length;
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546c67, 0);
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(total, 8);
    const jsonHeader = Buffer.alloc(8);
    jsonHeader.writeUInt32LE(jsonChunk.length, 0);
    jsonHeader.writeUInt32LE(0x4e4f534a, 4);
    const binHeader = Buffer.alloc(8);
    binHeader.writeUInt32LE(bin.length, 0);
    binHeader.writeUInt32LE(0x004e4942, 4);
    return Buffer.concat([header, jsonHeader, jsonChunk, binHeader, bin]);
  }
}

class Primitive {
  constructor(name, material) {
    this.name = name;
    this.material = material;
    this.positions = [];
    this.normals = [];
    this.tangents = [];
    this.uvs = [];
    this.colors = [];
    this.joints = [];
    this.weights = [];
    this.indices = [];
    this.morphs = null;
  }

  vertex(position, normal, tangent, uv, color, jointA, jointB, weightB) {
    this.positions.push(position[0], position[1], position[2]);
    this.normals.push(normal[0], normal[1], normal[2]);
    this.tangents.push(tangent[0], tangent[1], tangent[2], 1);
    this.uvs.push(uv[0], uv[1]);
    this.colors.push(color[0], color[1], color[2], color[3] ?? 1);
    this.joints.push(jointA, jointB, 0, 0);
    this.weights.push(1 - weightB, weightB, 0, 0);
    return this.positions.length / 3 - 1;
  }

  tri(a, b, c) {
    this.indices.push(a, b, c);
  }

  addMorphDeltas(deltas) {
    if (!Array.isArray(this.morphs)) this.morphs = [[], []];
    this.morphs[0].push(deltas[0][0], deltas[0][1], deltas[0][2]);
    this.morphs[1].push(deltas[1][0], deltas[1][1], deltas[1][2]);
  }
}

const WHITE = [1, 1, 1, 1];

function ellipseNormal(rx, rz, theta) {
  return v3.normalize([Math.sin(theta) / rx, 0, Math.cos(theta) / rz]);
}

function addRingBody(prim, rings, options = {}) {
  const radial = options.radial ?? 18;
  const colorFn = options.colorFn ?? (() => WHITE);
  const morphFn = options.morphFn;
  const tangentFn = options.tangentFn;
  const startIndex = prim.positions.length / 3;
  rings.forEach((ring, ringIndex) => {
    const v = ringIndex / Math.max(1, rings.length - 1);
    for (let j = 0; j < radial; j += 1) {
      const theta = (j / radial) * TAU;
      const position = [ring.x + ring.rx * Math.sin(theta), ring.y, ring.z + ring.rz * Math.cos(theta)];
      const normal = tangentFn ? tangentFn(theta) : ellipseNormal(ring.rx, ring.rz, theta);
      const tangent = v3.normalize([Math.cos(theta) * ring.rx, 0, -Math.sin(theta) * ring.rz]);
      prim.vertex(
        position,
        normal,
        tangent,
        [j / radial, v],
        colorFn(position, v),
        ring.jA,
        ring.jB ?? ring.jA,
        ring.t ?? 0,
      );
      if (morphFn) prim.addMorphDeltas(morphFn(position));
    }
  });
  for (let i = 0; i < rings.length - 1; i += 1) {
    for (let j = 0; j < radial; j += 1) {
      const next = (j + 1) % radial;
      const a = startIndex + i * radial + j;
      const b = startIndex + i * radial + next;
      const c = startIndex + (i + 1) * radial + j;
      const d = startIndex + (i + 1) * radial + next;
      prim.tri(a, b, c);
      prim.tri(b, d, c);
    }
  }
  const addCap = (ring, ringIndex, up) => {
    const center = [ring.x, ring.y, ring.z];
    const normal = up ? [0, 1, 0] : [0, -1, 0];
    const color = colorFn(center, ringIndex / Math.max(1, rings.length - 1));
    const centerIndex = prim.vertex(center, normal, [1, 0, 0], [0.5, ringIndex / Math.max(1, rings.length - 1)], color, ring.jA, ring.jB ?? ring.jA, ring.t ?? 0);
    if (morphFn) prim.addMorphDeltas(morphFn(center));
    for (let j = 0; j < radial; j += 1) {
      const next = (j + 1) % radial;
      const a = startIndex + ringIndex * radial + j;
      const b = startIndex + ringIndex * radial + next;
      if (up) prim.tri(centerIndex, b, a);
      else prim.tri(centerIndex, a, b);
    }
  };
  if (options.capBottom === true) addCap(rings[0], 0, false);
  if (options.capTop === true) addCap(rings[rings.length - 1], rings.length - 1, true);
}

function addTube(prim, a, b, radiusA, radiusB, options = {}) {
  const radial = options.radial ?? 12;
  const jA = options.jA;
  const jB = options.jB ?? jA;
  const color = options.color ?? WHITE;
  const axis = v3.normalize(v3.sub(b, a));
  const helper = Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = v3.normalize(v3.cross(axis, helper));
  const v = v3.cross(axis, u);
  const steps = [0, 0.5, 1];
  const startIndex = prim.positions.length / 3;
  steps.forEach((t, stepIndex) => {
    const center = v3.add(a, v3.scale(v3.sub(b, a), t));
    const radius = radiusA + (radiusB - radiusA) * t;
    const jointA = t < 0.5 ? jA : Math.round((jA + jB) / 2);
    const jointB = t < 0.5 ? Math.round((jA + jB) / 2) : jB;
    const weightB = t < 0.5 ? 0 : 1;
    for (let j = 0; j < radial; j += 1) {
      const angle = (j / radial) * TAU;
      const radialDir = v3.add(v3.scale(u, Math.cos(angle)), v3.scale(v, Math.sin(angle)));
      const position = v3.add(center, v3.scale(radialDir, radius));
      const tangent = v3.normalize(v3.add(v3.scale(u, -Math.sin(angle)), v3.scale(v, Math.cos(angle))));
      prim.vertex(position, radialDir, tangent, [j / radial, stepIndex / 2], color, jointA, jointB, weightB);
    }
  });
  for (let s = 0; s < steps.length - 1; s += 1) {
    for (let j = 0; j < radial; j += 1) {
      const next = (j + 1) % radial;
      const aIdx = startIndex + s * radial + j;
      const bIdx = startIndex + s * radial + next;
      const cIdx = startIndex + (s + 1) * radial + j;
      const dIdx = startIndex + (s + 1) * radial + next;
      prim.tri(aIdx, bIdx, cIdx);
      prim.tri(bIdx, dIdx, cIdx);
    }
  }
  const cap = (center, stepIndex, normal, flip) => {
    const centerIndex = prim.vertex(center, normal, [1, 0, 0], [0.5, stepIndex / 2], color, jA, jB, 0.5);
    for (let j = 0; j < radial; j += 1) {
      const next = (j + 1) % radial;
      const x = startIndex + stepIndex * radial + j;
      const y = startIndex + stepIndex * radial + next;
      if (flip) prim.tri(centerIndex, y, x);
      else prim.tri(centerIndex, x, y);
    }
  };
  if (options.capA !== false) cap(a, 0, v3.scale(axis, -1), true);
  if (options.capB !== false) cap(b, steps.length - 1, axis, false);
}

function addBox(prim, center, half, color, joint) {
  const faces = [
    { n: [1, 0, 0], t: [0, 0, -1], corners: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
    { n: [-1, 0, 0], t: [0, 0, 1], corners: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
    { n: [0, 1, 0], t: [1, 0, 0], corners: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
    { n: [0, -1, 0], t: [1, 0, 0], corners: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] },
    { n: [0, 0, 1], t: [1, 0, 0], corners: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
    { n: [0, 0, -1], t: [-1, 0, 0], corners: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
  ];
  for (const face of faces) {
    const base = prim.positions.length / 3;
    face.corners.forEach((corner, index) => {
      const position = [center[0] + corner[0] * half[0], center[1] + corner[1] * half[1], center[2] + corner[2] * half[2]];
      prim.vertex(position, face.n, face.t, [index === 1 || index === 2 ? 1 : 0, index >= 2 ? 1 : 0], color, joint, joint, 0);
    });
    prim.tri(base, base + 1, base + 2);
    prim.tri(base, base + 2, base + 3);
  }
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

const ORANGE = [0.9, 0.36, 0.04, 1];
const REFLECT = [0.84, 0.87, 0.88, 1];
const TRIM = [0.12, 0.12, 0.12, 1];

const head = new Primitive('Head', 0);
const hands = new Primitive('Hands', 0);
const jacket = new Primitive('Jacket', 1);
const vest = new Primitive('Vest', 2);
const visor = new Primitive('Visor', 3);
const boots = new Primitive('Boots', 4);
const hardware = new Primitive('Hardware', 5);
const trousers = new Primitive('Trousers', 6);

// Neck and head ellipsoid skin. The head primitive carries both morph targets.
addTube(head, [0, 1.43, 0], [0, 1.56, 0], 0.052, 0.056, { jA: NECK, jB: HEAD });
const headRings = [];
const headCenter = [0, 1.595, 0.006];
for (let i = 0; i < 9; i += 1) {
  const t = -0.95 + (i / 8) * 1.9;
  const r = Math.sqrt(Math.max(0.01, 1 - t * t));
  headRings.push({
    x: headCenter[0],
    y: headCenter[1] + 0.12 * t,
    z: headCenter[2],
    rx: 0.095 * r,
    rz: 0.105 * r,
    jA: HEAD,
    jB: NECK,
    t: i < 2 ? 0.35 : 0,
  });
}
addRingBody(head, headRings, {
  radial: 20,
  capBottom: true,
  capTop: true,
  colorFn: (position) => {
    // Slight warm variation around the face and ears.
    const side = Math.abs(position[0]) > 0.085 ? 0.92 : 1;
    return [0.78 * side, 0.6 * side, 0.47 * side, 1];
  },
  morphFn: (position) => {
    const brow = position[1] > 1.63 ? [0, 0.018, 0] : [0, 0, 0];
    const jawWeight = Math.max(0, Math.min(1, (1.57 - position[1]) / 0.085));
    const jaw = [0, -0.05 * jawWeight, 0.014 * jawWeight];
    return [brow, jaw];
  },
});
// Ears.
for (const side of [-1, 1]) {
  addBox(head, [side * 0.096, 1.595, 0.0], [0.012, 0.028, 0.02], [0.74, 0.57, 0.44, 1], HEAD);
}

// Jacket torso with layered rings from hips to collar.
addRingBody(
  jacket,
  [
    { x: 0, y: 0.9, z: 0, rx: 0.145, rz: 0.102, jA: HIPS },
    { x: 0, y: 0.96, z: 0, rx: 0.152, rz: 0.11, jA: HIPS },
    { x: 0, y: 1.0, z: 0, rx: 0.155, rz: 0.112, jA: HIPS, jB: SPINE, t: 0.35 },
    { x: 0, y: 1.08, z: 0, rx: 0.163, rz: 0.118, jA: SPINE, jB: HIPS, t: 0.65 },
    { x: 0, y: 1.17, z: 0, rx: 0.17, rz: 0.122, jA: SPINE, jB: CHEST, t: 0.35 },
    { x: 0, y: 1.27, z: 0, rx: 0.188, rz: 0.128, jA: CHEST, jB: SPINE, t: 0.8 },
    { x: 0, y: 1.36, z: 0, rx: 0.202, rz: 0.122, jA: CHEST, jB: CHEST, t: 0 },
    { x: 0, y: 1.42, z: 0, rx: 0.09, rz: 0.082, jA: CHEST, jB: NECK, t: 0.35 },
    { x: 0, y: 1.445, z: 0, rx: 0.064, rz: 0.06, jA: NECK, jB: CHEST, t: 0.4 },
  ],
  { radial: 20, capBottom: true, capTop: true },
);

// Sleeves and hands.
for (const side of [-1, 1]) {
  const sh = side > 0 ? SH_L : SH_R;
  const ua = side > 0 ? UA_L : UA_R;
  const la = side > 0 ? LA_L : LA_R;
  const hand = side > 0 ? HAND_L : HAND_R;
  const sx = side;
  addTube(jacket, [sx * 0.19, 1.39, 0], [sx * 0.28, 1.36, 0], 0.072, 0.068, { jA: sh, jB: ua, radial: 14 });
  addTube(jacket, [sx * 0.28, 1.36, 0], [sx * 0.46, 1.12, 0], 0.066, 0.05, { jA: ua, jB: la, radial: 14 });
  addTube(jacket, [sx * 0.46, 1.12, 0], [sx * 0.59, 0.915, 0], 0.05, 0.038, { jA: la, jB: hand, radial: 14 });
  addTube(hands, [sx * 0.59, 0.915, 0], [sx * 0.69, 0.775, 0.025], 0.042, 0.03, { jA: hand, radial: 12, color: [0.78, 0.6, 0.47, 1] });
  addTube(hands, [sx * 0.615, 0.89, 0.02], [sx * 0.55, 0.825, 0.075], 0.018, 0.014, { jA: hand, radial: 8, color: [0.76, 0.58, 0.45, 1] });
}

// Trousers.
for (const side of [-1, 1]) {
  const ul = side > 0 ? UL_L : UL_R;
  const ll = side > 0 ? LL_L : LL_R;
  const foot = side > 0 ? FOOT_L : FOOT_R;
  addTube(trousers, [side * 0.095, 0.92, 0], [side * 0.1, 0.48, 0], 0.088, 0.068, { jA: ul, jB: ll, radial: 14 });
  addTube(trousers, [side * 0.1, 0.48, 0], [side * 0.1, 0.09, 0], 0.066, 0.05, { jA: ll, jB: foot, radial: 14 });
  addRingBody(
    boots,
    [
      { x: side * 0.1, y: 0.085, z: -0.025, rx: 0.056, rz: 0.068, jA: foot },
      { x: side * 0.1, y: 0.06, z: 0.075, rx: 0.058, rz: 0.085, jA: foot },
      { x: side * 0.1, y: 0.045, z: 0.145, rx: 0.05, rz: 0.045, jA: foot },
    ],
    { radial: 14, capBottom: true, capTop: true, tangentFn: () => [0, 1, 0] },
  );
}

// High-visibility vest shell with reflective bands driven by vertex colors.
addRingBody(
  vest,
  [
    { x: 0, y: 1.045, z: 0, rx: 0.172, rz: 0.122, jA: HIPS, jB: SPINE, t: 0.3 },
    { x: 0, y: 1.085, z: 0, rx: 0.176, rz: 0.125, jA: SPINE, jB: HIPS, t: 0.6 },
    { x: 0, y: 1.125, z: 0, rx: 0.179, rz: 0.127, jA: SPINE, jB: CHEST, t: 0.3 },
    { x: 0, y: 1.175, z: 0, rx: 0.184, rz: 0.132, jA: SPINE, jB: CHEST, t: 0.55 },
    { x: 0, y: 1.245, z: 0, rx: 0.196, rz: 0.136, jA: CHEST, jB: SPINE, t: 0.8 },
    { x: 0, y: 1.3, z: 0, rx: 0.202, rz: 0.134, jA: CHEST },
    { x: 0, y: 1.345, z: 0, rx: 0.196, rz: 0.126, jA: CHEST },
    { x: 0, y: 1.385, z: 0, rx: 0.165, rz: 0.112, jA: CHEST },
  ],
  {
    radial: 22,
    colorFn: (position) => {
      if (position[1] < 1.065 || position[1] > 1.37) return TRIM;
      if (Math.abs(position[1] - 1.1) < 0.022 || Math.abs(position[1] - 1.31) < 0.022) return REFLECT;
      return ORANGE;
    },
  },
);

// Visor band around the eyes.
addRingBody(
  visor,
  [
    { x: 0, y: 1.598, z: 0.012, rx: 0.101, rz: 0.113, jA: HEAD },
    { x: 0, y: 1.636, z: 0.012, rx: 0.099, rz: 0.111, jA: HEAD },
  ],
  { radial: 18 },
);

// Hardware: belt, chest strap, and buckle.
addRingBody(
  hardware,
  [
    { x: 0, y: 1.012, z: 0, rx: 0.17, rz: 0.121, jA: HIPS },
    { x: 0, y: 1.043, z: 0, rx: 0.17, rz: 0.121, jA: HIPS },
  ],
  { radial: 20 },
);
addBox(hardware, [0, 1.028, 0.128], [0.03, 0.022, 0.008], [1, 1, 1, 1], HIPS);
addBox(hardware, [0.06, 1.28, 0.136], [0.028, 0.036, 0.008], [1, 1, 1, 1], CHEST);
addBox(hardware, [-0.06, 1.28, 0.136], [0.028, 0.036, 0.008], [1, 1, 1, 1], CHEST);

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

const materials = [
  {
    name: 'TechnicianSkin',
    pbrMetallicRoughness: { baseColorFactor: [0.6, 0.44, 0.33, 1], metallicFactor: 0, roughnessFactor: 0.58 },
  },
  {
    name: 'TechnicianJacket',
    pbrMetallicRoughness: { baseColorFactor: [0.11, 0.15, 0.21, 1], metallicFactor: 0, roughnessFactor: 0.78 },
  },
  {
    name: 'TechnicianVest',
    pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.05, roughnessFactor: 0.7 },
  },
  {
    name: 'TechnicianVisor',
    pbrMetallicRoughness: { baseColorFactor: [0.04, 0.19, 0.23, 1], metallicFactor: 0.2, roughnessFactor: 0.14 },
    emissiveFactor: [0.02, 0.08, 0.1],
    extensions: {
      KHR_materials_clearcoat: { clearcoatFactor: 1, clearcoatRoughnessFactor: 0.06 },
      KHR_materials_specular: { specularFactor: 1, specularColorFactor: [0.8, 0.95, 1] },
    },
  },
  {
    name: 'TechnicianBoots',
    pbrMetallicRoughness: { baseColorFactor: [0.045, 0.045, 0.05, 1], metallicFactor: 0, roughnessFactor: 0.62 },
  },
  {
    name: 'TechnicianHardware',
    pbrMetallicRoughness: { baseColorFactor: [0.55, 0.57, 0.6, 1], metallicFactor: 0.9, roughnessFactor: 0.34 },
  },
  {
    name: 'TechnicianTrousers',
    pbrMetallicRoughness: { baseColorFactor: [0.09, 0.1, 0.12, 1], metallicFactor: 0, roughnessFactor: 0.84 },
  },
];

// ---------------------------------------------------------------------------
// Binary buffers, accessors, mesh and skin
// ---------------------------------------------------------------------------

const writer = new GlbWriter();

function pushPrimitive(primitive) {
  const vertexCount = primitive.positions.length / 3;
  const positionAccessor = writer.accessor(Float32Array.from(primitive.positions), 'VEC3', {
    target: ARRAY_BUFFER,
    min: [Math.min(...primitive.positions.filter((_, i) => i % 3 === 0)), -Infinity, -Infinity],
    max: [Infinity, Infinity, Infinity],
  });
  // Compute exact bounds for POSITION (required by glTF).
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < primitive.positions.length; i += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], primitive.positions[i + axis]);
      max[axis] = Math.max(max[axis], primitive.positions[i + axis]);
    }
  }
  writer.accessors[positionAccessor].min = min;
  writer.accessors[positionAccessor].max = max;
  const normalAccessor = writer.accessor(Float32Array.from(primitive.normals), 'VEC3', { target: ARRAY_BUFFER });
  const tangentAccessor = writer.accessor(Float32Array.from(primitive.tangents), 'VEC4', { target: ARRAY_BUFFER });
  const uvAccessor = writer.accessor(Float32Array.from(primitive.uvs), 'VEC2', { target: ARRAY_BUFFER });
  const colorAccessor = writer.accessor(Float32Array.from(primitive.colors), 'VEC4', { target: ARRAY_BUFFER });
  const jointAccessor = writer.accessor(Uint8Array.from(primitive.joints), 'VEC4', {
    target: ARRAY_BUFFER,
    componentType: UINT8,
  });
  const weightAccessor = writer.accessor(Float32Array.from(primitive.weights), 'VEC4', { target: ARRAY_BUFFER });
  const indexAccessor = writer.accessor(Uint16Array.from(primitive.indices), 'SCALAR', {
    target: ELEMENT_ARRAY_BUFFER,
    componentType: UINT16,
  });
  const gltf = {
    attributes: {
      POSITION: positionAccessor,
      NORMAL: normalAccessor,
      TANGENT: tangentAccessor,
      TEXCOORD_0: uvAccessor,
      COLOR_0: colorAccessor,
      JOINTS_0: jointAccessor,
      WEIGHTS_0: weightAccessor,
    },
    indices: indexAccessor,
    material: primitive.material,
    mode: 4,
  };
  if (Array.isArray(primitive.morphs)) {
    gltf.targets = primitive.morphs.map((deltas) => {
      const targetMin = [Infinity, Infinity, Infinity];
      const targetMax = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < deltas.length; i += 3) {
        for (let axis = 0; axis < 3; axis += 1) {
          targetMin[axis] = Math.min(targetMin[axis], deltas[i + axis]);
          targetMax[axis] = Math.max(targetMax[axis], deltas[i + axis]);
        }
      }
      return {
        POSITION: writer.accessor(Float32Array.from(deltas), 'VEC3', {
          target: ARRAY_BUFFER,
          min: targetMin,
          max: targetMax,
        }),
      };
    });
  }
  return gltf;
}

const primitives = [head, hands, jacket, vest, visor, boots, hardware, trousers].map(pushPrimitive);

// Inverse bind matrices (column-major translation-only inverse).
const inverseBindMatrices = [];
const jointNodes = [];
for (const [, [x, y, z]] of BONES) {
  inverseBindMatrices.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1);
}
const ibmAccessor = writer.accessor(Float32Array.from(inverseBindMatrices), 'MAT4', { count: BONES.length, componentType: FLOAT });

// Joint nodes with local translations and child lists.
const nodes = [{ name: 'BenchmarkTechnician', children: [1, MESH_NODE] }];
const childrenByBone = BONES.map(() => []);
BONES.forEach(([, , parent], index) => {
  if (parent >= 0) childrenByBone[parent].push(index + 1);
  jointNodes.push(index + 1);
});
BONES.forEach(([name, [x, y, z], parent], index) => {
  const parentPos = parent >= 0 ? BONES[parent][1] : [0, 0, 0];
  const local = [x - parentPos[0], y - parentPos[1], z - parentPos[2]];
  const node = { name, translation: local };
  if (childrenByBone[index].length > 0) node.children = childrenByBone[index];
  nodes.push(node);
});
nodes.push({ name: 'TechnicianBody', mesh: 0, skin: 0 });

// ---------------------------------------------------------------------------
// Animations
// ---------------------------------------------------------------------------

const axisQuat = (axis, angle) => {
  const half = angle / 2;
  const s = Math.sin(half);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(half)];
};
const X = [1, 0, 0];
const Y = [0, 1, 0];
const Z = [0, 0, 1];

function rotationSampler(times, axis, angles) {
  const input = writer.accessor(Float32Array.from(times), 'SCALAR', {
    min: [Math.min(...times)],
    max: [Math.max(...times)],
  });
  const output = writer.accessor(Float32Array.from(angles.flatMap((angle) => axisQuat(axis, angle))), 'VEC4');
  return { input, output };
}

function translationSampler(times, vectors) {
  const input = writer.accessor(Float32Array.from(times), 'SCALAR', {
    min: [Math.min(...times)],
    max: [Math.max(...times)],
  });
  const output = writer.accessor(Float32Array.from(vectors.flat()), 'VEC3');
  return { input, output };
}

function weightSampler(times, rows) {
  const input = writer.accessor(Float32Array.from(times), 'SCALAR', {
    min: [Math.min(...times)],
    max: [Math.max(...times)],
  });
  const output = writer.accessor(Float32Array.from(rows.flat()), 'SCALAR', {
    count: times.length * rows[0].length,
  });
  return { input, output };
}

const nodeOf = (bone) => bone + 1;

function makeClip(name, times, channels) {
  const samplers = [];
  const gltfChannels = [];
  for (const channel of channels) {
    let sampler;
    if (channel.kind === 'rotation') sampler = rotationSampler(times, channel.axis, channel.values);
    else if (channel.kind === 'translation') sampler = translationSampler(times, channel.values);
    else sampler = weightSampler(times, channel.values);
    samplers.push(sampler);
    gltfChannels.push({
      sampler: samplers.length - 1,
      target: { node: channel.node, path: channel.path ?? channel.kind },
    });
  }
  return { name, samplers, channels: gltfChannels };
}

const hipRest = BONES[HIPS][1];
const hipsBob = (values) => values.map((dy) => [hipRest[0], hipRest[1] + dy, hipRest[2]]);

const idleTimes = [0, 0.5, 1, 1.5, 2];
const walkTimes = [0, 0.25, 0.5, 0.75, 1];
const runTimes = [0, 0.175, 0.35, 0.525, 0.7];
const waveTimes = [0, 0.6, 1.2, 1.8, 2.4];

const animations = [
  makeClip('Idle', idleTimes, [
    { kind: 'rotation', node: nodeOf(SPINE), axis: Z, values: [0, 0.025, 0, -0.025, 0] },
    { kind: 'rotation', node: nodeOf(CHEST), axis: X, values: [0, 0.035, 0.01, -0.02, 0] },
    { kind: 'rotation', node: nodeOf(HEAD), axis: Y, values: [0, 0.07, 0, -0.07, 0] },
    { kind: 'rotation', node: nodeOf(UA_L), axis: Z, values: [0, 0.035, 0, -0.025, 0] },
    { kind: 'rotation', node: nodeOf(UA_R), axis: Z, values: [0, -0.035, 0, 0.025, 0] },
    { kind: 'translation', node: nodeOf(HIPS), values: hipsBob([0, 0.006, 0, -0.004, 0]) },
    { kind: 'weights', node: MESH_NODE, path: 'weights', values: [[0, 0], [0.15, 0.02], [0, 0], [0.1, 0], [0, 0]] },
  ]),
  makeClip('Walk', walkTimes, [
    { kind: 'rotation', node: nodeOf(UL_L), axis: X, values: [0.42, 0, -0.42, 0, 0.42] },
    { kind: 'rotation', node: nodeOf(UL_R), axis: X, values: [-0.42, 0, 0.42, 0, -0.42] },
    { kind: 'rotation', node: nodeOf(LL_L), axis: X, values: [0, 0.52, 0, 0.12, 0] },
    { kind: 'rotation', node: nodeOf(LL_R), axis: X, values: [0, 0.12, 0, 0.52, 0] },
    { kind: 'rotation', node: nodeOf(UA_L), axis: X, values: [-0.34, 0, 0.34, 0, -0.34] },
    { kind: 'rotation', node: nodeOf(UA_R), axis: X, values: [0.34, 0, -0.34, 0, 0.34] },
    { kind: 'rotation', node: nodeOf(LA_L), axis: X, values: [-0.28, -0.16, -0.28, -0.38, -0.28] },
    { kind: 'rotation', node: nodeOf(LA_R), axis: X, values: [-0.28, -0.38, -0.28, -0.16, -0.28] },
    { kind: 'rotation', node: nodeOf(SPINE), axis: Y, values: [0, 0.08, 0, -0.08, 0] },
    { kind: 'rotation', node: nodeOf(HEAD), axis: Y, values: [0, -0.04, 0, 0.04, 0] },
    { kind: 'translation', node: nodeOf(HIPS), values: hipsBob([-0.015, 0.005, -0.015, 0.005, -0.015]) },
  ]),
  makeClip('Run', runTimes, [
    { kind: 'rotation', node: nodeOf(UL_L), axis: X, values: [0.72, 0.05, -0.72, 0.05, 0.72] },
    { kind: 'rotation', node: nodeOf(UL_R), axis: X, values: [-0.72, 0.05, 0.72, 0.05, -0.72] },
    { kind: 'rotation', node: nodeOf(LL_L), axis: X, values: [-0.2, 0.95, 0.1, 0.3, -0.2] },
    { kind: 'rotation', node: nodeOf(LL_R), axis: X, values: [0.1, 0.3, -0.2, 0.95, 0.1] },
    { kind: 'rotation', node: nodeOf(UA_L), axis: X, values: [-0.62, 0, 0.62, 0, -0.62] },
    { kind: 'rotation', node: nodeOf(UA_R), axis: X, values: [0.62, 0, -0.62, 0, 0.62] },
    { kind: 'rotation', node: nodeOf(LA_L), axis: X, values: [-0.9, -0.75, -0.9, -1.05, -0.9] },
    { kind: 'rotation', node: nodeOf(LA_R), axis: X, values: [-0.9, -1.05, -0.9, -0.75, -0.9] },
    { kind: 'rotation', node: nodeOf(SPINE), axis: X, values: [-0.15, -0.11, -0.15, -0.11, -0.15] },
    { kind: 'rotation', node: nodeOf(SPINE), axis: Y, values: [0, 0.12, 0, -0.12, 0] },
    { kind: 'rotation', node: nodeOf(HEAD), axis: X, values: [0.1, 0.08, 0.1, 0.08, 0.1] },
    { kind: 'rotation', node: nodeOf(CHEST), axis: X, values: [0.08, 0.06, 0.08, 0.06, 0.08] },
    { kind: 'translation', node: nodeOf(HIPS), values: hipsBob([-0.055, 0.01, -0.055, 0.01, -0.055]) },
  ]),
  makeClip('Wave', waveTimes, [
    { kind: 'rotation', node: nodeOf(SH_R), axis: Z, values: [0, -0.25, -0.32, -0.25, 0] },
    { kind: 'rotation', node: nodeOf(UA_R), axis: Z, values: [0, -1.15, -1.65, -1.15, 0] },
    { kind: 'rotation', node: nodeOf(LA_R), axis: X, values: [0, -0.25, 0.35, -0.25, 0] },
    { kind: 'rotation', node: nodeOf(LA_R), axis: Z, values: [0, -0.2, -0.55, -0.2, 0] },
    { kind: 'rotation', node: nodeOf(UA_L), axis: Y, values: [0, 0.08, 0, -0.06, 0] },
    { kind: 'rotation', node: nodeOf(SPINE), axis: Y, values: [0, -0.12, -0.04, 0.12, 0] },
    { kind: 'rotation', node: nodeOf(HEAD), axis: Y, values: [0, 0.22, 0.06, -0.22, 0] },
    { kind: 'rotation', node: nodeOf(HEAD), axis: X, values: [0, -0.06, 0.03, -0.06, 0] },
    {
      kind: 'weights',
      node: MESH_NODE,
      path: 'weights',
      values: [[0, 0], [0.65, 0.3], [0.3, 0.12], [0.85, 0.45], [0, 0]],
    },
  ]),
];

const extensionsUsed = ['KHR_materials_clearcoat', 'KHR_materials_specular'];

const glb = writer.finish({
  asset: { version: '2.0', generator: 'Nexus3D benchmark character generator' },
  extensionsUsed,
  scene: 0,
  scenes: [{ name: 'BenchmarkTechnicianScene', nodes: [0] }],
  nodes,
  meshes: [
    {
      name: 'TechnicianMesh',
      primitives,
      weights: [0, 0],
      extras: { targetNames: ['browRaise', 'jawOpen'] },
    },
  ],
  skins: [{ name: 'TechnicianRig', joints: jointNodes, skeleton: 1, inverseBindMatrices: ibmAccessor }],
  materials,
  animations,
});

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, glb);
const vertexCount = primitives.reduce((sum, prim) => sum + 0, 0);
console.log(`Wrote ${OUT} (${glb.length} bytes)`);
void vertexCount;
