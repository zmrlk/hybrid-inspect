import { defineConfig } from '@playwright/test';

// Several worktrees run tests on one machine. A reused server on a shared port would test
// another branch's build, so each run starts its own server and fails if the port is taken.
const port = Number(process.env.PW_PORT ?? 4173);

// The preview build and the dev servers started inside specs inherit this: App Check runs in debug mode with no
// reCAPTCHA script, so the "nothing leaves the device" checks see only the app's own traffic.
process.env.VITE_APPCHECK_PROVIDER = 'debug';

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: `http://localhost:${port}` },
  webServer: {
    command: `npm run build && npm run preview -- --port ${port} --strictPort`,
    port,
    reuseExistingServer: false,
  },
});
