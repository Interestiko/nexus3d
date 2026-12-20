import { Group } from 'three';
import type { Texture } from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { WebGPURenderer } from 'three/webgpu';
import { NexusError, toNexusError } from '../core/errors.js';
import type { NexusErrorCode } from '../core/errors.js';
import type { MaterialLibrary } from '../materials/MaterialLibrary.js';
import { AssetHandle } from './AssetHandle.js';
import { AssetInstance } from './AssetInstance.js';
import { AssetTemplate, collectGltfResources, disposeGltfResources } from './AssetTemplate.js';
import type { AssetTemplateContext, AssetTemplateInfo } from './AssetTemplate.js';
import { inspectAssetTemplate, optimizeAssetTemplate, validateAssetTemplate } from './AssetTools.js';
import { invalid } from '../core/readers.js';
import { SUPPORTED_GLTF_EXTENSIONS, inspectGltfBytes, toAssetDownloadError, toAssetParseError } from './gltfInspect.js';
import type { InspectedAsset } from './gltfInspect.js';
import type {
  AssetDecoderPaths,
  AssetImportWarning,
  AssetInspection,
  AssetLoadOptions,
  AssetManagerApi,
  AssetManagerSnapshot,
  AssetOptimizationReport,
  AssetOptimizeOptions,
  AssetProgress,
  AssetValidationOptions,
  AssetValidationReport,
  NexusAsset,
  NexusAssetInstance,
} from './types.js';
import {
  getAssetBasePath,
  resolveAssetUrl,
  validateAssetLoadOptions,
  validateAssetUrl,
} from './validation.js';
import type { ResolvedAssetLoadOptions } from './validation.js';
import type { RegistryFailedLoad, RegistryPendingLoad } from '../registry/loadInfo.js';

interface DownloadedSource {
  readonly bytes: Uint8Array;
}

interface CachedExternalResource {
  readonly bytes: Uint8Array;
  readonly mimeType: string;
}

function isDataUri(uri: string): boolean {
  return /^data:/i.test(uri);
}

function hasExternalUris(json: Record<string, unknown>): boolean {
  for (const key of ['buffers', 'images'] as const) {
    const list = json[key];
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (entry === null || typeof entry !== 'object') continue;
      const uri = (entry as { uri?: unknown }).uri;
      if (typeof uri === 'string' && !isDataUri(uri)) return true;
    }
  }
  return false;
}

function extractGlbBin(bytes: Uint8Array): Uint8Array | null {
  if (bytes.byteLength < 20) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLength = view.getUint32(12, true);
  const binHeader = 20 + jsonLength;
  if (binHeader + 8 > bytes.byteLength) return null;
  if (view.getUint32(binHeader + 4, true) !== 0x004e4942) return null;
  const binLength = view.getUint32(binHeader, true);
  const start = binHeader + 8;
  if (start + binLength > bytes.byteLength) return null;
  return bytes.slice(start, start + binLength);
}

function createObjectUrl(bytes: Uint8Array, mimeType: string, blobUrls: string[]): string {
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const url = URL.createObjectURL(new Blob([copy], { type: mimeType.length > 0 ? mimeType : 'application/octet-stream' }));
  blobUrls.push(url);
  return url;
}

