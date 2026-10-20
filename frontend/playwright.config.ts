import { defineConfig } from '@playwright/test'

const PORT = 5188

// Собственный Vite поднимается и останавливается самим Playwright; чужие серверы не переиспользуются.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, locale: 'ru-RU', trace: 'retain-on-failure' },
  webServer: {
    command: `pnpm exec vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
