import type { Object3D } from 'three';
import type { Scene, SceneAttachment } from '../scene/Scene.js';

/** @internal A native world object whose lifetime is tracked by the scene and its world. */
export class WorldAttachment implements SceneAttachment {
  readonly name: string;
  readonly object: Object3D;
  /** @internal Attachment kind used by scene inspection. */
  readonly attachmentKind = 'world' as const;
  private readonly scene: Scene;
  private readonly cleanup: () => void;
  private readonly onDisposed: (() => void) | undefined;
  private disposedFlag = false;

  constructor(
    scene: Scene,
    name: string,
    object: Object3D,
    cleanup: () => void,
    onDisposed?: () => void,
  ) {
    this.scene = scene;
    this.name = name;
    this.object = object;
    this.cleanup = cleanup;
    this.onDisposed = onDisposed;
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    try {
      if (!this.scene.disposed) {
        this.scene.detachWorldResource(this);
      }
    } finally {
      try {
        this.cleanup();
      } finally {
        this.object.removeFromParent();
        this.object.clear();
        this.onDisposed?.();
      }
    }
  }
}
