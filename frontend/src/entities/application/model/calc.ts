import { products } from './catalog'
import { plural } from '@/shared/lib'
import type { Application, ApplicationForm, ProductId, ScheduleRow } from './types'

/** Аннуитетный платёж. rate — годовая ставка (0.19). */
export function annuityPayment(amount: number, termMonths: number, rate: number) {
  if (!amount || !termMonths) return 0
  if (rate === 0) return amount / termMonths
  const r = rate / 12
  return (amount * r) / (1 - Math.pow(1 + r, -termMonths))
}

/**
 * Аннуитетный график, как LoanSchedule.Build в backend: суммы до копеек, последний платёж закрывает остаток.
 * Считаем в копейках целыми числами, чтобы не накапливать ошибку дробей.
 */
export function annuitySchedule(amount: number, termMonths: number, rate: number) {
  const rows: ScheduleRow[] = []
  if (!(amount > 0 && termMonths > 0)) return { rows, payment: 0, total: 0, overpayment: 0 }
  const r = rate / 12
  const regular = Math.round(annuityPayment(amount, termMonths, rate) * 100)
  let balance = Math.round(amount * 100)
  for (let n = 1; n <= termMonths; n++) {
    const interest = Math.round(balance * r)
    const principal = n === termMonths ? balance : Math.min(balance, regular - interest)
    balance -= principal
    rows.push({ number: n, payment: (principal + interest) / 100, principal: principal / 100, interest: interest / 100, balance: balance / 100 })
  }
  const total = rows.reduce((sum, row) => sum + Math.round(row.payment * 100), 0) / 100
  return { rows, payment: regular / 100, total, overpayment: Math.round((total - amount) * 100) / 100 }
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

export const requestedPayment = (form: ApplicationForm, productId: ProductId, rate: number = products[productId].rate) =>
  annuityPayment(form.amount ?? 0, form.term ?? 0, rate)

/** Ставка для расчётов по заявке: оффер → ставка заявки по политике банка → ставка каталога. */
export const applicationRate = (application: Pick<Application, 'product' | 'offer' | 'pricing'>, preferOffer = true) =>
  (preferOffer ? application.offer?.rate : null) ?? application.pricing?.rate ?? products[application.product].rate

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
