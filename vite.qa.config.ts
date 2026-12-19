import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    alias: [{ find: /^nexus3d$/, replacement: resolve(process.cwd(), 'src/index.ts') }],
  },
  build: {
    lib: {
      entry: resolve(process.cwd(), 'src/cli/qa-harness.ts'),
      formats: ['es'],
      fileName: () => 'qa-harness.js',
    },
    outDir: 'dist',
    emptyOutDir: false,
    sourcemap: false,
    minify: false,
    rollupOptions: {
      external: (id) => id === 'nexus3d' || id === 'three' || id.startsWith('three/'),
    },
  },
});
