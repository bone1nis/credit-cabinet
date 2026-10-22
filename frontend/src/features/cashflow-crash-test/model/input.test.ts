import { expect, it } from 'vitest'
import type { ApplicationForm, Product } from '@/entities/application'
import { buildCashflowInput, parseHistory, type ScenarioSettings } from './input'

const product = { rate: 0.17 } as Product
const form: ApplicationForm = { revenue: 1200000, expenses: 600000, payments: 5000, amount: 100000, term: 12,
  purpose: '', what: '', inn: '', company: null, contactName: '', position: '', phone: '', debt: 0, fromStatement: {}, consent: false }
const settings: ScenarioSettings = { openingBalance: 0, asOfDate: '2026-09-30', rent: 10000, purchases: 5000,
  revenueDrop: 20, rentGrowth: 10, purchasesGrowth: 15, delayDays: 30, amount: null, term: null }

it('преобразует годовые агрегаты и ставку без выдуманной истории или задержки неизвестного клиента', () => {
  const input = buildCashflowInput(form, product, settings, null)
  expect(input).toMatchObject({ opening_balance: 0, monthly_aggregates: { income: 100000, expense: 50000, rent: 10000, purchases: 5000 },
    existing_monthly_payment: 5000, loan: { amount: 100000, term_months: 12, annual_rate_pct: 17 }, scenario: { client_delay_days: 0 } })
  expect(input).not.toHaveProperty('transactions')
  expect(form.revenue).toBe(1200000)
})
it('не принимает отсутствие остатка, платежей и чрезмерные расходы категорий за нули', () => {
  expect(buildCashflowInput(form, product, { ...settings, openingBalance: null }, null)).toMatch(/остаток/)
  expect(buildCashflowInput({ ...form, payments: null }, product, settings, null)).toMatch(/платежи/)
  expect(buildCashflowInput(form, product, { ...settings, rent: 100000 }, null)).toMatch(/не должны превышать/)
})
it('история заменяет только источник краш-теста, ручной остаток приоритетнее файла', () => {
  const history = parseHistory({ transactions: [{ id: 'x', date: '2026-09-01', direction: 'income', amount: 100, counterparty: 'A' }],
    history_start: '2026-01-01', history_end: '2026-09-30', opening_balance: 999, data_origin: 'synthetic' })
  const input = buildCashflowInput(form, product, { ...settings, openingBalance: -100, amount: 50000, term: 24 }, history)
  expect(input).toMatchObject({ opening_balance: -100, data_origin: 'synthetic', transactions: history.transactions,
    scenario: { client_delay_days: 30, loan_amount: 50000, loan_term_months: 24 } })
  expect(input).not.toHaveProperty('monthly_aggregates')
  expect(buildCashflowInput(form, product, { ...settings, asOfDate: '2026-10-01' }, history)).toMatch(/конца загруженной истории/)
})
it('отклоняет неверный JSON истории и не переносит посторонние решения/оферы в запрос', () => {
  expect(() => parseHistory({ transactions: [{}] })).toThrow()
  const history = parseHistory({ transactions: [], history_start: '2026-01-01', history_end: '2026-09-30', score: 99, decision: 'approved' })
  expect(history).not.toHaveProperty('score')
  expect(history).not.toHaveProperty('decision')
})
