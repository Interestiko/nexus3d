import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, relative, resolve, sep } from 'node:path';
import { SUPPORTED_GLTF_EXTENSIONS } from '../assets/gltfInspect.js';
import { resolveProjectPath } from './config.js';
import { diagnostic } from './diagnostics.js';
import type { CliDiagnostic } from './diagnostics.js';

/** Kind of a validated asset file. */
export type AssetFileKind = 'model' | 'texture' | 'unsupported';

/** Validation result for one asset file. */
export interface AssetFileResult {
  readonly path: string;
  readonly kind: AssetFileKind;
  readonly format: string | null;
  readonly bytes: number;
  readonly valid: boolean;
  readonly stats?: Readonly<Record<string, string | number | boolean>>;
}

/** Counts for a configured asset validation run. */
export interface AssetValidationSummary {
  readonly configuredPaths: number;
  readonly directories: number;
  readonly files: number;
  readonly models: number;
  readonly textures: number;
  readonly valid: number;
  readonly invalid: number;
  readonly bytes: number;
}

/** Result of validating configured project assets. */
export interface AssetValidationResult {
  readonly configured: readonly string[];
  readonly files: readonly AssetFileResult[];
  readonly summary: AssetValidationSummary;
  readonly diagnostics: readonly CliDiagnostic[];
}

const MODEL_EXTENSIONS = new Set(['.gltf', '.glb']);
const TEXTURE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif']);
const SKIPPED_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  'dist',
  'dist-demo',
  'dist-guide-app',
  'coverage',
  'test-results',
  'playwright-report',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assetDisplayPath(projectRoot: string, absolutePath: string): string {
  const rel = relative(projectRoot, absolutePath);
  if (rel.length === 0) return '.';
  if (rel.startsWith('..') || resolve(projectRoot, rel) !== absolutePath) {
    return absolutePath.split(sep).join('/');
  }
  return rel.split(sep).join('/');
}

function readUInt32LE(data: Buffer, offset: number): number {
  return data.readUInt32LE(offset);
}

type ReferenceResolution =
  | { readonly kind: 'remote' }
  | { readonly kind: 'local'; readonly absolute: string }
  | { readonly kind: 'malformed' };

