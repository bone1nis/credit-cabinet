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
}

/** Справочник продуктов из docs/04. Лимиты и ставки демонстрационные. */
export const products: Record<ProductId, Product> = {
  working: {
    id: 'working',
    name: 'Оборотный кредит',
    forText: 'Закупка сырья и товара, кассовые разрывы',
    min: 300_000,
    max: 10_000_000,
    termMin: 3,
    termMax: 24,
    rate: 0.2,
    amountText: 'до 10 млн ₽',
    termText: '3–24 месяца',
    docsText: 'Выписка, отчётность',
    purposes: ['Закупка сырья и товара', 'Покрытие кассового разрыва', 'Расчёты с поставщиками'],
    documents: ['statement', 'reports'],
    whatLabel: 'Что планируете оплатить',
  },
  equipment: {
    id: 'equipment',
    name: 'Кредит на оборудование',
    forText: 'Покупка техники, станков и производственного оборудования',
    min: 300_000,
    max: 30_000_000,
    termMin: 12,
    termMax: 60,
    rate: 0.19,
    amountText: 'до 30 млн ₽',
    termText: '12–60 месяцев',
    docsText: 'Счёт на оборудование, выписка',
    purposes: ['Покупка нового оборудования', 'Покупка оборудования с пробегом', 'Модернизация и ремонт'],
    documents: ['invoice', 'statement', 'reports'],
    whatLabel: 'Какое оборудование покупаете',
  },
  express: {
    id: 'express',
    name: 'Экспресс-кредит',
    forText: 'Срочные текущие нужды с минимумом документов',
    min: 100_000,
    max: 3_000_000,
    termMin: 6,
    termMax: 36,
    rate: 0.23,
    amountText: 'до 3 млн ₽',
    termText: '6–36 месяцев',
    docsText: 'Только выписка',
    purposes: ['Текущие расходы бизнеса', 'Срочная закупка', 'Другое'],
    documents: ['statement'],
    whatLabel: 'На что нужны деньги',
  },
}

export const productOrder: ProductId[] = ['working', 'equipment', 'express']

/** Простое правило «цель → продукт», без модели. Демонстрационное. */
export const goals: { productId: ProductId; label: string }[] = [
  { productId: 'equipment', label: 'Купить оборудование' },
  { productId: 'working', label: 'Пополнить оборотные средства' },
  { productId: 'express', label: 'Срочные текущие расходы' },
]

export interface DocumentInfo {
  title: string
  short: string
  hint: string
  required: boolean
}

export const documentCatalog: Record<DocumentKey, DocumentInfo> = {
  invoice: {
    title: 'Счёт или КП на оборудование',
    short: 'Счёт или КП',
    hint: 'От поставщика, с реквизитами и стоимостью',
    required: true,
  },
  statement: {
    title: 'Выписка по расчётному счёту за 12 месяцев',
    short: 'Выписка по счёту',
    hint: 'Из любого банка, в PDF',
    required: true,
  },
  reports: {
    title: 'Бухгалтерская отчётность за 2025 год',
    short: 'Отчётность за 2025 год',
    hint: 'Баланс и отчёт о финансовых результатах',
    required: false,
  },
  lease: {
    title: 'Договор аренды помещения',
    short: 'Договор аренды',
    hint: 'Все страницы, со сроком действия',
    required: true,
  },
  osv: {
    title: 'Оборотно-сальдовая ведомость по счёту 62',
    short: 'ОСВ по счёту 62',
    hint: 'За 9 месяцев 2026 года',
    required: true,
  },
}

/** Документы, которые аналитик может запросить дополнительно. */
export const requestableDocuments: DocumentKey[] = ['lease', 'osv']

export type StatusTone = 'grey' | 'blue' | 'orange' | 'green' | 'red'

export const statusInfo: Record<ApplicationStatus, { label: string; tone: StatusTone }> = {
  draft: { label: 'Черновик', tone: 'grey' },
  submitted: { label: 'Подана', tone: 'blue' },
  completeness: { label: 'Проверка полноты', tone: 'blue' },
  need_docs: { label: 'Нужны данные', tone: 'orange' },
  enrichment: { label: 'Обогащение', tone: 'blue' },
  scoring: { label: 'Оценка риска', tone: 'blue' },
  decision: { label: 'Кредитное решение', tone: 'blue' },
  manual_review: { label: 'Ручная проверка', tone: 'blue' },
  approved: { label: 'Одобрено', tone: 'green' },
  counter_offer: { label: 'Другие условия', tone: 'orange' },
  declined: { label: 'Отказ', tone: 'red' },
  signing: { label: 'Подписание', tone: 'green' },
  issued: { label: 'Выдано', tone: 'green' },
  closed: { label: 'Закрыта', tone: 'grey' },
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
/** Ориентир по долговой нагрузке из docs/04. Демонстрационный. */
export const DTI_LIMIT = 0.35
/** Срок ответа клиента на предложение, дней. */
export const OFFER_VALID_DAYS = 7
