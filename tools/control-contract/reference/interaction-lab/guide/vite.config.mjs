import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [react(), {
    name: 'guide-offline-css',
    // A file: document has no HTTP origin for Vite's CORS stylesheet request.
    transformIndexHtml: html => html.replace('rel="stylesheet" crossorigin', 'rel="stylesheet"'),
  }],
  build: {
    modulePreload: false,
    outDir: fileURLToPath(new URL('../../../../out/interaction-guide', import.meta.url)),
    emptyOutDir: false,
    license: { fileName: 'dependencies.md' },
    rolldownOptions: {
      output: {
        assetFileNames: asset => asset.names.includes('LICENSE') ? 'LICENSE.txt' : 'assets/[name]-[hash][extname]',
      },
    },
  },
});
