import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [react()],
  build: {
    outDir: fileURLToPath(new URL('../../../../out/async-report', import.meta.url)),
    emptyOutDir: false,
    license: { fileName: 'dependencies.md' },
    rolldownOptions: {
      output: {
        assetFileNames: asset => asset.names.includes('LICENSE') ? 'LICENSE.txt' : 'assets/[name]-[hash][extname]',
      },
    },
  },
});
