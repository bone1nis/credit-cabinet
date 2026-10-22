import './RateBreakdown.scss'
import { Typography } from '@alfalab/core-components-typography'
import type { RateAdjustment } from '../../model/types'

const percent = (value: number) => `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(value * 100)}%`
const points = (delta: number) => `${delta > 0 ? '+' : '−'}${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(Math.abs(delta) * 100)} п. п.`

/** Итоговая ставка и из чего она сложилась. Ставки и политика демонстрационные. */
export function RateBreakdown({
  rate,
  baseRate,
  adjustments,
  preliminary,
}: {
  rate: number
  baseRate?: number
  adjustments?: RateAdjustment[] | null
  /** Не все факты известны — ставка может измениться. */
  preliminary?: boolean
}) {
  const items = adjustments ?? []
  return (
    <div className="rate-breakdown__root">
      <Typography.Text view="primary-medium" weight="medium" tag="div">
        Ставка {percent(rate)} годовых{preliminary ? ' · предварительная' : ''}
      </Typography.Text>
      {baseRate !== undefined && (
        <Typography.Text view="primary-small" color="secondary" tag="div">
          Базовая ставка продукта {percent(baseRate)}
          {items.length ? '. Изменения по проверенным данным:' : '. Изменений по вашим данным нет.'}
        </Typography.Text>
      )}
      {items.length > 0 && (
        <ul className="rate-breakdown__list">
          {items.map((item) => (
            <li key={item.code}>
              <span>{item.text}</span>
              <b className="nowrap">{points(item.delta)}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
