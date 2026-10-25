import type { CashflowProjection } from './types'
import { rub } from '@/shared/lib'

/** «2027-02-28» → «28.02.2027». */
export const day = (iso: string) => iso.split('-').reverse().join('.')
export const money = (value: number | null | undefined) => (value == null ? '—' : rub(Math.round(value)))

/** Точки графика остатка: по дням, если есть, иначе по месяцам (остаток на конец месяца). */
export const balanceSeries = (p: CashflowProjection | null | undefined) =>
  !p ? [] : p.daily.length > 1 ? p.daily : p.monthly.map((m) => ({ date: m.month, balance: m.closing_balance }))

export const gapPoint = (p: CashflowProjection | null | undefined) =>
  p?.first_gap_date ? { date: p.first_gap_date, amount: p.cash_gap } : null
