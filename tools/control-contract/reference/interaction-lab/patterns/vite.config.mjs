import { fileURLToPath } from 'node:url';
import report from '../async/vite.config.mjs';

export default {
  ...report,
  root: fileURLToPath(new URL('.', import.meta.url)),
  build: {
    ...report.build,
    outDir: fileURLToPath(new URL('../../../../out/agent-patterns', import.meta.url)),
  },
};
