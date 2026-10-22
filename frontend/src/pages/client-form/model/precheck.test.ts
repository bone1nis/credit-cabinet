import { expect, it } from 'vitest'
import type { WhatIfResponse } from '@/entities/application'
import { precheckView } from './precheck'

const scoring = { score: 80, riskLevel: 'low', probabilityOfDefault: 0.03, factors: [], modelVersion: 'stub-rules-v0', isStub: true } as unknown as WhatIfResponse['scoring']
const result = (patch: Partial<WhatIfResponse>): WhatIfResponse => ({
  scoring, outlook: null, needsAnalyst: true, counterAmount: null, counterTerm: null,
  monthlyPayment: 100_000, debtLoad: 0.2, explanation: 'Текст правил', trace: [], ...patch,
})
const ready = (patch: Partial<WhatIfResponse>) => ({ status: 'ready' as const, result: result(patch) })

it('ошибка расчёта показывается и до, и после согласия', () => {
  expect(precheckView(false, { status: 'error', result: null })).toEqual({ kind: 'error' })
  expect(precheckView(true, { status: 'error', result: null })).toEqual({ kind: 'error' })
})
it('без согласия исход не показывается, даже если backend уже знает стоп-фактор', () => {
  expect(precheckView(false, ready({ outlook: 'decline', needsAnalyst: false, scoring: null }))).toEqual({ kind: 'consent' })
  expect(precheckView(false, { status: 'loading', result: null })).toEqual({ kind: 'consent' })
})
it('после согласия до готового ответа — проверка идёт', () => {
  expect(precheckView(true, { status: 'loading', result: null })).toEqual({ kind: 'loading' })
  expect(precheckView(true, { status: 'idle', result: null })).toEqual({ kind: 'loading' })
})
it('отказ берёт причину из explanation, в том числе без оценки', () => {
  expect(precheckView(true, ready({ outlook: 'decline', needsAnalyst: false, scoring: null, explanation: 'Стоп-фактор' })))
    .toEqual({ kind: 'decline', reason: 'Стоп-фактор' })
})
it('без оценки — только платёж и нагрузка', () => {
  expect(precheckView(true, ready({ scoring: null }))).toEqual({ kind: 'basic' })
})
it('одобрение, встречные условия и рассмотрение сотрудником', () => {
  expect(precheckView(true, ready({ outlook: 'approve', needsAnalyst: false }))).toEqual({ kind: 'approve' })
  expect(precheckView(true, ready({ outlook: 'counter_offer', needsAnalyst: false, counterAmount: 3_600_000, counterTerm: 48 })))
    .toEqual({ kind: 'counter', amount: 3_600_000, term: 48 })
  expect(precheckView(true, ready({ outlook: null, needsAnalyst: true }))).toEqual({ kind: 'review' })
  expect(precheckView(true, ready({ outlook: 'request_documents', needsAnalyst: true }))).toEqual({ kind: 'review' })
  // Встречные условия без суммы/срока не придумываются.
  expect(precheckView(true, ready({ outlook: 'counter_offer', needsAnalyst: false }))).toEqual({ kind: 'review' })
})
