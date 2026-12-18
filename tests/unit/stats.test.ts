import { describe, expect, it } from 'vitest';
import { Stats } from '../../src/core/stats.js';

describe('Stats', () => {
  it('starts empty', () => {
    const stats = new Stats('webgpu');
    const snapshot = stats.snapshot();

    expect(snapshot.backend).toBe('webgpu');
    expect(snapshot.running).toBe(false);
    expect(snapshot.frames).toBe(0);
    expect(snapshot.fps).toBe(0);
    expect(snapshot.frameTimeMs).toBe(0);
    expect(snapshot.drawCalls).toBe(0);
    expect(snapshot.triangles).toBe(0);
    expect(snapshot.width).toBe(0);
    expect(snapshot.height).toBe(0);
    expect(snapshot.pixelRatio).toBe(1);
    expect(snapshot.memory).toEqual({
      geometries: 0,
      textures: 0,
      programs: 0,
      renderTargets: 0,
      totalBytes: 0,
    });
  });

  it('records a frame and viewport', () => {
    const stats = new Stats('webgl2');
    stats.setViewport(800, 600, 2);
    stats.setRunning(true);
    stats.recordFrame(0.016, {
      drawCalls: 3,
      triangles: 100,
      geometries: 2,
      textures: 1,
      programs: 1,
      renderTargets: 0,
      totalBytes: 1024,
    });

    const snapshot = stats.snapshot();
    expect(snapshot.backend).toBe('webgl2');
    expect(snapshot.running).toBe(true);
    expect(snapshot.frames).toBe(1);
    expect(snapshot.frameTimeMs).toBe(16);
    expect(snapshot.drawCalls).toBe(3);
    expect(snapshot.triangles).toBe(100);
    expect(snapshot.width).toBe(800);
    expect(snapshot.height).toBe(600);
    expect(snapshot.pixelRatio).toBe(2);
    expect(snapshot.memory).toEqual({
      geometries: 2,
      textures: 1,
      programs: 1,
      renderTargets: 0,
      totalBytes: 1024,
    });
  });

  it('replaces the last frame info and stops running', () => {
    const stats = new Stats('webgpu');
    stats.setRunning(true);
    stats.recordFrame(0.01, {
      drawCalls: 1,
      triangles: 10,
      geometries: 1,
      textures: 0,
      programs: 1,
      renderTargets: 0,
      totalBytes: 0,
    });
    stats.recordFrame(0.02, {
      drawCalls: 4,
      triangles: 200,
      geometries: 3,
      textures: 2,
      programs: 2,
      renderTargets: 1,
      totalBytes: 2048,
    });
    stats.setRunning(false);

    const snapshot = stats.snapshot();
    expect(snapshot.frames).toBe(2);
    expect(snapshot.running).toBe(false);
    expect(snapshot.drawCalls).toBe(4);
    expect(snapshot.triangles).toBe(200);
    expect(snapshot.memory.totalBytes).toBe(2048);
  });
});
