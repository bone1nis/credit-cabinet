import type { ReactNode } from 'react'
import { useInView } from '@/shared/lib'
import './Reveal.scss'

/** Блок плавно появляется при прокрутке (один раз). Без IntersectionObserver и при отключённом движении показывается сразу. */
export function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  const [ref, shown] = useInView<HTMLDivElement>({ threshold: 0.12 })
  return (
    <div ref={ref} className={`reveal${shown ? ' reveal_on' : ''} ${className}`} style={{ transitionDelay: shown ? `${delay}ms` : undefined }}>
      {children}
    </div>
  )
}
