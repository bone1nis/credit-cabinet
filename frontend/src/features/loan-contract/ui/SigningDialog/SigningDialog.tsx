import { useEffect, useMemo, useState } from 'react'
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
import { ContractDocument } from '../ContractDocument'
import './SigningDialog.scss'

const ATTEMPTS = 3
const RESEND_AFTER = 30

const newCode = () => String(Math.floor(1000 + Math.random() * 9000))

/**
 * Подписание договора простой электронной подписью: клиент читает договор с графиком, запрашивает код и вводит его.
 * Код создаётся в браузере и показывается входящим SMS в окне — отправки SMS в прототипе нет.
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
  const phone = maskPhone(application.form.phone)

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
              Код отправлен на {phone}. Вводя его, вы подписываете договор № {contract.number} простой электронной подписью.
            </Typography.Text>
            {code && (
              // Входящее SMS в прототипе — карточка в окне: так код виден на демонстрации без телефона.
              <div className="signing-dialog__sms" role="status">
                <span className="signing-dialog__smsHead"><b>SMS · Альфа-Банк</b><span>сейчас</span></span>
                <span>Код {code} для подписания кредитного договора № {contract.number} на {rub(contract.amount)}. Никому его не сообщайте.</span>
              </div>
            )}
            <Input
              block
              size={56}
              label="Код из SMS"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={entered}
              disabled={!code || sign.pending}
              error={codeError ?? undefined}
              aria-invalid={codeError ? true : undefined}
              onChange={(e) => { setEntered(digits(e.target.value).slice(0, 4)); setCodeError(null) }}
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
