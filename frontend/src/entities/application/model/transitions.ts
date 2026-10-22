import type { Application, ApplicationForm, ApplicationStatus, ProductId } from './types'
import { statusInfo } from './catalog'

export const blankForm = (): ApplicationForm => ({
  amount: null,
  term: null,
  purpose: '',
  what: '',
  inn: '',
  company: null,
  contactName: '',
  position: '',
  phone: '',
  revenue: null,
  expenses: null,
  debt: null,
  payments: null,
  fromStatement: {},
  consent: false,
  purchaseCost: null,
  ownFunds: null,
})

/** Только несохранённые поля формы. ID получен от API, номер/история придут при сохранении. */
export function createDraft(product: ProductId, now: Date, prefill: Partial<ApplicationForm> | undefined, id: string): Application {
  return {
    id, number: '', ownership: 'client', product, status: 'draft', version: 0,
    form: { ...blankForm(), ...prefill }, documents: {}, step: 1, maxStep: 1,
    createdAt: now.toISOString(), updatedAt: now.toISOString(), history: [], operationIds: [],
  }
}

export const isDraft = (a: Application) => a.status === 'draft'
/** Заявка в работе: показывается среди текущих, независимо от других заявок. */
export const isInProgress = (a: Application) =>
  [
    'submitted', 'completeness', 'enrichment', 'scoring', 'decision',
    'manual_review', 'need_docs', 'counter_offer', 'approved', 'signing',
  ].includes(a.status)
/** Автоматические этапы: проверяет система, клиенту делать нечего. */
export const isSystemStage = (a: Application) =>
  ['submitted', 'completeness', 'enrichment', 'scoring', 'decision'].includes(a.status)
export const needsClientAction = (a: Application) =>
  a.status === 'need_docs' || a.status === 'counter_offer' || a.status === 'approved' || a.status === 'signing'
export const statusLabel = (status: ApplicationStatus) => statusInfo[status].label
