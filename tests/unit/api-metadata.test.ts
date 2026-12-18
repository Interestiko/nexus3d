import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

interface MetadataParameter {
  readonly name: string;
  readonly type: string;
  readonly optional: boolean;
  readonly rest: boolean;
}

interface MetadataSignature {
  readonly typeParameters?: readonly { readonly name: string; readonly constraint?: string }[];
  readonly parameters: readonly MetadataParameter[];
  readonly returns: { readonly type: string };
}

interface MetadataMember {
  readonly name: string;
  readonly kind: string;
  readonly type?: string;
  readonly readonly?: boolean;
  readonly optional?: boolean;
  readonly summary?: string;
  readonly signatures?: readonly MetadataSignature[];
}

interface MetadataExport {
  readonly name: string;
  readonly kind: string;
  readonly entryPoint: string;
  readonly summary: string;
  readonly deprecated: boolean;
  readonly experimental: boolean;
  readonly source: string | null;
  readonly type?: string;
  readonly extends?: readonly string[];
  readonly typeParameters?: readonly { readonly name: string; readonly constraint?: string }[];
  readonly constructors?: readonly MetadataSignature[];
  readonly members?: readonly MetadataMember[];
  readonly signatures?: readonly MetadataSignature[];
}

interface ApiMetadata {
  readonly schemaVersion: string;
  readonly generatedFrom: readonly string[];
  readonly package: {
    readonly name: string;
    readonly version: string;
    readonly type: string;
    readonly license: string;
  };
  readonly compatibility: {
    readonly moduleFormat: string;
    readonly node: string | null;
    readonly renderingBackends: readonly string[];
    readonly peerDependencies: Readonly<Record<string, string>>;
    readonly optionalPeerDependencies: Readonly<Record<string, string>>;
  };
  readonly dependencies: {
    readonly required: readonly string[];
    readonly optional: readonly string[];
    readonly types: Readonly<Record<string, string>>;
  };
  readonly entryPoints: readonly {
    readonly name: string;
    readonly subpath: string;
    readonly types: string | null;
    readonly import: string | null;
    readonly source: string;
    readonly requiredDependencies: readonly string[];
    readonly optionalDependencies: readonly string[];
    readonly renderingBackends: readonly string[];
    readonly exportCount: number;
  }[];
  readonly deprecated: readonly string[];
  readonly experimental: readonly string[];
  readonly exports: readonly MetadataExport[];
}

function read(relPath: string): string {
  return readFileSync(resolve(ROOT, relPath), 'utf8').replace(/\r\n/g, '\n');
}

function publicExports(): Set<string> {
  const names = new Set<string>();
  for (const file of ['src/index.ts', 'src/physics/index.ts']) {
    const text = read(file);
    for (const match of text.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}/g)) {
      for (const raw of (match[1] ?? '').split(',')) {
        const name = raw.trim().replace(/^type\s+/, '');
        if (name.length > 0) names.add(name);
      }
    }
    for (const match of text.matchAll(
      /export\s+(?:async\s+)?(?:function|class|const|interface|type)\s+([A-Za-z_$][\w$]*)/g,
    )) {
      const name = match[1];
      if (name !== undefined) names.add(name);
    }
  }
  return names;
}

function sourceFiles(): Set<string> {
  const files = new Set<string>();
  const walk = (dir: string, prefix: string): void => {
    for (const entry of readdirSync(resolve(ROOT, dir), { withFileTypes: true })) {
      const rel = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) walk(rel, rel);
      else if (entry.name.endsWith('.ts')) files.add(rel);
    }
  };
  walk('src', 'src');
  return files;
}

const metadata = JSON.parse(read('nexus3d-api.json')) as ApiMetadata;

