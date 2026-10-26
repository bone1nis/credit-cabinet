import { useEffect, useState } from 'react'
import { useInView, useReducedMotion } from '@/shared/lib'

// Какие графики уже показывались в этой сессии: повторный показ (переход между экранами) быстрый.
const seen = new Set<string>()

/**
 * Запуск анимации графика, когда он вошёл в область видимости.
 * shown — можно рисовать итоговое состояние (при prefers-reduced-motion — сразу);
 * speed — множитель длительностей (первый показ 1, повторный 0.35, при reduced 0).
 */
export function useChartReveal<T extends Element = HTMLDivElement>(kind: string) {
  const reduced = useReducedMotion()
  const [ref, inView] = useInView<T>({ threshold: 0.25 })
  const [repeat] = useState(() => seen.has(kind))
  useEffect(() => {
    if (inView) seen.add(kind)
  }, [inView, kind])
  return { ref, shown: reduced || inView, reduced, speed: reduced ? 0 : repeat ? 0.35 : 1 }
}
