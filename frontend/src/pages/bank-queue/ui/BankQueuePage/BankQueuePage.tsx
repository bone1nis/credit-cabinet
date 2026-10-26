import { LoadingSkeleton } from '@/shared/ui'
import { useMemo, useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Input } from '@alfalab/core-components-input'
import { Link } from '@alfalab/core-components-link'
import { Plate } from '@alfalab/core-components-plate'
import { Status } from '@alfalab/core-components-status'
import { Table } from '@alfalab/core-components-table'
import { Tab, Tabs } from '@alfalab/core-components-tabs'
import { MagnifierMIcon } from '@alfalab/icons-glyph/MagnifierMIcon'
import {
  StatusBadge,
  finishedStatuses,
  products,
  useApplications,
  type Application,
} from '@/entities/application'
import { dateTime, months, rub } from '@/shared/lib'
import { Card, Hint, Page, PageHead, SectionTitle, useLinkProps } from '@/shared/ui'
import { matchesQuery } from '../../model/search'
import { waitingHours, waitingLabel, waitingTone } from '../../model/waiting'
import { QueueOverview } from '../QueueOverview'
import './BankQueuePage.scss'

type Filter = 'all' | 'manual_review' | 'need_docs' | 'counter_offer' | 'done'

const tabs: { id: Filter; title: string }[] = [
  { id: 'all', title: 'Все' },
  { id: 'manual_review', title: 'Ручная проверка' },
  { id: 'need_docs', title: 'Нужны данные' },
  { id: 'counter_offer', title: 'Другие условия' },
  { id: 'done', title: 'Завершённые' },
]

// Во «Все» сначала то, что ждёт решения сотрудника (в т. ч. «Клиент ответил»), затем по дате поступления — новые выше.
const needsDecision = (a: Application) => a.status === 'manual_review'
const received = (a: Application) => Date.parse(a.submittedAt ?? a.createdAt)
// Внутри «Требует решения» — от самых долго ждущих; остальные — новые выше.
const byPriority = (x: Application, y: Application) => Number(needsDecision(y)) - Number(needsDecision(x))
  || (needsDecision(x) ? (waitingHours(y) ?? 0) - (waitingHours(x) ?? 0) : received(y) - received(x))

function Waiting({ application }: { application: Application }) {
  const hours = waitingHours(application)
  if (hours === null) return null
  const tone = waitingTone(hours)
  return (
    <Status view="muted-alt" uppercase={false} color={tone === 'negative' ? 'red' : tone === 'attention' ? 'orange' : 'grey'}
      className={tone === 'negative' ? 'cabinet-status-red' : tone === 'attention' ? 'cabinet-status-orange' : 'cabinet-status-grey'} dataTestId="queue-waiting">
      {waitingLabel(hours)}
    </Status>
  )
}

const inFilter = (a: Application, f: Filter) =>
  f === 'all' ? true : f === 'done' ? finishedStatuses.includes(a.status) : a.status === f

function note(a: Application) {
  switch (a.status) {
    case 'manual_review':
      // Просто «требует решения» повторяет статус и срок ожидания — пояснение только когда клиент уже ответил.
      return a.clientResponded ? 'Клиент ответил · требует решения' : null
    case 'need_docs':
      return 'Ждём клиента'
    case 'counter_offer':
      return 'Ждём ответа клиента'
    case 'approved':
      return a.ownership === 'other' ? 'Решение системы' : 'Ждём ответа клиента'
    case 'declined':
      return a.ownership === 'other' ? (a.decline?.comment ?? 'Отказ') : 'Отказ банка'
    case 'signing':
      return 'Клиент принял условия'
    case 'closed':
      return 'Клиент отказался'
    default:
      return null
  }
}

