import { useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Typography } from '@alfalab/core-components-typography'
import { Caption, Card, DefList, Money, SectionTitle } from '@/shared/ui'
import { months, rub } from '@/shared/lib'
import { categoryLabel, confirmationLabel, diagnosisCopy, fieldLabel } from '../../model/diagnosis-copy'
import { coveragePercent, decisionMapMode, tradeoff, type DecisionMapMode } from '../../model/decision-map'
import type { Application, NavigatorCandidate } from '../../model/types'
import { coverageText, kindTitle, kopecks, percent } from '../../model/candidate-format'
import { ClientActions, ResponseSummary, Schedule } from '../CandidatesBlock/CandidatesBlock'
import './DecisionMap.scss'

const requestStatus: Record<DecisionMapMode, { text: string; tone: 'ok' | 'warn' | 'bad' }> = {
  passes: { text: 'Проверки по правилам пройдены', tone: 'ok' },
  options: { text: 'Запрос не проходит проверки', tone: 'warn' },
  none: { text: 'Запрос не проходит проверки', tone: 'warn' },
  data: { text: 'Не хватает данных для проверки', tone: 'warn' },
  stop: { text: 'Продолжить по текущим условиям нельзя', tone: 'bad' },
}

const nextText: Record<DecisionMapMode, string> = {
  passes: 'Проверки пройдены — это результат проверки правил, а не предложение банка. Условия подтверждает банк; статус заявки указан выше.',
  options: 'Эти варианты проверены по правилам банка. Выбор — запрос рассмотрения: условия формирует сотрудник, а не принятие предложения.',
  none: 'Допустимых вариантов в рамках этого продукта не найдено. Банк рассмотрит заявку и сообщит, что можно изменить.',
  data: 'Уточните указанные данные — проверку можно повторить в этой же заявке. Пока сведений недостаточно, варианты не подбираются.',
  stop: 'Это ограничение нельзя снять изменением суммы, срока или продукта. Когда подтверждённые сведения изменятся, можно подать новую заявку.',
}

function tradeoffText(c: NavigatorCandidate, form: Application['form']) {
  const t = tradeoff(c, { amount: form.amount, term: form.term })
  if (!t) return null
  const amount = t.amountDelta < 0 ? `сумма меньше запрошенной на ${rub(-t.amountDelta)}` : t.amountDelta > 0 ? `сумма больше запрошенной на ${rub(t.amountDelta)}` : 'сумма как в запросе'
  const term = t.termDelta > 0 ? `срок длиннее на ${months(t.termDelta)}` : t.termDelta < 0 ? `срок короче на ${months(-t.termDelta)}` : 'срок как в запросе'
  const text = `${amount}, ${term}`
  return text[0].toUpperCase() + text.slice(1) + '.'
}

function CandidateDetails({ candidate, application }: { candidate: NavigatorCandidate; application: Application }) {
  const share = coveragePercent(candidate.coverage)
  const compromise = tradeoffText(candidate, application.form)
  return (
    <div className="decision-map__details" role="region" aria-label="Детали выбранного варианта" aria-live="polite">
      <Typography.Text view="primary-large" weight="bold" tag="div">{kindTitle[candidate.kind]}: {rub(candidate.amount)} на {months(candidate.term)}</Typography.Text>
      {compromise && <Typography.Text view="primary-medium" tag="p">{compromise}</Typography.Text>}
      <DefList variant="rows" items={[
        { label: 'Платёж в месяц', value: <Money>{kopecks(candidate.regularPayment)}</Money> },
        ...(Math.abs(candidate.lastPayment - candidate.regularPayment) >= 1 ? [{ label: 'Последний платёж', value: <Money>{kopecks(candidate.lastPayment)}</Money> }] : []),
        { label: 'Общая выплата', value: <Money>{kopecks(candidate.totalRepayment)}</Money> },
        { label: 'Переплата', value: <Money>{kopecks(candidate.interestTotal)}</Money> },
        { label: 'Ставка', value: `${percent(candidate.annualRate)} годовых` },
        ...(share !== null ? [{ label: 'Покрытие задачи', value: `${share}% стоимости покупки` }] : []),
      ]} />
      <div className="decision-map__muted">{coverageText(candidate.coverage)}</div>
      <Schedule candidate={candidate} />
    </div>
  )
}

/**
 * Карта решений: запрос → ограничения → проверенные варианты → что дальше. Только отображение ответа backend:
 * допустимость вариантов не пересчитывается, при нехватке данных или стоп-факторе вариантов нет.
 * Выбор и «не подходит» выполняют те же ClientActions, что и в блоке вариантов.
 */
