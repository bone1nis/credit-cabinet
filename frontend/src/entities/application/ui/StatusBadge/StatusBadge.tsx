import './StatusBadge.scss'
import { Status } from '@alfalab/core-components-status'
import { statusInfo } from '../../model/catalog'
import type { ApplicationStatus } from '../../model/types'

/** Статус всегда подписан словом: цвет его не заменяет. */
export function StatusBadge({ status }: { status: ApplicationStatus }) {
  const { label, tone } = statusInfo[status]
  return (
    <Status view="muted-alt" color={tone} uppercase={false} className={`status-badge cabinet-status-${tone}`}>
      {label}
    </Status>
  )
}
