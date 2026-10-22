import { describe, expect, it } from 'vitest'
import { diagnosisCopy, fieldLabel, visibleObstacles } from './diagnosis-copy'
import type { NavigatorDiagnosis } from './types'

const diagnosis = (over: Partial<NavigatorDiagnosis> = {}): NavigatorDiagnosis => ({
  revision: 'r', calculatedAt: '2026-10-22T00:00:00Z', state: 'current', originalRequestStatus: 'needs_review',
  obstacles: [{ code: 'debt_load_limit', category: 'debt_load', confirmation: 'confirmed', fields: ['form.revenue'], period: null, message: 'm' }],
  candidateState: 'not_evaluated', candidates: [], ...over,
})

describe('пояснения диагностики', () => {
  it('для каждой группы есть что сделать и что не поможет', () => {
    for (const category of ['data', 'product', 'amount', 'debt_load', 'stop_factor'] as const) {
      const copy = diagnosisCopy({ category, code: 'x' })
      expect(copy.title && copy.action && copy.wontHelp, category).toBeTruthy()
    }
  })

  it('удлинение срока не выдаётся за способ снять лимит суммы или стоп-фактор', () => {
    expect(diagnosisCopy({ category: 'amount', code: 'amount_limit' }).wontHelp).toMatch(/срок/i)
    expect(diagnosisCopy({ category: 'stop_factor', code: 'confirmed_stop' }).wontHelp).toMatch(/больший срок/)
  })

  it('код уточняет текст группы, остальные части сохраняются', () => {
    const copy = diagnosisCopy({ category: 'data', code: 'revenue_registry_mismatch' })
    expect(copy.title).toMatch(/реестр/)
    expect(copy.wontHelp).toBe(diagnosisCopy({ category: 'data', code: 'other' }).wontHelp)
  })

  it('метки полей понятны, неизвестный путь показывается как есть', () => {
    expect(fieldLabel('form.revenue')).toBe('Выручка за 12 месяцев')
    expect(fieldLabel('unknown.path')).toBe('unknown.path')
  })

  it('устаревшая или отсутствующая диагностика не показывается', () => {
    expect(visibleObstacles(null)).toEqual([])
    expect(visibleObstacles(diagnosis({ state: 'stale' }))).toEqual([])
    expect(visibleObstacles(diagnosis())).toHaveLength(1)
  })
})
