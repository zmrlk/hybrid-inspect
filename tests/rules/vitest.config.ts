import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/rules/**/*.test.ts'],
    testTimeout: 15000,
    // Both files share one emulator and the first one wipes it on start.
    fileParallelism: false,
  },
});
