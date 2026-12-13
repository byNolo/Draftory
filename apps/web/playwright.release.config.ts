import { defineConfig, devices } from '@playwright/test';
const hosted = process.env.DRAFTORY_MLB_PREVIEW;
if (
  hosted &&
  !/^https:\/\/draftory-mlb\.[a-z0-9-]+\.workers\.dev$/.test(hosted)
)
  throw new Error('Expected the Draftory MLB workers.dev preview origin');
export default defineConfig({
  testDir: './tests',
  testMatch: '**/release.spec.ts',
  outputDir: '../../target/release-tests',
  workers: 1,
  timeout: 90000,
  use: { baseURL: hosted ?? 'http://127.0.0.1:4329' },
  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1360, height: 868 },
      },
    },
    {
      name: 'phone',
      use: { ...devices['iPhone 13'], viewport: { width: 375, height: 812 } },
    },
  ],
  webServer: hosted
    ? undefined
    : {
        command:
          'npx wrangler dev --local --config wrangler.mlb.json --port 4329',
        cwd: '../..',
        url: 'http://127.0.0.1:4329',
        timeout: 120000,
      },
});
