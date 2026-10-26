import { useEffect, useRef, useState } from 'react'

/** Плавно ведёт число к целевому значению; при отключённом движении сразу показывает его. */
export function useCountUp(target: number, still: boolean, ms = 700) {
  const [value, setValue] = useState(target)
  const from = useRef(target)
  useEffect(() => {
    if (still) {
      from.current = target
      return
    }
    const start = performance.now()
    const begin = from.current
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms)
      const eased = 1 - Math.pow(1 - t, 3)
      const next = begin + (target - begin) * eased
      from.current = next
      setValue(next)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, still, ms])
  return still ? target : value
}
