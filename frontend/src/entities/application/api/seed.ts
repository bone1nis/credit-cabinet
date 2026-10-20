import { uuid } from '@/shared/lib'
import { blankForm, createDraft } from '../model/transitions'
import type { Application, ApplicationForm, ApplicationStatus, Attachment, DocumentKey, ProductId } from '../model/types'

const DEMO_ACTOR = 'Демонстрационные данные'

/** Данные клиента из docs/04: ООО «Пекарня Восход». ЕГРЮЛ-запись для демо-поиска. */
export const demoCompany = {
  source: 'registry' as const,
  name: 'ООО «Пекарня Восход»',
  inn: '7701234567',
  ogrn: '1217700123456',
  director: 'Соколова Анна Викторовна',
  registeredAt: '15.03.2021',
  okved: '10.71 — Производство хлеба и мучных изделий недлительного хранения',
  address: 'г. Москва, ул. Примерная, д. 1, пом. 3',
}

export const demoClientForm = (): ApplicationForm => ({
  ...blankForm(),
  amount: 4_500_000,
  term: 36,
  purpose: 'Покупка нового оборудования',
  what: 'Ротационная печь и тестомес для второго цеха, поставщик ООО «ТермоПром»',
  inn: demoCompany.inn,
  company: demoCompany,
  contactName: 'Соколова Анна Викторовна',
  position: 'Генеральный директор',
  phone: '+7 916 555-23-41',
  revenue: 18_000_000,
  expenses: 12_600_000,
  debt: 800_000,
  payments: 45_000,
})

const queue: {
  number: string
  name: string
  inn: string
  product: ProductId
  amount: number
  status: ApplicationStatus
  at: string
  note: string
}[] = [
  { number: 'КЗ-2026-10477', name: 'ООО «Северный ветер»', inn: '7802345671', product: 'working', amount: 6_000_000, status: 'manual_review', at: '2026-10-20T11:12:00+03:00', note: 'Сумма велика относительно выручки — направлена специалисту' },
  { number: 'КЗ-2026-10475', name: 'ИП Ковалёв Дмитрий Сергеевич', inn: '500312345678', product: 'express', amount: 900_000, status: 'need_docs', at: '2026-10-20T09:48:00+03:00', note: 'Запрошен договор аренды помещения' },
  { number: 'КЗ-2026-10471', name: 'ООО «ТехСнаб»', inn: '6658123450', product: 'equipment', amount: 28_000_000, status: 'counter_offer', at: '2026-10-19T17:30:00+03:00', note: 'Предложены другие условия' },
  { number: 'КЗ-2026-10468', name: 'ООО «Грин Логистик»', inn: '7715432109', product: 'working', amount: 2_500_000, status: 'approved', at: '2026-10-19T15:05:00+03:00', note: 'Решение системы (демонстрационные данные)' },
  { number: 'КЗ-2026-10463', name: 'ООО «Старт Плюс»', inn: '7725987650', product: 'express', amount: 1_500_000, status: 'declined', at: '2026-10-19T12:21:00+03:00', note: 'Стоп-фактор: бизнесу меньше 3 месяцев' },
]

function backgroundApplication(row: (typeof queue)[number], index: number): Application {
  const base = createDraft(row.product, new Date(row.at), undefined, `demo-queue-${index}`)
  const term = row.product === 'equipment' ? 48 : row.product === 'working' ? 12 : 18
  const form: ApplicationForm = {
    ...demoClientForm(),
    amount: row.amount,
    term,
    inn: row.inn,
    company: { ...demoCompany, source: 'registry', name: row.name, inn: row.inn },
    contactName: 'Представитель компании',
    position: 'Руководитель',
    revenue: row.amount * 4,
    expenses: row.amount * 3,
    debt: 0,
    payments: 0,
  }
  const history = [
    { at: row.at, actor: DEMO_ACTOR, from: null, to: 'submitted' as const, text: 'Заявка поступила (демонстрационные данные)' },
    { at: row.at, actor: DEMO_ACTOR, from: 'submitted' as const, to: row.status, text: row.note },
  ]
  const app: Application = {
    ...base,
    ownership: 'other',
    status: row.status,
    number: row.number,
    form,
    step: 5,
    maxStep: 5,
    submittedAt: row.at,
    updatedAt: row.at,
    version: 1,
    history,
    documents: {},
  }
  const validUntil = '2026-12-31T00:00:00Z'
  if (row.status === 'counter_offer')
    app.offer = { amount: 21_000_000, term: 60, reason: 'dti', comment: 'Предложена меньшая сумма на более длинный срок.', validUntil }
  if (row.status === 'approved')
    app.offer = { amount: row.amount, term, reason: null, comment: 'Одобрено автоматически по правилам (демо).', validUntil }
  if (row.status === 'declined')
    app.decline = { reasons: ['documents'], comment: row.note }
  if (row.status === 'need_docs')
    app.documentRequest = { documents: ['lease'], comment: 'Нужен договор аренды помещения.', requestedAt: row.at }
  return app
}

/** Прошлый кредит клиента — только для списка «Завершённые». */
function previousLoan(): Application {
  const at = '2025-03-14T09:00:00Z'
  const base = createDraft('express', new Date(at), undefined, 'demo-previous-loan')
  return {
    ...base,
    number: 'КЗ-2025-03117',
    status: 'issued',
    version: 1,
    step: 5,
    maxStep: 5,
    form: { ...demoClientForm(), amount: 1_200_000, term: 24, purpose: 'Текущие расходы бизнеса' },
    submittedAt: at,
    history: [
      { at, actor: DEMO_ACTOR, from: null, to: 'issued', text: 'Исторический кредит. Остаток долга 800 000 ₽' },
    ],
  }
}

export function seedApplications(options: { emptyClient?: boolean } = {}): Application[] {
  const others = queue.map(backgroundApplication)
  return options.emptyClient ? others : [previousLoan(), ...others]
}

const demoFiles: Record<DocumentKey, { name: string; size: number }> = {
  invoice: { name: 'КП_ротационная_печь_ТермоПром.pdf', size: 1_258_000 },
  statement: { name: 'Выписка_40702_окт2025-сен2026.pdf', size: 3_565_000 },
  reports: { name: 'Отчётность_2025.pdf', size: 880_000 },
  lease: { name: 'Договор_аренды_цех_2.pdf', size: 2_202_000 },
  osv: { name: 'ОСВ_62_9м2026.pdf', size: 553_000 },
}

/** Демонстрационное имя документа без содержимого — для кнопки «Заполнить тестовыми данными». */
export function demoAttachment(key: DocumentKey, origin: Attachment['origin'] = 'application'): Attachment {
  return {
    id: uuid(),
    name: demoFiles[key].name,
    size: demoFiles[key].size,
    mimeType: 'application/pdf',
    uploadedAt: new Date().toISOString(),
    origin,
    demo: true,
  }
}

/** Значения «из выписки» — фиксированные, демонстрационные (docs/04). */
export const demoStatementValues = { revenue: 18_000_000, expenses: 12_600_000, payments: 45_000 }
