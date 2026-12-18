import type { NexusCamera } from '../../src/index.js';
import type { CameraPreset, OrbitLimits } from './types.js';
import { clamp } from './common.js';

/** Camera position expressed as an orbit around a fixed target. */
export interface OrbitView {
  /** Target point the camera looks at. */
  target: [number, number, number];
  /** Distance from the target. */
  radius: number;
  /** Horizontal angle in radians, 0 looks down -Z from +Z. */
  azimuth: number;
  /** Vertical angle in radians above the target plane. */
  elevation: number;
  /** Vertical field of view in degrees. */
  fov: number;
}

/** Converts a fixed camera preset into orbit parameters. */
export function orbitFromPreset(preset: CameraPreset): OrbitView {
  const dx = preset.position[0] - preset.lookAt[0];
  const dy = preset.position[1] - preset.lookAt[1];
  const dz = preset.position[2] - preset.lookAt[2];
  const radius = Math.max(0.001, Math.hypot(dx, dy, dz));
  return {
    target: [preset.lookAt[0], preset.lookAt[1], preset.lookAt[2]],
    radius,
    azimuth: Math.atan2(dx, dz),
    elevation: Math.asin(clamp(dy / radius, -1, 1)),
    fov: preset.fov,
  };
}

/** Copies orbit parameters. */
export function cloneOrbit(view: OrbitView): OrbitView {
  return {
    target: [view.target[0], view.target[1], view.target[2]],
    radius: view.radius,
    azimuth: view.azimuth,
    elevation: view.elevation,
    fov: view.fov,
  };
}

/** Applies orbit parameters to a Nexus camera. */
export function applyOrbit(camera: NexusCamera, view: OrbitView): void {
  const cosElevation = Math.cos(view.elevation);
  camera.setPosition(
    view.target[0] + Math.sin(view.azimuth) * cosElevation * view.radius,
    view.target[1] + Math.sin(view.elevation) * view.radius,
    view.target[2] + Math.cos(view.azimuth) * cosElevation * view.radius,
  );
  camera.lookAt(view.target[0], view.target[1], view.target[2]);
  camera.setFov(view.fov);
}

/** Rotates an orbit view by pointer movement in CSS pixels. */
export function orbitBy(view: OrbitView, deltaX: number, deltaY: number, limits: OrbitLimits): void {
  view.azimuth -= deltaX * 0.0052;
  view.elevation = clamp(view.elevation - deltaY * 0.004, limits.minElevation, limits.maxElevation);
}

/** Zooms an orbit view by a wheel delta. */
export function zoomBy(view: OrbitView, wheelDeltaY: number, limits: OrbitLimits): void {
  view.radius = clamp(
    view.radius * Math.exp(wheelDeltaY * 0.0012),
    limits.minRadius,
    limits.maxRadius,
  );
}

/** Returns the world-space camera position encoded by an orbit view. */
export function orbitPosition(view: OrbitView): [number, number, number] {
  const cosElevation = Math.cos(view.elevation);
  return [
    view.target[0] + Math.sin(view.azimuth) * cosElevation * view.radius,
    view.target[1] + Math.sin(view.elevation) * view.radius,
    view.target[2] + Math.cos(view.azimuth) * cosElevation * view.radius,
  ];
}
