import {
  ClampToEdgeWrapping,
  DataTexture,
  EquirectangularReflectionMapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  UnsignedByteType,
  UVMapping,
} from 'three';
import { NexusError } from '../core/errors.js';
import { generateProceduralData } from './procedural.js';
import type { ResolvedProceduralTextureOptions } from './procedural.js';
import type { ProceduralTextureType, TextureWrap } from './types.js';
import type { ResolvedTextureLoadOptions } from './validation.js';

export type TextureRole = 'color' | 'data';
type ViewKey = TextureRole | 'environment';

export interface TextureTransform {
  repeat: readonly [number, number];
  offset: readonly [number, number];
  wrap: TextureWrap;
}

/** Owns the Three.js texture views for one logical texture handle. */
export class TextureHandle {
  readonly id: string;
  readonly name: string;
  readonly source: 'procedural' | 'loaded';
  private readonly widthValue: number;
  private readonly heightValue: number;
  private readonly transform: TextureTransform;
  private readonly proceduralOptions: ResolvedProceduralTextureOptions | null;
  private readonly proceduralType: ProceduralTextureType | null;
  private readonly sourceUrl: string | null;
  private proceduralData: Uint8Array | null;
  private readonly loadedBase: Texture | null;
  private readonly ownerToken: object;
  private readonly views = new Map<ViewKey, Texture>();
  private disposedFlag = false;

  private constructor(
    id: string,
    name: string,
    width: number,
    height: number,
    transform: TextureTransform,
    source: 'procedural' | 'loaded',
    proceduralOptions: ResolvedProceduralTextureOptions | null,
    proceduralData: Uint8Array | null,
    loadedBase: Texture | null,
    ownerToken: object,
    sourceUrl: string | null = null,
  ) {
    this.id = id;
    this.name = name;
    this.widthValue = width;
    this.heightValue = height;
    this.transform = transform;
    this.source = source;
    this.proceduralOptions = proceduralOptions;
    this.proceduralType = proceduralOptions?.type ?? null;
    this.proceduralData = proceduralData;
    this.loadedBase = loadedBase;
    this.ownerToken = ownerToken;
    this.sourceUrl = sourceUrl;
  }

  /** @internal Creates a texture handle from precomputed RGBA bytes. */
  static generated(
    id: string,
    name: string,
    data: Uint8Array,
    width: number,
    height: number,
    transform: TextureTransform,
    ownerToken: object,
  ): TextureHandle {
    const idName = name;
    return new TextureHandle(
      id,
      idName,
      width,
      height,
      transform,
      'procedural',
      null,
      data,
      null,
      ownerToken,
    );
  }

  static procedural(
    id: string,
    options: ResolvedProceduralTextureOptions,
    ownerToken: object,
  ): TextureHandle {
    const data = generateProceduralData(options);
    return new TextureHandle(
      id,
      options.name ?? id,
      options.width,
      options.height,
      { repeat: options.repeat, offset: options.offset, wrap: options.wrap },
      'procedural',
      options,
      data,
      null,
      ownerToken,
    );
  }

  static loaded(
    id: string,
    name: string,
    base: Texture,
    options: ResolvedTextureLoadOptions,
    width: number,
    height: number,
    ownerToken: object,
    url: string,
  ): TextureHandle {
    base.colorSpace = NoColorSpace;
    return new TextureHandle(
      id,
      name,
      width,
      height,
      { repeat: options.repeat, offset: options.offset, wrap: options.wrap },
      'loaded',
      null,
      null,
      base,
      ownerToken,
      url,
    );
  }

  /** @internal Returns the serialization data for scene documents. Works after disposal. */
  getDocumentInfo(): {
    readonly source: 'procedural' | 'loaded';
    readonly width: number;
    readonly height: number;
    readonly procedural: ResolvedProceduralTextureOptions | null;
    readonly url: string | null;
    readonly repeat: readonly [number, number];
    readonly offset: readonly [number, number];
    readonly wrap: TextureWrap;
  } {
    return {
      source: this.source,
      width: this.widthValue,
      height: this.heightValue,
      procedural: this.proceduralOptions,
      url: this.sourceUrl,
      repeat: this.transform.repeat,
      offset: this.transform.offset,
      wrap: this.transform.wrap,
    };
  }

  /** @internal Checks whether this handle belongs to a texture manager token. */
  isOwnedBy(ownerToken: object): boolean {
    return this.ownerToken === ownerToken;
  }

  get width(): number {
    return this.widthValue;
  }

  get height(): number {
    return this.heightValue;
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  /** @internal Returns the native texture configured for a material slot role. */
  getNativeTexture(role: TextureRole): Texture {
    this.assertAlive();
    const existing = this.views.get(role);
    if (existing !== undefined) return existing;

    const view = this.createView(role);
    this.views.set(role, view);
    return view;
  }

  /** @internal Returns a native equirectangular texture configured for scene lighting. */
  getEnvironmentTexture(): Texture {
    this.assertAlive();
    const existing = this.views.get('environment');
    if (existing !== undefined) return existing;

    const view = this.createView('environment');
    this.views.set('environment', view);
    return view;
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    for (const view of this.views.values()) {
      view.dispose();
    }
    this.views.clear();
    if (this.loadedBase !== null) {
      this.loadedBase.dispose();
    }
    this.proceduralData = null;
  }

  private createView(key: ViewKey): Texture {
    const isEnvironment = key === 'environment';
    const colorSpace = key === 'data' ? NoColorSpace : SRGBColorSpace;
    const wrap = this.transform.wrap === 'clamp' ? ClampToEdgeWrapping : RepeatWrapping;
    let view: Texture;

    if (this.loadedBase !== null) {
      view = this.loadedBase.clone();
      view.colorSpace = colorSpace;
      view.mapping = isEnvironment ? EquirectangularReflectionMapping : UVMapping;
      view.wrapS = wrap;
      view.wrapT = wrap;
    } else {
      if (this.proceduralData === null) {
        throw new Error('Nexus3D texture data is not available.');
      }
      const texture = new DataTexture(
        this.proceduralData,
        this.widthValue,
        this.heightValue,
        RGBAFormat,
        UnsignedByteType,
      );
      texture.name = `${this.name}${this.proceduralType !== null ? `-${this.proceduralType}` : ''}`;
      texture.flipY = false;
      texture.generateMipmaps = !isEnvironment;
      texture.minFilter = isEnvironment ? LinearFilter : LinearMipmapLinearFilter;
      texture.magFilter = LinearFilter;
      texture.colorSpace = colorSpace;
      texture.mapping = isEnvironment ? EquirectangularReflectionMapping : UVMapping;
      texture.wrapS = wrap;
      texture.wrapT = wrap;
      view = texture;
    }

    view.repeat.set(this.transform.repeat[0], this.transform.repeat[1]);
    view.offset.set(this.transform.offset[0], this.transform.offset[1]);
    view.needsUpdate = true;
    return view;
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', `Texture "${this.name}" is disposed.`, {
        hint: 'Create or load a new texture with nx.textures.',
      });
    }
  }
}

/** @internal Checks whether a value is a texture handle created by Nexus3D. */
export function isTextureHandle(value: unknown): value is TextureHandle {
  return value instanceof TextureHandle;
}
