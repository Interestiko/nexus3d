import { createId } from '../core/ids.js';
import { NexusError } from '../core/errors.js';
import type { NexusSurface, SurfaceLayerType, SurfaceType } from './surfaceTypes.js';
import type { TextureHandle } from './TextureHandle.js';

/** Owns the six texture handles of one generated surface set. */
export class SurfaceHandle implements NexusSurface {
  readonly id: string;
  readonly name: string;
  readonly type: SurfaceType;
  readonly width: number;
  readonly height: number;
  readonly seed: number;
  readonly map: TextureHandle;
  readonly normalMap: TextureHandle;
  readonly roughnessMap: TextureHandle;
  readonly metalnessMap: TextureHandle;
  readonly aoMap: TextureHandle;
  readonly heightMap: TextureHandle;
  readonly layers: readonly SurfaceLayerType[];
  private readonly handles: readonly TextureHandle[];
  private disposedFlag = false;

  constructor(options: {
    name?: string;
    type: SurfaceType;
    width: number;
    height: number;
    seed: number;
    layers: readonly SurfaceLayerType[];
    map: TextureHandle;
    normalMap: TextureHandle;
    roughnessMap: TextureHandle;
    metalnessMap: TextureHandle;
    aoMap: TextureHandle;
    heightMap: TextureHandle;
  }) {
    this.id = createId('surface');
    this.name = options.name ?? this.id;
    this.type = options.type;
    this.width = options.width;
    this.height = options.height;
    this.seed = options.seed;
    this.layers = Object.freeze(options.layers.slice());
    this.map = options.map;
    this.normalMap = options.normalMap;
    this.roughnessMap = options.roughnessMap;
    this.metalnessMap = options.metalnessMap;
    this.aoMap = options.aoMap;
    this.heightMap = options.heightMap;
    this.handles = [
      options.map,
      options.normalMap,
      options.roughnessMap,
      options.metalnessMap,
      options.aoMap,
      options.heightMap,
    ];
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    let firstError: unknown = null;
    for (const handle of this.handles) {
      try {
        handle.dispose();
      } catch (error) {
        if (firstError === null) firstError = error;
      }
    }
    if (firstError !== null) {
      throw new NexusError('RESOURCE_DISPOSE_FAILED', `Surface "${this.name}" could not be fully disposed.`, {
        cause: firstError,
        hint: 'Check the generated texture handles for errors.',
      });
    }
  }
}
