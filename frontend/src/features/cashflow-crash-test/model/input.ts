import type { ApplicationForm, Product } from '@/entities/application'
import type { CashflowHistory, CashflowInput } from './types'

export interface ScenarioSettings {
  openingBalance: number | null
  asOfDate: string
  rent: number
  purchases: number
  revenueDrop: number
  rentGrowth: number
  purchasesGrowth: number
  delayDays: number
  amount: number | null
  term: number | null
}

export function parseHistory(value: unknown): CashflowHistory {
  if (!value || typeof value !== 'object' || !('transactions' in value)
    || !Array.isArray(value.transactions) || value.transactions.length > 20000
    || !('history_start' in value) || typeof value.history_start !== 'string'
    || !('history_end' in value) || typeof value.history_end !== 'string') {
    throw new Error('Нужен JSON с transactions, history_start и history_end. Формат описан в инструкции ML.')
  }
  for (const row of value.transactions) {
    if (!row || typeof row !== 'object' || !Number.isFinite(row.amount) || row.amount <= 0
      || !['income', 'expense'].includes(row.direction) || typeof row.date !== 'string') {
      throw new Error('Проверьте суммы, даты и направление операций в JSON')
    }
  }
  // The server performs full validation. Pick only financial history, never an offer or a decision.
  return {
    transactions: value.transactions, history_start: value.history_start, history_end: value.history_end,
    data_origin: 'data_origin' in value && value.data_origin === 'synthetic' ? 'synthetic' : undefined,
    opening_balance: 'opening_balance' in value && typeof value.opening_balance === 'number'
      && Number.isFinite(value.opening_balance) ? value.opening_balance : undefined,
  }
}

export function buildCashflowInput(form: ApplicationForm, product: Product, settings: ScenarioSettings,
  history: CashflowHistory | null): CashflowInput | string {
  if (settings.openingBalance === null || !Number.isFinite(settings.openingBalance)) return 'Укажите остаток денег на дату расчёта'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(settings.asOfDate)) return 'Укажите дату остатка'
  if (form.payments === null || form.payments < 0) return 'Укажите текущие ежемесячные платежи в анкете; если их нет — 0'
  if (form.amount === null || form.term === null || form.amount <= 0 || !Number.isInteger(form.term) || form.term < 1) return 'Укажите сумму и срок кредита на первом шаге'
  const amount = settings.amount ?? form.amount, term = settings.term ?? form.term
  if (!Number.isFinite(amount) || amount < 0 || amount > 1e9 || !Number.isInteger(term) || term < 1 || term > 360) return 'Проверьте сумму и срок сценария'
  if ([settings.rent, settings.purchases].some(v => !Number.isFinite(v) || v < 0)) return 'Расходы категорий не могут быть отрицательными'
  const knownClient = history?.transactions.some(tx => tx.direction === 'income' && tx.counterparty)
  const data: CashflowInput = {
    opening_balance: settings.openingBalance, as_of_date: settings.asOfDate,
    existing_monthly_payment: form.payments, horizon_months: 6,
    // Product.rate is a fraction; the cashflow contract expects percent per year.
    loan: { amount: form.amount, term_months: form.term, annual_rate_pct: product.rate * 100 },
    scenario: { revenue_drop_pct: settings.revenueDrop, rent_growth_pct: settings.rentGrowth,
      purchases_growth_pct: settings.purchasesGrowth, client_delay_days: knownClient ? settings.delayDays : 0,
      loan_amount: amount, loan_term_months: term },
  }
  if (history) {
    if (settings.asOfDate !== history.history_end) return 'Остаток должен соответствовать дате конца загруженной истории'
    Object.assign(data, history)
    // The explicit balance in the form wins over the optional value in the uploaded file.
    data.opening_balance = settings.openingBalance
  } else {
    if (form.revenue === null || form.expenses === null || form.revenue < 0 || form.expenses < 0) return 'Укажите годовую выручку и расходы в анкете'
    if (settings.rent + settings.purchases > form.expenses / 12) return 'Аренда и закупки не должны превышать общие расходы за месяц'
    data.monthly_aggregates = { income: form.revenue / 12, expense: form.expenses / 12,
      rent: settings.rent, purchases: settings.purchases }
  }
  return data
}
