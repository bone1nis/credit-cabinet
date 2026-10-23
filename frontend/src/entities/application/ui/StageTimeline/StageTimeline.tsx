import { CheckmarkMIcon } from '@alfalab/icons-glyph/CheckmarkMIcon'
import { CrossMIcon } from '@alfalab/icons-glyph/CrossMIcon'
import { ExclamationCircleMIcon } from '@alfalab/icons-glyph/ExclamationCircleMIcon'
import { ClockMIcon } from '@alfalab/icons-glyph/ClockMIcon'
import { Typography } from '@alfalab/core-components-typography'
import type { Application } from '../../model/types'
import { Caption } from '@/shared/ui'
import './StageTimeline.scss'

type Mode = 'current' | 'attention' | 'closed'

interface Stage {
  title: string
  detail: string
}

const stages: Stage[] = [
  { title: 'Заявка подана', detail: '' },
  { title: 'Проверка полноты', detail: 'Все ли поля и документы на месте' },
  { title: 'Проверка данных компании', detail: 'ЕГРЮЛ и кредитная история' },
  { title: 'Оценка риска', detail: 'По данным заявки' },
  { title: 'Кредитное решение', detail: '' },
  { title: 'Подписание договора', detail: 'В кабинете' },
  { title: 'Выдача', detail: 'На расчётный счёт' },
]

/** Семь этапов рассмотрения, у каждого есть слово-состояние (цвет и иконка его не заменяют). */
export function StageTimeline({ application, audience = 'client', layout = 'column' }: { application: Application; audience?: 'client' | 'bank'; layout?: 'column' | 'row' }) {
  const bank = audience === 'bank'
  const row = layout === 'row'
  const { status } = application
  let current = 4
  let mode: Mode = 'current'
  const detail: Record<number, string> = {}

  // Автоматические этапы: «Сейчас» стоит на том шаге, который выполняет система.
  const systemStage: Partial<Record<Application['status'], number>> = {
    submitted: 1, completeness: 1, enrichment: 2, scoring: 3, decision: 4,
  }
  const systemIndex = systemStage[status]
  if (systemIndex !== undefined) {
    current = systemIndex
    detail[systemIndex] = application.processing ? application.processing.message : 'Выполняется автоматически'
  }
  if (status === 'manual_review') {
    detail[4] = bank ? 'Нужно решение сотрудника' : 'Заявку смотрит специалист банка'
    if (bank) mode = 'attention'
  }
  if (status === 'need_docs') {
    mode = bank ? 'current' : 'attention'
    detail[4] = bank ? 'Ждём документы от клиента' : 'Банк ждёт от вас документы'
  }
  if (status === 'counter_offer') {
    mode = bank ? 'current' : 'attention'
    detail[4] = bank ? 'Ждём ответ клиента на другие условия' : 'Банк предложил другие условия'
  }
  if (status === 'approved') {
    mode = bank ? 'current' : 'attention'
    detail[4] = bank ? 'Ждём принятия условий клиентом' : 'Банк одобрил заявку'
  }
  if (status === 'signing') {
    current = 5
    detail[4] = bank ? 'Клиент принял условия' : 'Условия приняты'
    detail[5] = bank ? 'Клиент подтверждает подписание' : 'Подтвердите подписание'
  }
  if (status === 'issued') {
    current = stages.length
    detail[5] = 'Договор подписан'
    detail[6] = 'Кредит выдан'
  }
  if (status === 'closed') {
    mode = 'closed'
    detail[4] = bank ? 'Клиент отказался от предложения' : 'Вы отказались от предложения'
  }
  if (status === 'declined') {
    mode = 'closed'
    detail[4] = bank ? 'Заявке отказано' : 'Банк отказал в кредите'
  }

  const list = (
    <ol className={row ? 'stage-timeline__timeline stage-timeline__timeline_row' : 'stage-timeline__timeline'} aria-label="Этапы рассмотрения заявки">
      {stages.map((stage, i) => {
        let kind: 'done' | 'current' | 'attention' | 'failed' | 'off' | 'todo'
        let state: string
        if (i < current) [kind, state] = ['done', 'Пройдено']
        else if (i === current)
          [kind, state] =
            mode === 'attention'
              ? ['attention', bank ? 'Нужно решение' : 'Нужно ваше действие']
              : mode === 'closed'
                ? status === 'declined' ? ['failed', 'Отказ'] : ['off', 'Заявка закрыта']
                : ['current', 'Сейчас']
        else [kind, state] = ['todo', mode === 'closed' ? 'Не будет' : 'Впереди']
        // В строке достаточно слова-состояния; пояснение — только у оборванного этапа (отказ, закрытие).
        const text = row && kind !== 'failed' && kind !== 'off' ? '' : detail[i] ?? stage.detail
        return (
          <li key={stage.title} className={['stage-timeline__item', `stage-timeline__${kind}`].filter(Boolean).join(' ')} data-state={kind} aria-current={kind === 'current' || kind === 'attention' ? 'step' : undefined}>
            <span className="stage-timeline__dot" aria-hidden>
              {kind === 'done' && <CheckmarkMIcon />}
              {kind === 'attention' && <ExclamationCircleMIcon />}
              {kind === 'failed' && <CrossMIcon />}
              {kind === 'current' && <ClockMIcon />}
            </span>
            <div>
              <Typography.Text view="primary-medium" weight="medium" tag="div" className="stage-timeline__title">
                {stage.title}
              </Typography.Text>
              <Caption>
                {state}
                {text ? ` · ${text}` : ''}
              </Caption>
            </div>
          </li>
        )
      })}
    </ol>
  )
  // Контейнер задаёт ширину для адаптивной раскладки: в узкой колонке строка превращается в столбец.
  return row ? <div className="stage-timeline__scope">{list}</div> : list
}
