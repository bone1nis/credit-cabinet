import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { sessionStore, useSessionRole } from '@/shared/api'
import { demoLogin } from '../api/demo-login'
import type { SessionRole } from './types'

export type SessionState =
  | { status: 'loading' }
  | { status: 'ready' }
  | { status: 'error'; message: string }

/**
 * Демонстрационный вход при открытии кабинета роли и при её смене. Запрос привязан к роли (ключ), поэтому
 * устаревший ответ другой роли не станет сессией; токен кладётся в хранилище сессии только для текущей роли.
 */
export function useDemoSession(role: SessionRole) {
  const login = useQuery({
    queryKey: ['demo-session', role],
    queryFn: () => demoLogin(role),
    staleTime: Infinity,
    gcTime: 0,
  })
  const sessionRole = useSessionRole()
  const token = login.data

  useEffect(() => {
    if (token) sessionStore.getState().setSession(role, token)
  }, [role, token])

  const state: SessionState = login.isError
    ? { status: 'error', message: login.error instanceof Error ? login.error.message : 'Не удалось войти в систему' }
    : token && sessionRole === role
      ? { status: 'ready' }
      : { status: 'loading' }
  return { ...state, retry: () => void login.refetch() }
}