function resolveLocalReference(assetAbsolute: string, uri: string): ReferenceResolution {
  if (/^(?:data:|https?:|blob:|file:)/i.test(uri)) return { kind: 'remote' };
  if (/^[a-z][a-z0-9+.-]*:/i.test(uri)) return { kind: 'remote' };
  if (uri.startsWith('/') || uri.startsWith('\\')) return { kind: 'remote' };
  const withoutQuery = uri.split(/[?#]/)[0] ?? uri;
  let decoded: string;
  try {
    decoded = decodeURIComponent(withoutQuery);
  } catch {
    return { kind: 'malformed' };
  }
  if (decoded.length === 0) return { kind: 'malformed' };
  return { kind: 'local', absolute: resolve(dirname(assetAbsolute), decoded) };
}

interface GlbParseResult {
  readonly json: Record<string, unknown>;
  readonly binLength: number;
}

function parseGlb(
  data: Buffer,
  displayPath: string,
  diagnostics: CliDiagnostic[],
): GlbParseResult | null {
  if (data.length < 12) {
    diagnostics.push(
      diagnostic('CLI_ASSET_INVALID', 'File is too short to be a GLB file.', {
        file: displayPath,
        hint: 'Export the model as glTF 2.0 binary (.glb).',
      }),
    );
    return null;
  }
  const magic = readUInt32LE(data, 0);
  if (magic !== 0x46546c67) {
    diagnostics.push(
      diagnostic('CLI_ASSET_INVALID', 'File does not start with the GLB magic header.', {
        file: displayPath,
        hint: 'Export the model as glTF 2.0 binary (.glb).',
      }),
    );
    return null;
  }
  const version = readUInt32LE(data, 4);
  if (version !== 2) {
    diagnostics.push(
      diagnostic('CLI_ASSET_UNSUPPORTED', `GLB container version ${String(version)} is not supported.`, {
        file: displayPath,
        hint: 'Export the model as glTF 2.0 binary (.glb).',
      }),
    );
    return null;
  }
  const declaredLength = readUInt32LE(data, 8);
  if (declaredLength !== data.length) {
    diagnostics.push(
      diagnostic(
        'CLI_ASSET_INVALID',
        `GLB declared length ${String(declaredLength)} does not match the file size ${String(data.length)}.`,
        {
          file: displayPath,
          hint: 'The GLB file is truncated or corrupted; export it again.',
        },
      ),
    );
    return null;
  }
  let offset = 12;
  let jsonChunk: Buffer | null = null;
  let binLength = 0;
  while (offset + 8 <= data.length) {
    const chunkLength = readUInt32LE(data, offset);
    const chunkType = readUInt32LE(data, offset + 4);
    const start = offset + 8;
    const end = start + chunkLength;
    if (end > data.length) {
      diagnostics.push(
        diagnostic('CLI_ASSET_INVALID', `GLB chunk at offset ${String(offset)} exceeds the file length.`, {
          file: displayPath,
          hint: 'The GLB file is truncated or corrupted; export it again.',
        }),
      );
      return null;
    }
    if (chunkType === 0x4e4f534a && jsonChunk === null) {
      jsonChunk = data.subarray(start, end);
    } else if (chunkType === 0x004e4942 && binLength === 0) {
      binLength = chunkLength;
    }
    offset = end;
  }
  if (offset !== data.length) {
    diagnostics.push(
      diagnostic('CLI_ASSET_INVALID', 'GLB file has trailing bytes after the last chunk.', {
        file: displayPath,
        hint: 'The GLB file is corrupted; export it again.',
      }),
    );
    return null;
  }
  if (jsonChunk === null) {
    diagnostics.push(
      diagnostic('CLI_ASSET_INVALID', 'GLB file has no JSON chunk.', {
        file: displayPath,
        hint: 'Export the model as glTF 2.0 binary (.glb).',
      }),
    );
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(jsonChunk)) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    diagnostics.push(
      diagnostic('CLI_ASSET_INVALID', `GLB JSON chunk is not valid JSON: ${message}`, {
        file: displayPath,
        hint: 'Export the model again.',
      }),
    );
    return null;
  }
  if (!isRecord(parsed)) {
    diagnostics.push(
      diagnostic('CLI_ASSET_INVALID', 'GLB JSON chunk must contain a JSON object.', {
        file: displayPath,
        hint: 'Export the model again.',
      }),
    );
    return null;
  }
  return { json: parsed, binLength };
}

interface GltfValidationResult {
  readonly valid: boolean;
  readonly externalResources: number;
}

function validateGltfDocument(
  json: Record<string, unknown>,
  format: 'gltf' | 'glb',
  binLength: number,
  assetAbsolute: string,
  displayPath: string,
  diagnostics: CliDiagnostic[],
): GltfValidationResult {
  const startErrors = diagnostics.filter((entry) => entry.severity === 'error').length;
  const fail = (code: 'CLI_ASSET_INVALID' | 'CLI_ASSET_UNSUPPORTED' | 'CLI_ASSET_MISSING_RESOURCE', message: string, path: string, hint: string) => {
    diagnostics.push(
      diagnostic(code, message, {
        file: displayPath,
        path,
        hint,
      }),
    );
  };

  const asset = json.asset;
  if (!isRecord(asset)) {
    fail('CLI_ASSET_INVALID', 'glTF is missing its asset object.', 'asset', 'Fix the glTF JSON.');
    return { valid: false, externalResources: 0 };
  }
  const version = asset.version;
  if (typeof version !== 'string' || version.trim().length === 0) {
    fail('CLI_ASSET_INVALID', 'glTF asset.version must be a non-empty string.', 'asset.version', 'Fix the glTF JSON.');
    return { valid: false, externalResources: 0 };
  }
  const major = Number.parseInt(version.split('.')[0] ?? '', 10);
  if (!Number.isFinite(major)) {
    fail('CLI_ASSET_INVALID', 'glTF asset.version is not a version number.', 'asset.version', 'Fix the glTF JSON.');
    return { valid: false, externalResources: 0 };
  }
  if (major !== 2) {
    fail(
      'CLI_ASSET_UNSUPPORTED',
      `glTF version "${version}" is not supported.`,
      'asset.version',
      'Convert the asset to glTF 2.0.',
    );
    return { valid: false, externalResources: 0 };
  }

  if (json.extensionsUsed !== undefined && !Array.isArray(json.extensionsUsed)) {
    fail('CLI_ASSET_INVALID', 'extensionsUsed must be an array of strings.', 'extensionsUsed', 'Fix the glTF JSON.');
  }
  if (json.extensionsRequired !== undefined) {
    if (
      !Array.isArray(json.extensionsRequired) ||
      json.extensionsRequired.some((entry) => typeof entry !== 'string')
    ) {
      fail(
        'CLI_ASSET_INVALID',
        'extensionsRequired must be an array of strings.',
        'extensionsRequired',
        'Fix the glTF JSON.',
      );
    } else {
      for (const extension of json.extensionsRequired as string[]) {
        if (!SUPPORTED_GLTF_EXTENSIONS.includes(extension)) {
          fail(
            'CLI_ASSET_UNSUPPORTED',
            `Required glTF extension "${extension}" is not supported.`,
            'extensionsRequired',
            'Remove the extension requirement or convert the asset to supported glTF features.',
          );
        }
      }
    }
  }

  let externalResources = 0;
  if (json.buffers !== undefined) {
    if (!Array.isArray(json.buffers)) {
      fail('CLI_ASSET_INVALID', 'buffers must be an array.', 'buffers', 'Fix the glTF JSON.');
    } else {
      json.buffers.forEach((entry, index) => {
        const path = `buffers[${String(index)}]`;
        if (!isRecord(entry)) {
          fail('CLI_ASSET_INVALID', `${path} must be an object.`, path, 'Fix the glTF JSON.');
          return;
        }
        const byteLength = entry.byteLength;
        if (typeof byteLength !== 'number' || !Number.isInteger(byteLength) || byteLength < 1) {
          fail(
            'CLI_ASSET_INVALID',
            `${path}.byteLength must be a positive integer.`,
            `${path}.byteLength`,
            'Fix the glTF JSON.',
          );
        }
        const uri = entry.uri;
        if (uri === undefined) {
          if (format === 'glb' && index === 0) {
            if (binLength === 0) {
              fail(
                'CLI_ASSET_INVALID',
                'GLB has no BIN chunk for its embedded buffer.',
                path,
                'Export the GLB with geometry data included.',
              );
            } else if (typeof byteLength === 'number' && byteLength > binLength) {
              fail(
                'CLI_ASSET_INVALID',
                `Embedded buffer byteLength ${String(byteLength)} is larger than the BIN chunk (${String(binLength)} bytes).`,
                `${path}.byteLength`,
                'The GLB file is truncated or corrupted; export it again.',
              );
            }
            return;
          }
          fail('CLI_ASSET_INVALID', `${path} is missing its uri.`, path, 'External buffers need a uri.');
          return;
        }
        if (typeof uri !== 'string' || uri.length === 0) {
          fail('CLI_ASSET_INVALID', `${path}.uri must be a non-empty string.`, `${path}.uri`, 'Fix the glTF JSON.');
          return;
        }
        const resolvedReference = resolveLocalReference(assetAbsolute, uri);
        if (resolvedReference.kind === 'malformed') {
          fail('CLI_ASSET_INVALID', `${path}.uri is not a valid file reference.`, `${path}.uri`, 'Fix the URI in the glTF file.');
          return;
        }
        if (resolvedReference.kind === 'remote') return;
        externalResources += 1;
        if (!existsSync(resolvedReference.absolute)) {
          fail(
            'CLI_ASSET_MISSING_RESOURCE',
            `Buffer "${uri}" referenced by "${displayPath}" does not exist.`,
            `${path}.uri`,
            'Add the file next to the asset or fix the URI.',
          );
          return;
        }
        let size = 0;
        try {
          size = statSync(resolvedReference.absolute).size;
        } catch {
          size = 0;
        }
        if (typeof byteLength === 'number' && Number.isInteger(byteLength) && size < byteLength) {
          fail(
            'CLI_ASSET_INVALID',
            `Buffer file "${uri}" is ${String(size)} bytes, smaller than declared byteLength ${String(byteLength)}.`,
            `${path}.byteLength`,
            'Restore the buffer file or export the asset again.',
          );
        }
      });
    }
  }

  if (json.images !== undefined) {
    if (!Array.isArray(json.images)) {
      fail('CLI_ASSET_INVALID', 'images must be an array.', 'images', 'Fix the glTF JSON.');
    } else {
      json.images.forEach((entry, index) => {
        const path = `images[${String(index)}]`;
        if (!isRecord(entry)) {
          fail('CLI_ASSET_INVALID', `${path} must be an object.`, path, 'Fix the glTF JSON.');
          return;
        }
        if (entry.uri === undefined) return;
        if (typeof entry.uri !== 'string' || entry.uri.length === 0) {
          fail('CLI_ASSET_INVALID', `${path}.uri must be a non-empty string.`, `${path}.uri`, 'Fix the glTF JSON.');
          return;
        }
        const resolvedReference = resolveLocalReference(assetAbsolute, entry.uri);
        if (resolvedReference.kind === 'malformed') {
          fail('CLI_ASSET_INVALID', `${path}.uri is not a valid file reference.`, `${path}.uri`, 'Fix the URI in the glTF file.');
          return;
        }
        if (resolvedReference.kind === 'remote') return;
        externalResources += 1;
        if (!existsSync(resolvedReference.absolute)) {
          fail(
            'CLI_ASSET_MISSING_RESOURCE',
            `Image "${entry.uri}" referenced by "${displayPath}" does not exist.`,
            `${path}.uri`,
            'Add the image file next to the asset or fix the URI.',
          );
        }
      });
    }
  }

  for (const field of ['meshes', 'nodes', 'animations', 'scenes'] as const) {
    if (json[field] !== undefined && !Array.isArray(json[field])) {
      fail('CLI_ASSET_INVALID', `${field} must be an array.`, field, 'Fix the glTF JSON.');
    }
  }

  const endErrors = diagnostics.filter((entry) => entry.severity === 'error').length;
  return { valid: endErrors === startErrors, externalResources };
}

interface TextureCheckResult {
  readonly valid: boolean;
  readonly format: string | null;
  readonly width?: number;
  readonly height?: number;
}

function detectImageFormat(data: Buffer): string | null {
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'png';
  }
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'jpeg';
  if (data.length >= 6) {
    const signature = data.subarray(0, 6).toString('ascii');
    if (signature === 'GIF87a' || signature === 'GIF89a') return 'gif';
  }
  if (data.length >= 12 && data.subarray(0, 4).toString('ascii') === 'RIFF' && data.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'webp';
  }
  if (data.length >= 12 && data.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = data.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis') return 'avif';
  }
  return null;
}

