import type { Application } from './types'

/**
 * Решение принято автоматически, по правилам банка, а не сотрудником.
 * Смотрим на запись истории, которая перевела заявку в текущий статус: у автоматических решений актор — «Система…».
 */
export function decidedBySystem(application: Pick<Application, 'status' | 'history'>): boolean {
  const entry = application.history.find((h) => h.to === application.status && h.from !== h.to)
  return entry?.actor.startsWith('Система') ?? false
}

/** Заголовок блока с комментарием к решению: автор зависит от того, кто решал. */
export function decisionNoteTitle(application: Pick<Application, 'status' | 'history'>): string {
  return decidedBySystem(application)
    ? 'Решение по правилам банка · без участия сотрудника'
    : 'Комментарий специалиста · Котова Мария, кредитный аналитик'
}
