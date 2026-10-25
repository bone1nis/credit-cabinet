import type { Application } from '@/entities/application'
import './QueueOverview.scss'

const groups = [
  { id: 'decide', label: 'Ждут сотрудника', tone: 'blue', statuses: ['manual_review'] },
  { id: 'client', label: 'Ждут клиента', tone: 'orange', statuses: ['need_docs', 'counter_offer', 'approved'] },
  { id: 'system', label: 'Проверяет система', tone: 'grey', statuses: ['submitted', 'completeness', 'enrichment', 'scoring', 'decision'] },
  { id: 'done', label: 'Завершены', tone: 'green', statuses: ['signing', 'issued', 'declined', 'closed'] },
] as const

/** Распределение очереди по тому, чьего действия ждёт заявка: считается по загруженным заявкам, без отдельных запросов. */
export function QueueOverview({ items }: { items: Application[] }) {
  if (!items.length) return null
  const counts = groups.map((g) => ({ ...g, count: items.filter((a) => (g.statuses as readonly string[]).includes(a.status)).length }))
  return (
    <section className="queue-overview" aria-label="Распределение заявок">
      <div className="queue-overview__bar" role="img" aria-label={counts.map((c) => `${c.label}: ${c.count}`).join(', ')}>
        {counts.filter((c) => c.count > 0).map((c) => (
          <span key={c.id} className={`queue-overview__seg queue-overview__seg_${c.tone}`} style={{ flexGrow: c.count }} />
        ))}
      </div>
      <ul className="queue-overview__legend">
        {counts.map((c) => (
          <li key={c.id}>
            <i className={`queue-overview__dot queue-overview__seg_${c.tone}`} aria-hidden />
            {c.label}: <b>{c.count}</b>
          </li>
        ))}
      </ul>
    </section>
  )
}
