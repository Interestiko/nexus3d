import {
  ClampToEdgeWrapping,
  DataTexture,
  EquirectangularReflectionMapping,
  MathUtils,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { NexusError } from '../../src/core/errors.js';
import { createEnvironmentTexture } from '../../src/environment/presets.js';
import { validateSceneOptions } from '../../src/scene/validation.js';
import { Scene } from '../../src/scene/Scene.js';
import { TextureManager } from '../../src/textures/TextureManager.js';
import type { TextureHandle } from '../../src/textures/TextureHandle.js';
import type { EnvironmentPreset } from '../../src/environment/types.js';

function makeScene(
  options: ConstructorParameters<typeof Scene>[0] = { name: 'Environment scene' },
): Scene {
  return new Scene(options, 1, () => undefined);
}

function expectNexusError(fn: () => unknown, code: string, path?: string): NexusError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(NexusError);
    const nexusError = error as NexusError;
    expect(nexusError.code).toBe(code);
    if (path !== undefined) expect(nexusError.path).toBe(path);
    expect(nexusError.hint).toBeTruthy();
    return nexusError;
  }
  throw new Error(`Expected a ${code} error.`);
}

function meanChannels(texture: DataTexture): { luma: number; red: number; green: number; blue: number } {
  const image = texture.image as { data: Uint8Array };
  let red = 0;
  let green = 0;
  let blue = 0;
  let luma = 0;
  const count = image.data.length / 4;
  for (let i = 0; i < image.data.length; i += 4) {
    const r = image.data[i] ?? 0;
    const g = image.data[i + 1] ?? 0;
    const b = image.data[i + 2] ?? 0;
    red += r;
    green += g;
    blue += b;
    luma += 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return { luma: luma / count, red: red / count, green: green / count, blue: blue / count };
}

describe('environment presets', () => {
  it('generates equirectangular sRGB textures for every preset', () => {
    const presets: readonly EnvironmentPreset[] = ['studio', 'neutral', 'sunset', 'night'];
    const textures = presets.map((preset) => createEnvironmentTexture(preset));
    for (let index = 0; index < textures.length; index += 1) {
      const texture = textures[index]!;
      const preset = presets[index]!;
      expect(texture).toBeInstanceOf(DataTexture);
      expect(texture.name).toBe(`nexus-environment-${preset}`);
      expect(texture.mapping).toBe(EquirectangularReflectionMapping);
      expect(texture.colorSpace).toBe(SRGBColorSpace);
      expect(texture.wrapS).toBe(RepeatWrapping);
      expect(texture.wrapT).toBe(ClampToEdgeWrapping);
      expect(texture.flipY).toBe(false);
      const image = texture.image as { width: number; height: number; data: Uint8Array };
      expect(image.width).toBe(256);
      expect(image.height).toBe(128);
      expect(image.data.length).toBe(256 * 128 * 4);
      for (let offset = 3; offset < image.data.length; offset += 4) {
        expect(image.data[offset]).toBe(255);
      }
    }

    const studio = textures[0]!;
    const sunset = textures[2]!;
    const night = textures[3]!;
    const studioAgain = createEnvironmentTexture('studio');
    expect([...(studio.image as { data: Uint8Array }).data]).toEqual([
      ...(studioAgain.image as { data: Uint8Array }).data,
    ]);
    expect([...(studio.image as { data: Uint8Array }).data]).not.toEqual([
      ...(sunset.image as { data: Uint8Array }).data,
    ]);

    const studioMean = meanChannels(studio);
    const sunsetMean = meanChannels(sunset);
    const nightMean = meanChannels(night);
    expect(studioMean.luma).toBeGreaterThan(60);
    expect(nightMean.luma).toBeLessThan(studioMean.luma);
    expect(sunsetMean.red / Math.max(1, sunsetMean.blue)).toBeGreaterThan(
      studioMean.red / Math.max(1, studioMean.blue) + 0.15,
    );
  });
});

describe('Scene environment', () => {
  it('starts without an environment and applies presets', () => {
    const scene = makeScene();
    expect(scene.environment).toBeNull();
    expect(scene.nativeScene.environment).toBeNull();

    scene.setEnvironment({ preset: 'studio' });
    expect(scene.environment).toEqual({
      preset: 'studio',
      textureId: null,
      intensity: 1,
      rotation: 0,
    });
    const environment = scene.nativeScene.environment;
    expect(environment).toBeInstanceOf(DataTexture);
    expect(environment?.name).toBe('nexus-environment-studio');
    expect(environment?.mapping).toBe(EquirectangularReflectionMapping);
    expect(environment?.colorSpace).toBe(SRGBColorSpace);
    expect(scene.nativeScene.environmentIntensity).toBe(1);
    expect(scene.nativeScene.environmentRotation.y).toBe(0);
  });

  it('merges partial updates and copies environment snapshots', () => {
    const scene = makeScene();
    scene.setEnvironment({
      preset: 'sunset',
      intensity: 1.5,
      rotation: 30,
    });
    expect(scene.environment).toEqual({
      preset: 'sunset',
      textureId: null,
      intensity: 1.5,
      rotation: 30,
    });
    expect(scene.nativeScene.environmentIntensity).toBe(1.5);
    expect(scene.nativeScene.environmentRotation.y).toBeCloseTo(MathUtils.degToRad(30));

    const oldTexture = scene.nativeScene.environment;
    const oldDispose = vi.spyOn(oldTexture!, 'dispose');
    scene.setEnvironment({ intensity: 2, rotation: -45 });
    expect(scene.environment).toEqual({
      preset: 'sunset',
      textureId: null,
      intensity: 2,
      rotation: -45,
    });
    expect(scene.nativeScene.environmentRotation.y).toBeCloseTo(MathUtils.degToRad(-45));
    expect(oldDispose).not.toHaveBeenCalled();
    expect(scene.nativeScene.environment).toBe(oldTexture);

    scene.setEnvironment({ preset: 'night' });
    expect(scene.environment).toEqual({
      preset: 'night',
      textureId: null,
      intensity: 2,
      rotation: -45,
    });
    expect(oldDispose).toHaveBeenCalledTimes(1);
    expect(scene.nativeScene.environment?.name).toBe('nexus-environment-night');

    const snapshot = scene.environment as { preset: string; intensity: number };
    snapshot.preset = 'studio';
    snapshot.intensity = 99;
    expect(scene.environment).toMatchObject({ preset: 'night', intensity: 2 });

    scene.setEnvironment(null);
    expect(scene.environment).toBeNull();
    expect(scene.nativeScene.environment).toBeNull();
    expect(scene.nativeScene.environmentIntensity).toBe(1);
    expect(scene.nativeScene.environmentRotation.y).toBe(0);
    expect(() => scene.setEnvironment(null)).not.toThrow();
  });

  it('applies initial scene environment options', () => {
    const scene = makeScene({
      name: 'Initial environment',
      environment: {
        preset: 'neutral',
        texture: null,
        intensity: 0.6,
        rotation: 15,
      },
    });
    expect(scene.environment).toEqual({
      preset: 'neutral',
      textureId: null,
      intensity: 0.6,
      rotation: 15,
    });
    expect(scene.nativeScene.environment?.name).toBe('nexus-environment-neutral');
    expect(scene.nativeScene.environmentIntensity).toBe(0.6);

    const validated = validateSceneOptions({
      environment: { preset: 'sunset', intensity: 1.2, rotation: 10 },
    });
    expect(validated.environment).toMatchObject({
      preset: 'sunset',
      texture: null,
      intensity: 1.2,
      rotation: 10,
    });
    expect(validateSceneOptions()).toEqual({});
  });

  it('uses a texture handle as an equirectangular environment without owning it', () => {
    const textures = new TextureManager(() => false);
    const texture = textures.create({
      type: 'gradient',
      width: 64,
      height: 32,
      colorA: '#102040',
      colorB: '#ffd080',
    }) as TextureHandle;
    const scene = makeScene();

    scene.setEnvironment({ texture, intensity: 1.2, rotation: 90 });
    expect(scene.environment).toEqual({
      preset: null,
      textureId: texture.id,
      intensity: 1.2,
      rotation: 90,
    });
    const environment = scene.nativeScene.environment;
    expect(environment).toBe(texture.getEnvironmentTexture());
    expect(environment?.mapping).toBe(EquirectangularReflectionMapping);
    expect(environment?.colorSpace).toBe(SRGBColorSpace);
    expect(environment?.repeat.toArray()).toEqual([1, 1]);

    scene.setEnvironment({ intensity: 2 });
    expect(scene.environment).toEqual({
      preset: null,
      textureId: texture.id,
      intensity: 2,
      rotation: 90,
    });

    scene.setEnvironment({ preset: 'studio' });
    expect(scene.environment?.textureId).toBeNull();
    expect(scene.environment?.preset).toBe('studio');
    expect(texture.disposed).toBe(false);

    scene.setEnvironment({ texture });
    const environmentView = scene.nativeScene.environment!;
    expect(environmentView).toBe(texture.getEnvironmentTexture());
    const viewDispose = vi.spyOn(environmentView, 'dispose');
    scene.dispose();
    expect(texture.disposed).toBe(false);
    expect(viewDispose).not.toHaveBeenCalled();
    expect(scene.nativeScene.environment).toBeNull();
    expectNexusError(() => scene.setEnvironment({ preset: 'studio' }), 'SCENE_DISPOSED');
    expectNexusError(() => scene.setEnvironment(null), 'SCENE_DISPOSED');
    textures.disposeAll();
    expect(texture.disposed).toBe(true);
    expect(viewDispose).toHaveBeenCalledTimes(1);
  });

  it('disposes owned preset textures with the scene', () => {
    const scene = makeScene();
    scene.setEnvironment({ preset: 'studio' });
    const texture = scene.nativeScene.environment!;
    const dispose = vi.spyOn(texture, 'dispose');
    scene.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(scene.environment).toBeNull();
  });

  it('rejects invalid environment options with paths', () => {
    const scene = makeScene();
    const textures = new TextureManager(() => false);
    const texture = textures.create({ type: 'gradient', width: 4, height: 4 });
    expectNexusError(
      () => scene.setEnvironment({ preset: 'sunset', texture } as never),
      'INVALID_OPTION',
      'scene.environment.preset',
    );
    expectNexusError(
      () => scene.setEnvironment({ preset: 'dawn' as never }),
      'INVALID_OPTION',
      'scene.environment.preset',
    );
    expectNexusError(
      () => scene.setEnvironment({ intensity: -1 }),
      'INVALID_OPTION',
      'scene.environment.intensity',
    );
    expectNexusError(
      () => scene.setEnvironment({ intensity: 21 }),
      'INVALID_OPTION',
      'scene.environment.intensity',
    );
    expectNexusError(
      () => scene.setEnvironment({ rotation: 361 }),
      'INVALID_OPTION',
      'scene.environment.rotation',
    );
    expectNexusError(
      () => scene.setEnvironment({ rotation: Number.NaN }),
      'INVALID_OPTION',
      'scene.environment.rotation',
    );
    expectNexusError(
      () => scene.setEnvironment({ texture: {} as never }),
      'INVALID_OPTION',
      'scene.environment.texture',
    );
    expectNexusError(
      () => scene.setEnvironment('studio' as never),
      'INVALID_OPTION',
      'scene.environment',
    );
    texture.dispose();
    expectNexusError(
      () => scene.setEnvironment({ texture: texture as never }),
      'DISPOSED',
      'scene.environment.texture',
    );
    expectNexusError(
      () => validateSceneOptions({ environment: { intensity: 0.1, preset: 'night', rotation: 999 } }),
      'INVALID_OPTION',
      'scene.environment.rotation',
    );
    expect(scene.environment).toBeNull();
  });
});
