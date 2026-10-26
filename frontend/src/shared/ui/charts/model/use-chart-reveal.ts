import { useCallback, useEffect, useState } from 'react'
import { useReducedMotion } from '@/shared/lib'

// Какие графики уже показывались в этой сессии: повторный показ (переход между экранами) быстрый.
const seen = new Set<string>()
// Как в v6 (chartTick): график запускается, когда его верх поднялся выше 85% высоты окна.
const ROOT_MARGIN = '0px 0px -15% 0px'

/**
 * Запуск анимации графика, когда он вошёл в область видимости.
 * ref — callback-ref: наблюдение начинается, когда узел действительно появился (график может сначала вернуть null,
 * пока нет данных, — обычный useRef в этом случае так и не попал бы в observer, и график остался бы скрытым).
 * shown — можно рисовать итоговое состояние (при prefers-reduced-motion — сразу);
 * speed — множитель длительностей (первый показ 1, повторный 0.35, при reduced 0).
 * Observer снимается после срабатывания и при размонтировании.
 */
export function useChartReveal<T extends Element = HTMLDivElement>(kind: string) {
  const reduced = useReducedMotion()
  const [node, setNode] = useState<T | null>(null)
  const [inView, setInView] = useState(() => typeof IntersectionObserver === 'undefined')
  const [repeat] = useState(() => seen.has(kind))
  useEffect(() => {
    if (!node || inView) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setInView(true)
        observer.disconnect()
      }
    }, { rootMargin: ROOT_MARGIN })
    observer.observe(node)
    return () => observer.disconnect()
  }, [node, inView])
  useEffect(() => {
    if (inView) seen.add(kind)
  }, [inView, kind])
  const ref = useCallback((el: T | null) => setNode(el), [])
  return { ref, shown: reduced || inView, reduced, speed: reduced ? 0 : repeat ? 0.35 : 1 }
}
