import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // e2e запускает Playwright (pnpm test:e2e), а не Vitest
  test: { exclude: ['e2e/**', 'node_modules/**', 'dist/**'] },
})
