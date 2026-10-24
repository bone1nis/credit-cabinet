export type ProductId = 'working' | 'equipment' | 'express'
export type DocumentKey = 'invoice' | 'statement' | 'reports' | 'lease' | 'osv'

/** 14 статусов из docs/02 handoff. Часть из них (системные) в демо только пишется в историю. */
export type ApplicationStatus =
  | 'draft'
  | 'submitted'
  | 'completeness'
  | 'need_docs'
  | 'enrichment'
  | 'scoring'
  | 'decision'
  | 'manual_review'
  | 'approved'
  | 'counter_offer'
  | 'declined'
  | 'signing'
  | 'issued'
  | 'closed'

export type OfferReason = 'revenue' | 'dti' | 'history'
export type DeclineReason =
  | 'revenue'
  | 'dti'
  | 'history'
  | 'documents'
  // Причины автоматического отказа (стоп-факторы и низкая оценка) — их ставит только система.
  | 'company_status'
  | 'overdue'
  | 'business_age'
  | 'low_score'

export interface Attachment {
  id: string
  name: string
  size: number
  mimeType: string
  uploadedAt: string
  /** Кем и когда добавлен документ: вместе с заявкой, из автозаполнения или по запросу банка. */
  origin: 'application' | 'statement_autofill' | 'requested' | 'bank_turnover'
  /** Демонстрационное имя без содержимого файла. */
  demo?: boolean
}

export interface CompanyInfo {
  source: 'registry' | 'manual'
  name: string
  inn: string
  ogrn?: string
  director?: string
  /** ДД.ММ.ГГГГ */
  registeredAt: string
  okved: string
  address: string
}

export interface ApplicationForm {
  amount: number | null
  term: number | null
  purpose: string
  what: string
  inn: string
  company: CompanyInfo | null
  contactName: string
  position: string
  phone: string
  revenue: number | null
  expenses: number | null
  debt: number | null
  payments: number | null
  /** Какие показатели подставлены из выписки (демо). */
  fromStatement: Partial<Record<'revenue' | 'expenses' | 'payments', true>>
  consent: boolean
  /** Полная стоимость покупки (необязательно); null — неизвестно, не ноль. Нужна для расчёта покрытия. */
  purchaseCost?: number | null
  /** Собственные средства, выделенные на эту покупку (необязательно); null — неизвестно, не ноль. */
  ownFunds?: number | null
}

/** Фактор ставки: delta — изменение годовой ставки долей (0.01 = +1 п. п.). */
export interface RateAdjustment {
  code: string
  delta: number
  text: string
}

/** Ставка заявки с основанием. complete=false — часть фактов неизвестна, ставка предварительная. */
export interface RateQuote {
  baseRate: number
  rate: number
  adjustments: RateAdjustment[]
  policyVersion: string
  complete: boolean
}

export interface Offer {
  amount: number
  term: number
  /** Итоговая годовая ставка оффера; у старых предложений нет — действует ставка продукта. */
  rate?: number | null
  rateBasis?: RateAdjustment[] | null
  pricingVersion?: string | null
  /** null для одобрения на запрошенных условиях. */
  reason: OfferReason | null
  comment: string
  validUntil: string
}

export interface Decline {
  reasons: DeclineReason[]
  comment: string
}

export interface DocumentRequest {
  documents: DocumentKey[]
  comment: string
  requestedAt: string
}

export interface ScoreFactor {
  feature: string
  impact: 'positive' | 'negative'
  text: string
}

/** Оценка риска. isStub — оценку дала заглушка backend, а не ML-модель. */
export interface Scoring {
  score: number
  riskLevel: 'low' | 'medium' | 'high'
  probabilityOfDefault: number
  factors: ScoreFactor[]
  modelVersion: string
  isStub: boolean
  at: string
}

export interface RegistrySnapshot {
  inn: string
  name: string
  status: 'active' | 'liquidating' | 'liquidated' | 'bankrupt'
  registeredAt: string
  director: string
  okved: string
  okvedName: string
  address: string
  fnsRevenue12m: number | null
}

export interface CreditHistorySnapshot {
  activeLoans: number
  totalDebt: number
  monthlyPayments: number
  maxOverdueDays12m: number
  currentOverdueDays: number
}

/** Данные ЕГРЮЛ и БКИ на момент проверки. source: «stub» (заглушка) или «ml-services». */
export interface Enrichment {
  registry: RegistrySnapshot | null
  creditHistory: CreditHistorySnapshot | null
  at: string
  source: string
}

/** Черновик решения для аналитика: source «llm» — нейросеть, «rules» — правила (не нейросеть). */
export interface AiDraft {
  source: 'llm' | 'rules'
  model: string
  recommendation: 'approve' | 'counter_offer' | 'request_documents' | 'decline'
  amount: number | null
  term: number | null
  offerReason: OfferReason | null
  documents: DocumentKey[]
  declineReasons: DeclineReason[]
  commentForClient: string
  rationale: string[]
  risks: string[]
  verify: string[]
  createdAt: string
}

