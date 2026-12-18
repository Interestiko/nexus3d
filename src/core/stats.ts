import type { Backend, NexusStats } from './types.js';

export interface RendererInfoSnapshot {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  renderTargets: number;
  totalBytes: number;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** Collects a small, stable set of rendering statistics. */
export class Stats {
  private readonly backend: Backend;
  private frames = 0;
  private fps = 0;
  private frameTimeMs = 0;
  private windowStart = now();
  private windowFrames = 0;
  private lastDeltaMs = 0;
  private running = false;
  private width = 0;
  private height = 0;
  private pixelRatio = 1;
  private lastInfo: RendererInfoSnapshot = {
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    programs: 0,
    renderTargets: 0,
    totalBytes: 0,
  };

  constructor(backend: Backend) {
    this.backend = backend;
  }

  setViewport(width: number, height: number, pixelRatio: number): void {
    this.width = width;
    this.height = height;
    this.pixelRatio = pixelRatio;
  }

  setRunning(running: boolean): void {
    this.running = running;
  }

  recordFrame(deltaSeconds: number, info: RendererInfoSnapshot): void {
    this.frames += 1;
    this.windowFrames += 1;
    this.lastDeltaMs = Math.max(0, deltaSeconds * 1000);
    this.lastInfo = info;

    const current = now();
    const elapsed = current - this.windowStart;
    if (elapsed >= 500) {
      this.fps = (this.windowFrames * 1000) / elapsed;
      this.frameTimeMs = elapsed / this.windowFrames;
      this.windowFrames = 0;
      this.windowStart = current;
    } else if (this.frameTimeMs === 0) {
      this.frameTimeMs = this.lastDeltaMs;
    }
  }

  snapshot(): NexusStats {
    return {
      backend: this.backend,
      running: this.running,
      frames: this.frames,
      fps: Math.round(this.fps * 10) / 10,
      frameTimeMs: Math.round(this.frameTimeMs * 100) / 100,
      drawCalls: this.lastInfo.drawCalls,
      triangles: this.lastInfo.triangles,
      width: this.width,
      height: this.height,
      pixelRatio: this.pixelRatio,
      memory: {
        geometries: this.lastInfo.geometries,
        textures: this.lastInfo.textures,
        programs: this.lastInfo.programs,
        renderTargets: this.lastInfo.renderTargets,
        totalBytes: this.lastInfo.totalBytes,
      },
    };
  }
}
