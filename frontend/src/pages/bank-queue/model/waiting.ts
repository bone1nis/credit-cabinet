import type { Application } from '@/entities/application'

/** Сколько часов заявка ждёт решения: с последнего перехода в «Ручную проверку» по истории (не с подачи). */
export function waitingHours(application: Pick<Application, 'status' | 'history'>, now: Date = new Date()): number | null {
  if (application.status !== 'manual_review') return null
  const entered = application.history.findLast((h) => h.to === 'manual_review')
  if (!entered) return null
  return Math.max(0, (now.getTime() - Date.parse(entered.at)) / 3_600_000)
}

/** До 4 ч — обычная метка, 4–24 ч — внимание, больше суток — срочно. */
export function waitingTone(hours: number): 'normal' | 'attention' | 'negative' {
  return hours > 24 ? 'negative' : hours >= 4 ? 'attention' : 'normal'
}

/** «ждёт 40 мин», «ждёт 5 ч», «ждёт 2 дн. 3 ч». */
export function waitingLabel(hours: number): string {
  if (hours < 1) return `ждёт ${Math.max(1, Math.round(hours * 60))} мин`
  const whole = Math.floor(hours)
  if (whole < 24) return `ждёт ${whole} ч`
  const days = Math.floor(whole / 24)
  const rest = whole % 24
  return `ждёт ${days} дн.${rest ? ` ${rest} ч` : ''}`
}
