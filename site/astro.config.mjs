import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { base } from './src/nav.ts';

export default defineConfig({
  base,
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: { resolve: { alias: {
    '@lab': fileURLToPath(new URL('../tools/control-contract/reference/interaction-lab', import.meta.url)),
  } } },
});
