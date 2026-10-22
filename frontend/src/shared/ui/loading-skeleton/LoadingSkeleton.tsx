import { Skeleton } from '@alfalab/core-components-skeleton'
import './LoadingSkeleton.scss'

type Variant = 'catalog' | 'list' | 'detail' | 'form'

function Line({ width = '100%', height = 16 }: { width?: string; height?: number }) {
  return <Skeleton visible style={{ width, height }} />
}

function Panel({ fields = false }: { fields?: boolean }) {
  return (
    <div className="loading-skeleton__panel">
      <Line width="62%" height={24} />
      <Line width="88%" />
      <div className={fields ? 'loading-skeleton__fields' : 'loading-skeleton__lines'}>
        {[0, 1, 2, 3].map(i => <Line key={i} height={fields ? 56 : 18} />)}
      </div>
      <Line width="48%" height={40} />
    </div>
  )
}

/** Формы будущих блоков на Core DS; скрыты от скринридера, доступна одна подпись загрузки. */
export function LoadingSkeleton({ variant = 'detail', label = 'Загружаем заявку', heading = true }: {
  variant?: Variant
  label?: string
  heading?: boolean
}) {
  return (
    <div className="loading-skeleton__root" role="status" aria-label={label} aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">
        {heading && <div className="loading-skeleton__heading" data-testid="skeleton-heading"><Line width="64%" height={32} /><Line width="44%" /></div>}
        {variant === 'catalog' ? (
          <div className="loading-skeleton__catalog">{[0, 1, 2].map(i => <Panel key={i} />)}</div>
        ) : variant === 'list' ? (
          <div className="loading-skeleton__lines">
            {[0, 1, 2].map(i => (
              <div className="loading-skeleton__row" key={i}>
                <div className="loading-skeleton__lines"><Line width="80%" height={22} /><Line width="64%" /></div>
                <Line width="70%" height={22} /><Line width="60%" height={32} />
              </div>
            ))}
          </div>
        ) : (
          <div className="loading-skeleton__columns"><Panel fields={variant === 'form'} /><Panel /></div>
        )}
      </div>
    </div>
  )
}
