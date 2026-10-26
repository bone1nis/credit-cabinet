export interface CashflowProjection {
  monthly: { month: string; income: number; expense: number; loan_payment: number; closing_balance: number;
    min_balance: number; payment_reserve: number; is_partial: boolean }[]
  daily: { date: string; balance: number }[]
  loan_payment: number
  minimum_balance: number
  cash_gap: number
  closing_balance: number
  first_gap_date: string | null
  min_operating_headroom: number | null
  min_payment_reserve: number | null
  receipts_after_horizon: number
  delayed_counterparty: string | null
}

export interface CashflowAnalysis {
  schema_version: string
  status: 'ok' | 'insufficient_data'
  data_origin: 'synthetic' | 'user_provided_unverified'
  model: { mode: 'history_forecast' | 'aggregate_estimate' | 'unavailable'; method: string | null;
    evaluation?: { folds: number; baseline_mae: number | null; candidate_mae: number | null; evaluation: string } }
  baseline: CashflowProjection | null
  scenario: CashflowProjection | null
  delta: Record<string, number> | null
  warnings: string[]
  assumptions?: string[]
  limitations: string[]
  signals: { id: string; kind: string; explanation: string; period: string | { from: string; to: string };
    reliability: 'low' | 'medium' | 'high'; reliability_note: string; evidence: Record<string, unknown>; values: Record<string, unknown> }[]
  recommendations: { source: string; text: string }[]
}

/** Сценарий стресс-теста: остальной вход ML backend собирает сам из выписки заявки и анкеты. */
export interface CashflowScenario {
  revenueDropPct: number
  expensesGrowthPct: number
  clientDelayDays: number
}

/** Текущие значения полей анкеты: пока черновик не сохранён, расчёт идёт по ним, а не по сохранённой версии. */
export interface CashflowInputs {
  revenue: number | null
  expenses: number | null
  payments: number | null
  amount: number | null
  term: number | null
}

/** Ответ POST /applications/{id}/cashflow: расчёт с кредитом и без кредита по одним и тем же данным. */
export interface ApplicationCashflow {
  /** statement — по операциям выписки; form_aggregates — оценка по годовым цифрам анкеты. */
  source: 'statement' | 'form_aggregates'
  periodFrom: string | null
  periodTo: string | null
  operations: number
  openingBalance: number
  loanAmount: number
  loanTerm: number
  rate: number
  monthlyPayment: number
  counterpartiesKnown: boolean
  withLoan: CashflowAnalysis
  withoutLoan: CashflowAnalysis
}
