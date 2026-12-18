// Generates the original CC0 procedural GLB models used by the Phase 10 showcase.
// Usage: node scripts/generate-showcase-models.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'demo', 'showcase-assets', 'models', 'generated');

const DEG = Math.PI / 180;

function identityMatrix() {
  return [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ];
}

// Row-major 4x4: rotation Rz * Ry * Rx, then scale, then translation.
function composeMatrix({ position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const [rx, ry, rz] = rotation.map((value) => value * DEG);
  const [sx, sy, sz] = Array.isArray(scale) ? scale : [scale, scale, scale];
  const cx = Math.cos(rx), sxr = Math.sin(rx);
  const cy = Math.cos(ry), syr = Math.sin(ry);
  const cz = Math.cos(rz), szr = Math.sin(rz);
  // R = Rz * Ry * Rx
  const r00 = cz * cy;
  const r01 = cz * syr * sxr - szr * cx;
  const r02 = cz * syr * cx + szr * sxr;
  const r10 = szr * cy;
  const r11 = szr * syr * sxr + cz * cx;
  const r12 = szr * syr * cx - cz * sxr;
  const r20 = -syr;
  const r21 = cy * sxr;
  const r22 = cy * cx;
  return [
    r00 * sx, r01 * sy, r02 * sz, position[0],
    r10 * sx, r11 * sy, r12 * sz, position[1],
    r20 * sx, r21 * sy, r22 * sz, position[2],
    0, 0, 0, 1,
  ];
}

function transformPoint(m, p) {
  return [
    m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
    m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
    m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
  ];
}

// Normal matrix: inverse-transpose of the upper-left 3x3 of the rotation-scale matrix.
function normalMatrix(m) {
  const a = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
  // Columns of R*S are a0=(m0,m4,m8), a1=(m1,m5,m9), a2=(m2,m6,m10).
  // Inverse-transpose rows are normalized columns of R*S (since scale is diagonal and R orthonormal).
  const c0 = [m[0], m[4], m[8]];
  const c1 = [m[1], m[5], m[9]];
  const c2 = [m[2], m[6], m[10]];
  const norm = (v) => {
    const len = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / len, v[1] / len, v[2] / len];
  };
  void a;
  return [norm(c0), norm(c1), norm(c2)];
}

