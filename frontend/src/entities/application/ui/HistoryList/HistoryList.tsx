import { Typography } from '@alfalab/core-components-typography'
import { dateTime } from '@/shared/lib'
import { stageEventTitle, statusInfo } from '../../model/catalog'
import type { HistoryEntry } from '../../model/types'
import './HistoryList.scss'

const isSystem = (entry: HistoryEntry) => entry.actor.startsWith('Система')
// Служебная пометка backend (например, «Договор подписан (имитация)…») клиенту не показывается; у сотрудника текст как есть.
const clientText = (text: string) => text.replace(/\s*\(имитация\)/gi, '')
const toneOf = (entry: HistoryEntry) => {
  const tone = statusInfo[entry.to].tone
  return tone === 'green' || tone === 'orange' || tone === 'red' ? tone : 'neutral'
}

/**
 * История заявки: одинаковая строка у каждого события — заголовок, затем «дата · исполнитель».
 * Цвет точки — исход этапа (зелёный, оранжевый, красный), слово статуса остаётся в тексте для скринридера.
 * Сотрудник видит полный журнал с исполнителями. Клиент — этапы без технических записей системы
 * (оценка риска, правила): разрешённое объяснение решения он получает в основном блоке заявки.
 */
export function HistoryList({ entries, audience = 'bank' }: { entries: HistoryEntry[]; audience?: 'client' | 'bank' }) {
  return (
    <ol className="history__list">
      {[...entries].reverse().map((entry, i) => {
        const brief = audience === 'client' && isSystem(entry)
        const text = audience === 'client' ? clientText(entry.text) : entry.text
        const title = brief ? (stageEventTitle[entry.to] ?? statusInfo[entry.to].label) : text || statusInfo[entry.to].label
        const actor = brief ? 'Автоматически' : entry.actor
        return (
          <li key={`${entry.at}-${i}`} className="history__item" data-tone={toneOf(entry)}>
            <span className="history__dot" aria-hidden />
            <div className="history__body">
              <Typography.Text view="primary-small" weight="medium" tag="div">
                {title}
                <span className="sr-only">, статус: {statusInfo[entry.to].label}</span>
              </Typography.Text>
              <Typography.Text view="primary-small" color="secondary" tag="div" className="history__meta">
                <span className="nowrap">{dateTime(entry.at)}</span>
                <span aria-hidden> · </span>
                <span className="nowrap">{actor}</span>
              </Typography.Text>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
