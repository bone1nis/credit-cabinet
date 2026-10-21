import { LoadingSkeleton } from '@/shared/ui'
import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { Typography } from '@alfalab/core-components-typography'
import { ExclamationCircleMIcon } from '@alfalab/icons-glyph/ExclamationCircleMIcon'
import { DocumentMIcon } from '@alfalab/icons-glyph/DocumentMIcon'
import {
  StatusBadge,
  finishedStatuses,
  isDraft,
  isInProgress,
  needsClientAction,
  products,
  useApplications,
  type Application,
} from '@/entities/application'
import { dateShort, dateTime, months, rub, time } from '@/shared/lib'
import { Card, Page, PageHead, SectionTitle, Hint, useLinkProps } from '@/shared/ui'
import './client-applications.css'

const LIST_POLL_MS = 5000

const actionLabel: Partial<Record<Application['status'], string>> = {
  draft: 'Продолжить',
  submitted: 'Открыть',
  completeness: 'Открыть',
  enrichment: 'Открыть',
  scoring: 'Открыть',
  decision: 'Открыть',
  manual_review: 'Открыть',
  need_docs: 'Загрузить документы',
  counter_offer: 'Посмотреть предложение',
  approved: 'Посмотреть условия',
  signing: 'Подписать договор',
  issued: 'Открыть',
  closed: 'Открыть',
  declined: 'Открыть',
}

const note = (a: Application): string | null => {
  switch (a.status) {
    case 'draft':
      return `Заполнено шагов: ${Math.max(0, a.maxStep - 1)} из 5`
    case 'need_docs':
      return 'Банк запросил документы'
    case 'counter_offer':
      return 'Банк предложил другие условия'
    case 'approved':
      return 'Банк одобрил заявку'
    case 'submitted':
    case 'completeness':
    case 'enrichment':
    case 'scoring':
    case 'decision':
      return a.processing ? 'Задержка проверки, повторим сами' : 'Проверяем заявку'
    case 'manual_review':
      return 'Смотрит специалист'
    case 'signing':
      return 'Подтвердите подписание в демо'
    case 'issued':
      return a.offer ? 'Кредит выдан · имитация' : a.form.debt ? `Остаток долга ${rub(a.form.debt)}` : null
    default:
      return null
  }
}

function dateLine(a: Application) {
  if (a.status === 'draft') return `черновик сохранён в ${time(a.updatedAt)}`
  if (a.status === 'issued') return `выдан ${dateShort(a.submittedAt ?? a.createdAt)}`
  if (a.status === 'closed' || a.status === 'declined') return `закрыта ${dateShort(a.updatedAt)}`
  return `подана ${dateTime(a.submittedAt ?? a.createdAt)}`
}

