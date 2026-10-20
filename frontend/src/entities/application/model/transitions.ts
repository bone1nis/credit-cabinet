import {
  OFFER_VALID_DAYS,
  declineReasons,
  documentCatalog,
  offerReasons,
  products,
  statusInfo,
} from './catalog'
import type {
  Application,
  ApplicationForm,
  ApplicationStatus,
  BankDecision,
  DocumentKey,
  DraftPayload,
  OfferResponse,
  ProductId,
} from './types'
import { validateDecision, validateSubmission } from './validation'
import { months, rub } from '@/shared/lib'

export const CLIENT_ACTOR = 'Клиент'
export const SYSTEM_ACTOR = 'Система'
export const ANALYST_ACTOR = 'Котова М., кредитный аналитик'

/** Нарушение бизнес-правила перехода: статус, версия, содержимое команды. */
export class DomainError extends Error {
  readonly code: 'invalid_status' | 'invalid_data' | 'conflict' | 'not_found'
  constructor(code: DomainError['code'], message: string) {
    super(message)
    this.name = 'DomainError'
    this.code = code
  }
}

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
})

const nextNumber = (now: Date) => `КЗ-${now.getFullYear()}-${String(now.getTime()).slice(-5)}`

/** Новый черновик в памяти. Не сохранён, пока клиент не нажмёт «Далее» или «Сохранить черновик». */
export function createDraft(
  product: ProductId,
  now: Date = new Date(),
  prefill?: Pick<ApplicationForm, 'inn' | 'company' | 'contactName' | 'position' | 'phone'>,
  id: string = crypto.randomUUID(),
): Application {
  const at = now.toISOString()
  return {
    id,
    number: nextNumber(now),
    ownership: 'client',
    product,
    status: 'draft',
    version: 0,
    form: { ...blankForm(), ...prefill },
    documents: {},
    step: 1,
    maxStep: 1,
    createdAt: at,
    updatedAt: at,
    history: [{ at, actor: CLIENT_ACTOR, from: null, to: 'draft', text: 'Создан черновик заявки' }],
    operationIds: [],
  }
}

function advance(
  app: Application,
  now: Date,
  operationId: string,
  entries: { actor: string; to: ApplicationStatus; text: string }[],
  patch: Partial<Application> = {},
): Application {
  const history = [...app.history]
  let from = app.status
  for (const entry of entries) {
    history.push({ at: now.toISOString(), actor: entry.actor, from, to: entry.to, text: entry.text })
    from = entry.to
  }
  return {
    ...app,
    ...patch,
    status: entries.length ? entries[entries.length - 1].to : app.status,
    version: app.version + 1,
    updatedAt: now.toISOString(),
    history,
    operationIds: [...app.operationIds, operationId].slice(-50),
  }
}

function requireStatus(app: Application, allowed: ApplicationStatus[], message: string) {
  if (!allowed.includes(app.status)) throw new DomainError('invalid_status', message)
}

export function saveDraft(app: Application, payload: DraftPayload, now: Date, operationId: string): Application {
  requireStatus(app, ['draft'], 'Изменять можно только черновик. Заявка уже отправлена.')
  const product = products[payload.product]
  const purpose = product.purposes.includes(payload.form.purpose) ? payload.form.purpose : ''
  return advance(app, now, operationId, [], {
    product: payload.product,
    form: { ...payload.form, purpose },
    documents: payload.documents,
    step: payload.step,
    maxStep: Math.max(payload.maxStep, payload.step),
  })
}

export function submit(app: Application, now: Date, operationId: string): Application {
  requireStatus(app, ['draft'], 'Заявка уже отправлена.')
  if (Object.keys(validateSubmission(app)).length)
    throw new DomainError('invalid_data', 'Заполните все шаги и подтвердите согласие.')
  return advance(
    app,
    now,
    operationId,
    [
      { actor: CLIENT_ACTOR, to: 'submitted', text: 'Заявка отправлена в банк' },
      {
        actor: SYSTEM_ACTOR,
        to: 'manual_review',
        text: 'Передана специалисту. Автоматические проверки и скоринг в демо не выполняются',
      },
    ],
    { submittedAt: now.toISOString() },
  )
}

