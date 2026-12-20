// Clean-project install gate for the packaged Nexus3D tarball.
// Usage: npm run test:install  (runs build:lib, then this script)
// Packs the project and its runtime peers into local tarballs, installs them offline into two
// fresh temporary projects (core only and core plus physics) with no reference to this workspace,
// checks the packed manifest, typechecks with NodeNext and Bundler under strict settings, builds
// both apps, scans the bundles for Rapier code, checks Node ESM imports, serves the builds, and
// renders both in Chrome on WebGPU auto and WebGL2.
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const isWindows = process.platform === 'win32';
const REQUIRED_FILES = [
  'dist/index.js',
  'dist/index.d.ts',
  'dist/cli.js',
  'dist/benchmark-harness.js',
  'dist/qa-harness.js',
  'dist/physics.js',
  'dist/physics/index.d.ts',
  'docs/CLI.md',
  'docs/QA.md',
  'docs/MCP.md',
  'docs/SHADERS.md',
  'docs/examples/mcp-client.ts',
  'qa/references/webgl2/manifest.json',
  'qa/references/webgpu/manifest.json',
  'README.md',
  'CHANGELOG.md',
  'AI_USAGE.md',
  'docs/SHOWCASE.md',
  'docs/GAME_INTEGRATION.md',
  'docs/LIMITATIONS.md',
  'docs/RELEASE.md',
  'docs/examples/game-shell.ts',
  'docs/examples/ai-workflow.ts',
  'docs/ai/AI_GUIDE.md',
  'docs/ai/AI_RULES.md',
  'docs/ai/AI_WORKFLOW.md',
  'docs/ai/API_EXAMPLES.md',
  'docs/ai/PROJECT_INTEGRATION.md',
  'docs/ai/SCENE_FORMAT.md',
  'docs/ai/DIAGNOSTICS.md',
  'docs/ai/PERFORMANCE_GUIDE.md',
  'docs/ai/MCP_INTEGRATION.md',
  'AGENTS.md',
  'nexus3d-api.json',
  'demo/showcase-assets/LICENSES.md',
];

function fail(message) {
  throw new Error(message);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    fail(
      `Command failed (${String(result.status)}): ${command} ${args.join(' ')}\n${result.stdout ?? ''}\n${result.stderr ?? ''}`,
    );
  }
  return result.stdout ?? '';
}

function quoteArg(value) {
  return /[\s"]/u.test(value) ? `"${value.replaceAll('"', '\\"')}"` : value;
}

function npm(args, cwd) {
  if (isWindows) {
    // Pass one command string instead of args with shell: true (npm is npm.cmd on Windows).
    return run(['npm.cmd', ...args.map(quoteArg)].join(' '), [], { cwd, shell: true });
  }
  return run('npm', args, { cwd });
}

function imageStats(buffer) {
  const png = PNG.sync.read(buffer);
  const total = png.width * png.height;
  let sum = 0;
  let sumSquares = 0;
  for (let index = 0; index < total; index += 1) {
    const offset = index * 4;
    const luma =
      0.2126 * png.data[offset] + 0.7152 * png.data[offset + 1] + 0.0722 * png.data[offset + 2];
    sum += luma;
    sumSquares += luma * luma;
  }
  const mean = sum / total;
  return {
    width: png.width,
    height: png.height,
    mean,
    sd: Math.sqrt(Math.max(0, sumSquares / total - mean * mean)),
  };
}

function readBundleText(distDir) {
  let text = '';
  const walk = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const full = join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js') || entry.name.endsWith('.html')) {
        text += readFileSync(full, 'utf8');
      }
    }
  };
  walk(distDir);
  return text;
}

function assertPackedManifest(manifest) {
  const deps = manifest.dependencies ?? {};
  const peers = manifest.peerDependencies ?? {};
  const exports = manifest.exports ?? {};
  if (manifest.name !== 'nexus3d') fail(`Packed name is ${String(manifest.name)}.`);
  if (manifest.version !== pkg.version) {
    fail(`Packed version ${String(manifest.version)} does not match package version ${pkg.version}.`);
  }
  if (deps['@types/three'] !== '0.187.0') {
    fail(`Packed dependencies must contain @types/three 0.187.0, got ${String(deps['@types/three'])}.`);
  }
  if (deps.three !== undefined || deps['@dimforge/rapier3d-compat'] !== undefined) {
    fail('Packed regular dependencies must not contain three or Rapier.');
  }
  if (peers.three !== '>=0.187.0 <0.188.0') {
    fail(`Packed peer three is ${String(peers.three)}.`);
  }
  if (peers['@dimforge/rapier3d-compat'] !== '>=0.12.0 <0.13.0') {
    fail('Packed optional Rapier peer range is missing.');
  }
  if (manifest.peerDependenciesMeta?.['@dimforge/rapier3d-compat']?.optional !== true) {
    fail('Packed Rapier peer must be optional.');
  }
  for (const key of ['.', './physics']) {
    const entry = exports[key];
    if (typeof entry !== 'object' || entry === null) fail(`Packed exports ${key} is missing.`);
    if (typeof entry.types !== 'string' || typeof entry.import !== 'string') {
      fail(`Packed exports ${key} needs types and import conditions.`);
    }
    if (entry.default !== entry.import) {
      fail(`Packed exports ${key} default condition must match import.`);
    }
  }
  if (exports['./api.json'] !== './nexus3d-api.json') {
    fail('Packed exports must include ./api.json pointing to ./nexus3d-api.json.');
  }
  if (exports['./package.json'] !== './package.json') {
    fail('Packed exports must include ./package.json.');
  }
  if (manifest.bin?.nexus3d !== './dist/cli.js') {
    fail(`Packed bin.nexus3d must be ./dist/cli.js, got ${String(manifest.bin?.nexus3d)}.`);
  }
  if (manifest.repository?.url !== 'git+https://github.com/Interestiko/nexus3d.git') {
    fail(`Packed repository URL is ${String(manifest.repository?.url)}.`);
  }
  if (manifest.homepage !== 'https://github.com/Interestiko/nexus3d#readme') {
    fail(`Packed homepage is ${String(manifest.homepage)}.`);
  }
  if (manifest.bugs?.url !== 'https://github.com/Interestiko/nexus3d/issues') {
    fail(`Packed bugs URL is ${String(manifest.bugs?.url)}.`);
  }
  if (!Array.isArray(manifest.files) || !manifest.files.includes('AGENTS.md') || !manifest.files.includes('docs')) {
    fail('Packed files must include AGENTS.md and docs.');
  }
}

