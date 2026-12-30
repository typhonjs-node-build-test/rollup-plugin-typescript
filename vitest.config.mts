import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/*.test.mjs'],
    pool: 'forks',
    testTimeout: 30000,
    coverage: {
      include: ['src/**'],
      exclude: ['test/**'],
      provider: 'v8',
      reporter: ['text', 'json', 'html']
    },
    reporters: ['default', 'html'],
    globals: true
  }
});
