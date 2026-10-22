import { request } from '@/shared/api'
import type { CashflowAnalysis, CashflowInput } from '../model/types'

export async function analyzeCashflow(financialData: CashflowInput, signal: AbortSignal): Promise<CashflowAnalysis> {
  const response = await request<{ analysis: CashflowAnalysis }>('/cashflow/analyze', {
    method: 'POST', body: { financialData }, signal,
  })
  const result = response.analysis
  if (!result || result.schema_version !== '1.0' || !['ok', 'insufficient_data'].includes(result.status)) {
    throw new Error('Не удалось прочитать результат краш-теста')
  }
  return result
}
