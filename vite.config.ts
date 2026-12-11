import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';

/**
 * The example page loads `<anduril-light>` as a host would, from `../widget/v1/anduril-light.js`
 * (add-embeddable-widget 4.2). That module is the widget build's output (vite.widget.config.ts):
 * external to this build, and served from its source by the dev server.
 */
function widgetModule(): Plugin {
  const WIDGET = /\/widget\/v1\/anduril-light\.js$/;
  return {
    name: 'anduril-light-module',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url && WIDGET.test(req.url.split('?')[0])) req.url = '/src/widget/index.ts';
        next();
      });
    },
    resolveId(id) {
      return WIDGET.test(id) ? { id, external: true } : null;
    },
  };
}

export default defineConfig({
  // Relative base so the build works at https://<user>.github.io/anduril-webflasher/
  base: './',
  plugins: [widgetModule()],
  // Page version for bug reports (add-eeprom-editor D9): the commit in GitHub Actions, else `dev`.
  define: {
    __PAGE_VERSION__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) ?? 'dev'),
  },
  build: {
    outDir: 'dist',
    // Browsers with native light-dark(). With the default (older) target, Lightning CSS
    // lowers light-dark() to a prefers-color-scheme media query, which ignores the root
    // color-scheme and breaks the manual light/dark switch. Older browsers get the light
    // values from the @supports fallback block in styles.css.
    cssTarget: ['chrome123', 'edge123', 'firefox120', 'safari17.5', 'ios17.5'],
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: 'index.html',
        hardware: 'hardware.html',
        widgetExample: 'examples/widget.html',
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
