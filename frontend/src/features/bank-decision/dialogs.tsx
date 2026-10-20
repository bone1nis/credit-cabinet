import { useState, type ReactNode } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Checkbox } from '@alfalab/core-components-checkbox'
import { Input } from '@alfalab/core-components-input'
import { Modal } from '@alfalab/core-components-modal'
import { Radio } from '@alfalab/core-components-radio'
import { RadioGroup } from '@alfalab/core-components-radio-group'
import { Textarea } from '@alfalab/core-components-textarea'
import { Typography } from '@alfalab/core-components-typography'
import {
  annuityPayment,
  applicationCommands,
  debtLoad,
  declineReasons,
  documentCatalog,
  offerReasons,
  products,
  requestableDocuments,
  suggestCounterOffer,
  validateDecision,
  type Application,
  type BankDecision,
  type DeclineReason,
  type DocumentKey,
  type OfferReason,
} from '@/entities/application'
import { digits, months, percent, rub, useOperation } from '@/shared/lib'
import { FieldError, Hint, MoneyInput, Note, useToast } from '@/shared/ui'

interface DialogProps {
  application: Application
  onClose: () => void
  onRefresh: () => void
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
  return (
    <Modal open onClose={onClose} size={600}>
      <Modal.Header hasCloser title={title} />
      <Modal.Content>
        <form
          className="stack"
          style={{ gap: 20 }}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            onSubmit()
          }}
        >
          <Typography.Text view="primary-medium" color="secondary" tag="p">
            {intro}
          </Typography.Text>
          {children}
          <FieldError>{error ?? undefined}</FieldError>
        </form>
      </Modal.Content>
      <Modal.Footer>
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

const offerTemplate =
  'Чтобы ежемесячный платёж был посильным с учётом действующего кредита, предлагаем меньшую сумму на более длинный срок. Оставшуюся часть стоимости оборудования можно оплатить из собственных средств.'
const docsTemplate =
  'Нужен договор аренды помещения, где будет установлена печь: проверим, что срок аренды не короче срока кредита.'

export function CounterOfferDialog(props: DialogProps) {
  const { application } = props
  const product = products[application.product]
  const form = application.form
  const [suggestion] = useState(() => suggestCounterOffer(form, application.product))
  const [amount, setAmount] = useState<number | null>(suggestion.amount)
  const [term, setTerm] = useState(String(suggestion.term))
  const [reason, setReason] = useState<OfferReason>('revenue')
  const [comment, setComment] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const decision = useDecision(props, 'Предложение отправлено клиенту')

  const termNum = Number(digits(term)) || 0
  const payment = amount && termNum ? annuityPayment(amount, termNum, product.rate) : 0
  const load = payment ? debtLoad(payment, form) : null
  const requestedLoad = debtLoad(annuityPayment(form.amount ?? 0, form.term ?? 0, product.rate), form)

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
      <div className="fgrid">
        <MoneyInput
          label="Сумма"
          value={amount}
          error={errors.amount || undefined}
          hint={errors.amount ? undefined : 'Подобрана под нагрузку до 35%'}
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
        template={offerTemplate}
        onChange={(v) => {
          setComment(v)
          clear('comment')
        }}
      />
      <Note variant="calc">
        По новым условиям платёж ≈ <b className="nowrap">{payment ? rub(payment) : '—'}</b> в месяц, нагрузка {percent(load)} (по запрошенным — {percent(requestedLoad)}).
      </Note>
    </Shell>
  )
}

export function RequestDocsDialog(props: DialogProps) {
  const [docs, setDocs] = useState<DocumentKey[]>(['lease'])
  const [comment, setComment] = useState('')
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
      <fieldset className="fieldset">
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
  const [comment, setComment] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const decision = useDecision(props, 'Заявка одобрена, клиент увидит условия')
  const payment = annuityPayment(form.amount ?? 0, form.term ?? 0, products[application.product].rate)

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
      <Note variant="calc">
        {rub(form.amount ?? 0)} на {months(form.term ?? 0)}, платёж ≈ <b className="nowrap">{rub(payment)}</b> в месяц (ставка демонстрационная).
      </Note>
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
  const [reasons, setReasons] = useState<DeclineReason[]>([])
  const [comment, setComment] = useState('')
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
      <fieldset className="fieldset">
        <legend>Причины отказа</legend>
        {(Object.keys(declineReasons) as DeclineReason[]).map((key) => (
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
      <Hint>Решение окончательное для этой заявки: клиент сможет подать новую.</Hint>
    </Shell>
  )
}
