import { loadTone, percent, sharePercent } from '@/shared/lib'
import { useChartReveal } from '../model'
import './LoadBar.scss'

const toneText = { positive: 'в норме', attention: 'близко к порогу', negative: 'выше порога' } as const

/**
 * Долговая нагрузка (платежи / чистый поток) полосой с отметкой порога банка.
 * value=null — данных для расчёта нет, полосу не рисуем.
 */
export function LoadBar({ value, limit, label = 'Долговая нагрузка' }: { value: number | null; limit: number; label?: string }) {
  const { ref, shown, speed } = useChartReveal<HTMLDivElement>('load-bar')
  if (value === null || !Number.isFinite(value)) {
    return (
      <div className="load-bar">
        <div className="load-bar__head"><span>{label}</span><span className="load-bar__muted">нет данных для расчёта</span></div>
      </div>
    )
  }
  const tone = loadTone(value, limit)
  // Шкала до двух порогов: порог стоит посередине, превышение видно, но полоса не уходит за край.
  const max = Math.max(limit * 2, value)
  const width = `${Math.max(2, (Math.max(0, value) / max) * 100)}%`
  const mark = `${(limit / max) * 100}%`
  return (
    <div className={`load-bar load-bar_${tone}`} ref={ref}>
      <div className="load-bar__head">
        <span>{label}</span>
        <span><b>{percent(value)}</b> · {toneText[tone]}</span>
      </div>
      <div className="load-bar__track" role="img" aria-label={`${label}: ${percent(value)}, порог банка ${sharePercent(limit)}, ${toneText[tone]}`}>
        <span className="load-bar__fill" style={{ width: shown ? width : '0%', transitionDuration: `${0.8 * speed}s` }} />
        <span className="load-bar__mark" style={{ left: mark }} />
      </div>
      <div className="load-bar__scale" aria-hidden>
        <span className="load-bar__markLabel" style={{ left: mark }}>порог {sharePercent(limit)}</span>
      </div>
    </div>
  )
}
