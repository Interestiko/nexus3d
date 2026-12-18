import type { AssetInstantiateOptions, NexusAssetInstance } from '../assets/types.js';
import type { ToneMappingOptions, ToneMappingState } from '../core/types.js';
import type { PipelineOptions, ResolvedPipelineOptions } from '../pipeline/types.js';
import type {
  NexusTexture,
  ProceduralTextureOptions,
  TextureLoadOptions,
} from '../textures/types.js';

/** Texture factory used by scene deserialization. */
export interface SceneTextureProvider {
  create(options: ProceduralTextureOptions): NexusTexture;
  load(url: string, options?: TextureLoadOptions): Promise<NexusTexture>;
}

/** Loaded asset handle surface used by scene deserialization. */
export interface SceneAssetProvider {
  instantiate(options: AssetInstantiateOptions): NexusAssetInstance;
  dispose(): void;
}

/** Engine services used by scene serialization, rendering settings, and deserialization. */
export interface SceneRuntimeContext {
  readonly textures: SceneTextureProvider | null;
  readonly loadAsset: ((url: string) => Promise<SceneAssetProvider>) | null;
  getToneMapping(): ToneMappingState;
  configureToneMapping(options: ToneMappingOptions): void;
  getPipeline(): ResolvedPipelineOptions;
  configurePipeline(options: PipelineOptions): void;
}
