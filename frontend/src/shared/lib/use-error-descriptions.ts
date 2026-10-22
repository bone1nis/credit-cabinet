import { useEffect, type RefObject } from 'react'

let counter = 0

/**
 * Core DS выводит текст ошибки рядом с полем (role="alert"), но не связывает его с контролом и не всегда ставит aria-invalid.
 * После каждого рендера помечает такое поле недопустимым и привязывает текст через aria-describedby;
 * у исправленных полей возвращает прежнее состояние (атрибуты, выставленные самим кодом, не трогает).
 */
export function useErrorDescriptions(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current
    if (!root) return
    root.querySelectorAll<HTMLElement>('input, textarea').forEach((control) => {
      const message = control.closest('[class*="form-control__component"]')?.querySelector<HTMLElement>('[role="alert"]')
      const linked = control.getAttribute('data-error-description')
      if (message?.textContent) {
        if (!message.id) message.id = `field-error-${++counter}`
        if (!control.hasAttribute('aria-invalid')) {
          control.setAttribute('aria-invalid', 'true')
          control.setAttribute('data-error-invalid', '')
        }
        control.setAttribute('aria-describedby', message.id)
        control.setAttribute('data-error-description', message.id)
      } else if (linked) {
        if (control.getAttribute('aria-describedby') === linked) control.removeAttribute('aria-describedby')
        control.removeAttribute('data-error-description')
        if (control.hasAttribute('data-error-invalid')) {
          control.removeAttribute('aria-invalid')
          control.removeAttribute('data-error-invalid')
        }
      }
    })
  })
}
