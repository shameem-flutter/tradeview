import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    lib: {
      entry: path.resolve(import.meta.dirname, 'src/chart-core/index.ts'),
      name: 'MarketChartCore',
      formats: ['es'],
      fileName: () => 'chart-core.js',
    },
    outDir: path.resolve(import.meta.dirname, 'public'),
    emptyOutDir: false,
    minify: true,
  },
});
