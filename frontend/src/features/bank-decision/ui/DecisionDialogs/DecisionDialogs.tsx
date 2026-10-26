import { useRef, useState, type ReactNode } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Checkbox } from '@alfalab/core-components-checkbox'
import { Input } from '@alfalab/core-components-input'
import { Modal } from '@alfalab/core-components-modal'
import { Radio } from '@alfalab/core-components-radio'
import { RadioGroup } from '@alfalab/core-components-radio-group'
import { Textarea } from '@alfalab/core-components-textarea'
import { Typography } from '@alfalab/core-components-typography'
import {
  analystDeclineReasons,
  annuityPayment,
  applicationRate,
  applicationCommands,
  debtLoad,
  debtLoadLimit,
  declineReasons,
  documentCatalog,
  offerReasons,
  products,
  requestableDocuments,
  validateDecision,
  type AiDraft,
  type Application,
  type BankDecision,
  type DeclineReason,
  type DocumentKey,
  type OfferReason,
} from '@/entities/application'
import { digits, months, percent, rub, useErrorDescriptions, useOperation } from '@/shared/lib'
import { FieldError, Hint, LoadBar, MoneyInput, useToast } from '@/shared/ui'
import './DecisionDialogs.scss'

interface DialogProps {
  application: Application
  /** Для окна «другие условия»: какой источник условий подставить первым. По умолчанию — выбор клиента, если он есть. */
  prefer?: 'draft'
  /** Черновик решения: если его рекомендация совпадает с этим окном, поля заполняются из него. */
  draft?: AiDraft | null
  onClose: () => void
  onRefresh: () => void
}

/** Предупреждение, что поля пришли из черновика: решение всё равно принимает человек. */
function DraftNotice({ draft }: { draft: AiDraft }) {
  return (
    <div className="decision-dialog__sources">
      <div className="decision-dialog__source decision-dialog__source_draft">{draft.source === 'llm'
        ? `Поля заполнены черновиком ИИ (${draft.model}). Проверьте и при необходимости измените — решение принимаете вы.`
        : 'Поля заполнены черновиком системы. Проверьте и измените при необходимости.'}</div>
    </div>
  )
}

