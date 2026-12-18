import { NexusError } from '../core/errors.js';
import type { NexusErrorCode } from '../core/errors.js';
import type { AssetFormat } from './types.js';

/** glTF extensions implemented by the Three.js loader or registered plugins. */
export const SUPPORTED_GLTF_EXTENSIONS: readonly string[] = [
  'KHR_draco_mesh_compression',
  'KHR_lights_punctual',
  'KHR_materials_anisotropy',
  'KHR_materials_clearcoat',
  'KHR_materials_diffuse_roughness',
  'KHR_materials_dispersion',
  'KHR_materials_emissive_strength',
  'KHR_materials_ior',
  'KHR_materials_iridescence',
  'KHR_materials_sheen',
  'KHR_materials_specular',
  'KHR_materials_transmission',
  'KHR_materials_unlit',
  'KHR_materials_volume',
  'KHR_mesh_quantization',
  'KHR_meshopt_compression',
  'EXT_materials_bump',
  'EXT_mesh_gpu_instancing',
  'EXT_meshopt_compression',
  'EXT_texture_avif',
  'EXT_texture_webp',
  'KHR_texture_basisu',
  'KHR_texture_transform',
];

export interface InspectedAsset {
  readonly format: AssetFormat;
  readonly json: Record<string, unknown>;
  readonly jsonText: string;
  /** Byte length of the GLB BIN chunk, or 0 for text glTF. */
  readonly binLength: number;
}

function assetError(
  code: NexusErrorCode,
  message: string,
  _url: string,
  hint: string,
  cause?: unknown,
): NexusError {
  return new NexusError(code, message, { path: 'asset.url', hint, cause });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isInteger(value: unknown, minimum = 0): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= minimum;
}

function validateIndexList(
  value: unknown,
  length: number,
  path: string,
  url: string,
): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    throw assetError('ASSET_INVALID_FORMAT', `${url}: ${path} must be an array.`, url, 'Fix the glTF JSON structure.');
  }
  for (let i = 0; i < value.length; i += 1) {
    const entry = value[i];
    if (!isInteger(entry) || entry >= length) {
      throw assetError(
        'ASSET_INVALID_FORMAT',
        `${url}: ${path}[${i}] refers to a missing index.`,
        url,
        'Check the glTF JSON indices.',
      );
    }
  }
}

