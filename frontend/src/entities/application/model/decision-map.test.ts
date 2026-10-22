import { describe, expect, it } from 'vitest'
import { coveragePercent, decisionMapMode, tradeoff } from './decision-map'
import type { NavigatorCandidate, NavigatorDiagnosis } from './types'

const candidate = { candidateId: 'r:1' } as NavigatorCandidate
const nav = (extra: Partial<NavigatorDiagnosis>): NavigatorDiagnosis => ({
  revision: 'r', calculatedAt: '', state: 'current', originalRequestStatus: 'needs_review', obstacles: [], candidateState: 'complete', candidates: [candidate], ...extra,
})
const obstacle = (category: NavigatorDiagnosis['obstacles'][number]['category'], confirmation: NavigatorDiagnosis['obstacles'][number]['confirmation'] = 'confirmed') =>
  ({ code: 'x', category, confirmation, fields: [], period: null, message: '' })

describe('decisionMapMode', () => {
  it('варианты есть → options', () => expect(decisionMapMode(nav({}))).toBe('options'))
  it('исходный запрос проходит → passes, альтернативы не нужны', () =>
    expect(decisionMapMode(nav({ originalRequestStatus: 'passes_checks', candidates: [] }))).toBe('passes'))
  it('подтверждённый стоп-фактор → stop, даже если пришли кандидаты', () =>
    expect(decisionMapMode(nav({ obstacles: [obstacle('stop_factor')] }))).toBe('stop'))
  it('blocked → stop', () => expect(decisionMapMode(nav({ originalRequestStatus: 'blocked', candidates: [] }))).toBe('stop'))
  it('неполные данные → data, кандидаты не показываются', () => {
    expect(decisionMapMode(nav({ candidateState: 'incomplete' }))).toBe('data')
    expect(decisionMapMode(nav({ candidateState: 'not_evaluated', candidates: [] }))).toBe('data')
  })
  it('вариантов нет, запрос не проходит → none', () => expect(decisionMapMode(nav({ candidates: [] }))).toBe('none'))
  it('неподтверждённый стоп-фактор жёстким не считается', () =>
    expect(decisionMapMode(nav({ obstacles: [obstacle('stop_factor', 'unknown')] }))).toBe('options'))
})

describe('coveragePercent', () => {
  const base = { known: true, reason: null, purchaseCost: 2_000_000, ownFunds: 500_000, available: 1_500_000, uncovered: 500_000 }
  it('считает долю', () => expect(coveragePercent(base)).toBe(75))
  it('неизвестное покрытие — null, не 0', () => expect(coveragePercent({ ...base, known: false })).toBeNull())
  it('нет стоимости покупки — null', () => expect(coveragePercent({ ...base, purchaseCost: null })).toBeNull())
  it('не больше 100', () => expect(coveragePercent({ ...base, available: 3_000_000 })).toBe(100))
})

describe('tradeoff', () => {
  it('разница по сумме и сроку', () => expect(tradeoff({ amount: 1_000_000, term: 24 }, { amount: 1_300_000, term: 12 })).toEqual({ amountDelta: -300_000, termDelta: 12 }))
  it('нет данных запроса — null', () => expect(tradeoff({ amount: 1, term: 1 }, { amount: null, term: 12 })).toBeNull())
})