function expectedTextureFormat(extension: string): string | null {
  switch (extension) {
    case '.png':
      return 'png';
    case '.jpg':
    case '.jpeg':
      return 'jpeg';
    case '.webp':
      return 'webp';
    case '.gif':
      return 'gif';
    case '.avif':
      return 'avif';
    default:
      return null;
  }
}

function validateTextureFile(
  data: Buffer,
  displayPath: string,
  extension: string,
  diagnostics: CliDiagnostic[],
): TextureCheckResult {
  if (data.length === 0) {
    diagnostics.push(
      diagnostic('CLI_ASSET_INVALID', 'Image file is empty.', {
        file: displayPath,
        hint: 'Restore the image file or export it again.',
      }),
    );
    return { valid: false, format: null };
  }
  const detected = detectImageFormat(data);
  if (detected === null) {
    diagnostics.push(
      diagnostic('CLI_ASSET_INVALID', 'File has no supported image header.', {
        file: displayPath,
        hint: 'Use PNG, JPEG, WebP, GIF, or AVIF image data.',
      }),
    );
    return { valid: false, format: null };
  }
  const expected = expectedTextureFormat(extension);
  if (expected !== null && expected !== detected) {
    diagnostics.push(
      diagnostic(
        'CLI_ASSET_INVALID',
        `File extension "${extension}" does not match detected ${detected.toUpperCase()} image data.`,
        {
          file: displayPath,
          hint: 'Rename the file or convert its contents.',
        },
      ),
    );
    return { valid: false, format: detected };
  }
  if (detected === 'png' && data.length >= 24) {
    const width = data.readUInt32BE(16);
    const height = data.readUInt32BE(20);
    if (width > 0 && height > 0) return { valid: true, format: detected, width, height };
  }
  return { valid: true, format: detected };
}

