import {
  assertRecord,
  invalid,
  readBoolean,
  readEnum,
  readNumber,
  readOptionalFunction,
  readOptionalString,
  readString,
  readVec3,
} from '../core/readers.js';
import type { Vec3 } from '../core/types.js';
import type { AssetDecoderPaths, AssetProgress } from './types.js';

export interface ResolvedAssetLoadOptions {
  cacheKey?: string;
  headers: Record<string, string>;
  onProgress?: (progress: AssetProgress) => void;
  signal?: AbortSignal;
}

export interface ResolvedAssetInstantiateOptions {
  scene: unknown;
  name?: string;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  castShadow: boolean;
  receiveShadow: boolean;
  visible: boolean;
  autoplay?: string | number | boolean;
}

export interface ResolvedAssetAnimationOptions {
  loop: 'repeat' | 'once' | 'pingpong';
  speed: number;
}

/** Validates and resolves a local decoder path option. */
export function validateDecoderPathOption(
  value: unknown,
  path = 'options.decoderPath',
): AssetDecoderPaths | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string') {
    const base = value.trim();
    if (base.length === 0) {
      throw invalid(path, `${path} must not be empty.`, 'Pass a decoder base directory or an object with draco and ktx2 paths.');
    }
    const normalized = base.replace(/\/+$/, '');
    return { draco: `${normalized}/draco/`, ktx2: `${normalized}/ktx2/` };
  }
  const record = assertRecord(value, path);
  const resolved: AssetDecoderPaths = {};
  if (record.draco !== undefined) {
    const draco = readString(record.draco, `${path}.draco`).trim();
    if (draco.length === 0) {
      throw invalid(`${path}.draco`, `${path}.draco must not be empty.`, 'Pass a decoder directory path.');
    }
    resolved.draco = draco.endsWith('/') ? draco : `${draco}/`;
  }
  if (record.ktx2 !== undefined) {
    const ktx2 = readString(record.ktx2, `${path}.ktx2`).trim();
    if (ktx2.length === 0) {
      throw invalid(`${path}.ktx2`, `${path}.ktx2 must not be empty.`, 'Pass a transcoder directory path.');
    }
    resolved.ktx2 = ktx2.endsWith('/') ? ktx2 : `${ktx2}/`;
  }
  return Object.keys(resolved).length > 0 ? resolved : undefined;
}

/** Validates the URL passed to `nx.assets.load()`. */
export function validateAssetUrl(value: unknown, path = 'asset.url'): string {
  const url = readString(value, path);
  if (url.trim().length === 0) {
    throw invalid(path, `${path} must not be empty.`, 'Pass a glTF or GLB URL.');
  }
  return url;
}

/** Resolves a relative asset URL and rejects unsupported URL schemes. */
export function resolveAssetUrl(url: string, path = 'asset.url'): string {
  const base =
    typeof document !== 'undefined' && typeof document.baseURI === 'string' && document.baseURI.length > 0
      ? document.baseURI
      : 'http://localhost/';
  let resolved: URL;
  try {
    resolved = new URL(url, base);
  } catch {
    throw invalid(path, `${path} is not a valid URL.`, 'Pass an absolute URL or a path relative to the page.');
  }
  if (!['http:', 'https:', 'data:', 'blob:'].includes(resolved.protocol)) {
    throw invalid(
      path,
      `${path} uses the unsupported protocol "${resolved.protocol}".`,
      'Use an http, https, data, or blob URL.',
    );
  }
  return resolved.href;
}

/** Returns the base path used to resolve external buffers and textures in a glTF. */
export function getAssetBasePath(resolvedUrl: string): string {
  if (!/^https?:/i.test(resolvedUrl)) return '';
  return new URL('.', resolvedUrl).href;
}

/** Validates and fills defaults for `nx.assets.load()` options. */
export function validateAssetLoadOptions(
  value: unknown,
  path = 'asset',
): ResolvedAssetLoadOptions {
  if (value === undefined) {
    return { headers: {} };
  }
  const record = assertRecord(value, path);
  const cacheKey = readOptionalString(record.cacheKey, `${path}.cacheKey`);
  if (cacheKey !== undefined && cacheKey.trim().length === 0) {
    throw invalid(`${path}.cacheKey`, `${path}.cacheKey must not be empty.`, 'Pass a stable non-empty cache key.');
  }

  const headers: Record<string, string> = {};
  if (record.headers !== undefined) {
    const headerRecord = assertRecord(record.headers, `${path}.headers`);
    for (const [key, entry] of Object.entries(headerRecord)) {
      if (key.trim().length === 0) {
        throw invalid(`${path}.headers`, `${path}.headers must not contain an empty header name.`, 'Use HTTP header names.');
      }
      if (typeof entry !== 'string') {
        throw invalid(`${path}.headers.${key}`, `${path}.headers.${key} must be a string.`, 'Pass a string header value.');
      }
      headers[key] = entry;
    }
  }

  let signal: AbortSignal | undefined;
  if (record.signal !== undefined) {
    const candidate = record.signal;
    if (
      candidate === null ||
      typeof candidate !== 'object' ||
      typeof (candidate as { aborted?: unknown }).aborted !== 'boolean' ||
      typeof (candidate as { addEventListener?: unknown }).addEventListener !== 'function' ||
      typeof (candidate as { removeEventListener?: unknown }).removeEventListener !== 'function'
    ) {
      throw invalid(`${path}.signal`, `${path}.signal must be an AbortSignal.`, 'Pass a signal from AbortController.');
    }
    signal = candidate as AbortSignal;
  }

  return {
    ...(cacheKey !== undefined ? { cacheKey } : {}),
    headers,
    onProgress: readOptionalFunction<(progress: AssetProgress) => void>(
      record.onProgress,
      `${path}.onProgress`,
    ),
    ...(signal !== undefined ? { signal } : {}),
  };
}