/** Итог условий строкой показателей v6: mono-подпись сверху, крупное значение, пояснение снизу. */
function Facts({ items }: { items: { label: string; value: ReactNode; sub?: ReactNode }[] }) {
  return (
    <dl className="decision-dialog__facts" aria-live="polite">
      {items.map((f) => (
        <div key={f.label} className="decision-dialog__fact">
          <dt>{f.label}</dt>
          <dd>
            <span className="decision-dialog__factValue nowrap">{f.value}</span>
            {f.sub && <span className="decision-dialog__factSub">{f.sub}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** Общая часть: отправка решения, ошибки сервера, закрытие. */
function useDecision({ application, onClose, onRefresh }: DialogProps, success: string) {
  const toast = useToast()
  const operation = useOperation(async (operationId, decision: BankDecision) => {
    try {
      await applicationCommands.decide(application.id, decision, { expectedVersion: application.version, operationId })
    } catch (e) {
      // Заявку могли изменить в другой вкладке: подтягиваем актуальную версию.
      onRefresh()
      throw e
    }
    toast.show(success)
    onClose()
  })
  return operation
}

function Shell({
  title,
  intro,
  onClose,
  children,
  submitLabel,
  pending,
  error,
  onSubmit,
}: {
  title: string
  intro: ReactNode
  onClose: () => void
  children: ReactNode
  submitLabel: string
  pending: boolean
  error: string | null
  onSubmit: () => void
}) {
  const formRef = useRef<HTMLFormElement>(null)
  useErrorDescriptions(formRef)
  return (
    <Modal open onClose={onClose} size={600}>
      <Modal.Header hasCloser title={title} />
      <Modal.Content>
        <form
          ref={formRef}
          className="stack decision__dialogForm decision-dialog"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            onSubmit()
          }}
        >
          <Typography.Text view="primary-medium" color="secondary" tag="p" className="decision-dialog__intro">
            {intro}
          </Typography.Text>
          {children}
          <FieldError>{error ?? undefined}</FieldError>
        </form>
      </Modal.Content>
      <Modal.Footer className="cabinet-dialog-actions">
        <Button view="secondary" size={56} onClick={onClose} disabled={pending}>
          Отмена
        </Button>
        <Button view="accent" size={56} loading={pending} onClick={onSubmit}>
          {submitLabel}
        </Button>
      </Modal.Footer>
    </Modal>
  )
}

function CommentField({
  label,
  value,
  error,
  hint,
  template,
  onChange,
}: {
  label: string
  value: string
  error?: string
  hint: string
  template?: string
  onChange: (v: string) => void
}) {
  return (
    <div>
      <Textarea
        block
        minRows={3}
        label={label}
        aria-label={label}
        value={value}
        error={error}
        hint={error ? undefined : hint}
        onChange={(e) => onChange(e.target.value)}
      />
      {template && (
        <Button view="text" size={32} onClick={() => onChange(template)}>
          Вставить шаблон
        </Button>
      )}
    </div>
  )
}

/** Шаблон комментария по фактическим изменениям условий: не обещает «более длинный срок», если срок прежний. */
function offerTemplate(requested: { amount: number | null; term: number | null }, amount: number | null, term: number) {
  const less = amount !== null && requested.amount !== null && amount < requested.amount
  const longer = requested.term !== null && term > requested.term
  const change = less && longer ? 'меньшую сумму на более длинный срок'
    : less ? 'меньшую сумму на тот же срок'
      : longer ? 'ту же сумму на более длинный срок'
        : 'изменённые условия'
  return `Чтобы ежемесячный платёж был посильным с учётом действующих обязательств, предлагаем ${change}.`
    + (less ? ' Оставшуюся часть покупки можно оплатить из собственных средств.' : '')
}
const docsTemplate =
  'Нужен договор аренды помещения, где будет установлена печь: проверим, что срок аренды не короче срока кредита.'

type OfferSource = 'client' | 'draft' | 'form'

export function CounterOfferDialog(props: DialogProps) {
  const { application } = props
  const product = products[application.product]
  const form = application.form
  const draft = props.draft?.recommendation === 'counter_offer' ? props.draft : null
  // Выбор клиента — запрос рассмотрения по проверенному варианту Навигатора; сервер перепроверяет условия как любое решение.
  const chosen = application.navigator?.state === 'current' && application.navigator.response?.kind === 'select' && application.navigator.response.amount !== null
    ? application.navigator.response : null
  const first: OfferSource = props.prefer === 'draft' && draft ? 'draft' : chosen ? 'client' : draft ? 'draft' : 'form'
  const obstacleReason: OfferReason | null = application.navigator?.state === 'current'
    ? application.navigator.obstacles.some((o) => o.category === 'debt_load') ? 'dti' : application.navigator.obstacles.some((o) => o.category === 'amount') ? 'revenue' : null
    : null
  const [source, setSource] = useState<OfferSource>(first)
  const [amount, setAmount] = useState<number | null>(first === 'draft' ? draft?.amount ?? null : first === 'client' ? chosen?.amount ?? null : null)
  const [term, setTerm] = useState(String(first === 'draft' ? draft?.term ?? '' : first === 'client' ? chosen?.term ?? '' : form.term ?? ''))
  const [reason, setReason] = useState<OfferReason>(first === 'draft' ? draft?.offerReason ?? 'revenue' : obstacleReason ?? draft?.offerReason ?? 'revenue')
  // Комментарий к выбору клиента сотрудник пишет сам: текст черновика относится к другим условиям.
  const [comment, setComment] = useState(first === 'draft' ? draft?.commentForClient ?? '' : '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const decision = useDecision(props, 'Предложение отправлено клиенту')
  const apply = (next: OfferSource, a: number | null, t: number | null | undefined) => {
    setSource(next)
    setAmount(a)
    setTerm(String(t ?? ''))
    setErrors({})
  }
  const sameAsChosen = !!chosen && !!draft && draft.amount === chosen.amount && draft.term === chosen.term

  const termNum = Number(digits(term)) || 0
  const payment = amount && termNum ? annuityPayment(amount, termNum, applicationRate(application, false)) : 0
  const load = payment ? debtLoad(payment, form) : null
  const requestedLoad = debtLoad(annuityPayment(form.amount ?? 0, form.term ?? 0, applicationRate(application, false)), form)

  function submit() {
    const d: BankDecision = { kind: 'counter_offer', amount: amount ?? 0, term: termNum, reason, comment }
    const found = validateDecision(application, d)
    setErrors(found)
    if (!Object.keys(found).length) void decision.run(d)
  }
  const clear = (k: string) => setErrors((e) => ({ ...e, [k]: '' }))

  return (
    <Shell
      title="Предложить другие условия"
      intro={`Клиент запросил ${rub(form.amount ?? 0)} на ${months(form.term ?? 0)}. Новые условия и ваш комментарий клиент увидит в карточке заявки.`}
      onClose={props.onClose}
      submitLabel="Отправить клиенту"
      pending={decision.pending}
      error={decision.error}
      onSubmit={submit}
    >
      {chosen ? (
        <div className="decision-dialog__sources">
          <div className="decision-dialog__source decision-dialog__source_client"><b>Выбор клиента</b> · проверенный вариант Навигатора: {rub(chosen.amount ?? 0)} на {months(chosen.term ?? 0)}.{' '}
            {source !== 'client' && <Button view="text" size={32} onClick={() => apply('client', chosen.amount, chosen.term)}>Подставить</Button>}
            {source === 'client' && <i>Подставлено.</i>}
          </div>
          {draft && (
            <div className="decision-dialog__source decision-dialog__source_draft">
              <b>Рекомендация системы</b>{draft.source === 'llm' ? ` (ИИ, ${draft.model})` : ''}: {rub(draft.amount ?? 0)} на {months(draft.term ?? 0)}.{' '}
              {sameAsChosen ? 'Совпадает с выбором клиента.' : 'Не входит в проверенные варианты Навигатора.'}{' '}
              {!sameAsChosen && source !== 'draft' && <Button view="text" size={32} onClick={() => apply('draft', draft.amount, draft.term)}>Подставить</Button>}
              {!sameAsChosen && source === 'draft' && <i>Подставлено.</i>}
            </div>
          )}
        </div>
      ) : (
        draft && <DraftNotice draft={draft} />
      )}
      <div className="fgrid">
        <MoneyInput
          label="Сумма"
          value={amount}
          error={errors.amount || undefined}
          hint={errors.amount ? undefined : 'Укажите сумму или используйте черновик решения банка'}
          onValueChange={(v) => {
            setAmount(v)
            clear('amount')
          }}
        />
        <Input
          block
          size={56}
          label="Срок, мес."
          inputMode="numeric"
          value={term}
          error={errors.term || undefined}
          hint={errors.term ? undefined : `От ${product.termMin} до ${product.termMax} месяцев`}
          onChange={(e) => {
            setTerm(digits(e.target.value).slice(0, 3))
            clear('term')
          }}
        />
      </div>
      <RadioGroup label="Причина для клиента" name="offer-reason" value={reason} onChange={(_, { value }) => setReason(value as OfferReason)}>
        {(Object.keys(offerReasons) as OfferReason[]).map((key) => (
          <Radio key={key} value={key} label={offerReasons[key]} />
        ))}
      </RadioGroup>
      <CommentField
        label="Комментарий для клиента"
        value={comment}
        error={errors.comment || undefined}
        hint="Объясните простыми словами, почему условия другие."
        template={offerTemplate(form, amount, termNum)}
        onChange={(v) => {
          setComment(v)
          clear('comment')
        }}
      />
      <div className="decision-dialog__calc">
        <Facts items={[
          { label: 'Платёж в месяц', value: payment ? `≈ ${rub(payment)}` : '—', sub: 'по новым условиям' },
          { label: 'Нагрузка', value: percent(load), sub: `по запрошенным — ${percent(requestedLoad)}` },
        ]} />
        <LoadBar label="Нагрузка по новым условиям" value={load} limit={debtLoadLimit} />
      </div>
    </Shell>
  )
}

export function RequestDocsDialog(props: DialogProps) {
  const draft = props.draft?.recommendation === 'request_documents' ? props.draft : null
  const [docs, setDocs] = useState<DocumentKey[]>(
    draft ? draft.documents.filter((k) => requestableDocuments.includes(k)) : ['lease'],
  )
  const [comment, setComment] = useState(draft?.commentForClient ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const decision = useDecision(props, 'Запрос отправлен клиенту')

  function submit() {
    const d: BankDecision = { kind: 'request_documents', documents: docs, comment }
    const found = validateDecision(props.application, d)
    setErrors(found)
    if (!Object.keys(found).length) void decision.run(d)
  }

  return (
    <Shell
      title="Запросить документы"
      intro="Заявка перейдёт в статус «Нужны данные». Клиент увидит запрос и комментарий в карточке заявки."
      onClose={props.onClose}
      submitLabel="Отправить запрос"
      pending={decision.pending}
      error={decision.error}
      onSubmit={submit}
    >
      {draft && <DraftNotice draft={draft} />}
      <fieldset className="fieldset decision-dialog__choices">
        <legend>Какие документы нужны</legend>
        {requestableDocuments.map((key) => (
          <Checkbox
            key={key}
            size={24}
            block
            checked={docs.includes(key)}
            label={documentCatalog[key].title}
            onChange={(_, { checked }) => {
              setDocs((d) => (checked ? [...d, key] : d.filter((k) => k !== key)))
              setErrors((e) => ({ ...e, documents: '' }))
            }}
          />
        ))}
        <FieldError>{errors.documents || undefined}</FieldError>
      </fieldset>
      <CommentField
        label="Зачем нужны документы"
        value={comment}
        error={errors.comment || undefined}
        hint="Клиент увидит этот текст."
        template={docsTemplate}
        onChange={(v) => {
          setComment(v)
          setErrors((e) => ({ ...e, comment: '' }))
        }}
      />
    </Shell>
  )
}

export function ApproveDialog(props: DialogProps) {
  const { application } = props
  const form = application.form
  const draft = props.draft?.recommendation === 'approve' ? props.draft : null
  const [comment, setComment] = useState(draft?.commentForClient ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const decision = useDecision(props, 'Заявка одобрена, клиент увидит условия')
  const payment = annuityPayment(form.amount ?? 0, form.term ?? 0, applicationRate(application, false))

  function submit() {
    const d: BankDecision = { kind: 'approve', comment }
    const found = validateDecision(application, d)
    setErrors(found)
    if (!Object.keys(found).length) void decision.run(d)
  }

  return (
    <Shell
      title="Одобрить заявку"
      intro="Клиент получит условия без изменений и сможет принять их в течение 7 дней."
      onClose={props.onClose}
      submitLabel="Одобрить"
      pending={decision.pending}
      error={decision.error}
      onSubmit={submit}
    >
      {draft && <DraftNotice draft={draft} />}
      <Facts items={[
        { label: 'Сумма', value: rub(form.amount ?? 0) },
        { label: 'Срок', value: months(form.term ?? 0) },
        { label: 'Платёж в месяц', value: `≈ ${rub(payment)}` },
      ]} />
      <CommentField
        label="Комментарий для клиента"
        value={comment}
        error={errors.comment || undefined}
        hint="Например: что дальше и какие условия договора."
        onChange={(v) => {
          setComment(v)
          setErrors({})
        }}
      />
    </Shell>
  )
}

export function DeclineDialog(props: DialogProps) {
  const draft = props.draft?.recommendation === 'decline' ? props.draft : null
  const [reasons, setReasons] = useState<DeclineReason[]>(
    draft ? draft.declineReasons.filter((r) => analystDeclineReasons.includes(r)) : [],
  )
  const [comment, setComment] = useState(draft?.commentForClient ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const decision = useDecision(props, 'Отказ отправлен клиенту')

  function submit() {
    const d: BankDecision = { kind: 'decline', reasons, comment }
    const found = validateDecision(props.application, d)
    setErrors(found)
    if (!Object.keys(found).length) void decision.run(d)
  }

  return (
    <Shell
      title="Отказать по заявке"
      intro="Заявка перейдёт в статус «Отказ». Клиент увидит причины и ваш комментарий."
      onClose={props.onClose}
      submitLabel="Отказать"
      pending={decision.pending}
      error={decision.error}
      onSubmit={submit}
    >
      {draft && <DraftNotice draft={draft} />}
      <fieldset className="fieldset decision-dialog__choices">
        <legend>Причины отказа</legend>
        {analystDeclineReasons.map((key) => (
          <Checkbox
            key={key}
            size={24}
            block
            checked={reasons.includes(key)}
            label={declineReasons[key]}
            onChange={(_, { checked }) => {
              setReasons((r) => (checked ? [...r, key] : r.filter((k) => k !== key)))
              setErrors((e) => ({ ...e, reasons: '' }))
            }}
          />
        ))}
        <FieldError>{errors.reasons || undefined}</FieldError>
      </fieldset>
      <CommentField
        label="Комментарий для клиента"
        value={comment}
        error={errors.comment || undefined}
        hint="Подскажите, что можно улучшить для повторной заявки."
        onChange={(v) => {
          setComment(v)
          setErrors((e) => ({ ...e, comment: '' }))
        }}
      />
      <div className="decision-dialog__warn"><Hint>Решение окончательное для этой заявки: клиент сможет подать новую.</Hint></div>
    </Shell>
  )
}
