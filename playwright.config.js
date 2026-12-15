/* global process */
import { defineConfig } from '@playwright/test'

const databaseUrl = process.env.DATABASE_URL || ''
if (databaseUrl && (!/^postgresql:\/\/(?:[^@]+@)?(?:localhost|127\.0\.0\.1)(?::\d+)?\/[^/?]*test[^/?]*/i.test(databaseUrl))) {
  throw new Error('Playwright tests refuse DATABASE_URL values that are not local test databases.')
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.LMS_E2E_BASE_URL || 'http://127.0.0.1:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npm run start',
      cwd: './backend',
      url: 'http://127.0.0.1:5000/api/health',
      reuseExistingServer: !process.env.CI,
      env: { ...process.env, NODE_ENV: 'test', JWT_SECRET: process.env.JWT_SECRET || 'e2e-local-jwt-secret', CORS_ORIGIN: 'http://127.0.0.1:5173' },
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 5173',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: !process.env.CI,
    },
  ],
  globalSetup: './e2e/global-setup.js',
})
