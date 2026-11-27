import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/rules/**/*.test.ts'],
    testTimeout: 15000,
    // firestore.rules.test.ts wipes the emulator on start; files sharing it must not overlap.
    fileParallelism: false,
  },
});
