import type { DecalDesign } from './types.js';

/** Default edge length in pixels of generated decal textures. */
export const DECAL_TEXTURE_SIZE = 128;

const LOGICAL_DECAL_SIZE = 128;

/** Input for one procedural decal texture. */
export interface DecalTextureRequest {
  /** Built-in design. */
  readonly design: DecalDesign;
  /** Text for label, warning, and text designs. */
  readonly text: string;
  /** Deterministic seed. */
  readonly seed: number;
  /** Output edge length in pixels. One of 128, 256, or 512. Default: 128. */
  readonly resolution?: number;
}

/** RGBA bytes of one generated decal texture. Row 0 is the bottom edge (v = 0). */
export interface DecalTextureData {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

const GLYPHS: Readonly<Record<string, string>> = {
  A: '25755',
  B: '65656',
  C: '34443',
  D: '65556',
  E: '74647',
  F: '74644',
  G: '34553',
  H: '55755',
  I: '72227',
  J: '11152',
  K: '55655',
  L: '44447',
  M: '57755',
  N: '57775',
  O: '25552',
  P: '65644',
  Q: '25573',
  R: '65655',
  S: '34216',
  T: '72222',
  U: '55557',
  V: '55552',
  W: '55775',
  X: '55255',
  Y: '55222',
  Z: '71247',
  '0': '75557',
  '1': '26227',
  '2': '61247',
  '3': '61216',
  '4': '55711',
  '5': '74616',
  '6': '34757',
  '7': '71222',
  '8': '75757',
  '9': '75716',
  '-': '00700',
  '.': '00002',
  '/': '11244',
  ':': '02020',
  ' ': '00000',
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function hash(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const a = hash(ix, iy, seed);
  const b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed);
  const d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function fbm(x: number, y: number, seed: number, octaves: number): number {
  let amplitude = 1;
  let frequency = 1;
  let total = 0;
  let norm = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    total += valueNoise(x * frequency, y * frequency, seed + octave * 1013) * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return total / norm;
}

/** Normalizes text to the supported uppercase glyph set. */
export function normalizeDecalText(text: string): string {
  return text
    .toUpperCase()
    .replace(/[^A-Z0-9 .\-/:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}

function splitLines(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current.length === 0 ? word : `${current} ${word}`;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current.length > 0) lines.push(current);
      current = word.slice(0, maxChars);
    }
  }
  if (current.length > 0) lines.push(current);
  return lines.slice(0, 2);
}

interface Canvas {
  /** Output edge length in pixels. */
  readonly size: number;
  /** Logical drawing grid edge length; the grid is scaled to the output size. */
  readonly logicalSize: number;
  readonly data: Uint8Array;
  put(x: number, y: number, r: number, g: number, b: number, a: number): void;
  fillRect(x: number, y: number, w: number, h: number, r: number, g: number, b: number, a: number): void;
}

function createCanvas(resolution: number): Canvas {
  const pixelScale = Math.max(1, Math.round(resolution / LOGICAL_DECAL_SIZE));
  const size = LOGICAL_DECAL_SIZE * pixelScale;
  const data = new Uint8Array(size * size * 4);
  const put = (x: number, y: number, r: number, g: number, b: number, a: number): void => {
    if (x < 0 || y < 0 || x >= LOGICAL_DECAL_SIZE || y >= LOGICAL_DECAL_SIZE) return;
    const baseX = x * pixelScale;
    const baseY = y * pixelScale;
    for (let py = baseY; py < baseY + pixelScale; py += 1) {
      for (let px = baseX; px < baseX + pixelScale; px += 1) {
        const offset = (py * size + px) * 4;
        data[offset] = r;
        data[offset + 1] = g;
        data[offset + 2] = b;
        data[offset + 3] = a;
      }
    }
  };
  return {
    size,
    logicalSize: LOGICAL_DECAL_SIZE,
    data,
    put,
    fillRect(x, y, w, h, r, g, b, a) {
      for (let py = y; py < y + h; py += 1) {
        for (let px = x; px < x + w; px += 1) put(px, py, r, g, b, a);
      }
    },
  };
}

function drawText(
  canvas: Canvas,
  text: string,
  topY: number,
  scale: number,
  r: number,
  g: number,
  b: number,
  a: number,
): void {
  const totalCols = text.length * 4 - 1;
  const startX = Math.floor((canvas.logicalSize - totalCols * scale) / 2);
  for (let index = 0; index < text.length; index += 1) {
    const glyph = GLYPHS[text[index] ?? ' '] ?? GLYPHS[' '] ?? '00000';
    for (let row = 0; row < 5; row += 1) {
      const bits = Number.parseInt(glyph[row] ?? '0', 10);
      for (let col = 0; col < 3; col += 1) {
        if ((bits & (4 >> col)) === 0) continue;
        canvas.fillRect(
          startX + (index * 4 + col) * scale,
          topY - (row + 1) * scale,
          scale,
          scale,
          r,
          g,
          b,
          a,
        );
      }
    }
  }
}

function textScale(lines: readonly string[], maxWidth: number, maxScale: number): number {
  const longest = Math.max(1, ...lines.map((line) => line.length));
  return Math.max(1, Math.min(maxScale, Math.floor(maxWidth / (longest * 4 - 1))));
}

function drawTextBlock(
  canvas: Canvas,
  lines: readonly string[],
  centerY: number,
  scale: number,
  r: number,
  g: number,
  b: number,
  a: number,
): void {
  const lineHeight = 7 * scale;
  const total = lines.length * lineHeight - 2 * scale;
  const top = Math.round(centerY + total / 2);
  lines.forEach((line, index) => drawText(canvas, line, top - index * lineHeight, scale, r, g, b, a));
}

function drawWarning(canvas: Canvas): void {
  const top = { x: 64, y: 114 };
  const left = { x: 8, y: 16 };
  const right = { x: 120, y: 16 };
  const edge = (a: { x: number; y: number }, b: { x: number; y: number }, px: number, py: number): number =>
    (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
  const length = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(b.x - a.x, b.y - a.y);
  for (let y = 0; y < LOGICAL_DECAL_SIZE; y += 1) {
    for (let x = 0; x < LOGICAL_DECAL_SIZE; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const e1 = edge(left, right, px, py);
      const e2 = edge(right, top, px, py);
      const e3 = edge(top, left, px, py);
      const inside = (e1 >= 0 && e2 >= 0 && e3 >= 0) || (e1 <= 0 && e2 <= 0 && e3 <= 0);
      if (!inside) continue;
      const border = Math.min(
        Math.abs(e1) / length(left, right),
        Math.abs(e2) / length(right, top),
        Math.abs(e3) / length(top, left),
      );
      if (border < 5) {
        canvas.put(x, y, 24, 24, 26, 255);
      } else if (x >= 58 && x <= 69 && y >= 46 && y <= 92) {
        canvas.put(x, y, 24, 24, 26, 255);
      } else if (x >= 58 && x <= 69 && y >= 28 && y <= 39) {
        canvas.put(x, y, 24, 24, 26, 255);
      } else {
        canvas.put(x, y, 242, 196, 16, 255);
      }
    }
  }
}

function drawLabel(canvas: Canvas, text: string, seed: number): void {
  const x0 = 8;
  const x1 = 120;
  const y0 = 32;
  const y1 = 96;
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const corner =
        (x < x0 + 5 || x >= x1 - 5) && (y < y0 + 5 || y >= y1 - 5) &&
        Math.hypot(Math.min(Math.abs(x - x0), Math.abs(x - (x1 - 1))) - 5, Math.min(Math.abs(y - y0), Math.abs(y - (y1 - 1))) - 5) > 5;
      if (corner) continue;
      const border = x < x0 + 2 || x >= x1 - 2 || y < y0 + 2 || y >= y1 - 2;
      if (border) {
        canvas.put(x, y, 30, 32, 36, 255);
      } else if (y >= 78) {
        canvas.put(x, y, 26, 30, 36, 255);
      } else {
        canvas.put(x, y, 222, 214, 196, 255);
      }
    }
  }
  const clean = text.length > 0 ? text : 'NEXUS LAB';
  const lines = splitLines(clean, 12);
  const header = lines[0] ?? clean;
  drawText(canvas, header, 91, textScale([header], 100, 3), 234, 230, 218, 255);
  if (lines.length > 1) {
    const body = lines[1] ?? '';
    drawText(canvas, body, 68, textScale([body], 100, 2), 34, 36, 40, 255);
  } else {
    for (let index = 0; index < 22; index += 1) {
      const barWidth = 1 + Math.floor(hash(index, 5, seed) * 3);
      const bx = 18 + index * 4;
      if (bx + barWidth > 110) break;
      canvas.fillRect(bx, 42, barWidth, 24, 34, 36, 40, 255);
    }
  }
}

