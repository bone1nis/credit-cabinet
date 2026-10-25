import { useId } from 'react'
import { areaPath, compactRub, linePath, pointDate, rub, scaleLinear, valueDomain } from '@/shared/lib'
import './CashflowChart.scss'

export interface BalancePoint {
  /** «2026-10-01» (день) или «2026-10» (месяц). */
  date: string
  balance: number
}

const W = 600
const H = 180

const toPoints = (series: BalancePoint[], y: (v: number) => number) => {
  const x = scaleLinear(0, Math.max(1, series.length - 1), 0, W)
  return series.map((p, i) => ({ x: x(i), y: y(p.balance) }))
}

/**
 * Остаток на счёте по дням или месяцам: область выше нуля — нейтральная, ниже нуля — красная («кассовый разрыв»).
 * baseline — тот же прогноз без кредита (пунктир). Подписи — HTML поверх растянутого SVG, чтобы текст не искажался.
 */
export function CashflowChart({ points, baseline, gap, label, legend }: {
  points: BalancePoint[]
  baseline?: BalancePoint[] | null
  gap?: { date: string; amount: number } | null
  label: string
  legend?: { main: string; baseline?: string }
}) {
  const id = useId()
  if (points.length < 2) return null
  const values = [...points, ...(baseline ?? [])].map((p) => p.balance)
  const [min, max] = valueDomain(values)
  const y = scaleLinear(min, max, H, 0)
  const zeroY = y(0)
  const main = toPoints(points, y)
  const base = baseline && baseline.length > 1 ? toPoints(baseline, y) : null
  const gapIndex = gap ? points.findIndex((p) => p.date >= gap.date) : -1
  // Ось подписей занимает 72px слева, график — остальную ширину.
  const gapLeft = gapIndex >= 0 ? `calc(72px + (100% - 72px) * ${gapIndex / (points.length - 1)})` : null
  const lowest = Math.min(...points.map((p) => p.balance))
  const summary = `${label}: с ${pointDate(points[0].date)} по ${pointDate(points[points.length - 1].date)}, минимум ${rub(lowest)}`
    + (gap ? `; кассовый разрыв с ${pointDate(gap.date)} на ${rub(gap.amount)}` : '; кассового разрыва нет')

  return (
    <figure className="cashflow-chart" aria-label={summary}>
      <div className="cashflow-chart__plot">
        <span className="cashflow-chart__y cashflow-chart__y_top" aria-hidden>{compactRub(max)}</span>
        {min < 0 && <span className="cashflow-chart__y cashflow-chart__y_bottom" aria-hidden>{compactRub(min)}</span>}
        <span className="cashflow-chart__y cashflow-chart__y_zero" style={{ top: `${(zeroY / H) * 100}%` }} aria-hidden>0</span>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="cashflow-chart__svg" aria-hidden="true" focusable="false">
          <defs>
            <clipPath id={`${id}-above`}><rect x={0} y={0} width={W} height={zeroY} /></clipPath>
            <clipPath id={`${id}-below`}><rect x={0} y={zeroY} width={W} height={H - zeroY} /></clipPath>
          </defs>
          <path d={areaPath(main, zeroY)} className="cashflow-chart__area" clipPath={`url(#${id}-above)`} />
          <path d={areaPath(main, zeroY)} className="cashflow-chart__area cashflow-chart__area_gap" clipPath={`url(#${id}-below)`} />
          <line x1={0} x2={W} y1={zeroY} y2={zeroY} className="cashflow-chart__zero" />
          {base && <path d={linePath(base)} className="cashflow-chart__line cashflow-chart__line_base" />}
          <path d={linePath(main)} className="cashflow-chart__line" />
        </svg>
        {gapLeft && gap && (
          <span className="cashflow-chart__gap" style={{ left: gapLeft }} aria-hidden>
            <span className={`cashflow-chart__gapLabel${gapIndex > (points.length - 1) * 0.5 ? ' cashflow-chart__gapLabel_left' : ''}`}>
              Разрыв с {pointDate(gap.date)}: −{rub(gap.amount)}
            </span>
          </span>
        )}
      </div>
      <div className="cashflow-chart__x" aria-hidden>
        <span>{pointDate(points[0].date)}</span>
        <span>{pointDate(points[points.length - 1].date)}</span>
      </div>
      <figcaption className="cashflow-chart__legend">
        <span className="cashflow-chart__key"><i className="cashflow-chart__swatch" />{legend?.main ?? 'Остаток на счёте'}</span>
        {base && <span className="cashflow-chart__key"><i className="cashflow-chart__swatch cashflow-chart__swatch_base" />{legend?.baseline ?? 'Без кредита'}</span>}
        <span className="cashflow-chart__key">
          <i className="cashflow-chart__swatch cashflow-chart__swatch_gap" />
          {gap ? `Кассовый разрыв с ${pointDate(gap.date)}: −${rub(gap.amount)}` : 'Кассового разрыва нет'}
        </span>
      </figcaption>
    </figure>
  )
}
