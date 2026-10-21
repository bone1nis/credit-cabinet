import { describe, expect, it } from 'vitest'
import { createDraft, isInProgress, isSystemStage, needsClientAction } from './transitions'
import type { Application, ApplicationStatus } from './types'

const inStatus = (status: ApplicationStatus): Application => ({ ...createDraft('equipment', new Date('2026-10-21T00:00:00Z'), undefined, 'server-test-id'), status })

describe('автоматические этапы', () => {
  it('идущая проверка — заявка в работе: клиент не может подать вторую, пока она не завершена', () => {
    for (const status of ['submitted', 'completeness', 'enrichment', 'scoring', 'decision'] as const) {
      expect(isInProgress(inStatus(status)), status).toBe(true)
      expect(isSystemStage(inStatus(status)), status).toBe(true)
      expect(needsClientAction(inStatus(status)), status).toBe(false) // клиенту делать нечего
    }
  })

  it('решение человека и итоговые статусы — не автоматические этапы', () => {
    for (const status of ['draft', 'manual_review', 'need_docs', 'counter_offer', 'approved', 'signing', 'issued', 'declined', 'closed'] as const)
      expect(isSystemStage(inStatus(status)), status).toBe(false)
  })

  it('отказ и закрытие не блокируют новую заявку', () => {
    expect(isInProgress(inStatus('declined'))).toBe(false)
    expect(isInProgress(inStatus('closed'))).toBe(false)
    expect(isInProgress(inStatus('signing'))).toBe(true)
    expect(needsClientAction(inStatus('signing'))).toBe(true)
    expect(isInProgress(inStatus('issued'))).toBe(false)
    expect(needsClientAction(inStatus('issued'))).toBe(false)
  })
})
