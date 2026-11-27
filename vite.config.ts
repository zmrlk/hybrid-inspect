import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  plugins: [svelte()],
  build: {
    rollupOptions: {
      input: { main: 'index.html', nano: 'src/dev/nano.html', eval: 'src/dev/eval.html' },
    },
  },
  test: {
    environment: 'jsdom',
    // The Node build of @firebase/ai has no on-device adapter; tests must exercise the browser build.
    alias: [{ find: /^@firebase\/ai$/, replacement: fileURLToPath(new URL('node_modules/@firebase/ai/dist/esm/index.esm.js', import.meta.url)) }],
    server: { deps: { inline: [/firebase/] } },
    include: ['tests/unit/**/*.test.ts'],
  },
});
