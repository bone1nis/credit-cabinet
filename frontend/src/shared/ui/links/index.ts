import type { MouseEvent } from 'react'
import { useNavigate } from 'react-router'

/**
 * Свойства для Button/Link Core: настоящая ссылка (href) с переходом без перезагрузки.
 * Ctrl/Cmd-клик и средняя кнопка работают как у обычной ссылки.
 */
export function useLinkProps() {
  const navigate = useNavigate()
  return (to: string, options: { replace?: boolean } = {}) => ({
    href: to,
    onClick: (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      e.preventDefault()
      void navigate(to, options)
    },
  })
}
