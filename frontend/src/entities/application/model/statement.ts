import type { ApplicationForm } from './types'

export type StatementFieldKey = 'revenue' | 'expenses' | 'payments'
export interface StatementField {
  value: number | null
  evidence: string | null
  page: number | null
  confidence: number | null
}
export interface StatementExtraction {
  /** parser — встроенный разбор формата обмена 1С без ML; model — внешний ML-обработчик. */
  source: 'model' | 'demo' | 'parser'
  model: string
  periodFrom: string | null
  periodTo: string | null
  fields: Record<StatementFieldKey, StatementField>
  warnings: string[]
  /** Счета клиента из выписки 1С (номер замаскирован) и итоги банка; только у встроенного разбора. */
  accounts?: StatementAccount[] | null
  operationsCount?: number | null
}
export interface StatementAccount {
  number: string
  from: string | null
  to: string | null
  openingBalance: number | null
  totalIn: number | null
  totalOut: number | null
  closingBalance: number | null
}
export function statementPatch(form: ApplicationForm, extraction: StatementExtraction, selected: Record<StatementFieldKey, boolean>): Partial<ApplicationForm> {
  const patch: Partial<ApplicationForm> = {}, fromStatement = { ...form.fromStatement }
  for (const key of ['revenue', 'expenses', 'payments'] as const) {
    const value = extraction.fields[key].value
    if (selected[key] && value !== null) { patch[key] = value; fromStatement[key] = true }
  }
  return Object.keys(patch).length ? { ...patch, fromStatement } : {}
}
