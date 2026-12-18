import {
  ClampToEdgeWrapping,
  DataTexture,
  EquirectangularReflectionMapping,
  LinearFilter,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  UnsignedByteType,
} from 'three';
import type { EnvironmentPreset } from './types.js';

type Rgb = readonly [number, number, number];

interface LightPanel {
  direction: Rgb;
  inner: number;
  outer: number;
  color: Rgb;
  strength: number;
}

interface PresetSpec {
  zenith: Rgb;
  horizon: Rgb;
  ground: Rgb;
  panels: readonly LightPanel[];
}

function normalize(direction: Rgb): Rgb {
  const length = Math.hypot(direction[0], direction[1], direction[2]) || 1;
  return [direction[0] / length, direction[1] / length, direction[2] / length];
}

const PRESET_SPECS: Record<EnvironmentPreset, PresetSpec> = {
  studio: {
    zenith: [0.34, 0.4, 0.52],
    horizon: [0.78, 0.82, 0.9],
    ground: [0.18, 0.2, 0.24],
    panels: [
      {
        direction: normalize([-0.55, 0.6, 0.58]),
        inner: 0.96,
        outer: 0.78,
        color: [1, 0.96, 0.9],
        strength: 1.5,
      },
      {
        direction: normalize([0.7, 0.35, 0.62]),
        inner: 0.95,
        outer: 0.74,
        color: [0.74, 0.86, 1],
        strength: 0.8,
      },
      {
        direction: normalize([0.05, 0.95, 0.1]),
        inner: 0.94,
        outer: 0.7,
        color: [1, 1, 1],
        strength: 0.75,
      },
    ],
  },
  neutral: {
    zenith: [0.56, 0.58, 0.62],
    horizon: [0.82, 0.82, 0.82],
    ground: [0.3, 0.3, 0.31],
    panels: [
      {
        direction: normalize([0.1, 0.95, 0.25]),
        inner: 0.95,
        outer: 0.68,
        color: [1, 1, 1],
        strength: 2,
      },
      {
        direction: normalize([-0.7, 0.4, 0.5]),
        inner: 0.94,
        outer: 0.76,
        color: [1, 1, 1],
        strength: 0.65,
      },
    ],
  },
  sunset: {
    zenith: [0.2, 0.2, 0.42],
    horizon: [1, 0.52, 0.24],
    ground: [0.12, 0.09, 0.1],
    panels: [
      {
        direction: normalize([0.65, 0.16, -0.74]),
        inner: 0.985,
        outer: 0.87,
        color: [1, 0.68, 0.34],
        strength: 2.4,
      },
      {
        direction: normalize([-0.2, 0.5, 0.6]),
        inner: 0.95,
        outer: 0.75,
        color: [0.85, 0.5, 0.65],
        strength: 0.4,
      },
    ],
  },
  night: {
    zenith: [0.03, 0.05, 0.12],
    horizon: [0.07, 0.11, 0.22],
    ground: [0.015, 0.02, 0.035],
    panels: [
      {
        direction: normalize([0.45, 0.6, 0.55]),
        inner: 0.985,
        outer: 0.9,
        color: [0.75, 0.86, 1],
        strength: 1.8,
      },
      {
        direction: normalize([-0.5, 0.35, 0.6]),
        inner: 0.97,
        outer: 0.86,
        color: [0.45, 0.55, 0.95],
        strength: 0.45,
      },
    ],
  },
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Generates an equirectangular sRGB environment texture for a preset. */
export function createEnvironmentTexture(preset: EnvironmentPreset): DataTexture {
  const width = 256;
  const height = 128;
  const data = new Uint8Array(width * height * 4);
  const spec = PRESET_SPECS[preset];
  const directions = spec.panels.map((panel) => normalize(panel.direction));

  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    const latitude = v * Math.PI - Math.PI / 2;
    const cosLatitude = Math.cos(latitude);
    const sinLatitude = Math.sin(latitude);

    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const azimuth = (u - 0.5) * Math.PI * 2;
      const dx = cosLatitude * Math.cos(azimuth);
      const dy = sinLatitude;
      const dz = cosLatitude * Math.sin(azimuth);

      let red: number;
      let green: number;
      let blue: number;
      if (dy < 0) {
        const t = smoothstep(0, 0.45, -dy);
        red = mix(spec.horizon[0], spec.ground[0], t);
        green = mix(spec.horizon[1], spec.ground[1], t);
        blue = mix(spec.horizon[2], spec.ground[2], t);
      } else {
        const t = Math.pow(clamp01(dy), 0.55);
        red = mix(spec.horizon[0], spec.zenith[0], t);
        green = mix(spec.horizon[1], spec.zenith[1], t);
        blue = mix(spec.horizon[2], spec.zenith[2], t);
      }

      for (let index = 0; index < spec.panels.length; index += 1) {
        const panel = spec.panels[index];
        const direction = directions[index];
        if (panel === undefined || direction === undefined) continue;
        const dot = dx * direction[0] + dy * direction[1] + dz * direction[2];
        if (dot <= panel.outer) continue;
        const strength = smoothstep(panel.outer, panel.inner, dot) * panel.strength;
        red += panel.color[0] * strength;
        green += panel.color[1] * strength;
        blue += panel.color[2] * strength;
      }

      const offset = (y * width + x) * 4;
      data[offset] = Math.round(clamp01(red) * 255);
      data[offset + 1] = Math.round(clamp01(green) * 255);
      data[offset + 2] = Math.round(clamp01(blue) * 255);
      data[offset + 3] = 255;
    }
  }

  const texture = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType);
  texture.name = `nexus-environment-${preset}`;
  texture.mapping = EquirectangularReflectionMapping;
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}
