import { defineConfig } from '@playwright/test'

if (!process.env.LIVE_BASE_URL) throw new Error('Задайте LIVE_BASE_URL изолированного Docker-стенда')
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/live-stack.spec.ts',
  workers: 1,
  reporter: 'list',
  timeout: 60_000,
  use: { baseURL: process.env.LIVE_BASE_URL, locale: 'ru-RU', trace: 'retain-on-failure' },
})
