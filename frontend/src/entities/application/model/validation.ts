import { formSteps, products, requestableDocuments } from './catalog'
import type {
  Application,
  ApplicationForm,
  Attachment,
  BankDecision,
  DocumentKey,
  ProductId,
} from './types'
import { digits, rub } from '@/shared/lib'

export type FieldErrors = Record<string, string>

type Documents = Partial<Record<DocumentKey, Attachment>>

export const COMMENT_MIN = { counter_offer: 20, request_documents: 15, decline: 20, approve: 10 } as const

export function validateStep(
  step: number,
  productId: ProductId,
  form: ApplicationForm,
  documents: Documents,
): FieldErrors {
  const product = products[productId]
  const e: FieldErrors = {}

  if (step === 1) {
    if (!form.amount) e.amount = 'Укажите сумму кредита'
    else if (form.amount < product.min || form.amount > product.max)
      e.amount = `Для продукта «${product.name}» — от ${rub(product.min)} до ${rub(product.max)}`
    if (!form.term) e.term = 'Укажите срок в месяцах'
    else if (form.term < product.termMin || form.term > product.termMax)
      e.term = `Срок — от ${product.termMin} до ${product.termMax} месяцев`
    if (!form.purpose) e.purpose = 'Выберите цель кредита'
    if (form.what.trim().length < 5) e.what = 'Опишите, на что пойдут деньги: хватит одного предложения'
  }

  if (step === 2) {
    const inn = digits(form.inn)
    if (inn.length !== 10 && inn.length !== 12) e.inn = 'ИНН — 10 цифр для организации или 12 для ИП'
    else if (!form.company) e.company = 'Найдите компанию по ИНН или заполните данные вручную'
    else if (form.company.source === 'manual') {
      if (!form.company.name.trim()) e.companyName = 'Укажите название компании'
      if (!form.company.okved.trim()) e.companyOkved = 'Укажите основной ОКВЭД'
      if (!form.company.address.trim()) e.companyAddress = 'Укажите юридический адрес'
      if (form.company.registeredAt && !isValidDate(form.company.registeredAt))
        e.registeredAt = 'Дата в формате ДД.ММ.ГГГГ'
    }
    if (!form.contactName.trim()) e.contactName = 'Укажите ФИО контактного лица'
    if (!form.position.trim()) e.position = 'Укажите должность'
    if (digits(form.phone).length !== 11) e.phone = 'Номер в формате +7 900 000-00-00'
  }

  if (step === 3) {
    if (!form.revenue) e.revenue = 'Укажите выручку за 12 месяцев'
    if (form.expenses === null) e.expenses = 'Укажите расходы за 12 месяцев'
    if (form.debt === null) e.debt = 'Если кредитов и лизинга нет, укажите 0'
    if (form.payments === null) e.payments = 'Если платежей нет, укажите 0'
  }

  if (step === 4) {
    for (const key of product.requiredDocuments) {
      if (!documents[key])
        e[`doc:${key}`] = 'Загрузите документ — без него заявку не рассмотрят'
    }
  }

  if (step === 5) {
    for (let s = 1; s < 5; s++) {
      if (Object.keys(validateStep(s, productId, form, documents)).length) {
        e.form = `Шаг «${formSteps[s - 1]}» заполнен не полностью`
        e.formStep = String(s)
        break
      }
    }
    if (!form.consent) e.consent = 'Без согласия банк не сможет проверить кредитную историю'
  }
  return e
}

/** Ключи ошибок, которые показывает каждый шаг; серверные fields сопоставляются с ними. */
const stepFields: Record<number, readonly string[]> = {
  1: ['amount', 'term', 'purpose', 'what', 'purchaseCost', 'ownFunds'],
  2: ['inn', 'company', 'companyName', 'companyOkved', 'companyAddress', 'registeredAt', 'contactName', 'position', 'phone'],
  3: ['revenue', 'expenses', 'debt', 'payments'],
  5: ['consent'],
}

/**
 * Делит серверные fields на относящиеся к видимым полям шага (matched) и остальные (rest).
 * Остальные нельзя подсветить — о них сообщаем текстом, а не выдумываем поле.
 */
export function splitServerFields(step: number, fields: Readonly<Record<string, string>>) {
  const visible = stepFields[step] ?? []
  const matched: FieldErrors = {}
  const rest: FieldErrors = {}
  for (const [key, message] of Object.entries(fields)) {
    if (visible.includes(key)) matched[key] = message
    else rest[key] = message
  }
  return { matched, rest }
}

export const validateSubmission = (a: Pick<Application, 'product' | 'form' | 'documents'>) =>
  validateStep(5, a.product, a.form, a.documents)

export function isValidDate(value: string) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value)
  if (!m) return false
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(y, mo - 1, d)
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d
}

export function validateDecision(app: Pick<Application, 'product' | 'form'>, decision: BankDecision): FieldErrors {
  const e: FieldErrors = {}
  const product = products[app.product]
  const requested = app.form.amount ?? 0
  const comment = decision.comment.trim()

  if (decision.kind === 'counter_offer') {
    if (!decision.amount) e.amount = 'Укажите сумму'
    else if (decision.amount > requested) e.amount = `Сумма не может быть больше запрошенной — ${rub(requested)}`
    else if (decision.amount === requested && decision.term === app.form.term) e.amount = 'Условия не отличаются от запрошенных: уменьшите сумму или измените срок'
    else if (decision.amount < product.min) e.amount = `Не меньше ${rub(product.min)} для этого продукта`
    if (!decision.term) e.term = 'Укажите срок'
    else if (!Number.isInteger(decision.term) || decision.term < product.termMin || decision.term > product.termMax)
      e.term = `Срок — от ${product.termMin} до ${product.termMax} месяцев`
    if (comment.length < COMMENT_MIN.counter_offer)
      e.comment = `Добавьте комментарий не короче ${COMMENT_MIN.counter_offer} символов — без него клиенту непонятна причина`
  }
  if (decision.kind === 'request_documents') {
    if (!decision.documents.length || decision.documents.some((k) => !requestableDocuments.includes(k)))
      e.documents = 'Выберите хотя бы один документ'
    if (comment.length < COMMENT_MIN.request_documents)
      e.comment = 'Напишите, зачем нужен документ, — клиент увидит этот текст'
  }
  if (decision.kind === 'decline') {
    if (!decision.reasons.length) e.reasons = 'Выберите хотя бы одну причину'
    if (comment.length < COMMENT_MIN.decline)
      e.comment = `Добавьте комментарий не короче ${COMMENT_MIN.decline} символов — клиент увидит его вместе с причинами`
  }
  if (decision.kind === 'approve' && comment.length < COMMENT_MIN.approve)
    e.comment = `Добавьте комментарий не короче ${COMMENT_MIN.approve} символов`
  return e
}
