import { useLayoutEffect, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import './RouteTransition.scss'

/** При переходе на другую страницу сразу показывает её верх (без прокрутки вниз). Переходы к якорю (#...) не трогает. */
export function ScrollToTop() {
  const { pathname, hash } = useLocation()
  useLayoutEffect(() => {
    if (!hash) window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [pathname, hash])
  return null
}

/** Новая страница плавно появляется: ключ по маршруту перезапускает короткую анимацию (при отключённом движении её нет). */
export function RouteTransition({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return <div key={pathname} className="route-transition">{children}</div>
}