describe('nexus3d-api.json machine-readable API metadata', () => {
  it('matches the TypeScript source when regenerated', () => {
    const output = execFileSync(
      process.execPath,
      [resolve(ROOT, 'scripts/generate-api-metadata.mjs'), '--check'],
      { cwd: ROOT, encoding: 'utf8', timeout: 60000 },
    );
    expect(output).toContain('nexus3d-api.json matches the public TypeScript API');
  }, 60000);

  it('describes package compatibility, dependencies, and entry points', () => {
    expect(metadata.schemaVersion).toBe('1.0');
    expect(metadata.generatedFrom).toEqual(['src/index.ts', 'src/physics/index.ts']);
    expect(metadata.package).toEqual({
      name: 'nexus3d',
      version: '1.0.0',
      type: 'module',
      license: 'UNLICENSED',
    });
    expect(metadata.compatibility.moduleFormat).toBe('esm');
    expect(metadata.compatibility.renderingBackends).toEqual(['webgpu', 'webgl2']);
    expect(metadata.compatibility.peerDependencies).toEqual({ three: '>=0.187.0 <0.188.0' });
    expect(metadata.compatibility.optionalPeerDependencies).toEqual({
      '@dimforge/rapier3d-compat': '>=0.12.0 <0.13.0',
    });
    expect(metadata.dependencies).toEqual({
      required: ['three'],
      optional: ['@dimforge/rapier3d-compat'],
      types: { '@types/three': '0.187.0' },
    });

    expect(metadata.entryPoints).toHaveLength(2);
    expect(metadata.entryPoints[0]).toMatchObject({
      name: 'nexus3d',
      subpath: '.',
      types: './dist/index.d.ts',
      import: './dist/index.js',
      source: 'src/index.ts',
      requiredDependencies: ['three'],
      optionalDependencies: [],
      renderingBackends: ['webgpu', 'webgl2'],
    });
    expect(metadata.entryPoints[1]).toMatchObject({
      name: 'nexus3d/physics',
      subpath: './physics',
      types: './dist/physics/index.d.ts',
      import: './dist/physics.js',
      source: 'src/physics/index.ts',
      requiredDependencies: ['three', '@dimforge/rapier3d-compat'],
      optionalDependencies: [],
      renderingBackends: ['webgpu', 'webgl2'],
    });
    expect(metadata.entryPoints[0]?.exportCount).toBeGreaterThan(200);
    expect(metadata.entryPoints[0]?.exportCount).toBeLessThan(metadata.exports.length);
    expect(
      (metadata.entryPoints[0]?.exportCount ?? 0) + (metadata.entryPoints[1]?.exportCount ?? 0),
    ).toBe(metadata.exports.length);
  });

  it('lists every public export with summary, source, and flags', () => {
    const expected = publicExports();
    const actual = new Set(metadata.exports.map((entry) => entry.name));
    expect(actual.size).toBe(metadata.exports.length);
    expect([...actual].sort()).toEqual([...expected].sort());
    expect(metadata.deprecated).toEqual([]);
    expect(metadata.experimental).toEqual([]);

    for (const name of [
      'CapabilitiesApi',
      'CapabilitiesSnapshot',
      'Capability',
      'CapabilityStatus',
      'DeviceLimitsSnapshot',
      'DiagnosticCategory',
      'DiagnosticCode',
      'DiagnosticContext',
      'DiagnosticSeverity',
      'DiagnosticSubsystem',
      'DiagnosticsApi',
      'DiagnosticsSnapshot',
      'NexusDiagnostic',
      'diagnoseError',
    ]) {
      expect(actual.has(name), name).toBe(true);
    }

    const files = sourceFiles();
    const rawMetadata = read('nexus3d-api.json');
    expect(rawMetadata).toContain('"source": "src/createNexus.ts"');
    expect(rawMetadata).toContain('"source": "src/Nexus.ts"');
    for (const entry of metadata.exports) {
      expect(entry.summary.length, entry.name).toBeGreaterThan(7);
      expect(entry.source, entry.name).toMatch(/^src\/.+\.ts$/);
      expect(files.has(entry.source ?? ''), `${entry.name} source ${String(entry.source)}`).toBe(true);
      expect(entry.deprecated, entry.name).toBe(false);
      expect(entry.experimental, entry.name).toBe(false);
      expect(['nexus3d', 'nexus3d/physics'], entry.name).toContain(entry.entryPoint);
      expect(['class', 'interface', 'function', 'type', 'const'], entry.name).toContain(
        entry.kind,
      );
      if (entry.entryPoint === 'nexus3d/physics') {
        expect(entry.source, entry.name).toMatch(/^src\/physics\//);
      }
      for (const member of entry.members ?? []) {
        expect(member.summary?.length ?? 0, `${entry.name}.${member.name} summary`).toBeGreaterThan(3);
      }
    }
  });

  it('captures classes, constructors, members, generics, functions, and aliases', () => {
    const byName = new Map(metadata.exports.map((entry) => [entry.name, entry]));

    const lightingPresets = byName.get('LIGHTING_PRESETS');
    expect(lightingPresets).toMatchObject({ kind: 'const' });
    expect(lightingPresets?.type).toContain('readonly LightingPresetInfo[]');

    const nexusError = byName.get('NexusError');
    expect(nexusError?.kind).toBe('class');
    expect(nexusError?.extends).toEqual(['Error']);
    expect(nexusError?.constructors).toHaveLength(1);
    expect(nexusError?.constructors?.[0]?.parameters.map((param) => param.name)).toEqual([
      'code',
      'message',
      'options',
    ]);
    expect(nexusError?.constructors?.[0]?.parameters[2]?.optional).toBe(true);
    const errorMembers = new Map((nexusError?.members ?? []).map((member) => [member.name, member]));
    expect(errorMembers.get('code')).toMatchObject({ kind: 'property', readonly: true });
    expect(errorMembers.get('toJSON')).toMatchObject({ kind: 'method' });
    expect(errorMembers.has('stack')).toBe(false);
    expect(errorMembers.has('name')).toBe(false);

    const nexus = byName.get('Nexus');
    expect(nexus?.constructors).toEqual([]);
    const nexusMembers = new Map((nexus?.members ?? []).map((member) => [member.name, member]));
    expect(nexusMembers.get('capabilities')).toMatchObject({ kind: 'property', readonly: true });
    expect(nexusMembers.get('diagnostics')).toMatchObject({ kind: 'property', readonly: true });
    expect(nexusMembers.has('renderer')).toBe(false);
    expect(nexusMembers.get('renderFrame')).toMatchObject({ kind: 'method' });
    expect(nexusMembers.get('renderFrame')?.signatures?.[0]?.parameters[0]).toMatchObject({
      name: 'deltaSeconds',
      optional: true,
    });
    expect(nexusMembers.get('on')?.signatures?.[0]?.typeParameters?.[0]?.name).toBe('K');

    const poolOptions = byName.get('PoolOptions');
    expect(poolOptions?.kind).toBe('interface');
    expect(poolOptions?.typeParameters).toEqual([{ name: 'T' }]);
    const poolMembers = new Map((poolOptions?.members ?? []).map((member) => [member.name, member]));
    expect(poolMembers.get('create')).toMatchObject({ kind: 'property', optional: false });

    const errorCode = byName.get('NexusErrorCode');
    expect(errorCode?.kind).toBe('type');
    expect(errorCode?.type).toContain("'ASSET_ABORTED'");
    expect(errorCode?.type).toContain("'INVALID_OPTION'");

    const diagnose = byName.get('diagnoseError');
    expect(diagnose?.kind).toBe('function');
    expect(diagnose?.signatures?.[0]?.parameters.map((param) => param.name)).toEqual([
      'error',
      'context',
    ]);
    expect(diagnose?.signatures?.[0]?.parameters[1]?.optional).toBe(true);
    expect(diagnose?.signatures?.[0]?.returns.type).toBe('NexusDiagnostic');

    const capabilitiesApi = byName.get('CapabilitiesApi');
    expect(capabilitiesApi?.kind).toBe('interface');
    expect(
      capabilitiesApi?.members?.find((member) => member.name === 'snapshot')?.signatures?.[0]?.returns
        .type,
    ).toBe('CapabilitiesSnapshot');
  });
});
