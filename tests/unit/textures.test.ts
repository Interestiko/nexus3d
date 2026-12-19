import {
  ClampToEdgeWrapping,
  DataTexture,
  EquirectangularReflectionMapping,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
} from 'three';
import type { Texture } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { NexusError } from '../../src/core/errors.js';
import { TextureHandle } from '../../src/textures/TextureHandle.js';
import { TextureManager } from '../../src/textures/TextureManager.js';
import { generateProceduralData } from '../../src/textures/procedural.js';
import { validateProceduralTextureOptions } from '../../src/textures/validation.js';
import type { ProceduralTextureOptions } from '../../src/textures/types.js';

function makeManager(): {
  manager: TextureManager;
  setDisposed: (value: boolean) => void;
} {
  let disposed = false;
  const manager = new TextureManager(() => disposed);
  return {
    manager,
    setDisposed: (value) => {
      disposed = value;
    },
  };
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

function pixel(data: Uint8Array, index: number): [number, number, number, number] {
  const offset = index * 4;
  return [data[offset] ?? 0, data[offset + 1] ?? 0, data[offset + 2] ?? 0, data[offset + 3] ?? 0];
}

describe('procedural texture data', () => {
  it('generates checker, gradient, noise, and normal patterns', () => {
    const checker = generateProceduralData(
      validateProceduralTextureOptions({
        type: 'checker',
        width: 2,
        height: 2,
        cells: 2,
        colorA: '#ff0000',
        colorB: '#0000ff',
      }),
    );
    expect([...checker]).toEqual([
      255, 0, 0, 255, 0, 0, 255, 255,
      0, 0, 255, 255, 255, 0, 0, 255,
    ]);

    const gradient = generateProceduralData(
      validateProceduralTextureOptions({
        type: 'gradient',
        width: 3,
        height: 1,
        colorA: '#000000',
        colorB: '#ffffff',
      }),
    );
    expect(pixel(gradient, 0)).toEqual([0, 0, 0, 255]);
    expect(pixel(gradient, 1)[0]).toBeGreaterThan(100);
    expect(pixel(gradient, 1)[0]).toBeLessThan(155);
    expect(pixel(gradient, 2)).toEqual([255, 255, 255, 255]);

    const noiseOptions = validateProceduralTextureOptions({
      type: 'noise',
      width: 16,
      height: 16,
      cells: 3,
    });
    const noise = generateProceduralData(noiseOptions);
    const noiseAgain = generateProceduralData(noiseOptions);
    expect([...noise]).toEqual([...noiseAgain]);
    const values = new Set<number>();
    for (let i = 0; i < 16 * 16; i += 1) {
      const [r, g, b, a] = pixel(noise, i);
      expect(r).toBe(g);
      expect(g).toBe(b);
      expect(a).toBe(255);
      values.add(r);
    }
    expect(values.size).toBeGreaterThan(8);

    const normal = generateProceduralData(
      validateProceduralTextureOptions({
        type: 'normal',
        width: 16,
        height: 16,
        cells: 2,
        strength: 1.5,
      }),
    );
    let variedRed = 0;
    for (let i = 0; i < 16 * 16; i += 1) {
      const [r, g, b, a] = pixel(normal, i);
      expect(a).toBe(255);
      expect(b).toBeGreaterThan(127);
      if (r !== 128 || g !== 128) variedRed += 1;
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(255);
    }
    expect(variedRed).toBeGreaterThan(20);
  });

  it('rejects invalid procedural texture options with paths', () => {
    expectNexusError(
      () => validateProceduralTextureOptions({ type: 'swirl' } as never),
      'INVALID_OPTION',
      'texture.type',
    );
    expectNexusError(
      () => validateProceduralTextureOptions({} as never),
      'INVALID_OPTION',
      'texture.type',
    );
    expectNexusError(
      () => validateProceduralTextureOptions({ type: 'checker', width: 0 }),
      'INVALID_OPTION',
      'texture.width',
    );
    expectNexusError(
      () => validateProceduralTextureOptions({ type: 'checker', height: 1.5 }),
      'INVALID_OPTION',
      'texture.height',
    );
    expectNexusError(
      () => validateProceduralTextureOptions({ type: 'checker', cells: 65 }),
      'INVALID_OPTION',
      'texture.cells',
    );
    expectNexusError(
      () => validateProceduralTextureOptions({ type: 'checker', repeat: [1] as never }),
      'INVALID_OPTION',
      'texture.repeat',
    );
    expectNexusError(
      () => validateProceduralTextureOptions({ type: 'checker', repeat: [1, 0] }),
      'INVALID_OPTION',
      'texture.repeat.v',
    );
    expectNexusError(
      () => validateProceduralTextureOptions({ type: 'checker', offset: [0, 101] }),
      'INVALID_OPTION',
      'texture.offset.v',
    );
    expectNexusError(
      () => validateProceduralTextureOptions({ type: 'checker', wrap: 'mirror' as never }),
      'INVALID_OPTION',
      'texture.wrap',
    );
    expectNexusError(
      () => validateProceduralTextureOptions({ type: 'normal', strength: 11 }),
      'INVALID_OPTION',
      'texture.strength',
    );
    expectNexusError(
      () => validateProceduralTextureOptions({ type: 'checker', colorA: 'red' as never }),
      'INVALID_OPTION',
      'texture.colorA',
    );
    expectNexusError(
      () => validateProceduralTextureOptions({ type: 'checker', name: '' }),
      'INVALID_OPTION',
      'texture.name',
    );
    expectNexusError(
      () => validateProceduralTextureOptions(null as never),
      'INVALID_OPTION',
      'texture',
    );
  });
});

describe('TextureManager', () => {
  it('creates procedural handles with lazy views for each color space role', () => {
    const { manager } = makeManager();
    const handle = manager.create({ type: 'checker' }) as TextureHandle;

    expect(handle.id).toMatch(/^texture-\d+$/);
    expect(handle.name).toBe(handle.id);
    expect(handle.width).toBe(64);
    expect(handle.height).toBe(64);
    expect(handle.source).toBe('procedural');
    expect(handle.disposed).toBe(false);

    const colorView = handle.getNativeTexture('color');
    expect(colorView).toBeInstanceOf(DataTexture);
    expect(colorView.colorSpace).toBe(SRGBColorSpace);
    expect(colorView.wrapS).toBe(RepeatWrapping);
    expect(colorView.wrapT).toBe(RepeatWrapping);
    expect(colorView.repeat.toArray()).toEqual([1, 1]);
    expect(colorView.offset.toArray()).toEqual([0, 0]);
    expect(colorView.generateMipmaps).toBe(true);
    expect(colorView.minFilter).toBe(LinearMipmapLinearFilter);
    const image = colorView.image as { width: number; height: number };
    expect(image.width).toBe(64);
    expect(image.height).toBe(64);
    expect(handle.getNativeTexture('color')).toBe(colorView);

    const dataView = handle.getNativeTexture('data');
    expect(dataView).not.toBe(colorView);
    expect(dataView.colorSpace).toBe(NoColorSpace);

    const envView = handle.getEnvironmentTexture();
    expect(envView).not.toBe(colorView);
    expect(envView).not.toBe(dataView);
    expect(envView.mapping).toBe(EquirectangularReflectionMapping);
    expect(envView.colorSpace).toBe(SRGBColorSpace);
    expect(handle.getEnvironmentTexture()).toBe(envView);

    const configured = manager.create({
      type: 'normal',
      name: 'Bumps',
      width: 8,
      height: 4,
      cells: 2,
      repeat: [2, 3],
      offset: [0.25, 0.5],
      wrap: 'clamp',
    }) as TextureHandle;
    expect(configured.name).toBe('Bumps');
    expect(configured.width).toBe(8);
    expect(configured.height).toBe(4);
    const configuredView = configured.getNativeTexture('data');
    expect(configuredView.wrapS).toBe(ClampToEdgeWrapping);
    expect(configuredView.wrapT).toBe(ClampToEdgeWrapping);
    expect(configuredView.repeat.toArray()).toEqual([2, 3]);
    expect(configuredView.offset.toArray()).toEqual([0.25, 0.5]);

    expect(manager.snapshot()).toEqual({ count: 2, live: 2, procedural: 2, loaded: 0 });
    expect(manager.list()).toEqual([handle, configured]);
  });

  it('disposes views and handles through the handle or manager', () => {
    const { manager } = makeManager();
    const handle = manager.create({ type: 'gradient', width: 16, height: 16 }) as TextureHandle;
    const colorView = handle.getNativeTexture('color');
    const dataView = handle.getNativeTexture('data');
    const envView = handle.getEnvironmentTexture();
    const colorDispose = vi.spyOn(colorView, 'dispose');
    const dataDispose = vi.spyOn(dataView, 'dispose');
    const envDispose = vi.spyOn(envView, 'dispose');

    handle.dispose();
    expect(handle.disposed).toBe(true);
    expect(colorDispose).toHaveBeenCalledTimes(1);
    expect(dataDispose).toHaveBeenCalledTimes(1);
    expect(envDispose).toHaveBeenCalledTimes(1);
    expectNexusError(() => handle.getNativeTexture('color'), 'DISPOSED');
    expectNexusError(() => handle.getEnvironmentTexture(), 'DISPOSED');
    expect(() => handle.dispose()).not.toThrow();
    expect(colorDispose).toHaveBeenCalledTimes(1);
    expect(manager.snapshot()).toEqual({ count: 1, live: 0, procedural: 0, loaded: 0 });

    const second = manager.create({ type: 'noise', width: 8, height: 8 }) as TextureHandle;
    const report = manager.disposeAll();
    expect(report).toEqual([]);
    expect(second.disposed).toBe(true);
    expect(manager.snapshot()).toEqual({ count: 2, live: 0, procedural: 0, loaded: 0 });
    expect(manager.disposeAll()).toEqual([]);
  });

  it('reports dispose errors from the manager', () => {
    const { manager } = makeManager();
    const handle = manager.create({ type: 'checker', width: 4, height: 4 }) as TextureHandle;
    handle.dispose = () => {
      throw new Error('dispose failed');
    };

    const report = manager.disposeAll();
    expect(report).toHaveLength(1);
    expect(report[0]).toBeInstanceOf(NexusError);
    expect(report[0]?.code).toBe('RESOURCE_DISPOSE_FAILED');
    expect(report[0]?.message).toContain(handle.name);
    expect(report[0]?.hint).toBeTruthy();
  });

  it('rejects work after the engine or manager is disposed', async () => {
    const { manager, setDisposed } = makeManager();
    setDisposed(true);
    expectNexusError(() => manager.create({ type: 'checker' }), 'DISPOSED');
    await expect(manager.load('https://example.test/texture.png')).rejects.toMatchObject({
      code: 'DISPOSED',
    });

    const live = makeManager();
    await expect(live.manager.load('')).rejects.toMatchObject({
      code: 'INVALID_OPTION',
      path: 'texture.url',
    });
    await expect(live.manager.load(12 as never)).rejects.toMatchObject({
      code: 'INVALID_OPTION',
      path: 'texture.url',
    });
    await expect(live.manager.load('https://example.test/a.png')).rejects.toMatchObject({
      code: 'TEXTURE_LOAD_FAILED',
      path: 'texture.url',
      hint: expect.any(String),
    });
  });

  it('rejects with DISPOSED and records no failed load when loading rejects after disposal', async () => {
    let rejectLoad: ((error: unknown) => void) | undefined;
    const loadAsync = vi.spyOn(TextureLoader.prototype, 'loadAsync').mockImplementation(
      () =>
        new Promise<never>((_, reject) => {
          rejectLoad = reject;
        }),
    );
    try {
      const { manager, setDisposed } = makeManager();
      const pending = manager.load('https://example.test/late-failure.png');
      expect(manager.pendingRegistryLoads()).toHaveLength(1);
      setDisposed(true);
      manager.disposeAll();
      rejectLoad?.(new Error('network closed'));
      await expect(pending).rejects.toMatchObject({ code: 'DISPOSED' });
      expect(manager.failedRegistryLoads()).toEqual([]);
      expect(manager.pendingRegistryLoads()).toEqual([]);
      expect(manager.snapshot()).toEqual({ count: 0, live: 0, procedural: 0, loaded: 0 });
    } finally {
      loadAsync.mockRestore();
    }
  });

  it('disposes a late texture and rejects with DISPOSED when loading resolves after disposal', async () => {
    let resolveLoad: ((texture: Texture<HTMLImageElement>) => void) | undefined;
    const loadAsync = vi.spyOn(TextureLoader.prototype, 'loadAsync').mockImplementation(
      () =>
        new Promise<Texture<HTMLImageElement>>((resolve) => {
          resolveLoad = resolve;
        }),
    );
    try {
      const { manager, setDisposed } = makeManager();
      const pending = manager.load('https://example.test/late-success.png');
      setDisposed(true);
      manager.disposeAll();
      const base = {
        dispose: vi.fn(),
        image: { width: 4, height: 4 },
      } as unknown as Texture<HTMLImageElement>;
      resolveLoad?.(base);
      await expect(pending).rejects.toMatchObject({ code: 'DISPOSED' });
      expect(base.dispose).toHaveBeenCalledTimes(1);
      expect(manager.list()).toEqual([]);
      expect(manager.failedRegistryLoads()).toEqual([]);
      expect(manager.snapshot()).toEqual({ count: 0, live: 0, procedural: 0, loaded: 0 });
    } finally {
      loadAsync.mockRestore();
    }
  });

  it('validates load options before fetching', async () => {
    const { manager } = makeManager();
    await expect(
      manager.load('https://example.test/texture.png', { repeat: [1, 0] }),
    ).rejects.toMatchObject({
      code: 'INVALID_OPTION',
      path: 'texture.repeat.v',
    });
    await expect(
      manager.load('https://example.test/texture.png', { name: '' }),
    ).rejects.toMatchObject({
      code: 'INVALID_OPTION',
      path: 'texture.name',
    });
    await expect(
      manager.load('https://example.test/texture.png', null as never),
    ).rejects.toMatchObject({
      code: 'INVALID_OPTION',
      path: 'texture',
    });
    expect(manager.snapshot()).toEqual({ count: 0, live: 0, procedural: 0, loaded: 0 });
  });
});

describe('TextureManager options typing', () => {
  it('accepts the documented procedural fields', () => {
    const options: ProceduralTextureOptions = {
      type: 'checker',
      name: 'Tiles',
      width: 128,
      height: 64,
      cells: 4,
      colorA: 0x112233,
      colorB: '#aabbcc',
      repeat: [2, 4],
      offset: [0.5, 0.25],
      wrap: 'repeat',
    };
    const resolved = validateProceduralTextureOptions(options);
    expect(resolved).toMatchObject({
      type: 'checker',
      name: 'Tiles',
      width: 128,
      height: 64,
      cells: 4,
      repeat: [2, 4],
      offset: [0.5, 0.25],
      wrap: 'repeat',
    });
  });
});
