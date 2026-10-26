import { useEffect, useRef, useState } from 'react'

/**
 * Элемент вошёл в область видимости. По умолчанию срабатывает один раз (запуск анимации по прокрутке);
 * без IntersectionObserver или при once=false отслеживает вход и выход. Observer снимается при размонтировании.
 */
export function useInView<T extends Element = HTMLDivElement>({ threshold = 0.2, rootMargin = '0px', once = true }: { threshold?: number; rootMargin?: string; once?: boolean } = {}) {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setInView(true)
            if (once) observer.disconnect()
          } else if (!once) setInView(false)
        }
      },
      { threshold, rootMargin },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [threshold, rootMargin, once])
  return [ref, inView] as const
}
