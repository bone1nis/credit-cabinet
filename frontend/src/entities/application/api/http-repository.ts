import { request } from '@/shared/api'
import type { Application, CommandMeta } from '../model/types'
import type { ApplicationRepository } from './repository'

const headers = (meta: CommandMeta) => ({
  'Idempotency-Key': meta.operationId,
  'If-Match': String(meta.expectedVersion),
})

/**
 * HTTP-реализация по черновому контракту docs/api-draft.md.
 * Ошибки сервера пробрасываются как есть: подмены mock-ответами нет.
 */
export const httpRepository: ApplicationRepository = {
  list: (scope) => request<Application[]>(`/${scope}/applications`),
  get: (id) => request<Application>(`/applications/${encodeURIComponent(id)}`),
  saveDraft: (id, payload, meta) =>
    request<Application>(`/applications/${encodeURIComponent(id)}/draft`, {
      method: 'PUT',
      body: payload,
      headers: headers(meta),
    }),
  submit: (id, meta) =>
    request<Application>(`/applications/${encodeURIComponent(id)}/submit`, { method: 'POST', headers: headers(meta) }),
  provideDocuments: (id, documents, meta) =>
    request<Application>(`/applications/${encodeURIComponent(id)}/documents`, {
      method: 'POST',
      body: { documents },
      headers: headers(meta),
    }),
  decide: (id, decision, meta) =>
    request<Application>(`/applications/${encodeURIComponent(id)}/decision`, {
      method: 'POST',
      body: decision,
      headers: headers(meta),
    }),
  requestAiDraft: (id) =>
    request<Application>(`/applications/${encodeURIComponent(id)}/ai-draft`, { method: 'POST' }),
  respondToOffer: (id, response, meta) =>
    request<Application>(`/applications/${encodeURIComponent(id)}/offer-response`, {
      method: 'POST',
      body: { response },
      headers: headers(meta),
    }),
  respondToNavigator: (id, input, meta) =>
    request<Application>(`/applications/${encodeURIComponent(id)}/navigator-response`, {
      method: 'POST',
      body: input,
      headers: headers(meta),
    }),
  sign: (id, meta) =>
    request<Application>(`/applications/${encodeURIComponent(id)}/sign`, { method: 'POST', headers: headers(meta) }),
}