export function DecisionMap({ application }: { application: Application }) {
  const navigator = application.navigator
  const [picked, setPicked] = useState<string | null>(() => (navigator?.response?.kind === 'select' ? navigator.response.candidateId : null))
  if (!navigator || navigator.state !== 'current') return null
  const mode = decisionMapMode(navigator)
  const form = application.form
  const candidates = mode === 'options' ? navigator.candidates : []
  const active = candidates.find((c) => c.candidateId === picked) ?? null
  const status = requestStatus[mode]
  const canAnswer = mode === 'options' && application.status === 'manual_review'

  return (
    <Card aria-label="Карта решений">
      <SectionTitle>Карта решений</SectionTitle>
      <div className="decision-map__scope">
      <ol className="decision-map__flow" aria-label="Путь заявки: запрос, ограничения, варианты">
        <li className="decision-map__node" data-active={active ? '' : undefined}>
          <Caption>1 · Ваш запрос</Caption>
          <div className="decision-map__big nowrap">{rub(form.amount ?? 0)}</div>
          <div>на {months(form.term ?? 0)}</div>
          <div className="decision-map__status" data-tone={status.tone}>{status.text}</div>
        </li>

        <li className="decision-map__node" data-active={active ? '' : undefined}>
          <Caption>{mode === 'data' ? '2 · Что нужно уточнить' : '2 · Ограничения'}</Caption>
          {navigator.obstacles.length === 0 ? (
            <Typography.Text view="primary-medium" tag="p">{mode === 'passes' ? 'Ограничений не выявлено.' : 'Причины ограничения не указаны.'}</Typography.Text>
          ) : (
            <ul className="decision-map__obstacles">
              {navigator.obstacles.map((o, i) => {
                const copy = diagnosisCopy(o)
                return (
                  <li key={`${o.code}-${i}`} data-obstacle={o.code}>
                    <Typography.Text view="primary-medium" weight="bold" tag="div">{copy.title}</Typography.Text>
                    <Typography.Text view="primary-small" tag="p">{o.message}</Typography.Text>
                    {o.fields.length > 0 && <div className="decision-map__muted">{o.confirmation === 'confirmed' ? 'Связано с данными' : 'Что уточнить'}: {o.fields.map(fieldLabel).join(', ')}</div>}
                    <div className="decision-map__muted">{categoryLabel[o.category]} · {confirmationLabel[o.confirmation]}</div>
                    {/* При стоп-факторе советы по другим причинам (сумма, срок) выглядели бы путём к одобрению — их не показываем. */}
                    {(mode !== 'stop' || o.category === 'stop_factor') && (
                      <details className="decision-map__more">
                        <summary>Что можно сделать и что не поможет</summary>
                        <div><b>Можно:</b> {copy.action}</div>
                        <div><b>Не поможет:</b> {copy.wontHelp}</div>
                      </details>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </li>

        <li className="decision-map__node" data-active={active ? '' : undefined}>
          <Caption>3 · Проверенные варианты</Caption>
          {candidates.length > 0 ? (
            <ul className="decision-map__candidates">
              {candidates.map((c) => {
                const chosen = navigator.response?.kind === 'select' && navigator.response.candidateId === c.candidateId
                return (
                  <li key={c.candidateId} className="decision-map__candidate" data-candidate={c.kind}
                    data-picked={picked === c.candidateId ? '' : undefined} data-dim={active && active.candidateId !== c.candidateId ? '' : undefined}>
                    <Typography.Text view="primary-medium" color="secondary" weight="medium" tag="div">{kindTitle[c.kind]}</Typography.Text>
                    <div className="decision-map__big nowrap">{rub(c.amount)}</div>
                    <div>на {months(c.term)} · <Money>{kopecks(c.regularPayment)}</Money> в месяц</div>
                    {chosen && <div className="decision-map__status" data-tone="ok">Вы выбрали этот вариант</div>}
                    <Button view="secondary" size={40} aria-pressed={picked === c.candidateId}
                      onClick={() => setPicked(picked === c.candidateId ? null : c.candidateId)}>
                      {picked === c.candidateId ? 'Скрыть детали' : 'Показать детали'}
                    </Button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <Typography.Text view="primary-medium" tag="p">
              {mode === 'passes' ? 'Альтернативы не требуются: запрос проходит проверки.'
                : mode === 'stop' ? 'Путей продолжения по текущим условиям нет.'
                : mode === 'data' ? 'Варианты появятся после уточнения данных.'
                : 'Допустимых вариантов нет.'}
            </Typography.Text>
          )}
        </li>
      </ol>
      </div>

      {active && <CandidateDetails candidate={active} application={application} />}

      <div className="decision-map__next">
        <Caption>Что дальше</Caption>
        <Typography.Text view="primary-medium" tag="p">
          {mode === 'passes' && application.status === 'approved' ? 'Проверки пройдены, банк одобрил заявку на запрошенных условиях: предложение и срок ответа указаны выше.' : nextText[mode]}
        </Typography.Text>
        {navigator.response && <ResponseSummary response={navigator.response} audience="client" />}
        {canAnswer && !picked && <Caption>Откройте детали варианта на карте, чтобы выбрать его, либо сообщите, что варианты не подходят.</Caption>}
        {canAnswer && <ClientActions application={application} candidates={navigator.candidates} onlyCandidateId={picked} />}
      </div>
    </Card>
  )
}
