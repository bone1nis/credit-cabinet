export type ProductId = 'working' | 'equipment' | 'express'
export type DocumentKey = 'invoice' | 'statement' | 'reports' | 'lease' | 'osv'

/** 14 статусов из docs/02 handoff. Часть из них (системные) в демо только пишется в историю. */
export type ApplicationStatus =
  | 'draft'
  | 'submitted'
  | 'completeness'
  | 'need_docs'
  | 'enrichment'
  | 'scoring'
  | 'decision'
  | 'manual_review'
  | 'approved'
  | 'counter_offer'
  | 'declined'
  | 'signing'
  | 'issued'
  | 'closed'

export type OfferReason = 'revenue' | 'dti' | 'history'
export type DeclineReason = 'revenue' | 'dti' | 'history' | 'documents'

export interface Attachment {
  id: string
  name: string
  size: number
  mimeType: string
  uploadedAt: string
  /** Кем и когда добавлен документ: вместе с заявкой, из автозаполнения или по запросу банка. */
  origin: 'application' | 'statement-autofill' | 'requested'
  /** Демонстрационное имя без содержимого файла. */
  demo?: boolean
}

export interface CompanyInfo {
  source: 'registry' | 'manual'
  name: string
  inn: string
  ogrn?: string
  director?: string
  /** ДД.ММ.ГГГГ */
  registeredAt: string
  okved: string
  address: string
}

export interface ApplicationForm {
  amount: number | null
  term: number | null
  purpose: string
  what: string
  inn: string
  company: CompanyInfo | null
  contactName: string
  position: string
  phone: string
  revenue: number | null
  expenses: number | null
  debt: number | null
  payments: number | null
  /** Какие показатели подставлены из выписки (демо). */
  fromStatement: Partial<Record<'revenue' | 'expenses' | 'payments', true>>
  consent: boolean
}

export interface Offer {
  amount: number
  term: number
  /** null для одобрения на запрошенных условиях. */
  reason: OfferReason | null
  comment: string
  validUntil: string
}

export interface Decline {
  reasons: DeclineReason[]
  comment: string
}

export interface DocumentRequest {
  documents: DocumentKey[]
  comment: string
  requestedAt: string
}

export interface HistoryEntry {
  at: string
  actor: string
  from: ApplicationStatus | null
  to: ApplicationStatus
  text: string
}

export interface Application {
  id: string
  number: string
  /** Чья это заявка. В mock-режиме «чужие» заявки видны только банку. */
  ownership: 'client' | 'other'
  product: ProductId
  status: ApplicationStatus
  /** Растёт на каждое изменение; используется для проверки конфликтов (If-Match). */
  version: number
  form: ApplicationForm
  documents: Partial<Record<DocumentKey, Attachment>>
  step: number
  maxStep: number
  createdAt: string
  updatedAt: string
  submittedAt?: string
  history: HistoryEntry[]
  /** Условия, которые видит клиент: предложение при `counter_offer` или одобренные условия при `approved`. */
  offer?: Offer
  decline?: Decline
  documentRequest?: DocumentRequest
  /** Служебное: ключи уже применённых операций (идемпотентность mock-реализации). */
  operationIds: string[]
}

export type BankDecision =
  | { kind: 'approve'; comment: string }
  | { kind: 'counter_offer'; amount: number; term: number; reason: OfferReason; comment: string }
  | { kind: 'request_documents'; documents: DocumentKey[]; comment: string }
  | { kind: 'decline'; reasons: DeclineReason[]; comment: string }

export interface DraftPayload {
  product: ProductId
  form: ApplicationForm
  documents: Partial<Record<DocumentKey, Attachment>>
  step: number
  maxStep: number
}

export type OfferResponse = 'accept' | 'decline'

export interface CommandMeta {
  /** Версия, на которой основано действие. Для создания черновика — 0. */
  expectedVersion: number
  /** Ключ идемпотентности: повтор с тем же ключом не создаёт дубликат. */
  operationId: string
}
