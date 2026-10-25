import { useEffect, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Modal } from '@alfalab/core-components-modal'
import { Plate } from '@alfalab/core-components-plate'
import { Typography } from '@alfalab/core-components-typography'
import {
  annuityPayment,
  annuitySchedule,
  applicationRate,
  RateBreakdown,
  applicationCommands,
  decidedBySystem,
  decisionNoteTitle,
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
import { dateLong, dateTime, months, percent, rub, sharePercent, useOperation } from '@/shared/lib'
import { offerChanges } from '../../model/offer-changes'
import { Caption, Card, DefList, Eyebrow, FieldError, LoadBar, Money, Note, PaymentScheduleChart, SectionTitle, SubTitle, useLinkProps, useToast } from '@/shared/ui'
import { RiskSummary } from '../RiskSummary'
import './StatusBlocks.scss'

function Block({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <Card className="client-application__block">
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
      <Typography.Text view="primary-medium" tag="p">
        Идут автоматические проверки: данные компании, кредитная история, оценка риска. Статус обновится здесь сам, обычно за несколько секунд.
      </Typography.Text>
      {processing && (
        <Plate view="attention" rounded title="Задержка на стороне банка">
          {processing.message}
        </Plate>
      )}
    </Block>
  )
}

export function ReviewBlock({ application }: { application: Application }) {
  // Варианты приходят только в актуальной полной диагностике; тогда клиенту есть что выбрать на карте ниже.
  const navigator = application.navigator?.state === 'current' ? application.navigator : null
  const text = navigator?.response
    ? 'Специалист проверит сведения и учтёт ваш ответ по вариантам. Решение появится здесь.'
    : navigator?.candidates.length
      ? 'Специалист проверит сведения и подготовит решение. Пока он смотрит заявку, можно выбрать один из вариантов ниже — так решение будет быстрее.'
      : 'Специалист проверит сведения и документы и подготовит решение. Делать ничего не нужно — решение появится здесь.'
  return (
    <Block eyebrow="Что сейчас происходит" title="Заявку рассматривает специалист банка">
      <Typography.Text view="primary-medium" tag="p">
        {text}
      </Typography.Text>
      <RiskSummary scoring={application.scoring} />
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
      <Typography.Text view="primary-medium" tag="p">
        Без них специалист не закончит рассмотрение. Остальные данные сохранены, заполнять заново не нужно.
      </Typography.Text>
      <Note title="Зачем это нужно — комментарий специалиста">
        <Typography.Text view="primary-medium" tag="p">«{request.comment}»</Typography.Text>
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
  // Каждый платёж — по своей ставке: запрос — по ставке заявки, предложение — по ставке оффера; пункты ниже называют обе.
  const requestedRate = applicationRate(application, false)
  const offerRate = applicationRate(application)
  const requestedPay = requestedPayment(form, application.product, requestedRate)
  const offerPay = annuityPayment(offer.amount, offer.term, offerRate)
  const schedule = annuitySchedule(offer.amount, offer.term, offerRate)
  const requestedLoad = debtLoad(requestedPay, form)
  const offerLoad = debtLoad(offerPay, form)
  const diffPay = Math.round(requestedPay) - Math.round(offerPay)
  const diffTerm = offer.term - (form.term ?? 0)
  const diffAmount = (form.amount ?? 0) - offer.amount
  // Только ненулевые различия: «меньше на 0 ₽» и «срок длиннее на 0 месяцев» не показываем.
  const changes = offerChanges({ diffPay, diffTerm, diffAmount, requestedRate, offerRate })

  return (
    <Card className="client-application__block">
      <div>
        <Eyebrow>Нужно ваше решение до {dateLong(offer.validUntil)}</Eyebrow>
        <SectionTitle>{approved ? 'Банк одобрил заявку' : 'Банк предлагает другие условия'}</SectionTitle>
      </div>
      <Typography.Text view="primary-medium" tag="p">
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

      <section className="stack stack--sm" aria-label="График платежей по предложению">
        <SubTitle>График платежей</SubTitle>
        <DefList variant="rows" items={[
          { label: 'Платёж в месяц', value: <Money>≈ {rub(schedule.payment)}</Money> },
          { label: 'Переплата', value: <Money>{rub(schedule.overpayment)}</Money> },
          { label: 'Всего выплатить', value: <Money>{rub(schedule.total)}</Money> },
        ]} />
        <PaymentScheduleChart rows={schedule.rows} />
      </section>

      {!approved && offer.reason && (
        <div className="stack stack--sm">
          <SubTitle>Почему так: {offerReasons[offer.reason].toLowerCase()}</SubTitle>
          {offer.reason === 'history' ? (
            <Typography.Text view="primary-medium" tag="p">
              У компании пока немного погашенных кредитов, поэтому банк начинает с меньшей суммы.
            </Typography.Text>
          ) : (
            <>
              <LoadBar label="По вашему запросу" value={requestedLoad} limit={debtLoadLimit} />
              <LoadBar label="По предложению банка" value={offerLoad} limit={debtLoadLimit} />
              <details className="u-more">
                <summary>Подробнее</summary>
                <Typography.Text view="primary-medium" tag="p">
                  {`Нагрузка — доля денег, остающихся у компании после расходов, которую займут платежи по новому и действующим кредитам. По запросу — ${percent(requestedLoad)}, по предложению — ${percent(offerLoad)}. Банк ориентируется на нагрузку до ${sharePercent(debtLoadLimit)}.`}
                </Typography.Text>
              </details>
            </>
          )}
        </div>
      )}
      <RiskSummary scoring={application.scoring} />

      <Note title={decisionNoteTitle(application)}>
        <Typography.Text view="primary-medium" tag="p">«{offer.comment}»</Typography.Text>
      </Note>

      {!approved && (
        <div>
          <SubTitle>Что это значит для вас</SubTitle>
          <ul className="ul mt8">
            {changes.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </div>
      )}
      <OfferResponse application={application} onAccepted={onAccepted} />
    </Card>
  )
}

export function SigningBlock({ application }: { application: Application }) {
  // «Подписать договор» с экрана «Предложение принято» ведёт сюда с ?sign=1: окно открыто сразу, параметр убирается из адреса.
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState(() => params.get('sign') === '1')
  useEffect(() => {
    if (!params.has('sign')) return
    setParams((previous) => {
      const next = new URLSearchParams(previous)
      next.delete('sign')
      return next
    }, { replace: true })
  }, [params, setParams])
  const sign = useOperation(async (operationId) => {
    await applicationCommands.sign(application.id, { expectedVersion: application.version, operationId })
    setOpen(false)
  })
  const offer = application.offer
  return (
    <>
      <Block eyebrow="Нужно ваше действие" title="Подписание договора">
        <Typography.Text view="primary-medium" tag="p">
          {offer ? `Вы приняли предложение на ${rub(offer.amount)} на ${months(offer.term)}. ` : ''}Подтвердите подписание, чтобы получить кредит.
        </Typography.Text>
        <div><Button view="accent" size={56} onClick={() => setOpen(true)}>Подписать договор</Button></div>
      </Block>
      <Modal open={open} onClose={() => !sign.pending && setOpen(false)} size={500}>
        <Modal.Header hasCloser title="Подписать договор?" />
        <Modal.Content>
          <div className="stack">
            {offer && <DefList variant="rows" items={[
              { label: 'Сумма кредита', value: <Money>{rub(offer.amount)}</Money> },
              { label: 'Срок', value: months(offer.term) },
            ]} />}
            <Typography.Text view="primary-medium">После подтверждения заявка перейдёт в статус «Выдано».</Typography.Text>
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
    <Block eyebrow="Готово" title="Кредит выдан">
      <Typography.Text view="primary-medium" tag="p">
        {offer ? `${rub(offer.amount)} на ${months(offer.term)} — по принятым вами условиям. ` : ''}Договор подписан, выдача отмечена в истории заявки.
      </Typography.Text>
      <div><Button view="primary" size={56} {...link('/client')}>Все заявки</Button></div>
    </Block>
  )
}

export function ClosedBlock() {
  const link = useLinkProps()
  return (
    <Block eyebrow="Что сейчас происходит" title="Заявка закрыта">
      <Typography.Text view="primary-medium" tag="p">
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
      <Typography.Text view="primary-medium" tag="p">
        {decidedBySystem(application)
          ? 'Банк не может выдать кредит по этой заявке. Решение принято автоматически по правилам банка.'
          : 'Банк не может выдать кредит по этой заявке. Решение принял специалист.'}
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
          <Note title={decisionNoteTitle(application)}>
            <Typography.Text view="primary-medium" tag="p">«{decline.comment}»</Typography.Text>
          </Note>
        </>
      )}
      <RiskSummary scoring={application.scoring} />
      <Note title={sizeCanHelp ? 'Что можно улучшить' : 'Что дальше'}>
        <Typography.Text view="primary-medium" tag="p">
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
