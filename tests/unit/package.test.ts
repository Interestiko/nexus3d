import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

interface PackageManifest {
  readonly name: string;
  readonly version: string;
  readonly type: string;
  readonly main: string;
  readonly module: string;
  readonly types: string;
  readonly exports: Record<string, string | Record<string, string>>;
  readonly bin?: Record<string, string>;
  readonly files: readonly string[];
  readonly keywords?: readonly string[];
  readonly repository?: { readonly type?: string; readonly url?: string };
  readonly homepage?: string;
  readonly bugs?: { readonly url?: string };
  readonly dependencies?: Record<string, string>;
  readonly peerDependencies?: Record<string, string>;
  readonly peerDependenciesMeta?: Record<string, { optional?: boolean }>;
  readonly devDependencies?: Record<string, string>;
  readonly scripts?: Record<string, string>;
  readonly license: string;
}

function readText(relPath: string): string {
  return readFileSync(resolve(ROOT, relPath), 'utf8');
}

const pkg = JSON.parse(readText('package.json')) as PackageManifest;
const lock = JSON.parse(readText('package-lock.json')) as {
  version: string;
  packages: Record<string, { version?: string }>;
};

describe('package release metadata', () => {
  it('uses a semver version that matches the lockfile, docs, and changelog', () => {
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
    const version = pkg.version;
    expect(lock.version).toBe(version);
    expect(lock.packages['']?.version).toBe(version);
    expect(readText('README.md')).toContain(`## What is in version ${version}`);
    expect(readText('docs/API.md')).toContain(`for version ${version}`);
    expect(readText('AI_USAGE.md')).toContain(`Version ${version}.`);
    expect(readText('docs/GAME_INTEGRATION.md')).toContain(`Version ${version}.`);
    expect(readText('docs/LIMITATIONS.md')).toContain(`Version ${version}.`);
    expect(readText('docs/RELEASE.md')).toContain(`Version ${version}`);
    expect(readText('CHANGELOG.md')).toContain(`## ${version} `);
  });

  it('exports both entry points with types, import, and default targets', () => {
    expect(pkg.type).toBe('module');
    const expected = {
      '.': { types: './dist/index.d.ts', import: './dist/index.js' },
      './physics': { types: './dist/physics/index.d.ts', import: './dist/physics.js' },
    } as const;
    for (const key of ['.', './physics'] as const) {
      const entry = pkg.exports[key];
      expect(typeof entry, key).toBe('object');
      if (typeof entry !== 'object') continue;
      expect(entry.types).toBe(expected[key].types);
      expect(entry.import).toBe(expected[key].import);
      expect(entry.default).toBe(expected[key].import);
    }
    expect(pkg.exports['./api.json']).toBe('./nexus3d-api.json');
    expect(pkg.exports['./package.json']).toBe('./package.json');
    expect(pkg.main).toBe('./dist/index.js');
    expect(pkg.module).toBe('./dist/index.js');
    expect(pkg.types).toBe('./dist/index.d.ts');
  });

  it('keeps runtime dependency and optional peer boundaries', () => {
    const deps = pkg.dependencies ?? {};
    const peers = pkg.peerDependencies ?? {};
    expect(deps['@types/three']).toBe('0.187.0');
    expect(deps.three).toBeUndefined();
    expect(deps['@dimforge/rapier3d-compat']).toBeUndefined();
    expect(peers.three).toBe('>=0.187.0 <0.188.0');
    expect(peers['@dimforge/rapier3d-compat']).toBe('>=0.12.0 <0.13.0');
    expect(pkg.peerDependenciesMeta?.['@dimforge/rapier3d-compat']?.optional).toBe(true);
    expect(pkg.devDependencies?.three).toBe('0.187.0');
    expect(pkg.devDependencies?.['@dimforge/rapier3d-compat']).toBe('0.12.0');
    expect(pkg.license).toBe('UNLICENSED');
    expect(readText('README.md')).toContain('All rights reserved.');
  });

  it('builds the library when npm installs the package from Git', () => {
    expect(pkg.scripts?.prepare).toBe('npm run build:lib');
  });

  it('ships the developer CLI bin entry and build configuration', () => {
    expect(pkg.bin?.nexus3d).toBe('./dist/cli.js');
    expect(pkg.scripts?.cli).toBe('node dist/cli.js');
    expect(pkg.scripts?.['build:lib']).toContain('vite build --config vite.cli.config.ts');
    expect(pkg.scripts?.['build:lib']).toContain('vite build --config vite.qa.config.ts');
    expect(existsSync(resolve(ROOT, 'vite.cli.config.ts'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'vite.qa.config.ts'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'src/cli/qa-harness.ts'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'src/cli/main.ts'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'docs/CLI.md'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'docs/QA.md'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'docs/MCP.md'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'docs/SHADERS.md'))).toBe(true);
  });

  it('ships visual regression reference frames and manifests for both backends', () => {
    expect(pkg.files).toContain('qa/references');
    const cases = ['lighting', 'shadows', 'materials', 'colors', 'geometry', 'pipeline'];
    for (const backend of ['webgl2', 'webgpu']) {
      const manifestPath = resolve(ROOT, 'qa', 'references', backend, 'manifest.json');
      expect(existsSync(manifestPath), manifestPath).toBe(true);
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
        schemaVersion?: unknown;
        backend?: unknown;
        viewport?: { width?: unknown; height?: unknown };
        thresholds?: unknown;
        cases?: { caseName?: unknown; file?: unknown; width?: unknown; height?: unknown }[];
      };
      expect(manifest.schemaVersion).toBe('1.0');
      expect(manifest.backend).toBe(backend);
      expect(manifest.viewport).toEqual({ width: 480, height: 360 });
      expect(manifest.thresholds).toEqual({ pixelDifference: 12, maxChangedRatio: 0.03, maxMeanDifference: 3 });
      expect(manifest.cases?.map((visualCase) => visualCase.caseName)).toEqual(cases);
      for (const visualCase of manifest.cases ?? []) {
        expect(visualCase.file).toBe(`${String(visualCase.caseName)}.png`);
        expect(visualCase.width).toBe(480);
        expect(visualCase.height).toBe(360);
        const framePath = resolve(ROOT, 'qa', 'references', backend, String(visualCase.file));
        expect(existsSync(framePath), framePath).toBe(true);
        const bytes = readFileSync(framePath);
        expect(bytes.subarray(1, 4).toString('ascii')).toBe('PNG');
        expect(bytes.readUInt32BE(16)).toBe(480);
        expect(bytes.readUInt32BE(20)).toBe(360);
      }
    }
  });

  it('ships and exposes the generated API metadata', () => {
    expect(pkg.scripts?.['api:metadata']).toBe('node scripts/generate-api-metadata.mjs');
    expect(pkg.scripts?.['api:metadata:check']).toBe(
      'node scripts/generate-api-metadata.mjs --check',
    );
    expect(pkg.files).toContain('nexus3d-api.json');
    const metadata = JSON.parse(readText('nexus3d-api.json')) as { exports?: unknown[] };
    expect(metadata.exports?.length).toBeGreaterThan(200);
    expect(existsSync(resolve(ROOT, 'scripts/generate-api-metadata.mjs'))).toBe(true);
  });

  it('ships the GitHub sync helper, hook template, and agent instructions', () => {
    expect(pkg.scripts?.['github:setup']).toBe('node scripts/setup-github.mjs');
    expect(existsSync(resolve(ROOT, 'scripts/setup-github.mjs'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'scripts/git-hooks/post-commit'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'AGENTS.md'))).toBe(true);
  });

  it('ships the AI documentation, agent instructions, and GitHub package metadata', () => {
    expect(pkg.repository).toEqual({ type: 'git', url: 'git+https://github.com/Interestiko/nexus3d.git' });
    expect(pkg.homepage).toBe('https://github.com/Interestiko/nexus3d#readme');
    expect(pkg.bugs?.url).toBe('https://github.com/Interestiko/nexus3d/issues');
    expect(pkg.keywords).toContain('ai-agents');
    expect(pkg.keywords).toContain('mcp');
    expect(pkg.files).toContain('AGENTS.md');
    const aiDocs = [
      'docs/ai/AI_GUIDE.md',
      'docs/ai/AI_RULES.md',
      'docs/ai/AI_WORKFLOW.md',
      'docs/ai/API_EXAMPLES.md',
      'docs/ai/PROJECT_INTEGRATION.md',
      'docs/ai/SCENE_FORMAT.md',
      'docs/ai/DIAGNOSTICS.md',
      'docs/ai/PERFORMANCE_GUIDE.md',
      'docs/ai/MCP_INTEGRATION.md',
    ];
    const agents = readText('AGENTS.md');
    for (const doc of aiDocs) {
      expect(existsSync(resolve(ROOT, doc)), doc).toBe(true);
      expect(agents, doc).toContain(doc);
    }
    expect(existsSync(resolve(ROOT, 'docs/examples/ai-workflow.ts'))).toBe(true);
    for (const file of ['README.md', 'AI_USAGE.md', 'docs/GAME_INTEGRATION.md']) {
      expect(readText(file), file).toContain('https://github.com/Interestiko/nexus3d');
      expect(readText(file), file).not.toContain('<your-github-user>');
    }
  });

  it('packs the engine, documentation, and license manifest', () => {
    for (const entry of ['dist', 'qa/references', 'docs', 'demo/showcase-assets/LICENSES.md', 'README.md', 'AI_USAGE.md', 'CHANGELOG.md', 'AGENTS.md']) {
      expect(pkg.files).toContain(entry);
    }
    for (const doc of [
      'docs/CLI.md',
      'docs/QA.md',
      'docs/MCP.md',
      'docs/SHADERS.md',
      'docs/examples/mcp-client.ts',
      'docs/GAME_INTEGRATION.md',
      'docs/LIMITATIONS.md',
      'docs/RELEASE.md',
      'docs/examples/game-shell.ts',
      'docs/examples/ai-workflow.ts',
      'docs/SHOWCASE.md',
      'docs/ai/AI_GUIDE.md',
      'docs/ai/AI_RULES.md',
      'docs/ai/AI_WORKFLOW.md',
      'docs/ai/API_EXAMPLES.md',
      'docs/ai/PROJECT_INTEGRATION.md',
      'docs/ai/SCENE_FORMAT.md',
      'docs/ai/DIAGNOSTICS.md',
      'docs/ai/PERFORMANCE_GUIDE.md',
      'docs/ai/MCP_INTEGRATION.md',
      'demo/showcase-assets/LICENSES.md',
    ]) {
      expect(existsSync(resolve(ROOT, doc)), doc).toBe(true);
    }
  });
});
