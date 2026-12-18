import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const projectRoot = process.cwd();

export default defineConfig({
  root: resolve(projectRoot, 'docs/examples/guide-app'),
  base: './',
  resolve: {
    alias: [
      { find: /^nexus3d$/, replacement: resolve(projectRoot, 'src/index.ts') },
      { find: /^nexus3d\/physics$/, replacement: resolve(projectRoot, 'src/physics/index.ts') },
    ],
  },
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
  },
  build: {
    outDir: resolve(projectRoot, 'dist-guide-app'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
  },
  preview: {
    host: '127.0.0.1',
    port: 4174,
    strictPort: true,
  },
});
