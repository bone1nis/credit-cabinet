import { request } from '@/shared/api'
import type { ApplicationCashflow, CashflowScenario } from '../model/types'

/** Стресс-тест по заявке. statementFileId — только что загруженная выписка, пока черновик ещё не сохранён. */
export async function analyzeApplicationCashflow(id: string, scenario: CashflowScenario, statementFileId: string | null, signal?: AbortSignal) {
  const result = await request<ApplicationCashflow>(`/applications/${encodeURIComponent(id)}/cashflow`, {
    method: 'POST', body: { ...scenario, statementFileId }, signal,
  })
  for (const analysis of [result.withLoan, result.withoutLoan])
    if (!analysis || analysis.schema_version !== '1.0' || !['ok', 'insufficient_data'].includes(analysis.status))
      throw new Error('Не удалось прочитать результат стресс-теста')
  return result
}
