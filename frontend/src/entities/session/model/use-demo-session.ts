import { useCallback, useEffect, useState } from 'react'
import { env } from '@/shared/config'
import { demoLogin } from '../api/demo-login'
import type { SessionRole } from './types'

export type SessionState =
  | { status: 'loading' }
  | { status: 'ready' }
  | { status: 'error'; message: string }

/** Выполняет демонстрационный вход при открытии кабинета роли и при её смене. */
export function useDemoSession(role: SessionRole) {
  const [attempt, setAttempt] = useState(0)
  const key = `${role}:${attempt}`
  // Результат относится к конкретной паре «роль + попытка»: при смене роли он считается устаревшим сам.
  const [result, setResult] = useState<{ key: string; error?: string } | null>(null)

  useEffect(() => {
    if (env.apiMode !== 'http') return
    let cancelled = false
    demoLogin(role).then(
      () => !cancelled && setResult({ key }),
      (e: unknown) =>
        !cancelled && setResult({ key, error: e instanceof Error ? e.message : 'Не удалось войти в систему' }),
    )
    return () => {
      cancelled = true
    }
  }, [role, key])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  const state: SessionState =
    env.apiMode !== 'http'
      ? { status: 'ready' }
      : result?.key !== key
        ? { status: 'loading' }
        : result.error
          ? { status: 'error', message: result.error }
          : { status: 'ready' }
  return { ...state, retry }
}
