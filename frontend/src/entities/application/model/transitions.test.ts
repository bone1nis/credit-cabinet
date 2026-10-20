import { describe, expect, it } from 'vitest'
import { demoAttachment, demoClientForm } from '../api/seed'
import { createDraft, decide, provideDocuments, respondToOffer, saveDraft, submit } from './transitions'
import type { Application, DraftPayload } from './types'
import { validateStep } from './validation'
import { suggestCounterOffer } from './calc'

const now = new Date('2026-10-20T10:00:00Z')
const fullPayload = (): DraftPayload => ({
  product: 'equipment',
  form: { ...demoClientForm(), consent: true },
  documents: { invoice: demoAttachment('invoice'), statement: demoAttachment('statement') },
  step: 5,
  maxStep: 5,
})

function inReview(): Application {
  const draft = saveDraft(createDraft('equipment', now, undefined, 'a1'), fullPayload(), now, 'o1')
  return submit(draft, now, 'o2')
}

describe('переходы статусов', () => {
  it('отправка проходит draft → submitted → manual_review и пишет оба шага в историю', () => {
    const app = inReview()
    expect(app.status).toBe('manual_review')
    expect(app.history.map((h) => h.to)).toEqual(['draft', 'submitted', 'manual_review'])
  })

  it('нельзя отправить неполную заявку или отправить повторно', () => {
    const empty = createDraft('equipment', now, undefined, 'a2')
    expect(() => submit(empty, now, 'x')).toThrow(/Заполните/)
    expect(() => submit(inReview(), now, 'y')).toThrow(/уже отправлена/)
  })

  it('дозапрос возвращает ту же заявку в ручную проверку с сохранёнными данными', () => {
    const app = decide(inReview(), { kind: 'request_documents', documents: ['lease'], comment: 'Нужен договор аренды цеха' }, now, 'o3')
    expect(app.status).toBe('need_docs')
    expect(() => provideDocuments(app, {}, now, 'o4')).toThrow(/запрошенные/)
    const back = provideDocuments(app, { lease: demoAttachment('lease') }, now, 'o5')
    expect(back.status).toBe('manual_review')
    expect(back.id).toBe(app.id)
    expect(back.form.amount).toBe(app.form.amount)
    expect(back.documents.lease?.origin).toBe('requested')
    expect(back.documentRequest).toBeUndefined()
  })

  it('другие условия принимаются только меньшей суммой, клиент может принять или отказаться', () => {
    const base = inReview()
    const bad = { kind: 'counter_offer' as const, amount: 5_000_000, term: 48, reason: 'dti' as const, comment: 'Слишком высокая нагрузка на бизнес' }
    expect(() => decide(base, bad, now, 'b')).toThrow(/меньше запрошенной/)

    const offer = decide(base, { ...bad, amount: 3_700_000 }, now, 'o3')
    expect(offer.status).toBe('counter_offer')
    expect(respondToOffer(offer, 'accept', now, 'o4').status).toBe('signing')
    expect(respondToOffer(offer, 'decline', now, 'o5').status).toBe('closed')
  })

  it('одобрение и отказ — конечные решения; повторное решение невозможно', () => {
    const approved = decide(inReview(), { kind: 'approve', comment: 'Одобрено без изменений' }, now, 'o3')
    expect(approved.status).toBe('approved')
    expect(approved.offer?.amount).toBe(4_500_000)
    expect(respondToOffer(approved, 'accept', now, 'o4').status).toBe('signing')

    const declined = decide(inReview(), { kind: 'decline', reasons: ['dti'], comment: 'Нагрузка превышает допустимую' }, now, 'o3')
    expect(declined.status).toBe('declined')
    expect(() => decide(declined, { kind: 'approve', comment: 'Передумали' }, now, 'o9')).toThrow(/уже обработана/)
    expect(() => respondToOffer(declined, 'accept', now, 'o10')).toThrow(/нет предложения/)
  })

  it('срок предложения истёк — ответить нельзя', () => {
    const offer = decide(inReview(), { kind: 'approve', comment: 'Одобрено без изменений' }, now, 'o3')
    const later = new Date(now.getTime() + 8 * 86_400_000)
    expect(() => respondToOffer(offer, 'accept', later, 'o4')).toThrow(/истёк/)
  })

  it('сохранять можно только черновик', () => {
    expect(() => saveDraft(inReview(), fullPayload(), now, 'z')).toThrow(/только черновик/)
  })
})

describe('расчёты и проверка шагов', () => {
  it('встречное предложение для Пекарни: 3,7 млн на 48 мес. (docs/04)', () => {
    expect(suggestCounterOffer(demoClientForm(), 'equipment')).toEqual({ amount: 3_700_000, term: 48 })
  })

  it('шаг 1 проверяет границы продукта, шаг 4 — обязательные документы', () => {
    const form = { ...demoClientForm(), amount: 50_000_000, term: 1 }
    const errors = validateStep(1, 'equipment', form, {})
    expect(errors.amount).toMatch(/от 300/)
    expect(errors.term).toMatch(/от 12 до 60/)
    expect(Object.keys(validateStep(4, 'equipment', form, {}))).toEqual(['doc:invoice', 'doc:statement'])
  })

  it('ноль допустим для расходов и платежей, но не для выручки', () => {
    const form = { ...demoClientForm(), revenue: 0, expenses: 0, debt: 0, payments: 0 }
    expect(Object.keys(validateStep(3, 'equipment', form, {}))).toEqual(['revenue'])
  })
})
