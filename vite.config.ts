import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  // Relative base so the build works on GitHub Pages under /<repo>/.
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
  define: {
    __GAME_VERSION__: JSON.stringify(pkg.version),
  },
});
