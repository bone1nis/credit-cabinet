import { rub } from '@/shared/lib'
import type { NavigatorCandidate, NotSuitableReason } from './types'

export const notSuitableReasons: Record<NotSuitableReason, string> = {
  need_full_amount: 'Нужна вся сумма',
  payment_too_high: 'Слишком большой платёж',
  too_expensive: 'Слишком дорого',
  other: 'Другое',
}

export const kindTitle = { lower_amount: 'Меньшая сумма', longer_term: 'Больший срок' } as const
export const kopecks = (value: number) => rub(Math.round(value))
export const percent = (rate: number) => `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(rate * 100)}%`

export function coverageText(c: NavigatorCandidate['coverage']) {
  if (!c.known) return `Недостаточно данных для оценки покрытия: ${c.reason?.toLowerCase() ?? 'не указаны стоимость покупки и свои средства'}.`
  const own = c.ownFunds ? ` и свои ${rub(c.ownFunds)}` : ''
  return c.uncovered
    ? `Покупка ${rub(c.purchaseCost ?? 0)}: кредит${own} закрывают ${rub(c.available ?? 0)}, не покрыто ${rub(c.uncovered)}.`
    : `Покупка ${rub(c.purchaseCost ?? 0)} полностью покрывается: кредит${own}.`
}
