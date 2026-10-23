import { useState } from 'react'
import type { ApplicationForm, Product, ProductId, WhatIfResponse } from '@/entities/application'
import type { WhatIfState } from './use-what-if'

/** Последний ответ what-if и условия, для которых он посчитан. */
export interface QuoteSnapshot {
  product: ProductId
  amount: number | null
  term: number | null
  result: WhatIfResponse
}

/** Что показывать в сводке: одна цифра платежа на всех шагах. */
export interface ShownQuote {
  payment: number | null
  load: number | null
  rate: number
  /** Расчёт на frontend по ставке каталога — только пока расчёта банка для этих условий ещё не было. */
  approx: boolean
  /** Идёт пересчёт: прежние значения остаются на месте, приглушённо. */
  pending: boolean
}

const fromSnapshot = (s: QuoteSnapshot, product: Product) => ({
  payment: s.result.monthlyPayment,
  load: s.result.debtLoad,
  rate: s.result.pricing?.rate ?? product.rate,
})

/**
 * Готовый ответ what-if — как есть. Пока идёт пересчёт — прежний ответ по тому же продукту (без скачков).
 * Шаги без расчёта (2–3) и ожидание сохранения — последний ответ для тех же суммы и срока.
 * Локальный «≈» — только если для этих условий расчёта банка не было; после ошибки чужие цифры не подставляются.
 */
export function shownQuote(product: Product, form: ApplicationForm, whatIf: Pick<WhatIfState, 'status' | 'result'>, last: QuoteSnapshot | null,
  /** Локальный платёж по ставке каталога (requestedPayment). */
  localPayment: number | null): ShownQuote {
  if (whatIf.status === 'ready' && whatIf.result)
    return { ...fromSnapshot({ product: product.id, amount: form.amount, term: form.term, result: whatIf.result }, product), approx: false, pending: false }
  const sameProduct = last !== null && last.product === product.id
  const sameTerms = sameProduct && last.amount === form.amount && last.term === form.term
  if (whatIf.status === 'loading' && sameProduct) return { ...fromSnapshot(last, product), approx: false, pending: true }
  if (sameTerms) return { ...fromSnapshot(last, product), load: whatIf.status === 'idle' ? null : last.result.debtLoad, approx: false, pending: whatIf.status === 'loading' }
  return { payment: whatIf.status === 'error' ? null : localPayment, load: null, rate: product.rate, approx: whatIf.status !== 'error', pending: whatIf.status === 'loading' }
}

/** Запоминает последний готовый ответ what-if (обновление состояния во время рендера — штатный приём React). */
export function useShownQuote(product: Product, form: ApplicationForm, whatIf: WhatIfState, localPayment: number | null): ShownQuote {
  const [last, setLast] = useState<QuoteSnapshot | null>(null)
  if (whatIf.status === 'ready' && whatIf.result && last?.result !== whatIf.result)
    setLast({ product: product.id, amount: form.amount, term: form.term, result: whatIf.result })
  return shownQuote(product, form, whatIf, last, localPayment)
}
