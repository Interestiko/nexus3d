import { existsSync, readFileSync } from 'node:fs';
import { ENVIRONMENT_PRESET_NAMES } from '../environment/constants.js';
import { LIGHTING_PRESETS } from '../lighting/presets.js';
import {
  MATERIAL_PRESETS,
  MATERIAL_TYPES,
  SUPPORTED_CUSTOM_MATERIAL_TYPES,
} from '../materials/constants.js';
import { MATERIAL_PRESET_CATALOG } from '../materials/presets.js';
import { QUALITY_PRESET_NAMES } from '../pipeline/quality.js';
import {
  MAX_PROCEDURAL_TEXTURE_SIZE,
  PROCEDURAL_TEXTURE_TYPES,
  TEXTURE_WRAPS,
} from '../textures/constants.js';
import { diagnostic } from './diagnostics.js';
import type { CliDiagnostic } from './diagnostics.js';

/** One parameter of an API signature in `nexus3d-api.json`. */
export interface ApiParameter {
  readonly name: string;
  readonly type: string;
  readonly optional: boolean;
  readonly rest: boolean;
  readonly summary?: string;
}

/** One type parameter of an API signature or declaration. */
export interface ApiTypeParameter {
  readonly name: string;
  readonly constraint?: string;
}

/** One call signature in `nexus3d-api.json`. */
export interface ApiSignature {
  readonly typeParameters?: readonly ApiTypeParameter[];
  readonly parameters: readonly ApiParameter[];
  readonly returns: { readonly type: string };
}

/** One public member of an exported class or interface. */
export interface ApiMember {
  readonly name: string;
  readonly kind: string;
  readonly type?: string;
  readonly readonly?: boolean;
  readonly optional?: boolean;
  readonly summary?: string;
  readonly deprecated?: boolean;
  readonly experimental?: boolean;
  readonly signatures?: readonly ApiSignature[];
}

/** One public export entry in `nexus3d-api.json`. */
export interface ApiExport {
  readonly name: string;
  readonly kind: string;
  readonly entryPoint: string;
  readonly summary: string;
  readonly deprecated: boolean;
  readonly experimental: boolean;
  readonly source: string | null;
  readonly type?: string;
  readonly extends?: readonly string[];
  readonly typeParameters?: readonly ApiTypeParameter[];
  readonly constructors?: readonly ApiSignature[];
  readonly members?: readonly ApiMember[];
  readonly signatures?: readonly ApiSignature[];
}

/** One package entry point in `nexus3d-api.json`. */
export interface ApiEntryPoint {
  readonly name: string;
  readonly subpath: string;
  readonly types: string | null;
  readonly import: string | null;
  readonly source: string;
  readonly requiredDependencies: readonly string[];
  readonly optionalDependencies: readonly string[];
  readonly renderingBackends: readonly string[];
  readonly exportCount: number;
}

/** Compatibility metadata in `nexus3d-api.json`. */
export interface ApiCompatibility {
  readonly moduleFormat: string;
  readonly node: string | null;
  readonly renderingBackends: readonly string[];
  readonly backendFallback: string;
  readonly peerDependencies: Readonly<Record<string, string>>;
  readonly optionalPeerDependencies: Readonly<Record<string, string>>;
}

/** Dependency metadata in `nexus3d-api.json`. */
export interface ApiDependencies {
  readonly required: readonly string[];
  readonly optional: readonly string[];
  readonly types: Readonly<Record<string, string>>;
}

/** Machine-readable API metadata generated from the TypeScript source. */
export interface ApiMetadata {
  readonly schemaVersion: string;
  readonly generatedFrom: readonly string[];
  readonly package: {
    readonly name: string;
    readonly version: string;
    readonly type: string;
    readonly license: string;
  };
  readonly compatibility: ApiCompatibility;
  readonly dependencies: ApiDependencies;
  readonly entryPoints: readonly ApiEntryPoint[];
  readonly deprecated: readonly string[];
  readonly experimental: readonly string[];
  readonly exports: readonly ApiExport[];
}

/** Lookup maps built from API metadata. */
export interface ApiMaps {
  readonly exportsByEntry: ReadonlyMap<string, ReadonlyMap<string, ApiExport>>;
  readonly entryPointsByName: ReadonlyMap<string, ApiEntryPoint>;
  readonly entryPointsBySubpath: ReadonlyMap<string, ApiEntryPoint>;
}

