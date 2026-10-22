import { request } from '@/shared/api'
import { useMutation } from '@tanstack/react-query'
import { useCallback, useEffect, useRef } from 'react'

export interface Operation<A extends unknown[], R> {
  run: (...args: A) => Promise<R | undefined>
  pending: boolean
  error: string | null
  clearError: () => void
}

/**
 * Запускает асинхронное действие пользователя (мутация TanStack Query).
 * - пока действие выполняется, повторные вызовы игнорируются (двойной клик);
 * - fn получает operationId: он не меняется, пока действие не завершилось успехом,
 *   поэтому повтор после сбоя сети уйдёт с тем же ключом идемпотентности.
 */
export function useOperation<A extends unknown[], R>(
  fn: (operationId: string, ...args: A) => Promise<R>,
): Operation<A, R> {
  const latest = useRef(fn)
  useEffect(() => {
    latest.current = fn
  })
  const operationId = useRef<string | null>(null)
  const inFlight = useRef(false)

  const mutation = useMutation({
    mutationFn: async (args: A) => {
      operationId.current ??= (await request<{ id: string }>('/operations', { method: 'POST' })).id
      const result = await latest.current(operationId.current, ...args)
      operationId.current = null
      return result
    },
  })
  const { mutateAsync, reset } = mutation

  const run = useCallback(
    async (...args: A) => {
      if (inFlight.current) return undefined
      inFlight.current = true
      try {
        return await mutateAsync(args)
      } catch {
        return undefined
      } finally {
        inFlight.current = false
      }
    },
    [mutateAsync],
  )

  return {
    run,
    pending: mutation.isPending,
    error: mutation.error ? (mutation.error instanceof Error ? mutation.error.message : 'Не удалось выполнить действие') : null,
    clearError: reset,
  }
}
