import { request } from '@/shared/api'
import type { ChatReply, ChatSource, ChatTurn } from '../model/types'

export function askAssistant(source: ChatSource, question: string, history: ChatTurn[], contextId: string | null, signal: AbortSignal) {
  const url = source.kind === 'application' ? `/applications/${source.id}/assistant/chat` : '/assistant/cashflow'
  const data = source.kind === 'application' ? { expectedVersion: source.version } : { financialData: source.financialData }
  // No browser-built diagnosis, candidates or public explanations are accepted by the application API.
  return request<ChatReply>(url, { method: 'POST', signal, body: { question, history, contextId, ...data } })
}

/** Включён ли помощник в конфигурации backend. Ошибка запроса означает «выключен»: чат не показывается. */
export const getAssistantStatus = () => request<{ enabled: boolean }>('/assistant/status')
