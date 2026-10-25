import { CheckmarkCircleMIcon } from '@alfalab/icons-glyph/CheckmarkCircleMIcon'
import { CrossCircleMIcon } from '@alfalab/icons-glyph/CrossCircleMIcon'
import './FactorList.scss'

export interface Factor {
  impact: 'positive' | 'negative'
  text: string
}

/**
 * Факторы оценки в две колонки «Помогает / Мешает». Весов у факторов нет — полосы одинаковой длины
 * показывают только направление, не силу. limit — сколько факторов в колонке (клиенту 3).
 */
export function FactorList({ factors, limit }: { factors: Factor[]; limit?: number }) {
  const column = (impact: Factor['impact'], title: string) => {
    const items = factors.filter((f) => f.impact === impact).slice(0, limit)
    const Icon = impact === 'positive' ? CheckmarkCircleMIcon : CrossCircleMIcon
    return (
      <div className={`factor-list__column factor-list__column_${impact}`}>
        <div className="factor-list__title">{title}</div>
        <ul className="factor-list__items" aria-label={title}>
          {items.length === 0 && <li className="factor-list__empty">нет</li>}
          {items.map((f) => (
            <li key={f.text} className="factor-list__item">
              <Icon aria-hidden className="factor-list__icon" />
              <span className="factor-list__text">{f.text}</span>
              <span className="factor-list__bar" aria-hidden />
            </li>
          ))}
        </ul>
      </div>
    )
  }
  return (
    <div className="factor-list">
      {column('positive', 'Помогает')}
      {column('negative', 'Мешает')}
    </div>
  )
}
