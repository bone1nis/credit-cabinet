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

/** Колонка сравнения. null — значения нет в данных backend: в интерфейсе «Не рассчитано», а не придуманная цифра. */
export interface CompareColumn {
  key: string
  label: string
  amount: number
  term: number
  rate: number | null
  payment: number | null
  /** Платёж приблизительный: тот же расчёт, что в блоке предложения и на шаге «Проверка» (только исходный запрос). */
  paymentApprox: boolean
  overpayment: number | null
  total: number | null
  amountDelta: number | null
  termDelta: number | null
}

/**
 * Сравнение «Исходный запрос / Вариант 1 / Вариант 2». У исходного запроса backend не отдаёт график, поэтому переплата и общая
 * выплата остаются null. Платёж исходного запроса передаёт вызывающий (приблизительный, как в блоке предложения) — или null;
 * ставка исходного запроса — только если ставка заявки рассчитана полностью.
 * Не более двух вариантов; порядок — как пришёл от backend.
 */
export function compareColumns(
  original: { amount: number; term: number; rate: number | null; payment?: number | null },
  candidates: NavigatorCandidate[],
  titles: Record<NavigatorCandidate['kind'], string>,
): CompareColumn[] {
  const first: CompareColumn = {
    key: 'original', label: 'Исходный запрос', amount: original.amount, term: original.term, rate: original.rate,
    payment: original.payment ?? null, paymentApprox: original.payment != null, overpayment: null, total: null, amountDelta: null, termDelta: null,
  }
  return [first, ...candidates.slice(0, 2).map((c, i): CompareColumn => ({
    key: c.candidateId, label: `Вариант ${i + 1} · ${titles[c.kind]}`, amount: c.amount, term: c.term, rate: c.annualRate,
    payment: c.regularPayment, paymentApprox: false, overpayment: c.interestTotal, total: c.totalRepayment,
    amountDelta: c.amount - original.amount, termDelta: c.term - original.term,
  }))]
}
