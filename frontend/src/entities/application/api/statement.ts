import { request } from '@/shared/api'
import type { StatementExtraction } from '../model/statement'
import type { Attachment } from '../model/types'

export function extractStatement(fileId: string, signal?: AbortSignal): Promise<StatementExtraction> {
  return request<StatementExtraction>(`/files/${encodeURIComponent(fileId)}/extract-statement`, { method: 'POST', signal })
}

/** Текст выписки в формате 1CClientBankExchange: backend сохраняет его как файл выписки, дальше — тот же разбор. */
export function saveStatementText(text: string): Promise<Attachment> {
  return request<Attachment>('/files/statement-text', { method: 'POST', body: { text } })
}

/** Обороты по счёту в Альфа-Банке по ИНН анкеты: файл выписки 1С сохраняется как документ (origin bank_turnover). 404 — оборотов нет. */
export function requestAccountTurnover(applicationId: string): Promise<Attachment> {
  return request<Attachment>(`/applications/${encodeURIComponent(applicationId)}/account-turnover`, { method: 'POST' })
}
