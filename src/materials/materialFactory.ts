import {
  BackSide,
  DoubleSide,
  FrontSide,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
} from 'three';
import type {
  Material,
  MeshPhysicalMaterialParameters,
  MeshStandardMaterialParameters,
  Side,
} from 'three';
import { MeshSSSNodeMaterial } from 'three/webgpu';
import { color as tslColor, float } from 'three/tsl';
import { toColor } from '../core/color.js';
import type { ResolvedMaterialOptions } from './validation.js';

const SIDES: Record<ResolvedMaterialOptions['side'], Side> = {
  front: FrontSide,
  back: BackSide,
  double: DoubleSide,
};

type TexturedMaterial = MeshStandardMaterial | MeshPhysicalMaterial | MeshSSSNodeMaterial;
type PhysicalTexturedMaterial = MeshPhysicalMaterial | MeshSSSNodeMaterial;

function applyCommonMaps(material: TexturedMaterial, options: ResolvedMaterialOptions): void {
  if (options.map !== undefined) material.map = options.map.getNativeTexture('color');
  if (options.normalMap !== undefined) {
    material.normalMap = options.normalMap.getNativeTexture('data');
    material.normalScale.set(options.normalScale[0], options.normalScale[1]);
  }
  if (options.bumpMap !== undefined) {
    material.bumpMap = options.bumpMap.getNativeTexture('data');
  }
  material.bumpScale = options.bumpScale;
  if (options.roughnessMap !== undefined) {
    material.roughnessMap = options.roughnessMap.getNativeTexture('data');
  }
  if (options.metalnessMap !== undefined) {
    material.metalnessMap = options.metalnessMap.getNativeTexture('data');
  }
  if (options.emissiveMap !== undefined) {
    material.emissiveMap = options.emissiveMap.getNativeTexture('color');
  }
  if (options.displacementMap !== undefined) {
    material.displacementMap = options.displacementMap.getNativeTexture('data');
  }
  if (options.aoMap !== undefined) {
    material.aoMap = options.aoMap.getNativeTexture('data');
  }
  if (options.alphaMap !== undefined) {
    material.alphaMap = options.alphaMap.getNativeTexture('data');
  }
  material.displacementScale = options.displacementScale;
  material.displacementBias = options.displacementBias;
  material.aoMapIntensity = options.aoMapIntensity;
}

function applyPhysicalMaps(
  material: PhysicalTexturedMaterial,
  options: ResolvedMaterialOptions,
): void {
  if (options.transmissionMap !== undefined) {
    material.transmissionMap = options.transmissionMap.getNativeTexture('data');
  }
  if (options.thicknessMap !== undefined) {
    material.thicknessMap = options.thicknessMap.getNativeTexture('data');
  }
  if (options.clearcoatMap !== undefined) {
    material.clearcoatMap = options.clearcoatMap.getNativeTexture('data');
  }
  if (options.clearcoatRoughnessMap !== undefined) {
    material.clearcoatRoughnessMap = options.clearcoatRoughnessMap.getNativeTexture('data');
  }
  if (options.clearcoatNormalMap !== undefined) {
    material.clearcoatNormalMap = options.clearcoatNormalMap.getNativeTexture('data');
  }
  material.clearcoatNormalScale.set(options.clearcoatNormalScale[0], options.clearcoatNormalScale[1]);
  if (options.sheenColorMap !== undefined) {
    material.sheenColorMap = options.sheenColorMap.getNativeTexture('color');
  }
  if (options.sheenRoughnessMap !== undefined) {
    material.sheenRoughnessMap = options.sheenRoughnessMap.getNativeTexture('data');
  }
  if (options.specularIntensityMap !== undefined) {
    material.specularIntensityMap = options.specularIntensityMap.getNativeTexture('data');
  }
  if (options.specularColorMap !== undefined) {
    material.specularColorMap = options.specularColorMap.getNativeTexture('color');
  }
  if (options.iridescenceMap !== undefined) {
    material.iridescenceMap = options.iridescenceMap.getNativeTexture('data');
  }
  if (options.iridescenceThicknessMap !== undefined) {
    material.iridescenceThicknessMap = options.iridescenceThicknessMap.getNativeTexture('data');
  }
  if (options.anisotropyMap !== undefined) {
    material.anisotropyMap = options.anisotropyMap.getNativeTexture('data');
  }
  material.anisotropyRotation = (options.anisotropyRotation * Math.PI) / 180;
}

/** Builds a Three.js material for validated Nexus3D material options. */
export function createNativeMaterial(options: ResolvedMaterialOptions): Material {
  const common = {
    color: options.color,
    metalness: options.metalness,
    roughness: options.roughness,
    emissive: options.emissive,
    emissiveIntensity: options.emissiveIntensity,
    opacity: options.opacity,
    transparent: options.transparent,
    alphaTest: options.alphaTest,
    depthWrite: options.depthWrite,
    side: SIDES[options.side],
  };

  if (options.type === 'subsurface') {
    const parameters: MeshPhysicalMaterialParameters = {
      ...common,
      transmission: options.transmission,
      thickness: options.thickness,
      ior: options.ior,
      attenuationColor: options.attenuationColor,
      attenuationDistance: options.attenuationDistance,
      clearcoat: options.clearcoat,
      clearcoatRoughness: options.clearcoatRoughness,
      sheen: options.sheen,
      sheenColor: options.sheenColor,
      sheenRoughness: options.sheenRoughness,
      specularIntensity: options.specularIntensity,
      specularColor: options.specularColor,
      iridescence: options.iridescence,
      anisotropy: options.anisotropy,
      dispersion: options.dispersion,
    };
    const material = new MeshSSSNodeMaterial(parameters);
    applyCommonMaps(material, options);
    applyPhysicalMaps(material, options);
    material.thicknessColorNode = tslColor(toColor(options.subsurface.color));
    material.thicknessDistortionNode = float(options.subsurface.distortion);
    material.thicknessAmbientNode = float(options.subsurface.ambient);
    material.thicknessAttenuationNode = float(options.subsurface.attenuation);
    material.thicknessPowerNode = float(options.subsurface.power);
    material.thicknessScaleNode = float(options.subsurface.scale);
    return material;
  }

  if (options.type === 'physical') {
    const parameters: MeshPhysicalMaterialParameters = {
      ...common,
      transmission: options.transmission,
      thickness: options.thickness,
      ior: options.ior,
      attenuationColor: options.attenuationColor,
      attenuationDistance: options.attenuationDistance,
      clearcoat: options.clearcoat,
      clearcoatRoughness: options.clearcoatRoughness,
      sheen: options.sheen,
      sheenColor: options.sheenColor,
      sheenRoughness: options.sheenRoughness,
      specularIntensity: options.specularIntensity,
      specularColor: options.specularColor,
      iridescence: options.iridescence,
      anisotropy: options.anisotropy,
      dispersion: options.dispersion,
    };
    const material = new MeshPhysicalMaterial(parameters);
    applyCommonMaps(material, options);
    applyPhysicalMaps(material, options);
    return material;
  }

  const standardParameters: MeshStandardMaterialParameters = { ...common };
  const material = new MeshStandardMaterial(standardParameters);
  applyCommonMaps(material, options);
  return material;
}
