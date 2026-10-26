import { useEffect, useRef } from 'react'
import './DotField.scss'

interface Props {
  /** Цвет точек (любой CSS-цвет). */
  color?: string
  /** Расстояние между точками, px. */
  spacing?: number
  /** Радиус, в котором курсор раздвигает точки, px. */
  radius?: number
  /** Максимальное смещение точки, px. */
  push?: number
}

/**
 * Сетка точек, которые расходятся от курсора и плавно возвращаются. Рисуется на canvas без зависимостей;
 * слушает указатель на родителе, сам указатель не перехватывает. При prefers-reduced-motion и на сенсорных
 * экранах рисуется статично; кадры идут только пока точки в движении.
 */
export function DotField({ color = 'rgba(3, 3, 6, 0.22)', spacing = 28, radius = 120, push = 26 }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const host = canvas?.parentElement
    const ctx = canvas?.getContext('2d')
    if (!canvas || !host || !ctx) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches || window.matchMedia('(pointer: coarse)').matches

    let width = 0
    let height = 0
    let dots: { x: number; y: number; dx: number; dy: number }[] = []
    let pointer: { x: number; y: number } | null = null
    let frame = 0

    const resize = () => {
      const ratio = window.devicePixelRatio || 1
      width = host.clientWidth
      height = host.clientHeight
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      dots = []
      for (let y = spacing / 2; y < height; y += spacing)
        for (let x = spacing / 2; x < width; x += spacing) dots.push({ x, y, dx: 0, dy: 0 })
      draw()
    }

    function draw() {
      ctx!.clearRect(0, 0, width, height)
      ctx!.fillStyle = color
      for (const d of dots) {
        const size = 1.5 + Math.min(1.5, Math.hypot(d.dx, d.dy) / push * 1.5)
        ctx!.beginPath()
        ctx!.arc(d.x + d.dx, d.y + d.dy, size, 0, Math.PI * 2)
        ctx!.fill()
      }
    }

    // Один шаг пружины: точка тянется к целевому смещению; возвращает true, пока что-то ещё движется.
    function step() {
      let moving = false
      for (const d of dots) {
        let tx = 0
        let ty = 0
        if (pointer) {
          const vx = d.x - pointer.x
          const vy = d.y - pointer.y
          const dist = Math.hypot(vx, vy)
          if (dist < radius && dist > 0.01) {
            const k = Math.pow(1 - dist / radius, 2) * push
            tx = (vx / dist) * k
            ty = (vy / dist) * k
          }
        }
        d.dx += (tx - d.dx) * 0.16
        d.dy += (ty - d.dy) * 0.16
        if (Math.abs(tx - d.dx) > 0.05 || Math.abs(ty - d.dy) > 0.05) moving = true
      }
      return moving
    }

    const loop = () => {
      frame = 0
      const moving = step()
      draw()
      if (moving || pointer) frame = requestAnimationFrame(loop)
    }
    const wake = () => { if (!frame) frame = requestAnimationFrame(loop) }

    const onMove = (e: PointerEvent) => {
      const box = host.getBoundingClientRect()
      pointer = { x: e.clientX - box.left, y: e.clientY - box.top }
      wake()
    }
    const onLeave = () => { pointer = null; wake() }

    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    if (!still) {
      host.addEventListener('pointermove', onMove)
      host.addEventListener('pointerleave', onLeave)
    }
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      host.removeEventListener('pointermove', onMove)
      host.removeEventListener('pointerleave', onLeave)
    }
  }, [color, spacing, radius, push])

  return <canvas ref={ref} className="dot-field" aria-hidden />
}
