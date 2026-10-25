import { riskLabel, riskTone, riskZones, type Scoring } from '@/entities/application'
import { FactorList, RiskGauge, SubTitle } from '@/shared/ui'
import './RiskSummary.scss'

/** Короткое «почему» для клиента — без вероятности дефолта и названий модели. */
const reason: Record<Scoring['riskLevel'], string> = {
  low: 'Показатели компании говорят в её пользу',
  medium: 'Есть сильные стороны, но часть показателей банк проверит внимательнее',
  high: 'Сильнее всего на оценку влияет то, что в колонке «Мешает»',
}

/** Оценка риска для клиента: шкала и до трёх факторов «помогает / мешает». Без оценки блока нет. */
export function RiskSummary({ scoring }: { scoring: Scoring | null | undefined }) {
  if (!scoring) return null
  return (
    <section className="risk-summary" aria-label="Оценка риска">
      <SubTitle>Как банк оценил заявку</SubTitle>
      <div className="risk-summary__body">
        <RiskGauge variant="client" score={scoring.score} zones={riskZones} tone={riskTone[scoring.riskLevel]}
          label={riskLabel[scoring.riskLevel]} reason={reason[scoring.riskLevel]} />
        <FactorList factors={scoring.factors} limit={3} />
      </div>
    </section>
  )
}
