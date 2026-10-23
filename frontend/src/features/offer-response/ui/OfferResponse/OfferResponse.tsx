import { useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Modal } from '@alfalab/core-components-modal'
import { Typography } from '@alfalab/core-components-typography'
import { annuityPayment, applicationCommands, applicationRate, RateBreakdown, products, type Application } from '@/entities/application'
import { months, rub, useOperation } from '@/shared/lib'
import { DefList, FieldError, Money, Note, useToast } from '@/shared/ui'

type Dialog = 'accept' | 'decline' | null

/** Ответ клиента на условия банка: принять или отказаться, оба шага — через окно подтверждения. */
export function OfferResponse({ application, onAccepted }: { application: Application; onAccepted: () => void }) {
  const toast = useToast()
  const [dialog, setDialog] = useState<Dialog>(null)
  const offer = application.offer
  const close = () => setDialog(null)

  const accept = useOperation(async (operationId) => {
    await applicationCommands.respondToOffer(application.id, 'accept', { expectedVersion: application.version, operationId })
    close()
    onAccepted()
  })
  const decline = useOperation(async (operationId) => {
    await applicationCommands.respondToOffer(application.id, 'decline', { expectedVersion: application.version, operationId })
    close()
    toast.show('Заявка закрыта')
  })

  if (!offer) return null
  const payment = annuityPayment(offer.amount, offer.term, applicationRate(application))

  return (
    <>
      <div className="footbar">
        <Button view="accent" size={56} onClick={() => setDialog('accept')}>
          Принять предложение
        </Button>
        <Button view="secondary" size={56} onClick={() => setDialog('decline')}>
          Отказаться
        </Button>
      </div>

      <Modal open={dialog === 'accept'} onClose={close} size={500} aria-labelledby="accept-title">
        <Modal.Header hasCloser title="Принять предложение?" />
        <Modal.Content>
          <div className="stack">
            <Note>
              <DefList
                variant="rows"
                items={[
                  { label: 'Сумма', value: <Money>{rub(offer.amount)}</Money> },
                  { label: 'Срок', value: months(offer.term) },
                  { label: 'Платёж в месяц', value: <Money>≈ {rub(payment)}</Money> },
                ]}
              />
              {offer.rate != null && <RateBreakdown rate={offer.rate} baseRate={products[application.product].rate} adjustments={offer.rateBasis} />}
            </Note>
            <Typography.Text view="primary-medium" color="secondary">
              После принятия банк подготовит договор. Дальше — подписание договора в кабинете.
            </Typography.Text>
            <FieldError>{accept.error ?? undefined}</FieldError>
          </div>
        </Modal.Content>
        <Modal.Footer className="cabinet-dialog-actions">
          <Button view="secondary" size={56} onClick={close} disabled={accept.pending}>
            Отмена
          </Button>
          <Button view="accent" size={56} loading={accept.pending} onClick={() => void accept.run()}>
            Принять
          </Button>
        </Modal.Footer>
      </Modal>

      <Modal open={dialog === 'decline'} onClose={close} size={500}>
        <Modal.Header hasCloser title="Отказаться от предложения?" />
        <Modal.Content>
          <div className="stack">
            <Typography.Text view="primary-medium">
              Заявка будет закрыта. Вы сможете подать новую заявку с другой суммой или сроком.
            </Typography.Text>
            <FieldError>{decline.error ?? undefined}</FieldError>
          </div>
        </Modal.Content>
        <Modal.Footer className="cabinet-dialog-actions">
          <Button view="secondary" size={56} loading={decline.pending} onClick={() => void decline.run()}>
            Отказаться
          </Button>
          <Button view="primary" size={56} onClick={close} disabled={decline.pending}>
            Вернуться к предложению
          </Button>
        </Modal.Footer>
      </Modal>
    </>
  )
}
