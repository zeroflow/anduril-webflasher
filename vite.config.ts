import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the build works at https://<user>.github.io/anduril-webflasher/
  base: './',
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
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