export function BankQueuePage() {
  const { items, status, error, reload } = useApplications('bank', { pollMs: 5000 })
  const link = useLinkProps()
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')

  const searched = useMemo(() => {
    return items.filter((a) => matchesQuery(a, query))
  }, [items, query])
  const rows = searched.filter((a) => inFilter(a, filter)).sort(byPriority)
  const manualCount = items.filter((a) => a.status === 'manual_review').length
  const loading = status !== 'ready' && status !== 'error'

  return (
    <Page>
      <div className="bank-queue">
      <div className="bank-queue__eyebrow">Кабинет сотрудника банка</div>
      <PageHead title="Очередь заявок" />
      {/* Число заявок, ждущих решения, — для экранного диктора: на экране его показывает первая плитка распределения. */}
      <span className="sr-only">Требуют решения: {manualCount}</span>

      {status === 'error' && (
        <Plate view="negative" rounded title="Не удалось загрузить очередь" buttons={[<Button key="r" view="primary" size={40} onClick={() => void reload()}>Повторить</Button>]}>
          {error}
        </Plate>
      )}

      <QueueOverview items={items} />

      <Card variant="flush" className="bank-queue__panel">
        <div className="bank-queue__bar">
          <div className="bank-queue__filters">
          <Tabs view="secondary" size="s" selectedId={filter} onChange={(_, { selectedId }) => setFilter(selectedId as Filter)} aria-label="Фильтр по статусу">
            {tabs.map((t) => (
              <Tab
                key={t.id}
                id={t.id}
                title={t.title}
                rightAddons={<span className="bank-queue__count" aria-label={`заявок: ${searched.filter((a) => inFilter(a, t.id)).length}`}>{searched.filter((a) => inFilter(a, t.id)).length}</span>}
              />
            ))}
          </Tabs>
          </div>
          <div className="bank-queue__search">
            <Input
              block
              size={40}
              aria-label="Поиск по номеру заявки, компании, ИНН или ФИО"
              placeholder="Номер, компания, ИНН, ФИО"
              leftAddons={<MagnifierMIcon aria-hidden />}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <LoadingSkeleton variant="list" label="Загружаем очередь" heading={false} />
        ) : status === 'error' && items.length === 0 ? null : rows.length === 0 ? (
          <div className="bank-queue__empty">
            <SectionTitle>Заявок не найдено</SectionTitle>
            <Hint>{query.trim() ? `По запросу «${query.trim()}» в этом статусе ничего нет.` : 'Заявок с таким статусом сейчас нет.'}</Hint>
            <div>
              <Button view="secondary" size={40} onClick={() => { setQuery(''); setFilter('all') }}>
                Сбросить фильтры
              </Button>
            </div>
          </div>
        ) : (
          <>
          <ul className="bank-queue__cards" data-testid="queue-cards" aria-label="Заявки">
            {rows.map(a => (
              <li key={a.id} className={needsDecision(a) ? 'bank-queue__card bank-queue__card_hl' : 'bank-queue__card'}>
                <div className="bank-queue__status">
                  <div className="bank-queue__statusRow">
                    <StatusBadge status={a.status} />
                    <Waiting application={a} />
                  </div>
                  {note(a) && <span className="bank-queue__sub bank-queue__note">{note(a)}</span>}
                </div>
                <div>
                  <div className="bank-queue__company">{a.form.company?.name ?? '—'}</div>
                  <div className="bank-queue__sub"><span className="bank-queue__mono">{a.number}</span> · ИНН {a.form.inn}</div>
                </div>
                <dl className="bank-queue__facts">
                  <div><dt>Продукт</dt><dd>{products[a.product].name}</dd></div>
                  <div><dt>Запрошено</dt><dd className="nowrap">{rub(a.form.amount ?? 0)} на {months(a.form.term ?? 0)}</dd></div>
                  <div><dt>Поступила</dt><dd>{dateTime(a.submittedAt ?? a.createdAt)}</dd></div>
                </dl>
                <Button view={needsDecision(a) ? 'accent' : 'secondary'} size={40} block {...link(`/bank/applications/${a.id}`)} aria-label={`Открыть заявку ${a.number}, ${a.form.company?.name ?? ''}`}>Открыть заявку</Button>
              </li>
            ))}
          </ul>
          <div className="bank-queue__table" data-queue-table>
            <Table wrapper aria-label="Заявки" className="bank-queue__grid" dataTestId="queue-grid">
              <Table.THead>
                <Table.THeadCell>Заявка</Table.THeadCell>
                <Table.THeadCell>Компания</Table.THeadCell>
                <Table.THeadCell>Продукт</Table.THeadCell>
                <Table.THeadCell textAlign="right">Сумма</Table.THeadCell>
                <Table.THeadCell>Поступила</Table.THeadCell>
                <Table.THeadCell>Статус</Table.THeadCell>
                <Table.THeadCell>
                  <span className="sr-only">Действие</span>
                </Table.THeadCell>
              </Table.THead>
              <Table.TBody>
                {rows.map((a) => (
                  <Table.TRow key={a.id} className={needsDecision(a) ? 'bank-queue__row bank-queue__rowHl' : 'bank-queue__row'}>
                    <Table.TCell>
                      {/* Номер — ссылка на заявку: кнопка в конце строки не единственный способ открыть её. */}
                      <Link view="primary" className="nowrap bank-queue__link" {...link(`/bank/applications/${a.id}`)}>{a.number}</Link>
                    </Table.TCell>
                    <Table.TCell>
                      <div className="bank-queue__company">{a.form.company?.name ?? '—'}</div>
                      <div className="bank-queue__sub">ИНН {a.form.inn}</div>
                    </Table.TCell>
                    <Table.TCell className="bank-queue__product">{products[a.product].name}</Table.TCell>
                    <Table.TCell className="bank-queue__num">
                      <span className="nowrap">{rub(a.form.amount ?? 0)}</span>
                    </Table.TCell>
                    <Table.TCell className="bank-queue__date"><span className="nowrap">{dateTime(a.submittedAt ?? a.createdAt)}</span></Table.TCell>
                    <Table.TCell>
                      <div className="bank-queue__status">
                        <div className="bank-queue__statusRow">
                          <StatusBadge status={a.status} />
                          <Waiting application={a} />
                        </div>
                        {note(a) && <span className="bank-queue__sub bank-queue__note" data-test-id="queue-note" title={note(a) ?? undefined}>{note(a)}</span>}
                      </div>
                    </Table.TCell>
                    <Table.TCell>
                      <Button view={needsDecision(a) ? 'accent' : 'secondary'} size={32} {...link(`/bank/applications/${a.id}`)} aria-label={`Открыть заявку ${a.number}, ${a.form.company?.name ?? ''}`}>
                        Открыть
                      </Button>
                    </Table.TCell>
                  </Table.TRow>
                ))}
              </Table.TBody>
            </Table>
          </div>
          </>
        )}
      </Card>
      </div>
    </Page>
  )
}
