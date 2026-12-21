import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/qa/**/*.spec.js'],
    environment: 'node',
    globals: false,
    testTimeout: 15000,
  },
});
