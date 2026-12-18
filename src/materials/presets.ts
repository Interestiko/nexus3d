import type { MaterialPresetInfo } from './types.js';

/** Built-in material preset catalog with labels, descriptions, models, and tags. */
export const MATERIAL_PRESET_CATALOG: readonly MaterialPresetInfo[] = [
  {
    preset: 'standard',
    name: 'Standard',
    description: 'Standard PBR surface with user-defined metalness and roughness.',
    type: 'standard',
    tags: ['basic', 'pbr', 'neutral'],
  },
  {
    preset: 'matte',
    name: 'Matte',
    description: 'Flat, non-metallic surface with very high roughness.',
    type: 'standard',
    tags: ['matte', 'rough', 'non-metal'],
  },
  {
    preset: 'metal',
    name: 'Metal',
    description: 'Bare polished metal with full metalness and low roughness.',
    type: 'standard',
    tags: ['metal', 'polished', 'reflective'],
  },
  {
    preset: 'plastic',
    name: 'Plastic',
    description: 'Glossy blue plastic with a clearcoat layer.',
    type: 'physical',
    tags: ['plastic', 'glossy', 'coated'],
  },
  {
    preset: 'glass',
    name: 'Glass',
    description: 'Clear transmissive glass with low roughness and a mild cool attenuation tint.',
    type: 'physical',
    tags: ['glass', 'transparent', 'smooth'],
  },
  {
    preset: 'emissive',
    name: 'Emissive',
    description: 'Dark surface with a warm glowing emissive term.',
    type: 'standard',
    tags: ['glow', 'light', 'emissive'],
  },
  {
    preset: 'subsurface',
    name: 'Subsurface',
    description: 'Soft translucent material with cheap subsurface scattering.',
    type: 'subsurface',
    tags: ['translucent', 'soft', 'skin'],
  },
  {
    preset: 'rusty-metal',
    name: 'Rusty Metal',
    description:
      'Weathered iron with an orange-brown rust tone, partial metalness, and high roughness.',
    type: 'standard',
    tags: ['metal', 'rust', 'weathered', 'matte'],
  },
  {
    preset: 'wet-concrete',
    name: 'Wet Concrete',
    description:
      'Damp gray concrete with a soft wet sheen from a moderate clearcoat layer.',
    type: 'physical',
    tags: ['concrete', 'wet', 'stone', 'coated'],
  },
  {
    preset: 'weathered-wood',
    name: 'Weathered Wood',
    description: 'Aged gray-brown timber with a dry, very rough, non-metallic surface.',
    type: 'standard',
    tags: ['wood', 'weathered', 'matte'],
  },
  {
    preset: 'polished-glass',
    name: 'Polished Glass',
    description:
      'Clear smooth glass with full transmission, very low roughness, and a cool tint.',
    type: 'physical',
    tags: ['glass', 'transparent', 'polished', 'smooth'],
  },
  {
    preset: 'rough-stone',
    name: 'Rough Stone',
    description: 'Matte gray stone with a coarse, fully non-metallic surface.',
    type: 'standard',
    tags: ['stone', 'rough', 'matte'],
  },
  {
    preset: 'painted-plastic',
    name: 'Painted Plastic',
    description:
      'Smooth light gray painted plastic with a soft clearcoat over a satin base.',
    type: 'physical',
    tags: ['plastic', 'painted', 'coated', 'smooth'],
  },
  {
    preset: 'brushed-steel',
    name: 'Brushed Steel',
    description:
      'Bright steel with anisotropic highlights and moderate roughness for a brushed finish.',
    type: 'physical',
    tags: ['metal', 'steel', 'brushed', 'anisotropic'],
  },
];