/** Generates one RGBA decal texture. Row 0 is the bottom edge (v = 0). */
export function generateDecalData(request: DecalTextureRequest): DecalTextureData {
  const requested = request.resolution;
  const resolution = requested === 256 || requested === 512 ? requested : DECAL_TEXTURE_SIZE;
  const canvas = createCanvas(resolution);
  const size = canvas.size;
  const { design, seed } = request;
  const text = normalizeDecalText(request.text);
  if (design === 'warning') {
    drawWarning(canvas);
    return { width: size, height: size, data: canvas.data };
  }
  if (design === 'label') {
    drawLabel(canvas, text, seed);
    return { width: size, height: size, data: canvas.data };
  }
  if (design === 'text') {
    const clean = text.length > 0 ? text : 'NEXUS';
    const lines = splitLines(clean, 12);
    const scale = textScale(lines, 112, 3);
    drawTextBlock(canvas, lines, LOGICAL_DECAL_SIZE / 2, scale, 255, 255, 255, 255);
    return { width: size, height: size, data: canvas.data };
  }
  for (let y = 0; y < LOGICAL_DECAL_SIZE; y += 1) {
    for (let x = 0; x < LOGICAL_DECAL_SIZE; x += 1) {
      const u = (x + 0.5) / LOGICAL_DECAL_SIZE;
      const v = (y + 0.5) / LOGICAL_DECAL_SIZE;
      let alpha = 0;
      if (design === 'stain') {
        const radius = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
        const edge = 0.74 + (fbm(u * 4.5, v * 4.5, seed, 4) - 0.5) * 0.55;
        const body = smooth(clamp01((edge - radius) * 5));
        const ring = 0.7 + 0.3 * fbm(u * 9, v * 9, seed + 7, 3);
        alpha = body * ring;
      } else if (design === 'rust') {
        const radius = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
        const edge = 0.7 + (fbm(u * 7, v * 7, seed, 4) - 0.5) * 0.7;
        const body = smooth(clamp01((edge - radius) * 6));
        const speck = fbm(u * 26, v * 26, seed + 11, 2);
        alpha = clamp01(body * (0.55 + 0.45 * speck) + (body > 0.2 && speck > 0.62 ? 0.25 : 0));
      } else if (design === 'dirt') {
        const box = Math.max(Math.abs(u - 0.5) * 2, Math.abs(v - 0.5) * 2);
        const edge = 0.78 + (fbm(u * 5, v * 5, seed, 4) - 0.5) * 0.35;
        const body = smooth(clamp01((edge - box) * 5));
        const grain = 0.6 + 0.4 * fbm(u * 22, v * 22, seed + 5, 3);
        alpha = body * grain * 0.85;
      } else if (design === 'fingerprint') {
        const d = Math.hypot((u - 0.5) / 0.34, (v - 0.5) / 0.44);
        const oval = smooth(clamp01((1 - d) * 4));
        const warp = fbm(u * 6, v * 6, seed, 2) * 5;
        const ridges = 0.5 + 0.5 * Math.sin((d * 15 + warp) * Math.PI * 2);
        alpha = oval * smooth(clamp01((ridges - 0.35) * 2.2)) * 0.9;
      } else if (design === 'paint-chips') {
        const n = fbm(u * 6, v * 6, seed, 4);
        const radius = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
        const mask = n + (0.62 - radius) * 0.55 > 0.5;
        const hole = fbm(u * 15, v * 15, seed + 9, 2) > 0.68 ? 0.25 : 1;
        alpha = mask ? hole : 0;
      } else {
        // scratch
        for (let index = 0; index < 7; index += 1) {
          const angle = -0.65 + (hash(index, 3, seed) - 0.5) * 0.9;
          const offset = (hash(index, 7, seed) - 0.5) * 0.55;
          const along = (u - 0.5) * Math.cos(angle) + (v - 0.5) * Math.sin(angle);
          const across = -(u - 0.5) * Math.sin(angle) + (v - 0.5) * Math.cos(angle) - offset;
          const length = 0.18 + hash(index, 11, seed) * 0.3;
          const width = 0.006 + hash(index, 13, seed) * 0.008;
          const line =
            smooth(clamp01(1 - Math.abs(across) / width)) * smooth(clamp01((length - Math.abs(along)) * 14));
          alpha = Math.max(alpha, line * (0.55 + hash(index, 17, seed) * 0.45));
        }
      }
      canvas.put(x, y, 255, 255, 255, Math.round(clamp01(alpha) * 255));
    }
  }
  return { width: size, height: size, data: canvas.data };
}
