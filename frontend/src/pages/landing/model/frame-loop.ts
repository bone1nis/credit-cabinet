/**
 * Единый requestAnimationFrame для сцен лендинга (3D-hero и pinned story).
 * Цикл живёт, пока есть хотя бы один подписчик; когда последний отписался, кадр отменяется.
 */
type Frame = (now: number) => void

const subscribers = new Set<Frame>()
let handle = 0

function tick(now: number) {
  for (const fn of subscribers) fn(now)
  handle = subscribers.size ? requestAnimationFrame(tick) : 0
}

export function subscribeFrame(fn: Frame): () => void {
  subscribers.add(fn)
  if (!handle) handle = requestAnimationFrame(tick)
  return () => {
    subscribers.delete(fn)
    if (!subscribers.size && handle) {
      cancelAnimationFrame(handle)
      handle = 0
    }
  }
}

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
export const easeOut = (k: number) => 1 - Math.pow(1 - k, 3)
export const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