function transformNormal(nm, n) {
  // nm rows are inverse-transpose columns: normal' = sum(n_i * nm[i]).
  const x = nm[0][0] * n[0] + nm[1][0] * n[1] + nm[2][0] * n[2];
  const y = nm[0][1] * n[0] + nm[1][1] * n[1] + nm[2][1] * n[2];
  const z = nm[0][2] * n[0] + nm[1][2] * n[1] + nm[2][2] * n[2];
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function normalize(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}
function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

class ModelBuilder {
  constructor(materials) {
    this.materials = materials;
    this.primitives = materials.map(() => ({ positions: [], normals: [], indices: [] }));
  }

  add(material, geometry, transform) {
    const target = this.primitives[material];
    if (target === undefined) throw new Error(`Unknown material index ${material}`);
    const matrix = composeMatrix(transform);
    const nm = normalMatrix(matrix);
    const base = target.positions.length / 3;
    for (let i = 0; i < geometry.positions.length; i += 3) {
      const p = transformPoint(matrix, [
        geometry.positions[i],
        geometry.positions[i + 1],
        geometry.positions[i + 2],
      ]);
      target.positions.push(p[0], p[1], p[2]);
      const n = transformNormal(nm, [
        geometry.normals[i],
        geometry.normals[i + 1],
        geometry.normals[i + 2],
      ]);
      target.normals.push(n[0], n[1], n[2]);
    }
    for (const index of geometry.indices) target.indices.push(base + index);
  }

  build(name) {
    const primitives = [];
    for (let m = 0; m < this.primitives.length; m += 1) {
      const primitive = this.primitives[m];
      if (primitive.indices.length === 0) continue;
      primitives.push({
        material: m,
        positions: new Float32Array(primitive.positions),
        normals: new Float32Array(primitive.normals),
        indices: primitive.indices,
      });
    }
    return buildGlb(name, this.materials, primitives);
  }
}

function buildGlb(name, materials, primitives) {
  const chunks = [];
  let byteLength = 0;
  const bufferViews = [];
  const accessors = [];
  const pushBuffer = (typedArray, target) => {
    const pad = (4 - (byteLength % 4)) % 4;
    if (pad > 0) {
      chunks.push(Buffer.alloc(pad));
      byteLength += pad;
    }
    const bytes = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    bufferViews.push({
      buffer: 0,
      byteOffset: byteLength,
      byteLength: bytes.length,
      ...(target !== undefined ? { target } : {}),
    });
    chunks.push(bytes);
    byteLength += bytes.length;
    return bufferViews.length - 1;
  };
  const jsonPrimitives = [];
  for (const primitive of primitives) {
    const vertexCount = primitive.positions.length / 3;
    const positionView = pushBuffer(primitive.positions, 34962);
    const normalView = pushBuffer(primitive.normals, 34962);
    const indexArray =
      vertexCount > 65535 ? Uint32Array.from(primitive.indices) : Uint16Array.from(primitive.indices);
    const indexView = pushBuffer(indexArray, 34963);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < primitive.positions.length; i += 3) {
      for (let axis = 0; axis < 3; axis += 1) {
        const value = primitive.positions[i + axis];
        if (value < min[axis]) min[axis] = value;
        if (value > max[axis]) max[axis] = value;
      }
    }
    accessors.push({
      bufferView: positionView,
      componentType: 5126,
      count: vertexCount,
      type: 'VEC3',
      min,
      max,
    });
    const positionAccessor = accessors.length - 1;
    accessors.push({
      bufferView: normalView,
      componentType: 5126,
      count: vertexCount,
      type: 'VEC3',
    });
    const normalAccessor = accessors.length - 1;
    accessors.push({
      bufferView: indexView,
      componentType: vertexCount > 65535 ? 5125 : 5123,
      count: primitive.indices.length,
      type: 'SCALAR',
    });
    const indexAccessor = accessors.length - 1;
    jsonPrimitives.push({
      attributes: { POSITION: positionAccessor, NORMAL: normalAccessor },
      indices: indexAccessor,
      material: primitive.material,
      mode: 4,
    });
  }
  const binPad = (4 - (byteLength % 4)) % 4;
  if (binPad > 0) {
    chunks.push(Buffer.alloc(binPad));
    byteLength += binPad;
  }
  const extensionsUsed = [];
  for (const material of materials) {
    for (const extensionName of Object.keys(material.extensions ?? {})) {
      if (!extensionsUsed.includes(extensionName)) extensionsUsed.push(extensionName);
    }
  }
  const json = {
    asset: { version: '2.0', generator: 'Nexus3D showcase procedural model generator' },
    ...(extensionsUsed.length > 0 ? { extensionsUsed } : {}),
    scene: 0,
    scenes: [{ name, nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: jsonPrimitives }],
    materials,
    buffers: [{ byteLength }],
    bufferViews,
    accessors,
  };
  const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonPad = (4 - (jsonBuffer.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonBuffer, Buffer.alloc(jsonPad, 0x20)]);
  const binChunk = Buffer.concat(chunks);
  const totalLength = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binChunk.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binChunk]);
}

// ---------------------------------------------------------------------------
// Geometry primitives
// ---------------------------------------------------------------------------