function validateAssetFile(
  projectRoot: string,
  absolutePath: string,
  diagnostics: CliDiagnostic[],
): AssetFileResult {
  const displayPath = assetDisplayPath(projectRoot, absolutePath);
  const extension = extname(absolutePath).toLowerCase();
  let bytes = 0;
  try {
    bytes = statSync(absolutePath).size;
  } catch {
    bytes = 0;
  }
  if (MODEL_EXTENSIONS.has(extension)) {
    const format = extension === '.glb' ? 'glb' : 'gltf';
    let data: Buffer;
    try {
      data = readFileSync(absolutePath);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      diagnostics.push(
        diagnostic('CLI_ASSET_INVALID', `Cannot read model file: ${message}`, {
          file: displayPath,
          hint: 'Check file permissions.',
        }),
      );
      return { path: displayPath, kind: 'model', format, bytes, valid: false };
    }
    const before = diagnostics.length;
    let json: Record<string, unknown> | null = null;
    let binLength = 0;
    if (format === 'glb') {
      const parsed = parseGlb(data, displayPath, diagnostics);
      if (parsed !== null) {
        json = parsed.json;
        binLength = parsed.binLength;
      }
    } else {
      try {
        const parsed = JSON.parse(data.toString('utf8')) as unknown;
        if (isRecord(parsed)) json = parsed;
        else {
          diagnostics.push(
            diagnostic('CLI_ASSET_INVALID', 'glTF file must contain a JSON object.', {
              file: displayPath,
              hint: 'Export a valid glTF 2.0 file.',
            }),
          );
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        diagnostics.push(
          diagnostic('CLI_ASSET_INVALID', `glTF file is not valid JSON: ${message}`, {
            file: displayPath,
            hint: 'Export a valid glTF 2.0 file.',
          }),
        );
      }
    }
    let valid = false;
    let version = '';
    const buffers = json !== null && Array.isArray(json.buffers) ? json.buffers.length : 0;
    const images = json !== null && Array.isArray(json.images) ? json.images.length : 0;
    let externalResources = 0;
    if (json !== null) {
      const asset = json.asset;
      if (isRecord(asset) && typeof asset.version === 'string') version = asset.version;
      const validated = validateGltfDocument(json, format, binLength, absolutePath, displayPath, diagnostics);
      valid = validated.valid;
      externalResources = validated.externalResources;
      const stats: Record<string, string | number | boolean> = {
        format,
        version: version.length > 0 ? version : 'unknown',
        buffers,
        images,
        meshes: Array.isArray(json.meshes) ? json.meshes.length : 0,
        nodes: Array.isArray(json.nodes) ? json.nodes.length : 0,
        animations: Array.isArray(json.animations) ? json.animations.length : 0,
        binBytes: binLength,
        externalResources,
      };
      const endErrors = diagnostics
        .slice(before)
        .filter((entry) => entry.severity === 'error').length;
      return {
        path: displayPath,
        kind: 'model',
        format,
        bytes,
        valid: endErrors === 0 && valid,
        stats,
      };
    }
    const endErrors = diagnostics.slice(before).filter((entry) => entry.severity === 'error').length;
    return {
      path: displayPath,
      kind: 'model',
      format,
      bytes,
      valid: endErrors === 0,
      stats: { format, version: version.length > 0 ? version : 'unknown' },
    };
  }
  if (TEXTURE_EXTENSIONS.has(extension)) {
    let data: Buffer;
    try {
      data = readFileSync(absolutePath);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      diagnostics.push(
        diagnostic('CLI_ASSET_INVALID', `Cannot read image file: ${message}`, {
          file: displayPath,
          hint: 'Check file permissions.',
        }),
      );
      return { path: displayPath, kind: 'texture', format: null, bytes, valid: false };
    }
    const checked = validateTextureFile(data, displayPath, extension, diagnostics);
    return {
      path: displayPath,
      kind: 'texture',
      format: checked.format,
      bytes,
      valid: checked.valid,
      ...(checked.width !== undefined && checked.height !== undefined
        ? { stats: { format: checked.format ?? 'unknown', width: checked.width, height: checked.height } }
        : { stats: { format: checked.format ?? 'unknown' } }),
    };
  }
  diagnostics.push(
    diagnostic('CLI_ASSET_UNSUPPORTED', `File type "${extension.length > 0 ? extension : '(none)'}" is not supported as an asset.`, {
      file: displayPath,
      hint: 'Supported models: .gltf, .glb. Supported textures: .png, .jpg, .jpeg, .webp, .gif, .avif.',
    }),
  );
  return { path: displayPath, kind: 'unsupported', format: extension.replace(/^\./, '') || null, bytes, valid: false };
}

function collectAssetDirectory(
  projectRoot: string,
  directory: string,
  files: Set<string>,
  diagnostics: CliDiagnostic[],
): void {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    diagnostics.push(
      diagnostic('CLI_ASSET_INVALID', `Cannot read asset directory: ${message}`, {
        file: assetDisplayPath(projectRoot, directory),
        hint: 'Check directory permissions.',
      }),
    );
    return;
  }
  entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
  for (const entry of entries) {
    const fullPath = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      if (SKIPPED_DIRECTORIES.has(entry.name)) continue;
      collectAssetDirectory(projectRoot, fullPath, files, diagnostics);
    } else if (entry.isFile()) {
      const extension = extname(entry.name).toLowerCase();
      if (MODEL_EXTENSIONS.has(extension) || TEXTURE_EXTENSIONS.has(extension)) files.add(fullPath);
    }
  }
}

