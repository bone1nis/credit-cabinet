import { Typography } from '@alfalab/core-components-typography'
import {
  annuityPayment,
  applicationRate,
  declineReasons,
  documentCatalog,
  offerReasons,
  type Application,
} from '@/entities/application'
import { dateLong, dateTime, months, rub } from '@/shared/lib'
import { Caption, DefList, Eyebrow, Money, Note, SectionTitle } from '@/shared/ui'

/** Блок справа для статусов, в которых решение за клиентом или уже принято. */
export function StatusAside({ application }: { application: Application }) {
  const { status, offer, decline, documentRequest } = application
  const rate = applicationRate(application)

  if (status === 'need_docs' && documentRequest)
    return (
      <>
        <SectionTitle>Ожидаем документы от клиента</SectionTitle>
        <Typography.Text view="primary-medium" color="secondary" tag="p">
          Запрошено {dateTime(documentRequest.requestedAt)}: {documentRequest.documents.map((k) => documentCatalog[k].short.toLowerCase()).join(', ')}
        </Typography.Text>
        <Note title="Ваш комментарий клиенту">
          <Typography.Text view="primary-medium" tag="p">«{documentRequest.comment}»</Typography.Text>
        </Note>
        <Caption>Когда клиент загрузит документы, заявка вернётся в статус «Ручная проверка».</Caption>
      </>
    )

  if ((status === 'counter_offer' || status === 'approved') && offer)
    return (
      <>
        <SectionTitle>{status === 'approved' ? 'Одобрено, ожидаем ответа клиента' : 'Ожидаем ответа клиента'}</SectionTitle>
        <DefList
          variant="rows"
          items={[
            { label: 'Предложено', value: <Money>{rub(offer.amount)}</Money> },
            { label: 'Срок', value: months(offer.term) },
            { label: 'Платёж в месяц', value: <Money>≈ {rub(annuityPayment(offer.amount, offer.term, rate))}</Money> },
            ...(offer.rate != null ? [{ label: 'Ставка', value: `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(offer.rate * 100)}% годовых` }] : []),
            { label: 'Действует до', value: dateLong(offer.validUntil) },
          ]}
        />
        <Note title={offer.reason ? `Причина: ${offerReasons[offer.reason]}` : 'Ваш комментарий клиенту'}>
          <Typography.Text view="primary-medium" tag="p">«{offer.comment}»</Typography.Text>
        </Note>
      </>
    )

  if (status === 'declined')
    return (
      <>
        <SectionTitle>Отказ по заявке</SectionTitle>
        {decline && (
          <>
            <Eyebrow>Причины</Eyebrow>
            <ul className="ul">
              {decline.reasons.map((r) => (
                <li key={r}>{declineReasons[r]}</li>
              ))}
            </ul>
            <Note title="Комментарий клиенту">
              <Typography.Text view="primary-medium" tag="p">«{decline.comment}»</Typography.Text>
            </Note>
          </>
        )}
        <Caption>Действия по заявке недоступны.</Caption>
      </>
    )

  if (status === 'signing' && offer)
    return (
      <>
        <SectionTitle>Клиент принял предложение</SectionTitle>
        <Typography.Text view="primary-medium" tag="p">
          {rub(offer.amount)} на {months(offer.term)}. Следующий этап — подписание договора.
        </Typography.Text>
      </>
    )

  if (status === 'closed')
    return (
      <>
        <SectionTitle>Клиент отказался от предложения</SectionTitle>
        <Typography.Text view="primary-medium" color="secondary" tag="p">Заявка закрыта. Действия по ней недоступны.</Typography.Text>
      </>
    )

  return (
    <>
      <SectionTitle>Нет доступных действий</SectionTitle>
      <Typography.Text view="primary-medium" color="secondary" tag="p">Для статуса этой заявки решение не требуется.</Typography.Text>
    </>
  )
}
