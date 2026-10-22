import type { NavigatorCandidate, NavigatorDiagnosis } from './types'

/**
 * Состояние карты решений — только отображение того, что вернул backend; допустимость вариантов не пересчитывается.
 * stop: подтверждённый стоп-фактор или blocked, вариантов нет. data: данных недостаточно (incomplete / not_evaluated), вариантов нет.
 * passes: исходный запрос проходит проверки (это не оффер банка). options: есть проверенные варианты. none: вариантов в продукте нет.
 */
export type DecisionMapMode = 'stop' | 'data' | 'passes' | 'options' | 'none'

export function decisionMapMode(navigator: NavigatorDiagnosis): DecisionMapMode {
  const hardStop = navigator.originalRequestStatus === 'blocked'
    || navigator.obstacles.some((o) => o.category === 'stop_factor' && o.confirmation === 'confirmed')
  if (hardStop) return 'stop'
  if (navigator.candidateState !== 'complete') return 'data'
  if (navigator.originalRequestStatus === 'passes_checks') return 'passes'
  return navigator.candidates.length ? 'options' : 'none'
}

/** Доля стоимости покупки, закрытая кредитом и своими средствами; null, если покрытие неизвестно. */
export function coveragePercent(c: NavigatorCandidate['coverage']): number | null {
  if (!c.known || c.purchaseCost == null || c.purchaseCost <= 0 || c.available == null) return null
  return Math.min(100, Math.round((c.available / c.purchaseCost) * 100))
}

/** Разница по сумме и сроку относительно запроса — только факты заявки, без сравнения платежей и переплаты. */
export function tradeoff(candidate: Pick<NavigatorCandidate, 'amount' | 'term'>, requested: { amount: number | null; term: number | null }) {
  if (requested.amount == null || requested.term == null) return null
  return { amountDelta: candidate.amount - requested.amount, termDelta: candidate.term - requested.term }
}
