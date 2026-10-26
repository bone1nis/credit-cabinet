import { useMemo, useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Modal } from '@alfalab/core-components-modal'
import { Typography } from '@alfalab/core-components-typography'
import { DocumentMIcon } from '@alfalab/icons-glyph/DocumentMIcon'
import type { Application } from '@/entities/application'
import { dateTime } from '@/shared/lib'
import { FieldError, SubTitle } from '@/shared/ui'
import { buildContract } from '../../model/contract'
import { printContract } from '../../lib/print-contract'
import { ContractDocument } from '../ContractDocument'
import './SignedContract.scss'

/** Подписанный договор после выдачи: отметка подписи, просмотр и сохранение в PDF. */
export function SignedContract({ application }: { application: Application }) {
  const contract = useMemo(() => buildContract(application), [application])
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!contract?.signature) return null
  const print = () => {
    setError(null)
    printContract(contract).catch(() => setError('Не удалось открыть печать. Попробуйте ещё раз'))
  }
  return (
    <div className="signed-contract">
      <SubTitle>Документы по кредиту</SubTitle>
      <div className="signed-contract__row">
        <span className="signed-contract__icon" aria-hidden><DocumentMIcon /></span>
        <div className="signed-contract__body">
          <Typography.Text view="primary-medium" weight="medium" tag="div">Кредитный договор № {contract.number}</Typography.Text>
          <Typography.Text view="primary-small" color="secondary" tag="div">
            Подписан простой электронной подписью · {dateTime(contract.signature.at)} · ключ {contract.signature.keyId}
          </Typography.Text>
        </div>
        <div className="signed-contract__actions">
          <Button view="secondary" size={40} onClick={() => setOpen(true)}>Открыть</Button>
          <Button view="text" size={40} onClick={print}>Скачать PDF</Button>
        </div>
      </div>
      <FieldError>{error ?? undefined}</FieldError>
      <Modal open={open} onClose={() => setOpen(false)} size={800}>
        <Modal.Header hasCloser title={`Кредитный договор № ${contract.number}`} />
        <Modal.Content>
          <ContractDocument contract={contract} />
        </Modal.Content>
        <Modal.Footer className="cabinet-dialog-actions">
          <Button view="secondary" size={56} onClick={print}>Скачать PDF</Button>
        </Modal.Footer>
      </Modal>
    </div>
  )
}
