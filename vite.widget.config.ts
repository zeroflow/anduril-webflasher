/**
 * `<anduril-light>` as one ES module (add-embeddable-widget D2): `dist/widget/v1/anduril-light.js`.
 * Runs after the page build (`npm run build`), which empties `dist/` first.
 */
import { defineConfig } from 'vite';

export default defineConfig({
  // the catalog is the page build's (public/), not copied a second time
  publicDir: false,
  build: {
    outDir: 'dist/widget/v1',
    minify: true,
    emptyOutDir: false,
    // native light-dark(), as the page (vite.config.ts)
    cssTarget: ['chrome123', 'edge123', 'firefox120', 'safari17.5', 'ios17.5'],
    target: 'es2022',
    lib: {
      entry: 'src/widget/index.ts',
      formats: ['es'],
      fileName: () => 'anduril-light.js',
    },
  },
});
