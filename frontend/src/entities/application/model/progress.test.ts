import { beforeAll, describe, expect, it } from 'vitest'
import { setCatalog } from './catalog'
import { formCompleteness, stepProgress } from './progress'
import { blankForm } from './transitions'
import type { ApplicationForm, Attachment } from './types'

const file: Attachment = { id: 'f', name: 'a.pdf', size: 1, mimeType: 'application/pdf', uploadedAt: '2026-10-21T00:00:00Z', origin: 'application' }
const form = (patch: Partial<ApplicationForm>): ApplicationForm => ({ ...blankForm(), ...patch })

describe('заполненность шагов', () => {
  beforeAll(() => {
    setCatalog([{
      id: 'equipment', name: 'Тестовый продукт', forText: 'Техника', minAmount: 100_000, maxAmount: 10_000_000, minTerm: 6, maxTerm: 60,
      rate: 0.2, requiredDocuments: ['statement', 'invoice'], optionalDocuments: [], purposes: ['Новая цель'], note: 'Тест',
    }], { maxDebtLoad: 0.35 })
  })

  it('пустая форма — ни один шаг не начат', () => {
    for (const step of [1, 2, 3, 4, 5]) expect(stepProgress(step, 'equipment', blankForm(), {}), String(step)).toBe('empty')
  })

  it('одно заполненное поле — шаг частично заполнен, а не завершён', () => {
    expect(stepProgress(1, 'equipment', form({ what: 'Печь для пекарни' }), {})).toBe('partial')
    expect(stepProgress(3, 'equipment', form({ revenue: 1_000_000 }), {})).toBe('partial')
  })

  it('ноль в финансах — введённое значение, а не пустое', () => {
    expect(stepProgress(3, 'equipment', form({ debt: 0 }), {})).toBe('partial')
  })

  it('финансы завершены только при выручке, расходах, долге и платежах', () => {
    const base = { revenue: 1_000_000, expenses: 600_000, debt: 0 }
    expect(stepProgress(3, 'equipment', form(base), {})).toBe('partial')
    expect(stepProgress(3, 'equipment', form({ ...base, payments: 0 }), {})).toBe('complete')
  })

  it('удаление обязательного значения возвращает шаг из завершённых', () => {
    const done = form({ revenue: 1_000_000, expenses: 600_000, debt: 0, payments: 0 })
    expect(stepProgress(3, 'equipment', done, {})).toBe('complete')
    expect(stepProgress(3, 'equipment', { ...done, revenue: null }, {})).toBe('partial')
  })

  it('документы: часть обязательных — частично, весь набор — завершено', () => {
    expect(stepProgress(4, 'equipment', blankForm(), { statement: file })).toBe('partial')
    expect(stepProgress(4, 'equipment', blankForm(), { statement: file, invoice: file })).toBe('complete')
    expect(stepProgress(4, 'equipment', blankForm(), {})).toBe('empty')
  })

  it('префикс телефона от маски не считается введённым', () => {
    expect(stepProgress(2, 'equipment', form({ phone: '+7' }), {})).toBe('empty')
  })

  it('полнота анкеты: пустая — ничего не заполнено, первым идёт сумма', () => {
    const r = formCompleteness('equipment', blankForm(), {})
    expect(r.filled).toBe(0)
    expect(r.total).toBe(16)
    expect(r.first).toEqual({ step: 1, key: 'amount' })
  })

  it('полнота анкеты: после параметров первым пустым становится ИНН, документы считаются', () => {
    const params = form({ amount: 1_000_000, term: 12, purpose: 'Новая цель', what: 'Печь для пекарни' })
    expect(formCompleteness('equipment', params, {})).toMatchObject({ filled: 4, first: { step: 2, key: 'inn' } })
    expect(formCompleteness('equipment', params, { statement: file }).filled).toBe(5)
  })
})
