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
