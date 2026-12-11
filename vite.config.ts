import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';
const __dirname = import.meta.dirname;

export default defineConfig({
  root: 'web',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'web/index.html'),
        prueba: resolve(__dirname, 'web/prueba.html'),
      },
    },
  },
  server: { proxy: { '/api': process.env.API_ORIGEN ?? 'http://localhost:8787' } },
  test: { root: '.', include: ['tests/**/*.test.ts'] },
});
