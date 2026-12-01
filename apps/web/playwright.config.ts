import { defineConfig, devices } from '@playwright/test';

/**
 * The end-to-end suite.
 *
 * It drives the browser against the whole stack: the web app on `:5173`, the
 * aggregator on `:3000`, the identity service on `:3001`, the payment
 * service on `:3002` and the mock gateway on `:3003`.
 *
 * The web server is started by Playwright, and the API is called directly
 * through the aggregator, exactly as the browser does.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],

  use: {
    baseURL: process.env.WEB_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
