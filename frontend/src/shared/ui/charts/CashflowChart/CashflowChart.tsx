import { useId, useState, type PointerEvent } from 'react'
import { areaPath, compactRub, linePath, pointDate, rub, scaleLinear, valueDomain } from '@/shared/lib'
import { useChartReveal } from '../model'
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
  // Курсор: индекс точки под указателем. Подсказка — только для указателя, текстовая сводка в aria-label у figure.
  const [hover, setHover] = useState<number | null>(null)
  const { ref, shown, speed } = useChartReveal<HTMLElement>('cashflow-chart')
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
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const t = box.width > 0 ? (e.clientX - box.left) / box.width : 0
    setHover(Math.min(points.length - 1, Math.max(0, Math.round(t * (points.length - 1)))))
  }
  const hp = hover !== null ? points[hover] : null
  const hb = hp ? (baseline?.find((p) => p.date === hp.date) ?? baseline?.[hover!] ?? null) : null
  const hoverLeft = hover !== null ? `${(hover / (points.length - 1)) * 100}%` : '0%'
  const dur = (sec: number) => `${sec * speed}s`
  const lowest = Math.min(...points.map((p) => p.balance))
  const summary = `${label}: с ${pointDate(points[0].date)} по ${pointDate(points[points.length - 1].date)}, минимум ${rub(lowest)}`
    + (gap ? `; кассовый разрыв с ${pointDate(gap.date)} на ${rub(gap.amount)}` : '; кассового разрыва нет')

  return (
    <figure ref={ref} className="cashflow-chart" aria-label={summary}>
      <div className="cashflow-chart__plot">
        <span className="cashflow-chart__y cashflow-chart__y_top" aria-hidden>{compactRub(max)}</span>
        {min < 0 && <span className="cashflow-chart__y cashflow-chart__y_bottom" aria-hidden>{compactRub(min)}</span>}
        <span className="cashflow-chart__y cashflow-chart__y_zero" style={{ top: `${(zeroY / H) * 100}%` }} aria-hidden>0</span>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="cashflow-chart__svg" aria-hidden="true" focusable="false">
          <defs>
            <clipPath id={`${id}-above`}><rect x={0} y={0} width={W} height={zeroY} /></clipPath>
            <clipPath id={`${id}-below`}><rect x={0} y={zeroY} width={W} height={H - zeroY} /></clipPath>
            {/* «Рисование» линии слева направо (1.2s): маска растёт по ширине. stroke-dashoffset с pathLength здесь не годится —
                у линии vector-effect: non-scaling-stroke, и Chrome считает штрихи в экранных пикселях, линия обрывается. */}
            <clipPath id={`${id}-draw`}>
              <rect x={0} y={-8} width={W} height={H + 16} className="cashflow-chart__draw"
                style={{ transform: shown ? 'scaleX(1)' : 'scaleX(0)', transitionDuration: dur(1.2) }} />
            </clipPath>
          </defs>
          <path d={areaPath(main, zeroY)} className="cashflow-chart__area" clipPath={`url(#${id}-above)`} style={{ opacity: shown ? 1 : 0, transitionDuration: dur(0.6), transitionDelay: dur(0.2) }} />
          <path d={areaPath(main, zeroY)} className="cashflow-chart__area cashflow-chart__area_gap" clipPath={`url(#${id}-below)`} style={{ opacity: shown ? undefined : 0, transitionDuration: dur(0.6), transitionDelay: dur(0.2) }} />
          <line x1={0} x2={W} y1={zeroY} y2={zeroY} className="cashflow-chart__zero" />
          {base && <path d={linePath(base)} className="cashflow-chart__line cashflow-chart__line_base" style={{ opacity: shown ? 1 : 0, transitionDuration: dur(0.6) }} />}
          <path d={linePath(main)} className="cashflow-chart__line cashflow-chart__line_main" clipPath={`url(#${id}-draw)`} />
        </svg>
        {gapLeft && gap && (
          <span className="cashflow-chart__gap" style={{ left: gapLeft, opacity: shown ? 1 : 0, transitionDuration: dur(0.4), transitionDelay: dur(1.2) }} aria-hidden>
            <span className={`cashflow-chart__gapLabel${gapIndex > (points.length - 1) * 0.5 ? ' cashflow-chart__gapLabel_left' : ''}`}>
              Разрыв с {pointDate(gap.date)}: −{rub(gap.amount)}
            </span>
          </span>
        )}
        <div className="cashflow-chart__inner">
          <div className="cashflow-chart__hit" onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHover(null)} data-testid="cashflow-hit" />
          <span className="cashflow-chart__cursor" style={{ left: hoverLeft, opacity: hp ? 1 : 0 }} aria-hidden />
          <div className={`cashflow-chart__tip${hover !== null && hover > (points.length - 1) / 2 ? ' cashflow-chart__tip_left' : ''}`}
            style={{ left: hoverLeft, opacity: hp ? 1 : 0 }} aria-hidden>
            {hp && (
              <>
                <b>{pointDate(hp.date)}</b>
                <span>{legend?.main ?? 'Остаток на счёте'}: {rub(hp.balance)}</span>
                {hb && <span>{legend?.baseline ?? 'Без кредита'}: {rub(hb.balance)}</span>}
              </>
            )}
          </div>
        </div>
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
