import type { ProductId } from '@/entities/application'

export type OutcomeTone = 'green' | 'blue' | 'orange' | 'red'

/**
 * Синтетическая компания для демонстрации. Значения совпадают с backend (`TestCompanies.cs`): заявка проходит
 * настоящий конвейер, исход определяет он — здесь только предзаполнение анкеты и описание ожидаемого результата.
 */
export interface DemoCompany {
  inn: string
  name: string
  industry: string
  about: string
  /** Возраст бизнеса и ключевая особенность для кредитного решения. */
  traits: string[]
  product: ProductId
  amount: number
  term: number
  purpose: string
  what: string
  revenue: number
  expenses: number
  /** Остаток долга и ежемесячные платежи по действующим кредитам. */
  debt: number
  payments: number
  contact: { name: string; position: string; phone: string }
  outcome: { tone: OutcomeTone; label: string; why: string }
}

export const demoCompanies: DemoCompany[] = [
  {
    inn: '7701234567',
    name: 'ООО «Пекарня Восход»',
    industry: 'Производство хлеба и мучных изделий',
    about: 'Пекарня с розничной сетью хочет открыть второй цех: нужны ротационная печь и тестомес.',
    traits: ['Работает с 2021 года', 'Сезонная просадка продаж летом', 'Оценка риска в пограничной зоне'],
    product: 'equipment',
    amount: 4_500_000,
    term: 36,
    purpose: 'Покупка нового оборудования',
    what: 'Ротационная печь и тестомес для второго цеха, поставщик ООО «ТермоПром»',
    revenue: 18_000_000,
    expenses: 12_600_000,
    debt: 800_000,
    payments: 45_000,
    contact: { name: 'Соколова Анна Викторовна', position: 'Генеральный директор', phone: '+7 916 555-23-41' },
    outcome: { tone: 'blue', label: 'Ручная проверка и проверенные варианты', why: 'Сумма велика для выручки: банк считает меньшую сумму или больший срок.' },
  },
  {
    inn: '7715432109',
    name: 'ООО «Грин Логистик»',
    industry: 'Грузовой автотранспорт',
    about: 'Транспортная компания с ровным потоком выручки и без долгов просит оборотные средства на топливо и запчасти.',
    traits: ['Работает с 2010 года', 'Долгов и просрочек нет', 'Много покупателей, ровная выручка'],
    product: 'working',
    amount: 2_500_000,
    term: 24,
    purpose: 'Расчёты с поставщиками',
    what: 'Оплата топлива и запчастей',
    revenue: 60_000_000,
    expenses: 50_000_000,
    debt: 0,
    payments: 0,
    contact: { name: 'Белова Ольга Петровна', position: 'Генеральный директор', phone: '+7 495 300-40-50' },
    outcome: { tone: 'green', label: 'Одобрение по правилам', why: 'Оценка высокая, нагрузка ниже порога: решение принимает система.' },
  },
  {
    inn: '6658123450',
    name: 'ООО «ТехСнаб»',
    industry: 'Станки и машины специального назначения',
    about: 'Производитель покупает линию лазерной резки; компания крупная, но уже несёт значительную долговую нагрузку.',
    traits: ['Работает с 2016 года', 'Один покупатель ≈ 60% поступлений', 'Нагрузка по кредитам выше порога'],
    product: 'equipment',
    amount: 28_000_000,
    term: 60,
    purpose: 'Покупка нового оборудования',
    what: 'Линия лазерной резки металла',
    revenue: 120_000_000,
    expenses: 96_000_000,
    debt: 12_000_000,
    payments: 400_000,
    contact: { name: 'Громов Игорь Сергеевич', position: 'Директор', phone: '+7 343 200-30-40' },
    outcome: { tone: 'orange', label: 'Банк предлагает другие условия', why: 'Оценка хорошая, но по запрошенным условиям нагрузка выше порога.' },
  },
  {
    inn: '7725987650',
    name: 'ООО «Старт Плюс»',
    industry: 'Интернет-торговля',
    about: 'Молодой магазин просит экспресс-кредит на первую партию товара.',
    traits: ['Бизнесу меньше 3 месяцев', 'Выписка за 2 месяца', 'Нет кредитной истории'],
    product: 'express',
    amount: 1_500_000,
    term: 18,
    purpose: 'Срочная закупка',
    what: 'Закупка первой партии товара',
    revenue: 6_000_000,
    expenses: 5_000_000,
    debt: 0,
    payments: 0,
    contact: { name: 'Ким Денис Валерьевич', position: 'Директор', phone: '+7 903 400-50-60' },
    outcome: { tone: 'red', label: 'Отказ по стоп-фактору', why: 'Минимальный возраст бизнеса — 3 месяца; сумму и срок это не меняет.' },
  },
]

export const findDemoCompany = (inn: string | null | undefined) => demoCompanies.find((c) => c.inn === inn)
