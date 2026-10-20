import { useNavigate, useParams } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { Skeleton } from '@alfalab/core-components-skeleton'
import { ChevronLeftMIcon } from '@alfalab/icons-glyph/ChevronLeftMIcon'
import { HistoryList, StatusBadge, isDraft, products, useApplication } from '@/entities/application'
import { dateTime, months, rub } from '@/shared/lib'
import { Caption, Card, Columns, DefList, Money, Page, PageHead, SectionTitle, useLinkProps } from '@/shared/ui'
import { StageTimeline } from './StageTimeline'
import {
  ClosedBlock,
  DeclinedBlock,
  NeedDocsBlock,
  OfferBlock,
  ReviewBlock,
  SigningBlock,
} from './StatusBlocks'
import './client-application.css'

export function ClientApplicationPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const link = useLinkProps()
  const { application, loading, notFound, error, reload } = useApplication(id)

  if (!application) {
    return (
      <Page>
        {loading ? (
          <Skeleton visible>
            <div style={{ height: 320, borderRadius: 16 }} />
          </Skeleton>
        ) : (
          <Plate
            view={notFound ? 'attention' : 'negative'}
            rounded
            title={notFound ? 'Заявка не найдена' : 'Не удалось загрузить заявку'}
            buttons={[
              notFound ? (
                <Button key="b" view="primary" size={40} {...link('/client')}>К списку заявок</Button>
              ) : (
                <Button key="r" view="primary" size={40} onClick={() => void reload()}>Повторить</Button>
              ),
            ]}
          >
            {notFound ? 'Такой заявки нет — возможно, данные демонстрации были сброшены.' : error}
          </Plate>
        )}
      </Page>
    )
  }

  const product = products[application.product]
  const form = application.form
  const draft = isDraft(application)

  return (
    <Page>
      <Button view="text" size={40} leftAddons={<ChevronLeftMIcon aria-hidden />} {...link('/client')}>
        Заявки
      </Button>
      <PageHead
        title={`Заявка ${application.number}`}
        badge={<StatusBadge status={application.status} />}
        subtitle={`${product.name} · ${form.amount ? rub(form.amount) : '—'} на ${form.term ? months(form.term) : '—'}${application.submittedAt ? ` · подана ${dateTime(application.submittedAt)}` : ''}`}
      />
      <Columns
        main={
          <>
            {draft && (
              <Plate
                view="attention"
                rounded
                title="Это черновик"
                buttons={[
                  <Button key="c" view="primary" size={40} {...link(`/client/applications/${application.id}/edit`)}>
                    Продолжить заполнение
                  </Button>,
                ]}
              >
                Заявка ещё не отправлена в банк.
              </Plate>
            )}
            {application.status === 'manual_review' && <ReviewBlock />}
            {application.status === 'need_docs' && <NeedDocsBlock application={application} />}
            {(application.status === 'counter_offer' || application.status === 'approved') && (
              <OfferBlock application={application} onAccepted={() => void navigate(`/client/applications/${application.id}/accepted`)} />
            )}
            {application.status === 'signing' && <SigningBlock application={application} />}
            {application.status === 'closed' && <ClosedBlock />}
            {application.status === 'declined' && <DeclinedBlock application={application} />}
            {!draft && (
              <Card>
                <SectionTitle>Этапы рассмотрения</SectionTitle>
                <StageTimeline application={application} />
                <Caption>В демо автоматические этапы не выполняются: проверка данных и оценка риска показаны как часть маршрута, но реально не запускаются.</Caption>
              </Card>
            )}
          </>
        }
        aside={
          <>
            <Card aria-label="Параметры заявки">
              <SectionTitle>Параметры заявки</SectionTitle>
              <DefList
                variant="rows"
                items={[
                  { label: 'Продукт', value: product.name },
                  { label: 'Сумма', value: form.amount ? <Money>{rub(form.amount)}</Money> : '—' },
                  { label: 'Срок', value: form.term ? months(form.term) : '—' },
                  { label: 'Цель', value: form.purpose || '—' },
                  { label: 'Компания', value: form.company?.name || '—' },
                ]}
              />
            </Card>
            <Card aria-label="История заявки">
              <SectionTitle>История</SectionTitle>
              <HistoryList entries={application.history} />
            </Card>
          </>
        }
      />
    </Page>
  )
}
