import { useState, type PointerEvent } from 'react'
import { Tab, Tabs } from '@alfalab/core-components-tabs'
import { compactRub, rub } from '@/shared/lib'
import { useChartReveal } from '../model'
import './PaymentScheduleChart.scss'

export interface ScheduleRow {
  number: number
  payment: number
  principal: number
  interest: number
  balance: number
}

const W = 600
const H = 180
const PLOT_PAD = 56 // px, совпадает с padding-left у .payment-schedule__plot

/** Подписи оси месяцев, как в v6: 1, 12, 24, … и последний месяц. */
const ticks = (n: number) => [1, ...Array.from({ length: Math.floor((n - 1) / 12) }, (_, i) => (i + 1) * 12).filter((k) => n - k >= 4), n]

/** График платежей: столбцы по месяцам (основной долг + проценты стеком) или таблица. Подсказка — при наведении. */
export function PaymentScheduleChart({ rows }: { rows: ScheduleRow[] }) {
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const [active, setActive] = useState<number | null>(null)
  const { ref, shown, speed } = useChartReveal<HTMLDivElement>('payment-schedule')
  if (!rows.length) return null
  const max = Math.max(...rows.map((r) => r.principal + r.interest)) || 1
  const slot = W / rows.length
  const bar = Math.max(1, slot * 0.7)
  const h = (v: number) => (v / max) * H
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    // Область столбцов начинается после левого поля под ось (PLOT_PAD): считаем от неё, иначе выбирается столбец правее.
    const box = e.currentTarget.getBoundingClientRect()
    const index = Math.floor(((e.clientX - box.left - PLOT_PAD) / (box.width - PLOT_PAD)) * rows.length)
    setActive(Math.min(rows.length - 1, Math.max(0, index)))
  }
  const current = active !== null ? rows[active] : null

  return (
    <div className="payment-schedule" ref={ref}>
      <Tabs className="payment-schedule__view" view="secondary" size="s" selectedId={view} onChange={(_, { selectedId }) => setView(selectedId === 'table' ? 'table' : 'chart')}
        aria-label="Вид графика платежей">
        <Tab id="chart" title="График" />
        <Tab id="table" title="Таблица" />
      </Tabs>
      {view === 'chart' ? (
        <figure className="payment-schedule__figure"
          aria-label={`Платежи по месяцам: ${rows.length} платежей, первый ${rub(rows[0].payment)}, основной долг и проценты. Подробно — во вкладке «Таблица».`}>
          {/* Детали выбранного месяца — строкой над графиком, не поверх столбцов. */}
          <div className="payment-schedule__info" aria-live="polite">
            {current ? (
              <>
                <b>{current.number}-й платёж: {rub(current.payment)}</b>
                <span>основной долг {rub(current.principal)}</span>
                <span>проценты {rub(current.interest)}</span>
                <span>остаток {rub(current.balance)}</span>
              </>
            ) : (
              <span className="payment-schedule__hint">Наведите на столбец — увидите платёж за месяц</span>
            )}
          </div>
          <div className="payment-schedule__plot" onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setActive(null)}>
            <span className="payment-schedule__y" aria-hidden>{compactRub(max)}</span>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="payment-schedule__svg" aria-hidden="true" focusable="false">
              {rows.map((r, i) => {
                const x = i * slot + (slot - bar) / 2
                const ph = h(r.principal)
                const ih = h(r.interest)
                return (
                  <g key={r.number} className={active === i ? 'payment-schedule__bar payment-schedule__bar_active' : 'payment-schedule__bar'}
                    style={{ transform: shown ? 'scaleY(1)' : 'scaleY(0)', transitionDuration: `${0.6 * speed}s`, transitionDelay: `${i * 16 * speed}ms` }}>
                    <rect x={x} y={H - ph} width={bar} height={ph} className="payment-schedule__principal" />
                    <rect x={x} y={H - ph - ih} width={bar} height={ih} className="payment-schedule__interest" />
                  </g>
                )
              })}
            </svg>
          </div>
          <div className="payment-schedule__x" aria-hidden>
            {ticks(rows.length).map((k) => (
              <span key={k} className={k === 1 ? 'payment-schedule__tick_first' : k === rows.length ? 'payment-schedule__tick_last' : undefined}
                style={k === rows.length ? { right: 0 } : { left: `${((k - 0.5) / rows.length) * 100}%` }}>{k === rows.length ? `${k} мес.` : k}</span>
            ))}
          </div>
          <figcaption className="payment-schedule__legend">
            <span><i className="payment-schedule__swatch payment-schedule__swatch_principal" />Основной долг</span>
            <span><i className="payment-schedule__swatch payment-schedule__swatch_interest" />Проценты</span>
          </figcaption>
        </figure>
      ) : (
        <div className="payment-schedule__tableWrap">
          <table className="payment-schedule__table">
            <caption className="sr-only">График платежей по месяцам</caption>
            <thead>
              <tr><th scope="col">№</th><th scope="col">Платёж</th><th scope="col">Основной долг</th><th scope="col">Проценты</th><th scope="col">Остаток</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.number}>
                  <th scope="row">{r.number}</th><td>{rub(r.payment)}</td><td>{rub(r.principal)}</td><td>{rub(r.interest)}</td><td>{rub(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
