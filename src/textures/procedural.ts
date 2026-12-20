import type { ColorInput } from '../core/types.js';
import type { ProceduralTextureType } from './types.js';

/** Fully validated procedural texture options. */
export interface ResolvedProceduralTextureOptions {
  type: ProceduralTextureType;
  name?: string;
  width: number;
  height: number;
  cells: number;
  colorA: ColorInput;
  colorB: ColorInput;
  strength: number;
  repeat: readonly [number, number];
  offset: readonly [number, number];
  wrap: 'repeat' | 'clamp';
  rotation: number;
  anisotropy: number;
  generateMipmaps: boolean;
}

function colorBytes(value: ColorInput): [number, number, number] {
  if (typeof value === 'number') {
    return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
  }
  const hex = value.startsWith('#') ? value.slice(1) : value;
  const parsed = Number.parseInt(hex, 16);
  return [(parsed >> 16) & 0xff, (parsed >> 8) & 0xff, parsed & 0xff];
}

function writePixel(
  data: Uint8Array,
  index: number,
  red: number,
  green: number,
  blue: number,
  alpha = 255,
): void {
  data[index] = Math.max(0, Math.min(255, Math.round(red)));
  data[index + 1] = Math.max(0, Math.min(255, Math.round(green)));
  data[index + 2] = Math.max(0, Math.min(255, Math.round(blue)));
  data[index + 3] = alpha;
}

function hash2(x: number, y: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return value - Math.floor(value);
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise(u: number, v: number): number {
  const ix = Math.floor(u);
  const iy = Math.floor(v);
  const fx = smooth(u - ix);
  const fy = smooth(v - iy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

/** Generates RGBA bytes for a procedural pattern. Deterministic for a given configuration. */
export function generateProceduralData(
  options: ResolvedProceduralTextureOptions,
): Uint8Array {
  const { width, height, cells, type } = options;
  const data = new Uint8Array(width * height * 4);
  const colorA = colorBytes(options.colorA);
  const colorB = colorBytes(options.colorB);

  for (let y = 0; y < height; y += 1) {
    const v = height > 1 ? y / (height - 1) : 0;
    for (let x = 0; x < width; x += 1) {
      const u = width > 1 ? x / (width - 1) : 0;
      const index = (y * width + x) * 4;

      if (type === 'checker') {
        const cx = Math.min(cells - 1, Math.floor((x / width) * cells));
        const cy = Math.min(cells - 1, Math.floor((y / height) * cells));
        const color = (cx + cy) % 2 === 0 ? colorA : colorB;
        writePixel(data, index, color[0], color[1], color[2]);
        continue;
      }

      if (type === 'gradient') {
        writePixel(
          data,
          index,
          colorA[0] + (colorB[0] - colorA[0]) * u,
          colorA[1] + (colorB[1] - colorA[1]) * u,
          colorA[2] + (colorB[2] - colorA[2]) * u,
        );
        continue;
      }

      if (type === 'noise') {
        // Two octaves give useful mid-frequency detail for roughness and displacement maps.
        const value =
          valueNoise(u * cells, v * cells) * 0.65 +
          valueNoise(u * cells * 2.13 + 17.3, v * cells * 2.13 + 9.1) * 0.35;
        const byte = value * 255;
        writePixel(data, index, byte, byte, byte);
        continue;
      }

      // Tangent-space normal map generated from a smooth two-dimensional wave height field.
      const angle = Math.PI * 2 * cells;
      const heightScale = 0.15 * options.strength;
      const slopeU =
        Math.cos(angle * u) * Math.sin(angle * v) * angle * heightScale;
      const slopeV =
        Math.sin(angle * u) * Math.cos(angle * v) * angle * heightScale;
      const nx = -slopeU;
      const ny = -slopeV;
      const nz = 1;
      const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
      writePixel(
        data,
        index,
        ((nx / length) * 0.5 + 0.5) * 255,
        ((ny / length) * 0.5 + 0.5) * 255,
        ((nz / length) * 0.5 + 0.5) * 255,
      );
    }
  }

  return data;
}