/** Validates and fills defaults for `asset.instantiate()` options. */
export function validateAssetInstantiateOptions(
  value: unknown,
  path = 'asset.instantiate',
): ResolvedAssetInstantiateOptions {
  const record = assertRecord(value, path);
  if (record.scene === undefined || record.scene === null || typeof record.scene !== 'object') {
    throw invalid(
      `${path}.scene`,
      `${path}.scene must be a scene from nexus.scenes.create().`,
      'Pass the scene that should own the instance.',
    );
  }
  const name = readOptionalString(record.name, `${path}.name`);

  let scale: Vec3;
  if (record.scale === undefined) {
    scale = [1, 1, 1];
  } else if (typeof record.scale === 'number') {
    const uniform = readNumber(record.scale, `${path}.scale`, { min: 0.0001 });
    scale = [uniform, uniform, uniform];
  } else {
    scale = readVec3(record.scale, `${path}.scale`, [1, 1, 1]);
    if (scale[0] <= 0 || scale[1] <= 0 || scale[2] <= 0) {
      throw invalid(`${path}.scale`, `${path}.scale must contain positive numbers.`, 'Use values greater than zero.');
    }
  }

  let autoplay: string | number | boolean | undefined;
  if (record.autoplay !== undefined) {
    const candidate = record.autoplay;
    if (typeof candidate === 'boolean') {
      autoplay = candidate;
    } else if (typeof candidate === 'string') {
      autoplay = readString(candidate, `${path}.autoplay`);
      if (autoplay.trim().length === 0) {
        throw invalid(`${path}.autoplay`, `${path}.autoplay must not be empty.`, 'Pass a clip name, index, or true.');
      }
    } else if (typeof candidate === 'number') {
      autoplay = readNumber(candidate, `${path}.autoplay`, { min: 0, integer: true });
    } else {
      throw invalid(`${path}.autoplay`, `${path}.autoplay must be a clip name, index, or boolean.`, 'Pass a clip name, index, true, or false.');
    }
  }

  return {
    scene: record.scene,
    ...(name !== undefined ? { name } : {}),
    position: readVec3(record.position, `${path}.position`, [0, 0, 0]),
    rotation: readVec3(record.rotation, `${path}.rotation`, [0, 0, 0]),
    scale,
    castShadow: readBoolean(record.castShadow, `${path}.castShadow`, true),
    receiveShadow: readBoolean(record.receiveShadow, `${path}.receiveShadow`, true),
    visible: readBoolean(record.visible, `${path}.visible`, true),
    ...(autoplay !== undefined ? { autoplay } : {}),
  };
}

/** Validates options for `instance.playAnimation()`. */
export function validateAssetAnimationOptions(
  value: unknown,
  path = 'asset.animation',
): ResolvedAssetAnimationOptions {
  if (value === undefined) {
    return { loop: 'repeat', speed: 1 };
  }
  const record = assertRecord(value, path);
  return {
    loop: readEnum(record.loop, `${path}.loop`, ['repeat', 'once', 'pingpong'] as const, 'repeat'),
    speed: readNumber(record.speed, `${path}.speed`, { fallback: 1, min: 0, max: 100 }),
  };
}

/** Validates an animation clip selector. */
export function validateAnimationClipSelector(
  value: unknown,
  path = 'asset.animation.clip',
): string | number | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string') {
    const name = readString(value, path);
    if (name.trim().length === 0) {
      throw invalid(path, `${path} must not be empty.`, 'Pass an animation clip name or index.');
    }
    return name;
  }
  if (typeof value === 'number') {
    return readNumber(value, path, { min: 0, integer: true });
  }
  throw invalid(path, `${path} must be a clip name or index.`, 'Pass an animation clip name or a zero-based index.');
}

/** Validates an animation update time step. */
export function validateAnimationDelta(value: unknown, path = 'asset.animation.delta'): number {
  return readNumber(value, path, { min: 0 });
}
