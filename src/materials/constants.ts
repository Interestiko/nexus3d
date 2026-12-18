import type { MaterialPreset, MaterialSide, MaterialType } from './types.js';

/** Built-in material model names. */
export const MATERIAL_TYPES: readonly MaterialType[] = ['standard', 'physical', 'subsurface'];

/** Material face side names. */
export const MATERIAL_SIDES: readonly MaterialSide[] = ['front', 'back', 'double'];

/** Three.js material types accepted by `createCustom()` in addition to TSL NodeMaterial instances. */
export const SUPPORTED_CUSTOM_MATERIAL_TYPES: readonly string[] = [
  'MeshBasicMaterial',
  'MeshLambertMaterial',
  'MeshPhongMaterial',
  'MeshStandardMaterial',
  'MeshPhysicalMaterial',
  'MeshToonMaterial',
  'MeshNormalMaterial',
  'MeshMatcapMaterial',
];

/** Built-in material preset names in catalog order. */
export const MATERIAL_PRESETS: readonly MaterialPreset[] = [
  'standard',
  'matte',
  'metal',
  'plastic',
  'glass',
  'emissive',
  'subsurface',
  'rusty-metal',
  'wet-concrete',
  'weathered-wood',
  'polished-glass',
  'rough-stone',
  'painted-plastic',
  'brushed-steel',
];
