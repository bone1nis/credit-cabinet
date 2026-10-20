import { request, setAuthToken } from '@/shared/api'
import { env } from '@/shared/config'
import { demoAccounts } from '../model/demo-accounts'
import type { SessionRole } from '../model/types'

/**
 * Демонстрационный вход: переключатель ролей входит под тестовой учётной записью выбранной роли.
 * В mock-режиме входа нет (данные локальные).
 */
export async function demoLogin(role: SessionRole): Promise<void> {
  if (env.apiMode !== 'http') return
  const { accessToken } = await request<{ accessToken: string }>('/auth/login', {
    method: 'POST',
    body: demoAccounts[role],
  })
  setAuthToken(accessToken)
}
