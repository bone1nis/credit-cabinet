import { annuityPayment } from '@/entities/application'
import { formatNumber } from '@/shared/lib'

/**
 * Пример для hero и story: «Пекарня Восход», кредит на оборудование. Значения демонстрационные, но согласованы между собой:
 * запрос 4,5 млн ₽ на 36 мес. даёт нагрузку 48% при пороге 35%, вариант 2,9 млн ₽ — 34%.
 * Платёж считает та же аннуитетная формула, что и в заявке (`annuityPayment`).
 */
export const example = {
  company: 'Пекарня Восход',
  product: 'кредит на оборудование',
  rate: 0.21,
  term: 36,
  request: 4_500_000,
  variant: 2_900_000,
  /** Ежемесячные поступления и платежи по действующим кредитам, ₽. */
  income: 430_000,
  existing: 36_900,
  threshold: 0.35,
} as const

export const paymentOf = (amount: number, term: number = example.term) => annuityPayment(amount, term, example.rate)
/** Долговая нагрузка в процентах: действующие платежи плюс новый платёж к поступлениям. */
export const loadOf = (amount: number, term: number = example.term) => ((example.existing + paymentOf(amount, term)) / example.income) * 100
/** Наибольшая сумма, которая на данный срок укладывается в порог нагрузки. */
export const maxAmountFor = (term: number) => (example.threshold * example.income - example.existing) / paymentOf(1, term)

export const mln = (n: number) => (n / 1_000_000).toFixed(1).replace('.', ',')
export const rub = (n: number) => formatNumber(Math.round(n))
