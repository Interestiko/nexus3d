import { cpSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const projectRoot = process.cwd();
const demoDir = resolve(projectRoot, 'demo');
const outDir = resolve(projectRoot, 'dist-demo');

export default defineConfig({
  root: 'demo',
  resolve: {
    alias: [
      { find: /^nexus3d$/, replacement: resolve(projectRoot, 'src/index.ts') },
      { find: /^nexus3d\/physics$/, replacement: resolve(projectRoot, 'src/physics/index.ts') },
    ],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: '../dist-demo',
    emptyOutDir: true,
    // The demo bundles Three.js for a standalone preview; keep the size warning meaningful.
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: {
        main: resolve(demoDir, 'index.html'),
        showcase: resolve(demoDir, 'showcase.html'),
        world: resolve(demoDir, 'world.html'),
        physics: resolve(demoDir, 'physics.html'),
        performance: resolve(demoDir, 'performance.html'),
        final: resolve(demoDir, 'final.html'),
        fidelity: resolve(demoDir, 'fidelity.html'),
        benchmark: resolve(demoDir, 'benchmark.html'),
      },
    },
  },
  plugins: [
    {
      name: 'copy-demo-assets',
      apply: 'build',
      closeBundle() {
        cpSync(resolve(demoDir, 'fixtures'), resolve(outDir, 'fixtures'), { recursive: true });
        cpSync(resolve(demoDir, 'decoders'), resolve(outDir, 'decoders'), { recursive: true });
        cpSync(resolve(demoDir, 'showcase-assets'), resolve(outDir, 'showcase-assets'), {
          recursive: true,
        });
      },
    },
  ],
});
