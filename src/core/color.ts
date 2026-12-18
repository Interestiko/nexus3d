import { Color } from 'three';
import type { ColorInput } from './types.js';

/** Converts a validated public color value to a Three.js color. */
export function toColor(value: ColorInput): Color {
  return new Color(value);
}
