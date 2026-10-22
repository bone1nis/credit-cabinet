export type ChatIntent = 'overview' | 'why' | 'cash_gap' | 'payment' | 'signals' | 'compare' | 'next_steps' | 'data_quality' | 'change_terms' | 'unsupported'
export type ChatSource = { kind: 'application'; id: string; version: number; revision?: string; state?: string }
  | { kind: 'cashflow'; financialData: object }
export interface ChatTurn { contextId: string; question: string; intent: ChatIntent }
export interface ChatReply {
  contextId: string
  mode: 'llm' | 'template'
  model: string | null
  fallbackReason: 'disabled' | 'unavailable' | 'invalid_output' | 'busy' | 'routing_conflict' | null
  intent: ChatIntent
  modelIntent: ChatIntent | null
  answer: string
  citations: { path: string; value: unknown }[]
  suggestedQuestions: string[]
  requiresHuman: boolean
  warnings: string[]
}
export interface ChatMessage { question: string; reply: ChatReply }

export function sourceKey(source: ChatSource) {
  return source.kind === 'application'
    ? `${source.id}:${source.version}:${source.revision ?? ''}:${source.state ?? ''}`
    : JSON.stringify(source.financialData)
}