export function ClientApplicationsPage() {
  const { items, status, error, reload } = useApplications('client', { pollMs: LIST_POLL_MS })
  const link = useLinkProps()

  const current = items.filter((a) => isDraft(a) || isInProgress(a))
  const done = items.filter((a) => finishedStatuses.includes(a.status) && !isInProgress(a))
  const attention = items.find(needsClientAction)
  const draft = items.find(isDraft)
  const ongoing = items.find(isInProgress)
  const canStartNew = !ongoing
  const startHref = draft ? `/client/applications/${draft.id}/edit` : '/client/new'

  const newButton = (
    <Button view="accent" size={56} {...link(startHref)}>
      Подать заявку
    </Button>
  )

  return (
    <Page>
      <PageHead
        title="Заявки на кредит"
        subtitle="ООО «Пекарня Восход» · ИНН 7701234567"
        actions={items.length > 0 && canStartNew ? newButton : undefined}
      />

      {status === 'error' && (
        <Plate view="negative" rounded title="Не удалось загрузить заявки" buttons={[<Button key="r" size={40} view="primary" onClick={() => void reload()}>Повторить</Button>]}>
          {error}
        </Plate>
      )}

      {(status === 'idle' || status === 'loading') && items.length === 0 && (
        <LoadingSkeleton variant="list" label="Загружаем заявки" heading={false} />
      )}

      {ongoing && !attention && (
        <Plate view="common" rounded title="У вас уже есть текущая заявка" buttons={[
          <Button key="ongoing" view="primary" size={40} {...link(`/client/applications/${ongoing.id}`)}>Перейти к текущей заявке</Button>,
        ]}>
          Откройте её, чтобы увидеть следующий шаг. Новую заявку можно подать после завершения текущей.
        </Plate>
      )}

      {attention && (
        <div className="apps__attn">
          <Plate
            view="attention"
            rounded
            leftAddons={<ExclamationCircleMIcon aria-hidden />}
            title={`${attention.status === 'need_docs' ? 'Банк запросил документы' : attention.status === 'signing' ? 'Подпишите договор' : attention.status === 'approved' ? 'Банк одобрил заявку' : 'Банк предложил другие условия'} по заявке ${attention.number}`}
            buttons={[
              <Button key="open" view="primary" size={40} {...link(`/client/applications/${attention.id}`)}>
                {actionLabel[attention.status]}
              </Button>,
            ]}
          >
            {attention.status === 'signing'
              ? 'Условия приняты. Осталось подтвердить демонстрационное подписание и выдачу.'
              : attention.status === 'need_docs'
              ? 'Загрузите документы, чтобы специалист закончил рассмотрение'
              : `Посмотрите условия — ответить нужно до ${dateShort(attention.offer?.validUntil ?? attention.updatedAt)}`}
          </Plate>
        </div>
      )}

      {status === 'ready' && items.length === 0 && (
        <Card variant="center">
          <div className="apps__empty-icon" aria-hidden>
            <DocumentMIcon />
          </div>
          <SectionTitle>Заявок пока нет</SectionTitle>
          <Hint>
            Подайте заявку на кредит для бизнеса — это займёт около 10 минут. Черновик сохраняется, к нему можно вернуться в любой момент.
          </Hint>
          {newButton}
        </Card>
      )}

      {current.length > 0 && <AppSection title="Текущие" items={current} />}
      {done.length > 0 && <AppSection title="Завершённые" items={done} />}
    </Page>
  )
}

function AppSection({ title, items }: { title: string; items: Application[] }) {
  const link = useLinkProps()
  const headingId = `section-${title}`
  return (
    <section aria-labelledby={headingId} className="apps__section">
      <Typography.Title tag="h2" view="xsmall" font="system" id={headingId}>
        {title}
      </Typography.Title>
      <ul className="apps__list">
        {items.map((a) => {
          const label = actionLabel[a.status]
          const hint = note(a)
          const primary = needsClientAction(a)
          const acceptedOffer = (a.status === 'signing' || a.status === 'issued') ? a.offer : undefined
          const amount = acceptedOffer?.amount ?? a.form.amount
          const term = acceptedOffer?.term ?? a.form.term
          return (
            <li key={a.id} className="apps__row">
              <div className="apps__main">
                <Typography.Text view="primary-large" weight="bold" tag="div">
                  {products[a.product].name}
                </Typography.Text>
                <Typography.Text view="primary-medium" color="secondary">
                  {a.number} · {dateLine(a)}
                </Typography.Text>
              </div>
              <div className="apps__amount">
                <Typography.Text view="primary-medium" weight="bold" tag="div">
                  {amount ? rub(amount) : 'Сумма не указана'}
                </Typography.Text>
                {term && (
                  <Typography.Text view="primary-medium" color="secondary">
                    {months(term)}
                  </Typography.Text>
                )}
              </div>
              <div className="apps__status">
                <StatusBadge status={a.status} />
                {hint && (
                  <Typography.Text view="primary-small" color="secondary">
                    {hint}
                  </Typography.Text>
                )}
              </div>
              <div className="apps__action">
                {label && (
                  <Button
                    size={40}
                    view={primary ? 'primary' : 'secondary'}
                    {...link(a.status === 'draft' ? `/client/applications/${a.id}/edit` : `/client/applications/${a.id}`)}
                    aria-label={`${label}: заявка ${a.number}`}
                  >
                    {label}
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
