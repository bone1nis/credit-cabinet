import { useState, type ReactNode } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Modal } from '@alfalab/core-components-modal'
import { Plate } from '@alfalab/core-components-plate'
import { Typography } from '@alfalab/core-components-typography'
import {
  annuityPayment,
  applicationRate,
  RateBreakdown,
  applicationCommands,
  debtLoad,
  declineReasons,
  offerReasons,
  products,
  debtLoadLimit,
  requestedPayment,
  type Application,
  type Attachment,
  type DocumentKey,
} from '@/entities/application'
import { DocumentSlot } from '@/features/document-upload'
import { OfferResponse } from '@/features/offer-response'
import { dateLong, dateTime, months, percent, rub, useOperation } from '@/shared/lib'
import { Caption, Card, DefList, Eyebrow, FieldError, Money, Note, SectionTitle, SubTitle, useLinkProps, useToast } from '@/shared/ui'
import './StatusBlocks.scss'

function Block({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <Card style={{ gap: 20 }}>
      <div>
        <Eyebrow>{eyebrow}</Eyebrow>
        <SectionTitle>{title}</SectionTitle>
      </div>
      {children}
    </Card>
  )
}

/** Автоматические этапы: клиенту делать нечего, страница обновляется сама. */
export function ProcessingBlock({ application }: { application: Application }) {
  const processing = application.processing
  return (
    <Block eyebrow="Что сейчас происходит" title="Проверяем заявку">
      <Typography.Text view="primary-large" tag="p">
        Автоматические проверки идут прямо сейчас: полнота заявки, данные компании и кредитная история, оценка риска. Обычно это занимает несколько секунд.
      </Typography.Text>
      {processing && (
        <Plate view="attention" rounded title="Задержка на стороне банка">
          {processing.message}
        </Plate>
      )}
      <Note title="Что делать дальше">
        <Typography.Text view="primary-large" tag="p">Ничего делать не нужно. Статус на этой странице обновится сам, заявка не потеряется.</Typography.Text>
      </Note>
    </Block>
  )
}

export function ReviewBlock() {
  return (
    <Block eyebrow="Что сейчас происходит" title="Заявку рассматривает специалист банка">
      <Typography.Text view="primary-large" tag="p">
        Заявка передана специалисту. Он проверит сведения и документы и подготовит решение. В демонстрации его работу можно выполнить в роли «Сотрудник банка».
      </Typography.Text>
      <Note title="Что делать дальше">
        <Typography.Text view="primary-large" tag="p">Ничего делать не нужно. Решение появится на этой странице и в списке заявок.</Typography.Text>
      </Note>
    </Block>
  )
}

export function NeedDocsBlock({ application }: { application: Application }) {
  const toast = useToast()
  const request = application.documentRequest
  const [files, setFiles] = useState<Partial<Record<DocumentKey, Attachment>>>({})
  const [missing, setMissing] = useState(false)

  const send = useOperation(async (operationId) => {
    if (!request) return
    if (request.documents.some((k) => !files[k])) {
      setMissing(true)
      return
    }
    await applicationCommands.provideDocuments(application.id, files, { expectedVersion: application.version, operationId })
    toast.show('Документы отправлены в банк')
  })

  if (!request) return null
  return (
    <Block eyebrow="Нужно ваше действие" title="Банк запросил документы">
      <Typography.Text view="primary-large" tag="p">
        Без них специалист не сможет закончить рассмотрение. Остальные данные заявки сохранены — заполнять заново ничего не нужно.
      </Typography.Text>
      <Note title="Зачем это нужно — комментарий специалиста">
        <Typography.Text view="primary-large" tag="p">«{request.comment}»</Typography.Text>
      </Note>
      <div className="docs">
        {request.documents.map((key) => (
          <DocumentSlot
            key={key}
            documentKey={key}
            attachment={files[key]}
            error={missing && !files[key] ? 'Загрузите документ, чтобы отправить его в банк' : undefined}
            onChange={(a) => {
              setFiles((f) => ({ ...f, [key]: a }))
              setMissing(false)
            }}
          />
        ))}
      </div>
      <FieldError>{send.error ?? undefined}</FieldError>
      <div className="footbar">
        <Caption>Запрос от {dateTime(request.requestedAt)}</Caption>
        <span className="spacer" />
        <Button view="accent" size={56} loading={send.pending} onClick={() => void send.run()}>
          Отправить в банк
        </Button>
      </div>
    </Block>
  )
}

