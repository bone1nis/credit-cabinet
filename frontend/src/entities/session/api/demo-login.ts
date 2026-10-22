import { request } from '@/shared/api'
import { demoAccounts } from '../model/demo-accounts'
import type { SessionRole } from '../model/types'

/** Демонстрационный вход: переключатель ролей входит под тестовой учётной записью выбранной роли. Возвращает токен. */
export async function demoLogin(role: SessionRole): Promise<string> {
  const { accessToken } = await request<{ accessToken: string }>('/auth/login', {
    method: 'POST',
    body: demoAccounts[role],
  })
  return accessToken
}