function imageMimeType(uri: string, responseType: string): string {
  const normalized = (responseType.split(';')[0] ?? '').trim().toLowerCase();
  if (normalized.startsWith('image/')) return normalized;
  const pathname = (uri.split(/[?#]/)[0] ?? '').toLowerCase();
  if (pathname.endsWith('.png')) return 'image/png';
  if (pathname.endsWith('.jpg') || pathname.endsWith('.jpeg')) return 'image/jpeg';
  if (pathname.endsWith('.webp')) return 'image/webp';
  if (pathname.endsWith('.avif')) return 'image/avif';
  if (pathname.endsWith('.ktx2')) return 'image/ktx2';
  return normalized.length > 0 ? normalized : 'application/octet-stream';
}

interface DownloadWaiter {
  readonly onProgress?: (progress: AssetProgress) => void;
  resolve(source: DownloadedSource): void;
  reject(error: NexusError): void;
  detachAbort(): void;
}

interface PendingDownload {
  readonly key: string;
  readonly url: string;
  readonly controller: AbortController;
  readonly waiters: Set<DownloadWaiter>;
  loaded: number;
  total: number;
  state: 'pending' | 'done' | 'failed' | 'aborted';
}

interface ParseWaiter {
  resolve(template: AssetTemplate): void;
  reject(error: NexusError): void;
  detachAbort(): void;
}

interface PendingParse {
  readonly key: string;
  readonly url: string;
  readonly source: DownloadedSource;
  readonly headers: Record<string, string>;
  readonly waiters: Set<ParseWaiter>;
}

export interface AssetManagerOptions {
  readonly renderer: WebGPURenderer;
  readonly materialLibrary: MaterialLibrary;
  readonly decoderPath?: AssetDecoderPaths;
  readonly isEngineDisposed: () => boolean;
}

function ratioFor(loaded: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, loaded / total));
}

function emitProgress(
  callback: ((progress: AssetProgress) => void) | undefined,
  progress: AssetProgress,
): void {
  if (callback === undefined) return;
  try {
    callback(progress);
  } catch {
    // A progress listener must not break loading.
  }
}

function concatChunks(chunks: readonly Uint8Array[], length: number): Uint8Array {
  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function isAbortError(error: unknown): boolean {
  if (error === null || typeof error !== 'object') return false;
  return (error as { name?: unknown }).name === 'AbortError';
}

function getUrlExtension(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.pathname;
  } catch {
    return url.split(/[?#]/)[0] ?? url;
  }
}

function assetNameFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const segment = parsed.pathname.split('/').filter((part) => part.length > 0).pop() ?? '';
    const decoded = decodeURIComponent(segment);
    const withoutExtension = decoded.replace(/\.(gltf|glb)$/i, '');
    if (withoutExtension.length > 0) return withoutExtension;
  } catch {
    // Fall through to a stable name for data and blob URLs.
  }
  return 'asset';
}

interface CollectedImportWarnings {
  readonly extensionsUsed: readonly string[];
  readonly extensionsRequired: readonly string[];
  readonly warnings: readonly AssetImportWarning[];
}

/** Collects non-fatal import warnings for glTF extensions the loader cannot fully preserve. */
function collectImportWarnings(json: Record<string, unknown>): CollectedImportWarnings {
  const stringList = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
  const extensionsUsed = stringList(json.extensionsUsed);
  const extensionsRequired = stringList(json.extensionsRequired);
  const warnings: AssetImportWarning[] = [];
  for (const extension of extensionsUsed) {
    if (SUPPORTED_GLTF_EXTENSIONS.includes(extension)) continue;
    warnings.push({
      code: 'unsupported-extension',
      extension,
      message: `The asset uses glTF extension "${extension}", which this loader does not implement. Data that belongs only to this extension is ignored.`,
      suggestion: 'Remove the extension or convert the asset to supported glTF features before export.',
    });
  }
  const rawMaterials = Array.isArray(json.materials) ? json.materials : [];
  rawMaterials.forEach((entry, index) => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return;
    const material = entry as Record<string, unknown>;
    const extensions = material.extensions;
    if (extensions === null || typeof extensions !== 'object' || Array.isArray(extensions)) return;
    const materialName = typeof material.name === 'string' && material.name.length > 0 ? material.name : `materials[${index}]`;
    for (const extension of Object.keys(extensions as Record<string, unknown>)) {
      if (SUPPORTED_GLTF_EXTENSIONS.includes(extension)) continue;
      if (!extension.startsWith('KHR_materials_') && !extension.startsWith('EXT_materials_')) continue;
      warnings.push({
        code: 'unsupported-material-extension',
        extension,
        message: `Material "${materialName}" uses unsupported material extension "${extension}". Those material properties are not preserved.`,
        suggestion: 'Bake the material properties into core glTF PBR channels or a supported material extension.',
      });
    }
  });
  return { extensionsUsed, extensionsRequired, warnings };
}

function makeAssetError(
  code: NexusErrorCode,
  message: string,
  _url: string,
  hint: string,
  cause?: unknown,
): NexusError {
  return new NexusError(code, message, { path: 'asset.url', hint, cause });
}

/** Owns glTF/GLB loading, local decoders, download caching, and live asset templates. */
export class AssetManager implements AssetManagerApi {
  private readonly renderer: WebGPURenderer;
  private readonly materialLibrary: MaterialLibrary;
  private readonly decoderPath: AssetDecoderPaths | undefined;
  private readonly isEngineDisposed: () => boolean;

  private readonly sourceCache = new Map<string, DownloadedSource>();
  private readonly externalCache = new Map<string, CachedExternalResource>();
  private readonly pendingDownloads = new Map<string, PendingDownload>();
  private readonly activeTemplates = new Map<string, AssetTemplate>();
  private readonly pendingParses = new Map<string, PendingParse>();
  private readonly assets = new Set<AssetHandle>();
  private readonly instances = new Set<AssetInstance>();
  private readonly failedLoads = new Map<
    string,
    { readonly cacheKey: string; readonly url: string; readonly code: string; readonly message: string }
  >();

  private dracoLoader: DRACOLoader | null = null;
  private ktx2Loader: KTX2Loader | null = null;
  private disposedFlag = false;

  private downloads = 0;
  private cacheHits = 0;
  private parses = 0;
  private cancelled = 0;
  private failed = 0;
  private pendingLoads = 0;

  constructor(options: AssetManagerOptions) {
    this.renderer = options.renderer;
    this.materialLibrary = options.materialLibrary;
    this.decoderPath = options.decoderPath;
    this.isEngineDisposed = options.isEngineDisposed;
  }

