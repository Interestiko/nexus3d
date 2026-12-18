import { builtinModules } from 'node:module';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const external = new Set([
  ...builtinModules,
  ...builtinModules.map((name) => `node:${name}`),
  'three',
  '@dimforge/rapier3d-compat',
]);

export default defineConfig({
  build: {
    lib: {
      entry: {
        cli: resolve(process.cwd(), 'src/cli/main.ts'),
      },
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    outDir: 'dist',
    emptyOutDir: false,
    sourcemap: true,
    minify: false,
    rollupOptions: {
      external: (id) =>
        external.has(id) ||
        id.startsWith('node:') ||
        id.startsWith('three/') ||
        id.startsWith('@dimforge/rapier3d-compat/'),
      output: {
        banner: '#!/usr/bin/env node',
      },
    },
  },
});
