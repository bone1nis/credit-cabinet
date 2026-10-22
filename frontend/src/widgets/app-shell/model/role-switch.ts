import type { Role } from '../ui/AppShell'

/** Сохраняет контекст заявки при переходе между демонстрационными кабинетами. */
export function roleSwitchPath(role: Role, pathname: string): string {
  const match = /^\/(client|bank)\/applications\/([^/]+)(?:\/(?:edit|accepted))?$/.exec(pathname)
  if (!match) return role === 'bank' ? '/bank' : '/client'

  const [, sourceRole, applicationId] = match
  if (sourceRole === role) return pathname

  // Банк не видит клиентские черновики, поэтому для редактора оставляем стартовый экран банка.
  if (sourceRole === 'client' && pathname.endsWith('/edit')) return '/bank'

  return `/${role}/applications/${applicationId}`
}
