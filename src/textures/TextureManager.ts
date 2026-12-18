import { TextureLoader } from 'three';
import type { Texture } from 'three';
import { NexusError } from '../core/errors.js';
import { createId } from '../core/ids.js';
import { invalid } from '../core/validation.js';
import { TextureHandle } from './TextureHandle.js';
import type {
  NexusTexture,
  ProceduralTextureOptions,
  TextureLoadOptions,
  TextureManagerApi,
  TextureManagerSnapshot,
} from './types.js';
import { validateProceduralTextureOptions, validateTextureLoadOptions } from './validation.js';

/** Owns procedural and loaded textures for one engine. */
export class TextureManager implements TextureManagerApi {
  private readonly isEngineDisposed: () => boolean;
  private readonly handles: TextureHandle[] = [];
  private readonly ownerToken: object = {};
  private disposedFlag = false;

  constructor(isEngineDisposed: () => boolean) {
    this.isEngineDisposed = isEngineDisposed;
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

  async load(url: string, options?: TextureLoadOptions): Promise<NexusTexture> {
    this.assertAlive();
    if (typeof url !== 'string' || url.trim().length === 0) {
      throw invalid('texture.url', 'texture.url must be a non-empty string.', 'Pass an image URL.');
    }
    const resolved = validateTextureLoadOptions(options, 'texture');

    let base: Texture;
    try {
      const loader = new TextureLoader();
      loader.setCrossOrigin('anonymous');
      base = await loader.loadAsync(url);
    } catch (cause) {
      throw new NexusError('TEXTURE_LOAD_FAILED', `Texture could not be loaded from "${url}".`, {
        path: 'texture.url',
        hint: 'Check that the URL is reachable and points to a supported image.',
        cause,
      });
    }

    if (this.isEngineDisposed() || this.disposedFlag) {
      base.dispose();
      this.assertAlive();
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

  /** @internal Disposes every texture handle and reports failures. */
  disposeAll(): NexusError[] {
    if (this.disposedFlag) return [];
    this.disposedFlag = true;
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

  private assertAlive(): void {
    if (this.isEngineDisposed() || this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
  }
}