  async load(url: string, options?: AssetLoadOptions): Promise<NexusAsset> {
    this.assertAlive();
    const rawUrl = validateAssetUrl(url, 'asset.url');
    const resolvedOptions = validateAssetLoadOptions(options, 'asset');
    const resolvedUrl = resolveAssetUrl(rawUrl, 'asset.url');
    const cacheKey = resolvedOptions.cacheKey ?? resolvedUrl;
    this.clearFailedLoad(cacheKey, resolvedUrl);

    this.pendingLoads += 1;
    let acquiredTemplate: AssetTemplate | null = null;
    try {
      if (this.disposedFlag || this.isEngineDisposed()) throw this.disposedError();
      if (resolvedOptions.signal?.aborted) throw this.abortError(rawUrl);

      const source = await this.acquireSource(cacheKey, resolvedUrl, resolvedOptions);
      if (this.disposedFlag || this.isEngineDisposed()) throw this.disposedError();
      if (resolvedOptions.signal?.aborted) throw this.abortError(rawUrl);

      emitProgress(resolvedOptions.onProgress, {
        phase: 'parse',
        loaded: source.bytes.byteLength,
        total: source.bytes.byteLength,
        ratio: 1,
      });

      acquiredTemplate = await this.acquireTemplate(
        cacheKey,
        source,
        resolvedUrl,
        resolvedOptions.headers,
        resolvedOptions.signal,
      );
      if (this.disposedFlag || this.isEngineDisposed()) throw this.disposedError();
      if (resolvedOptions.signal?.aborted) throw this.abortError(rawUrl);

      const handle = new AssetHandle(acquiredTemplate, this);
      acquiredTemplate = null;
      this.assets.add(handle);
      this.clearFailedLoad(cacheKey, resolvedUrl);
      emitProgress(resolvedOptions.onProgress, {
        phase: 'done',
        loaded: source.bytes.byteLength,
        total: source.bytes.byteLength,
        ratio: 1,
      });
      return handle;
    } catch (error) {
      if (acquiredTemplate !== null) {
        try {
          const errors = acquiredTemplate.releaseLease();
          if (errors.length > 0) {
            // Disposal errors must not replace the load error.
          }
        } catch {
          // Best effort cleanup after a failed load.
        }
      }
      const nexusError =
        error instanceof NexusError ? error : toAssetDownloadError(error, resolvedUrl);
      if (nexusError.code === 'ASSET_ABORTED') {
        this.cancelled += 1;
      } else if (nexusError.code !== 'DISPOSED') {
        this.failed += 1;
        this.failedLoads.set(cacheKey, {
          cacheKey,
          url: resolvedUrl,
          code: nexusError.code,
          message: nexusError.message,
        });
      }
      throw nexusError;
    } finally {
      this.pendingLoads = Math.max(0, this.pendingLoads - 1);
    }
  }

  inspect(asset: NexusAsset): AssetInspection {
    return inspectAssetTemplate(this.requireAssetHandle(asset, 'asset.inspect').getTemplate());
  }

  validate(asset: NexusAsset, options?: AssetValidationOptions): AssetValidationReport {
    return validateAssetTemplate(this.requireAssetHandle(asset, 'asset.validate').getTemplate(), options);
  }

  async optimize(asset: NexusAsset, options?: AssetOptimizeOptions): Promise<AssetOptimizationReport> {
    return optimizeAssetTemplate(this.requireAssetHandle(asset, 'asset.optimize').getTemplate(), options);
  }

  private requireAssetHandle(asset: NexusAsset, path: string): AssetHandle {
    this.assertAlive();
    if (!(asset instanceof AssetHandle)) {
      throw invalid(path, `${path} must be an asset handle returned by nx.assets.load().`, 'Pass the handle returned by nx.assets.load().');
    }
    if (!asset.isUsable()) {
      throw new NexusError('DISPOSED', 'This asset is disposed.', {
        hint: 'Load the asset again with nx.assets.load().',
      });
    }
    if (!this.assets.has(asset)) {
      throw invalid(path, `${path} must be an asset handle from this engine.`, 'Use an asset returned by nx.assets.load() from the same engine.');
    }
    return asset;
  }

  list(): readonly NexusAsset[] {
    return [...this.assets];
  }

  listInstances(): readonly NexusAssetInstance[] {
    return [...this.instances];
  }

  snapshot(): AssetManagerSnapshot {
    let geometries = 0;
    let materials = 0;
    let textures = 0;
    let animations = 0;
    for (const template of this.activeTemplates.values()) {
      if (template.disposed) continue;
      geometries += template.stats.geometries;
      materials += template.stats.materials;
      textures += template.stats.textures;
      animations += template.stats.animations;
    }
    return {
      assets: this.assets.size,
      templates: this.activeTemplates.size,
      instances: this.instances.size,
      downloads: this.downloads,
      cacheHits: this.cacheHits,
      parses: this.parses,
      cancelled: this.cancelled,
      failed: this.failed,
      pending: this.pendingLoads,
      cacheEntries: this.sourceCache.size + this.externalCache.size,
      geometries,
      materials,
      textures,
      animations,
    };
  }

  clearCache(): void {
    this.assertAlive();
    this.trimCache();
  }

