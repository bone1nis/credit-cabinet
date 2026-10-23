import { expect, it } from 'vitest'
import type { ApplicationForm, Product, WhatIfResponse } from '@/entities/application'
import { shownQuote, type QuoteSnapshot } from './shown-quote'

const product = { id: 'equipment', rate: 0.2 } as Product
const form = { amount: 4_500_000, term: 36 } as ApplicationForm
const result = (monthlyPayment: number, rate: number): WhatIfResponse => ({
  scoring: null, outlook: null, needsAnalyst: true, counterAmount: null, counterTerm: null,
  monthlyPayment, debtLoad: 0.3, explanation: '', trace: [], pricing: { rate, baseRate: 0.2, adjustments: [], complete: true },
} as unknown as WhatIfResponse)
const last: QuoteSnapshot = { product: 'equipment', amount: 4_500_000, term: 36, result: result(212_427, 0.21) }

it('А2: на шагах без расчёта (2–3) показывается последний расчёт банка с той же ставкой, а не локальный по базовой', () => {
  const shown = shownQuote(product, form, { status: 'idle', result: null }, last, 211_827)
  expect(shown).toMatchObject({ payment: 212_427, rate: 0.21, approx: false, load: null })
})

it('пока расчёта банка не было — локальный расчёт по ставке каталога с пометкой ≈', () => {
  const shown = shownQuote(product, form, { status: 'idle', result: null }, null, 211_827)
  expect(shown.approx).toBe(true)
  expect(shown.rate).toBe(0.2)
  expect(shown.payment).toBe(211_827)
})

it('другие сумма или срок — прежний расчёт не выдаётся за актуальный', () => {
  const shown = shownQuote(product, { ...form, amount: 3_000_000 }, { status: 'idle', result: null }, last, 211_827)
  expect(shown.approx).toBe(true)
  expect(shown.payment).not.toBe(212_427)
})

it('во время пересчёта прежние значения остаются на месте, приглушённо', () => {
  const shown = shownQuote(product, { ...form, amount: 3_000_000 }, { status: 'loading', result: null }, last, 211_827)
  expect(shown).toMatchObject({ payment: 212_427, load: 0.3, pending: true, approx: false })
})

it('после ошибки расчёта локальная цифра не подставляется', () => {
  const shown = shownQuote(product, { ...form, amount: 3_000_000 }, { status: 'error', result: null }, last, 211_827)
  expect(shown.payment).toBeNull()
})

it('готовый ответ показывается как есть', () => {
  const shown = shownQuote(product, form, { status: 'ready', result: result(200_000, 0.22) }, last, 211_827)
  expect(shown).toMatchObject({ payment: 200_000, rate: 0.22, approx: false, pending: false })
})
