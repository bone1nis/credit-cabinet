import type { Application } from '@/entities/application'
import './QueueOverview.scss'

const groups = [
  { id: 'decide', label: 'Ждут сотрудника', hint: 'нужно ваше решение', tone: 'staff', statuses: ['manual_review'] },
  { id: 'client', label: 'Ждут клиента', hint: 'ответ или документы', tone: 'client', statuses: ['need_docs', 'counter_offer', 'approved'] },
  { id: 'system', label: 'Проверяет система', hint: 'автоматические этапы', tone: 'system', statuses: ['submitted', 'completeness', 'enrichment', 'scoring', 'decision'] },
  { id: 'done', label: 'Завершены', hint: 'выданы, отказ, закрыты', tone: 'done', statuses: ['signing', 'issued', 'declined', 'closed'] },
] as const

/**
 * Распределение очереди по тому, чьего действия ждёт заявка (v6: KPI-плитки одним блоком в рамке, первая — чернильная,
 * под ними полоса распределения flex-grow). Считается по загруженным заявкам, без отдельных запросов.
 */
export function QueueOverview({ items }: { items: Application[] }) {
  if (!items.length) return null
  const counts = groups.map((g) => ({ ...g, count: items.filter((a) => (g.statuses as readonly string[]).includes(a.status)).length }))
  return (
    <section className="queue-overview" aria-label="Распределение заявок">
      <ul className="queue-overview__tiles">
        {counts.map((c, i) => (
          <li key={c.id} className={`queue-overview__tile queue-overview__tile_${c.tone}`} style={{ animationDelay: `${i * 70}ms` }}>
            <span className="queue-overview__label">{c.label}</span>
            <b className="queue-overview__num">{c.count}</b>
            <span className="queue-overview__hint">{c.hint}</span>
          </li>
        ))}
      </ul>
      <div className="queue-overview__bar" role="img" aria-label={counts.map((c) => `${c.label}: ${c.count}`).join(', ')}>
        {counts.filter((c) => c.count > 0).map((c) => (
          <span key={c.id} className={`queue-overview__seg queue-overview__seg_${c.tone}`} style={{ flexGrow: c.count }} />
        ))}
      </div>
    </section>
  )
}
