import { useId, useState, type ReactNode } from 'react'
import { Button } from '@alfalab/core-components-button'
import { CheckmarkMIcon } from '@alfalab/icons-glyph/CheckmarkMIcon'
import { Typography } from '@alfalab/core-components-typography'
import { Caption, Card, DefList, Money, SectionTitle } from '@/shared/ui'
import { months, rub, useMediaQuery } from '@/shared/lib'
import { requestedPayment } from '../../model/calc'
import { diagnosisCopy, fieldLabel } from '../../model/diagnosis-copy'
import { compareColumns, coveragePercent, decisionMapMode, tradeoff, type CompareColumn, type DecisionMapMode } from '../../model/decision-map'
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

/**
 * Варианты проверены, но клиент отвечает на них только пока заявку рассматривает специалист (manual_review).
 * В остальных статусах невыбираемые варианты и сравнение не показываем: вместо них короткий текст по статусу, без обещаний.
 */
const lockedOptions: Partial<Record<Application['status'], { node: string; next: string }>> = {
  counter_offer: { node: 'Банк уже предложил условия — они показаны выше.', next: 'Ответьте на предложение банка выше.' },
  need_docs: { node: 'Варианты будут доступны после рассмотрения документов.', next: 'Загрузите запрошенные документы выше — заявка продолжит рассмотрение.' },
  declined: { node: 'По заявке принято решение, выбрать вариант уже нельзя.', next: 'Решение по заявке принято — статус указан выше.' },
}
const lockedDefault = { node: 'Выбор варианта сейчас недоступен.', next: 'Статус заявки указан выше.' }

function tradeoffText(c: NavigatorCandidate, form: Application['form']) {
  const t = tradeoff(c, { amount: form.amount, term: form.term })
  if (!t) return null
  const amount = t.amountDelta < 0 ? `сумма меньше запрошенной на ${rub(-t.amountDelta)}` : t.amountDelta > 0 ? `сумма больше запрошенной на ${rub(t.amountDelta)}` : 'сумма как в запросе'
  const term = t.termDelta > 0 ? `срок длиннее на ${months(t.termDelta)}` : t.termDelta < 0 ? `срок короче на ${months(-t.termDelta)}` : 'срок как в запросе'
  const text = `${amount}, ${term}`
  return text[0].toUpperCase() + text.slice(1) + '.'
}

