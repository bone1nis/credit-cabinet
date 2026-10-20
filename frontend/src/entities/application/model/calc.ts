import { DTI_LIMIT, products } from './catalog'
import { plural } from '@/shared/lib'
import type { ApplicationForm, ProductId } from './types'

/** Аннуитетный платёж. rate — годовая ставка (0.19). */
export function annuityPayment(amount: number, termMonths: number, rate: number) {
  if (!amount || !termMonths) return 0
  const r = rate / 12
  return (amount * r) / (1 - Math.pow(1 + r, -termMonths))
}

/** Чистый денежный поток в месяц: (выручка − расходы) / 12. */
export function monthlyNetFlow(form: Pick<ApplicationForm, 'revenue' | 'expenses'>) {
  if (form.revenue === null || form.expenses === null) return null
  return (form.revenue - form.expenses) / 12
}

/** Долговая нагрузка: (новый платёж + текущие платежи) / чистый поток. */
export function debtLoad(newPayment: number, form: ApplicationForm) {
  const net = monthlyNetFlow(form)
  if (net === null || net <= 0) return null
  return (newPayment + (form.payments ?? 0)) / net
}

export function amountToRevenue(form: ApplicationForm) {
  return form.revenue && form.amount ? form.amount / form.revenue : null
}

export const requestedPayment = (form: ApplicationForm, productId: ProductId) =>
  annuityPayment(form.amount ?? 0, form.term ?? 0, products[productId].rate)

/**
 * Подсказка аналитику для встречного предложения (docs/04):
 * срок +12 мес. в пределах продукта, сумма под нагрузку до 35%.
 * Аналитик может изменить значения.
 */
export function suggestCounterOffer(form: ApplicationForm, productId: ProductId) {
  const product = products[productId]
  const requested = form.amount ?? 0
  const term = Math.min(product.termMax, Math.max(product.termMin, (form.term ?? 0) + 12))
  const net = monthlyNetFlow(form) ?? 0
  const target = net * DTI_LIMIT - (form.payments ?? 0)
  const r = product.rate / 12
  const round = (x: number) => Math.floor(x / 100_000) * 100_000
  const raw = target > 0 ? round((target * (1 - Math.pow(1 + r, -term))) / r) : round(requested * 0.8)
  const amount = Math.max(product.min, Math.min(raw, requested - 100_000))
  return { amount, term }
}

/** «5 лет 7 месяцев» по дате ДД.ММ.ГГГГ. Пустая строка, если дата не разобрана. */
export function companyAge(registeredAt: string, now: Date = new Date()) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(registeredAt)
  if (!m) return ''
  let total = (now.getFullYear() - Number(m[3])) * 12 + (now.getMonth() + 1 - Number(m[2]))
  if (now.getDate() < Number(m[1])) total -= 1
  if (total < 0) return ''
  const y = Math.floor(total / 12)
  const mo = total % 12
  const years = y ? `${y} ${plural(y, 'год', 'года', 'лет')}` : ''
  const mons = mo ? `${mo} ${plural(mo, 'месяц', 'месяца', 'месяцев')}` : ''
  return [years, mons].filter(Boolean).join(' ') || 'меньше месяца'
}
