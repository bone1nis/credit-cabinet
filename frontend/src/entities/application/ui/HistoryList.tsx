import { Typography } from '@alfalab/core-components-typography'
import { dateTime } from '@/shared/lib'
import type { HistoryEntry } from '../model/types'
import { StatusBadge } from './StatusBadge'
import './history.css'

/** История статусов: одинаково видна клиенту и банку. */
export function HistoryList({ entries }: { entries: HistoryEntry[] }) {
  return (
    <ul className="history">
      {[...entries].reverse().map((entry, i) => (
        <li key={`${entry.at}-${i}`}>
          <Typography.Text view="primary-small" color="secondary">
            {dateTime(entry.at)} · {entry.actor}
          </Typography.Text>
          <Typography.Text view="primary-small">{entry.text}</Typography.Text>
          <StatusBadge status={entry.to} />
        </li>
      ))}
    </ul>
  )
}
