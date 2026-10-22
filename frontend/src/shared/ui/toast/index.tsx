import { Toast } from '@alfalab/core-components-toast'

import { useToastStore } from './context'

/** Одно уведомление приложения; монтируется один раз в корне. */
export function Toaster() {
  const message = useToastStore((s) => s.message)
  const hide = useToastStore((s) => s.hide)
  return (
    <Toast
      key={message?.key}
      open={message !== null}
      title={message?.text}
      hasCloser
      autoCloseDelay={4000}
      onClose={hide}
      role="status"
      aria-live="polite"
    />
  )
}
