import { useEffect, useRef, useState } from 'react'
import { LoadingSkeleton } from '@/shared/ui'
import { useNavigate, useParams } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { ChevronLeftMIcon } from '@alfalab/icons-glyph/ChevronLeftMIcon'
import { DecisionMap, NowNextBlock, StageTimeline, HistoryList, StatusBadge, isDraft, isInProgress, isSystemStage, products, useApplication } from '@/entities/application'
import { dateTime, months, rub, useReducedMotion } from '@/shared/lib'
import { Card, Columns, DefList, Money, Page, PageHead, SectionTitle, useLinkProps } from '@/shared/ui'
import { AttachmentList } from '@/features/document-upload'
import { CashflowScenarios } from '@/features/cashflow-crash-test'
import { ResultAssistant } from '@/features/result-assistant'
import {
  ClosedBlock,
  DeclinedBlock,
  NeedDocsBlock,
  OfferBlock,
  ProcessingBlock,
  ReviewBlock,
  SigningBlock,
  IssuedBlock,
} from '../StatusBlocks'

/** Пока идут автоматические этапы, статус обновляется сам. */
const POLL_MS = 3000

export function ClientApplicationPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const link = useLinkProps()
  const { application, loading, notFound, error, reload } = useApplication(id, { pollMs: POLL_MS, pollWhile: isInProgress })
  // Новый статус (например, «Выдано» после подписания) показывается с начала страницы, а не с прежней высоты прокрутки.
  const status = application?.status
  const previousStatus = useRef(status)
  // Повтор поэтапного раскрытия (как в v6): новый key перемонтирует содержимое, анимация появления идёт заново.
  const [replay, setReplay] = useState(0)
  const reduced = useReducedMotion()
  useEffect(() => {
    if (previousStatus.current && status && previousStatus.current !== status) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
    }
    previousStatus.current = status
  }, [status])

  if (!application) {
    return (
      <Page>
        {loading ? (
          <LoadingSkeleton variant="detail" />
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
            {notFound ? 'Такой заявки нет. Проверьте ссылку или вернитесь к списку.' : error}
          </Plate>
        )}
      </Page>
    )
  }

  const product = products[application.product]
  const form = application.form
  const draft = isDraft(application)
  const acceptedOffer = application.status === 'signing' || application.status === 'issued' ? application.offer : undefined
  // Разбор «что мешает» и варианты условий нужны, пока решение не принято; после принятия условий клиенту они уже не нужны.
  const showAnalysis = ['manual_review', 'need_docs', 'counter_offer', 'declined'].includes(application.status)
  const amount = acceptedOffer?.amount ?? form.amount
  const term = acceptedOffer?.term ?? form.term

  return (
    <Page>
      <Button view="text" size={40} leftAddons={<ChevronLeftMIcon aria-hidden />} {...link('/client')}>
        Заявки
      </Button>
      <PageHead
        title={`Заявка ${application.number}`}
        badge={<StatusBadge status={application.status} />}
        subtitle={`${product.name} · ${amount ? rub(amount) : '—'} на ${term ? months(term) : '—'}${application.submittedAt ? ` · подана ${dateTime(application.submittedAt)}` : ''}`}
        actions={!reduced && (showAnalysis || application.status === 'approved') ? (
          <Button view="secondary" size={40} onClick={() => setReplay((n) => n + 1)}>Показать раскрытие ещё раз</Button>
        ) : undefined}
      />
      {/* Переход скелетон → содержимое: один короткий fade при первом показе. */}
      <div key={replay} className="u-enter client-application__page" data-status={application.status}>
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
            {!draft && <NowNextBlock application={application} />}
            {isSystemStage(application) && <ProcessingBlock application={application} />}
            {application.status === 'manual_review' && <ReviewBlock application={application} />}
            {application.status === 'need_docs' && <NeedDocsBlock application={application} />}
            {(application.status === 'counter_offer' || application.status === 'approved') && (
              <OfferBlock application={application} onAccepted={() => void navigate(`/client/applications/${application.id}/accepted`)} />
            )}
            {application.status === 'signing' && <SigningBlock application={application} />}
            {application.status === 'issued' && <IssuedBlock application={application} />}
            {application.status === 'closed' && <ClosedBlock />}
            {application.status === 'declined' && <DeclinedBlock application={application} />}
            {(showAnalysis || (application.status === 'approved' && application.navigator?.originalRequestStatus === 'passes_checks')) && <DecisionMap application={application} />}
            {/* Стресс-тест денежного потока рядом с картой решений: только клиенту, в решение банка не входит. */}
            {(showAnalysis || application.status === 'approved') && <CashflowScenarios applicationId={application.id} form={form} />}
            {(showAnalysis || application.status === 'approved') && <ResultAssistant source={{ kind: 'application', id: application.id,
              version: application.version, revision: application.navigator?.revision, state: application.navigator?.state }} />}
            {!draft && (
              <Card>
                <SectionTitle>Этапы рассмотрения</SectionTitle>
                <StageTimeline application={application} />
              </Card>
            )}
          </>
        }
        aside={
          <>
            <Card aria-label="Параметры заявки">
              <SectionTitle>{application.offer && (application.status === 'signing' || application.status === 'issued') ? 'Изначальный запрос' : 'Параметры заявки'}</SectionTitle>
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
            {!draft && (
              <Card aria-label="Документы заявки">
                <SectionTitle>Документы</SectionTitle>
                <AttachmentList documents={application.documents} />
              </Card>
            )}
            {/* Этапы рассмотрения уже показывают ход заявки — подробный журнал свёрнут. */}
            <Card aria-label="История заявки">
              <details className="client-application__history">
                <summary><SectionTitle>История изменений</SectionTitle></summary>
                <HistoryList entries={application.history} audience="client" />
              </details>
            </Card>
          </>
        }
      />
      </div>
    </Page>
  )
}