/** Result of loading API metadata. */
export interface LoadedApiMetadata {
  readonly metadata: ApiMetadata | null;
  readonly diagnostics: readonly CliDiagnostic[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((entry) => typeof entry === 'string');
}

function validateMetadataShape(value: unknown): { readonly metadata: ApiMetadata } | { readonly error: string } {
  if (!isRecord(value)) return { error: 'the root value must be an object.' };
  if (value.schemaVersion !== '1.0') {
    return { error: `unsupported schemaVersion ${JSON.stringify(value.schemaVersion)}; expected "1.0".` };
  }
  if (!isStringArray(value.generatedFrom)) return { error: 'generatedFrom must be an array of strings.' };
  if (!isRecord(value.package)) return { error: 'package must be an object.' };
  const pkg = value.package;
  if (pkg.name !== 'nexus3d') return { error: 'package.name must be "nexus3d".' };
  if (typeof pkg.version !== 'string' || typeof pkg.type !== 'string' || typeof pkg.license !== 'string') {
    return { error: 'package.version, package.type, and package.license must be strings.' };
  }
  if (!isRecord(value.compatibility)) return { error: 'compatibility must be an object.' };
  const compatibility = value.compatibility;
  if (
    typeof compatibility.moduleFormat !== 'string' ||
    (compatibility.node !== null && typeof compatibility.node !== 'string') ||
    !isStringArray(compatibility.renderingBackends) ||
    compatibility.renderingBackends.length === 0 ||
    typeof compatibility.backendFallback !== 'string' ||
    !isStringRecord(compatibility.peerDependencies) ||
    !isStringRecord(compatibility.optionalPeerDependencies)
  ) {
    return { error: 'compatibility has missing or invalid fields.' };
  }
  if (!isRecord(value.dependencies)) return { error: 'dependencies must be an object.' };
  const dependencies = value.dependencies;
  if (
    !isStringArray(dependencies.required) ||
    !isStringArray(dependencies.optional) ||
    !isStringRecord(dependencies.types)
  ) {
    return { error: 'dependencies has missing or invalid fields.' };
  }
  if (!Array.isArray(value.entryPoints) || value.entryPoints.length === 0) {
    return { error: 'entryPoints must be a non-empty array.' };
  }
  for (const [index, entry] of value.entryPoints.entries()) {
    if (!isRecord(entry)) return { error: `entryPoints[${String(index)}] must be an object.` };
    if (
      typeof entry.name !== 'string' ||
      typeof entry.subpath !== 'string' ||
      (entry.types !== null && typeof entry.types !== 'string') ||
      (entry.import !== null && typeof entry.import !== 'string') ||
      typeof entry.source !== 'string' ||
      !isStringArray(entry.requiredDependencies) ||
      !isStringArray(entry.optionalDependencies) ||
      !isStringArray(entry.renderingBackends) ||
      typeof entry.exportCount !== 'number'
    ) {
      return { error: `entryPoints[${String(index)}] has missing or invalid fields.` };
    }
  }
  if (!Array.isArray(value.exports)) return { error: 'exports must be an array.' };
  if (!isStringArray(value.deprecated) || !isStringArray(value.experimental)) {
    return { error: 'deprecated and experimental must be arrays of strings.' };
  }
  const names = new Set<string>();
  for (const [index, entry] of value.exports.entries()) {
    if (!isRecord(entry)) return { error: `exports[${String(index)}] must be an object.` };
    if (
      typeof entry.name !== 'string' ||
      entry.name.length === 0 ||
      typeof entry.kind !== 'string' ||
      typeof entry.entryPoint !== 'string' ||
      typeof entry.summary !== 'string' ||
      typeof entry.deprecated !== 'boolean' ||
      typeof entry.experimental !== 'boolean' ||
      (entry.source !== null && typeof entry.source !== 'string')
    ) {
      return { error: `exports[${String(index)}] has missing or invalid fields.` };
    }
    if (names.has(entry.name)) return { error: `duplicate export name "${entry.name}".` };
    names.add(entry.name);
  }
  return { metadata: value as unknown as ApiMetadata };
}

/** Loads and validates `nexus3d-api.json`. Never throws for file content. */
export function loadApiMetadata(
  metadataPath: string,
  displayPath: string,
  packageVersion?: string,
): LoadedApiMetadata {
  const diagnostics: CliDiagnostic[] = [];
  if (!existsSync(metadataPath)) {
    diagnostics.push(
      diagnostic('CLI_API_METADATA_MISSING', 'API metadata file nexus3d-api.json is missing.', {
        file: displayPath,
        hint: 'Run "npm run api:metadata" in the nexus3d package or reinstall nexus3d.',
      }),
    );
    return { metadata: null, diagnostics };
  }
  let text: string;
  try {
    text = readFileSync(metadataPath, 'utf8');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    diagnostics.push(
      diagnostic('CLI_API_METADATA_INVALID', `Cannot read API metadata: ${message}`, {
        file: displayPath,
        hint: 'Reinstall nexus3d or regenerate nexus3d-api.json with "npm run api:metadata".',
      }),
    );
    return { metadata: null, diagnostics };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    diagnostics.push(
      diagnostic('CLI_API_METADATA_INVALID', `API metadata is not valid JSON: ${message}`, {
        file: displayPath,
        hint: 'Reinstall nexus3d or regenerate nexus3d-api.json with "npm run api:metadata".',
      }),
    );
    return { metadata: null, diagnostics };
  }
  const shape = validateMetadataShape(parsed);
  if ('error' in shape) {
    diagnostics.push(
      diagnostic('CLI_API_METADATA_INVALID', `API metadata is invalid: ${shape.error}`, {
        file: displayPath,
        hint: 'Reinstall nexus3d or regenerate nexus3d-api.json with "npm run api:metadata".',
      }),
    );
    return { metadata: null, diagnostics };
  }
  if (packageVersion !== undefined && shape.metadata.package.version !== packageVersion) {
    diagnostics.push(
      diagnostic(
        'CLI_API_METADATA_VERSION',
        `API metadata version "${shape.metadata.package.version}" does not match nexus3d package version "${packageVersion}".`,
        {
          file: displayPath,
          hint: 'Reinstall nexus3d or regenerate nexus3d-api.json with "npm run api:metadata".',
        },
      ),
    );
  }
  return { metadata: shape.metadata, diagnostics };
}

/** Builds lookup maps for exports and entry points. */
export function buildApiMaps(metadata: ApiMetadata): ApiMaps {
  const exportsByEntry = new Map<string, Map<string, ApiExport>>();
  const entryPointsByName = new Map<string, ApiEntryPoint>();
  const entryPointsBySubpath = new Map<string, ApiEntryPoint>();
  for (const entryPoint of metadata.entryPoints) {
    exportsByEntry.set(entryPoint.name, new Map());
    entryPointsByName.set(entryPoint.name, entryPoint);
    entryPointsBySubpath.set(entryPoint.subpath, entryPoint);
  }
  for (const entry of metadata.exports) {
    let map = exportsByEntry.get(entry.entryPoint);
    if (map === undefined) {
      map = new Map();
      exportsByEntry.set(entry.entryPoint, map);
    }
    map.set(entry.name, entry);
  }
  return { exportsByEntry, entryPointsByName, entryPointsBySubpath };
}

/** Static capability catalog derived from the same constants as the runtime API. */
export interface ApiCapabilitySummary {
  readonly renderingBackends: readonly string[];
  readonly entryPoints: readonly {
    readonly name: string;
    readonly subpath: string;
    readonly requiredDependencies: readonly string[];
    readonly optionalDependencies: readonly string[];
    readonly exportCount: number;
  }[];
  readonly materialTypes: readonly string[];
  readonly materialPresets: readonly string[];
  readonly materialPresetCatalog: readonly {
    readonly preset: string;
    readonly name: string;
    readonly description: string;
    readonly type: string;
    readonly tags: readonly string[];
  }[];
  readonly customMaterialTypes: readonly string[];
  readonly lightingPresets: readonly {
    readonly id: string;
    readonly name: string;
    readonly description: string;
    readonly tags: readonly string[];
  }[];
  readonly environmentPresets: readonly string[];
  readonly proceduralTextureTypes: readonly string[];
  readonly textureWrapModes: readonly string[];
  readonly maxProceduralTextureSize: number;
  readonly qualityPresets: readonly string[];
}

/** Builds the static capability summary shown by `nexus3d inspect api`. */
export function apiCapabilitySummary(metadata: ApiMetadata): ApiCapabilitySummary {
  return {
    renderingBackends: metadata.compatibility.renderingBackends.slice(),
    entryPoints: metadata.entryPoints.map((entryPoint) => ({
      name: entryPoint.name,
      subpath: entryPoint.subpath,
      requiredDependencies: entryPoint.requiredDependencies.slice(),
      optionalDependencies: entryPoint.optionalDependencies.slice(),
      exportCount: entryPoint.exportCount,
    })),
    materialTypes: MATERIAL_TYPES.slice(),
    materialPresets: MATERIAL_PRESETS.slice(),
    materialPresetCatalog: MATERIAL_PRESET_CATALOG.map((preset) => ({
      preset: preset.preset,
      name: preset.name,
      description: preset.description,
      type: preset.type,
      tags: preset.tags.slice(),
    })),
    customMaterialTypes: SUPPORTED_CUSTOM_MATERIAL_TYPES.slice(),
    lightingPresets: LIGHTING_PRESETS.map((preset) => ({
      id: preset.id,
      name: preset.name,
      description: preset.description,
      tags: preset.tags.slice(),
    })),
    environmentPresets: ENVIRONMENT_PRESET_NAMES.slice(),
    proceduralTextureTypes: PROCEDURAL_TEXTURE_TYPES.slice(),
    textureWrapModes: TEXTURE_WRAPS.slice(),
    maxProceduralTextureSize: MAX_PROCEDURAL_TEXTURE_SIZE,
    qualityPresets: QUALITY_PRESET_NAMES.slice(),
  };
}
