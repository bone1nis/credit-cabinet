import { LoadingSkeleton } from '@/shared/ui'
import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { DocumentMIcon } from '@alfalab/icons-glyph/DocumentMIcon'
import {
  StatusBadge,
  finishedStatuses,
  isDraft,
  isInProgress,
  needsClientAction,
  products,
  productOrder,
  formSteps,
  stepProgress,
  useApplications,
  type Application,
} from '@/entities/application'
import { useDemoCompany } from '@/entities/demo'
import { dateShort, dateTime, months, ratePercent, rub, rubShort, time } from '@/shared/lib'
import { Card, Page, PageHead, SectionTitle, Hint, useLinkProps } from '@/shared/ui'
import './ClientApplicationsPage.scss'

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
      // По фактическим данным, а не по тому, какие шаги открывались; пятый шаг — проверка и согласие, он остаётся всегда.
      return `Осталось: ${[...formSteps.slice(0, 4).filter((_, i) => stepProgress(i + 1, a.product, a.form, a.documents) !== 'complete'), formSteps[4]]
        .map((title) => title.toLowerCase()).join(', ')}`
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
      return 'Подтвердите подписание'
    case 'issued':
      return a.offer ? 'Кредит выдан' : a.form.debt ? `Остаток долга ${rub(a.form.debt)}` : null
    default:
      return null
  }
}

const sameDay = (iso: string) => new Date(iso).toDateString() === new Date().toDateString()

function dateLine(a: Application) {
  if (a.status === 'draft') return `черновик сохранён ${sameDay(a.updatedAt) ? `в ${time(a.updatedAt)}` : dateTime(a.updatedAt)}`
  if (a.status === 'issued') return `выдан ${dateShort(a.submittedAt ?? a.createdAt)}`
  if (a.status === 'closed' || a.status === 'declined') return `закрыта ${dateShort(a.updatedAt)}`
  return `подана ${dateTime(a.submittedAt ?? a.createdAt)}`
}

export function ClientApplicationsPage() {
  const { items, status, error, reload } = useApplications('client', { pollMs: LIST_POLL_MS })
  const link = useLinkProps()
  const company = useDemoCompany()

  const current = items.filter((a) => isDraft(a) || isInProgress(a))
  const done = items.filter((a) => finishedStatuses.includes(a.status) && !isInProgress(a))
  const attention = items.find(needsClientAction)

  const newButton = (
    <Button view={items.length > 0 ? 'secondary' : 'accent'} size={items.length > 0 ? 48 : 56} {...link('/client/new')}>
      Подать заявку
    </Button>
  )

  return (
    <Page>
      <PageHead
        title="Заявки на кредит"
        subtitle={company ? `${company.name} · ИНН ${company.inn}` : 'ООО «Пекарня Восход» · ИНН 7701234567'}
        actions={items.length > 0 ? newButton : undefined}
      />

      {status === 'error' && (
        <Plate view="negative" rounded title="Не удалось загрузить заявки" buttons={[<Button key="r" size={40} view="primary" onClick={() => void reload()}>Повторить</Button>]}>
          {error}
        </Plate>
      )}

      {status === 'loading' && items.length === 0 && (
        <LoadingSkeleton variant="list" label="Загружаем заявки" heading={false} />
      )}

      {attention && <ActiveCard application={attention} />}

      {status === 'ready' && items.length === 0 && (
        <Card>
          <div className="client-applications__empty">
            <div className="client-applications__emptyIcon" aria-hidden>
              <DocumentMIcon />
            </div>
            <div className="client-applications__emptyBody">
              <SectionTitle>Заявок пока нет</SectionTitle>
              <Hint>
                Подайте заявку на кредит для бизнеса — это займёт около 10 минут. Если кредит не проходит по правилам банка, Навигатор покажет, что мешает и какие варианты допустимы. Черновик сохраняется, к нему можно вернуться в любой момент.
              </Hint>
              {newButton}
            </div>
          </div>
        </Card>
      )}

      {items.length > 0 && (
        <div className="client-applications__layout">
          <div className="client-applications__lists">
            {current.length > 0 && <AppSection title="Текущие" items={current} />}
            {done.length > 0 && <AppSection title="Завершённые" items={done} />}
          </div>
          <ProductsAside />
        </div>
      )}
    </Page>
  )
}

/** Этапы заявки для полоски в карточке активной заявки (как в v6: пройдено — тёмная, сейчас — красная). */
const stageNames = ['Заявка', 'Проверка', 'Данные компании', 'Оценка риска', 'Решение', 'Подписание', 'Выдача']
const stageOf: Partial<Record<Application['status'], number>> = {
  submitted: 1, completeness: 1, enrichment: 2, scoring: 3, decision: 4,
  manual_review: 4, need_docs: 4, counter_offer: 4, approved: 4, signing: 5, issued: 7,
}

const attentionTitle = (a: Application) =>
  a.status === 'need_docs' ? 'Банк запросил документы'
    : a.status === 'signing' ? 'Подпишите договор'
      : a.status === 'approved' ? 'Банк одобрил заявку'
        : 'Банк предложил другие условия'

