const THIN = '\u202f'
const NBSP = '\u00a0'

/** Оставляет только цифры. */
export const digits = (value: string) => value.replace(/\D/g, '')

export const formatNumber = (value: number) =>
  new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(Math.round(value)).replaceAll(NBSP, THIN)

/** 4 500 000 ₽ — знак валюты через неразрывный пробел. */
export const rub = (value: number) => `${formatNumber(value)}${NBSP}₽`

export const rubShort = (value: number) =>
  value >= 1_000_000
    ? `${String(value / 1_000_000).replace('.', ',')}${NBSP}млн${NBSP}₽`
    : `${formatNumber(value / 1000)}${NBSP}тыс.${NBSP}₽`

export function plural(n: number, one: string, few: string, many: string) {
  const mod100 = Math.abs(n) % 100
  const mod10 = mod100 % 10
  if (mod100 > 10 && mod100 < 20) return many
  if (mod10 > 1 && mod10 < 5) return few
  if (mod10 === 1) return one
  return many
}

export const months = (n: number) => `${n}${NBSP}${plural(n, 'месяц', 'месяца', 'месяцев')}`

export const percent = (value: number | null) =>
  value === null || !Number.isFinite(value) ? '—' : `${Math.round(value * 100)}%`

/** Ставка: доля → «20,5%», до двух знаков. Один формат на всех экранах. */
export const ratePercent = (value: number) =>
  `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(value * 100)}%`

/** Доля с одним знаком (нагрузка, порог): 0.467 → «46,7%». */
export const sharePercent = (value: number) =>
  `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(value * 100)}%`

const pad = (n: number) => String(n).padStart(2, '0')

/** 20.10.2026, 11:12 — в часовом поясе браузера. */
export function dateTime(iso: string) {
  const d = new Date(iso)
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function dateShort(iso: string) {
  const d = new Date(iso)
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`
}

const MONTHS_GEN = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
]

/** 27 октября 2026 */
export function dateLong(iso: string) {
  const d = new Date(iso)
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}`
}

export function time(iso: string) {
  const d = new Date(iso)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function fileSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')}${NBSP}МБ`
  return `${Math.max(1, Math.round(bytes / 1024))}${NBSP}КБ`
}
