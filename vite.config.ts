import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the build works at https://<user>.github.io/anduril-webflasher/
  base: './',
  build: {
    outDir: 'dist',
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
