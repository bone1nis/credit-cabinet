import { useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Radio } from '@alfalab/core-components-radio'
import { RadioGroup } from '@alfalab/core-components-radio-group'
import { Textarea } from '@alfalab/core-components-textarea'
import { Typography } from '@alfalab/core-components-typography'
import { Card, DefList, FieldError, Money, SectionTitle } from '@/shared/ui'
import { months, rub, useOperation } from '@/shared/lib'
import { annuityPayment, applicationRate } from '../../model/calc'
import { applicationCommands } from '../../model/store'
import type { Application, NavigatorCandidate, NavigatorResponse, NotSuitableReason } from '../../model/types'
import './CandidatesBlock.scss'

const reasons: Record<NotSuitableReason, string> = {
  need_full_amount: 'Нужна вся сумма',
  payment_too_high: 'Слишком большой платёж',
  too_expensive: 'Слишком дорого',
  other: 'Другое',
}

function ResponseSummary({ response, audience }: { response: NavigatorResponse; audience: 'client' | 'bank' }) {
  const [who, chose, told] = audience === 'client' ? ['Вы', 'выбрали', 'сообщили'] : ['Клиент', 'выбрал', 'сообщил']
  return (
    <div className="candidates-block__response" role="status" data-response={response.kind}>
      <Typography.Text view="primary-medium" weight="medium" tag="div">
        {response.kind === 'select'
          ? `${who} ${chose} вариант: ${rub(response.amount ?? 0)} на ${months(response.term ?? 0)}`
          : `${who} ${told}, что варианты не подходят: ${reasons[response.reason ?? 'other'].toLowerCase()}`}
      </Typography.Text>
      {response.comment && <Typography.Text view="primary-small" color="secondary" tag="div">«{response.comment}»</Typography.Text>}
      <Typography.Text view="primary-small" color="secondary" tag="div">
        {audience === 'client' ? 'Специалист рассмотрит ответ. Это не принятие предложения банка.' : 'Выбор клиента — запрос рассмотрения; условия формирует сотрудник и проверяет система.'}
      </Typography.Text>
    </div>
  )
}

/** Клиент выбирает вариант или сообщает, почему они не подходят. Суммы не передаются: сервер берёт их по revision/candidateId. */
function ClientActions({ application, candidates }: { application: Application; candidates: NavigatorCandidate[] }) {
  const navigator = application.navigator!
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<NotSuitableReason | null>(null)
  const [comment, setComment] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const send = useOperation(async (operationId, input: Parameters<typeof applicationCommands.respondToNavigator>[1]) => {
    await applicationCommands.respondToNavigator(application.id, input, { expectedVersion: application.version, operationId })
    setOpen(false)
  })
  const selected = navigator.response?.kind === 'select' ? navigator.response.candidateId : null
  return (
    <div className="candidates-block__actions">
      <div className="candidates-block__buttons">
        {candidates.map((c) => (
          <Button key={c.candidateId} view={selected === c.candidateId ? 'secondary' : 'primary'} size={48} loading={send.pending}
            disabled={selected === c.candidateId}
            onClick={() => void send.run({ revision: navigator.revision, kind: 'select', candidateId: c.candidateId })}>
            {selected === c.candidateId ? 'Вариант выбран' : `Выбрать: ${rub(c.amount)} на ${months(c.term)}`}
          </Button>
        ))}
        <Button view="secondary" size={48} onClick={() => setOpen((v) => !v)} aria-expanded={open}>Ни один не подходит</Button>
      </div>
      {open && (
        <div className="candidates-block__notSuitable">
          <RadioGroup label="Почему не подходит" name="not-suitable-reason" value={reason} error={problem ?? undefined}
            onChange={(_, { value }) => { setReason(value as NotSuitableReason); setProblem(null) }}>
            {(Object.keys(reasons) as NotSuitableReason[]).map((key) => <Radio key={key} value={key} label={reasons[key]} />)}
          </RadioGroup>
          <Textarea block minRows={2} label="Комментарий (необязательно)" aria-label="Комментарий" maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />
          <div>
            <Button view="accent" size={48} loading={send.pending} onClick={() => {
              if (!reason) return setProblem('Выберите причину')
              void send.run({ revision: navigator.revision, kind: 'not_suitable', reason, comment: comment.trim() || undefined })
            }}>Отправить ответ</Button>
          </div>
        </div>
      )}
      <FieldError>{send.error ?? undefined}</FieldError>
    </div>
  )
}

const kindTitle = { lower_amount: 'Меньшая сумма', longer_term: 'Больший срок' } as const
const kopecks = (value: number) => rub(Math.round(value))
const percent = (rate: number) => `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(rate * 100)}%`

