import { useEffect, useRef } from 'react'
import { LoadingSkeleton } from '@/shared/ui'
import { useParams } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Plate } from '@alfalab/core-components-plate'
import { Link } from '@alfalab/core-components-link'
import {
  CandidatesBlock,
  DiagnosisBlock,
  HistoryList,
  StageTimeline,
  StatusBadge,
  amountToRevenue,
  products,
  debtLoadLimit,
  applicationRate,
  requestedPayment,
  debtLoad,
  useApplication,
  riskLabel,
} from '@/entities/application'
import { ClientResponseBlock, DecisionPanel } from '@/features/bank-decision'
import { dateTime, months, percent, rub, sharePercent, useMediaQuery } from '@/shared/lib'
import { Card, Columns, Money, Page, PageHead, SectionTitle, useLinkProps } from '@/shared/ui'
import { ApplicationDetails } from '../ApplicationDetails'
import { ChecksCard } from '../ChecksCard'
import { RiskCard } from '../RiskCard'
import { StatusAside } from '../StatusAside'
import './BankApplicationPage.scss'

const POLL_MS = 4000

export function BankApplicationPage() {
  const { id } = useParams()
  const link = useLinkProps()
  const { application, loading, notFound, error, reload } = useApplication(id, {
    pollMs: POLL_MS,
    // В ручной проверке ждём черновик ИИ: он готовится в фоне и появляется сам.
    pollWhile: (a) => a.status === 'manual_review' && !a.aiDraft,
  })
  // На узком экране колонки идут друг под другом: решение показываем сразу после ключевых показателей, а не после анкеты.
  const narrow = useMediaQuery('(max-width: 900px)')
  // После решения панель решения заменяется статусом и высота страницы меняется: показываем новый статус с начала страницы,
  // а не там, куда сместилась прокрутка (так же, как у клиента).
  const status = application?.status
  const previousStatus = useRef(status)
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
                <Button key="b" view="primary" size={40} {...link('/bank')}>К очереди заявок</Button>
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

  const form = application.form
  const product = products[application.product]
  const load = debtLoad(requestedPayment(form, application.product, applicationRate(application, false)), form)

  if (application.status === 'draft') {
    return (
      <Page>
        <Plate view="attention" rounded title="Заявка ещё не отправлена" buttons={[<Button key="b" view="primary" size={40} {...link('/bank')}>К очереди заявок</Button>]}>
          Черновики банк не видит.
        </Plate>
      </Page>
    )
  }

  const decision = (
    <Card aria-label="Решение по заявке" className={narrow ? 'bank-application__decisionTop' : undefined}>
      {application.status === 'manual_review' ? (
        <DecisionPanel application={application} onRefresh={() => void reload()} />
      ) : (
        <StatusAside application={application} />
      )}
    </Card>
  )

  return (
    <Page>
      {/* Хлебные крошки v6: «Очередь заявок / номер». */}
      <nav className="bank-application__crumbs" aria-label="Путь к заявке">
        <Link view="secondary" className="bank-application__crumb" {...link('/bank')}>Очередь заявок</Link>
        <span aria-hidden className="bank-application__crumbSep">/</span>
        <span className="bank-application__crumbNum">{application.number}</span>
      </nav>
      <PageHead
        title={form.company?.name ?? 'Заявка'}
        badge={<StatusBadge status={application.status} />}
        subtitle={`Заявка ${application.number} · ${product.name} · поступила ${dateTime(application.submittedAt ?? application.createdAt)} · ответственный Котова М.`}
      />

      <ClientResponseBlock application={application} onRefresh={() => void reload()} />

      <div className="bank-application__kpis" role="group" aria-label="Ключевые показатели">
        <Kpi title="Запрошено" value={<Money>{rub(form.amount ?? 0)}</Money>} sub={`на ${months(form.term ?? 0)}`} />
        <Kpi
          title="Оценка риска"
          value={application.scoring ? `${application.scoring.score} из 100` : 'Не рассчитана'}
          sub={application.scoring ? riskLabel[application.scoring.riskLevel] : 'Решение принимает специалист'}
        />
        <Kpi title="Долговая нагрузка" value={percent(load)} sub={`Платежи к чистому потоку, ориентир до ${sharePercent(debtLoadLimit)}`} />
        <Kpi title="Сумма к выручке" value={percent(amountToRevenue(form))} sub={`Выручка за 12 мес. ${form.revenue !== null ? rub(form.revenue) : '—'}`} />
      </div>

      {narrow && decision}
      <Columns
        main={
          <>
            <RiskCard application={application} />
            <Card aria-label="Этапы рассмотрения">
              <SectionTitle>Этапы рассмотрения</SectionTitle>
              <StageTimeline application={application} audience="bank" layout="row" />
            </Card>
            <ChecksCard application={application} />
            <DiagnosisBlock navigator={application.navigator} audience="bank" />
            <CandidatesBlock application={application} audience="bank" />
            <ApplicationDetails application={application} />
          </>
        }
        aside={
          <>
            {!narrow && decision}
            <Card aria-label="История статусов">
              <SectionTitle>История статусов</SectionTitle>
              <HistoryList entries={application.history} />
            </Card>
          </>
        }
      />
    </Page>
  )
}

function Kpi({ title, value, sub }: { title: string; value: React.ReactNode; sub: string }) {
  return (
    <div className="bank-application__kpi">
      <div className="bank-application__kpiLabel">{title}</div>
      <div className="bank-application__kpiValue">{value}</div>
      <div className="bank-application__kpiSub">{sub}</div>
    </div>
  )
}
