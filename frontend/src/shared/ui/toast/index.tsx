import { Toast } from '@alfalab/core-components-toast'

import { useToastStore } from './context'
import './Toaster.scss'

/** Одно уведомление приложения; монтируется один раз в корне. Вид v6: чернильная плашка по центру внизу, зелёная отметка. */
export function Toaster() {
  const message = useToastStore((s) => s.message)
  const hide = useToastStore((s) => s.hide)
  return (
    <Toast
      key={message?.key}
      open={message !== null}
      title={message?.text}
      className="cabinet-toast"
      leftAddons={<span className="cabinet-toast__mark" aria-hidden>✓</span>}
      hasCloser
      autoCloseDelay={4000}
      onClose={hide}
      role="status"
      aria-live="polite"
    />
  )
}
