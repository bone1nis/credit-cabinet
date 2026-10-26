import { useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Typography } from '@alfalab/core-components-typography'
import { notSuitableReasons, type Application } from '@/entities/application'
import { months, ratePercent, rub } from '@/shared/lib'
import { Caption, Card } from '@/shared/ui'
import { CounterOfferDialog } from '../DecisionDialogs'
import './ClientResponseBlock.scss'

/**
 * Ответ клиента на проверенные варианты Навигатора — в верхней части карточки сотрудника.
 * Выбор клиента — запрос рассмотрения, не принятие предложения: кнопка только открывает диалог «другие условия»
 * с подставленными условиями, а сервер перепроверяет их как любое решение сотрудника.
 */
export function ClientResponseBlock({ application, onRefresh }: { application: Application; onRefresh: () => void }) {
  const [open, setOpen] = useState(false)
  const navigator = application.navigator
  const response = navigator?.state === 'current' ? navigator.response : null
  if (!navigator || !response) return null
  const inReview = application.status === 'manual_review'
  const candidate = response.kind === 'select' ? navigator.candidates.find((c) => c.candidateId === response.candidateId) : undefined

  return (
    <Card aria-label="Ответ клиента" className={`client-response client-response_${response.kind === 'select' ? 'select' : 'refuse'}`}>
      <div className="client-response__eyebrow">Ответ клиента</div>
      <div className="client-response__head">
        <Typography.Text view="primary-large" weight="bold" tag="div">
          {response.kind === 'select'
            ? inReview ? 'Клиент выбрал проверенный вариант' : 'Клиент выбирал проверенный вариант'
            : 'Клиент сообщил, что варианты не подходят'}
        </Typography.Text>
        {inReview && <span className="client-response__tag">Ждёт вашего решения</span>}
      </div>
      <div className="client-response__row">
        <div className="client-response__facts">
          {response.kind === 'select' ? (
            <>
              <div className="client-response__big nowrap">{rub(response.amount ?? 0)} на {months(response.term ?? 0)}</div>
              {candidate && <div>Платёж ≈ {rub(Math.round(candidate.regularPayment))} в месяц · ставка {ratePercent(candidate.annualRate)} · переплата {rub(Math.round(candidate.interestTotal))}</div>}
            </>
          ) : (
            <div className="client-response__big">{notSuitableReasons[response.reason ?? 'other']}</div>
          )}
          {response.comment && <div className="client-response__comment">«{response.comment}»</div>}
        </div>
        {inReview && response.kind === 'select' && (
          <Button view="accent" size={48} onClick={() => setOpen(true)}>Предложить выбранные клиентом условия</Button>
        )}
      </div>
      <Caption>
        {!inReview
          ? 'Ответ клиента до решения по заявке. Решение уже принято — статус указан выше.'
          : response.kind === 'select'
            ? 'Это запрос рассмотрения, а не принятие предложения. Условия формируете вы, система перепроверит их по правилам банка.'
            : 'Условия не подставляются: ни один из проверенных вариантов клиенту не подошёл. Решение и комментарий — за вами.'}
      </Caption>
      {open && <CounterOfferDialog application={application} draft={application.aiDraft ?? null} onClose={() => setOpen(false)} onRefresh={onRefresh} />}
    </Card>
  )
}
