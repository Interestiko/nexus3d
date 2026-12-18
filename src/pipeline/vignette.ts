import { float, length, smoothstep, uv, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** Darkens the image toward the edges with a soft radial falloff. */
export function createVignetteNode(
  input: Node<'vec4'>,
  strength: number,
  softness: number,
): Node<'vec4'> {
  // Keep the smoothstep edges distinct when softness is 1, where WGSL rejects equal edges.
  const outerEdge = Math.max(1, softness + 0.0001);
  const distance = length(uv().sub(0.5)).mul(1.41421356237);
  const falloff = smoothstep(float(softness), float(outerEdge), distance);
  const factor = float(1).sub(falloff.mul(strength));
  // Multiply only RGB so the vignette does not change the image alpha.
  return vec4(input.rgb.mul(factor), input.a) as Node<'vec4'>;
}
