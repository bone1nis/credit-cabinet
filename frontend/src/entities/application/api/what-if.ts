import { request } from '@/shared/api'
import type { BankDecision, RateQuote, Scoring } from '../model/types'

export interface WhatIfResponse {
  scoring: Scoring | null
  outlook: BankDecision['kind'] | null
  needsAnalyst: boolean
  counterAmount: number | null
  counterTerm: number | null
  monthlyPayment: number
  debtLoad: number | null
  explanation: string
  trace: string[]
  pricing?: RateQuote | null
}

export async function calculateWhatIf(id: string, amount: number, term: number, signal?: AbortSignal): Promise<WhatIfResponse> {
  const result = await request<WhatIfResponse>(`/applications/${encodeURIComponent(id)}/what-if`, {
    method: 'POST', body: { amount, term }, signal,
  })
  if (!Number.isFinite(result.monthlyPayment) || result.monthlyPayment < 0
    || (result.debtLoad !== null && (!Number.isFinite(result.debtLoad) || result.debtLoad < 0))) {
    throw new Error('Банк вернул некорректный результат расчёта')
  }
  return result
}