/** Условия банка: «другие условия» или одобрение запрошенных. */
export function OfferBlock({ application, onAccepted }: { application: Application; onAccepted: () => void }) {
  const offer = application.offer
  if (!offer) return null
  const product = products[application.product]
  const form = application.form
  const approved = application.status === 'approved'
  const requestedPay = requestedPayment(form, application.product, applicationRate(application, false))
  const offerPay = annuityPayment(offer.amount, offer.term, applicationRate(application))
  const requestedLoad = debtLoad(requestedPay, form)
  const offerLoad = debtLoad(offerPay, form)
  const diffPay = requestedPay - offerPay
  const diffTerm = offer.term - (form.term ?? 0)
  const diffAmount = (form.amount ?? 0) - offer.amount

  return (
    <Card style={{ gap: 20 }}>
      <div>
        <Eyebrow>Нужно ваше решение до {dateLong(offer.validUntil)}</Eyebrow>
        <SectionTitle>{approved ? 'Банк одобрил заявку' : 'Банк предлагает другие условия'}</SectionTitle>
      </div>
      <Typography.Text view="primary-large" tag="p">
        {approved
          ? 'Банк готов выдать кредит на запрошенных условиях. Примите их, чтобы перейти к договору.'
          : 'Выдать запрошенную сумму банк не может, но готов выдать кредит на изменённых условиях.'}
      </Typography.Text>

      {!approved && (
        <div className="client-application__compare">
          <div className="client-application__compareCard">
            <Eyebrow>Вы запросили</Eyebrow>
            <div className={`client-application__compareBig nowrap`}>{rub(form.amount ?? 0)}</div>
            <DefList variant="rows" items={[{ label: 'Срок', value: months(form.term ?? 0) }, { label: 'Платёж в месяц', value: <Money>≈ {rub(requestedPay)}</Money> }]} />
          </div>
          <div className={`client-application__compareCard client-application__compareNew`}>
            <Eyebrow>Предложение банка</Eyebrow>
            <div className={`client-application__compareBig nowrap`}>{rub(offer.amount)}</div>
            <DefList variant="rows" items={[{ label: 'Срок', value: months(offer.term) }, { label: 'Платёж в месяц', value: <Money>≈ {rub(offerPay)}</Money> }]} />
          </div>
        </div>
      )}
      {approved && (
        <div className={`client-application__compareCard client-application__compareNew`}>
          <div className={`client-application__compareBig nowrap`}>{rub(offer.amount)}</div>
          <DefList variant="rows" items={[{ label: 'Срок', value: months(offer.term) }, { label: 'Платёж в месяц', value: <Money>≈ {rub(offerPay)}</Money> }]} />
        </div>
      )}

      {offer.rate != null && (
        <RateBreakdown rate={offer.rate} baseRate={product.rate} adjustments={offer.rateBasis} />
      )}

      {!approved && offer.reason && (
        <div>
          <SubTitle>Почему так</SubTitle>
          <Typography.Text view="primary-large" tag="p" className="mt8">
            <b>{offerReasons[offer.reason]}.</b>{' '}
            {offer.reason === 'history'
              ? 'У компании пока немного погашенных кредитов, поэтому банк начинает с меньшей суммы.'
              : `Платежи по запрошенной сумме вместе с действующим кредитом заняли бы ${percent(requestedLoad)} денег, которые остаются у компании после расходов. По предложенным условиям — ${percent(offerLoad)}. Банк ориентируется на нагрузку до ${Math.round(debtLoadLimit * 100)}% (ориентир демонстрационный).`}
          </Typography.Text>
        </div>
      )}

      <Note title="Комментарий специалиста · Котова Мария, кредитный аналитик">
        <Typography.Text view="primary-large" tag="p">«{offer.comment}»</Typography.Text>
      </Note>

      {!approved && (
        <div>
          <SubTitle>Что это значит для вас</SubTitle>
          <ul className="ul mt8">
            <li>
              {diffPay > 0 ? `Платёж ниже на ${rub(diffPay)} в месяц` : `Платёж выше на ${rub(-diffPay)} в месяц`}
              {diffTerm > 0 ? `, срок длиннее на ${months(diffTerm)}.` : '.'}
            </li>
            <li>Сумма меньше на {rub(diffAmount)} — эту часть нужно будет оплатить из собственных средств.</li>
            <li>Ставка в расчёте та же — {Math.round(product.rate * 100)}% годовых (демонстрационная).</li>
          </ul>
        </div>
      )}
      <OfferResponse application={application} onAccepted={onAccepted} />
    </Card>
  )
}

