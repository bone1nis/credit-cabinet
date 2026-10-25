import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [react()],
  // Как nginx в Docker/VPS: браузер обращается к /api на том же origin.
  server: { proxy: { '/api': process.env.API_TARGET ?? 'http://localhost:8080' } },
  preview: { proxy: { '/api': process.env.API_TARGET ?? 'http://localhost:8080' } },
  // SCSS: токены и миксины подключаются в компонентных стилях как @use 'tokens' as *;
  css: { preprocessorOptions: { scss: { loadPaths: [fileURLToPath(new URL('./src/shared/styles', import.meta.url))] } } },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // e2e запускает Playwright (pnpm test:e2e), а не Vitest
  test: { exclude: ['e2e/**', 'node_modules/**', 'dist/**'] },
})
