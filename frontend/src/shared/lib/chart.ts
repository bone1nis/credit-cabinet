/** Геометрия графиков shared/ui/charts: чистые функции, чтобы проверять их без DOM. */

const NBSP = '\u00a0'

export type Tone = 'positive' | 'attention' | 'negative'

/** Точка на полуокружности шкалы: value 0 — слева, 100 — справа, вершина сверху. */
export function gaugePoint(value: number, cx: number, cy: number, r: number) {
  const angle = Math.PI * (1 - clamp(value, 0, 100) / 100)
  return { x: cx + r * Math.cos(angle), y: cy - r * Math.sin(angle) }
}

/** SVG-дуга полукруглой шкалы между двумя значениями 0–100. */
export function gaugeArc(from: number, to: number, cx: number, cy: number, r: number) {
  const a = gaugePoint(from, cx, cy, r)
  const b = gaugePoint(to, cx, cy, r)
  const large = Math.abs(to - from) > 100 ? 1 : 0
  return `M ${round(a.x)} ${round(a.y)} A ${r} ${r} 0 ${large} 1 ${round(b.x)} ${round(b.y)}`
}

/** Поворот стрелки, нарисованной вертикально вверх: 0 → −90°, 50 → 0°, 100 → 90°. */
export const needleRotation = (value: number) => (clamp(value, 0, 100) / 100) * 180 - 90

/**
 * Зона долговой нагрузки: до 80% порога — в норме, до порога — близко к порогу, выше — превышен.
 * Жёлтая зона — только визуальная подсказка, в правилах банка её нет.
 */
export function loadTone(value: number, limit: number): Tone {
  if (value > limit) return 'negative'
  if (value >= limit * 0.8) return 'attention'
  return 'positive'
}

/** Линейная шкала: значение из [d0, d1] → координата в [r0, r1]. */
export function scaleLinear(d0: number, d1: number, r0: number, r1: number) {
  const span = d1 - d0 || 1
  return (v: number) => r0 + ((v - d0) / span) * (r1 - r0)
}

/** Ломаная по точкам и замкнутая область между ней и уровнем baseY. */
export function linePath(points: { x: number; y: number }[]) {
  return points.map((p, i) => `${i ? 'L' : 'M'} ${round(p.x)} ${round(p.y)}`).join(' ')
}

export function areaPath(points: { x: number; y: number }[], baseY: number) {
  if (!points.length) return ''
  const first = points[0]
  const last = points[points.length - 1]
  return `${linePath(points)} L ${round(last.x)} ${round(baseY)} L ${round(first.x)} ${round(baseY)} Z`
}

/** Диапазон оси Y, всегда включающий ноль, с небольшим запасом сверху и снизу. */
export function valueDomain(values: number[]): [number, number] {
  const min = Math.min(0, ...values)
  const max = Math.max(0, ...values)
  const pad = (max - min || 1) * 0.08
  return [min < 0 ? min - pad : 0, max + pad]
}

/** Компактная сумма для подписей осей: «1,2 млн», «450 тыс.», «−80 тыс.». */
export function compactRub(value: number) {
  const sign = value < 0 ? '−' : ''
  const abs = Math.abs(value)
  const fmt = (n: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(n)
  if (abs >= 1_000_000) return `${sign}${fmt(abs / 1_000_000)}${NBSP}млн${NBSP}₽`
  if (abs >= 1000) return `${sign}${fmt(Math.round(abs / 1000))}${NBSP}тыс.${NBSP}₽`
  return `${sign}${Math.round(abs)}${NBSP}₽`
}

/** «2027-02-28» → «28.02.2027», «2026-10» → «10.2026». */
export const pointDate = (date: string) => date.split('-').reverse().join('.')

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const round = (v: number) => Math.round(v * 100) / 100
