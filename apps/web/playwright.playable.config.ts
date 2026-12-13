import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: ['**/playable.spec.ts', '**/game-browser.spec.ts'],
  outputDir: '../../target/playable-results',
  workers: 1,
  timeout: 60_000,
  use: {
    contextOptions: { reducedMotion: 'reduce' },
    baseURL: 'http://127.0.0.1:4293',
  },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    {
      name: 'firefox',
      use: devices['Desktop Firefox'],
      testMatch: '**/playable.spec.ts',
    },
    {
      name: 'webkit',
      use: devices['Desktop Safari'],
      testMatch: '**/playable.spec.ts',
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], viewport: { width: 375, height: 812 } },
    },
    {
      name: 'tablet',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 768, height: 1024 },
      },
    },
  ],
  webServer: {
    command:
      'npm run preview --workspace @draftory/web -- --port 4293 --strictPort',
    cwd: '../..',
    url: 'http://127.0.0.1:4293',
    reuseExistingServer: false,
  },
});
