import type { ReactNode } from 'react'
import { BrowserRouter } from 'react-router'
import { ToastProvider } from '@/shared/ui'

export function Providers({ children }: { children: ReactNode }) {
  return (
    <BrowserRouter>
      <ToastProvider>{children}</ToastProvider>
    </BrowserRouter>
  )
}
