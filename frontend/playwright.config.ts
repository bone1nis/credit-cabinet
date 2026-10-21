import { defineConfig } from '@playwright/test'

const PORT = 5189
export default defineConfig({
  testDir: 'e2e', fullyParallel: false, workers: 1, reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, locale: 'ru-RU', trace: 'retain-on-failure' },
  projects: [{ name: 'http', testMatch: '**/*http.spec.ts' }],
  webServer: {
    command: `pnpm exec vite --port ${PORT} --strictPort`,
    env: { VITE_API_BASE_URL: '/api' }, url: `http://localhost:${PORT}`,
    reuseExistingServer: false, timeout: 60_000,
  },
})
