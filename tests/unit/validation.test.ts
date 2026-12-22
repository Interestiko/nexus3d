import { describe, expect, it, vi } from 'vitest';
import { resolveCanvas } from '../../src/core/canvas.js';
import { NexusError } from '../../src/core/errors.js';
import {
  readColor,
  readEnum,
  readNumber,
  readVec3,
  validateCreateOptions,
} from '../../src/core/validation.js';
import {
  validateCameraOptions,
  validateLightOptions,
  validateObjectOptions,
  validateSceneOptions,
} from '../../src/scene/validation.js';

function expectInvalid(fn: () => unknown, path: string): NexusError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(NexusError);
    const nexusError = error as NexusError;
    expect(nexusError.code).toBe('INVALID_OPTION');
    expect(nexusError.path).toBe(path);
    expect(nexusError.message).toContain(path);
    expect(nexusError.hint).toBeTruthy();
    return nexusError;
  }
  throw new Error(`Expected an INVALID_OPTION error for ${path}.`);
}

describe('createNexus options', () => {
  it('fills defaults', () => {
    const options = validateCreateOptions({ canvas: '#app' });
    expect(options.backend).toBe('auto');
    expect(options.autoResize).toBe(true);
    expect(options.antialias).toBe(true);
    expect(options.shadows).toBe(true);
    expect(options.toneMapping).toBe('aces');
    expect(options.exposure).toBe(1);
    expect(options.pixelRatio).toBeGreaterThanOrEqual(0.25);
    expect(options.pixelRatio).toBeLessThanOrEqual(4);
    expect(options.pipeline).toEqual({
      quality: 'high',
      bloom: { enabled: false, strength: 0.45, radius: 0.5, threshold: 0.85, fallback: false },
      vignette: { enabled: false, strength: 0.35, softness: 0.4 },
      ao: {
        enabled: false,
        radius: 0.5,
        thickness: 1,
        intensity: 1,
        samples: 12,
        resolutionScale: 0.5,
        fallback: false,
      },
      ssr: {
        enabled: false,
        intensity: 1,
        maxDistance: 8,
        thickness: 0.5,
        quality: 0.5,
        resolutionScale: 0.5,
        fallback: false,
      },
      gi: {
        enabled: false,
        intensity: 1,
        radius: 4,
        thickness: 1,
        slices: 2,
        steps: 8,
        resolutionScale: 0.5,
        fallback: false,
      },
      contactShadows: {
        enabled: false,
        intensity: 0.65,
        maxDistance: 0.5,
        thickness: 0.25,
        steps: 8,
        fallback: false,
      },
      fog: {
        enabled: false,
        density: 0.08,
        color: '#9db7d9',
        scattering: 0.8,
        height: 1.5,
        falloff: 0.35,
        maxDistance: 35,
        fallback: false,
      },
      dof: {
        enabled: false,
        focusDistance: 4,
        focalLength: 1.5,
        bokehScale: 2,
        fallback: false,
      },
      colorGrading: {
        enabled: false,
        brightness: 1,
        contrast: 1.08,
        saturation: 1.12,
        temperature: 0.08,
        tint: 0,
        fallback: false,
      },
      antiAliasing: { enabled: false, mode: 'smaa', fallback: false },
    });
  });

  it('keeps explicit values', () => {
    const options = validateCreateOptions({
      canvas: '#app',
      backend: 'webgl2',
      autoResize: false,
      pixelRatio: 1.5,
      antialias: false,
      shadows: false,
      toneMapping: 'neutral',
      exposure: 2,
      pipeline: {
        quality: 'medium',
        bloom: { enabled: true, strength: 1.1, threshold: 0.6 },
        vignette: true,
      },
    });
    expect(options).toMatchObject({
      backend: 'webgl2',
      autoResize: false,
      pixelRatio: 1.5,
      antialias: false,
      shadows: false,
      toneMapping: 'neutral',
      exposure: 2,
    });
    expect(options.pipeline).toMatchObject({
      quality: 'medium',
      bloom: { enabled: true, strength: 1.1, radius: 0.5, threshold: 0.6, fallback: false },
      vignette: { enabled: true, strength: 0.35, softness: 0.4 },
      ao: { enabled: false },
      ssr: { enabled: false },
      gi: { enabled: false },
      fog: { enabled: false },
      dof: { enabled: false },
      colorGrading: { enabled: false },
      antiAliasing: { enabled: false, mode: 'smaa', fallback: false },
    });
  });

  it('rejects bad values with a path and a hint', () => {
    expectInvalid(() => validateCreateOptions({} as never), 'options.canvas');
    expectInvalid(() => validateCreateOptions({ canvas: '' }), 'options.canvas');
    expectInvalid(
      () => validateCreateOptions({ canvas: '#app', backend: 'vulkan' as never }),
      'options.backend',
    );
    expectInvalid(
      () => validateCreateOptions({ canvas: '#app', pixelRatio: 0 }),
      'options.pixelRatio',
    );
    expectInvalid(
      () => validateCreateOptions({ canvas: '#app', exposure: Number.NaN }),
      'options.exposure',
    );
    expectInvalid(
      () => validateCreateOptions({ canvas: '#app', onError: 'nope' as never }),
      'options.onError',
    );
    expectInvalid(
      () => validateCreateOptions({ canvas: '#app', pipeline: 'bloom' as never }),
      'options.pipeline',
    );
    expectInvalid(
      () =>
        validateCreateOptions({
          canvas: '#app',
          pipeline: { quality: 'extreme' as never },
        }),
      'options.pipeline.quality',
    );
    expectInvalid(
      () =>
        validateCreateOptions({
          canvas: '#app',
          pipeline: { bloom: { strength: -1 } },
        }),
      'options.pipeline.bloom.strength',
    );
    expectInvalid(
      () =>
        validateCreateOptions({
          canvas: '#app',
          pipeline: { bloom: { radius: 2 } },
        }),
      'options.pipeline.bloom.radius',
    );
    expectInvalid(
      () =>
        validateCreateOptions({
          canvas: '#app',
          pipeline: { bloom: { threshold: 11 } },
        }),
      'options.pipeline.bloom.threshold',
    );
    expectInvalid(
      () =>
        validateCreateOptions({
          canvas: '#app',
          pipeline: { bloom: { enabled: 'yes' as never } },
        }),
      'options.pipeline.bloom.enabled',
    );
    expectInvalid(
      () =>
        validateCreateOptions({
          canvas: '#app',
          pipeline: { vignette: { strength: 1.5 } },
        }),
      'options.pipeline.vignette.strength',
    );
    expectInvalid(
      () =>
        validateCreateOptions({
          canvas: '#app',
          pipeline: { vignette: { softness: -0.1 } },
        }),
      'options.pipeline.vignette.softness',
    );
    expectInvalid(
      () => validateCreateOptions({ canvas: '#app', pipeline: { bloom: null as never } }),
      'options.pipeline.bloom',
    );
  });
});

