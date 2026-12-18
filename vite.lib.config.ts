import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: {
      entry: {
        index: resolve(process.cwd(), 'src/index.ts'),
        physics: resolve(process.cwd(), 'src/physics/index.ts'),
      },
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      external: (id) =>
        id === 'three' ||
        id.startsWith('three/') ||
        id === '@dimforge/rapier3d-compat' ||
        id.startsWith('@dimforge/rapier3d-compat/'),
    },
  },
});
