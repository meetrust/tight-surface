import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [react()],
  build: {
    outDir: fileURLToPath(new URL('../../../out/interaction-lab', import.meta.url)),
    emptyOutDir: true,
    rollupOptions: {
      input: ['index.html', 'scroll.html', 'stress.html', 'reveal.html', 'panel.html', 'context.html', 'chart.html'].map(name => fileURLToPath(new URL(name, import.meta.url))),
    },
  },
});