describe('value readers', () => {
  it('reads numbers with limits', () => {
    expect(readNumber(undefined, 'x', { fallback: 3 })).toBe(3);
    expect(readNumber(2, 'x', { min: 1, max: 5 })).toBe(2);
    const below = expectInvalid(() => readNumber(0, 'x', { min: 1 }), 'x');
    expect(below.message).toContain('x');
    expect(below.message).toContain('received 0');
    const above = expectInvalid(() => readNumber(6, 'x', { max: 5 }), 'x');
    expect(above.message).toContain('received 6');
    expectInvalid(() => readNumber(1.5, 'x', { integer: true }), 'x');
    expectInvalid(() => readNumber(undefined, 'x'), 'x');
  });

  it('reads vectors', () => {
    expect(readVec3([1, 2, 3], 'v')).toEqual([1, 2, 3]);
    expect(readVec3(undefined, 'v', [0, 0, 0])).toEqual([0, 0, 0]);
    expectInvalid(() => readVec3([1, 2], 'v'), 'v');
    expectInvalid(() => readVec3([1, 2, Number.POSITIVE_INFINITY], 'v'), 'v');
  });

  it('reads colors', () => {
    expect(readColor('#ff0000', 'c')).toBe('#ff0000');
    expect(readColor(0x00ff00, 'c')).toBe(0x00ff00);
    expectInvalid(() => readColor('red', 'c'), 'c');
    expectInvalid(() => readColor(-1, 'c'), 'c');
  });

  it('reads enums', () => {
    expect(readEnum('b', 'e', ['a', 'b'] as const, 'a')).toBe('b');
    expect(readEnum(undefined, 'e', ['a', 'b'] as const, 'a')).toBe('a');
    const invalid = expectInvalid(() => readEnum('c', 'e', ['a', 'b'] as const, 'a'), 'e');
    expect(invalid.message).toContain('e');
    expect(invalid.message).toContain('a');
    expect(invalid.message).toContain('b');
    expect(invalid.hint).toContain('a');
    expect(invalid.hint).toContain('b');
  });
});

