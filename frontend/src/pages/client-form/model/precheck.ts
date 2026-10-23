import type { WhatIfState } from './use-what-if'

/**
 * Что показывает блок «Предварительная проверка» — только отображение ответа backend:
 * допустимость и встречные условия здесь не вычисляются.
 * consent: согласия нет, исход не показываем (даже если backend уже знает стоп-фактор).
 * basic: полной проверки нет (scoring=null) — только платёж и нагрузка.
 * review: оценка есть, автоматического исхода нет — заявку рассмотрит сотрудник.
 */
export type PrecheckView =
  | { kind: 'error' }
  | { kind: 'consent' }
  | { kind: 'loading' }
  | { kind: 'decline'; reason: string }
  | { kind: 'basic' }
  | { kind: 'approve' }
  | { kind: 'counter'; amount: number; term: number }
  | { kind: 'review' }

export function precheckView(consent: boolean, state: Pick<WhatIfState, 'status' | 'result'>): PrecheckView {
  if (state.status === 'error') return { kind: 'error' }
  if (!consent) return { kind: 'consent' }
  const result = state.result
  if (state.status !== 'ready' || !result) return { kind: 'loading' }
  if (result.outlook === 'decline') return { kind: 'decline', reason: result.explanation }
  if (result.scoring === null) return { kind: 'basic' }
  if (result.outlook === 'approve' && !result.needsAnalyst) return { kind: 'approve' }
  if (result.outlook === 'counter_offer' && result.counterAmount !== null && result.counterTerm !== null)
    return { kind: 'counter', amount: result.counterAmount, term: result.counterTerm }
  return { kind: 'review' }
}