const attentionText = (a: Application) =>
  a.status === 'signing'
    ? 'Условия приняты. Осталось подписать договор.'
    : a.status === 'need_docs'
      ? 'Загрузите документы, чтобы специалист закончил рассмотрение'
      : `Посмотрите условия — ответить нужно до ${dateShort(a.offer?.validUntil ?? a.updatedAt)}`

/** Активная заявка, где нужен ответ клиента: параметры, ход по этапам и одно главное действие. */
function ActiveCard({ application: a }: { application: Application }) {
  const link = useLinkProps()
  const offer = a.status === 'signing' ? a.offer : undefined
  const amount = offer?.amount ?? a.form.amount
  const term = offer?.term ?? a.form.term
  const current = stageOf[a.status] ?? 0
  return (
    <section className="client-applications__active" aria-labelledby="active-title">
      <div className="client-applications__activeHead">
        <div className="client-applications__activeName">
          <div className="client-applications__activeTitle">
            <h2 id="active-title" className="client-applications__activeH">{products[a.product].name}</h2>
            <StatusBadge status={a.status} />
          </div>
          <span className="client-applications__muted">Активная заявка · {a.number}</span>
        </div>
        <dl className="client-applications__kv">
          <div><dt>Сумма</dt><dd>{amount ? rub(amount) : '—'}</dd></div>
          <div><dt>Срок</dt><dd>{term ? months(term) : '—'}</dd></div>
          {a.offer?.rate != null && <div><dt>Ставка</dt><dd>{ratePercent(a.offer.rate)}</dd></div>}
        </dl>
      </div>
      <ol className="client-applications__stages" aria-label="Ход заявки">
        {stageNames.map((name, i) => {
          const state = i < current ? 'done' : i === current ? 'current' : 'todo'
          return (
            <li key={name} data-stage={state}>
              <span aria-hidden className="client-applications__stageBar" />
              <span>{name}</span>
              <span className="sr-only">{state === 'done' ? ', пройдено' : state === 'current' ? ', сейчас' : ', впереди'}</span>
            </li>
          )
        })}
      </ol>
      <div className="client-applications__next">
        <span className="client-applications__nextIcon" aria-hidden>!</span>
        <div className="client-applications__nextText">
          <b>{attentionTitle(a)} по заявке {a.number}</b>
          <span>{attentionText(a)}</span>
        </div>
        <Button view="accent" size={48} {...link(`/client/applications/${a.id}`)}>
          {actionLabel[a.status]}
        </Button>
      </div>
    </section>
  )
}

/** Справочник продуктов (данные backend) — справа от списка, как в v6. */
function ProductsAside() {
  const link = useLinkProps()
  return (
    <aside className="client-applications__aside" aria-labelledby="products-title">
      <div className="client-applications__cardHead">
        <h2 id="products-title" className="client-applications__cardTitle">Продукты</h2>
      </div>
      <ul className="client-applications__products">
        {productOrder.map((id) => {
          const p = products[id]
          return (
            <li key={id}>
              <span className="client-applications__productName">{p.name}</span>
              <span className="client-applications__productRate">{ratePercent(p.rate)}</span>
              <span className="client-applications__muted client-applications__productMeta">{rubShort(p.min)} – {rubShort(p.max)} · {p.termText}</span>
            </li>
          )
        })}
      </ul>
      <div className="client-applications__asideFoot">
        <a className="client-applications__more" {...link('/client/new')}>Выбрать продукт →</a>
      </div>
    </aside>
  )
}

function AppSection({ title, items }: { title: string; items: Application[] }) {
  const link = useLinkProps()
  const headingId = `section-${title}`
  return (
    <section aria-labelledby={headingId} className="client-applications__section">
      <div className="client-applications__cardHead">
        <h2 id={headingId} className="client-applications__cardTitle">{title}</h2>
        <span className="client-applications__muted">{items.length}</span>
      </div>
      <div className="client-applications__cols" aria-hidden>
        <span>Продукт</span><span>Сумма и срок</span><span>Статус</span><span />
      </div>
      <ul className="client-applications__list">
        {items.map((a) => {
          const label = actionLabel[a.status]
          const hint = note(a)
          const primary = needsClientAction(a)
          const acceptedOffer = (a.status === 'signing' || a.status === 'issued') ? a.offer : undefined
          const amount = acceptedOffer?.amount ?? a.form.amount
          const term = acceptedOffer?.term ?? a.form.term
          return (
            <li key={a.id} className="client-applications__row" data-testid="application-row" data-attention={primary ? '' : undefined}>
              <div className="client-applications__main">
                <span className="client-applications__name">{products[a.product].name}</span>
                <span className="client-applications__muted">{a.number} · {dateLine(a)}</span>
              </div>
              <div className="client-applications__amount">
                <span className="client-applications__sum">{amount ? rub(amount) : 'Сумма не указана'}</span>
                {term && <span className="client-applications__muted">{months(term)}</span>}
              </div>
              <div className="client-applications__status">
                <StatusBadge status={a.status} />
                {hint && <span className="client-applications__muted">{hint}</span>}
              </div>
              <div className="client-applications__action">
                {label && (
                  <Button
                    size={40}
                    view={primary ? 'accent' : 'secondary'}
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
