import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.js',
  timeout: 60_000,
  workers: 2,
  reporter: 'list',
  outputDir: '../../test-results',
  use: { baseURL: process.env.BASE_URL || 'http://localhost:3955', channel: 'msedge', locale: 'zh-TW' },
  webServer: process.env.BASE_URL ? undefined : {
    command: 'node server/index.js',
    cwd: '../..',
    env: { PORT: '3955' },
    url: 'http://localhost:3955/health',
    reuseExistingServer: true,
  },
});
