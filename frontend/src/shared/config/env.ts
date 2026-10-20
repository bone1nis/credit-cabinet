export type ApiMode = 'mock' | 'http'

const mode = import.meta.env.VITE_API_MODE ?? 'mock'

if (mode !== 'mock' && mode !== 'http') {
  throw new Error(`VITE_API_MODE должен быть "mock" или "http", получено "${String(mode)}"`)
}

export const env = {
  apiMode: mode as ApiMode,
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, ''),
}