  private clearFailedLoad(cacheKey: string, url: string): void {
    this.failedLoads.delete(cacheKey);
    for (const [key, entry] of this.failedLoads) {
      if (entry.url === url) this.failedLoads.delete(key);
    }
  }

  /** @internal Returns pending asset loads for registry snapshots. */
  pendingRegistryLoads(): readonly RegistryPendingLoad[] {
    const result: RegistryPendingLoad[] = [];
    const seen = new Set<string>();
    for (const [cacheKey, entry] of this.pendingDownloads) {
      if (seen.has(cacheKey)) continue;
      seen.add(cacheKey);
      result.push({ cacheKey, url: entry.url, phase: 'download' });
    }
    for (const [cacheKey, entry] of this.pendingParses) {
      if (seen.has(cacheKey)) continue;
      seen.add(cacheKey);
      result.push({ cacheKey, url: entry.url, phase: 'parse' });
    }
    return result;
  }

  /** @internal Returns failed asset loads kept for missing asset detection. */
  failedRegistryLoads(): readonly RegistryFailedLoad[] {
    return [...this.failedLoads.values()];
  }

  /** @internal Returns the total bytes held in download caches. */
  cacheBytes(): number {
    let total = 0;
    for (const entry of this.sourceCache.values()) total += entry.bytes.byteLength;
    for (const entry of this.externalCache.values()) total += entry.bytes.byteLength;
    return total;
  }

  /** @internal Clears download caches and returns the bytes freed. */
  trimCache(): number {
    const freed = this.cacheBytes();
    this.sourceCache.clear();
    this.externalCache.clear();
    return freed;
  }

  /** @internal Advances every playing instance animation. */
  update(deltaSeconds: number): void {
    if (this.disposedFlag) return;
    for (const instance of [...this.instances]) {
      if (!instance.disposed) {
        instance.advanceAnimation(deltaSeconds);
      }
    }
  }

  /** @internal Used by asset handles to release a load lease. */
  removeAsset(handle: AssetHandle): void {
    this.assets.delete(handle);
  }

  /** @internal Reports whether the manager or engine cannot accept work. */
  isDisposed(): boolean {
    return this.disposedFlag || this.isEngineDisposed();
  }

  /** @internal Aborts pending loads and disposes every asset resource. */
  disposeAll(): NexusError[] {
    if (this.disposedFlag) return [];
    this.disposedFlag = true;
    const errors: NexusError[] = [];
    const disposedError = this.disposedError();

    for (const entry of [...this.pendingDownloads.values()]) {
      entry.state = 'aborted';
      try {
        entry.controller.abort();
      } catch {
        // The request may already have finished.
      }
      const waiters = [...entry.waiters];
      entry.waiters.clear();
      for (const waiter of waiters) {
        waiter.reject(disposedError);
      }
    }
    this.pendingDownloads.clear();

    for (const entry of [...this.pendingParses.values()]) {
      const waiters = [...entry.waiters];
      entry.waiters.clear();
      for (const waiter of waiters) {
        waiter.reject(disposedError);
      }
    }
    this.pendingParses.clear();

    for (const instance of [...this.instances]) {
      try {
        instance.dispose();
      } catch (error) {
        errors.push(
          toNexusError(error, 'RESOURCE_DISPOSE_FAILED', 'An asset instance could not be disposed.', {
            hint: 'Check the asset instance state for errors.',
          }),
        );
      }
    }
    this.instances.clear();

    for (const handle of [...this.assets]) {
      try {
        handle.disposeInternal();
      } catch (error) {
        errors.push(
          toNexusError(error, 'RESOURCE_DISPOSE_FAILED', 'An asset handle could not be disposed.', {
            hint: 'Check the asset state for errors.',
          }),
        );
      }
    }
    this.assets.clear();

    for (const template of [...this.activeTemplates.values()]) {
      try {
        errors.push(...template.forceDispose());
      } catch (error) {
        errors.push(
          toNexusError(error, 'RESOURCE_DISPOSE_FAILED', 'An asset template could not be disposed.', {
            hint: 'Check the asset resources for errors.',
          }),
        );
      }
    }
    this.activeTemplates.clear();
    this.sourceCache.clear();
    this.externalCache.clear();
    this.failedLoads.clear();

    if (this.dracoLoader !== null) {
      try {
        this.dracoLoader.dispose();
      } catch (error) {
        errors.push(
          toNexusError(error, 'RESOURCE_DISPOSE_FAILED', 'The Draco decoder could not be disposed.', {
            hint: 'Check the decoder state for errors.',
          }),
        );
      }
      this.dracoLoader = null;
    }
    if (this.ktx2Loader !== null) {
      try {
        this.ktx2Loader.dispose();
      } catch (error) {
        errors.push(
          toNexusError(error, 'RESOURCE_DISPOSE_FAILED', 'The KTX2 transcoder could not be disposed.', {
            hint: 'Check the transcoder state for errors.',
          }),
        );
      }
      this.ktx2Loader = null;
    }
    return errors;
  }