function CandidateDetails({ id, candidate, application }: { id: string; candidate: NavigatorCandidate; application: Application }) {
  const share = coveragePercent(candidate.coverage)
  const compromise = tradeoffText(candidate, application.form)
  return (
    <div id={id} className="decision-map__details" role="region" aria-label="Детали выбранного варианта">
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

const signed = (n: number, unit: (v: number) => string) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${unit(Math.abs(n))}`

/** Ячейка значения: null — «Не рассчитано» (данных нет), а не нулевая или придуманная цифра. */
function Cell({ value, format, delta }: { value: number | null; format: (v: number) => string; delta?: string | null }) {
  if (value === null) return <span className="decision-map__none">Не рассчитано</span>
  return (
    <>
      <span className="nowrap">{format(value)}</span>
      {delta && <span className="decision-map__delta">{delta}</span>}
    </>
  )
}

/** Сравнение с исходным запросом: только значения из данных backend; изменения отмечены нейтрально, оценок «лучше/выгоднее» нет. */
function CompareTable({ columns }: { columns: CompareColumn[] }) {
  const rows: Array<{ title: string; cell: (c: CompareColumn) => ReactNode }> = [
    { title: 'Сумма', cell: (c) => <Cell value={c.amount} format={rub} delta={c.amountDelta ? signed(c.amountDelta, rub) : null} /> },
    { title: 'Срок', cell: (c) => <Cell value={c.term} format={months} delta={c.termDelta ? signed(c.termDelta, months) : null} /> },
    { title: 'Ставка', cell: (c) => <Cell value={c.rate} format={percent} /> },
    { title: 'Платёж в месяц', cell: (c) => <Cell value={c.payment} format={c.paymentApprox ? (v) => `≈ ${rub(Math.round(v))}` : kopecks} /> },
    { title: 'Переплата', cell: (c) => <Cell value={c.overpayment} format={kopecks} /> },
    { title: 'Общая выплата', cell: (c) => <Cell value={c.total} format={kopecks} /> },
  ]
  return (
    <div className="decision-map__compare" role="region" aria-label="Сравнение с исходным запросом" tabIndex={0}>
      <table>
        <caption className="sr-only">Сравнение исходного запроса и проверенных вариантов</caption>
        <thead>
          <tr>
            <th scope="col">Показатель</th>
            {columns.map((c) => <th key={c.key} scope="col">{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.title}>
              <th scope="row">{r.title}</th>
              {columns.map((c) => <td key={c.key}>{r.cell(c)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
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
  const uid = useId()
  const narrow = useMediaQuery('(max-width: 720px)')
  if (!navigator || navigator.state !== 'current') return null
  const mode = decisionMapMode(navigator)
  const form = application.form
  const canAnswer = mode === 'options' && application.status === 'manual_review'
  const locked = mode === 'options' && !canAnswer ? lockedOptions[application.status] ?? lockedDefault : null
  const candidates = canAnswer ? navigator.candidates : []
  const active = candidates.find((c) => c.candidateId === picked) ?? null
  const status = requestStatus[mode]

  // Запрос проходит проверки и альтернатив нет: большая схема из пустых блоков не нужна.
  if (mode === 'passes') {
    return (
      <Card aria-label="Карта решений" className="decision-map decision-map_compact">
        <div className="decision-map__passes">
          <span className="decision-map__tick" aria-hidden><CheckmarkMIcon /></span>
          <div className="decision-map__passesBody">
            <Typography.Text view="primary-large" weight="bold" tag="div">Проверки по правилам пройдены</Typography.Text>
            <Typography.Text view="primary-medium" tag="p">
              Запрос {rub(form.amount ?? 0)} на {months(form.term ?? 0)}: ограничений не выявлено. Альтернативы не требуются.
            </Typography.Text>
            <Caption>
              {application.status === 'approved'
                ? 'Проверки пройдены, банк одобрил заявку на запрошенных условиях: предложение и срок ответа указаны выше.'
                : 'Это результат проверки правил, а не предложение банка и не окончательное одобрение: следующий этап определяет статус заявки.'}
            </Caption>
          </div>
        </div>
      </Card>
    )
  }

  // Платёж исходного запроса — тот же расчёт, что в блоке предложения и на шаге «Проверка»; без полной ставки заявки не показываем.
  const rate = application.pricing?.complete ? application.pricing.rate : null
  const columns = candidates.length > 0
    ? compareColumns({ amount: form.amount ?? 0, term: form.term ?? 0, rate,
      payment: rate !== null && form.amount && form.term ? requestedPayment(form, application.product, rate) : null }, candidates, kindTitle)
    : []

  return (
    <Card aria-label="Карта решений" className="decision-map">
      <SectionTitle>Карта решений</SectionTitle>
      <ol className="decision-map__flow" aria-label="Путь заявки: запрос, ограничения, варианты">
        <li className="decision-map__node" data-node="request">
          <Caption>Ваш запрос</Caption>
          <div className="decision-map__big nowrap">{rub(form.amount ?? 0)} <span className="decision-map__term">на {months(form.term ?? 0)}</span></div>
          <div className="decision-map__status" data-tone={status.tone}>{status.text}</div>
        </li>

        <li className="decision-map__node" data-node="constraints">
          <Caption>{mode === 'data' ? 'Что нужно уточнить' : 'Что не проходит'}</Caption>
          {navigator.obstacles.length === 0 ? (
            <Typography.Text view="primary-medium" tag="p">Причины ограничения не указаны.</Typography.Text>
          ) : (
            <ul className="decision-map__obstacles">
              {navigator.obstacles.map((o, i) => {
                const copy = diagnosisCopy(o)
                return (
                  <li key={`${o.code}-${i}`} data-obstacle={o.code}>
                    <Typography.Text view="primary-medium" weight="bold" tag="div">{copy.title}</Typography.Text>
                    <Typography.Text view="primary-small" tag="p">{o.message}</Typography.Text>
                    {o.fields.length > 0 && <div className="decision-map__muted">{o.confirmation === 'confirmed' ? 'Связано с данными' : 'Что уточнить'}: {o.fields.map(fieldLabel).join(', ')}</div>}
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

        <li className="decision-map__node" data-node="options" data-current>
          <Caption>Проверенные варианты</Caption>
          {candidates.length > 0 ? (
            <>
              <ul className="decision-map__candidates">
                {candidates.map((c) => {
                  const chosen = navigator.response?.kind === 'select' && navigator.response.candidateId === c.candidateId
                  const open = picked === c.candidateId
                  const detailsId = `${uid}-${c.candidateId}`.replace(/[^a-zA-Z0-9_-]/g, '')
                  const t = tradeoff(c, { amount: form.amount, term: form.term })
                  return (
                    <li key={c.candidateId} className="decision-map__candidate" data-candidate={c.kind}
                      data-picked={open ? '' : undefined} data-dim={active && !open ? '' : undefined}>
                      {/* Строка варианта нажимается так же, как «Показать детали»; с клавиатуры — через кнопку ниже. */}
                      <div className="decision-map__candHead" onClick={() => setPicked(open ? null : c.candidateId)}>
                        <span className="decision-map__radio" aria-hidden />
                        <div className="decision-map__candMain">
                          <Typography.Text view="primary-medium" weight="bold" tag="div">
                            {kindTitle[c.kind]}: <span className="nowrap">{rub(c.amount)}</span> на {months(c.term)}
                          </Typography.Text>
                          <div className="decision-map__muted">
                            {t ? `${t.amountDelta ? `сумма ${signed(t.amountDelta, rub)}` : 'сумма та же'}, ${t.termDelta ? `срок ${signed(t.termDelta, months)}` : 'срок тот же'} · ` : ''}переплата {kopecks(c.interestTotal)}
                          </div>
                          {chosen && <div className="decision-map__status" data-tone="ok">Вы выбрали этот вариант</div>}
                        </div>
                        <div className="decision-map__pay">
                          <strong className="nowrap">{kopecks(c.regularPayment)}</strong>
                          <span className="decision-map__muted">в месяц</span>
                        </div>
                      </div>
                      <Button view="secondary" size={32} aria-expanded={open} aria-controls={open ? detailsId : undefined}
                        onClick={() => setPicked(open ? null : c.candidateId)}>
                        {open ? 'Скрыть детали' : 'Показать детали'}
                      </Button>
                      {open && <div className="decision-map__detailsWrap u-enter"><CandidateDetails id={detailsId} candidate={c} application={application} /></div>}
                    </li>
                  )
                })}
              </ul>
              {/* На телефоне сравнение свёрнуто: варианты и их детали уже показывают главное. */}
              {narrow ? (
                <details className="decision-map__compareToggle">
                  <summary>Сравнить с запросом</summary>
                  <CompareTable columns={columns} />
                  <Caption><span className="decision-map__scrollHint">Таблицу можно прокрутить вбок.</span></Caption>
                </details>
              ) : (
                <CompareTable columns={columns} />
              )}
            </>
          ) : (
            <Typography.Text view="primary-medium" tag="p">
              {locked ? locked.node
                : mode === 'stop' ? 'Путей продолжения по текущим условиям нет.'
                : mode === 'data' ? 'Варианты появятся после уточнения данных.'
                : 'Допустимых вариантов нет.'}
            </Typography.Text>
          )}
        </li>
      </ol>

      <div className="decision-map__next">
        <Caption>Что дальше</Caption>
        <Typography.Text view="primary-medium" tag="p">{locked ? locked.next : nextText[mode]}</Typography.Text>
        {navigator.response && <ResponseSummary response={navigator.response} audience="client" />}
        {canAnswer && !picked && <Caption>Откройте детали варианта на карте, чтобы выбрать его, либо сообщите, что варианты не подходят.</Caption>}
        {canAnswer && <ClientActions application={application} candidates={navigator.candidates} onlyCandidateId={picked} />}
      </div>
    </Card>
  )
}
