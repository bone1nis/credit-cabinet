import type { ApplicationStatus } from './types'

/** Пять крупных этапов для клиента; подробные семь — в StageTimeline. */
export const clientStages = ['Заявка', 'Проверка', 'Решение', 'Подписание', 'Выдача'] as const

export interface NowNext {
  /** Индекс в clientStages. */
  stage: number
  now: string
  next: string
  /** Следующий шаг за клиентом. */
  action: boolean
  /** Путь оборвался на этом этапе: отказ или закрытие. */
  stopped?: boolean
}

const wait = 'Ничего делать не нужно — статус обновится здесь сам'

/** Единый словарь «Сейчас / Что дальше» по статусу заявки. Тексты не повторяют заголовки блоков статуса. */
export const nowNext: Record<ApplicationStatus, NowNext> = {
  draft: { stage: 0, now: 'Заявка ещё не отправлена', next: 'Заполните анкету и отправьте заявку', action: true },
  submitted: { stage: 1, now: 'Банк принял заявку', next: wait, action: false },
  completeness: { stage: 1, now: 'Проверяем, всё ли заполнено и приложено', next: wait, action: false },
  enrichment: { stage: 1, now: 'Проверяем данные компании и кредитную историю', next: wait, action: false },
  scoring: { stage: 1, now: 'Оцениваем риск по данным заявки', next: wait, action: false },
  need_docs: { stage: 1, now: 'Банку не хватает документов', next: 'Загрузите запрошенные документы ниже', action: true },
  decision: { stage: 2, now: 'Банк принимает решение по правилам', next: wait, action: false },
  manual_review: { stage: 2, now: 'Специалист банка изучает заявку', next: 'Ничего делать не нужно — решение появится здесь', action: false },
  approved: { stage: 2, now: 'Одобрено на запрошенных условиях', next: 'Примите условия, чтобы перейти к договору', action: true },
  counter_offer: { stage: 2, now: 'Банк изменил сумму или срок', next: 'Примите или отклоните предложение', action: true },
  declined: { stage: 2, now: 'Кредит не одобрен', next: 'Подайте новую заявку, когда изменятся причины отказа', action: false, stopped: true },
  closed: { stage: 2, now: 'Вы отказались от предложения банка', next: 'Можно подать новую заявку с другой суммой или сроком', action: false, stopped: true },
  signing: { stage: 3, now: 'Условия приняты, договор готов', next: 'Подпишите договор', action: true },
  issued: { stage: 5, now: 'Договор подписан, выдача отмечена', next: 'Ничего делать не нужно', action: false },
}