/** Validates configured asset files and directories with file, texture, and glTF checks. */
export function validateProjectAssets(
  projectRoot: string,
  configuredPaths: readonly string[],
): AssetValidationResult {
  const diagnostics: CliDiagnostic[] = [];
  const results: AssetFileResult[] = [];
  const seenFiles = new Set<string>();
  let directories = 0;
  for (const configuredPath of configuredPaths) {
    const absolute = resolveProjectPath(projectRoot, configuredPath);
    if (!existsSync(absolute)) {
      diagnostics.push(
        diagnostic('CLI_ASSET_MISSING', `Asset path "${configuredPath}" does not exist.`, {
          file: configuredPath,
          hint: 'Fix the path in nexus3d.config.json or create the file.',
        }),
      );
      continue;
    }
    let isDirectory = false;
    let isFile = false;
    try {
      const stats = statSync(absolute);
      isDirectory = stats.isDirectory();
      isFile = stats.isFile();
    } catch {
      isDirectory = false;
      isFile = false;
    }
    if (isDirectory) {
      directories += 1;
      const found = new Set<string>();
      collectAssetDirectory(projectRoot, absolute, found, diagnostics);
      const sorted = [...found].sort((left, right) =>
        assetDisplayPath(projectRoot, left) < assetDisplayPath(projectRoot, right) ? -1 : 1,
      );
      for (const file of sorted) {
        if (seenFiles.has(file)) continue;
        seenFiles.add(file);
        results.push(validateAssetFile(projectRoot, file, diagnostics));
      }
    } else if (isFile) {
      if (seenFiles.has(absolute)) continue;
      seenFiles.add(absolute);
      results.push(validateAssetFile(projectRoot, absolute, diagnostics));
    } else {
      diagnostics.push(
        diagnostic('CLI_ASSET_INVALID', `Asset path "${configuredPath}" is not a regular file or directory.`, {
          file: configuredPath,
          hint: 'Point the config at files or directories.',
        }),
      );
    }
  }
  results.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  const models = results.filter((entry) => entry.kind === 'model').length;
  const textures = results.filter((entry) => entry.kind === 'texture').length;
  const valid = results.filter((entry) => entry.valid).length;
  return {
    configured: configuredPaths.slice(),
    files: results,
    summary: {
      configuredPaths: configuredPaths.length,
      directories,
      files: results.length,
      models,
      textures,
      valid,
      invalid: results.length - valid,
      bytes: results.reduce((total, entry) => total + entry.bytes, 0),
    },
    diagnostics,
  };
}
