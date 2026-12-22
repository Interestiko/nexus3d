import { Color, Vector3 } from 'three';
import type { Camera, DirectionalLight, Scene as ThreeScene } from 'three';
import type { Node, TextureNode } from 'three/webgpu';
import {
  abs,
  cameraPosition,
  cameraProjectionMatrixInverse,
  cameraWorldMatrix,
  clamp,
  color,
  convertToTexture,
  dot,
  exp,
  float,
  getScreenPosition,
  getViewPosition,
  max,
  min,
  mix,
  saturation,
  screenSize,
  screenUV,
  sin,
  smoothstep,
  time,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type {
  ResolvedBloomOptions,
  ResolvedColorGradingOptions,
  ResolvedContactShadowsOptions,
  ResolvedDepthOfFieldOptions,
  ResolvedVolumetricFogOptions,
} from './types.js';

/** Color grading in display space. The fallback skips the saturation stage. */
export function createColorGradingNode(
  input: Node<'vec4'>,
  options: ResolvedColorGradingOptions,
): Node<'vec4'> {
  let rgb: Node<'vec3'> = input.rgb;
  if (!options.fallback) {
    rgb = saturation(rgb, float(options.saturation));
  }
  rgb = rgb.mul(float(options.brightness));
  rgb = rgb.sub(0.5).mul(float(options.contrast)).add(0.5);

  const warm = options.temperature;
  const tint = options.tint;
  const tintVector = vec3(
    1 + warm * 0.18 + tint * 0.08,
    1 - tint * 0.14,
    1 - warm * 0.18 + tint * 0.08,
  );
  rgb = clamp(rgb.mul(tintVector), float(0), float(1));
  return vec4(rgb, input.a) as Node<'vec4'>;
}

/** Single-tap analytic fog used as the volumetric fog fallback. */
export function createAnalyticFogNode(
  input: Node<'vec4'>,
  depthNode: TextureNode,
  options: ResolvedVolumetricFogOptions,
): Node<'vec4'> {
  const depth = depthNode.sample(screenUV).r;
  const viewPosition = getViewPosition(screenUV, depth, cameraProjectionMatrixInverse);
  const worldPosition = cameraWorldMatrix.mul(vec4(viewPosition, 1)).xyz;
  const distance = min(worldPosition.sub(cameraPosition).length(), float(options.maxDistance));
  const fogColor = color(options.color);
  const factor = float(1).sub(exp(distance.mul(float(options.density)).negate()));
  return vec4(mix(input.rgb, fogColor, factor), input.a) as Node<'vec4'>;
}

export interface FogNode {
  readonly node: Node<'vec4'>;
  /** Updates the sun scattering uniforms from the scene's first directional light. */
  update(scene: ThreeScene): void;
}

export interface ContactShadowsNode {
  readonly node: Node<'vec4'>;
  /** Updates the light direction uniform from the scene's first directional light. */
  update(scene: ThreeScene): void;
}

/**
 * Screen-space contact shadows. Each pixel marches from its view position toward the first
 * directional light and samples the depth buffer. Samples that land in front of the ray
 * darken the image, which adds local contact shading where shadow maps are coarse.
 */
export function createContactShadowsNode(
  input: Node<'vec4'>,
  depthNode: TextureNode,
  camera: Camera,
  options: ResolvedContactShadowsOptions,
): ContactShadowsNode {
  const lightDirection = uniform(new Vector3(0, 1, 0));
  const active = uniform(1);
  // The node runs in the post-processing pass. Global camera uniforms there belong to the
  // fullscreen quad, so keep the scene camera matrices in dedicated uniforms.
  const projectionMatrix = uniform(camera.projectionMatrix.clone());
  const projectionInverse = uniform(camera.projectionMatrixInverse.clone());
  const asFloat = (value: unknown) => value as unknown as Node<'float'>;
  const asVec3 = (value: unknown) => value as unknown as Node<'vec3'>;
  const depth = asFloat(depthNode.sample(screenUV).r);
  const viewPosition = asVec3(getViewPosition(screenUV, depth, projectionInverse));
  const lightVector = asVec3(lightDirection);
  const steps = Math.max(1, Math.round(options.steps));
  const thickness = float(options.thickness);
  let occlusion = asFloat(float(0));
  for (let step = 1; step <= steps; step += 1) {
    const distance = float((step / steps) * options.maxDistance).add(float(0.015));
    const rayPosition = asVec3(viewPosition.add(asVec3(lightVector.mul(distance))));
    const sampleUv = asVec3(getScreenPosition(rayPosition, projectionMatrix));
    const clipW = asFloat(projectionMatrix.mul(vec4(rayPosition, float(1))).w);
    const sampleUv2 = asVec3(sampleUv.xy) as unknown as Node<'vec2'>;
    const sampleDepth = asFloat(depthNode.sample(sampleUv2).r);
    const scenePosition = asVec3(getViewPosition(sampleUv2, sampleDepth, projectionInverse));
    const deltaZ = asFloat(scenePosition.z.sub(rayPosition.z));
    const occluder = asFloat(
      smoothstep(float(0.01), float(0.03), deltaZ).mul(
        float(1).sub(smoothstep(asFloat(thickness.mul(0.5)), thickness, deltaZ)),
      ),
    );
    const insideX = asFloat(
      smoothstep(float(0), float(0.02), asFloat(sampleUv2.x)).mul(
        smoothstep(float(0), float(0.02), asFloat(float(1).sub(asFloat(sampleUv2.x)))),
      ),
    );
    const insideY = asFloat(
      smoothstep(float(0), float(0.02), asFloat(sampleUv2.y)).mul(
        smoothstep(float(0), float(0.02), asFloat(float(1).sub(asFloat(sampleUv2.y)))),
      ),
    );
    const inFront = asFloat(smoothstep(float(0.0005), float(0.002), clipW));
    const foreground = asFloat(
      float(1).sub(smoothstep(float(0.998), float(0.9999), sampleDepth)),
    );
    const weight = float(1 - (step - 1) / (steps * 1.6));
    const hit = asFloat(occluder.mul(insideX).mul(insideY).mul(inFront).mul(foreground));
    occlusion = asFloat(occlusion.add(asFloat(hit.mul(weight))));
  }
  const strength = asFloat(
    min(asFloat(occlusion.div(float(steps * 0.45))), float(1)).mul(float(options.intensity)),
  ).mul(asFloat(active));
  const shade = asFloat(float(1).sub(strength));
  const node = vec4(input.rgb.mul(shade), input.a) as Node<'vec4'>;
  return {
    node,
    update(scene: ThreeScene): void {
      projectionMatrix.value.copy(camera.projectionMatrix);
      projectionInverse.value.copy(camera.projectionMatrixInverse);
      let directional: DirectionalLight | null = null;
      scene.traverse((object) => {
        if (directional === null && (object as { isDirectionalLight?: boolean }).isDirectionalLight === true) {
          directional = object as DirectionalLight;
        }
      });
      if (directional === null) {
        active.value = 0;
        lightDirection.value.set(0, 1, 0);
        return;
      }
      active.value = 1;
      const light = directional as DirectionalLight;
      const worldDirection = new Vector3().copy(light.position).sub(light.target.position);
      if (worldDirection.lengthSq() < 1e-8) worldDirection.set(0, 1, 0);
      worldDirection.normalize();
      // The ray march runs in view space, so rotate the world-space light direction.
      worldDirection.applyQuaternion(camera.quaternion.clone().invert());
      lightDirection.value.copy(worldDirection);
    },
  };
}

/**
 * Depth-aware ray-marched volumetric fog. The image is blended toward fog color over the
 * ray length, and a directional light adds a Henyey-Greenstein scattering term with animated
 * density variation so the result shows depth and light shafts.
 */
export function createVolumetricFogNode(
  input: Node<'vec4'>,
  depthNode: TextureNode,
  options: ResolvedVolumetricFogOptions,
): FogNode {
  const sunDirection = uniform(new Vector3(0, 1, 0));
  const sunColor = uniform(new Vector3(0, 0, 0));
  const fogColor = color(options.color);

  const depth = depthNode.sample(screenUV).r;
  const viewPosition = getViewPosition(screenUV, depth, cameraProjectionMatrixInverse);
  const worldPosition = cameraWorldMatrix.mul(vec4(viewPosition, 1)).xyz;
  const delta = worldPosition.sub(cameraPosition);
  const distance = delta.length();
  const rayDirection = delta.div(max(distance, float(0.0001)));
  const marchDistance = max(min(distance, float(options.maxDistance)), float(0.0001));

  const steps = 8;
  const stepLength = marchDistance.div(float(steps));

  const g = 0.6;
  const cosTheta = dot(rayDirection, sunDirection);
  const phaseDenominator = float(1 + g * g).sub(cosTheta.mul(float(2 * g)));
  const phase = float(1 - g * g).div(
    phaseDenominator.pow(float(1.5)).mul(float(4 * Math.PI)),
  );

  // Unroll the short ray march so the whole expression stays in the node graph.
  let transmittance = float(1) as Node<'float'>;
  let inScatter = vec3(0) as Node<'vec3'>;
  for (let step = 0; step < steps; step += 1) {
    const t = float(step + 0.5).mul(stepLength);
    const samplePosition = cameraPosition.add(rayDirection.mul(t));
    const heightAbove = max(samplePosition.y.sub(float(options.height)), float(0));
    const heightFactor = exp(heightAbove.mul(float(options.falloff)).negate());
    const noise = sin(samplePosition.x.mul(0.7).add(time.mul(0.25)))
      .mul(sin(samplePosition.z.mul(0.65).sub(time.mul(0.18))))
      .mul(0.35)
      .add(0.65);
    const density = float(options.density).mul(heightFactor).mul(noise);
    const stepTransmittance = exp(density.mul(stepLength).negate());
    const scatterAmount = float(1).sub(stepTransmittance);

    const ambientScatter = fogColor.mul(scatterAmount).mul(transmittance);
    const sunScatter = vec3(sunColor)
      .mul(float(options.scattering))
      .mul(phase)
      .mul(density)
      .mul(stepLength)
      .mul(transmittance);
    inScatter = inScatter.add(ambientScatter).add(sunScatter) as Node<'vec3'>;
    transmittance = transmittance.mul(stepTransmittance) as Node<'float'>;
  }

  const node = vec4(input.rgb.mul(transmittance).add(inScatter), input.a) as Node<'vec4'>;

  return {
    node,
    update(scene: ThreeScene): void {
      let directional: DirectionalLight | null = null;
      scene.traverse((object) => {
        if (directional === null && (object as { isDirectionalLight?: boolean }).isDirectionalLight === true) {
          directional = object as DirectionalLight;
        }
      });

      if (directional === null) {
        sunColor.value.set(0, 0, 0);
        sunDirection.value.set(0, 1, 0);
        return;
      }

      const light = directional as DirectionalLight;
      const targetPosition = light.target.position;
      const direction = new Vector3().copy(light.position).sub(targetPosition);
      if (direction.lengthSq() < 1e-8) direction.set(0, 1, 0);
      sunDirection.value.copy(direction.normalize());

      const strength = Math.min(light.intensity, 4) * 0.25;
      const lightColor = new Color();
      lightColor.copy(light.color).multiplyScalar(strength);
      sunColor.value.set(lightColor.r, lightColor.g, lightColor.b);
    },
  };
}

/** Cheap depth-blur fallback for depth of field. */
export function createDepthOfFieldFallbackNode(
  input: Node<'vec4'>,
  viewZNode: Node<'float'>,
  options: ResolvedDepthOfFieldOptions,
  disposables: Array<{ dispose?: () => void }> = [],
): Node<'vec4'> {
  const textureNode = convertToTexture(input);
  disposables.push(textureNode as unknown as { dispose?: () => void });
  const uvNode = uv();
  const center = textureNode.sample(uvNode).toVar();
  const distance = abs(viewZNode.negate().sub(float(options.focusDistance)));
  const coc = smoothstep(float(0), float(options.focalLength), distance);
  const radius = vec2(0.0035).mul(float(options.bokehScale)).mul(coc);
  const offsetX = vec2(radius.x, 0);
  const offsetY = vec2(0, radius.y);

  const blurred = center.rgb
    .mul(0.2)
    .add(textureNode.sample(uvNode.add(offsetX)).rgb.mul(0.1333))
    .add(textureNode.sample(uvNode.sub(offsetX)).rgb.mul(0.1333))
    .add(textureNode.sample(uvNode.add(offsetY)).rgb.mul(0.1333))
    .add(textureNode.sample(uvNode.sub(offsetY)).rgb.mul(0.1333))
    .add(textureNode.sample(uvNode.add(offsetX.add(offsetY))).rgb.mul(0.1333))
    .add(textureNode.sample(uvNode.sub(offsetX.add(offsetY))).rgb.mul(0.1333));

  return vec4(mix(center.rgb, blurred, coc), center.a) as Node<'vec4'>;
}

/** Cheap threshold-and-glow fallback for bloom. */
export function createBloomFallbackNode(
  input: Node<'vec4'>,
  options: ResolvedBloomOptions,
  disposables: Array<{ dispose?: () => void }> = [],
): Node<'vec4'> {
  const textureNode = convertToTexture(input);
  disposables.push(textureNode as unknown as { dispose?: () => void });
  const uvNode = uv();
  const texel = vec2(1).div(screenSize);
  const threshold = float(options.threshold);
  const spread = float(1).add(float(options.radius).mul(2.5));

  const bright = (offsetX: number, offsetY: number): Node<'vec3'> =>
    max(
      textureNode.sample(uvNode.add(texel.mul(vec2(offsetX * 3.5, offsetY * 3.5)).mul(spread))).rgb.sub(threshold),
      float(0),
    ) as Node<'vec3'>;

  const glow = bright(1, 0)
    .add(bright(-1, 0))
    .add(bright(0, 1))
    .add(bright(0, -1))
    .add(bright(0.7, 0.7))
    .add(bright(-0.7, 0.7))
    .add(bright(0.7, -0.7))
    .add(bright(-0.7, -0.7))
    .div(8)
    .mul(float(options.strength))
    .mul(0.6);

  return vec4(input.rgb.add(glow), input.a) as Node<'vec4'>;
}
