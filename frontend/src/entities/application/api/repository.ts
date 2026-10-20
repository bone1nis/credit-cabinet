import type {
  Application,
  Attachment,
  BankDecision,
  CommandMeta,
  DocumentKey,
  DraftPayload,
  OfferResponse,
} from '../model/types'

export type ListScope = 'client' | 'bank'

/**
 * Единственная точка доступа к заявкам для обеих ролей.
 * Реализации: mock (localStorage) и http (см. docs/api-draft.md).
 * Каждая команда принимает версию и ключ идемпотентности.
 */
export interface ApplicationRepository {
  list(scope: ListScope): Promise<Application[]>
  get(id: string): Promise<Application>
  saveDraft(id: string, payload: DraftPayload, meta: CommandMeta): Promise<Application>
  submit(id: string, meta: CommandMeta): Promise<Application>
  provideDocuments(
    id: string,
    documents: Partial<Record<DocumentKey, Attachment>>,
    meta: CommandMeta,
  ): Promise<Application>
  decide(id: string, decision: BankDecision, meta: CommandMeta): Promise<Application>
  respondToOffer(id: string, response: OfferResponse, meta: CommandMeta): Promise<Application>
  /** Подготовить черновик решения для аналитика (ИИ или правила). Есть только у backend. */
  requestAiDraft?(id: string): Promise<Application>
}

export interface FileRepository {
  upload(file: File): Promise<Attachment>
  download(attachment: Attachment): Promise<void>
}

export interface DemoControls {
  /** Возвращает демонстрационные данные к исходным. Только mock-режим. */
  reset(options?: { emptyClient?: boolean }): Promise<void>
}
