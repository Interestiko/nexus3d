import { Color } from 'three';
import type { Material } from 'three';
import type { ColorInput } from '../core/types.js';
import { isMaterialHandle } from '../materials/MaterialHandle.js';
import type { MaterialLibrary } from '../materials/MaterialLibrary.js';
import type { NexusMaterial } from '../materials/types.js';

/** @internal Native material lookup with valid handle checking. */
export function nativeMaterialOf(handle: NexusMaterial): Material {
  if (!isMaterialHandle(handle)) {
    throw new Error('Character materials must be handles from the engine material library.');
  }
  return handle.nativeMaterial;
}

function hex(color: ColorInput): string {
  return `#${new Color(color).getHexString()}`;
}

function shade(color: ColorInput, factor: number): string {
  const base = new Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  base.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l * factor)));
  return `#${base.getHexString()}`;
}

/** @internal Material handles for one generated humanoid character. */
export interface CharacterMaterialPalette {
  readonly skin: NexusMaterial;
  readonly cloth: NexusMaterial;
  readonly accent: NexusMaterial;
  readonly trim: NexusMaterial;
  readonly metal: NexusMaterial;
  readonly eye: NexusMaterial;
  readonly sole: NexusMaterial;
}

/** @internal Material handles for one generated creature. */
export interface CreatureMaterialPalette {
  readonly body: NexusMaterial;
  readonly hide: NexusMaterial;
  readonly shell: NexusMaterial;
  readonly membrane: NexusMaterial;
  readonly bone: NexusMaterial;
  readonly teeth: NexusMaterial;
  readonly claw: NexusMaterial;
  readonly eye: NexusMaterial;
}

/** @internal Creates or reuses engine-owned humanoid materials. */
export function createCharacterPalette(
  library: MaterialLibrary,
  prefix: string,
  options: { readonly skinColor: ColorInput; readonly accentColor: ColorInput },
): CharacterMaterialPalette {
  const skinColor = hex(options.skinColor);
  const accentColor = hex(options.accentColor);
  return {
    skin: library.create({
      name: `${prefix}-skin`,
      type: 'subsurface',
      color: skinColor,
      roughness: 0.56,
      metalness: 0,
      subsurface: {
        color: '#d65c40',
        distortion: 0.12,
        ambient: 0.05,
        attenuation: 0.7,
        power: 2.2,
        scale: 10,
      },
    }),
    cloth: library.create({
      name: `${prefix}-cloth`,
      color: shade(accentColor, 0.48),
      roughness: 0.86,
      metalness: 0,
    }),
    accent: library.create({
      name: `${prefix}-accent`,
      color: accentColor,
      roughness: 0.58,
      metalness: 0.08,
      clearcoat: 0.16,
      clearcoatRoughness: 0.5,
    }),
    trim: library.create({
      name: `${prefix}-trim`,
      color: '#3c2d24',
      roughness: 0.68,
      metalness: 0.04,
    }),
    metal: library.create({
      name: `${prefix}-metal`,
      preset: 'brushed-steel',
      color: '#8f98a1',
      roughness: 0.34,
      anisotropy: 0.55,
    }),
    eye: library.create({
      name: `${prefix}-eye`,
      color: '#071418',
      emissive: '#8ee9ff',
      emissiveIntensity: 2.2,
      roughness: 0.24,
      metalness: 0,
    }),
    sole: library.create({
      name: `${prefix}-sole`,
      preset: 'matte',
      color: '#12151a',
      roughness: 0.94,
    }),
  };
}

/** @internal Creates or reuses engine-owned creature materials. */
export function createCreaturePalette(
  library: MaterialLibrary,
  prefix: string,
  options: {
    readonly bodyColor: ColorInput;
    readonly membraneColor: ColorInput;
    readonly eyeColor: ColorInput;
  },
): CreatureMaterialPalette {
  const bodyColor = hex(options.bodyColor);
  const membraneColor = hex(options.membraneColor);
  const eyeColor = hex(options.eyeColor);
  return {
    body: library.create({
      name: `${prefix}-body`,
      type: 'subsurface',
      color: bodyColor,
      roughness: 0.56,
      metalness: 0.02,
      subsurface: {
        color: shade(membraneColor, 1.1),
        distortion: 0.16,
        ambient: 0.06,
        attenuation: 0.85,
        power: 2.4,
        scale: 11,
      },
    }),
    hide: library.create({
      name: `${prefix}-hide`,
      color: shade(bodyColor, 0.68),
      roughness: 0.78,
      metalness: 0,
      sheen: 0.2,
      sheenColor: '#8c7f6a',
      sheenRoughness: 0.8,
    }),
    shell: library.create({
      name: `${prefix}-shell`,
      color: shade(bodyColor, 0.46),
      roughness: 0.32,
      metalness: 0.12,
      clearcoat: 0.6,
      clearcoatRoughness: 0.24,
      sheen: 0.24,
      sheenColor: '#7f6c54',
      sheenRoughness: 0.5,
    }),
    membrane: library.create({
      name: `${prefix}-membrane`,
      type: 'physical',
      color: membraneColor,
      roughness: 0.4,
      metalness: 0,
      transmission: 0.28,
      thickness: 0.08,
      ior: 1.36,
      attenuationColor: shade(membraneColor, 1.25),
      attenuationDistance: 0.45,
      sheen: 0.4,
      sheenColor: '#ffb199',
      sheenRoughness: 0.55,
      clearcoat: 0.25,
      clearcoatRoughness: 0.35,
      side: 'double',
      transparent: true,
      opacity: 0.94,
    }),
    bone: library.create({
      name: `${prefix}-bone`,
      preset: 'matte',
      color: '#b7a786',
      roughness: 0.7,
    }),
    teeth: library.create({
      name: `${prefix}-teeth`,
      color: '#e3d9c0',
      roughness: 0.36,
      metalness: 0,
    }),
    claw: library.create({
      name: `${prefix}-claw`,
      color: '#372e26',
      roughness: 0.4,
      metalness: 0.08,
    }),
    eye: library.create({
      name: `${prefix}-eye`,
      color: '#0c0906',
      emissive: eyeColor,
      emissiveIntensity: 3.2,
      roughness: 0.2,
      metalness: 0,
    }),
  };
}
