import { Navigate, useParams } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Skeleton } from '@alfalab/core-components-skeleton'
import { Typography } from '@alfalab/core-components-typography'
import { CheckmarkMIcon } from '@alfalab/icons-glyph/CheckmarkMIcon'
import { annuityPayment, products, useApplication } from '@/entities/application'
import { dateTime, months, rub } from '@/shared/lib'
import { Caption, Card, DefList, Money, Note, Page, SectionTitle, useLinkProps } from '@/shared/ui'
import './client-application.css'

/** Подтверждение после принятия предложения (К5). */
export function ClientAcceptedPage() {
  const { id } = useParams()
  const link = useLinkProps()
  const { application, loading } = useApplication(id)

  if (loading) {
    return (
      <Page>
        <Skeleton visible>
          <div style={{ height: 320, borderRadius: 16 }} />
        </Skeleton>
      </Page>
    )
  }
  if (!application || application.status !== 'signing' || !application.offer)
    return <Navigate to={id ? `/client/applications/${id}` : '/client'} replace />

  const offer = application.offer
  const accepted = application.history.findLast((h) => h.to === 'signing')
  const rate = products[application.product].rate
  const payment = annuityPayment(offer.amount, offer.term, rate)

  return (
    <Page>
      <Card className="accepted" style={{ gap: 20 }}>
        <div className="accepted__icon" aria-hidden>
          <CheckmarkMIcon />
        </div>
        <div>
          <Typography.TitleResponsive tag="h1" view="medium" font="system">
            Предложение принято
          </Typography.TitleResponsive>
          <Typography.Text view="primary-medium" color="secondary" tag="p" className="mt8">
            Заявка {application.number} перешла на этап «Подписание»{accepted ? ` · ${dateTime(accepted.at)}` : ''}
          </Typography.Text>
        </div>
        <Note>
          <DefList
            variant="rows"
            items={[
              { label: 'Сумма', value: <Money>{rub(offer.amount)}</Money> },
              { label: 'Срок', value: months(offer.term) },
              { label: 'Платёж в месяц', value: <Money>≈ {rub(payment)}</Money> },
              { label: 'Ставка для расчёта', value: `${Math.round(rate * 100)}% годовых` },
            ]}
          />
        </Note>
        <div>
          <SectionTitle>Что дальше</SectionTitle>
          <ol className="ul mt8">
            <li>Банк подготовит договор — он появится в карточке заявки.</li>
            <li>Вы подпишете договор в кабинете.</li>
            <li>Деньги поступят на расчётный счёт, и вы сможете оплатить оборудование поставщику.</li>
          </ol>
        </div>
        <Caption>Подписание и выдача в демо не входят в сценарий.</Caption>
        <div className="row-wrap">
          <Button view="primary" size={56} {...link(`/client/applications/${application.id}`)}>
            Перейти к заявке
          </Button>
          <Button view="secondary" size={56} {...link('/client')}>
            Все заявки
          </Button>
        </div>
      </Card>
    </Page>
  )
}
