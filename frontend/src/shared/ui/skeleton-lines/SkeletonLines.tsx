import { Skeleton } from '@alfalab/core-components-skeleton'
import './SkeletonLines.scss'

/** Несколько строк будущего текста на настоящем Skeleton Core DS. Подпись загрузки задаёт вызывающий блок. */
export function SkeletonLines() {
  return (
    <div className="skeleton-lines__lines" aria-hidden="true">
      <Skeleton visible style={{ height: 18, width: '74%' }} />
      <Skeleton visible style={{ height: 14, width: '100%' }} />
      <Skeleton visible style={{ height: 14, width: '88%' }} />
    </div>
  )
}
