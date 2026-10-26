import { useMediaQuery } from './use-media-query'

/** Пользователь просит убрать движение (prefers-reduced-motion). Анимации в этом случае показывают итог сразу. */
export function useReducedMotion() {
  return useMediaQuery('(prefers-reduced-motion: reduce)')
}