function runCliJson(appDir, cliPath, args) {
  const output = run(process.execPath, [cliPath, ...args], { cwd: appDir });
  let payload;
  try {
    payload = JSON.parse(output);
  } catch (error) {
    fail(`CLI ${args.join(' ')} did not print valid JSON: ${String(error)}\n${output}`);
  }
  if (payload.ok !== true || payload.exitCode !== 0) {
    fail(`CLI ${args.join(' ')} failed: ${JSON.stringify(payload)}`);
  }
  return payload;
}

function runCliBinJson(appDir, binPath, args) {
  const result = spawnSync(`${quoteArg(binPath)} ${args.map(quoteArg).join(' ')}`, [], {
    cwd: appDir,
    encoding: 'utf8',
    shell: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    fail(
      `Installed CLI bin ${binPath} failed (${String(result.status)}):\n${result.stdout ?? ''}\n${result.stderr ?? ''}`,
    );
  }
  let payload;
  try {
    payload = JSON.parse(result.stdout ?? '');
  } catch (error) {
    fail(`Installed CLI bin ${binPath} did not print valid JSON: ${String(error)}\n${result.stdout ?? ''}`);
  }
  if (payload.ok !== true || payload.exitCode !== 0) {
    fail(`Installed CLI bin ${binPath} failed: ${JSON.stringify(payload)}`);
  }
  return payload;
}

const APP_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" href="data:," />
    <title>Nexus3D clean install check</title>
    <style>
      html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: #05070b; }
      #stage { display: block; width: 100vw; height: 100vh; }
    </style>
  </head>
  <body>
    <canvas id="stage"></canvas>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
`;

const CORE_APP_SOURCE = `import { createNexus } from 'nexus3d';

interface InstallCheckHandle {
  nx: Awaited<ReturnType<typeof createNexus>>;
  backend: string;
  ready: boolean;
  dispose(): Promise<void>;
}

declare global {
  interface Window {
    __installCheck?: InstallCheckHandle;
    __installCheckError?: string;
  }
}

async function start(): Promise<void> {
  const canvas = document.getElementById('stage');
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Missing #stage canvas');
  const params = new URLSearchParams(window.location.search);
  const backend = params.get('backend') === 'webgl2' ? 'webgl2' : 'auto';
  const nx = await createNexus({ canvas, backend, pixelRatio: 1 });
  const scene = nx.scenes.create({ name: 'Clean install demo', background: '#0d1524' });
  scene.cameras.add({
    name: 'Camera',
    position: [2.6, 1.9, 3.2],
    lookAt: [0, 0.6, 0],
    fov: 50,
  });
  scene.lights.add({
    type: 'directional',
    name: 'Key light',
    color: '#fff1dc',
    intensity: 2.4,
    position: [3, 5, 4],
    target: [0, 0.5, 0],
    castShadow: true,
  });
  scene.lights.add({
    type: 'hemisphere',
    name: 'Fill light',
    skyColor: '#bcd7ff',
    groundColor: '#1a2233',
    intensity: 0.5,
  });
  const material = nx.materials.create({
    name: 'Glow cube',
    color: '#ffb347',
    roughness: 0.35,
    metalness: 0.45,
  });
  scene.objects.add({
    name: 'Box',
    geometry: { type: 'box', width: 1.2, height: 1.2, depth: 1.2 },
    material,
    position: [0, 0.6, 0],
    rotation: [0, 28, 0],
  });
  const floorMaterial = nx.materials.create({
    name: 'Floor',
    color: '#26364f',
    roughness: 0.75,
    metalness: 0.1,
  });
  scene.objects.add({
    name: 'Floor',
    geometry: { type: 'plane', width: 6, height: 6 },
    material: floorMaterial,
    position: [0, 0, 0],
    rotation: [-90, 0, 0],
    castShadow: false,
  });
  nx.start();
  let disposed = false;
  window.__installCheck = {
    nx,
    backend: nx.backend,
    ready: true,
    async dispose() {
      if (disposed) return;
      disposed = true;
      await nx.dispose();
    },
  };
}

void start().catch((error: unknown) => {
  window.__installCheckError = error instanceof Error ? error.message : String(error);
  console.error(error);
});
`;

const PHYSICS_APP_SOURCE = `import { createNexus } from 'nexus3d';
import { createPhysics } from 'nexus3d/physics';
import type { NexusPhysicsBody, PhysicsWorldApi } from 'nexus3d/physics';

interface PhysicsCheckHandle {
  nx: Awaited<ReturnType<typeof createNexus>>;
  physics: PhysicsWorldApi;
  ball: NexusPhysicsBody;
  backend: string;
  ready: boolean;
  startY: number;
  dispose(): Promise<void>;
}

declare global {
  interface Window {
    __installPhysicsCheck?: PhysicsCheckHandle;
    __installPhysicsCheckError?: string;
  }
}

async function start(): Promise<void> {
  const canvas = document.getElementById('stage');
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Missing #stage canvas');
  const params = new URLSearchParams(window.location.search);
  const backend = params.get('backend') === 'webgl2' ? 'webgl2' : 'auto';
  const nx = await createNexus({ canvas, backend, pixelRatio: 1 });
  const scene = nx.scenes.create({ name: 'Clean install physics demo', background: '#0d1524' });
  scene.cameras.add({
    name: 'Camera',
    position: [0, 3.2, 5.6],
    lookAt: [0, 0.9, 0],
    fov: 50,
  });
  scene.lights.add({
    type: 'directional',
    name: 'Key light',
    color: '#fff1dc',
    intensity: 2.4,
    position: [3, 6, 4],
    target: [0, 0.5, 0],
    castShadow: true,
  });
  scene.lights.add({
    type: 'hemisphere',
    name: 'Fill light',
    skyColor: '#bcd7ff',
    groundColor: '#1a2233',
    intensity: 0.5,
  });
  scene.objects.add({
    name: 'Floor',
    geometry: { type: 'plane', width: 10, height: 10 },
    material: { color: '#26364f', roughness: 0.8, metalness: 0.1 },
    rotation: [-90, 0, 0],
    castShadow: false,
  });
  const ballObject = scene.objects.add({
    name: 'Ball',
    geometry: { type: 'sphere', radius: 0.5 },
    material: { color: '#ffb347', roughness: 0.35, metalness: 0.4 },
    position: [0, 3, 0],
  });
  const physics = await createPhysics({
    nexus: nx,
    autoUpdate: false,
    fixedStep: 1 / 60,
    maxSubSteps: 8,
    interpolation: true,
  });
  const ground = physics.addBody({ name: 'Ground', type: 'fixed', position: [0, -0.25, 0] });
  ground.addCollider({ name: 'Ground', shape: { type: 'box', halfExtents: [5, 0.25, 5] } });
  const ball = physics.addBody({
    name: 'Ball body',
    type: 'dynamic',
    position: [0, 3, 0],
    target: ballObject,
    ccd: true,
  });
  ball.addCollider({ name: 'Ball body', shape: { type: 'sphere', radius: 0.5 }, restitution: 0.35 });
  nx.on('frame', ({ delta }) => {
    physics.update(delta);
  });
  nx.start();
  const startY = ball.position[1];
  let disposed = false;
  window.__installPhysicsCheck = {
    nx,
    physics,
    ball,
    backend: nx.backend,
    ready: true,
    startY,
    async dispose() {
      if (disposed) return;
      disposed = true;
      nx.stop();
      physics.dispose();
      await nx.dispose();
    },
  };
}

void start().catch((error: unknown) => {
  window.__installPhysicsCheckError = error instanceof Error ? error.message : String(error);
  console.error(error);
});
`;

const CORE_TSCONFIG = {
  compilerOptions: {
    target: 'ES2022',
    module: 'NodeNext',
    moduleResolution: 'NodeNext',
    lib: ['ES2022', 'DOM', 'DOM.Iterable'],
    strict: true,
    noEmit: true,
    skipLibCheck: false,
    noUncheckedIndexedAccess: true,
    verbatimModuleSyntax: true,
    types: [],
  },
  include: ['src'],
};

const PHYSICS_TSCONFIG = {
  compilerOptions: {
    target: 'ES2022',
    module: 'ESNext',
    moduleResolution: 'Bundler',
    lib: ['ES2022', 'DOM', 'DOM.Iterable'],
    strict: true,
    noEmit: true,
    skipLibCheck: false,
    noUncheckedIndexedAccess: true,
    isolatedModules: true,
    types: [],
  },
  include: ['src'],
};

const APP_VITE_CONFIG = `export default {
  base: './',
  build: { target: 'es2022', outDir: 'dist', emptyOutDir: true },
};
`;

const CORE_IMPORT_CHECK = `const core = await import('nexus3d');
for (const name of ['createNexus', 'isNexusError', 'NexusError']) {
  if (typeof core[name] !== 'function') throw new Error(\`nexus3d export \${name} is missing\`);
}
`;

const PHYSICS_IMPORT_CHECK = `const core = await import('nexus3d');
const physics = await import('nexus3d/physics');
if (typeof core.createNexus !== 'function') throw new Error('nexus3d core export is missing');
if (typeof physics.createPhysics !== 'function') throw new Error('nexus3d/physics export is missing');
`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

function createStaticServer(distDir) {
  const distPrefix = normalize(distDir) + sep;
  const server = createServer((request, response) => {
    const rawPath = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname);
    if (rawPath === '/favicon.ico') {
      response.writeHead(204);
      response.end();
      return;
    }
    const relative = rawPath === '/' ? 'index.html' : rawPath.replace(/^\/+/, '');
    const file = normalize(join(distDir, relative));
    if (file !== normalize(distDir) && !file.startsWith(distPrefix)) {
      response.writeHead(403);
      response.end('Forbidden');
      return;
    }
    if (!existsSync(file)) {
      response.writeHead(404);
      response.end('Not found');
      return;
    }
    response.writeHead(200, {
      'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    response.end(readFileSync(file));
  });
  return new Promise((resolveServer, rejectServer) => {
    server.on('error', rejectServer);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      if (port === 0) {
        rejectServer(new Error('Could not bind the clean-project static server.'));
        return;
      }
      resolveServer({ server, port });
    });
  });
}

async function main() {
  for (const rel of ['dist/index.js', 'dist/index.d.ts', 'dist/physics.js']) {
    if (!existsSync(join(ROOT, rel))) {
      fail(`Missing ${rel}. Run "npm run build:lib" first.`);
    }
  }
  const viteBin = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const tscBin = join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
  for (const bin of [viteBin, tscBin]) {
    if (!existsSync(bin)) fail(`Missing toolchain file: ${bin}`);
  }

  const workspace = mkdtempSync(join(tmpdir(), 'nexus3d-install-'));
  const tarballsDir = join(workspace, 'tarballs');
  mkdirSync(tarballsDir, { recursive: true });
  let browser = null;
  const servers = [];

  try {
    const pack = (cwd) => {
      const output = npm(
        ['pack', '--silent', '--ignore-scripts', '--pack-destination', tarballsDir],
        cwd,
      )
        .trim()
        .split(/\r?\n/)
        .filter((line) => line.trim().length > 0);
      const name = output[output.length - 1];
      if (name === undefined || !name.endsWith('.tgz')) {
        fail(`npm pack in ${cwd} did not return a tarball name.`);
      }
      return join(tarballsDir, name);
    };

    const nexusTarball = pack(ROOT);
    if (!nexusTarball.includes(pkg.version)) {
      fail(`Packed tarball ${nexusTarball} does not match package version ${pkg.version}.`);
    }
    const localPackages = [
      'three',
      '@dimforge/rapier3d-compat',
      '@types/three',
      '@tweenjs/tween.js',
      '@types/stats.js',
      '@types/webxr',
      'fflate',
      'meshoptimizer',
    ];
    const dependencies = { nexus3d: `file:${nexusTarball}` };
    for (const name of localPackages) {
      const packageDir = join(ROOT, 'node_modules', ...name.split('/'));
      if (!existsSync(join(packageDir, 'package.json'))) {
        fail(`Missing local dependency ${name} in ${packageDir}.`);
      }
      dependencies[name] = `file:${pack(packageDir)}`;
    }

    const apps = [
      {
        name: 'core',
        projectName: 'nexus3d-clean-core-check',
        dir: join(workspace, 'core-project'),
        source: CORE_APP_SOURCE,
        tsconfig: CORE_TSCONFIG,
        importCheck: CORE_IMPORT_CHECK,
        readyKey: '__installCheck',
        errorKey: '__installCheckError',
        physics: false,
      },
      {
        name: 'physics',
        projectName: 'nexus3d-clean-physics-check',
        dir: join(workspace, 'physics-project'),
        source: PHYSICS_APP_SOURCE,
        tsconfig: PHYSICS_TSCONFIG,
        importCheck: PHYSICS_IMPORT_CHECK,
        readyKey: '__installPhysicsCheck',
        errorKey: '__installPhysicsCheckError',
        physics: true,
      },
    ];

    for (const app of apps) {
      mkdirSync(join(app.dir, 'src'), { recursive: true });
      writeFileSync(
        join(app.dir, 'package.json'),
        JSON.stringify(
          {
            name: app.projectName,
            version: '1.0.0',
            private: true,
            type: 'module',
            dependencies,
          },
          null,
          2,
        ),
      );
      writeFileSync(join(app.dir, 'src', 'main.ts'), app.source);
      writeFileSync(join(app.dir, 'index.html'), APP_HTML);
      writeFileSync(join(app.dir, 'tsconfig.json'), JSON.stringify(app.tsconfig, null, 2));
      writeFileSync(join(app.dir, 'vite.config.mjs'), APP_VITE_CONFIG);
      writeFileSync(join(app.dir, 'check-imports.mjs'), app.importCheck);
    }

    // Install each project with the local tarballs only; no registry access is needed.
    for (const app of apps) {
      npm(
        [
          'install',
          '--offline',
          '--ignore-scripts',
          '--no-audit',
          '--no-fund',
          '--no-package-lock',
          '--loglevel=error',
        ],
        app.dir,
      );
    }

    const installedDir = join(apps[0].dir, 'node_modules', 'nexus3d');
    const installedPkg = JSON.parse(readFileSync(join(installedDir, 'package.json'), 'utf8'));
    assertPackedManifest(installedPkg);
    if (!Array.isArray(installedPkg.files) || installedPkg.files.length === 0) {
      fail('Installed package has no files list.');
    }
    for (const rel of REQUIRED_FILES) {
      if (!existsSync(join(installedDir, ...rel.split('/')))) {
        fail(`Installed package is missing ${rel}.`);
      }
    }
    for (const backend of ['webgl2', 'webgpu']) {
      const manifestPath = join(installedDir, 'qa', 'references', backend, 'manifest.json');
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
      if (manifest.backend !== backend || !Array.isArray(manifest.cases)) {
        fail(`Installed visual reference manifest for ${backend} is invalid.`);
      }
      if (manifest.cases.length !== 6) {
        fail(`Installed visual reference manifest for ${backend} has ${String(manifest.cases.length)} cases instead of 6.`);
      }
      for (const visualCase of manifest.cases) {
        const referenceFile = join(installedDir, 'qa', 'references', backend, String(visualCase.file));
        if (!existsSync(referenceFile)) {
          fail(`Installed package is missing visual reference ${backend}/${String(visualCase.file)}.`);
        }
      }
    }
    for (const app of apps) {
      const appPkg = JSON.parse(
        readFileSync(join(app.dir, 'node_modules', 'nexus3d', 'package.json'), 'utf8'),
      );
      if (appPkg.version !== pkg.version) {
        fail(`${app.name} project installed version ${String(appPkg.version)}.`);
      }
    }

    const installedCli = join(installedDir, 'dist', 'cli.js');
    const cliSource = readFileSync(installedCli, 'utf8');
    if (!cliSource.startsWith('#!/usr/bin/env node')) {
      fail('dist/cli.js must start with a Node.js shebang.');
    }
    if (/rapier/i.test(cliSource)) {
      fail('dist/cli.js references Rapier.');
    }
    if (/from\s+["']three["']/.test(cliSource)) {
      fail('dist/cli.js must not statically import three.');
    }
    const staticChunks = [...cliSource.matchAll(/from\s+["'](\.\/[^"']+)["']/g)].map((match) => match[1]);
    for (const staticChunk of staticChunks) {
      const chunkPath = join(installedDir, 'dist', staticChunk.replace(/^\.\//, ''));
      if (!existsSync(chunkPath)) fail(`dist/cli.js imports missing chunk ${staticChunk}.`);
      const chunkSource = readFileSync(chunkPath, 'utf8');
      if (/rapier/i.test(chunkSource)) fail(`CLI static chunk ${staticChunk} references Rapier.`);
      if (/from\s+["']three["']/.test(chunkSource)) {
        fail(`CLI static chunk ${staticChunk} must not statically import three.`);
      }
    }

    for (const app of apps) {
      const doctor = runCliJson(app.dir, installedCli, ['doctor', '--json']);
      if (doctor.summary?.errors !== 0) fail(`${app.name} project doctor reported errors.`);
      const doctorChecks = Array.isArray(doctor.data?.checks) ? doctor.data.checks : [];
      for (const id of ['engine-package', 'api-metadata', 'peer-required-three', 'source-scan']) {
        const check = doctorChecks.find((entry) => entry.id === id);
        if (check?.status !== 'pass') {
          fail(`${app.name} project doctor check ${id} is ${String(check?.status)}.`);
        }
      }
      const apiEntry = app.physics ? 'nexus3d/physics' : 'nexus3d';
      const apiSearch = app.physics ? 'createPhysics' : 'createNexus';
      const api = runCliJson(app.dir, installedCli, [
        'inspect',
        'api',
        '--entry',
        apiEntry,
        '--search',
        apiSearch,
        '--json',
      ]);
      if (!Array.isArray(api.data?.exports) || !api.data.exports.some((entry) => entry.name === apiSearch)) {
        fail(`${app.name} project inspect api did not return ${apiSearch}.`);
      }
      const validated = runCliJson(app.dir, installedCli, ['validate', '--json']);
      if (validated.data?.valid !== true) fail(`${app.name} project validate returned valid=${String(validated.data?.valid)}.`);
      const sceneArgs = ['generate', 'scene', 'scene.json', '--name', 'Install Check', '--json', '--force'];
      const generated = runCliJson(app.dir, installedCli, sceneArgs);
      if (generated.data?.written !== true || generated.data?.file !== 'scene.json') {
        fail(`${app.name} project generate scene did not write scene.json.`);
      }
      if (!existsSync(join(app.dir, 'scene.json'))) {
        fail(`${app.name} project generate scene did not create scene.json.`);
      }
      const sceneValidated = runCliJson(app.dir, installedCli, ['validate', 'scene', 'scene.json', '--json']);
      if (sceneValidated.data?.valid !== true) {
        fail(`${app.name} project validate scene failed for generated scene.json.`);
      }
      const sceneInspected = runCliJson(app.dir, installedCli, ['inspect', 'scene', 'scene.json', '--json']);
      if (sceneInspected.data?.inspection?.name !== 'Install Check') {
        fail(`${app.name} project inspect scene did not return the generated scene.`);
      }
      const binPath = join(app.dir, 'node_modules', '.bin', isWindows ? 'nexus3d.cmd' : 'nexus3d');
      if (!existsSync(binPath)) fail(`${app.name} project has no installed nexus3d bin shim.`);
      const binVersion = runCliBinJson(app.dir, binPath, ['version', '--json']);
      if (binVersion.command !== 'version' || binVersion.data?.version !== pkg.version) {
        fail(`${app.name} project installed bin returned unexpected version output.`);
      }
      const benchmarkList = runCliJson(app.dir, installedCli, ['benchmark', '--list', '--json']);
      if (!Array.isArray(benchmarkList.data?.scenarios) || benchmarkList.data.scenarios.length !== 4) {
        fail(`${app.name} project benchmark --list did not return four scenarios.`);
      }
      const benchmarkUnavailable = spawnSync(
        process.execPath,
        [installedCli, 'benchmark', '--scenario', 'baseline', '--frames', '1', '--warmup', '0', '--json'],
        { cwd: app.dir, encoding: 'utf8' },
      );
      if (benchmarkUnavailable.error) throw benchmarkUnavailable.error;
      if (benchmarkUnavailable.status !== 1) {
        fail(
          `${app.name} project benchmark without Playwright exited ${String(benchmarkUnavailable.status)} instead of 1.\n${benchmarkUnavailable.stdout ?? ''}\n${benchmarkUnavailable.stderr ?? ''}`,
        );
      }
      let benchmarkPayload;
      try {
        benchmarkPayload = JSON.parse(benchmarkUnavailable.stdout ?? '');
      } catch (error) {
        fail(`${app.name} project benchmark failure did not print valid JSON: ${String(error)}`);
      }
      if (
        benchmarkPayload.ok !== false ||
        !Array.isArray(benchmarkPayload.diagnostics) ||
        !benchmarkPayload.diagnostics.some((entry) => entry.code === 'CLI_BENCHMARK_UNAVAILABLE')
      ) {
        fail(`${app.name} project benchmark without Playwright did not report CLI_BENCHMARK_UNAVAILABLE.`);
      }
      const qaList = runCliJson(app.dir, installedCli, ['qa', '--list', '--json']);
      if (!Array.isArray(qaList.data?.suites) || qaList.data.suites.length !== 4) {
        fail(`${app.name} project qa --list did not return four suites.`);
      }
      if (!Array.isArray(qaList.data?.visualCases) || qaList.data.visualCases.length !== 6) {
        fail(`${app.name} project qa --list did not return six visual cases.`);
      }
      const qaUnavailable = spawnSync(
        process.execPath,
        [installedCli, 'qa', '--suite', 'visual', '--backend', 'webgl2', '--json'],
        { cwd: app.dir, encoding: 'utf8' },
      );
      if (qaUnavailable.error) throw qaUnavailable.error;
      if (qaUnavailable.status !== 1) {
        fail(
          `${app.name} project qa without Playwright exited ${String(qaUnavailable.status)} instead of 1.\n${qaUnavailable.stdout ?? ''}\n${qaUnavailable.stderr ?? ''}`,
        );
      }
      let qaPayload;
      try {
        qaPayload = JSON.parse(qaUnavailable.stdout ?? '');
      } catch (error) {
        fail(`${app.name} project qa failure did not print valid JSON: ${String(error)}`);
      }
      if (
        qaPayload.ok !== false ||
        !Array.isArray(qaPayload.diagnostics) ||
        !qaPayload.diagnostics.some((entry) => entry.code === 'CLI_QA_UNAVAILABLE')
      ) {
        fail(`${app.name} project qa without Playwright did not report CLI_QA_UNAVAILABLE.`);
      }
      const qaReportFile = join(app.dir, 'qa-report.json');
      if (!existsSync(qaReportFile)) {
        fail(`${app.name} project qa failure did not write qa-report.json.`);
      }
      const qaReport = JSON.parse(readFileSync(qaReportFile, 'utf8'));
      if (
        qaReport.tool !== 'nexus3d' ||
        qaReport.requestedBackend !== 'webgl2' ||
        !Array.isArray(qaReport.tests) ||
        qaReport.tests.length !== 0 ||
        !Array.isArray(qaReport.diagnostics) ||
        !qaReport.diagnostics.some((entry) => entry.code === 'CLI_QA_UNAVAILABLE')
      ) {
        fail(`${app.name} project qa report file is invalid.`);
      }
      const mcpList = runCliJson(app.dir, installedCli, ['mcp', '--list', '--json']);
      if (
        mcpList.command !== 'mcp' ||
        mcpList.data?.server?.name !== 'nexus3d' ||
        mcpList.data?.server?.version !== pkg.version ||
        mcpList.data?.server?.transport !== 'stdio' ||
        !Array.isArray(mcpList.data?.tools) ||
        mcpList.data.tools.length !== 9 ||
        !mcpList.data.tools.some((tool) => tool.name === 'nexus3d_apply_scene_changes') ||
        !Array.isArray(mcpList.data?.resources) ||
        mcpList.data.resources.length !== 13 ||
        !mcpList.data.resources.some((resource) => resource.uri === 'nexus3d://docs/scene-schema')
      ) {
        fail(`${app.name} project mcp --list returned unexpected data.`);
      }
      const mcpRequests = [
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'install-gate', version: '1.0.0' } },
        },
        { jsonrpc: '2.0', method: 'notifications/initialized' },
        { jsonrpc: '2.0', id: 2, method: 'tools/list' },
        { jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'nexus3d://docs/scene-schema' } },
        { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'nexus3d_validate_scene', arguments: { file: 'scene.json' } } },
        { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nexus3d_get_performance', arguments: { mode: 'catalog' } } },
        {
          jsonrpc: '2.0',
          id: 6,
          method: 'tools/call',
          params: { name: 'nexus3d_get_performance', arguments: { scenario: 'baseline', frames: 1, warmup: 0 } },
        },
        {
          jsonrpc: '2.0',
          id: 7,
          method: 'tools/call',
          params: {
            name: 'nexus3d_apply_scene_changes',
            arguments: { file: 'scene.json', changes: { name: 'MCP Updated' }, write: true },
          },
        },
      ];
      const mcpRun = spawnSync(process.execPath, [installedCli, 'mcp'], {
        cwd: app.dir,
        encoding: 'utf8',
        input: `${mcpRequests.map((request) => JSON.stringify(request)).join('\n')}\n`,
        maxBuffer: 16 * 1024 * 1024,
      });
      if (mcpRun.error) throw mcpRun.error;
      if (mcpRun.status !== 0) {
        fail(
          `${app.name} project mcp exited ${String(mcpRun.status)} instead of 0.\n${mcpRun.stdout ?? ''}\n${mcpRun.stderr ?? ''}`,
        );
      }
      if ((mcpRun.stderr ?? '').trim().length > 0) {
        fail(`${app.name} project mcp wrote to stderr: ${mcpRun.stderr ?? ''}`);
      }
      const mcpLines = (mcpRun.stdout ?? '').split(/\r?\n/u).filter((line) => line.trim().length > 0);
      if (mcpLines.length !== 7) {
        fail(`${app.name} project mcp returned ${String(mcpLines.length)} responses instead of 7.\n${mcpRun.stdout ?? ''}`);
      }
      const mcpResponses = new Map();
      for (const line of mcpLines) {
        let message;
        try {
          message = JSON.parse(line);
        } catch (error) {
          fail(`${app.name} project mcp printed non-JSON output: ${String(error)}\n${line}`);
        }
        if (message.jsonrpc !== '2.0' || typeof message.id !== 'number') {
          fail(`${app.name} project mcp printed an unexpected response: ${line}`);
        }
        mcpResponses.set(message.id, message);
      }
      const mcpInitialize = mcpResponses.get(1);
      if (
        mcpInitialize?.error !== undefined ||
        mcpInitialize?.result?.protocolVersion !== '2025-06-18' ||
        mcpInitialize?.result?.serverInfo?.name !== 'nexus3d' ||
        mcpInitialize?.result?.serverInfo?.version !== pkg.version
      ) {
        fail(`${app.name} project mcp initialize failed: ${JSON.stringify(mcpInitialize ?? null)}`);
      }
      const mcpTools = mcpResponses.get(2);
      if (!Array.isArray(mcpTools?.result?.tools) || mcpTools.result.tools.length !== 9) {
        fail(`${app.name} project mcp tools/list did not return nine tools.`);
      }
      const mcpSchemaResponse = mcpResponses.get(3);
      let mcpSchema;
      try {
        mcpSchema = JSON.parse(mcpSchemaResponse?.result?.contents?.[0]?.text ?? '');
      } catch (error) {
        fail(`${app.name} project mcp scene-schema resource is not valid JSON: ${String(error)}`);
      }
      if (
        mcpSchema?.changeOperations === undefined ||
        !Array.isArray(mcpSchema.geometryTypes) ||
        mcpSchema.templates?.minimal === undefined ||
        !Array.isArray(mcpSchema.materialTextureSlots) ||
        mcpSchema.materialTextureSlots.length !== 21
      ) {
        fail(`${app.name} project mcp scene-schema resource is incomplete.`);
      }
      const mcpValidate = mcpResponses.get(4);
      if (mcpValidate?.result?.isError === true || mcpValidate?.result?.structuredContent?.valid !== true) {
        fail(`${app.name} project mcp validate_scene failed: ${JSON.stringify(mcpValidate ?? null)}`);
      }
      const mcpPerformanceCatalog = mcpResponses.get(5);
      if (
        mcpPerformanceCatalog?.result?.isError === true ||
        mcpPerformanceCatalog?.result?.structuredContent?.ok !== true ||
        mcpPerformanceCatalog?.result?.structuredContent?.scenarios?.length !== 4
      ) {
        fail(`${app.name} project mcp performance catalog failed: ${JSON.stringify(mcpPerformanceCatalog ?? null)}`);
      }
      const mcpPerformanceUnavailable = mcpResponses.get(6);
      if (
        mcpPerformanceUnavailable?.result?.isError !== true ||
        mcpPerformanceUnavailable?.result?.structuredContent?.ok !== false ||
        mcpPerformanceUnavailable?.result?.structuredContent?.error?.code !== 'CLI_BENCHMARK_UNAVAILABLE'
      ) {
        fail(
          `${app.name} project mcp benchmark without Playwright did not report CLI_BENCHMARK_UNAVAILABLE: ${JSON.stringify(mcpPerformanceUnavailable ?? null)}`,
        );
      }
      const mcpApply = mcpResponses.get(7);
      if (
        mcpApply?.result?.isError === true ||
        mcpApply?.result?.structuredContent?.written !== true ||
        mcpApply?.result?.structuredContent?.report?.nameChanged !== true
      ) {
        fail(`${app.name} project mcp apply_scene_changes failed: ${JSON.stringify(mcpApply ?? null)}`);
      }
      const sceneAfterMcp = JSON.parse(readFileSync(join(app.dir, 'scene.json'), 'utf8'));
      if (sceneAfterMcp.name !== 'MCP Updated') {
        fail(`${app.name} project mcp apply_scene_changes did not update scene.json.`);
      }
    }

    for (const app of apps) {
      run(process.execPath, ['check-imports.mjs'], { cwd: app.dir });
      run(process.execPath, [tscBin, '-p', 'tsconfig.json'], { cwd: app.dir });
      run(process.execPath, [viteBin, 'build'], {
        cwd: app.dir,
        env: { ...process.env, NODE_ENV: 'production' },
      });
      const distDir = join(app.dir, 'dist');
      if (!existsSync(join(distDir, 'index.html'))) {
        fail(`${app.name} project build did not produce dist/index.html.`);
      }
      const bundle = readBundleText(distDir);
      if (app.physics) {
        if (!/rapier/i.test(bundle)) {
          fail('Physics app bundle does not contain Rapier code.');
        }
      } else if (/rapier/i.test(bundle)) {
        fail('Core-only app bundle contains Rapier code.');
      }
      const served = await createStaticServer(distDir);
      servers.push(served.server);
      app.port = served.port;
    }

    const coreIndexSource = readFileSync(join(ROOT, 'dist', 'index.js'), 'utf8');
    if (/rapier/i.test(coreIndexSource)) {
      fail('dist/index.js references Rapier.');
    }

    browser = await chromium.launch({
      channel: 'chrome',
      headless: true,
      args: [
        '--enable-unsafe-webgpu',
        '--enable-features=Vulkan',
        '--use-angle=d3d11',
        '--ignore-gpu-blocklist',
      ],
    });

    const checks = [];
    for (const app of apps) {
      for (const query of ['', '?backend=webgl2']) {
        const label = `${app.name} ${query === '' ? 'auto' : 'webgl2'}`;
        const context = await browser.newContext({
          viewport: { width: 800, height: 600 },
          deviceScaleFactor: 1,
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (message) => {
          if (message.type() === 'error') errors.push(message.text());
        });
        page.on('requestfailed', (request) => {
          errors.push(`Request failed: ${request.url()}`);
        });
        await page.goto(`http://127.0.0.1:${app.port}/${query}`, {
          waitUntil: 'domcontentloaded',
        });
        await page.waitForFunction(
          ({ readyKey, errorKey }) =>
            window[readyKey]?.ready === true || window[errorKey] !== undefined,
          { readyKey: app.readyKey, errorKey: app.errorKey },
          { timeout: 60_000 },
        );
        const startError = await page.evaluate((key) => window[key] ?? null, app.errorKey);
        if (startError !== null) fail(`${label} app failed to start: ${String(startError)}`);
        if (app.physics) {
          await page.waitForFunction(
            (key) => {
              const check = window[key];
              return check !== undefined && check.ball.position[1] < 0.8;
            },
            app.readyKey,
            { timeout: 20_000 },
          );
        } else {
          await page.waitForTimeout(700);
        }
        const result = await page.evaluate(
          ({ readyKey, physicsMode }) => {
            const check = window[readyKey];
            if (check === undefined) return null;
            const stats = check.nx.stats.snapshot();
            const base = { backend: check.backend, running: stats.running, frames: stats.frames };
            if (!physicsMode) return base;
            return { ...base, startY: check.startY, ballY: check.ball.position[1] };
          },
          { readyKey: app.readyKey, physicsMode: app.physics },
        );
        if (result === null) fail(`${label}: app did not expose its handle.`);
        if (errors.length > 0) fail(`${label}: app errors: ${errors.join(' | ')}`);
        if (query === '?backend=webgl2' && result.backend !== 'webgl2') {
          fail(`${label}: expected webgl2, got ${result.backend}.`);
        }
        if (result.backend !== 'webgpu' && result.backend !== 'webgl2') {
          fail(`${label}: unexpected backend ${result.backend}.`);
        }
        if (!result.running || result.frames < 2) {
          fail(`${label}: app is not rendering frames: ${JSON.stringify(result)}`);
        }
        if (app.physics && !(result.ballY < 0.8)) {
          fail(`${label}: physics ball did not fall and rest on the ground: ${JSON.stringify(result)}`);
        }
        const shot = imageStats(await page.screenshot());
        if (shot.mean < 4 || shot.sd < 4) {
          fail(
            `${label}: rendered a blank frame: mean ${shot.mean.toFixed(1)}, sd ${shot.sd.toFixed(1)}.`,
          );
        }
        const disposed = await page.evaluate(async (key) => {
          const check = window[key];
          if (check === undefined) return false;
          await check.dispose();
          return check.nx.disposed === true;
        }, app.readyKey);
        if (!disposed) fail(`${label}: app did not dispose cleanly.`);
        await page.waitForTimeout(150);
        if (errors.length > 0) fail(`${label}: errors after disposal: ${errors.join(' | ')}`);
        await context.close();

        const entry = {
          label,
          backend: result.backend,
          frames: result.frames,
          ...(app.physics
            ? { fall: `${result.startY.toFixed(2)} -> ${result.ballY.toFixed(2)}` }
            : {}),
          screenshot: `${shot.width}x${shot.height}`,
        };
        checks.push(entry);
      }
    }

    const summary = checks
      .map((check) =>
        check.fall === undefined
          ? `${check.label}=${check.backend} (${String(check.frames)} frames, disposed)`
          : `${check.label}=${check.backend} (${String(check.frames)} frames, ball ${check.fall}, disposed)`,
      )
      .join(', ');
    console.log(
      `Install gate passed: nexus3d@${pkg.version} installed into clean core and physics projects, checked its dependency metadata and CLI bin manifest, ran the installed CLI doctor/inspect/validate/generate-scene/benchmark/qa/mcp checks, MCP stdio handshake, and bin shim in both projects, typechecked with NodeNext and Bundler (strict, skipLibCheck false), built both apps, verified the core bundle has no Rapier code, and rendered in Chrome: ${summary}.`,
    );
  } finally {
    if (browser !== null) await browser.close().catch(() => undefined);
    for (const server of servers) {
      await new Promise((resolveClose) => {
        server.close(() => resolveClose());
      });
    }
    try {
      rmSync(workspace, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 });
    } catch (error) {
      console.warn(`Could not remove temporary install directory ${workspace}: ${String(error)}`);
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
