import type { SessionRole } from './types'

/**
 * Тестовые учётные записи backend (backend/README.md). Не секреты: регистрации нет, клиент «уже заведён»,
 * а учётные записи опубликованы для проверки решения жюри.
 */
export const demoAccounts: Record<SessionRole, { email: string; password: string }> = {
  client: { email: 'client@demo.local', password: 'client-demo' },
  bank: { email: 'analyst@demo.local', password: 'analyst-demo' },
}
