import { NexusError } from './errors.js';

/** Finds and validates the canvas used by the renderer. */
export function resolveCanvas(canvas: HTMLCanvasElement | string): HTMLCanvasElement {
  if (typeof document === 'undefined') {
    throw new NexusError('INVALID_CANVAS', 'A browser document is required to create Nexus3D.', {
      hint: 'Call createNexus in a browser environment.',
    });
  }

  if (typeof canvas === 'string') {
    let element: Element | null;
    try {
      element = document.querySelector(canvas);
    } catch (cause) {
      throw new NexusError('INVALID_OPTION', `options.canvas selector "${canvas}" is not valid.`, {
        path: 'options.canvas',
        hint: 'Pass a canvas element or a valid CSS selector.',
        cause,
      });
    }
    if (element === null) {
      throw new NexusError('CANVAS_NOT_FOUND', `No element matches the selector "${canvas}".`, {
        path: 'options.canvas',
        hint: 'Pass a canvas element or a valid CSS selector.',
      });
    }
    if (!(element instanceof HTMLCanvasElement)) {
      throw new NexusError('INVALID_CANVAS', `The element "${canvas}" is not a canvas.`, {
        path: 'options.canvas',
        hint: 'Use a <canvas> element.',
      });
    }
    return element;
  }

  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new NexusError('INVALID_CANVAS', 'The canvas option is not an HTMLCanvasElement.', {
      path: 'options.canvas',
      hint: 'Pass a canvas element or a CSS selector.',
    });
  }

  return canvas;
}

/** Returns the visible canvas size in CSS pixels. */
export function getCanvasSize(canvas: HTMLCanvasElement): { width: number; height: number } {
  const width = canvas.clientWidth || canvas.width;
  const height = canvas.clientHeight || canvas.height;

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new NexusError('INVALID_CANVAS', 'The canvas has no visible size.', {
      path: 'options.canvas',
      hint: 'Give the canvas a CSS width and height, or set its width and height attributes.',
    });
  }

  return { width: Math.floor(width), height: Math.floor(height) };
}