  private acquireSource(
    cacheKey: string,
    resolvedUrl: string,
    options: ResolvedAssetLoadOptions,
  ): Promise<DownloadedSource> {
    const cached = this.sourceCache.get(cacheKey);
    if (cached !== undefined) {
      this.cacheHits += 1;
      emitProgress(options.onProgress, {
        phase: 'download',
        loaded: cached.bytes.byteLength,
        total: cached.bytes.byteLength,
        ratio: 1,
      });
      return Promise.resolve(cached);
    }

    let entry = this.pendingDownloads.get(cacheKey);
    if (entry !== undefined) {
      this.cacheHits += 1;
    } else {
      entry = {
        key: cacheKey,
        url: resolvedUrl,
        controller: new AbortController(),
        waiters: new Set(),
        loaded: 0,
        total: 0,
        state: 'pending',
      };
      this.pendingDownloads.set(cacheKey, entry);
      this.downloads += 1;
      void this.runDownload(entry, options.headers);
    }
    const pending = entry;

    return new Promise<DownloadedSource>((resolve, reject) => {
      let settled = false;
      const signal = options.signal;

      const waiter: DownloadWaiter = {
        onProgress: options.onProgress,
        resolve: (source) => {
          if (settled) return;
          settled = true;
          detachAbort();
          resolve(source);
        },
        reject: (error) => {
          if (settled) return;
          settled = true;
          detachAbort();
          reject(error);
        },
        detachAbort,
      };

      const onAbort = (): void => {
        if (settled) return;
        settled = true;
        detachAbort();
        pending.waiters.delete(waiter);
        if (pending.state === 'pending' && pending.waiters.size === 0) {
          pending.state = 'aborted';
          try {
            pending.controller.abort();
          } catch {
            // The fetch may already be settled.
          }
          if (this.pendingDownloads.get(pending.key) === pending) {
            this.pendingDownloads.delete(pending.key);
          }
        }
        reject(this.abortError(pending.url));
      };

      function detachAbort(): void {
        if (signal !== undefined) {
          signal.removeEventListener('abort', onAbort);
        }
      }

      if (signal !== undefined) {
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }

      pending.waiters.add(waiter);
      emitProgress(options.onProgress, {
        phase: 'download',
        loaded: pending.loaded,
        total: pending.total,
        ratio: ratioFor(pending.loaded, pending.total),
      });
    });
  }

