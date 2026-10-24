import './RateBreakdown.scss'
import { Typography } from '@alfalab/core-components-typography'
import { ratePercent as percent } from '@/shared/lib'
import type { RateAdjustment } from '../../model/types'

const points = (delta: number) => `${delta > 0 ? '+' : '−'}${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(Math.abs(delta) * 100)}%`

/** Понятные формулировки поправок по коду политики; неизвестный код — текст backend как есть. */
const plainText: Record<string, string> = {
  risk_high_zone: 'Надёжные показатели компании — ставка ниже',
  risk_borderline_zone: 'Банк оценил риск выше среднего — ставка выше',
  existing_load: 'Уже есть заметные платежи по другим кредитам',
}

/** Итоговая ставка и из чего она сложилась. */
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
          Начальная ставка по кредиту {percent(baseRate)}
          {items.length ? '. Что на неё повлияло:' : '. По вашим данным она не менялась.'}
        </Typography.Text>
      )}
      {items.length > 0 && (
        <ul className="rate-breakdown__list">
          {items.map((item) => (
            <li key={item.code}>
              <span>{plainText[item.code] ?? item.text}</span>
              <b className="nowrap">{points(item.delta)}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
