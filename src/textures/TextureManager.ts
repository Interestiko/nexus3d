import { TextureLoader } from 'three';
import type { Texture } from 'three';
import { NexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import { invalid } from '../core/validation.js';
import { SurfaceHandle } from './SurfaceHandle.js';
import { TextureHandle } from './TextureHandle.js';
import type { NexusSurface, SurfaceOptions, SurfaceType } from './surfaceTypes.js';
import { generateSurfaceData, validateSurfaceOptions } from './surfaceGenerator.js';
import type {
  NexusTexture,
  ProceduralTextureOptions,
  TextureLoadOptions,
  TextureManagerApi,
  TextureManagerSnapshot,
} from './types.js';
import { validateProceduralTextureOptions, validateTextureLoadOptions } from './validation.js';
import type { RegistryFailedLoad, RegistryPendingLoad } from '../registry/loadInfo.js';

/** Owns procedural and loaded textures for one engine. */
export class TextureManager implements TextureManagerApi {
  private readonly isEngineDisposed: () => boolean;
  private readonly getQualityScale: () => number;
  private readonly handles: TextureHandle[] = [];
  private readonly surfaces: SurfaceHandle[] = [];
  private readonly ownerToken: object = {};
  private readonly pendingLoads = new Map<number, { readonly url: string }>();
  private readonly failedLoads = new Map<string, { readonly url: string; readonly code: string; readonly message: string }>();
  private nextPendingId = 1;
  private disposedFlag = false;

  constructor(isEngineDisposed: () => boolean, getQualityScale: () => number = () => 1) {
    this.isEngineDisposed = isEngineDisposed;
    this.getQualityScale = getQualityScale;
  }

  /** @internal Checks whether a texture handle belongs to this manager. */
  owns(texture: TextureHandle): boolean {
    return texture.isOwnedBy(this.ownerToken);
  }

  create(options: ProceduralTextureOptions): NexusTexture {
    this.assertAlive();
    const resolved = validateProceduralTextureOptions(options, 'texture');
    const handle = TextureHandle.procedural(createId('texture'), resolved, this.ownerToken);
    this.handles.push(handle);
    return handle;
  }

  createSurface(options: SurfaceOptions): NexusSurface {
    this.assertAlive();
    const resolved = validateSurfaceOptions(options);
    const scaleValue = this.getQualityScale();
    const scale = Number.isFinite(scaleValue) ? Math.min(1, Math.max(0.125, scaleValue)) : 1;
    const width = Math.max(16, Math.round(resolved.width * scale));
    const height = Math.max(16, Math.round(resolved.height * scale));
    const data = generateSurfaceData({ ...resolved, width, height });
    const transform = {
      repeat: resolved.repeat,
      offset: resolved.offset,
      wrap: resolved.wrap,
      rotation: 0,
      anisotropy: 1,
      generateMipmaps: true,
    };
    const baseName = resolved.name ?? `${resolved.type}-${resolved.seed}`;
    const make = (suffix: string, bytes: Uint8Array): TextureHandle => {
      const handle = TextureHandle.generated(
        createId('texture'),
        `${baseName}:${suffix}`,
        bytes,
        width,
        height,
        transform,
        this.ownerToken,
      );
      this.handles.push(handle);
      return handle;
    };
    const surface = new SurfaceHandle({
      name: baseName,
      type: resolved.type,
      width,
      height,
      seed: resolved.seed,
      layers: resolved.layers.map((layer) => layer.type),
      map: make('color', data.color),
      normalMap: make('normal', data.normal),
      roughnessMap: make('roughness', data.roughness),
      metalnessMap: make('metalness', data.metalness),
      aoMap: make('ao', data.ao),
      heightMap: make('height', data.heightData),
    });
    this.surfaces.push(surface);
    return surface;
  }

  /** @internal Returns the number of generated surface sets, including disposed ones. */
  surfaceCount(): number {
    return this.surfaces.length;
  }

  /** @internal Returns the surface types supported by `createSurface()`. */
  supportedSurfaceTypes(): readonly SurfaceType[] {
    return ['wood', 'concrete', 'stone', 'metal', 'rust', 'dirt', 'fabric', 'plastic', 'glass', 'organic', 'water'];
  }

  async load(url: string, options?: TextureLoadOptions): Promise<NexusTexture> {
    this.assertAlive();
    if (typeof url !== 'string' || url.trim().length === 0) {
      throw invalid('texture.url', 'texture.url must be a non-empty string.', 'Pass an image URL.');
    }
    const resolved = validateTextureLoadOptions(options, 'texture');
    const pendingId = this.nextPendingId;
    this.nextPendingId += 1;
    this.pendingLoads.set(pendingId, { url });
    this.failedLoads.delete(url);

    let base: Texture;
    try {
      try {
        const loader = new TextureLoader();
        loader.setCrossOrigin('anonymous');
        base = await loader.loadAsync(url);
      } catch (cause) {
        if (this.isEngineDisposed() || this.disposedFlag) {
          throw this.disposedError();
        }
        const error = new NexusError('TEXTURE_LOAD_FAILED', `Texture could not be loaded from "${url}".`, {
          path: 'texture.url',
          hint: 'Check that the URL is reachable and points to a supported image.',
          cause,
        });
        this.failedLoads.set(url, { url, code: error.code, message: error.message });
        throw error;
      }
    } finally {
      this.pendingLoads.delete(pendingId);
    }

    if (this.isEngineDisposed() || this.disposedFlag) {
      base.dispose();
      throw this.disposedError();
    }

    const image = base.image as
      | { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number }
      | undefined;
    const width = Math.max(
      1,
      Math.round(image?.naturalWidth ?? image?.width ?? 1),
    );
    const height = Math.max(
      1,
      Math.round(image?.naturalHeight ?? image?.height ?? 1),
    );
    const id = createId('texture');
    const handle = TextureHandle.loaded(
      id,
      resolved.name ?? id,
      base,
      resolved,
      width,
      height,
      this.ownerToken,
      url,
    );
    this.handles.push(handle);
    this.failedLoads.delete(url);
    return handle;
  }

  list(): readonly NexusTexture[] {
    return this.handles.slice();
  }

  snapshot(): TextureManagerSnapshot {
    let live = 0;
    let procedural = 0;
    let loaded = 0;
    for (const handle of this.handles) {
      if (handle.disposed) continue;
      live += 1;
      if (handle.source === 'procedural') procedural += 1;
      else loaded += 1;
    }
    return { count: this.handles.length, live, procedural, loaded };
  }

  /** @internal Returns pending texture loads for registry snapshots. */
  pendingRegistryLoads(): readonly RegistryPendingLoad[] {
    const result: RegistryPendingLoad[] = [];
    for (const [id, entry] of this.pendingLoads) {
      result.push({ cacheKey: `texture-${id}`, url: entry.url, phase: 'load' });
    }
    return result;
  }

  /** @internal Returns failed texture loads kept for missing asset detection. */
  failedRegistryLoads(): readonly RegistryFailedLoad[] {
    return [...this.failedLoads.values()].map((entry) => ({
      cacheKey: entry.url,
      url: entry.url,
      code: entry.code,
      message: entry.message,
    }));
  }

  /** @internal Disposes every texture handle and reports failures. */
  disposeAll(): NexusError[] {
    if (this.disposedFlag) return [];
    this.disposedFlag = true;
    this.pendingLoads.clear();
    this.failedLoads.clear();
    this.surfaces.length = 0;
    const errors: NexusError[] = [];
    for (const handle of this.handles) {
      try {
        handle.dispose();
      } catch (cause) {
        errors.push(
          new NexusError('RESOURCE_DISPOSE_FAILED', `Texture "${handle.name}" could not be disposed.`, {
            cause,
            hint: 'Check the texture state for errors.',
          }),
        );
      }
    }
    return errors;
  }

  private disposedError(): NexusError {
    return new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
      hint: 'Create a new instance with createNexus().',
    });
  }

  private assertAlive(): void {
    if (this.isEngineDisposed() || this.disposedFlag) {
      throw this.disposedError();
    }
  }
}
