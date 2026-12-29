import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const adapters = ['native', 'kumo', 'base-ui'];

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      input: Object.fromEntries(adapters.map(name => [name, fileURLToPath(new URL(`${name}.html`, import.meta.url))])),
    },
  },
});
