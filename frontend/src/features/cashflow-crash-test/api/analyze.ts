import { request } from '@/shared/api'
import type { ApplicationCashflow, CashflowInputs, CashflowScenario } from '../model/types'

/**
 * Стресс-тест по заявке. statementFileId — только что загруженная выписка, inputs — значения полей на экране:
 * оба нужны, пока черновик ещё не сохранён. Пустые значения backend берёт из сохранённой анкеты.
 */
export async function analyzeApplicationCashflow(id: string, scenario: CashflowScenario, statementFileId: string | null,
  inputs: CashflowInputs | null, signal?: AbortSignal) {
  const filled = Object.fromEntries(Object.entries(inputs ?? {}).filter(([, v]) => v !== null))
  const result = await request<ApplicationCashflow>(`/applications/${encodeURIComponent(id)}/cashflow`, {
    method: 'POST', body: { ...scenario, ...filled, statementFileId }, signal,
  })
  for (const analysis of [result.withLoan, result.withoutLoan])
    if (!analysis || analysis.schema_version !== '1.0' || !['ok', 'insufficient_data'].includes(analysis.status))
      throw new Error('Не удалось прочитать результат стресс-теста')
  return result
}
