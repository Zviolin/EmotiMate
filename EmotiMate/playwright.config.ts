import { defineConfig, devices } from '@playwright/test';

/**
 * E2E 配置。
 *
 * 前置：
 *   后端 python -m uvicorn main:app --port 8081
 *   前端 npm run dev（3000）
 *
 * 运行：npx playwright test
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false, // 共享后端会话，串行更稳
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 60_000,
  expect: { timeout: 15_000 },

  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15_000,
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
});
