import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  testMatch: '**/simulation2.spec.ts',
  workers: 1,
  timeout: 120000,
  outputDir: '../../target/simulation-2/results',
  use: {
    baseURL: 'http://127.0.0.1:4330',
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'phone', use: devices['iPhone 13'] },
  ],
  webServer: {
    command: 'npm run preview:simulation2',
    cwd: '../..',
    url: 'http://127.0.0.1:4330',
    timeout: 120000,
  },
});
