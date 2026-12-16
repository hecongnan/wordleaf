import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30000,
  expect: { timeout: 5000 },
  reporter: 'list',
  workers: 2,
  use: {
    baseURL: 'http://127.0.0.1:4189',
    launchOptions: { executablePath: process.env.WORDLEAF_CHROME },
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'python3 -m http.server 4189 --directory build/web --bind 127.0.0.1',
    url: 'http://127.0.0.1:4189',
    reuseExistingServer: !process.env.CI,
    stderr: 'ignore',
  },
})
