import { expect, it } from 'vitest'
import { blankForm } from './transitions'
import { statementPatch, type StatementExtraction } from './statement'

const extraction: StatementExtraction = {
  source: 'model', model: 'test', periodFrom: '2025-10-01', periodTo: '2026-09-30', warnings: [],
  fields: {
    revenue: { value: 18000000, evidence: 'Выручка', page: 1, confidence: null },
    expenses: { value: null, evidence: null, page: null, confidence: null },
    payments: { value: 0, evidence: 'Кредитов нет', page: 1, confidence: null },
  },
}
it('применяет только выбранные найденные значения; ноль сохраняется, пропуск не стирает ручной ввод', () => {
  const form = { ...blankForm(), revenue: 100, expenses: 200, fromStatement: { revenue: true as const } }
  const patch = statementPatch(form, extraction, { revenue: false, expenses: true, payments: true })
  expect({ ...form, ...patch }).toMatchObject({ revenue: 100, expenses: 200, payments: 0, fromStatement: { revenue: true, payments: true } })
  expect(form.payments).toBeNull()
})
it('отказ от всех полей оставляет анкету и происхождение данных неизменными', () => {
  expect(statementPatch(blankForm(), extraction, { revenue: false, expenses: false, payments: false })).toEqual({})
})
