import { NexusError } from '../core/errors.js';
import { invalid } from '../core/readers.js';
import { Scene } from '../scene/Scene.js';
import type { NexusMaterial } from '../materials/types.js';
import type { AssetFormat, AssetInstantiateOptions, AssetStats, NexusAsset, NexusAssetInstance } from './types.js';
import type { AssetTemplate } from './AssetTemplate.js';
import type { AssetManager } from './AssetManager.js';
import { validateAssetInstantiateOptions } from './validation.js';

/** One load reference to a shared asset template. */
export class AssetHandle implements NexusAsset {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly format: AssetFormat;
  readonly materials: readonly NexusMaterial[];
  private readonly template: AssetTemplate;
  private readonly manager: AssetManager;
  private disposedFlag = false;

  constructor(template: AssetTemplate, manager: AssetManager) {
    this.id = template.id;
    this.name = template.name;
    this.url = template.url;
    this.format = template.format;
    this.materials = template.materials;
    this.template = template;
    this.manager = manager;
  }

  /** Current static statistics for the asset template. */
  get stats(): AssetStats {
    return this.template.stats;
  }

  get animationNames(): readonly string[] {
    return this.template.animationNames;
  }

  get warnings(): readonly import('./types.js').AssetImportWarning[] {
    return this.template.warnings;
  }

  /** @internal Returns the shared template for asset tools. */
  getTemplate(): AssetTemplate {
    return this.template;
  }

  /** @internal True while the handle is not disposed and the manager is alive. */
  isUsable(): boolean {
    return !this.disposedFlag && !this.manager.isDisposed();
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  instantiate(options: AssetInstantiateOptions): NexusAssetInstance {
    this.assertAlive();
    const resolved = validateAssetInstantiateOptions(options, 'asset.instantiate');
    if (!(resolved.scene instanceof Scene)) {
      throw invalid(
        'asset.instantiate.scene',
        'asset.instantiate.scene must be a scene from nexus.scenes.create().',
        'Pass a scene returned by nexus.scenes.create().',
      );
    }
    return this.template.instantiate(resolved, resolved.scene);
  }

  dispose(): void {
    this.disposeInternal();
  }

  /** @internal Releases the lease and reports disposal failures. */
  disposeInternal(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    this.manager.removeAsset(this);
    const errors = this.template.releaseLease();
    if (errors.length > 0) {
      throw errors[0];
    }
  }

  private assertAlive(): void {
    if (this.disposedFlag) {
      throw new NexusError('DISPOSED', 'This asset is disposed.', {
        hint: 'Load the asset again with nexus.assets.load().',
      });
    }
    if (this.manager.isDisposed()) {
      throw new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
        hint: 'Create a new instance with createNexus().',
      });
    }
  }
}