describe('scene options', () => {
  it('accepts an empty scene', () => {
    expect(validateSceneOptions()).toEqual({});
  });

  it('accepts a null background', () => {
    expect(validateSceneOptions({ background: null })).toEqual({ background: null });
  });

  it('rejects a bad background', () => {
    expectInvalid(() => validateSceneOptions({ background: 'blue' }), 'scene.background');
  });
});

describe('canvas resolution', () => {
  it('wraps an invalid selector error in NexusError', () => {
    vi.stubGlobal('document', {
      querySelector: () => {
        throw new SyntaxError('bad selector');
      },
    });
    try {
      expectInvalid(() => resolveCanvas('['), 'options.canvas');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('camera options', () => {
  it('fills defaults', () => {
    expect(validateCameraOptions()).toEqual({
      fov: 50,
      near: 0.1,
      far: 1000,
      position: [0, 0, 5],
      lookAt: [0, 0, 0],
    });
  });

  it('rejects a far plane inside the near plane', () => {
    expectInvalid(() => validateCameraOptions({ near: 10, far: 5 }), 'camera.far');
  });

  it('rejects a field of view outside the range', () => {
    expectInvalid(() => validateCameraOptions({ fov: 180 }), 'camera.fov');
  });
});

describe('object options', () => {
  it('fills defaults for a box', () => {
    const object = validateObjectOptions({ geometry: { type: 'box' } });
    expect(object.geometry).toEqual({ type: 'box', width: 1, height: 1, depth: 1 });
    expect(object.material).toMatchObject({ color: '#cccccc', roughness: 0.5 });
    expect(object.position).toEqual([0, 0, 0]);
    expect(object.scale).toEqual([1, 1, 1]);
    expect(object.castShadow).toBe(true);
    expect(object.receiveShadow).toBe(true);
  });

  it('accepts a uniform scale', () => {
    const object = validateObjectOptions({ geometry: { type: 'sphere' }, scale: 2 });
    expect(object.scale).toEqual([2, 2, 2]);
  });

  it('makes a transparent material when opacity is below one', () => {
    const object = validateObjectOptions({
      geometry: { type: 'plane' },
      material: { opacity: 0.5 },
    });
    expect(object.material).toMatchObject({ transparent: true });
  });

  it('rejects unknown geometry', () => {
    expectInvalid(
      () => validateObjectOptions({ geometry: { type: 'torus' } as never }),
      'object.geometry.type',
    );
  });

  it('rejects a negative scale', () => {
    expectInvalid(
      () => validateObjectOptions({ geometry: { type: 'box' }, scale: [-1, 1, 1] }),
      'object.scale',
    );
  });

  it('rejects a bad material side', () => {
    expectInvalid(
      () =>
        validateObjectOptions({
          geometry: { type: 'box' },
          material: { side: 'left' as never },
        }),
      'object.material.side',
    );
  });
});

describe('light options', () => {
  it('fills defaults for each type', () => {
    expect(validateLightOptions({ type: 'ambient' })).toMatchObject({
      type: 'ambient',
      intensity: 1,
      color: '#ffffff',
    });
    expect(validateLightOptions({ type: 'hemisphere' })).toMatchObject({
      type: 'hemisphere',
      groundColor: '#444444',
    });
    expect(validateLightOptions({ type: 'directional' })).toMatchObject({
      type: 'directional',
      castShadow: false,
      shadowMapSize: 1024,
      shadowCameraSize: 10,
    });
    expect(validateLightOptions({ type: 'point' })).toMatchObject({
      type: 'point',
      decay: 2,
      distance: 0,
    });
    expect(validateLightOptions({ type: 'spot' })).toMatchObject({
      type: 'spot',
      angle: 45,
      penumbra: 0.2,
    });
  });

  it('rejects an unknown light type', () => {
    expectInvalid(() => validateLightOptions({ type: 'laser' } as never), 'light.type');
  });

  it('rejects a negative intensity', () => {
    expectInvalid(() => validateLightOptions({ type: 'ambient', intensity: -1 }), 'light.intensity');
  });

  it('rejects a shadow map size that is not a power-friendly integer', () => {
    expectInvalid(
      () => validateLightOptions({ type: 'directional', shadowMapSize: 100.5 }),
      'light.shadowMapSize',
    );
  });

  it('rejects a spot angle outside the range', () => {
    expectInvalid(() => validateLightOptions({ type: 'spot', angle: 90 }), 'light.angle');
  });
});
