import { request } from '@/shared/api'
import { useCallback, useEffect, useRef, useState } from 'react'

export interface Operation<A extends unknown[], R> {
  run: (...args: A) => Promise<R | undefined>
  pending: boolean
  error: string | null
  clearError: () => void
}

/**
 * Запускает асинхронное действие пользователя.
 * - пока действие выполняется, повторные вызовы игнорируются (двойной клик);
 * - fn получает operationId: он не меняется, пока действие не завершилось успехом,
 *   поэтому повтор после сбоя сети уйдёт с тем же ключом идемпотентности.
 */
export function useOperation<A extends unknown[], R>(
  fn: (operationId: string, ...args: A) => Promise<R>,
): Operation<A, R> {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)
  const operationId = useRef<string | null>(null)
  const latest = useRef(fn)
  useEffect(() => {
    latest.current = fn
  })

  const run = useCallback(async (...args: A) => {
    if (inFlight.current) return undefined
    inFlight.current = true
    setPending(true)
    setError(null)
    try {
      operationId.current ??= (await request<{ id: string }>('/operations', { method: 'POST' })).id
      const result = await latest.current(operationId.current, ...args)
      operationId.current = null
      return result
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось выполнить действие')
      return undefined
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }, [])

  const clearError = useCallback(() => setError(null), [])
  return { run, pending, error, clearError }
}
