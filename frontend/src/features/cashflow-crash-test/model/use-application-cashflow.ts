import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { analyzeApplicationCashflow } from '../api/analyze'
import type { CashflowInputs, CashflowScenario } from './types'

/**
 * Расчёт с паузой 400 мс после последнего изменения сценария или полей анкеты (inputs). Пока идёт пересчёт, прежние цифры остаются на месте
 * (placeholderData), чтобы блок не прыгал. Ошибка не мешает анкете: показывается текст и повтор.
 */
export function useApplicationCashflow(id: string, scenario: CashflowScenario, statementFileId: string | null = null,
  inputs: CashflowInputs | null = null, enabled = true) {
  const signature = enabled ? JSON.stringify([id, scenario, statementFileId, inputs]) : null
  const [settled, setSettled] = useState<string | null>(null)
  useEffect(() => {
    if (!signature) return
    const timer = setTimeout(() => setSettled(signature), 400)
    return () => clearTimeout(timer)
  }, [signature])
  const query = useQuery({
    queryKey: ['application-cashflow', settled],
    queryFn: ({ signal }) => analyzeApplicationCashflow(id, scenario, statementFileId, inputs, signal),
    enabled: settled !== null && settled === signature,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 60_000,
  })
  return {
    result: query.data,
    pending: signature !== null && (settled !== signature || query.isFetching),
    error: query.isError ? (query.error instanceof Error ? query.error.message : 'Не удалось рассчитать сценарий') : null,
    retry: () => void query.refetch(),
  }
}
