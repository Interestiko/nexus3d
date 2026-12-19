import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, resolve, sep } from 'node:path';
import type { CommandContext } from './commands.js';
import type { EngineInfo } from './project.js';

/** Minimal Playwright page surface used by the CLI browser harnesses. */
export interface BrowserPage {
  goto(url: string, options?: { waitUntil?: 'load' | 'domcontentloaded' }): Promise<unknown>;
  waitForFunction(
    pageFunction: () => boolean,
    arg?: unknown,
    options?: { timeout?: number },
  ): Promise<unknown>;
  evaluate<T, A>(pageFunction: (arg: A) => T | Promise<T>, arg?: A): Promise<T>;
  on(event: 'pageerror', handler: (error: Error) => void): unknown;
  on(event: 'console', handler: (message: { type(): string; text(): string }) => void): unknown;
  close(): Promise<void>;
}

/** Minimal Playwright browser context surface used by the CLI browser harnesses. */
export interface BrowserContext {
  newPage(): Promise<BrowserPage>;
  close(): Promise<void>;
}

/** Minimal Playwright browser surface used by the CLI browser harnesses. */
export interface Browser {
  version(): string;
  newContext(options: {
    viewport: { width: number; height: number };
    deviceScaleFactor: number;
  }): Promise<BrowserContext>;
  close(): Promise<void>;
}

/** Minimal Playwright Chromium launcher surface used by the CLI browser harnesses. */
export interface ChromiumLauncher {
  launch(options: { headless: boolean; channel?: string; args: string[] }): Promise<Browser>;
}

/** A local harness server bound to the loopback interface. */
export interface HarnessServer {
  /** Base URL ending with a slash. */
  readonly url: string;
  /** Stops the server. */
  close(): Promise<void>;
}

/** Browser viewport shared by the CLI browser harnesses. */
export const BROWSER_VIEWPORT = { width: 960, height: 600 } as const;

/** Three.js build files required by the browser harnesses. */
export const THREE_RELATIVE_FILES = [
  'build/three.module.js',
  'build/three.core.js',
  'build/three.webgpu.js',
  'build/three.tsl.js',
] as const;

/** Chromium flags that enable WebGPU and software-safe GPU access. */
export const BROWSER_ARGS = [
  '--enable-unsafe-webgpu',
  '--enable-features=Vulkan',
  '--use-angle=d3d11',
  '--ignore-gpu-blocklist',
] as const;

/** Options for starting a local harness server. */
export interface HarnessServerOptions {
  /** Engine package root that contains `dist`. */
  readonly engineRoot: string;
  /** Three package root. */
  readonly threeRoot: string;
  /** Harness bundle file name inside `dist`. */
  readonly harnessFile: string;
  /** Browser page title. */
  readonly title: string;
  /** Body HTML of the harness page. */
  readonly body: string;
  /** Optional root folder served under `/references/`; null disables the route. */
  readonly referencesRoot?: string | null;
}

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
};

function safeJoin(root: string, relativePath: string): string | null {
  const target = resolve(root, relativePath);
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`;
  if (target !== root && !target.startsWith(prefix)) return null;
  return target;
}

/** Builds the harness HTML page with the shared Nexus3D, three, and addons import map. */
export function harnessHtml(title: string, body: string): string {
  const importMap = {
    imports: {
      nexus3d: '/engine/dist/index.js',
      three: '/three/build/three.module.js',
      'three/webgpu': '/three/build/three.webgpu.js',
      'three/tsl': '/three/build/three.tsl.js',
      'three/addons/': '/three/examples/jsm/',
    },
  };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0b1220}canvas{display:block;width:100vw;height:100vh}</style>
<script type="importmap">${JSON.stringify(importMap)}</script>
</head>
<body>
${body}
<script type="module" src="/harness.js"></script>
</body>
</html>`;
}

async function sendFile(
  request: IncomingMessage,
  response: ServerResponse,
  filePath: string | null,
  cache: 'no-store' | 'default' = 'no-store',
): Promise<void> {
  if (filePath === null) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
    return;
  }
  try {
    const data = await readFile(filePath);
    const type = MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
    response.writeHead(200, {
      'Content-Type': type,
      'Content-Length': String(data.byteLength),
      'Cache-Control': cache,
    });
    if (request.method === 'HEAD') response.end();
    else response.end(data);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  }
}

