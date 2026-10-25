import { digits } from '@/shared/lib'
import { products } from './catalog'
import type { ApplicationForm, Attachment, DocumentKey, ProductId } from './types'
import { validateStep } from './validation'

/** Фактическая заполненность шага. Посещение шага (maxStep) на неё не влияет. */
export type StepProgress = 'empty' | 'partial' | 'complete'

type Documents = Partial<Record<DocumentKey, Attachment>>

function hasInput(step: number, productId: ProductId, form: ApplicationForm, documents: Documents) {
  switch (step) {
    case 1:
      return !!form.amount || !!form.term || !!form.purpose || !!form.what.trim()
    case 2:
      // Маска телефона сама подставляет код страны — он не считается введённым значением.
      return !!digits(form.inn) || !!form.company || !!form.contactName.trim() || !!form.position.trim()
        || !!digits(form.phone).replace(/^[78]/, '')
    case 3:
      return form.revenue !== null || form.expenses !== null || form.debt !== null || form.payments !== null
    case 4:
      return products[productId].documents.some((key) => !!documents[key])
    default:
      return form.consent
  }
}

/**
 * «Заполнен» — только когда проходит все требования шага (та же проверка, что и «Далее»);
 * «частично» — есть введённые данные, но требования не выполнены; иначе «не начат».
 */
export function stepProgress(step: number, productId: ProductId, form: ApplicationForm, documents: Documents): StepProgress {
  if (!hasInput(step, productId, form, documents)) return 'empty'
  return Object.keys(validateStep(step, productId, form, documents)).length ? 'partial' : 'complete'
}

const companyDetails = ['companyName', 'companyOkved', 'companyAddress', 'registeredAt']

/**
 * Обязательные поля анкеты по шагам (те же требования, что у «Далее») и сколько из них заполнено.
 * first — первое незаполненное поле: шаг и ключ ошибки, по которому форма переводит на него фокус.
 */
export function formCompleteness(productId: ProductId, form: ApplicationForm, documents: Documents) {
  const fields: [number, string][] = [
    [1, 'amount'], [1, 'term'], [1, 'purpose'], [1, 'what'],
    [2, 'inn'], [2, 'company'], [2, 'contactName'], [2, 'position'], [2, 'phone'],
    [3, 'revenue'], [3, 'expenses'], [3, 'debt'], [3, 'payments'],
    ...products[productId].requiredDocuments.map((key): [number, string] => [4, `doc:${key}`]),
    [5, 'consent'],
  ]
  const errors = [1, 2, 3, 4, 5].map((step) => validateStep(step, productId, form, documents))
  const missing = ([step, key]: [number, string]) => {
    const e = errors[step - 1]
    // Ошибка «компания» появляется только при верном ИНН — без найденной компании поле не заполнено в любом случае.
    if (key === 'company') return !form.company || companyDetails.some((k) => k in e)
    return key in e
  }
  const empty = fields.filter(missing)
  return { total: fields.length, filled: fields.length - empty.length, first: empty[0] ? { step: empty[0][0], key: empty[0][1] } : null }
}
