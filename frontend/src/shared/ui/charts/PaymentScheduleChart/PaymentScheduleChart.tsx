import { useState, type PointerEvent } from 'react'
import { Tab, Tabs } from '@alfalab/core-components-tabs'
import { compactRub, rub } from '@/shared/lib'
import './PaymentScheduleChart.scss'

export interface ScheduleRow {
  number: number
  payment: number
  principal: number
  interest: number
  balance: number
}

const W = 600
const H = 160

/** График платежей: столбцы по месяцам (основной долг + проценты стеком) или таблица. Подсказка — при наведении. */
export function PaymentScheduleChart({ rows }: { rows: ScheduleRow[] }) {
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const [active, setActive] = useState<number | null>(null)
  if (!rows.length) return null
  const max = Math.max(...rows.map((r) => r.principal + r.interest)) || 1
  const slot = W / rows.length
  const bar = Math.max(1, slot * 0.7)
  const h = (v: number) => (v / max) * H
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const index = Math.floor(((e.clientX - box.left) / box.width) * rows.length)
    setActive(Math.min(rows.length - 1, Math.max(0, index)))
  }
  const current = active !== null ? rows[active] : null

  return (
    <div className="payment-schedule">
      <Tabs view="secondary" size="s" selectedId={view} onChange={(_, { selectedId }) => setView(selectedId === 'table' ? 'table' : 'chart')}
        aria-label="Вид графика платежей">
        <Tab id="chart" title="График" />
        <Tab id="table" title="Таблица" />
      </Tabs>
      {view === 'chart' ? (
        <figure className="payment-schedule__figure"
          aria-label={`Платежи по месяцам: ${rows.length} платежей, первый ${rub(rows[0].payment)}, основной долг и проценты. Подробно — во вкладке «Таблица».`}>
          <div className="payment-schedule__plot" onPointerMove={pick} onPointerLeave={() => setActive(null)}>
            <span className="payment-schedule__y" aria-hidden>{compactRub(max)}</span>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="payment-schedule__svg" aria-hidden="true" focusable="false">
              {rows.map((r, i) => {
                const x = i * slot + (slot - bar) / 2
                const ph = h(r.principal)
                const ih = h(r.interest)
                return (
                  <g key={r.number} className={active === i ? 'payment-schedule__bar payment-schedule__bar_active' : 'payment-schedule__bar'}>
                    <rect x={x} y={H - ph} width={bar} height={ph} className="payment-schedule__principal" />
                    <rect x={x} y={H - ph - ih} width={bar} height={ih} className="payment-schedule__interest" />
                  </g>
                )
              })}
            </svg>
            {current && active !== null && (
              <div className={`payment-schedule__tip${active > rows.length / 2 ? ' payment-schedule__tip_left' : ''}`}
                style={{ left: `calc(56px + (100% - 56px) * ${(active + 0.5) / rows.length})` }} aria-hidden>
                <b>{current.number}-й платёж: {rub(current.payment)}</b>
                <span>Основной долг {rub(current.principal)}</span>
                <span>Проценты {rub(current.interest)}</span>
                <span>Остаток долга {rub(current.balance)}</span>
              </div>
            )}
          </div>
          <div className="payment-schedule__x" aria-hidden><span>1</span><span>{rows.length} мес.</span></div>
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
