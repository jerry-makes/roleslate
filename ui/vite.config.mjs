import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';

const path = relative => fileURLToPath(new URL(relative, import.meta.url));
const shared = new Set([
  './presentation-settings.mjs', './settings-layout.mjs',
  './ui-surfaces.mjs', './surface-motion.mjs',
]);

export default defineConfig({
  root: path('./'),
  envDir: false,
  publicDir: false,
  define: {'process.env.NODE_ENV': JSON.stringify('production')},
  build: {
    target: 'es2022',
    lib: {
      entry: path('../app/public/appearance-page.mjs'),
      formats: ['es'],
      fileName: () => 'appearance-page.mjs',
    },
    // Keep the existing browser modules singletons, especially the save queue.
    rolldownOptions: {cwd: path('./'), external: id => shared.has(id)},
  },
});
