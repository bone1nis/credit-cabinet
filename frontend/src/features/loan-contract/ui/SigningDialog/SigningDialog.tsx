import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Checkbox } from '@alfalab/core-components-checkbox'
import { Input } from '@alfalab/core-components-input'
import { Modal } from '@alfalab/core-components-modal'
import { Typography } from '@alfalab/core-components-typography'
import { applicationCommands, type Application } from '@/entities/application'
import { digits, rub, months, useOperation } from '@/shared/lib'
import { Caption, FieldError } from '@/shared/ui'
import { buildContract, maskPhone } from '../../model/contract'
import { printContract } from '../../lib/print-contract'
import { CodeNotification } from '../CodeNotification'
import { ContractDocument } from '../ContractDocument'
import './SigningDialog.scss'

const ATTEMPTS = 3
const RESEND_AFTER = 30

/** Уведомление выезжает через 0,4 с, ещё через секунду код «набирается» в поле по цифре. */
const AUTOFILL_AFTER = 1400
const AUTOFILL_STEP = 120

const newCode = () => String(Math.floor(1000 + Math.random() * 9000))
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/**
 * Подписание договора простой электронной подписью: клиент читает договор с графиком, запрашивает код и подтверждает.
 * Код создаётся в браузере; отправка push-уведомления на телефон клиента только имитируется баннером на экране —
 * наружу ничего не уходит, SMS нет. Код подставляется в поле автоматически, как автозаполнение одноразового кода в iOS.
 * Верный код вызывает обычную команду sign: статус «Выдано» и запись в истории ставит backend.
 */
export function SigningDialog({ application, open, onClose, onSigned }: {
  application: Application
  open: boolean
  onClose: () => void
  onSigned: () => void
}) {
  const contract = useMemo(() => buildContract(application), [application])
  const [stage, setStage] = useState<'review' | 'code'>('review')
  const [agreed, setAgreed] = useState(false)
  const [code, setCode] = useState<string | null>(null)
  const [entered, setEntered] = useState('')
  const [attempts, setAttempts] = useState(ATTEMPTS)
  const [codeError, setCodeError] = useState<string | null>(null)
  const [wait, setWait] = useState(0)
  const [printError, setPrintError] = useState<string | null>(null)
  const [autofilled, setAutofilled] = useState(false)
  const phone = maskPhone(application.form.phone)
  // Клиент начал вводить сам — автоподстановка его не перебивает.
  const typed = useRef(false)

  useEffect(() => {
    if (!code) return
    const step = reducedMotion() ? 0 : AUTOFILL_STEP
    const timers = [...code].map((_, i) => setTimeout(() => {
      if (typed.current) return
      setEntered(code.slice(0, i + 1))
      if (i === code.length - 1) setAutofilled(true)
    }, AUTOFILL_AFTER + i * step))
    return () => timers.forEach(clearTimeout)
  }, [code])

  const applyCode = () => {
    if (!code || typed.current) return
    typed.current = true
    setEntered(code)
    setCodeError(null)
    setAutofilled(true)
  }

  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  const sign = useOperation(async (operationId) => {
    await applicationCommands.sign(application.id, { expectedVersion: application.version, operationId })
    onSigned()
  })

  const sendCode = () => {
    typed.current = false
    setAutofilled(false)
    setCode(newCode())
    setEntered('')
    setAttempts(ATTEMPTS)
    setCodeError(null)
    setWait(RESEND_AFTER)
    setStage('code')
  }

  const confirm = () => {
    if (entered === code) return void sign.run()
    const left = attempts - 1
    setAttempts(left)
    setEntered('')
    if (left > 0) return setCodeError(`Неверный код. Осталось попыток: ${left}`)
    setCode(null)
    setCodeError('Попытки закончились. Запросите новый код')
  }

  const print = () => {
    if (!contract) return
    setPrintError(null)
    printContract(contract).catch(() => setPrintError('Не удалось открыть печать. Попробуйте ещё раз'))
  }

  const close = () => {
    if (sign.pending) return
    setStage('review')
    setCode(null)
    onClose()
  }

  if (!contract) return null
  return (
    <Modal open={open} onClose={close} size={800}>
      <Modal.Header hasCloser title={stage === 'review' ? `Кредитный договор № ${contract.number}` : 'Подтвердите подписание'} />
      <Modal.Content>
        {stage === 'review' ? (
          <div className="stack">
            <Typography.Text view="primary-medium" color="secondary" tag="p">
              {rub(contract.amount)} на {months(contract.term)}, платёж {rub(contract.payment)} в месяц. Прочитайте договор и график платежей до конца.
            </Typography.Text>
            <div className="signing-dialog__paper" tabIndex={0} role="region" aria-label="Текст договора">
              <ContractDocument contract={contract} />
            </div>
            <Checkbox
              size={24}
              checked={agreed}
              label="Я прочитал договор и график платежей и согласен с условиями"
              onChange={(_, { checked }) => setAgreed(checked)}
            />
            <FieldError>{printError ?? undefined}</FieldError>
          </div>
        ) : (
          <div className="stack signing-dialog__code">
            <Typography.Text view="primary-medium" tag="p">
              Отправили код push-уведомлением в приложение Альфа-Бизнес на телефон <span className="nowrap">{phone}</span>.
              Подтверждая его, вы подписываете договор № {contract.number} на {rub(contract.amount)} простой электронной подписью.
            </Typography.Text>
            <Caption>Отправка имитируется: уведомление показано на этом экране, на телефон ничего не приходит.</Caption>
            {code && open && <CodeNotification key={code} code={code} contractNumber={contract.number} phone={phone} onUse={applyCode} />}
            <Input
              block
              size={56}
              label="Код подтверждения"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={entered}
              disabled={!code || sign.pending}
              error={codeError ?? undefined}
              hint={!codeError && autofilled ? 'Код подставлен из уведомления' : undefined}
              aria-invalid={codeError ? true : undefined}
              className={autofilled ? 'signing-dialog__codeFilled' : undefined}
              onChange={(e) => { typed.current = true; setAutofilled(false); setEntered(digits(e.target.value).slice(0, 4)); setCodeError(null) }}
              onKeyDown={(e) => { if (e.key === 'Enter' && entered.length === 4) confirm() }}
            />
            <div className="row-wrap">
              <Button view="text" size={40} disabled={wait > 0 || sign.pending} onClick={sendCode}>
                {wait > 0 ? `Новый код через ${wait} с` : 'Отправить код ещё раз'}
              </Button>
            </div>
            <FieldError>{sign.error ?? undefined}</FieldError>
          </div>
        )}
      </Modal.Content>
      <Modal.Footer className="cabinet-dialog-actions">
        {stage === 'review' ? (
          <>
            <Button view="accent" size={56} disabled={!agreed} onClick={sendCode}>Получить код для подписи</Button>
            <Button view="secondary" size={56} onClick={print}>Скачать проект PDF</Button>
          </>
        ) : (
          <>
            <Button view="accent" size={56} loading={sign.pending} disabled={entered.length !== 4 || !code} onClick={confirm}>
              Подписать и получить кредит
            </Button>
            <Button view="secondary" size={56} disabled={sign.pending} onClick={() => setStage('review')}>Назад к договору</Button>
          </>
        )}
        <Caption>Синтетический договор для демонстрации: суммы и график — по условиям вашей заявки.</Caption>
      </Modal.Footer>
    </Modal>
  )
}
