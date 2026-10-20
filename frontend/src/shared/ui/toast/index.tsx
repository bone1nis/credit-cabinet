import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { Toast } from '@alfalab/core-components-toast'

import { ToastContext } from './context'

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<{ text: string; key: number } | null>(null)
  const show = useCallback((text: string) => setMessage({ text, key: Date.now() }), [])
  const api = useMemo(() => ({ show }), [show])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <Toast
        key={message?.key}
        open={message !== null}
        title={message?.text}
        hasCloser
        autoCloseDelay={4000}
        onClose={() => setMessage(null)}
        role="status"
        aria-live="polite"
      />
    </ToastContext.Provider>
  )
}
