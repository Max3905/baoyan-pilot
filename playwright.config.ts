import { defineConfig } from '@playwright/test'

const url = 'http://127.0.0.1:4191'
export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 6000 },
  fullyParallel: false,
  workers: 2,
  reporter: 'list',
  use: {
    baseURL: url,
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1366, height: 850 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: 'node server/start.mjs',
    url,
    env: { PORT: '4191', DEEPSEEK_API_KEY: '' },
    reuseExistingServer: false,
    timeout: 25_000,
  },
})
