import { request, setAuthToken } from '@/shared/api'
import { demoAccounts } from '../model/demo-accounts'
import type { SessionRole } from '../model/types'

/**
 * Демонстрационный вход: переключатель ролей входит под тестовой учётной записью выбранной роли.
 */
export async function demoLogin(role: SessionRole): Promise<void> {
  const { accessToken } = await request<{ accessToken: string }>('/auth/login', {
    method: 'POST',
    body: demoAccounts[role],
  })
  setAuthToken(accessToken)
}
