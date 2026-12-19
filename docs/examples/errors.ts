import { isNexusError, NexusError } from 'nexus3d';
import type { NexusErrorCode, NexusErrorOptions } from 'nexus3d';

const catalog: Record<NexusErrorCode, { cause: string; fix: string }> = {
  INVALID_OPTION: {
    cause: 'An option or argument has the wrong type, range, or value.',
    fix: 'Read error.path and error.hint, then pass a value of the documented type and range.',
  },
  CANVAS_NOT_FOUND: {
    cause: 'The canvas selector matches no element in the document.',
    fix: 'Add the canvas element or pass a selector that matches an existing canvas.',
  },
  INVALID_CANVAS: {
    cause: 'The canvas value is not a canvas element, the page is not in a browser, or the canvas has no size.',
    fix: 'Run in a browser, pass an HTMLCanvasElement, and give it a visible CSS size.',
  },
  INIT_FAILED: {
    cause: 'The graphics renderer or the physics engine could not start.',
    fix: 'Check the canvas, browser graphics and WebAssembly support, and the original error cause.',
  },
  RENDER_FAILED: {
    cause: 'A runtime error occurred inside the engine animation loop.',
    fix: 'Inspect the error cause, fix the scene or renderer state, then restart the loop.',
  },
  DISPOSED: {
    cause: 'Code used the engine, a handle, a world, or a player after disposal.',
    fix: 'Create a new handle, or stop using it after its owner is disposed.',
  },
  SCENE_DISPOSED: {
    cause: 'Code used a scene, or a system attached to a scene, after the scene was disposed.',
    fix: 'Create a new scene and attach cameras, lights, objects, and worlds to it.',
  },
  UNKNOWN_SCENE: {
    cause: 'The scene belongs to a different Nexus3D engine.',
    fix: 'Pass a scene returned by nx.scenes.create() on the same engine.',
  },
  UNKNOWN_CAMERA: {
    cause: 'The camera belongs to a different scene.',
    fix: 'Pass a camera returned by that scene.cameras.add().',
  },
  NO_ACTIVE_CAMERA: {
    cause: 'A render or cost measurement ran without an active scene camera.',
    fix: 'Add a camera with scene.cameras.add() or select one with scene.cameras.setActive().',
  },
  RESOURCE_DISPOSE_FAILED: {
    cause: 'A resource dispose method threw during cleanup.',
    fix: 'Inspect error.cause and fix the resource dispose method; check the error event for details.',
  },
  TEXTURE_LOAD_FAILED: {
    cause: 'Texture image download or decoding failed.',
    fix: 'Check texture.url, network access, CORS headers, and the image format.',
  },
  UNKNOWN_TEXTURE: {
    cause: 'The texture handle belongs to a different engine.',
    fix: 'Create or load the texture with the same nx.textures that owns the material or scene.',
  },
  UNKNOWN_MATERIAL: {
    cause: 'The material handle belongs to a different engine.',
    fix: 'Create or register the material with the same nx.materials that owns the object.',
  },
  MATERIAL_COMPILE_FAILED: {
    cause: 'renderer.compileAsync() threw while compiling a material.',
    fix: 'Inspect error.cause, check the material class and backend limits, then retry.',
  },
  ASSET_LOAD_FAILED: {
    cause: 'An asset download, external resource, or size check failed.',
    fix: 'Check asset.url, network access, CORS headers, and external buffer or image paths.',
  },
  ASSET_INVALID_FORMAT: {
    cause: 'The glTF or GLB data is malformed or has invalid references.',
    fix: 'Validate the file as glTF 2.0 and fix JSON indices, buffers, images, or the GLB chunks.',
  },
  ASSET_UNSUPPORTED: {
    cause: 'The asset uses an unsupported glTF version, required extension, or feature.',
    fix: 'Export a glTF 2.0 file with supported extensions, or convert the unsupported feature.',
  },
  ASSET_ABORTED: {
    cause: 'The load AbortSignal was aborted. Engine disposal during a load rejects with DISPOSED instead.',
    fix: 'Do not abort a load you need; retry with a new AbortController if cancellation was intended.',
  },
};

export function explainNexusError(error: unknown): string {
  if (isNexusError(error)) {
    const entry = catalog[error.code];
    return `${error.code}: ${error.message}\nPath: ${error.path ?? 'none'}\nHint: ${error.hint ?? entry.fix}\nCause: ${entry.cause}`;
  }
  return error instanceof Error ? error.message : String(error);
}

export function createExampleError(): NexusError {
  const options: NexusErrorOptions = {
    path: 'options.pixelRatio',
    hint: 'Use a value from 0.25 to 4.',
    cause: new RangeError('Pixel ratio must be positive.'),
  };
  return new NexusError('INVALID_OPTION', 'options.pixelRatio must be at least 0.25.', options);
}

export function serializeError(error: NexusError): string {
  return JSON.stringify(error.toJSON());
}

export function readCatalogEntry(code: NexusErrorCode): { cause: string; fix: string } {
  return catalog[code];
}
