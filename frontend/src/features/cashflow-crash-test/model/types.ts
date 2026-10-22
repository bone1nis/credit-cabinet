export interface CashflowTransaction {
  id?: string
  date: string
  direction: 'income' | 'expense'
  amount: number
  category?: string | null
  counterparty?: string | null
}

export interface CashflowHistory {
  transactions: CashflowTransaction[]
  history_start: string
  history_end: string
  data_origin?: string
  opening_balance?: number
}

export interface CashflowInput {
  opening_balance: number
  existing_monthly_payment: number
  as_of_date: string
  horizon_months: number
  loan: { amount: number; term_months: number; annual_rate_pct: number }
  scenario: { revenue_drop_pct: number; rent_growth_pct: number; purchases_growth_pct: number;
    client_delay_days: number; loan_amount: number; loan_term_months: number }
  monthly_aggregates?: { income: number; expense: number; rent: number; purchases: number }
  transactions?: CashflowTransaction[]
  history_start?: string
  history_end?: string
  data_origin?: string
}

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
