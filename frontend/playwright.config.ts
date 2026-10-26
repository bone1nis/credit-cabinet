import { defineConfig } from '@playwright/test'

// E2E_PORT — для параллельных прогонов (у каждого свой Vite); по умолчанию 5189.
const PORT = Number(process.env.E2E_PORT ?? 5189)
export default defineConfig({
  testDir: 'e2e', fullyParallel: false, workers: 1, reporter: 'list',
  // Без движения по умолчанию: axe и ожидания не попадают на середину анимации. Анимации проверяет motion-http.spec.ts.
  use: { baseURL: `http://localhost:${PORT}`, locale: 'ru-RU', trace: 'retain-on-failure', contextOptions: { reducedMotion: 'reduce' } },
  projects: [{ name: 'http', testMatch: '**/*http.spec.ts' }],
  webServer: {
    command: `pnpm exec vite --port ${PORT} --strictPort`,
    env: { VITE_API_BASE_URL: '/api' }, url: `http://localhost:${PORT}`,
    reuseExistingServer: false, timeout: 60_000,
  },
})