function orientClosedFaces(vertices, faces, center) {
  // vertices: array of [x,y,z]; faces: array of index arrays (triangles/quads).
  // Returns flat-shaded positions/normals/indices facing away from center.
  const positions = [];
  const normals = [];
  const indices = [];
  for (const face of faces) {
    const a = vertices[face[0]];
    const b = vertices[face[1]];
    const c = vertices[face[2]];
    let normal = normalize(cross(sub(b, a), sub(c, a)));
    const faceCenter = [0, 0, 0];
    for (const index of face) {
      const p = vertices[index];
      faceCenter[0] += p[0] / face.length;
      faceCenter[1] += p[1] / face.length;
      faceCenter[2] += p[2] / face.length;
    }
    const facing = dot(normal, sub(faceCenter, center));
    const ordered = facing >= 0 ? face : [...face].reverse();
    if (facing < 0) normal = [-normal[0], -normal[1], -normal[2]];
    const base = positions.length / 3;
    for (const index of ordered) {
      const p = vertices[index];
      positions.push(p[0], p[1], p[2]);
      normals.push(normal[0], normal[1], normal[2]);
    }
    for (let i = 1; i + 1 < ordered.length; i += 1) {
      indices.push(base, base + i, base + i + 1);
    }
  }
  return { positions, normals, indices };
}

function box(w, h, d) {
  const x = w / 2, y = h / 2, z = d / 2;
  const vertices = [
    [-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z],
    [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z],
  ];
  const faces = [
    [0, 1, 2, 3], [4, 5, 6, 7],
    [0, 1, 5, 4], [3, 2, 6, 7],
    [0, 3, 7, 4], [1, 2, 6, 5],
  ];
  return orientClosedFaces(vertices, faces, [0, 0, 0]);
}

function chamferedRing(w, h, c, yCenter = 0) {
  const hw = w / 2, hh = h / 2;
  const cc = Math.min(c, hw * 0.45, hh * 0.45);
  const points = [
    [hw, -(hh - cc)],
    [hw, hh - cc],
    [hw - cc, hh],
    [-(hw - cc), hh],
    [-hw, hh - cc],
    [-hw, -(hh - cc)],
    [-(hw - cc), -hh],
    [hw - cc, -hh],
  ];
  return points.map(([px, py]) => [px, py + yCenter]);
}

function loft(sections) {
  // sections: [{ z, w, h, y, c }] ordered from back (low z) to front (high z).
  const rings = sections.map((section) => ({
    z: section.z,
    points: chamferedRing(section.w, section.h, section.c ?? 0.1, section.y ?? 0),
  }));
  const vertices = [];
  const faces = [];
  const ringSize = rings[0].points.length;
  for (const ring of rings) {
    for (const [px, py] of ring.points) vertices.push([px, py, ring.z]);
  }
  // Collapse duplicate centerline radius logic: compute center from first ring center.
  for (let r = 0; r + 1 < rings.length; r += 1) {
    const baseA = r * ringSize;
    const baseB = (r + 1) * ringSize;
    for (let i = 0; i < ringSize; i += 1) {
      const j = (i + 1) % ringSize;
      faces.push([baseA + i, baseA + j, baseB + j, baseB + i]);
    }
  }
  // Caps.
  const backBase = 0;
  const frontBase = (rings.length - 1) * ringSize;
  const backCenter = vertices.length;
  vertices.push([0, sections[0].y ?? 0, rings[0].z]);
  const frontCenter = vertices.length;
  vertices.push([0, sections[sections.length - 1].y ?? 0, rings[rings.length - 1].z]);
  for (let i = 0; i < ringSize; i += 1) {
    const j = (i + 1) % ringSize;
    faces.push([backCenter, backBase + i, backBase + j]);
    faces.push([frontCenter, frontBase + i, frontBase + j]);
  }
  // Use a center point inside the hull for outward orientation.
  const center = [0, sections.reduce((sum, s) => sum + (s.y ?? 0), 0) / sections.length, 0];
  return orientClosedFaces(vertices, faces, center);
}

