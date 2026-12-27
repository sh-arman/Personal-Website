import { defineConfig } from '@playwright/test';

const executablePath = process.env.CHROMIUM_PATH;

export default defineConfig({
  testDir: '.',
  outputDir: '../test-results',
  workers: 4,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { trace: 'retain-on-failure', launchOptions: executablePath ? { executablePath } : {} },
  projects: [
    { name: 'site', testMatch: 'site.spec.ts', use: { baseURL: 'http://localhost:4400' } },
    // These share one database, so they run in order.
    { name: 'admin', testMatch: 'admin.spec.ts', workers: 1, use: { baseURL: 'http://localhost:8788' } },
  ],
  webServer: [
    { command: 'npx astro preview --root site --port 4400 --ignore-lock', cwd: '..', url: 'http://localhost:4400/Personal-Website/', reuseExistingServer: !process.env.CI },
    { command: 'node e2e/backend.mjs', cwd: '..', url: 'http://localhost:8788/api/health', timeout: 90_000 },
  ],
});