function validateGltfDocument(
  json: Record<string, unknown>,
  format: AssetFormat,
  binLength: number,
  url: string,
): void {
  const asset = json.asset;
  if (!isRecord(asset) || typeof asset.version !== 'string') {
    throw assetError('ASSET_INVALID_FORMAT', `${url}: glTF is missing asset.version.`, url, 'Use a glTF 2.0 file.');
  }
  const version = asset.version.trim();
  const major = Number.parseInt(version.split('.')[0] ?? '', 10);
  if (!Number.isFinite(major) || major !== 2) {
    throw assetError(
      'ASSET_UNSUPPORTED',
      `${url}: glTF version "${version}" is not supported.`,
      url,
      'Convert the asset to glTF 2.0.',
    );
  }

  const extensionsUsed = json.extensionsUsed;
  if (extensionsUsed !== undefined) {
    if (!Array.isArray(extensionsUsed) || extensionsUsed.some((entry) => typeof entry !== 'string')) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: extensionsUsed must be an array of strings.`, url, 'Fix the glTF JSON.');
    }
  }
  const extensionsRequired = json.extensionsRequired;
  if (extensionsRequired !== undefined) {
    if (
      !Array.isArray(extensionsRequired) ||
      extensionsRequired.some((entry) => typeof entry !== 'string')
    ) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: extensionsRequired must be an array of strings.`, url, 'Fix the glTF JSON.');
    }
    for (const extension of extensionsRequired as string[]) {
      if (!SUPPORTED_GLTF_EXTENSIONS.includes(extension)) {
        throw assetError(
          'ASSET_UNSUPPORTED',
          `${url}: required glTF extension "${extension}" is not supported.`,
          url,
          'Remove the extension requirement or convert the asset to supported glTF features.',
        );
      }
    }
  }

  const buffers = json.buffers;
  if (buffers !== undefined) {
    if (!Array.isArray(buffers)) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: buffers must be an array.`, url, 'Fix the glTF JSON.');
    }
    for (let i = 0; i < buffers.length; i += 1) {
      const buffer = buffers[i];
      if (!isRecord(buffer) || !isInteger(buffer.byteLength, 1)) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: buffers[${i}].byteLength must be a positive integer.`, url, 'Fix the glTF JSON.');
      }
      const isEmbeddedBin = format === 'glb' && i === 0 && buffer.uri === undefined;
      if (buffer.uri !== undefined && (typeof buffer.uri !== 'string' || buffer.uri.length === 0)) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: buffers[${i}].uri must be a non-empty string.`, url, 'Fix the glTF JSON.');
      }
      if (!isEmbeddedBin && buffer.uri === undefined) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: buffers[${i}] is missing its uri.`, url, 'External buffers need a uri.');
      }
      if (isEmbeddedBin && binLength === 0) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: the GLB file has no BIN chunk for its buffer.`, url, 'Export the GLB again with geometry data included.');
      }
      if (isEmbeddedBin && buffer.byteLength > binLength) {
        throw assetError(
          'ASSET_INVALID_FORMAT',
          `${url}: buffer byteLength ${String(buffer.byteLength)} is larger than the GLB BIN chunk (${binLength} bytes).`,
          url,
          'The GLB file is truncated or corrupted.',
        );
      }
    }
  }

  const bufferViewCount = Array.isArray(json.bufferViews) ? json.bufferViews.length : 0;
  if (json.bufferViews !== undefined) {
    if (!Array.isArray(json.bufferViews)) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: bufferViews must be an array.`, url, 'Fix the glTF JSON.');
    }
    const bufferCount = Array.isArray(buffers) ? buffers.length : 0;
    for (let i = 0; i < json.bufferViews.length; i += 1) {
      const view = json.bufferViews[i];
      if (!isRecord(view) || !isInteger(view.byteLength, 1)) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: bufferViews[${i}].byteLength must be a positive integer.`, url, 'Fix the glTF JSON.');
      }
      if (!isInteger(view.buffer) || view.buffer >= bufferCount) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: bufferViews[${i}] refers to a missing buffer.`, url, 'Check the glTF JSON indices.');
      }
      const byteOffset = view.byteOffset === undefined ? 0 : view.byteOffset;
      if (!isInteger(byteOffset)) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: bufferViews[${i}].byteOffset must be a non-negative integer.`, url, 'Fix the glTF JSON.');
      }
      const buffer = (buffers as unknown[])[view.buffer] as Record<string, unknown>;
      if (format === 'glb' && view.buffer === 0 && buffer.uri === undefined) {
        if (byteOffset + view.byteLength > binLength) {
          throw assetError(
            'ASSET_INVALID_FORMAT',
            `${url}: bufferViews[${i}] extends beyond the GLB BIN chunk.`,
            url,
            'The GLB file is truncated or corrupted.',
          );
        }
      }
    }
  }

  const accessorTypes = ['SCALAR', 'VEC2', 'VEC3', 'VEC4', 'MAT2', 'MAT3', 'MAT4'];
  const componentTypes = [5120, 5121, 5122, 5123, 5125, 5126];
  if (json.accessors !== undefined) {
    if (!Array.isArray(json.accessors)) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: accessors must be an array.`, url, 'Fix the glTF JSON.');
    }
    for (let i = 0; i < json.accessors.length; i += 1) {
      const accessor = json.accessors[i];
      if (!isRecord(accessor) || !isInteger(accessor.count, 1)) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: accessors[${i}].count must be a positive integer.`, url, 'Fix the glTF JSON.');
      }
      if (
        typeof accessor.componentType !== 'number' ||
        !componentTypes.includes(accessor.componentType)
      ) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: accessors[${i}].componentType is not valid.`, url, 'Fix the glTF JSON.');
      }
      if (typeof accessor.type !== 'string' || !accessorTypes.includes(accessor.type)) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: accessors[${i}].type is not valid.`, url, 'Fix the glTF JSON.');
      }
      if (accessor.bufferView !== undefined) {
        if (!isInteger(accessor.bufferView) || accessor.bufferView >= bufferViewCount) {
          throw assetError('ASSET_INVALID_FORMAT', `${url}: accessors[${i}] refers to a missing bufferView.`, url, 'Check the glTF JSON indices.');
        }
      }
    }
  }
  const accessorCount = Array.isArray(json.accessors) ? json.accessors.length : 0;

  const nodeCount = Array.isArray(json.nodes) ? json.nodes.length : 0;
  if (json.nodes !== undefined) {
    if (!Array.isArray(json.nodes)) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: nodes must be an array.`, url, 'Fix the glTF JSON.');
    }
    for (let i = 0; i < json.nodes.length; i += 1) {
      const node = json.nodes[i];
      if (!isRecord(node)) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: nodes[${i}] must be an object.`, url, 'Fix the glTF JSON.');
      }
      validateIndexList(node.children, nodeCount, `nodes[${i}].children`, url);
      if (node.mesh !== undefined && (!isInteger(node.mesh) || node.mesh >= (Array.isArray(json.meshes) ? json.meshes.length : 0))) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: nodes[${i}] refers to a missing mesh.`, url, 'Check the glTF JSON indices.');
      }
    }
  }

  if (json.meshes !== undefined) {
    if (!Array.isArray(json.meshes)) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: meshes must be an array.`, url, 'Fix the glTF JSON.');
    }
    for (let i = 0; i < json.meshes.length; i += 1) {
      const mesh = json.meshes[i];
      if (!isRecord(mesh) || !Array.isArray(mesh.primitives) || mesh.primitives.length === 0) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: meshes[${i}].primitives must be a non-empty array.`, url, 'Fix the glTF JSON.');
      }
      for (let p = 0; p < mesh.primitives.length; p += 1) {
        const primitive = mesh.primitives[p];
        if (!isRecord(primitive) || !isRecord(primitive.attributes)) {
          throw assetError('ASSET_INVALID_FORMAT', `${url}: meshes[${i}].primitives[${p}] is missing attributes.`, url, 'Fix the glTF JSON.');
        }
        for (const [name, accessor] of Object.entries(primitive.attributes)) {
          if (!isInteger(accessor) || accessor >= accessorCount) {
            throw assetError('ASSET_INVALID_FORMAT', `${url}: meshes[${i}].primitives[${p}].attributes.${name} refers to a missing accessor.`, url, 'Check the glTF JSON indices.');
          }
        }
        if (primitive.indices !== undefined && (!isInteger(primitive.indices) || primitive.indices >= accessorCount)) {
          throw assetError('ASSET_INVALID_FORMAT', `${url}: meshes[${i}].primitives[${p}].indices refers to a missing accessor.`, url, 'Check the glTF JSON indices.');
        }
        if (primitive.material !== undefined && (!isInteger(primitive.material) || primitive.material >= (Array.isArray(json.materials) ? json.materials.length : 0))) {
          throw assetError('ASSET_INVALID_FORMAT', `${url}: meshes[${i}].primitives[${p}] refers to a missing material.`, url, 'Check the glTF JSON indices.');
        }
      }
    }
  }

  if (json.scenes !== undefined) {
    if (!Array.isArray(json.scenes)) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: scenes must be an array.`, url, 'Fix the glTF JSON.');
    }
    for (let i = 0; i < json.scenes.length; i += 1) {
      const scene = json.scenes[i];
      if (!isRecord(scene)) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: scenes[${i}] must be an object.`, url, 'Fix the glTF JSON.');
      }
      validateIndexList(scene.nodes, nodeCount, `scenes[${i}].nodes`, url);
    }
  }
  if (json.scene !== undefined) {
    const sceneCount = Array.isArray(json.scenes) ? json.scenes.length : 0;
    if (!isInteger(json.scene) || json.scene >= sceneCount) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: scene refers to a missing scene.`, url, 'Check the glTF JSON indices.');
    }
  }

  if (json.images !== undefined) {
    if (!Array.isArray(json.images)) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: images must be an array.`, url, 'Fix the glTF JSON.');
    }
    for (let i = 0; i < json.images.length; i += 1) {
      const image = json.images[i];
      if (!isRecord(image)) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: images[${i}] must be an object.`, url, 'Fix the glTF JSON.');
      }
      if (image.uri !== undefined && (typeof image.uri !== 'string' || image.uri.length === 0)) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: images[${i}].uri must be a non-empty string.`, url, 'Fix the glTF JSON.');
      }
      if (image.bufferView !== undefined && (!isInteger(image.bufferView) || image.bufferView >= bufferViewCount)) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: images[${i}] refers to a missing bufferView.`, url, 'Check the glTF JSON indices.');
      }
      if (image.uri === undefined && image.bufferView === undefined) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: images[${i}] needs a uri or bufferView.`, url, 'Fix the glTF JSON.');
      }
    }
  }

  const imageCount = Array.isArray(json.images) ? json.images.length : 0;
  if (json.textures !== undefined) {
    if (!Array.isArray(json.textures)) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: textures must be an array.`, url, 'Fix the glTF JSON.');
    }
    for (let i = 0; i < json.textures.length; i += 1) {
      const texture = json.textures[i];
      if (!isRecord(texture)) {
        throw assetError('ASSET_INVALID_FORMAT', `${url}: textures[${i}] must be an object.`, url, 'Fix the glTF JSON.');
      }
      if (texture.source !== undefined) {
        if (!isInteger(texture.source) || texture.source >= imageCount) {
          throw assetError('ASSET_INVALID_FORMAT', `${url}: textures[${i}] refers to a missing image.`, url, 'Check the glTF JSON indices.');
        }
      }
      if (isRecord(texture.extensions)) {
        const basisu = texture.extensions.KHR_texture_basisu;
        if (isRecord(basisu) && basisu.source !== undefined) {
          if (!isInteger(basisu.source) || basisu.source >= imageCount) {
            throw assetError('ASSET_INVALID_FORMAT', `${url}: textures[${i}] KHR_texture_basisu source is missing.`, url, 'Check the glTF JSON indices.');
          }
        }
      }
    }
  }
}

/** Validates raw glTF or GLB bytes before the Three.js loader parses them. */
export function inspectGltfBytes(bytes: Uint8Array, url: string, extensionHint = ''): InspectedAsset {
  if (bytes.byteLength === 0) {
    throw assetError('ASSET_INVALID_FORMAT', `${url}: the file is empty.`, url, 'Use a valid glTF or GLB file.');
  }
  const lowerHint = extensionHint.toLowerCase();
  const isGlbMagic =
    bytes.byteLength >= 4 &&
    bytes[0] === 0x67 &&
    bytes[1] === 0x6c &&
    bytes[2] === 0x54 &&
    bytes[3] === 0x46;
  let format: AssetFormat;

  if (isGlbMagic) {
    format = 'glb';
  } else if (lowerHint.endsWith('.glb')) {
    throw assetError('ASSET_INVALID_FORMAT', `${url}: the file is not a valid GLB.`, url, 'Check the file header and extension.');
  } else {
    format = 'gltf';
  }

  if (format === 'glb') {
    if (bytes.byteLength < 20) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: the GLB header is truncated.`, url, 'Download or export the GLB again.');
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const version = view.getUint32(4, true);
    if (version !== 2) {
      throw assetError('ASSET_UNSUPPORTED', `${url}: GLB version ${version} is not supported.`, url, 'Use a glTF 2.0 GLB file.');
    }
    const declaredLength = view.getUint32(8, true);
    if (declaredLength < 20 || declaredLength > bytes.byteLength) {
      throw assetError(
        'ASSET_INVALID_FORMAT',
        `${url}: the GLB file is truncated (declared ${declaredLength} bytes, got ${bytes.byteLength}).`,
        url,
        'Download or export the GLB again.',
      );
    }
    const chunkLength = view.getUint32(12, true);
    const chunkType = view.getUint32(16, true);
    if (chunkType !== 0x4e4f534a) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: the first GLB chunk is not JSON.`, url, 'Use a valid GLB file.');
    }
    if (chunkLength === 0 || 20 + chunkLength > declaredLength) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: the GLB JSON chunk is truncated.`, url, 'Download or export the GLB again.');
    }
    const jsonText = new TextDecoder().decode(bytes.subarray(20, 20 + chunkLength)).replace(/\u0000+$/g, '').trim();
    let json: unknown;
    try {
      json = JSON.parse(jsonText);
    } catch (cause) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: the GLB JSON chunk is not valid JSON.`, url, 'The GLB file is corrupted.', cause);
    }
    if (!isRecord(json)) {
      throw assetError('ASSET_INVALID_FORMAT', `${url}: the glTF document must be an object.`, url, 'Fix the glTF JSON.');
    }
    let binLength = 0;
    let offset = 20 + chunkLength;
    if (offset + 8 <= declaredLength) {
      const binHeader = new DataView(bytes.buffer, bytes.byteOffset + offset, 8);
      const binChunkLength = binHeader.getUint32(0, true);
      const binChunkType = binHeader.getUint32(4, true);
      if (binChunkType === 0x004e4942) {
        if (offset + 8 + binChunkLength > declaredLength) {
          throw assetError('ASSET_INVALID_FORMAT', `${url}: the GLB BIN chunk is truncated.`, url, 'Download or export the GLB again.');
        }
        binLength = binChunkLength;
      }
    }
    validateGltfDocument(json, 'glb', binLength, url);
    return { format, json, jsonText, binLength };
  }

  const decoded = new TextDecoder().decode(bytes).replace(/^\ufeff/, '');
  const trimmed = decoded.trim();
  if (!trimmed.startsWith('{')) {
    throw assetError('ASSET_INVALID_FORMAT', `${url}: the file is not a glTF JSON document.`, url, 'Use a glTF 2.0 .gltf or .glb file.');
  }
  let json: unknown;
  try {
    json = JSON.parse(trimmed);
  } catch (cause) {
    throw assetError('ASSET_INVALID_FORMAT', `${url}: the glTF JSON is not valid.`, url, 'Fix the JSON syntax or export the asset again.', cause);
  }
  if (!isRecord(json)) {
    throw assetError('ASSET_INVALID_FORMAT', `${url}: the glTF document must be an object.`, url, 'Fix the glTF JSON.');
  }
  validateGltfDocument(json, 'gltf', 0, url);
  return { format, json, jsonText: trimmed, binLength: 0 };
}

/** Maps an unknown loader or network error to a stable asset error. */
export function toAssetParseError(error: unknown, url: string): NexusError {
  if (error instanceof NexusError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  if (
    lower.includes('responded with') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network error') ||
    lower.includes('load failed') ||
    lower.includes('couldn\'t load texture') ||
    lower.includes('could not load texture')
  ) {
    return assetError(
      'ASSET_LOAD_FAILED',
      `${url}: an asset resource could not be loaded.`,
      url,
      'Check that all referenced buffers and textures exist and are reachable.',
      error,
    );
  }
  if (lower.includes('setktx2loader') || lower.includes('setdracoloader') || lower.includes('setmeshoptdecoder')) {
    return assetError(
      'ASSET_UNSUPPORTED',
      `${url}: the asset needs a decoder that is not configured.`,
      url,
      'Load a compressed asset with the local decoders enabled.',
      error,
    );
  }
  if (lower.includes('unsupported asset') || lower.includes('version')) {
    return assetError('ASSET_UNSUPPORTED', `${url}: ${message}`, url, 'Convert the asset to glTF 2.0.', error);
  }
  return assetError('ASSET_INVALID_FORMAT', `${url}: the asset could not be parsed.`, url, 'Check that the file is a complete and valid glTF or GLB.', error);
}

/** Maps an unknown download error. */
export function toAssetDownloadError(error: unknown, url: string, path = 'asset.url'): NexusError {
  if (error instanceof NexusError) return error;
  return new NexusError('ASSET_LOAD_FAILED', `Asset could not be downloaded from "${url}".`, {
    path,
    hint: 'Check that the URL is reachable and returns a valid glTF or GLB file.',
    cause: error,
  });
}

export { assetError as createAssetError };