function prism(points2D, depth, plane = 'xz') {
  // Convex polygon extruded by depth around its plane. Points are [a,b] mapped by plane:
  // 'xz': (x, z) with thickness on Y; 'yz': (z, y) with thickness on X; 'xy': (x, y) with thickness on Z.
  const half = depth / 2;
  const to3D = (point, offset) => {
    if (plane === 'xz') return [point[0], offset, point[1]];
    if (plane === 'yz') return [offset, point[1], point[0]];
    return [point[0], point[1], offset];
  };
  const vertices = [];
  const frontBase = vertices.length;
  for (const point of points2D) vertices.push(to3D(point, half));
  const backBase = vertices.length;
  for (const point of points2D) vertices.push(to3D(point, -half));
  const n = points2D.length;
  const faces = [];
  faces.push(Array.from({ length: n }, (_, i) => frontBase + i));
  faces.push(Array.from({ length: n }, (_, i) => backBase + n - 1 - i));
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    faces.push([frontBase + i, frontBase + j, backBase + j, backBase + i]);
  }
  const center3D = (() => {
    let cx = 0, cy = 0, cz = 0;
    for (const v of vertices) {
      cx += v[0]; cy += v[1]; cz += v[2];
    }
    return [cx / vertices.length, cy / vertices.length, cz / vertices.length];
  })();
  return orientClosedFaces(vertices, faces, center3D);
}

function cylinder(rTop, rBottom, height, radialSegments = 16, caps = true) {
  const positions = [];
  const normals = [];
  const indices = [];
  const half = height / 2;
  // Side.
  for (let i = 0; i <= radialSegments; i += 1) {
    const angle = (i / radialSegments) * Math.PI * 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const slope = (rBottom - rTop) / height;
    const normal = normalize([c, slope, s]);
    positions.push(c * rTop, half, s * rTop, c * rBottom, -half, s * rBottom);
    normals.push(...normal, ...normal);
  }
  for (let i = 0; i < radialSegments; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }
  if (caps) {
    const addCap = (y, radius, up) => {
      const centerIndex = positions.length / 3;
      positions.push(0, y, 0);
      normals.push(0, up ? 1 : -1, 0);
      const ringStart = positions.length / 3;
      for (let i = 0; i < radialSegments; i += 1) {
        const angle = (i / radialSegments) * Math.PI * 2;
        positions.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
        normals.push(0, up ? 1 : -1, 0);
      }
      for (let i = 0; i < radialSegments; i += 1) {
        const a = ringStart + i;
        const b = ringStart + ((i + 1) % radialSegments);
        if (up) indices.push(centerIndex, b, a);
        else indices.push(centerIndex, a, b);
      }
    };
    if (rTop > 0.0001) addCap(half, rTop, true);
    if (rBottom > 0.0001) addCap(-half, rBottom, false);
  }
  return { positions, normals, indices };
}