/** Starts a loopback HTTP server that serves the harness page, engine dist, three, and optional references. */
export async function startHarnessServer(options: HarnessServerOptions): Promise<HarnessServer> {
  const distRoot = resolve(options.engineRoot, 'dist');
  const harnessPath = resolve(distRoot, options.harnessFile);
  const referencesRoot = options.referencesRoot ?? null;
  const html = harnessHtml(options.title, options.body);
  const server: Server = createServer((request, response) => {
    void (async () => {
      try {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          response.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
          response.end('Method not allowed');
          return;
        }
        let pathname: string;
        try {
          pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname);
        } catch {
          response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
          response.end('Bad request');
          return;
        }
        if (pathname === '/favicon.ico') {
          response.writeHead(204);
          response.end();
          return;
        }
        if (pathname === '/' || pathname === '/index.html') {
          const data = Buffer.from(html, 'utf8');
          response.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': String(data.byteLength),
            'Cache-Control': 'no-store',
          });
          if (request.method === 'HEAD') response.end();
          else response.end(data);
          return;
        }
        if (pathname === '/harness.js') {
          await sendFile(request, response, harnessPath);
          return;
        }
        if (pathname.startsWith('/engine/dist/')) {
          await sendFile(request, response, safeJoin(distRoot, pathname.slice('/engine/dist/'.length)));
          return;
        }
        if (pathname.startsWith('/three/')) {
          await sendFile(request, response, safeJoin(options.threeRoot, pathname.slice('/three/'.length)), 'default');
          return;
        }
        if (referencesRoot !== null && pathname.startsWith('/references/')) {
          await sendFile(request, response, safeJoin(referencesRoot, pathname.slice('/references/'.length)));
          return;
        }
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Not found');
      } catch {
        if (!response.headersSent) response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Internal error');
      }
    })();
  });
  await new Promise<void>((resolvePromise, rejectPromise) => {
    server.once('error', rejectPromise);
    server.listen(0, '127.0.0.1', () => resolvePromise());
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    throw new Error('Harness server did not get a TCP port.');
  }
  return {
    url: `http://127.0.0.1:${String(address.port)}/`,
    close: () =>
      new Promise<void>((resolvePromise) => {
        server.close(() => resolvePromise());
      }),
  };
}

/** Finds the three package root from the project, engine, or CLI package, or null when missing. */
export function resolveThreeRoot(ctx: CommandContext, engine: EngineInfo): string | null {
  const candidates = [
    resolve(ctx.projectRoot, 'node_modules', 'three'),
    resolve(engine.root, 'node_modules', 'three'),
    resolve(ctx.ownRoot, 'node_modules', 'three'),
  ];
  for (const candidate of candidates) {
    if (existsSync(resolve(candidate, 'package.json'))) return candidate;
  }
  for (const anchor of [ctx.projectRoot, engine.root, ctx.ownRoot]) {
    try {
      const requireFromAnchor = createRequire(resolve(anchor, 'package.json'));
      const resolved = requireFromAnchor.resolve('three');
      const buildDir = dirname(resolved);
      const candidate = buildDir.endsWith(`${sep}build`) ? dirname(buildDir) : buildDir;
      if (existsSync(resolve(candidate, 'package.json'))) return candidate;
    } catch {
      // Try the next anchor.
    }
  }
  return null;
}

/** Returns the first missing three build file relative path, or null when all are present. */
export function missingThreeFile(threeRoot: string): string | null {
  return THREE_RELATIVE_FILES.find((file) => !existsSync(resolve(threeRoot, file))) ?? null;
}

/** Loads the Playwright Chromium launcher from `@playwright/test` or `playwright`, or null when unavailable. */
export async function loadChromium(): Promise<ChromiumLauncher | null> {
  for (const moduleName of ['@playwright/test', 'playwright']) {
    try {
      const loaded = (await import(/* @vite-ignore */ moduleName)) as {
        chromium?: ChromiumLauncher;
        default?: { chromium?: ChromiumLauncher };
      };
      const chromium = loaded.chromium ?? loaded.default?.chromium;
      if (chromium !== undefined && typeof chromium.launch === 'function') return chromium;
    } catch {
      // Try the next module name.
    }
  }
  return null;
}

/** Launches Google Chrome when installed, then falls back to Playwright Chromium. */
export async function launchChromium(chromium: ChromiumLauncher): Promise<Browser> {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true, args: [...BROWSER_ARGS] });
  } catch (chromeError) {
    try {
      return await chromium.launch({ headless: true, args: [...BROWSER_ARGS] });
    } catch (chromiumError) {
      const chromeMessage = chromeError instanceof Error ? chromeError.message : String(chromeError);
      const chromiumMessage = chromiumError instanceof Error ? chromiumError.message : String(chromiumError);
      throw new Error(`Google Chrome launch failed: ${chromeMessage}; Playwright Chromium launch failed: ${chromiumMessage}`);
    }
  }
}
