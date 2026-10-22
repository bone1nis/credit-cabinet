import { LoadingSkeleton } from '@/shared/ui'
import { Navigate, useParams } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Typography } from '@alfalab/core-components-typography'
import { CheckmarkMIcon } from '@alfalab/icons-glyph/CheckmarkMIcon'
import { annuityPayment, applicationRate, useApplication } from '@/entities/application'
import { dateTime, months, rub } from '@/shared/lib'
import { Caption, Card, DefList, Money, Note, Page, SectionTitle, useLinkProps } from '@/shared/ui'
import './ClientAcceptedPage.scss'

/** Подтверждение после принятия предложения (К5). */
export function ClientAcceptedPage() {
  const { id } = useParams()
  const link = useLinkProps()
  const { application, loading } = useApplication(id)

  if (loading) {
    return (
      <Page>
        <LoadingSkeleton variant="detail" />
      </Page>
    )
  }
  if (!application || application.status !== 'signing' || !application.offer)
    return <Navigate to={id ? `/client/applications/${id}` : '/client'} replace />

  const offer = application.offer
  const accepted = application.history.findLast((h) => h.to === 'signing')
  const rate = applicationRate(application)
  const payment = annuityPayment(offer.amount, offer.term, rate)

  return (
    <Page>
      <Card className="client-application__accepted" style={{ gap: 20 }}>
        <div className="client-application__acceptedIcon" aria-hidden>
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
            <li>Откройте карточку заявки и нажмите «Подписать договор».</li>
            <li>Сверьте сумму и срок, затем подтвердите демонстрационное подписание.</li>
            <li>Заявка перейдёт в статус «Выдано», а результат сохранится в истории.</li>
          </ol>
        </div>
        <Caption>Подписание и выдача имитируются, реальные деньги не переводятся.</Caption>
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
