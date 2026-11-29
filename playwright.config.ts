import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against:
 * - a local dev server (default), started automatically on E2E_PORT (4200
 *   unless set, so parallel worktrees each test their own code), or
 * - a deployed URL, such as a PR preview, when E2E_BASE_URL is set.
 *
 * The offline test needs the service worker, which only production builds
 * register (ADR 0006). Against a deployed URL it uses that build; locally it
 * builds the app and serves it on E2E_OFFLINE_PORT (E2E_PORT + 1000 unless set).
 */
const externalBaseUrl = process.env['E2E_BASE_URL'];
const port = process.env['E2E_PORT'] ?? '4200';
const offlinePort = process.env['E2E_OFFLINE_PORT'] ?? String(Number(port) + 1000);
const baseURL = externalBaseUrl ?? `http://localhost:${port}`;
const offlineBaseURL = externalBaseUrl ?? `http://localhost:${offlinePort}`;
const isCI = Boolean(process.env['CI']);
const offlineSpec = /offline\.spec\.ts/;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    // A cached copy of the app must never hide a failure.
    serviceWorkers: 'block',
  },
  projects: [
    // Woodworkers use the app on a phone in the shop as much as on a desktop.
    { name: 'desktop', testIgnore: offlineSpec, use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', testIgnore: offlineSpec, use: { ...devices['Pixel 7'] } },
    {
      name: 'offline',
      testMatch: offlineSpec,
      use: { ...devices['Desktop Chrome'], baseURL: offlineBaseURL, serviceWorkers: 'allow' },
    },
  ],
  webServer: externalBaseUrl
    ? undefined
    : [
        {
          command: `pnpm start --port ${port}`,
          url: baseURL,
          reuseExistingServer: !isCI,
          timeout: 120_000,
        },
        {
          // Always a fresh build, so the offline test never runs an old one.
          command: `pnpm build && node e2e/serve-build.mjs ${offlinePort}`,
          url: offlineBaseURL,
          reuseExistingServer: false,
          timeout: 180_000,
        },
      ],
});
