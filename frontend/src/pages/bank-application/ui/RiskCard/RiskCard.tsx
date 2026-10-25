import { Status } from '@alfalab/core-components-status'
import { Typography } from '@alfalab/core-components-typography'
import {
  applicationRate,
  debtLoad,
  debtLoadLimit,
  requestedPayment,
  riskLabel,
  riskTone,
  riskZones,
  type Application,
} from '@/entities/application'
import { Caption, Card, FactorList, LoadBar, RiskGauge, SectionTitle } from '@/shared/ui'
import './RiskCard.scss'

/** Оценка риска для сотрудника: шкала с баллом и PD, все факторы, нагрузка к порогу и сработавшие правила решения. */
export function RiskCard({ application }: { application: Application }) {
  const scoring = application.scoring
  const form = application.form
  const load = debtLoad(requestedPayment(form, application.product, applicationRate(application, false)), form)
  const trace = application.decisionTrace ?? []

  return (
    <Card aria-label="Оценка риска">
      <div className="row-between">
        <SectionTitle>Оценка риска</SectionTitle>
        <Status view="muted-alt" color="grey" uppercase={false} className="cabinet-status-grey">
          {scoring ? riskLabel[scoring.riskLevel] : 'Не рассчитана'}
        </Status>
      </div>
      {scoring ? (
        <div className="risk-card__body">
          <RiskGauge variant="staff" score={scoring.score} zones={riskZones} tone={riskTone[scoring.riskLevel]}
            label={riskLabel[scoring.riskLevel]} probabilityOfDefault={scoring.probabilityOfDefault} />
          <div className="stack">
            <FactorList factors={scoring.factors} />
            <LoadBar label="Долговая нагрузка по запросу" value={load} limit={debtLoadLimit} />
          </div>
        </div>
      ) : (
        <>
          <Typography.Text view="primary-medium" tag="p">
            Оценка риска не рассчитана: специалист принимает решение по данным анкеты и проверкам ниже.
          </Typography.Text>
          <LoadBar label="Долговая нагрузка по запросу" value={load} limit={debtLoadLimit} />
        </>
      )}
      {scoring && trace.length > 0 && (
        <details className="u-more">
          <summary>Правила решения: что сработало</summary>
          <ul className="ul">
            {trace.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </details>
      )}
      {scoring && <Caption>Оценка рассчитывается автоматически, решение принимают правила банка — это разные шаги. Пороги зон настраиваются.</Caption>}
    </Card>
  )
}