export function SigningBlock({ application }: { application: Application }) {
  const [open, setOpen] = useState(false)
  const sign = useOperation(async (operationId) => {
    await applicationCommands.sign(application.id, { expectedVersion: application.version, operationId })
    setOpen(false)
  })
  const offer = application.offer
  return (
    <>
      <Block eyebrow="Нужно ваше действие" title="Подписание договора">
        {offer && <Typography.Text view="primary-large" tag="p">Вы приняли предложение на {rub(offer.amount)} на {months(offer.term)}.</Typography.Text>}
        <Note title="Что делать дальше">
          <Typography.Text view="primary-large" tag="p">Подтвердите подписание, чтобы завершить демонстрацию выдачей кредита.</Typography.Text>
        </Note>
        <Caption>Подписание и зачисление денег имитируются. Юридический договор и реальный перевод не создаются.</Caption>
        <div><Button view="accent" size={56} onClick={() => setOpen(true)}>Подписать договор</Button></div>
      </Block>
      <Modal open={open} onClose={() => !sign.pending && setOpen(false)} size={500}>
        <Modal.Header hasCloser title="Подписать договор в демо?" />
        <Modal.Content>
          <div className="stack">
            {offer && <DefList variant="rows" items={[
              { label: 'Сумма кредита', value: <Money>{rub(offer.amount)}</Money> },
              { label: 'Срок', value: months(offer.term) },
            ]} />}
            <Typography.Text view="primary-medium">После подтверждения заявка перейдёт в статус «Выдано». Подпись и перевод денег — имитация.</Typography.Text>
            <FieldError>{sign.error ?? undefined}</FieldError>
          </div>
        </Modal.Content>
        <Modal.Footer className="cabinet-dialog-actions">
          <Button view="secondary" size={56} disabled={sign.pending} onClick={() => setOpen(false)}>Отмена</Button>
          <Button view="accent" size={56} loading={sign.pending} onClick={() => void sign.run()}>Подписать и получить кредит</Button>
        </Modal.Footer>
      </Modal>
    </>
  )
}

export function IssuedBlock({ application }: { application: Application }) {
  const link = useLinkProps()
  const offer = application.offer
  return (
    <Block eyebrow="Сценарий завершён" title="Кредит выдан">
      {offer && <Typography.Text view="primary-large" tag="p">{rub(offer.amount)} на {months(offer.term)} — по принятым вами условиям.</Typography.Text>}
      <Note title="Подписание и выдача — имитация">
        <Typography.Text view="primary-large" tag="p">Демонстрационный договор подписан, выдача отмечена в истории заявки. Реальные деньги не переводились.</Typography.Text>
      </Note>
      <div><Button view="primary" size={56} {...link('/client')}>Все заявки</Button></div>
    </Block>
  )
}

export function ClosedBlock() {
  const link = useLinkProps()
  return (
    <Block eyebrow="Что сейчас происходит" title="Заявка закрыта">
      <Typography.Text view="primary-large" tag="p">
        Вы отказались от предложения банка. Можно подать новую заявку с другой суммой или сроком — данные компании подставятся снова.
      </Typography.Text>
      <div>
        <Button view="accent" size={56} {...link('/client/new')}>Подать новую заявку</Button>
      </div>
    </Block>
  )
}

export function DeclinedBlock({ application }: { application: Application }) {
  const link = useLinkProps()
  const decline = application.decline
  // Меньшая сумма и больший срок помогают только при отказе по сумме или нагрузке; стоп-факторы и оценку риска они не меняют.
  const reasons = decline?.reasons ?? []
  const sizeCanHelp = reasons.some((r) => r === 'revenue' || r === 'dti')
    && !reasons.some((r) => r === 'company_status' || r === 'overdue' || r === 'business_age' || r === 'low_score')
  return (
    <Block eyebrow="Решение банка" title="Банк отказал в кредите">
      <Typography.Text view="primary-large" tag="p">
        По этой заявке банк не может выдать кредит. Решение принял специалист; подробности — ниже.
      </Typography.Text>
      {decline && (
        <>
          <div>
            <SubTitle>Причины</SubTitle>
            <ul className="ul mt8">
              {decline.reasons.map((r) => (
                <li key={r}>{declineReasons[r]}</li>
              ))}
            </ul>
          </div>
          <Note title="Комментарий специалиста · Котова Мария, кредитный аналитик">
            <Typography.Text view="primary-large" tag="p">«{decline.comment}»</Typography.Text>
          </Note>
        </>
      )}
      <Note title={sizeCanHelp ? 'Что можно улучшить' : 'Что дальше'}>
        <Typography.Text view="primary-large" tag="p">
          {sizeCanHelp
            ? 'Попробуйте подать новую заявку с меньшей суммой или более длинным сроком — данные компании подставятся снова.'
            : 'Когда сведения, указанные в причинах, изменятся, подайте новую заявку — данные компании подставятся снова.'}
        </Typography.Text>
      </Note>
      <div>
        <Button view="accent" size={56} {...link('/client/new')}>Подать новую заявку</Button>
      </div>
    </Block>
  )
}
