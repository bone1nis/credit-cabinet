import { Typography } from '@alfalab/core-components-typography'
import { dateTime } from '@/shared/lib'
import type { HistoryEntry } from '../../model/types'
import { StatusBadge } from '../StatusBadge'
import './HistoryList.scss'

const isSystem = (entry: HistoryEntry) => entry.actor.startsWith('Система')

/**
 * История статусов. Сотрудник видит полный журнал с источниками. Клиент — только этапы с датами и действия людей
 * (его собственные и сотрудника банка): технические записи системы (оценка риска, правила) не показываются —
 * разрешённое объяснение решения клиент получает в основном блоке заявки.
 */
export function HistoryList({ entries, audience = 'bank' }: { entries: HistoryEntry[]; audience?: 'client' | 'bank' }) {
  return (
    <ul className="history__history">
      {[...entries].reverse().map((entry, i) => {
        const brief = audience === 'client' && isSystem(entry)
        return (
          <li key={`${entry.at}-${i}`}>
            <Typography.Text view="primary-small" color="secondary">
              {dateTime(entry.at)}{brief ? '' : ` · ${entry.actor}`}
            </Typography.Text>
            {!brief && <Typography.Text view="primary-small">{entry.text}</Typography.Text>}
            <StatusBadge status={entry.to} />
          </li>
        )
      })}
    </ul>
  )
}
