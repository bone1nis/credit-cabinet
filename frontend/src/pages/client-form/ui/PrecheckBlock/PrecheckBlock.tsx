import { useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { Typography } from '@alfalab/core-components-typography'
import { debtLoadLimit, RateBreakdown } from '@/entities/application'
import { Caption, Money, SubTitle } from '@/shared/ui'
import { months, ratePercent, rub, sharePercent } from '@/shared/lib'
import { precheckView } from '../../model/precheck'
import type { WhatIfState } from '../../model/use-what-if'
import './PrecheckBlock.scss'

/**
 * Предварительная проверка перед отправкой: показывает ответ backend (what-if) без собственных расчётов допустимости.
 * Полная проверка (реестр, бюро, оценка, правила) приходит только после сохранённого согласия клиента.
 */
export function PrecheckBlock({
  consent,
  state,
  onApply,
  applying,
}: {
  consent: boolean
  state: WhatIfState
  onApply: (amount: number, term: number) => void
  applying: boolean
}) {
  const view = precheckView(consent, state)
  const result = state.result
  const [kept, setKept] = useState<string | null>(null)
  // Применённые условия — явная строка после сохранения, чтобы смена суммы и срока не прошла незаметно.
  const [applied, setApplied] = useState<{ amount: number; term: number } | null>(null)
  const load = result?.debtLoad ?? null
  const pricing = result?.pricing ?? null

  return (
    <section className="precheck" aria-label="Предварительная проверка">
      <SubTitle>Предварительная проверка</SubTitle>
      <dl className="precheck__figures">
        <div>
          <dt>Платёж в месяц</dt>
          <dd>{result ? <Money>{rub(result.monthlyPayment)}</Money> : '—'}</dd>
        </div>
        <div>
          <dt>Долговая нагрузка</dt>
          <dd className={load === null ? undefined : load > debtLoadLimit ? 'cabinet-status-red' : 'cabinet-status-green'}>
            {load === null ? '—' : sharePercent(load)}
          </dd>
        </div>
        <div>
          <dt>Ставка</dt>
          <dd>{pricing ? `${ratePercent(pricing.rate)}${pricing.complete ? '' : ' · предварительная'}` : '—'}</dd>
        </div>
      </dl>
      {pricing && (
        <details className="precheck__rate">
          <summary>Из чего сложилась ставка</summary>
          <RateBreakdown rate={pricing.rate} baseRate={pricing.baseRate} adjustments={pricing.adjustments} preliminary={!pricing.complete} />
        </details>
      )}
      <div className="precheck__status" aria-live="polite" aria-atomic="true">
        <div key={view.kind} className="u-enter precheck__outcome">
        {view.kind === 'error' ? (
          <Plate view="negative" rounded title="Не удалось выполнить проверку"
            buttons={[<Button key="retry" size={32} view="secondary" onClick={state.retry}>Повторить</Button>]}>
            {state.message}
          </Plate>
        ) : view.kind === 'consent' ? (
          <Caption>Поставьте согласие ниже — проверим заявку по правилам банка до отправки</Caption>
        ) : view.kind === 'loading' ? (
          <Caption>Проверяем…</Caption>
        ) : view.kind === 'approve' ? (
          <Plate view="positive" rounded>Проверки по правилам проходят</Plate>
        ) : view.kind === 'review' ? (
          <Plate view="common" rounded>Заявку рассмотрит сотрудник</Plate>
        ) : view.kind === 'decline' ? (
          <Plate view="negative" rounded>{view.reason}</Plate>
        ) : view.kind === 'counter' ? (
          <Plate view="attention" rounded
            buttons={kept === `${view.amount}:${view.term}` ? undefined : [
              <Button key="apply" size={40} view="secondary" loading={applying} onClick={() => { setApplied({ amount: view.amount, term: view.term }); onApply(view.amount, view.term) }}>Применить</Button>,
              <Button key="keep" size={40} view="text" disabled={applying} onClick={() => setKept(`${view.amount}:${view.term}`)}>Оставить как есть</Button>,
            ]}>
            Вероятно, банк предложит другие условия: {rub(view.amount)} на {months(view.term)}.
          </Plate>
        ) : null}
        </div>
        {applied && !applying && view.kind !== 'error' && (
          <Typography.Text tag="p" view="primary-small" className="u-enter">Условия изменены на {rub(applied.amount)} на {months(applied.term)}.</Typography.Text>
        )}
      </div>
      <Caption>Это не решение банка. Итог — после проверки заявки.</Caption>
    </section>
  )
}
