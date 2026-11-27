import { defineConfig } from '@playwright/test';

// Several worktrees run tests on one machine. A reused server on a shared port would test
// another branch's build, so each run starts its own server and fails if the port is taken.
const port = Number(process.env.PW_PORT ?? 4173);

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: `http://localhost:${port}` },
  webServer: {
    command: `npm run build && npm run preview -- --port ${port} --strictPort`,
    port,
    reuseExistingServer: false,
  },
});
