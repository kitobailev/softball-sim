import { defineConfig } from '@playwright/test';

/** Another copy of the repo can be tested at the same time, on a port of its own. */
const port = Number(process.env.PORT ?? 4173);
/** Plays the built game in a real browser at phone size. Uses the Edge already on this PC, or Chromium on GitHub. */
export default defineConfig({
  testDir: 'tests/browser',
  // GitHub's computers have no graphics card, and some are half the speed of others.
  timeout: process.env.CI ? 240_000 : 60_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: `http://localhost:${port}`,
    channel: process.env.CI ? undefined : 'msedge',
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
    trace: 'retain-on-failure',
  },
  webServer: { command: `node node_modules/vite/bin/vite.js preview --port ${port} --strictPort`, port, reuseExistingServer: !process.env.CI },
});
