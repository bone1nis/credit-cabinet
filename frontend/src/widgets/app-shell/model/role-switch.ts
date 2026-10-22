import type { Role } from '../ui/AppShell'

/** Главная страница роли: клиент — список заявок, сотрудник — очередь. Смена роли всегда открывает её, а не прежнюю заявку. */
export function roleHome(role: Role): string {
  return role === 'bank' ? '/bank' : '/client'
}