/** Автоматическая обработка задерживается: внешний сервис недоступен, backend повторит попытку. */
export interface Processing {
  message: string
  attempts: number
  nextAttemptAt: string
}

export interface HistoryEntry {
  at: string
  actor: string
  from: ApplicationStatus | null
  to: ApplicationStatus
  text: string
}

export interface Application {
  id: string
  number: string
  /** Чья это заявка; принадлежность определяет backend. */
  ownership: 'client' | 'other'
  product: ProductId
  status: ApplicationStatus
  /** Растёт на каждое изменение; используется для проверки конфликтов (If-Match). */
  version: number
  form: ApplicationForm
  documents: Partial<Record<DocumentKey, Attachment>>
  step: number
  maxStep: number
  createdAt: string
  updatedAt: string
  submittedAt?: string
  history: HistoryEntry[]
  /** Условия, которые видит клиент: предложение при `counter_offer` или одобренные условия при `approved`. */
  offer?: Offer
  decline?: Decline
  documentRequest?: DocumentRequest
  // Результаты проверок backend.
  scoring?: Scoring | null
  enrichment?: Enrichment | null
  aiDraft?: AiDraft | null
  processing?: Processing | null
  decisionTrace?: string[] | null
  navigator?: NavigatorDiagnosis | null
  /** Ставка заявки (только при чтении заявки). */
  pricing?: RateQuote | null
  /** Есть ответ клиента по текущей ревизии диагностики (выбор варианта или «не подходит»); в очереди банка. */
  clientResponded?: boolean
  /** Служебное поле ответа backend. */
  operationIds: string[]
}

export type BankDecision =
  | { kind: 'approve'; comment: string }
  | { kind: 'counter_offer'; amount: number; term: number; reason: OfferReason; comment: string }
  | { kind: 'request_documents'; documents: DocumentKey[]; comment: string }
  | { kind: 'decline'; reasons: DeclineReason[]; comment: string }

export interface DraftPayload {
  product: ProductId
  form: ApplicationForm
  documents: Partial<Record<DocumentKey, Attachment>>
  step: number
  maxStep: number
}

export type OfferResponse = 'accept' | 'decline'

export interface CommandMeta {
  /** Версия, на которой основано действие. Для создания черновика — 0. */
  expectedVersion: number
  /** Ключ идемпотентности: повтор с тем же ключом не создаёт дубликат. */
  operationId: string
}

export interface ScheduleRow {
  number: number
  payment: number
  principal: number
  interest: number
  balance: number
}

/** Покрытие задачи: known=false — стоимость покупки или свои средства неизвестны (это не ноль). */
export interface Coverage {
  known: boolean
  reason: string | null
  purchaseCost: number | null
  ownFunds: number | null
  available: number | null
  uncovered: number | null
}

/** Расчётный кандидат: прошёл все правила на текущих данных; это не оффер банка. */
export interface NavigatorCandidate {
  candidateId: string
  kind: 'lower_amount' | 'longer_term'
  amount: number
  term: number
  annualRate: number
  reviewMode: 'analyst'
  regularPayment: number
  lastPayment: number
  totalRepayment: number
  interestTotal: number
  mandatoryCosts: number
  netDisbursement: number
  coverage: Coverage
  schedule: ScheduleRow[]
}

export type NotSuitableReason = 'need_full_amount' | 'payment_too_high' | 'too_expensive' | 'other'

/** Ответ клиента: выбор — запрос рассмотрения, а не принятие оффера. */
export interface NavigatorResponse {
  at: string
  kind: 'select' | 'not_suitable'
  candidateId: string | null
  amount: number | null
  term: number | null
  reason: NotSuitableReason | null
  comment: string | null
}

/** Тело команды: суммы и ставки не передаются — их определяет сервер по revision/candidateId. */
export interface NavigatorResponseInput {
  revision: string
  kind: 'select' | 'not_suitable'
  candidateId?: string
  reason?: NotSuitableReason
  comment?: string
}

/** Сохранённая диагностика исходного запроса и проверенные кандидаты (0–2). */
export interface NavigatorDiagnosis {
  revision: string
  calculatedAt: string
  state: 'current' | 'stale'
  originalRequestStatus: 'passes_checks' | 'blocked' | 'needs_review'
  obstacles: Array<{
    code: string
    category: 'data' | 'product' | 'amount' | 'debt_load' | 'stop_factor'
    confirmation: 'confirmed' | 'unknown' | 'disputed'
    fields: string[]
    period: { from: string; to: string } | null
    message: string
  }>
  candidateState: 'not_evaluated' | 'incomplete' | 'complete'
  candidates: NavigatorCandidate[]
  /** Последний ответ клиента по текущей ревизии (выбор варианта или «не подходит»). */
  response?: NavigatorResponse | null
}
