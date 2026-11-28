import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  plugins: [svelte()],
  test: {
    environment: 'node',
    include: ['tests/rules/**/*.test.ts'],
    testTimeout: 15000,
    // firestore.rules.test.ts wipes the emulator on start; files sharing it must not overlap.
    fileParallelism: false,
  },
});
