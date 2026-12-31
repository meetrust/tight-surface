import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

export default defineConfig({
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: { resolve: { alias: {
    '@lab': fileURLToPath(new URL('../tools/control-contract/reference/interaction-lab', import.meta.url)),
  } } },
});