  private async runDownload(entry: PendingDownload, headers: Record<string, string>): Promise<void> {
    try {
      const response = await fetch(entry.url, {
        headers,
        signal: entry.controller.signal,
      });
      if (!response.ok) {
        const status = `${response.status}${response.statusText ? ` ${response.statusText}` : ''}`;
        throw makeAssetError(
          'ASSET_LOAD_FAILED',
          `Asset "${entry.url}" returned HTTP ${status}.`,
          entry.url,
          'Check that the URL exists and is reachable.',
        );
      }
      if (entry.state !== 'pending') return;

      const totalHeader = response.headers.get('content-length');
      const parsedTotal = totalHeader === null ? 0 : Number(totalHeader);
      const total = Number.isFinite(parsedTotal) && parsedTotal > 0 ? parsedTotal : 0;
      if (total > 0) {
        entry.total = total;
        this.notifyDownloadProgress(entry);
      }

      let bytes: Uint8Array;
      const body = response.body;
      if (body !== null && typeof body.getReader === 'function') {
        const reader = body.getReader();
        const chunks: Uint8Array[] = [];
        let loaded = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (entry.state !== 'pending') {
            try {
              await reader.cancel();
            } catch {
              // The stream may already be closed.
            }
            return;
          }
          if (value !== undefined) {
            chunks.push(value);
            loaded += value.byteLength;
            entry.loaded = loaded;
            if (total === 0) entry.total = 0;
            this.notifyDownloadProgress(entry);
          }
        }
        bytes = concatChunks(chunks, loaded);
      } else {
        const buffer = await response.arrayBuffer();
        bytes = new Uint8Array(buffer);
      }

      if (entry.state !== 'pending') return;
      const finalLength = bytes.byteLength;
      entry.loaded = finalLength;
      entry.total = finalLength;
      const source: DownloadedSource = { bytes };
      this.sourceCache.set(entry.key, source);

      const waiters = [...entry.waiters];
      entry.waiters.clear();
      entry.state = 'done';
      if (this.pendingDownloads.get(entry.key) === entry) {
        this.pendingDownloads.delete(entry.key);
      }
      for (const waiter of waiters) {
        emitProgress(waiter.onProgress, {
          phase: 'download',
          loaded: finalLength,
          total: finalLength,
          ratio: 1,
        });
        waiter.resolve(source);
      }
    } catch (cause) {
      if (entry.state === 'aborted') {
        if (this.pendingDownloads.get(entry.key) === entry) {
          this.pendingDownloads.delete(entry.key);
        }
        return;
      }
      const error = isAbortError(cause)
        ? this.abortError(entry.url)
        : cause instanceof NexusError
          ? cause
          : toAssetDownloadError(cause, entry.url);
      entry.state = 'failed';
      if (this.pendingDownloads.get(entry.key) === entry) {
        this.pendingDownloads.delete(entry.key);
      }
      const waiters = [...entry.waiters];
      entry.waiters.clear();
      for (const waiter of waiters) {
        waiter.reject(error);
      }
    }
  }

  private notifyDownloadProgress(entry: PendingDownload): void {
    const progress: AssetProgress = {
      phase: 'download',
      loaded: entry.loaded,
      total: entry.total,
      ratio: ratioFor(entry.loaded, entry.total),
    };
    for (const waiter of entry.waiters) {
      emitProgress(waiter.onProgress, progress);
    }
  }

  private acquireTemplate(
    cacheKey: string,
    source: DownloadedSource,
    resolvedUrl: string,
    headers: Record<string, string>,
    signal: AbortSignal | undefined,
  ): Promise<AssetTemplate> {
    const active = this.activeTemplates.get(cacheKey);
    if (active !== undefined && !active.disposed) {
      active.lease();
      return Promise.resolve(active);
    }

    let pending = this.pendingParses.get(cacheKey);
    if (pending === undefined) {
      pending = { key: cacheKey, url: resolvedUrl, source, headers, waiters: new Set() };
      this.pendingParses.set(cacheKey, pending);
      this.parses += 1;
      void this.runParse(pending);
    }
    const parseEntry = pending;

    return new Promise<AssetTemplate>((resolve, reject) => {
      let settled = false;
      const onAbort = (): void => {
        if (settled) return;
        settled = true;
        detachAbort();
        parseEntry.waiters.delete(waiter);
        reject(this.abortError(parseEntry.url));
      };

      function detachAbort(): void {
        if (signal !== undefined) {
          signal.removeEventListener('abort', onAbort);
        }
      }

      const waiter: ParseWaiter = {
        resolve: (template) => {
          if (settled) {
            // This waiter was aborted or already settled; release its template lease.
            const errors = template.releaseLease();
            if (errors.length > 0) {
              // Cleanup errors are ignored after cancellation.
            }
            return;
          }
          settled = true;
          detachAbort();
          resolve(template);
        },
        reject: (error) => {
          if (settled) return;
          settled = true;
          detachAbort();
          reject(error);
        },
        detachAbort,
      };

      if (signal !== undefined) {
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }
      parseEntry.waiters.add(waiter);
    });
  }

  private async runParse(entry: PendingParse): Promise<void> {
    if (this.disposedFlag) {
      const waiters = [...entry.waiters];
      entry.waiters.clear();
      for (const waiter of waiters) {
        waiter.reject(this.disposedError());
      }
      if (this.pendingParses.get(entry.key) === entry) {
        this.pendingParses.delete(entry.key);
      }
      return;
    }

    let template: AssetTemplate | null = null;
    try {
      template = await this.parseSource(entry);
      if (this.disposedFlag || entry.waiters.size === 0) {
        const errors = template.forceDispose();
        if (errors.length > 0) {
          // No caller is left to receive cleanup errors after an abort or dispose.
        }
        return;
      }
      this.activeTemplates.set(entry.key, template);
      const waiters = [...entry.waiters];
      entry.waiters.clear();
      for (const waiter of waiters) {
        try {
          template.lease();
          waiter.resolve(template);
        } catch (error) {
          waiter.reject(
            error instanceof NexusError ? error : toAssetParseError(error, entry.url),
          );
        }
      }
    } catch (error) {
      const nexusError = toAssetParseError(error, entry.url);
      const cached = this.sourceCache.get(entry.key);
      if (cached !== undefined && cached.bytes === entry.source.bytes) {
        this.sourceCache.delete(entry.key);
      }
      const waiters = [...entry.waiters];
      entry.waiters.clear();
      for (const waiter of waiters) {
        waiter.reject(nexusError);
      }
    } finally {
      if (this.pendingParses.get(entry.key) === entry) {
        this.pendingParses.delete(entry.key);
      }
    }
  }

  private async parseSource(entry: PendingParse): Promise<AssetTemplate> {
    const { bytes } = entry.source;
    const url = entry.url;
    const inspected = inspectGltfBytes(bytes, url, getUrlExtension(url));
    const importInfo = collectImportWarnings(inspected.json);
    const loaders = this.ensureLoaders();
    const loader = new GLTFLoader();
    loader.setDRACOLoader(loaders.draco);
    loader.setKTX2Loader(loaders.ktx2);
    loader.setMeshoptDecoder(MeshoptDecoder);
    if (Object.keys(entry.headers).length > 0) {
      loader.setRequestHeader(entry.headers);
    }

    const binaryData = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const basePath = getAssetBasePath(url);
    const blobUrls: string[] = [];
    const fetchedResources = new Map<string, CachedExternalResource>();
    let gltf: GLTF | null = null;
    let ownershipTransferred = false;
    try {
      const input: ArrayBuffer | string =
        inspected.format === 'gltf' || hasExternalUris(inspected.json)
          ? await this.prepareJsonWithCachedResources(entry, inspected, url, fetchedResources, blobUrls)
          : binaryData;
      gltf = await loader.parseAsync(input, basePath);
      await this.assertBuffersLoaded(gltf, inspected.json, inspected.format, url);
      await this.assertTexturesLoaded(gltf, url);
      if (!(gltf.scene instanceof Group)) {
        throw makeAssetError('ASSET_INVALID_FORMAT', `${url}: the glTF has no scene.`, url, 'Check the glTF scene data.');
      }
      const resources = collectGltfResources(gltf);
      const animations = Array.isArray(gltf.animations) ? gltf.animations.slice() : [];
      const info: AssetTemplateInfo = {
        format: inspected.format,
        bytes: bytes.byteLength,
        url,
        name: assetNameFromUrl(entry.key),
        extensionsUsed: importInfo.extensionsUsed,
        extensionsRequired: importInfo.extensionsRequired,
        warnings: importInfo.warnings,
      };
      const context: AssetTemplateContext = {
        materialLibrary: this.materialLibrary,
        onTemplateDisposed: (disposedTemplate) => {
          if (this.activeTemplates.get(entry.key) === disposedTemplate) {
            this.activeTemplates.delete(entry.key);
          }
        },
        onInstanceCreated: (instance) => {
          this.instances.add(instance);
        },
        onInstanceDisposed: (instance) => {
          this.instances.delete(instance);
        },
        isManagerDisposed: () => this.disposedFlag || this.isEngineDisposed(),
      };
      ownershipTransferred = true;
      const template = AssetTemplate.create(gltf.scene, resources, animations, info, context);
      for (const [resourceUrl, resource] of fetchedResources) {
        this.externalCache.set(resourceUrl, resource);
      }
      return template;
    } catch (error) {
      if (gltf !== null && !ownershipTransferred) {
        disposeGltfResources(gltf);
      }
      throw toAssetParseError(error, url);
    } finally {
      for (const blobUrl of blobUrls) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // The object URL may already be revoked.
        }
      }
    }
  }

  private async prepareJsonWithCachedResources(
    entry: PendingParse,
    inspected: InspectedAsset,
    url: string,
    fetchedResources: Map<string, CachedExternalResource>,
    blobUrls: string[],
  ): Promise<string> {
    const json = JSON.parse(JSON.stringify(inspected.json)) as Record<string, unknown>;
    const basePath = getAssetBasePath(url);
    const pageHref = typeof window !== 'undefined' ? window.location.href : basePath;
    const buffers = Array.isArray(json.buffers)
      ? (json.buffers as Array<Record<string, unknown>>)
      : [];
    for (let index = 0; index < buffers.length; index += 1) {
      const bufferDef = buffers[index];
      if (bufferDef === null || typeof bufferDef !== 'object') continue;
      const uri = bufferDef.uri;
      if (typeof uri === 'string') {
        if (!isDataUri(uri)) {
          const resource = await this.loadExternalResource(
            uri,
            basePath,
            pageHref,
            entry.headers,
            fetchedResources,
          );
          bufferDef.uri = createObjectUrl(resource.bytes, 'application/octet-stream', blobUrls);
        }
      } else if (inspected.format === 'glb' && index === 0) {
        const bin = extractGlbBin(entry.source.bytes);
        if (bin !== null) {
          bufferDef.uri = createObjectUrl(bin, 'application/octet-stream', blobUrls);
        }
      }
    }

    const images = Array.isArray(json.images) ? (json.images as Array<Record<string, unknown>>) : [];
    for (const imageDef of images) {
      if (imageDef === null || typeof imageDef !== 'object') continue;
      const uri = imageDef.uri;
      if (typeof uri === 'string' && !isDataUri(uri)) {
        const resource = await this.loadExternalResource(
          uri,
          basePath,
          pageHref,
          entry.headers,
          fetchedResources,
        );
        imageDef.uri = createObjectUrl(
          resource.bytes,
          imageMimeType(uri, resource.mimeType),
          blobUrls,
        );
      }
    }
    return JSON.stringify(json);
  }

  private async loadExternalResource(
    uri: string,
    basePath: string,
    pageHref: string,
    headers: Record<string, string>,
    fetchedResources: Map<string, CachedExternalResource>,
  ): Promise<CachedExternalResource> {
    let resolvedUrl: string;
    try {
      resolvedUrl = new URL(uri, basePath.length > 0 ? basePath : pageHref).href;
    } catch (cause) {
      throw makeAssetError(
        'ASSET_LOAD_FAILED',
        `Asset resource "${uri}" could not be resolved.`,
        uri,
        'Check that all referenced buffers and images use valid URIs.',
        cause,
      );
    }
    const cached = this.externalCache.get(resolvedUrl) ?? fetchedResources.get(resolvedUrl);
    if (cached !== undefined) return cached;

    let response: Response;
    try {
      response = await fetch(resolvedUrl, { headers });
    } catch (cause) {
      throw makeAssetError(
        'ASSET_LOAD_FAILED',
        `Asset resource "${resolvedUrl}" could not be loaded.`,
        resolvedUrl,
        'Check that all referenced buffers and images exist and are reachable.',
        cause,
      );
    }
    if (!response.ok) {
      const status = `${response.status}${response.statusText ? ` ${response.statusText}` : ''}`;
      throw makeAssetError(
        'ASSET_LOAD_FAILED',
        `Asset resource "${resolvedUrl}" returned HTTP ${status}.`,
        resolvedUrl,
        'Check that all referenced buffers and images exist and are reachable.',
      );
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await response.arrayBuffer());
    } catch (cause) {
      throw makeAssetError(
        'ASSET_LOAD_FAILED',
        `Asset resource "${resolvedUrl}" could not be read.`,
        resolvedUrl,
        'Check the network connection and try again.',
        cause,
      );
    }
    const resource: CachedExternalResource = {
      bytes,
      mimeType: response.headers.get('content-type') ?? '',
    };
    fetchedResources.set(resolvedUrl, resource);
    return resource;
  }

  private async assertBuffersLoaded(
    gltf: GLTF,
    json: Record<string, unknown>,
    format: 'gltf' | 'glb',
    url: string,
  ): Promise<void> {
    const buffers = json.buffers;
    if (!Array.isArray(buffers) || buffers.length === 0) return;
    const parser = gltf.parser as unknown as {
      cache?: { get(name: string): unknown };
    };
    if (parser?.cache === undefined || typeof parser.cache.get !== 'function') return;
    for (let index = 0; index < buffers.length; index += 1) {
      const bufferDef = buffers[index] as { byteLength?: unknown; uri?: unknown };
      if (typeof bufferDef.byteLength !== 'number') continue;
      let loaded: unknown;
      try {
        loaded = parser.cache.get(`buffer:${index}`);
        if (loaded !== null && typeof loaded === 'object' && typeof (loaded as PromiseLike<unknown>).then === 'function') {
          loaded = await (loaded as PromiseLike<unknown>);
        }
      } catch (cause) {
        throw makeAssetError(
          'ASSET_LOAD_FAILED',
          `${url}: buffer ${index} could not be loaded.`,
          url,
          'Check that all referenced buffers exist and are reachable.',
          cause,
        );
      }
      if (!(loaded instanceof ArrayBuffer)) continue;
      const isEmbedded = format === 'glb' && index === 0 && bufferDef.uri === undefined;
      const expected = bufferDef.byteLength;
      const actual = loaded.byteLength;
      if (isEmbedded ? actual < expected : actual !== expected) {
        throw makeAssetError(
          'ASSET_LOAD_FAILED',
          `${url}: buffer ${index} has ${actual} bytes but the glTF declares ${expected} bytes.`,
          url,
          'Check that all referenced buffers exist and match the glTF file.',
        );
      }
    }
  }

  private async assertTexturesLoaded(gltf: GLTF, url: string): Promise<void> {
    const parser = gltf.parser as unknown as {
      textureCache?: Record<string, Promise<Texture | null>>;
    };
    const cache = parser?.textureCache;
    if (cache === undefined || cache === null) return;
    const promises = Object.values(cache);
    if (promises.length === 0) return;
    const results = await Promise.all(
      promises.map((promise) => Promise.resolve(promise).catch(() => null)),
    );
    if (results.some((texture) => texture === null)) {
      throw makeAssetError(
        'ASSET_LOAD_FAILED',
        `${url}: a texture could not be loaded.`,
        url,
        'Check that all referenced textures exist and are reachable.',
      );
    }
  }

  private ensureLoaders(): { draco: DRACOLoader; ktx2: KTX2Loader } {
    if (this.dracoLoader === null || this.ktx2Loader === null) {
      const draco = new DRACOLoader();
      if (this.decoderPath?.draco !== undefined) {
        draco.setDecoderPath(this.decoderPath.draco);
      }
      draco.setWorkerLimit(2);
      const ktx2 = new KTX2Loader();
      if (this.decoderPath?.ktx2 !== undefined) {
        ktx2.setTranscoderPath(this.decoderPath.ktx2);
      }
      ktx2.setWorkerLimit(2);
      ktx2.detectSupport(this.renderer);
      this.dracoLoader = draco;
      this.ktx2Loader = ktx2;
    }
    return { draco: this.dracoLoader, ktx2: this.ktx2Loader };
  }

  private abortError(url: string): NexusError {
    return makeAssetError(
      'ASSET_ABORTED',
      `Loading "${url}" was cancelled.`,
      url,
      'Load the asset again with a new AbortController if needed.',
    );
  }

  private disposedError(): NexusError {
    return new NexusError('DISPOSED', 'This Nexus3D instance is disposed.', {
      hint: 'Create a new instance with createNexus().',
    });
  }

  private assertAlive(): void {
    if (this.disposedFlag || this.isEngineDisposed()) {
      throw this.disposedError();
    }
  }
}
