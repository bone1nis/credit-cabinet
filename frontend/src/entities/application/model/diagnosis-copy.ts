import type { NavigatorDiagnosis } from './types'

type Obstacle = NavigatorDiagnosis['obstacles'][number]

/** Разрешённые шаблонные пояснения по группам препятствий. Работают без ML; чувствительных порогов не раскрывают. */
export interface DiagnosisCopy {
  title: string
  /** Что можно сделать. */
  action: string
  /** Что не поможет — чтобы клиент не тратил время на бесполезные действия. */
  wontHelp: string
}

const byCategory: Record<Obstacle['category'], DiagnosisCopy> = {
  data: {
    title: 'Не хватает или не сходятся сведения',
    action: 'Уточните указанные данные — проверку можно повторить в этой же заявке.',
    wontHelp: 'Менять сумму или срок, пока сведений недостаточно для оценки.',
  },
  product: {
    title: 'Параметры не подходят продукту',
    action: 'Исправьте цель или срок либо выберите другой продукт из каталога и повторите проверку.',
    wontHelp: 'Снижение платежа не помогает, если цель или срок не подходят продукту.',
  },
  amount: {
    title: 'Запрошенная сумма выше допустимой',
    action: 'Рассмотрите меньшую сумму; недостающую часть стоимости можно закрыть собственными средствами.',
    wontHelp: 'Увеличение срока не снимает ограничение по сумме.',
  },
  debt_load: {
    title: 'Платёж высок для ваших поступлений',
    action: 'Проверьте меньшую сумму или больший срок в пределах продукта.',
    wontHelp: 'Неподтверждённое снижение расходов или обещание будущей выручки платёж не уменьшают.',
  },
  stop_factor: {
    title: 'Подтверждено ограничение банка',
    action: 'Ограничение связано с подтверждёнными сведениями. Когда они изменятся, можно подать новую заявку.',
    wontHelp: 'Меньшая сумма, больший срок или другой продукт этого ограничения не снимают.',
  },
}

/** Отдельные коды уточняют общий текст группы. */
const byCode: Partial<Record<string, Partial<DiagnosisCopy>>> = {
  required_fact_missing: { title: 'Не хватает сведений для проверки' },
  revenue_registry_mismatch: {
    title: 'Выручка отличается от данных реестра',
    action: 'Проверьте заявленную выручку и период: после уточнения банк повторит проверку.',
  },
  form_invalid: { title: 'Параметры заявки нужно проверить' },
  risk_review_required: {
    title: 'Нужно рассмотрение специалистом',
    action: 'Заявку рассмотрит специалист банка; он может запросить уточнения.',
    wontHelp: 'Изменение срока само по себе не меняет оценку риска.',
  },
  risk_declined: {
    title: 'Оценка риска не позволяет подтвердить условия',
    action: 'Специалист банка видит основания. Если данные о бизнесе изменились, подайте новую заявку.',
    wontHelp: 'Меньшая сумма или больший срок оценку риска не меняют.',
  },
}

export const diagnosisCopy = (o: Pick<Obstacle, 'category' | 'code'>): DiagnosisCopy => ({ ...byCategory[o.category], ...byCode[o.code] })

const fieldLabels: Record<string, string> = {
  'form.amount': 'Сумма кредита',
  'form.term': 'Срок',
  'form.purpose': 'Цель кредита',
  'form.what': 'Описание цели',
  'form.revenue': 'Выручка за 12 месяцев',
  'form.expenses': 'Расходы за 12 месяцев',
  'form.debt': 'Остаток долга по кредитам',
  'form.payments': 'Платежи по кредитам в месяц',
  'form.company': 'Данные компании',
  'form.contactName': 'ФИО контактного лица',
  'form.phone': 'Телефон',
  'enrichment.creditHistory': 'Кредитная история',
}

export const fieldLabel = (path: string) => fieldLabels[path] ?? path

/** Препятствия, которые клиенту стоит показывать: только актуальная диагностика с найденными причинами. */
export const visibleObstacles = (navigator: NavigatorDiagnosis | null | undefined) =>
  navigator && navigator.state === 'current' ? navigator.obstacles : []

export const categoryLabel: Record<Obstacle['category'], string> = {
  data: 'Данные',
  product: 'Параметры заявки',
  amount: 'Сумма',
  debt_load: 'Долговая нагрузка',
  stop_factor: 'Стоп-фактор',
}

export const confirmationLabel: Record<Obstacle['confirmation'], string> = {
  confirmed: 'подтверждено',
  unknown: 'не хватает данных',
  disputed: 'оспаривается',
}