function sphere(radius, widthSegments = 20, heightSegments = 12) {
  const positions = [];
  const normals = [];
  const indices = [];
  for (let iy = 0; iy <= heightSegments; iy += 1) {
    const v = iy / heightSegments;
    const phi = v * Math.PI;
    for (let ix = 0; ix <= widthSegments; ix += 1) {
      const u = ix / widthSegments;
      const theta = u * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);
      positions.push(nx * radius, ny * radius, nz * radius);
      normals.push(nx, ny, nz);
    }
  }
  for (let iy = 0; iy < heightSegments; iy += 1) {
    for (let ix = 0; ix < widthSegments; ix += 1) {
      const a = iy * (widthSegments + 1) + ix;
      const b = a + widthSegments + 1;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  return { positions, normals, indices };
}

function torus(majorRadius, tubeRadius, radialSegments = 20, tubularSegments = 10) {
  const positions = [];
  const normals = [];
  const indices = [];
  for (let i = 0; i <= radialSegments; i += 1) {
    const u = (i / radialSegments) * Math.PI * 2;
    const cu = Math.cos(u), su = Math.sin(u);
    for (let j = 0; j <= tubularSegments; j += 1) {
      const v = (j / tubularSegments) * Math.PI * 2;
      const cv = Math.cos(v), sv = Math.sin(v);
      const nx = cv * cu, ny = cv * su, nz = sv;
      positions.push((majorRadius + tubeRadius * cv) * cu, (majorRadius + tubeRadius * cv) * su, tubeRadius * sv);
      normals.push(nx, ny, nz);
    }
  }
  for (let i = 0; i < radialSegments; i += 1) {
    for (let j = 0; j < tubularSegments; j += 1) {
      const a = i * (tubularSegments + 1) + j;
      const b = (i + 1) * (tubularSegments + 1) + j;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  return { positions, normals, indices };
}

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------

function material(name, baseColor, metallic, roughness, extra = {}) {
  return {
    name,
    pbrMetallicRoughness: {
      baseColorFactor: [...baseColor, 1],
      metallicFactor: metallic,
      roughnessFactor: roughness,
    },
    ...extra,
  };
}

function glow(name, color, strength = 6) {
  return {
    name,
    pbrMetallicRoughness: {
      baseColorFactor: [color[0] * 0.55, color[1] * 0.55, color[2] * 0.55, 1],
      metallicFactor: 0,
      roughnessFactor: 0.35,
    },
    emissiveFactor: color,
    extensions: { KHR_materials_emissive_strength: { emissiveStrength: strength } },
  };
}

function buildShuttle() {
  const materials = [
    material('ShuttleHull', [0.72, 0.75, 0.79], 0.85, 0.34),
    material('ShuttleAccent', [0.92, 0.32, 0.08], 0.4, 0.42),
    material('ShuttleDark', [0.09, 0.11, 0.14], 0.9, 0.38),
    material('ShuttleCanopy', [0.02, 0.07, 0.11], 0.7, 0.06),
    glow('ShuttleGlow', [0.22, 0.85, 1.0], 7),
  ];
  const HULL = 0, ACCENT = 1, DARK = 2, CANOPY = 3, GLOW = 4;
  const b = new ModelBuilder(materials);

  // Hull: faceted octagonal loft with a tapered nose.
  b.add(HULL, loft([
    { z: -2.15, w: 0.95, h: 0.6, y: 0.92, c: 0.15 },
    { z: -1.6, w: 1.5, h: 0.84, y: 0.95, c: 0.22 },
    { z: 0.55, w: 1.55, h: 0.86, y: 0.95, c: 0.24 },
    { z: 1.5, w: 1.02, h: 0.6, y: 0.9, c: 0.17 },
    { z: 2.2, w: 0.4, h: 0.28, y: 0.84, c: 0.08 },
  ]), {});

  // Raised canopy.
  b.add(CANOPY, loft([
    { z: 0.35, w: 0.62, h: 0.3, y: 1.42, c: 0.12 },
    { z: 1.0, w: 0.52, h: 0.24, y: 1.36, c: 0.1 },
    { z: 1.55, w: 0.2, h: 0.08, y: 1.2, c: 0.03 },
  ]), {});

  // Dorsal spine.
  b.add(DARK, box(0.34, 0.16, 1.5), { position: [0, 1.46, -0.85] });
  b.add(ACCENT, box(0.1, 0.05, 1.3), { position: [0, 1.56, -0.8] });

  // Swept wings (x, z plane). Right and left.
  const wing = [
    [0.62, 0.35],
    [0.62, -0.95],
    [2.15, -1.32],
    [2.3, -0.6],
  ];
  for (const side of [1, -1]) {
    b.add(HULL, prism(wing.map(([x, z]) => [x * side, z]), 0.1, 'xz'), {
      position: [0, 0.9, -0.5],
      rotation: [0, 0, side * -5],
    });
    b.add(ACCENT, prism([[1.95, -1.12], [2.28, -1.28], [2.42, -0.78], [2.15, -0.68]], 0.11, 'xz'), {
      position: [0, 0.9, -0.5],
      rotation: [0, 0, side * -5],
    });
    // Winglet.
    b.add(ACCENT, prism([[2.0, -1.32], [2.4, -1.42], [2.55, -0.95], [2.2, -0.8]], 0.07, 'xz'), {
      position: [side * 0.02, 0.88, -0.5],
      rotation: [0, 0, side * -26],
    });
    // Engine pod.
    b.add(DARK, cylinder(0.25, 0.31, 1.45, 18, true), {
      position: [side * 1.34, 0.86, -1.4],
      rotation: [90, 0, 0],
    });
    b.add(HULL, cylinder(0.33, 0.33, 0.18, 18, true), {
      position: [side * 1.34, 0.86, -0.82],
      rotation: [90, 0, 0],
    });
    // Nozzle glow disc and ring.
    b.add(GLOW, cylinder(0.2, 0.2, 0.05, 18, true), {
      position: [side * 1.34, 0.86, -2.13],
      rotation: [90, 0, 0],
    });
    b.add(GLOW, torus(0.26, 0.045, 18, 6), {
      position: [side * 1.34, 0.86, -2.14],
    });
    // Tail fin (z, y plane).
    b.add(ACCENT, prism([
      [-1.3, 1.0],
      [-2.0, 1.0],
      [-2.34, 1.86],
      [-1.92, 1.86],
    ], 0.1, 'yz'), { position: [0, 0, 0] });
    // Intake vents on the hull sides.
    b.add(DARK, box(0.08, 0.26, 0.5), { position: [side * 0.79, 0.95, 0.35] });
    // Hull side stripe.
    b.add(ACCENT, box(0.045, 0.1, 1.7), { position: [side * 0.8, 0.74, -0.55] });
    // Landing skids.
    for (const z of [-0.95, 0.55]) {
      b.add(DARK, box(0.12, 0.34, 0.42), { position: [side * 0.72, 0.25, z] });
    }
    b.add(DARK, box(0.2, 0.12, 2.2), { position: [side * 0.72, 0.07, -0.15] });
  }

  // Nose sensor lights and chin panel.
  b.add(GLOW, sphere(0.07, 12, 8), { position: [0.22, 0.9, 2.1] });
  b.add(GLOW, sphere(0.07, 12, 8), { position: [-0.22, 0.9, 2.1] });
  b.add(DARK, box(0.5, 0.1, 0.55), { position: [0, 0.58, 0.9] });
  b.add(ACCENT, box(1.4, 0.06, 0.16), { position: [0, 0.52, 1.55] });

  return b.build('showcase-bay-shuttle');
}

function buildReactor() {
  const materials = [
    material('ReactorMetal', [0.19, 0.21, 0.25], 0.92, 0.34),
    material('ReactorCopper', [0.72, 0.42, 0.2], 1.0, 0.28),
    glow('ReactorGlow', [0.18, 0.88, 1.0], 8),
  ];
  const METAL = 0, COPPER = 1, GLOW = 2;
  const b = new ModelBuilder(materials);

  // Base and pedestal.
  b.add(METAL, cylinder(1.45, 1.6, 0.35, 28, true), { position: [0, 0.18, 0] });
  b.add(COPPER, cylinder(1.3, 1.3, 0.08, 28, true), { position: [0, 0.4, 0] });
  b.add(METAL, cylinder(0.5, 0.72, 0.95, 20, true), { position: [0, 0.9, 0] });

  // Main torus ring facing +Z, with copper coils and a glow strip.
  b.add(METAL, torus(1.42, 0.22, 36, 14), { position: [0, 2.35, 0] });
  b.add(COPPER, torus(1.42, 0.075, 40, 10), { position: [0, 2.35, 0.2] });
  b.add(COPPER, torus(1.42, 0.075, 40, 10), { position: [0, 2.35, -0.2] });
  b.add(GLOW, torus(1.42, 0.055, 40, 8), { position: [0, 2.35, 0.26] });

  // Central core.
  b.add(GLOW, sphere(0.46, 24, 16), { position: [0, 2.35, 0], scale: [1, 1, 0.72] });
  b.add(COPPER, torus(0.62, 0.045, 28, 8), { position: [0, 2.35, 0] });
  b.add(METAL, torus(0.78, 0.06, 28, 8), { position: [0, 2.35, 0] });

  // Side pylons and clamps.
  for (const side of [1, -1]) {
    b.add(METAL, box(0.2, 2.05, 0.42), { position: [side * 1.72, 1.4, 0] });
    b.add(METAL, box(0.5, 0.22, 0.5), { position: [side * 1.72, 0.45, 0] });
    b.add(COPPER, box(0.12, 1.2, 0.46), { position: [side * 1.72, 1.5, 0] });
  }
  // Clamps around the ring at 45 degree steps.
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
    b.add(METAL, box(0.36, 0.22, 0.62), {
      position: [Math.cos(angle) * 1.42, 2.35 + Math.sin(angle) * 1.42, 0],
      rotation: [0, 0, (angle * 180) / Math.PI + 90],
    });
  }
  // Top cap.
  b.add(METAL, box(0.9, 0.18, 0.5), { position: [0, 3.98, 0] });
  b.add(GLOW, box(0.5, 0.05, 0.12), { position: [0, 4.09, 0.2] });

  return b.build('showcase-bay-reactor');
}

function buildBoat() {
  const materials = [
    material('BoatHull', [0.42, 0.25, 0.13], 0.05, 0.62),
    material('BoatTrim', [0.78, 0.72, 0.6], 0.1, 0.5),
    material('BoatSail', [0.9, 0.87, 0.78], 0, 0.8, { doubleSided: true }),
    material('BoatMast', [0.32, 0.21, 0.12], 0.05, 0.7),
  ];
  const HULL = 0, TRIM = 1, SAIL = 2, MAST = 3;
  const b = new ModelBuilder(materials);

  // Hull loft along Z (stern -1.8 to bow +2.1). Waterline around y = 0.25.
  b.add(HULL, loft([
    { z: -1.8, w: 1.25, h: 0.62, y: 0.42, c: 0.2 },
    { z: -0.6, w: 1.5, h: 0.66, y: 0.38, c: 0.24 },
    { z: 0.8, w: 1.2, h: 0.62, y: 0.4, c: 0.2 },
    { z: 1.8, w: 0.45, h: 0.5, y: 0.46, c: 0.12 },
    { z: 2.35, w: 0.08, h: 0.34, y: 0.52, c: 0.02 },
  ]), {});
  // Gunwale trim.
  b.add(TRIM, loft([
    { z: -1.82, w: 1.32, h: 0.12, y: 0.72, c: 0.06 },
    { z: -0.6, w: 1.58, h: 0.12, y: 0.7, c: 0.06 },
    { z: 0.8, w: 1.28, h: 0.12, y: 0.7, c: 0.06 },
    { z: 1.9, w: 0.42, h: 0.12, y: 0.7, c: 0.04 },
  ]), {});
  // Mast and boom.
  b.add(MAST, cylinder(0.055, 0.075, 3.6, 10, true), { position: [0, 2.35, 0.25] });
  b.add(MAST, cylinder(0.04, 0.04, 2.1, 8, true), { position: [0, 1.05, -0.75], rotation: [90, 0, 0] });
  // Main sail (z, y plane), slightly bent look through two triangles.
  b.add(SAIL, prism([
    [0.2, 1.2],
    [0.2, 3.95],
    [-1.7, 1.2],
  ], 0.02, 'yz'), { position: [0, 0, 0] });
  b.add(SAIL, prism([
    [0.25, 1.25],
    [0.25, 3.75],
    [1.35, 1.25],
  ], 0.02, 'yz'), { position: [0, 0, 0] });
  // Small tiller/rudder.
  b.add(MAST, box(0.08, 0.5, 0.9), { position: [0, 0.2, -1.85], rotation: [-18, 0, 0] });
  return b.build('showcase-boat');
}

await mkdir(OUT_DIR, { recursive: true });
const models = [
  ['showcase-bay-shuttle.glb', buildShuttle()],
  ['showcase-bay-reactor.glb', buildReactor()],
  ['showcase-boat.glb', buildBoat()],
];
for (const [file, buffer] of models) {
  await writeFile(join(OUT_DIR, file), buffer);
  console.log(`wrote ${file} (${(buffer.length / 1024).toFixed(1)} KB)`);
}
