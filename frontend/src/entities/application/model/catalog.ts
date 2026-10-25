import { rubShort } from '@/shared/lib'
import type {
  ApplicationStatus,
  DeclineReason,
  DocumentKey,
  OfferReason,
  ProductId,
} from './types'

export interface Product {
  id: ProductId
  name: string
  forText: string
  min: number
  max: number
  termMin: number
  termMax: number
  rate: number
  amountText: string
  termText: string
  docsText: string
  purposes: string[]
  documents: DocumentKey[]
  whatLabel: string
  requiredDocuments: DocumentKey[]
  note: string
}

/** Снимок справочника backend. AppShell загружает его до открытия экранов. */
export let products: Record<ProductId, Product> = {} as Record<ProductId, Product>
export let productOrder: ProductId[] = []
export let debtLoadLimit: number

export interface ProductDto {
  id: ProductId
  name: string
  forText: string
  minAmount: number
  maxAmount: number
  minTerm: number
  maxTerm: number
  rate: number
  requiredDocuments: DocumentKey[]
  optionalDocuments: DocumentKey[]
  purposes: string[]
  note: string
}

/** Применяется целиком после успешной загрузки продуктов и банковского порога. */
export function setCatalog(items: ProductDto[], policy: { maxDebtLoad: number }) {
  if (!items.length || !(policy.maxDebtLoad > 0 && policy.maxDebtLoad <= 1))
    throw new Error('Банк вернул некорректные условия кредитования')
  const next = {} as Record<ProductId, Product>
  for (const p of items) {
    if (next[p.id] || !['working', 'equipment', 'express'].includes(p.id)
      || !(p.minAmount > 0 && p.maxAmount >= p.minAmount && p.minTerm > 0 && p.maxTerm >= p.minTerm)
      || !Number.isFinite(p.rate) || p.rate < 0
      || [...p.requiredDocuments, ...p.optionalDocuments].some(key => !documentCatalog[key]))
      throw new Error('Банк вернул некорректный каталог кредитов')
    next[p.id] = {
      id: p.id, name: p.name, forText: p.forText,
      min: p.minAmount, max: p.maxAmount, termMin: p.minTerm, termMax: p.maxTerm, rate: p.rate,
      amountText: `от ${rubShort(p.minAmount)} до ${rubShort(p.maxAmount)}`,
      termText: `${p.minTerm}–${p.maxTerm} мес.`,
      docsText: p.requiredDocuments.map(k => documentCatalog[k].short).join(', '),
      purposes: p.purposes, documents: [...new Set([...p.requiredDocuments, ...p.optionalDocuments])],
      requiredDocuments: p.requiredDocuments, whatLabel: 'На что именно пойдут деньги', note: p.note,
    }
  }
  products = next
  productOrder = items.map(p => p.id)
  debtLoadLimit = policy.maxDebtLoad
}

export interface DocumentInfo {
  title: string
  short: string
  hint: string
}

export const documentCatalog: Record<DocumentKey, DocumentInfo> = {
  invoice: {
    title: 'Счёт или КП на оборудование',
    short: 'Счёт или КП',
    hint: 'От поставщика, с реквизитами и стоимостью',
  },
  statement: {
    title: 'Выписка по расчётному счёту за 12 месяцев',
    short: 'Выписка по счёту',
    hint: 'Из любого банка: PDF или файл обмена 1С',
  },
  reports: {
    title: 'Бухгалтерская отчётность за 2025 год',
    short: 'Отчётность за 2025 год',
    hint: 'Баланс и отчёт о финансовых результатах',
  },
  lease: {
    title: 'Договор аренды помещения',
    short: 'Договор аренды',
    hint: 'Все страницы, со сроком действия',
  },
  osv: {
    title: 'Оборотно-сальдовая ведомость по счёту 62',
    short: 'ОСВ по счёту 62',
    hint: 'За 9 месяцев 2026 года',
  },
}

/** Документы, которые аналитик может запросить дополнительно. */
export const requestableDocuments: DocumentKey[] = ['lease', 'osv']

export type StatusTone = 'grey' | 'blue' | 'orange' | 'green' | 'red'

export const statusInfo: Record<ApplicationStatus, { label: string; tone: StatusTone }> = {
  draft: { label: 'Черновик', tone: 'grey' },
  submitted: { label: 'Подана', tone: 'grey' },
  completeness: { label: 'Проверка полноты', tone: 'grey' },
  need_docs: { label: 'Нужны данные', tone: 'orange' },
  enrichment: { label: 'Обогащение', tone: 'grey' },
  scoring: { label: 'Оценка риска', tone: 'grey' },
  decision: { label: 'Кредитное решение', tone: 'grey' },
  manual_review: { label: 'Ручная проверка', tone: 'blue' },
  approved: { label: 'Одобрено', tone: 'green' },
  counter_offer: { label: 'Другие условия', tone: 'orange' },
  declined: { label: 'Отказ', tone: 'red' },
  signing: { label: 'Подписание', tone: 'green' },
  issued: { label: 'Выдано', tone: 'green' },
  closed: { label: 'Закрыта', tone: 'grey' },
}

/** Название шага в истории для записей без собственного текста (автоматические этапы). */
export const stageEventTitle: Partial<Record<ApplicationStatus, string>> = {
  submitted: 'Заявка принята банком',
  completeness: 'Проверка полноты заявки',
  enrichment: 'Проверка данных компании и кредитной истории',
  scoring: 'Оценка риска',
  decision: 'Кредитное решение',
  manual_review: 'Заявка передана специалисту банка',
}

export const riskLabel: Record<'low' | 'medium' | 'high', string> = {
  low: 'Низкий риск',
  medium: 'Средний риск',
  high: 'Высокий риск',
}

/**
 * Границы зон шкалы риска по оценке 0–100 — те же, что в правилах решения backend
 * (DecisionRules.HighScoreMin = 75, LowScoreBelow = 50; docs/decision-rules.md, раздел 4) и в StubScoringClient.
 * Только для рисования шкалы: категорию показываем по riskLevel из ответа сервера.
 */
export const riskZones = { lowRiskMin: 75, mediumRiskMin: 50 } as const

export const riskTone: Record<'low' | 'medium' | 'high', 'positive' | 'attention' | 'negative'> = {
  low: 'positive',
  medium: 'attention',
  high: 'negative',
}

export const offerReasons: Record<OfferReason, string> = {
  revenue: 'Сумма велика относительно выручки',
  dti: 'Высокая долговая нагрузка',
  history: 'Небольшая кредитная история',
}

export const declineReasons: Record<DeclineReason, string> = {
  revenue: 'Сумма несоразмерна выручке',
  dti: 'Высокая долговая нагрузка',
  history: 'Недостаточная кредитная история',
  documents: 'Недостаточно данных для решения',
  company_status: 'Компания ликвидирована, ликвидируется или в банкротстве',
  overdue: 'Текущая просрочка больше допустимой',
  business_age: 'Бизнесу меньше минимального срока',
  low_score: 'Оценка риска ниже порога банка',
}

/** Причины, которые выбирает аналитик. Остальные ставит автоматика (стоп-факторы, низкая оценка). */
export const analystDeclineReasons: DeclineReason[] = ['revenue', 'dti', 'history', 'documents']

export const formSteps = ['Параметры', 'Компания', 'Финансы', 'Документы', 'Проверка'] as const

/** Статусы, после которых заявка считается завершённой. */
export const finishedStatuses: ApplicationStatus[] = ['approved', 'declined', 'signing', 'issued', 'closed']