function coverageText(c: NavigatorCandidate['coverage']) {
  if (!c.known) return `Недостаточно данных для оценки покрытия: ${c.reason?.toLowerCase() ?? 'не указаны стоимость покупки и свои средства'}.`
  const own = c.ownFunds ? ` и свои ${rub(c.ownFunds)}` : ''
  return c.uncovered
    ? `Покупка ${rub(c.purchaseCost ?? 0)}: кредит${own} закрывают ${rub(c.available ?? 0)}, не покрыто ${rub(c.uncovered)}.`
    : `Покупка ${rub(c.purchaseCost ?? 0)} полностью покрывается: кредит${own}.`
}

function Schedule({ candidate }: { candidate: NavigatorCandidate }) {
  return (
    <details className="candidates-block__schedule">
      <summary>График платежей ({candidate.schedule.length})</summary>
      <div className="candidates-block__scroll">
        <table>
          <thead><tr><th scope="col">№</th><th scope="col">Платёж</th><th scope="col">Основной долг</th><th scope="col">Проценты</th><th scope="col">Остаток</th></tr></thead>
          <tbody>
            {candidate.schedule.map((r) => (
              <tr key={r.number}><td>{r.number}</td><td>{kopecks(r.payment)}</td><td>{kopecks(r.principal)}</td><td>{kopecks(r.interest)}</td><td>{kopecks(r.balance)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

/**
 * Проверенные варианты по текущим данным: платёж, общая выплата и переплата, покрытие задачи.
 * Это расчёт, а не предложение банка; «лучшим» ни один вариант не называется — выбор за клиентом.
 */
export function CandidatesBlock({ application, audience = 'client' }: { application: Application; audience?: 'client' | 'bank' }) {
  const navigator = application.navigator
  if (!navigator || navigator.state !== 'current' || navigator.candidateState !== 'complete') return null
  const { candidates } = navigator
  const form = application.form
  if (!candidates.length) {
    if (navigator.originalRequestStatus === 'passes_checks') return null
    return (
      <Card aria-label="Варианты условий">
        <SectionTitle>Варианты условий</SectionTitle>
        <Typography.Text view="primary-medium" tag="p">
          По текущим данным допустимых вариантов в рамках этого продукта не найдено. Банк рассмотрит заявку и сообщит, что можно изменить.
        </Typography.Text>
      </Card>
    )
  }
  const requestedPayment = annuityPayment(form.amount ?? 0, form.term ?? 0, applicationRate(application, false))
  const forBank = audience === 'bank'
  return (
    <Card aria-label="Варианты условий">
      <SectionTitle>{forBank ? 'Проверенные варианты для решения' : 'Варианты условий'}</SectionTitle>
      <Typography.Text view="primary-medium" tag="p">
        {forBank
          ? 'Варианты прошли проверку правил на данных заявки. Их можно взять за основу встречного предложения; клиент видит те же расчёты и может выбрать вариант.'
          : 'Эти варианты проходят проверку правил на ваших данных. Чем длиннее срок, тем меньше платёж, но больше переплата.'}
      </Typography.Text>
      <div className="candidates-block__grid">
        <div className={`candidates-block__card candidates-block__requested`}>
          <Typography.Text view="primary-medium" color="secondary" weight="medium" tag="div">{forBank ? 'Запрошено клиентом' : 'Вы запросили'}</Typography.Text>
          <div className={`candidates-block__big nowrap`}>{rub(form.amount ?? 0)}</div>
          <DefList variant="rows" items={[
            { label: 'Срок', value: months(form.term ?? 0) },
            { label: 'Платёж в месяц', value: <Money>≈ {rub(Math.round(requestedPayment))}</Money> },
          ]} />
        </div>
        {candidates.map((c) => (
          <div className="candidates-block__card" key={c.candidateId} data-candidate={c.kind}>
            <Typography.Text view="primary-medium" color="secondary" weight="medium" tag="div">{kindTitle[c.kind]}</Typography.Text>
            <div className={`candidates-block__big nowrap`}>{rub(c.amount)}</div>
            <DefList variant="rows" items={[
              { label: 'Срок', value: months(c.term) },
              { label: 'Платёж в месяц', value: <Money>{kopecks(c.regularPayment)}</Money> },
              ...(Math.abs(c.lastPayment - c.regularPayment) >= 1 ? [{ label: 'Последний платёж', value: <Money>{kopecks(c.lastPayment)}</Money> }] : []),
              { label: 'Общая выплата', value: <Money>{kopecks(c.totalRepayment)}</Money> },
              { label: 'Переплата', value: <Money>{kopecks(c.interestTotal)}</Money> },
              { label: 'Ставка', value: `${percent(c.annualRate)} годовых` },
            ]} />
            <div className="candidates-block__coverage">{coverageText(c.coverage)}</div>
            <Schedule candidate={c} />
          </div>
        ))}
      </div>
      {navigator.response && <ResponseSummary response={navigator.response} audience={audience} />}
      {audience === 'client' && application.status === 'manual_review' && <ClientActions application={application} candidates={candidates} />}
    </Card>
  )
}