export function provideDocuments(
  app: Application,
  documents: Partial<Record<DocumentKey, Application['documents'][DocumentKey]>>,
  now: Date,
  operationId: string,
): Application {
  requireStatus(app, ['need_docs'], 'Банк сейчас не запрашивает документы.')
  const requested = app.documentRequest?.documents ?? []
  const missing = requested.filter((key) => !documents[key])
  if (missing.length) throw new DomainError('invalid_data', 'Загрузите все запрошенные документы.')
  const merged = { ...app.documents }
  for (const key of requested) {
    const file = documents[key]
    if (file) merged[key] = { ...file, origin: 'requested' }
  }
  const names = requested.map((k) => documentCatalog[k].short.toLowerCase()).join(', ')
  return advance(
    app,
    now,
    operationId,
    [{ actor: CLIENT_ACTOR, to: 'manual_review', text: `Загружены документы: ${names}. Заявка вернулась специалисту` }],
    { documents: merged, documentRequest: undefined },
  )
}

export function decide(app: Application, decision: BankDecision, now: Date, operationId: string): Application {
  requireStatus(app, ['manual_review'], 'Заявка уже обработана. Обновите данные.')
  const errors = validateDecision(app, decision)
  if (Object.keys(errors).length) throw new DomainError('invalid_data', Object.values(errors)[0])
  const comment = decision.comment.trim()
  const validUntil = new Date(now.getTime() + OFFER_VALID_DAYS * 86_400_000).toISOString()

  switch (decision.kind) {
    case 'counter_offer':
      return advance(
        app,
        now,
        operationId,
        [
          {
            actor: ANALYST_ACTOR,
            to: 'counter_offer',
            text: `Предложены другие условия: ${rub(decision.amount)} на ${months(decision.term)}. Причина: ${offerReasons[decision.reason].toLowerCase()}`,
          },
        ],
        { offer: { amount: decision.amount, term: decision.term, reason: decision.reason, comment, validUntil } },
      )
    case 'approve':
      return advance(
        app,
        now,
        operationId,
        [
          {
            actor: ANALYST_ACTOR,
            to: 'approved',
            text: `Заявка одобрена на запрошенных условиях: ${rub(app.form.amount ?? 0)} на ${months(app.form.term ?? 0)}`,
          },
        ],
        {
          offer: { amount: app.form.amount ?? 0, term: app.form.term ?? 0, reason: null, comment, validUntil },
        },
      )
    case 'request_documents': {
      const names = decision.documents.map((k) => documentCatalog[k].short.toLowerCase()).join(', ')
      return advance(
        app,
        now,
        operationId,
        [{ actor: ANALYST_ACTOR, to: 'need_docs', text: `Запрошены документы: ${names}` }],
        { documentRequest: { documents: decision.documents, comment, requestedAt: now.toISOString() } },
      )
    }
    case 'decline': {
      const names = decision.reasons.map((r) => declineReasons[r].toLowerCase()).join('; ')
      return advance(
        app,
        now,
        operationId,
        [{ actor: ANALYST_ACTOR, to: 'declined', text: `Отказ. Причины: ${names}` }],
        { decline: { reasons: decision.reasons, comment } },
      )
    }
  }
}

export function respondToOffer(
  app: Application,
  response: OfferResponse,
  now: Date,
  operationId: string,
): Application {
  requireStatus(app, ['counter_offer', 'approved'], 'Сейчас нет предложения, на которое можно ответить.')
  if (!app.offer) throw new DomainError('invalid_status', 'Условия не найдены.')
  if (new Date(app.offer.validUntil).getTime() < now.getTime())
    throw new DomainError('invalid_status', 'Срок предложения истёк. Обратитесь в банк.')
  const offer = app.offer
  return response === 'accept'
    ? advance(app, now, operationId, [
        {
          actor: CLIENT_ACTOR,
          to: 'signing',
          text: `Клиент принял условия: ${rub(offer.amount)} на ${months(offer.term)}`,
        },
      ])
    : advance(app, now, operationId, [
        { actor: CLIENT_ACTOR, to: 'closed', text: 'Клиент отказался от предложения. Заявка закрыта' },
      ])
}

export const isDraft = (a: Application) => a.status === 'draft'
/** Заявка в работе: клиент не может подать вторую, пока она не завершена. */
export const isInProgress = (a: Application) =>
  [
    'submitted', 'completeness', 'enrichment', 'scoring', 'decision',
    'manual_review', 'need_docs', 'counter_offer', 'approved', 'signing',
  ].includes(a.status)
/** Автоматические этапы: проверяет система, клиенту делать нечего. */
export const isSystemStage = (a: Application) =>
  ['submitted', 'completeness', 'enrichment', 'scoring', 'decision'].includes(a.status)
export const needsClientAction = (a: Application) =>
  a.status === 'need_docs' || a.status === 'counter_offer' || a.status === 'approved'
export const statusLabel = (status: ApplicationStatus) => statusInfo[status].label
