import { LoadingSkeleton } from '@/shared/ui'
import { Navigate, useParams } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Typography } from '@alfalab/core-components-typography'
import { CheckmarkMIcon } from '@alfalab/icons-glyph/CheckmarkMIcon'
import { annuityPayment, applicationRate, useApplication } from '@/entities/application'
import { dateTime, months, ratePercent, rub } from '@/shared/lib'
import { Card, DefList, Money, Note, Page, SectionTitle, useLinkProps } from '@/shared/ui'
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
      <Card className="client-application__accepted">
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
              { label: 'Ставка', value: `${ratePercent(rate)} годовых` },
            ]}
          />
        </Note>
        <div>
          <SectionTitle>Что дальше</SectionTitle>
          <ol className="ul mt16">
            <li>Нажмите «Подписать договор» — откроется кредитный договор с графиком платежей.</li>
            <li>Прочитайте его и подтвердите подписание кодом, который придёт уведомлением в кабинете.</li>
            <li>Заявка перейдёт в статус «Выдано», подписанный договор останется в заявке — его можно скачать в PDF.</li>
          </ol>
        </div>
        <div className="row-wrap">
          {/* Главное действие — подписание: карточка заявки открывается сразу с окном подписи (?sign=1). */}
          <Button view="accent" size={56} {...link(`/client/applications/${application.id}?sign=1`)}>
            Подписать договор
          </Button>
          <Button view="secondary" size={56} {...link(`/client/applications/${application.id}`)}>
            Перейти к заявке
          </Button>
          <Button view="text" size={56} {...link('/client')}>
            Все заявки
          </Button>
        </div>
      </Card>
    </Page>
  )
}
