import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { analyzeCashflow } from '../api/analyze'
import type { CashflowInput } from './types'

export function useCashflow(input: CashflowInput | string, active: boolean) {
  const signature = active && typeof input !== 'string' ? JSON.stringify(input) : null
  const [settled, setSettled] = useState<string | null>(null)
  useEffect(() => {
    if (!signature) return
    const timer = setTimeout(() => setSettled(signature), 400)
    return () => clearTimeout(timer)
  }, [signature])
  const ready = signature !== null && signature === settled
  const query = useQuery({
    queryKey: ['cashflow', signature],
    queryFn: ({ signal }) => analyzeCashflow(JSON.parse(signature!) as CashflowInput, signal),
    enabled: ready, retry: false, gcTime: 0,
  })
  return {
    result: ready && !query.isFetching && !query.isError ? query.data : undefined,
    loading: signature !== null && (!ready || query.isFetching),
    error: ready && query.isError ? (query.error instanceof Error ? query.error.message : 'Не удалось рассчитать сценарий') : null,
    retry: () => void query.refetch(),
  }
}
