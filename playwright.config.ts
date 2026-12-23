import { defineConfig, devices } from '@playwright/test';

// The deployment test replaces the served site. Keep it exclusive in CI.
const afterDeployment = process.env.CI ? ['deployment'] : [];

export default defineConfig({
  testDir: './apps/web/tests',
  timeout: 60_000,
  workers: 1,
  fullyParallel: false,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
  },
  projects: [
    {
      name: 'deployment',
      use: { ...devices['Desktop Chrome'] },
      testMatch: '**/deployment.spec.ts',
    },
    {
      name: 'chromium',
      dependencies: afterDeployment,
      use: { ...devices['Desktop Chrome'] },
      testMatch: /(?:parity|delivery)\.spec\.ts/,
    },
    {
      name: 'firefox',
      dependencies: afterDeployment,
      use: { ...devices['Desktop Firefox'] },
      testMatch: /(?:parity|delivery)\.spec\.ts/,
    },
    {
      name: 'webkit',
      dependencies: afterDeployment,
      use: { ...devices['Desktop Safari'] },
      testMatch: /(?:parity|delivery)\.spec\.ts/,
    },
    {
      name: 'edge',
      use: { ...devices['Desktop Edge'], channel: 'msedge' },
      testMatch: /(?:parity|delivery)\.spec\.ts/,
    },
    {
      name: 'mobile-chromium',
      dependencies: afterDeployment,
      use: { ...devices['Pixel 7'] },
      testMatch: '**/parity.spec.ts',
    },
    {
      name: 'mobile-webkit',
      dependencies: afterDeployment,
      use: { ...devices['iPhone 13'] },
      testMatch: '**/parity.spec.ts',
    },
    ...(['chromium', 'firefox', 'webkit', 'edge'] as const).map((name) => ({
      name: `performance-${name}`,
      testMatch: '**/performance.spec.ts',
      use:
        name === 'edge'
          ? { ...devices['Desktop Edge'], channel: 'msedge' }
          : { browserName: name },
    })),
  ],
  webServer: {
    command: 'node scripts/serve-browser-tests.mjs',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
  },
});
