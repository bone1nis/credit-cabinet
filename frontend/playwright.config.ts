import { defineConfig } from '@playwright/test'

const PORT = 5188

// Собственный Vite поднимается и останавливается самим Playwright; чужие серверы не переиспользуются.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, locale: 'ru-RU', trace: 'retain-on-failure' },
  projects: [
    { name: 'mock', testIgnore: '**/statement-http.spec.ts' },
    { name: 'http', testMatch: '**/statement-http.spec.ts', use: { baseURL: `http://localhost:${PORT + 1}` } },
  ],
  webServer: [{
    command: `pnpm exec vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  }, {
    command: `pnpm exec vite --port ${PORT + 1} --strictPort`,
    url: `http://localhost:${PORT + 1}`,
    env: { VITE_API_MODE: 'http', VITE_API_BASE_URL: '/api' },
    reuseExistingServer: false,
    timeout: 60_000,
  }],
})
