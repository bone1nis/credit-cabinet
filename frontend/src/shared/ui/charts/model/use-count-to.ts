import { useEffect, useRef, useState } from 'react'

/** Ведёт число от текущего значения к target за ms миллисекунд (rAF с очисткой). active=false или ms=0 — сразу итог. */
export function useCountTo(target: number, active: boolean, ms: number) {
  const [value, setValue] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    if (!active || ms <= 0) {
      from.current = target
      return
    }
    const begin = from.current
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms)
      const next = begin + (target - begin) * (1 - Math.pow(1 - t, 3))
      from.current = next
      setValue(next)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, active, ms])
  return active && ms > 0 ? Math.round(value) : active ? target : 0
}
